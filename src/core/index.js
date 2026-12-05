export { validateIR, validateRoutingConfig, defaultModelRouting } from './data.js';
export { analyzeIR, extractTopology, validateTerminalNets, UnionFind } from './topology.js';
export { compareTerminalReadback } from './connectivity-readback.js';
export {
  resolvePreset,
  resolveProfile,
  selectSymbol,
  resolvePower,
  checkPowerIntegrity,
  CIRCUIT_CONTROLS,
} from './policies.js';
export {
  inferConvention,
  resolveCrossing,
  resolveEvents,
  crossingGlyph,
  CONVENTIONS,
} from './crossings.js';
export { resolveReader, resolveRole, asAgentOptions, ModelRouteError } from './routing.js';
export { exportSpice } from './spice.js';
export { runERC } from './erc.js';
export { exportComponentsCsv } from './components-csv.js';
export { prepareSimulation, validateSimulationConfig } from './simulation.js';
export { executeSimulation } from './simulation-runner.js';
export {
  IR_VERSION,
  IRLifecycleError,
  inspectIRVersion,
  validateIRLifecycle,
  migrateIR,
  canonicalIR,
  hashIR,
  topologyFingerprint,
  createIRRevision,
  applyCrossingConfirmation,
  applyRenderRevision,
  validateIRRevision,
} from './ir-lifecycle.js';
