import assert from 'node:assert/strict';
import test from './unix-test.mjs';
import { createRunnerClient } from '../../src/host/runner-client.js';
import { sha256Hex } from '../../src/runner/protocol.js';
import {
  NETLIST,
  RENDER_SOURCE,
  SECRET,
  renderArtifact,
  simulationSignals,
  startTestServer,
} from './harness.mjs';

test('the plugin runner client interoperates with this daemon', async (t) => {
  const { socketPath } = await startTestServer(t, {
    executor: async ({ op }) =>
      op === 'render'
        ? { format: 'svg', artifact: renderArtifact(), version: 'compat-backend-1' }
        : { version: 'ngspice-42', signals: simulationSignals() },
  });
  const client = createRunnerClient({
    env: {
      DSH_SCHEMATIC_RUNNER_SECRET: SECRET,
      DSH_SCHEMATIC_RUNNER_SOCKET: socketPath,
    },
  });

  const health = await client.health();
  assert.equal(health.ok, true);
  assert.equal(health.protocol, 'dsh-schematic-runner/1');

  const grant = client.issueGrant({
    backend: 'circuitikz',
    source_sha256: sha256Hex(RENDER_SOURCE),
    topology_fingerprint: 'b'.repeat(64),
    timeout_ms: 5000,
  });
  const rendered = await client.render({
    backend: 'circuitikz',
    source: RENDER_SOURCE,
    timeoutMs: 5000,
    grant,
  });
  assert.equal(rendered.format, 'svg');
  assert.equal(rendered.artifact.toString('utf8'), RENDER_SOURCE);
  assert.equal(rendered.source_sha256, sha256Hex(RENDER_SOURCE));
  assert.equal(rendered.version, 'compat-backend-1');

  const simulationGrant = client.issueGrant({
    analysis: 'op',
    netlist_sha256: sha256Hex(NETLIST),
    topology_fingerprint: 'b'.repeat(64),
    timeout_ms: 5000,
  });
  const simulated = await client.simulate({
    analysis: 'op',
    netlist: NETLIST,
    timeoutMs: 5000,
    grant: simulationGrant,
  });
  assert.equal(simulated.status, 'completed');
  assert.equal(simulated.version, 'ngspice-42');
  assert.deepEqual(simulated.signals, simulationSignals());
});
