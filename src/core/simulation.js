import { createHash } from 'node:crypto';
import { exportSpice } from './spice.js';

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

const ANALYSES = new Set(['op', 'tran', 'ac']);
const PREPARED_REQUESTS = new WeakSet();
const EXECUTION_ELIGIBILITY = new WeakMap();
const CONFIG_KEYS = {
  op: new Set(['analysis']),
  tran: new Set(['analysis', 'step', 'stop']),
  ac: new Set(['analysis', 'sweep', 'points', 'start', 'stop']),
};

// Identity proves local preparation, not permission to execute. JSON exports are review artifacts only.
export function isPreparedSimulation(request) {
  return PREPARED_REQUESTS.has(request);
}

export function isSimulationExecutionEligible(request) {
  return EXECUTION_ELIGIBILITY.get(request) === true;
}

export class SimulationConfigError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'SimulationConfigError';
    this.code = code;
  }
}

function invalid(message) {
  throw new SimulationConfigError('SIMULATION_CONFIG_INVALID', message);
}

export function validateSimulationConfig(config = {}) {
  if (!config || typeof config !== 'object' || Array.isArray(config))
    invalid('simulation config must be an object');
  const prototype = Object.getPrototypeOf(config);
  if (prototype !== Object.prototype && prototype !== null)
    invalid('simulation config must be a plain object');
  const descriptors = Object.getOwnPropertyDescriptors(config);
  for (const key of Reflect.ownKeys(descriptors))
    if (!Object.hasOwn(descriptors[key], 'value'))
      invalid('simulation config fields must be values');
  config = Object.fromEntries(
    Reflect.ownKeys(descriptors).map((key) => [key, descriptors[key].value]),
  );
  const analysis = config.analysis === undefined ? 'op' : config.analysis;
  if (!ANALYSES.has(analysis))
    throw new SimulationConfigError(
      'SIMULATION_UNSUPPORTED',
      `unsupported analysis: ${String(analysis)}`,
    );
  for (const key of Reflect.ownKeys(config))
    if (!CONFIG_KEYS[analysis].has(key)) invalid('unexpected simulation config field');
  if (analysis === 'tran') {
    for (const key of ['step', 'stop'])
      if (!Number.isFinite(config[key]) || config[key] <= 0)
        invalid(`tran ${key} must be positive`);
    if (config.step > config.stop) invalid('tran step must not exceed stop');
  }
  if (analysis === 'ac') {
    if (!['dec', 'oct', 'lin'].includes(config.sweep)) invalid('ac sweep must be dec, oct or lin');
    if (!Number.isSafeInteger(config.points) || config.points <= 0 || config.points > 1_000_000)
      invalid('ac points must be an integer between 1 and 1000000');
    for (const key of ['start', 'stop'])
      if (!Number.isFinite(config[key]) || config[key] <= 0) invalid(`ac ${key} must be positive`);
    if (config.start > config.stop) invalid('ac start must not exceed stop');
  }
  if (analysis === 'tran') return { analysis, step: config.step, stop: config.stop };
  if (analysis === 'ac')
    return {
      analysis,
      sweep: config.sweep,
      points: config.points,
      start: config.start,
      stop: config.stop,
    };
  return { analysis };
}

/**
 * Build a fail-closed simulation request. Execution is intentionally not part of
 * this module; callers must provide an explicitly authorized ngspice runner.
 */
export function prepareSimulation(ir, config = {}) {
  const normalized = validateSimulationConfig(config);
  const netlist = exportSpice(ir);
  const request = {
    simulation_version: 'dsh-schematic-simulation/1.0',
    analysis: Object.freeze(normalized),
    source_execution: 'not-executed',
    reproducibility: Object.freeze({
      netlist_sha256: sha256(netlist),
      runner: Object.freeze({
        kind: 'ngspice',
        authorization: 'explicit-controlled-runner-required',
      }),
    }),
    netlist,
    status: 'ready-for-authorized-runner',
    note: 'ngspice execution requires an explicit controlled runner and is never automatic.',
  };
  Object.freeze(request);
  PREPARED_REQUESTS.add(request);
  // The verified primitive exporter emits only numeric DC sources for V/I rows.
  const hasDcSource = netlist.split('\n').some((line) => /^[VI][A-Za-z0-9_]+ /i.test(line));
  EXECUTION_ELIGIBILITY.set(request, normalized.analysis === 'op' && hasDcSource);
  return request;
}
