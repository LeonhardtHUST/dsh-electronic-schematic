import { createHash } from 'node:crypto';
import {
  isPreparedSimulation,
  isSimulationExecutionEligible,
  validateSimulationConfig,
} from './simulation.js';

/**
 * Controlled simulation receipt boundary.
 *
 * `prepareSimulation` produces a fail-closed, unexecuted request. This module is
 * the only place where such a request may be handed to an explicitly injected
 * runner. It never spawns processes, touches the filesystem, installs packages,
 * or reaches the network: execution authority is represented solely by the
 * `runner` callback supplied by the caller, and the absence of that callback is
 * an authorization failure rather than a fallback.
 */

const SIMULATION_VERSION = 'dsh-schematic-simulation/1.0';
const REQUEST_STATUS = 'ready-for-authorized-runner';
const ANALYSIS_TYPES = new Set(['op', 'tran', 'ac']);
// Includes all signal columns and the optional time column.
const MAX_POINTS = 1_000_000;
const MAX_SIGNALS = 256;
const MAX_SIGNAL_NAME_LENGTH = 128;

const REQUEST_KEYS = new Set([
  'simulation_version',
  'analysis',
  'source_execution',
  'reproducibility',
  'netlist',
  'status',
  'note',
]);
const ANALYSIS_KEYS = new Set(['analysis', 'step', 'stop', 'sweep', 'points', 'start']);
const REPRODUCIBILITY_KEYS = new Set(['netlist_sha256', 'runner']);
const RUNNER_META_KEYS = new Set(['kind', 'authorization']);
const RESULT_KEYS = new Set(['status', 'version', 'signals', 'time']);
const SIGNAL_KEYS = new Set(['name', 'values']);
// Keys that would let a caller steer a subprocess. Accepting them would grant
// execution control outside the authorized runner contract.
const FORBIDDEN_KEYS = new Set(['command', 'cwd', 'env']);

export class SimulationRunnerError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'SimulationRunnerError';
    this.code = code;
  }
}

function authRequired(message) {
  throw new SimulationRunnerError('SIMULATION_AUTH_REQUIRED', message);
}
function invalidRequest(message) {
  throw new SimulationRunnerError('SIMULATION_REQUEST_INVALID', message);
}
function invalidResult(message) {
  throw new SimulationRunnerError('SIMULATION_RESULT_INVALID', message);
}
function aborted() {
  throw new SimulationRunnerError('SIMULATION_ABORTED', 'simulation aborted by caller signal');
}

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sortKeys(value[key])]),
    );
  return value;
}

export function canonicalJson(value) {
  return JSON.stringify(sortKeys(value));
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function assertNoExecutionControls(value, path, depth = 0) {
  if (depth > 4 || value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    value.forEach((entry, index) =>
      assertNoExecutionControls(entry, `${path}[${index}]`, depth + 1),
    );
    return;
  }
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key))
      authRequired(`simulation request must not carry execution control "${path}.${key}"`);
    assertNoExecutionControls(value[key], `${path}.${key}`, depth + 1);
  }
}

function assertOnlyKeys(value, allowed, label) {
  for (const key of Object.keys(value))
    if (!allowed.has(key)) invalidRequest(`${label} has unexpected key "${key}"`);
}

function validateRequest(request) {
  if (!isPlainObject(request)) invalidRequest('simulation request must be an object');
  assertNoExecutionControls(request, 'request');
  if (!isPreparedSimulation(request))
    invalidRequest('simulation request must be the original locally prepared object');
  assertOnlyKeys(request, REQUEST_KEYS, 'simulation request');
  if (request.simulation_version !== SIMULATION_VERSION)
    invalidRequest(`simulation request version must be ${SIMULATION_VERSION}`);
  if (request.status !== REQUEST_STATUS)
    invalidRequest(`simulation request must be ${REQUEST_STATUS} (prepareSimulation output only)`);
  if (request.source_execution !== 'not-executed')
    invalidRequest('simulation request must not claim prior execution');
  const analysis = request.analysis;
  if (!isPlainObject(analysis) || !ANALYSIS_TYPES.has(analysis.analysis))
    invalidRequest('simulation request analysis must be op, tran or ac');
  assertOnlyKeys(analysis, ANALYSIS_KEYS, 'simulation request analysis');
  try {
    validateSimulationConfig(analysis);
  } catch {
    invalidRequest('simulation request analysis configuration is invalid');
  }
  if (typeof request.netlist !== 'string' || !request.netlist.trim())
    invalidRequest('simulation request netlist must be a non-empty string');
  const reproducibility = request.reproducibility;
  if (!isPlainObject(reproducibility))
    invalidRequest('simulation request reproducibility must be an object');
  assertOnlyKeys(reproducibility, REPRODUCIBILITY_KEYS, 'simulation request reproducibility');
  const declared = reproducibility.netlist_sha256;
  if (typeof declared !== 'string' || !/^[a-f0-9]{64}$/.test(declared))
    invalidRequest('simulation request netlist_sha256 must be a lowercase SHA-256 hex digest');
  const actual = sha256(request.netlist);
  if (actual !== declared)
    invalidRequest('simulation request netlist does not match netlist_sha256');
  const runnerMeta = reproducibility.runner;
  if (!isPlainObject(runnerMeta) || runnerMeta.kind !== 'ngspice')
    invalidRequest('simulation request runner metadata must declare kind "ngspice"');
  assertOnlyKeys(runnerMeta, RUNNER_META_KEYS, 'simulation request runner metadata');
  if (runnerMeta.authorization !== 'explicit-controlled-runner-required')
    invalidRequest(
      'simulation request runner authorization declaration is not the controlled contract',
    );
  return {
    analysis: Object.freeze({ ...analysis }),
    netlist: request.netlist,
    netlist_sha256: declared,
  };
}

