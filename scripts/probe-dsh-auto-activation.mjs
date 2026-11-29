#!/usr/bin/env node
/** Locked rc.5 service integration with synthetic inbox/turn events; never opens a model request. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { apply } from '../src/host/plugin.js';

const version = '0.2.2-rc.5';
const dsh = process.env.DSH_INSTALL_DIR;
assert.equal(process.argv.length, 2);
assert.ok(dsh && isAbsolute(dsh));
const manifestPath = join(dsh, 'package.json');
const manifest = (file) => JSON.parse(readFileSync(file, 'utf8'));
assert.equal(manifest(manifestPath).name, '@deepseek-ai/dsh');
assert.equal(manifest(manifestPath).version, version);
const require = createRequire(manifestPath);
const load = (name) => import(pathToFileURL(require.resolve(name)).href);
for (const name of [
  '@deepseek-ai/dsh-tools',
  '@deepseek-ai/dsh-system-prompt',
  '@deepseek-ai/dsh-commands',
]) {
  assert.equal(manifest(require.resolve(`${name}/package.json`)).version, version);
}
const { Context } = await load('@deepseek-ai/cordis');
const { SystemPrompt } = await load('@deepseek-ai/dsh-system-prompt');
const { ToolsService } = await load('@deepseek-ai/dsh-tools');
const { CommandRuntime } = await load('@deepseek-ai/dsh-commands');
const ctx = new Context();
const promptFiber = ctx.plugin(SystemPrompt, {
  includeHarnessIdentity: false,
  includeRuntimeContext: false,
});
await promptFiber.await();
const toolFiber = ctx.plugin(ToolsService);
await toolFiber.await();
const releaseExecutor = ctx.tools.setExecutor({
  describe: (definitions) => ({ schemas: definitions }),
  execute: () => assert.fail('No backend or tool batch should run.'),
});
const commandFiber = ctx.plugin(CommandRuntime);
await commandFiber.await();
const plugin = ctx.plugin(
  { name: 'schematic-local-probe', inject: ['commands', 'tools', 'systemPrompt'], apply },
  {},
);
await plugin.await();
const agent = { id: 'probe-agent', session: {} };
const other = { id: agent.id, session: {} };
const signal = new AbortController().signal;
const modelSelection = { provider: 'not-a-provider', model: 'not-a-model' };
const toolSets = [];
function message(id, text, kind = 'user') {
  return { id, role: 'user', source: { kind }, content: [{ type: 'text', text }] };
}
function claim(agent, turn, message) {
  ctx.emit('agent/inbox/claimed', { agent, turn, message });
}
async function assembly(scope = agent) {
  const toolSet = await ctx.tools.resolve({ agent: scope, signal, modelSelection });
  toolSets.push(toolSet);
  return {
    toolSet,
    ...(await ctx.systemPrompt.assemble({ scope, agent: scope, signal, modelSelection, toolSet })),
  };
}
const heavy = (value) => value.tools.some(({ name }) => name === 'schematic');
const section = (value) => value.sections.find(({ name }) => name === 'schematic:gate')?.text;
function check(value, expected) {
  assert.equal(heavy(value), expected);
  assert.equal(Boolean(section(value)), expected);
}
function enter(turn, messages, final = messages) {
  const decision = { kind: 'enter', messages: final };
  return ctx.waterfall(
    'agent/pre-step',
    { agent, turn, step: 1, signal, messages, modelSelection },
    async () => decision,
  );
}
try {
  const ordinary = message('ordinary', 'Please summarize this article about circuit diagrams.');
  claim(agent, 1, ordinary);
  check(await assembly(), false);
  const direct = message('direct', 'Please draw this schematic');
  claim(agent, 2, direct);
  const admitted = await assembly();
  check(admitted, true);
  check(await assembly(other), false);
  assert.equal(section(await ctx.systemPrompt.assemble({ scope: agent, agent })), '');
  const candidate = ctx.tools.get('schematic', agent, admitted.toolSet);
  assert.ok(candidate);
  assert.equal(
    (await candidate.execute({ action: 'examples' }, { agent, signal })).error.code,
    'SCHEMATIC_INACTIVE',
  );
  await enter(2, [direct]);
  const executed = await candidate.execute(
    { action: 'examples', options: { name: 'rc' } },
    { agent, signal },
  );
  assert.equal(executed.ok, true);
  assert.equal(executed.data.examples[0].name, 'rc');
  await enter(2, []);
  check(await assembly(), true);
  ctx.emit('session/event', agent.session, { type: 'turn/end', data: { turn: 1 } });
  check(await assembly(), true);
  ctx.emit('session/event', agent.session, { type: 'turn/end', data: { turn: 2 } });
  check(await assembly(), false);

  claim(agent, 3, direct);
  const frozen = await assembly();
  await enter(3, [direct], [ordinary]);
  // The service snapshot keeps the already-admitted schema, but fresh
  // assembly and the execution-time guard refuse the revoked lease.
  check(frozen, true);
  check(await assembly(), false);
  const definition = ctx.tools.get('schematic', agent, frozen.toolSet);
  assert.ok(definition);
  const denied = await definition.execute({ action: 'status' }, { agent, signal });
  assert.equal(denied.error.code, 'SCHEMATIC_INACTIVE');
  claim(agent, 4, message('internal', 'Please draw this schematic', 'runtime-context'));
  check(await assembly(), false);
  console.log(
    JSON.stringify(
      {
        dsh: version,
        scope: 'actual-tools-and-prompt-services-synthetic-agent-events-no-provider',
        ordinary_turn: 'no_heavy_schema_or_prompt',
        direct_intent: 'admitted_before_pre_step',
        execution_guard: 'denied_while_pending_local_example_after_acceptance',
        same_turn: 'retained',
        after_turn_end: 'released',
        other_agent: 'inactive',
        discarded_input: 'frozen_schema_retained_fresh_assembly_and_execution_denied',
      },
      null,
      2,
    ),
  );
} finally {
  for (const toolSet of toolSets) toolSet.dispose();
  plugin.dispose();
  releaseExecutor();
  commandFiber.dispose();
  toolFiber.dispose();
  promptFiber.dispose();
}
