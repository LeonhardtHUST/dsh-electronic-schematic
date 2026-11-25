import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { prepareSimulation } from '/mnt/d/projects/github/dsh-electronic-schematic/src/core/simulation.js';
import { executeSimulation } from '/mnt/d/projects/github/dsh-electronic-schematic/src/core/simulation-runner.js';

const workdir = '/tmp/rlc-op';
const fixture =
  '/mnt/d/projects/github/dsh-electronic-schematic/tests/fixtures/rlc-series-parallel.ir.json';
const ir = JSON.parse(readFileSync(fixture, 'utf8'));
const request = prepareSimulation(ir, { analysis: 'op' });
writeFileSync(`${workdir}/schematic.cir`, request.netlist);
const runNetlist = request.netlist.replace(/\n\.end\n?$/, '\n.op\n.end\n');
writeFileSync(`${workdir}/run.cir`, runNetlist);

function runNgspice({ netlist }) {
  if (netlist !== request.netlist) throw new Error('runner received a different netlist');
  const run = netlist.replace(/\n\.end\n?$/, '\n.op\n.end\n');
  writeFileSync(`${workdir}/run.cir`, run);
  const result = spawnSync('ngspice', ['-b', 'run.cir'], {
    cwd: workdir,
    encoding: 'utf8',
    timeout: 30000,
  });
  writeFileSync(`${workdir}/ngspice.out`, `${result.stdout ?? ''}${result.stderr ?? ''}`);
  if (result.status !== 0) throw new Error(`ngspice exited ${result.status}`);
  const text = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  const node = (name) => {
    const match = text.match(new RegExp(`^\\s*${name}\\s+(-?[0-9.]+e[+-]?[0-9]+)\\s*$`, 'mi'));
    if (!match) throw new Error(`missing node ${name}`);
    return Number(match[1]);
  };
  const branch = (name) => {
    const match = text.match(
      new RegExp(`^\\s*${name}#branch\\s+(-?[0-9.]+e[+-]?[0-9]+)\\s*$`, 'mi'),
    );
    if (!match) throw new Error(`missing branch ${name}`);
    return Number(match[1]);
  };
  return {
    status: 'completed',
    version: 'ngspice-42',
    signals: [
      { name: 'v(vin)', values: [node('vin')] },
      { name: 'v(vout)', values: [node('vout')] },
      { name: 'i(v1)', values: [branch('v1')] },
      { name: 'i(l1)', values: [branch('l1')] },
    ],
  };
}

const receipt = await executeSimulation(request, { runner: runNgspice });
writeFileSync(`${workdir}/simulation.json`, `${JSON.stringify(receipt, null, 2)}\n`);
console.log(
  JSON.stringify({ netlist_sha256: request.reproducibility.netlist_sha256, receipt }, null, 2),
);
