/**
 * Public surface of the standalone schematic runner.
 *
 * The daemon is normally started with `scripts/schematic-runner.mjs`; the
 * exported helpers are shared with the plugin's runner client and tests so the
 * canonical JSON, HMAC and protocol constants cannot drift.
 */
export {
  ARTIFACT_LIMIT_BYTES,
  DEFAULT_SOCKET_PATH,
  MAX_GRANT_TTL_MS,
  MAX_LINE_BYTES,
  NETLIST_LIMIT_BYTES,
  PING_REQUEST_FIELDS,
  RENDER_BACKENDS,
  RENDER_GRANT_FIELDS,
  RENDER_REQUEST_FIELDS,
  RUNNER_PROTOCOL,
  RUNNER_PROTOCOL_VERSION,
  RUNNER_VERSION,
  RUNNER_WIRE_ERROR_CODES,
  RunnerError,
  SIMULATE_GRANT_FIELDS,
  SIMULATE_REQUEST_FIELDS,
  SIMULATION_ANALYSIS,
  SIMULATION_STATUS,
  SOURCE_LIMIT_BYTES,
  buildRenderGrantFacts,
  buildSimulateGrantFacts,
  canonicalJson,
  computeReceipt,
  isVersionText,
  parseRunnerSecret,
  parseSocketPath,
  renderReceiptFacts,
  sha256Hex,
  signHmac,
  simulationReceiptFacts,
  toSecretKey,
  validateOperatingPointSignals,
  verifyHmac,
  verifyReceipt,
} from './protocol.js';
export { createNonceRegistry, verifyGrant } from './auth.js';
export {
  DEFAULT_PATH,
  assertBwrapAvailable,
  assertSvgArtifact,
  buildBwrapArgs,
  createWorkdir,
  readArtifact,
  removeWorkdir,
  resolveBinaries,
  validateArtifactBuffer,
} from './sandbox.js';
export { createFixedExecutor } from './executors.js';
export { createRunnerServer, validateRunnerRequest } from './server.js';
export { main, readRunnerConfig, startRunnerFromEnv } from './cli.js';
