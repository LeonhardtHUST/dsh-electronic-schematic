import { createHash } from 'node:crypto';
import { exportSpice } from './spice.js';

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

const ANALYSES = new Set(['op', 'tran', 'ac']);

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
  const analysis = config.analysis ?? 'op';
  if (!ANALYSES.has(analysis))
    throw new SimulationConfigError(
      'SIMULATION_UNSUPPORTED',
      `unsupported analysis: ${String(analysis)}`,
    );
  if (analysis === 'tran') {
    for (const key of ['step', 'stop'])
      if (!Number.isFinite(config[key]) || config[key] <= 0)
        invalid(`tran ${key} must be positive`);
  }
  if (analysis === 'ac') {
    if (!['dec', 'oct', 'lin'].includes(config.sweep)) invalid('ac sweep must be dec, oct or lin');
    if (!Number.isFinite(config.points) || config.points <= 0)
      invalid('ac points must be positive');
    for (const key of ['start', 'stop'])
      if (!Number.isFinite(config[key]) || config[key] <= 0) invalid(`ac ${key} must be positive`);
  }
  return { ...config, analysis };
}

/**
 * Build a fail-closed simulation request. Execution is intentionally not part of
 * this module; callers must provide an explicitly authorized ngspice runner.
 */
export function prepareSimulation(ir, config = {}) {
  const normalized = validateSimulationConfig(config);
  const netlist = exportSpice(ir);
  return {
    simulation_version: 'dsh-schematic-simulation/1.0',
    analysis: normalized,
    source_execution: 'not-executed',
    reproducibility: {
      netlist_sha256: sha256(netlist),
      runner: { kind: 'ngspice', authorization: 'explicit-controlled-runner-required' },
    },
    netlist,
    status: 'ready-for-authorized-runner',
    note: 'ngspice execution requires an explicit controlled runner and is never automatic.',
  };
}
