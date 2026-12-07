/**
 * Fixed backend executors for the standalone runner.
 *
 * Every command and argument below is a constant. Request data only selects one
 * of these branches and supplies the source/netlist bytes written into the
 * sandbox work directory.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fail, isVersionText } from './protocol.js';
import {
  assertExit,
  createWorkdir,
  readArtifact,
  removeWorkdir,
  resolveBinaries,
  runBwrapCommand,
} from './sandbox.js';

function budget(deadline) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) fail('RUNNER_BACKEND_FAILED', 'execution budget exhausted');
  return remaining;
}

function sanitizeVersion(value, fallback) {
  const line = String(value ?? '')
    .split('\n')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .pop();
  const version = (line || fallback).slice(0, 120);
  return isVersionText(version) ? version : fallback;
}

function parseOperatingPoint(text) {
  const signals = [];
  const seen = new Set();
  const add = (name, value) => {
    if (!Number.isFinite(value) || seen.has(name)) return;
    seen.add(name);
    signals.push({ name, values: [value] });
  };
  const number = '([-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?)';
  const voltagePart = text.split(/Node\s+Voltage/iu)[1]?.split(/Source\s+Current/iu)[0] ?? '';
  for (const match of voltagePart.matchAll(
    new RegExp(`^\\s*([A-Za-z_][\\w().#-]*)\\s+${number}\\s*$`, 'gmu'),
  )) {
    add(`v(${match[1].toLowerCase()})`, Number(match[2]));
  }
  const currentPart = text.split(/Source\s+Current/iu)[1] ?? '';
  for (const match of currentPart.matchAll(
    new RegExp(`^\\s*([A-Za-z_][\\w().#-]*#branch)\\s+${number}\\s*$`, 'gmu'),
  )) {
    add(`i(${match[1].slice(0, -7).toLowerCase()})`, Number(match[2]));
  }
  if (!signals.length) fail('RUNNER_BACKEND_FAILED', 'ngspice produced no operating-point signals');
  if (signals.length > 256) fail('RUNNER_BACKEND_FAILED', 'ngspice produced too many signals');
  return signals;
}

/** Build the production executor: fixed commands, bubblewrap, bounded artifacts. */
export function createFixedExecutor({ env = process.env } = {}) {
  const binaries = resolveBinaries(env);
  const schemdrawPath = binaries.schemdrawPath;

  async function executeRender({ backend, source, timeoutMs, signal }) {
    if (typeof source !== 'string' || source.length === 0)
      fail('RUNNER_REQUEST_INVALID', 'render source must be a non-empty string');
    const deadline = Date.now() + timeoutMs;
    const workdir = createWorkdir('dsh-schematic-runner-');
    try {
      if (backend === 'circuitikz') {
        writeFileSync(join(workdir, 'diagram.tex'), source, 'utf8');
        const tex = await runBwrapCommand({
          workdir,
          command: binaries.latex,
          args: ['-interaction=nonstopmode', '-halt-on-error', '-no-shell-escape', 'diagram.tex'],
          timeoutMs: budget(deadline),
          signal,
          env,
          label: 'latex',
        });
        assertExit(tex, 'latex');
        const svgRun = await runBwrapCommand({
          workdir,
          command: binaries.dvisvgm,
          args: ['--bbox=min', '--output=diagram.svg', 'diagram.dvi'],
          timeoutMs: budget(deadline),
          signal,
          env,
          label: 'dvisvgm',
        });
        assertExit(svgRun, 'dvisvgm');
        const artifact = readArtifact(join(workdir, 'diagram.svg'));
        const version = sanitizeVersion(
          /This is pdfTeX, Version ([^\s]+)/u.exec(tex.stdout)?.[1],
          'pdfTeX',
        );
        return { format: 'svg', artifact, version };
      }
      if (backend === 'schemdraw') {
        const probe = await runBwrapCommand({
          workdir,
          command: binaries.python,
          args: ['-c', 'import schemdraw; print(schemdraw.__version__)'],
          timeoutMs: Math.min(15_000, budget(deadline)),
          signal,
          env,
          schemdrawPath,
          label: 'schemdraw probe',
        });
        assertExit(probe, 'schemdraw probe');
        writeFileSync(join(workdir, 'diagram.py'), source, 'utf8');
        const run = await runBwrapCommand({
          workdir,
          command: binaries.python,
          args: ['-B', 'diagram.py'],
          timeoutMs: budget(deadline),
          signal,
          env,
          schemdrawPath,
          label: 'schemdraw',
        });
        assertExit(run, 'schemdraw');
        const artifact = readArtifact(join(workdir, 'diagram.svg'));
        const probeVersion = sanitizeVersion(probe.stdout, 'schemdraw');
        return {
          format: 'svg',
          artifact,
          version: sanitizeVersion(`schemdraw ${probeVersion}`, 'schemdraw'),
        };
      }
      fail('RUNNER_REQUEST_INVALID', 'render backend must be circuitikz or schemdraw');
    } finally {
      removeWorkdir(workdir);
    }
  }

  async function executeSimulate({ analysis, netlist, timeoutMs, signal }) {
    if (analysis !== 'op')
      fail('RUNNER_REQUEST_INVALID', 'only operating-point analysis is supported');
    if (typeof netlist !== 'string' || netlist.length === 0)
      fail('RUNNER_REQUEST_INVALID', 'simulation netlist must be a non-empty string');
    const deadline = Date.now() + timeoutMs;
    const workdir = createWorkdir('dsh-schematic-runner-sim-');
    try {
      // Same fixed transformation as the plugin's prepareSimulation output.
      const deck = netlist.replace(/\n\.end\n?$/u, '\n.op\n.end\n');
      writeFileSync(join(workdir, 'run.cir'), deck, 'utf8');
      const probe = await runBwrapCommand({
        workdir,
        command: binaries.ngspice,
        args: ['--version'],
        timeoutMs: Math.min(10_000, budget(deadline)),
        signal,
        env,
        label: 'ngspice probe',
      });
      const run = await runBwrapCommand({
        workdir,
        command: binaries.ngspice,
        args: ['-b', 'run.cir'],
        timeoutMs: budget(deadline),
        signal,
        env,
        label: 'ngspice',
      });
      assertExit(run, 'ngspice');
      const text = `${run.stdout}\n${run.stderr}`;
      const versionText = `${probe.stdout}\n${probe.stderr}`;
      const signals = parseOperatingPoint(text);
      const version = sanitizeVersion(/ngspice-\d+(?:\.\d+)*/iu.exec(versionText)?.[0], 'ngspice');
      return { signals, version };
    } finally {
      removeWorkdir(workdir);
    }
  }

  return async function execute(request) {
    if (request?.signal?.aborted)
      fail('RUNNER_DENIED', 'execution was cancelled before it started');
    if (request?.op === 'render') return executeRender(request);
    if (request?.op === 'simulate') return executeSimulate(request);
    fail('RUNNER_REQUEST_INVALID', 'op must be render or simulate');
  };
}