function validateResult(result) {
  if (!isPlainObject(result)) invalidResult('runner result must be an object');
  for (const key of Object.keys(result))
    if (!RESULT_KEYS.has(key)) invalidResult(`runner result has unexpected key "${key}"`);
  if (result.status !== 'completed')
    invalidResult(`runner status must be "completed", received ${String(result.status)}`);
  const version = result.version;
  if (typeof version !== 'string' || !version.trim())
    invalidResult('runner version must be a non-empty string');
  if (
    version.length > 128 ||
    [...version].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
  )
    invalidResult('runner version contains unsupported characters');
  const signals = result.signals;
  if (!Array.isArray(signals) || !signals.length)
    invalidResult('runner signals must be a non-empty array');
  if (signals.length > MAX_SIGNALS) invalidResult('runner signal count exceeds the limit');
  const names = new Set();
  let sampleCount = 0;
  let signalLength;
  const normalized = Array.from(signals, (signal, index) => {
    if (!isPlainObject(signal)) invalidResult(`runner signal[${index}] must be an object`);
    for (const key of Object.keys(signal))
      if (!SIGNAL_KEYS.has(key))
        invalidResult(`runner signal[${index}] has unexpected key "${key}"`);
    const { name, values } = signal;
    if (typeof name !== 'string' || !name.trim())
      invalidResult(`runner signal[${index}].name must be a non-empty string`);
    if (
      name.length > MAX_SIGNAL_NAME_LENGTH ||
      [...name].some((char) => {
        const code = char.charCodeAt(0);
        return code <= 32 || (code >= 127 && code <= 159);
      })
    )
      invalidResult('runner signal name contains unsupported characters or exceeds the limit');
    if (names.has(name)) invalidResult('duplicate runner signal name');
    names.add(name);
    if (!Array.isArray(values) || !values.length)
      invalidResult(`runner signal "${name}" values must be a non-empty array`);
    sampleCount += values.length;
    if (sampleCount > MAX_POINTS) invalidResult('runner total sample count exceeds the limit');
    if (signalLength !== undefined && values.length !== signalLength)
      invalidResult('runner signal lengths must match');
    signalLength = values.length;
    for (const value of values)
      if (typeof value !== 'number' || !Number.isFinite(value))
        invalidResult(`runner signal "${name}" contains a non-finite numeric sample`);
    return { name, values: [...values] };
  });
  let time;
  if (result.time !== undefined) {
    if (!Array.isArray(result.time) || !result.time.length)
      invalidResult('runner time must be a non-empty array when provided');
    sampleCount += result.time.length;
    if (sampleCount > MAX_POINTS) invalidResult('runner total sample count exceeds the limit');
    for (const value of result.time)
      if (typeof value !== 'number' || !Number.isFinite(value))
        invalidResult('runner time contains a non-finite numeric sample');
    for (const signal of normalized)
      if (signal.values.length !== result.time.length)
        invalidResult(`runner time length must match signal "${signal.name}" length`);
    time = [...result.time];
  }
  return { version: version.trim(), signals: normalized, time };
}

/**
 * Execute a prepared simulation request through an explicitly authorized runner.
 *
 * @param {object} request output of `prepareSimulation`
 * @param {{runner?: Function, signal?: AbortSignal}} [options]
 * @returns {Promise<object>} executed receipt with canonical waveform hash
 */
export async function executeSimulation(request, options = {}) {
  if (!isPlainObject(options)) invalidRequest('simulation options must be an object');
  const { runner, signal } = options;
  if (typeof runner !== 'function')
    authRequired('simulation execution requires an explicit authorized runner');
  if (signal !== undefined && !(signal instanceof AbortSignal))
    invalidRequest('simulation signal must be an AbortSignal');
  const prepared = validateRequest(request);
  if (!isSimulationExecutionEligible(request))
    throw new SimulationRunnerError(
      'SIMULATION_STIMULUS_REQUIRED',
      'simulation execution requires operating-point analysis with an explicit DC source',
    );
  if (signal?.aborted) aborted();

  let result;
  try {
    result = await runner(
      Object.freeze({
        analysis: prepared.analysis,
        netlist: prepared.netlist,
        netlist_sha256: prepared.netlist_sha256,
        signal,
      }),
    );
  } catch (error) {
    // A runner may reject with a generic child-exit error after honoring the signal.
    if (signal?.aborted || error?.name === 'AbortError' || error?.code === 'ABORT_ERR') aborted();
    throw new SimulationRunnerError('SIMULATION_FAILED', 'simulation runner failed');
  }
  if (signal?.aborted) aborted();

  const waveform = validateResult(result);
  const analysisName = prepared.analysis.analysis;
  const payload = waveform.time
    ? { analysis: analysisName, signals: waveform.signals, time: waveform.time }
    : { analysis: analysisName, signals: waveform.signals };
  const waveform_sha256 = sha256(canonicalJson(payload));

  const receipt = {
    simulation_version: SIMULATION_VERSION,
    analysis: analysisName,
    source_execution: 'executed',
    status: 'completed',
    netlist_sha256: prepared.netlist_sha256,
    waveform_sha256,
    version: waveform.version,
    signals: waveform.signals,
  };
  if (waveform.time) receipt.time = waveform.time;
  return receipt;
}

export { MAX_POINTS as SIMULATION_MAX_POINTS, MAX_SIGNALS as SIMULATION_MAX_SIGNALS };
