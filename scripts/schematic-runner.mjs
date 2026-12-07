#!/usr/bin/env node
/**
 * Start the standalone schematic runner daemon.
 *
 * Configuration comes from the environment; see docs/RUNNER-DEPLOYMENT.md and
 * `node scripts/schematic-runner.mjs --help`.
 */
import { main } from '../src/runner/cli.js';

const server = await main();
if (server === null && process.exitCode === undefined) process.exitCode = 0;
