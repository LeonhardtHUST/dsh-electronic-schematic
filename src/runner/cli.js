/**
 * Process entry point for the standalone schematic runner.
 *
 * Configuration is read from the environment only:
 *   DSH_SCHEMATIC_RUNNER_SECRET  (required, 32+ bytes hex/base64)
 *   DSH_SCHEMATIC_RUNNER_SOCKET  (optional; defaults to $XDG_RUNTIME_DIR/dsh-schematic-runner-<uid>/runner.sock or /tmp/...)
 */
import { parseRunnerSecret, parseSocketPath } from './protocol.js';
import { createFixedExecutor } from './executors.js';
import { createRunnerServer } from './server.js';

export function readRunnerConfig(env = process.env) {
  return {
    secret: parseRunnerSecret(env.DSH_SCHEMATIC_RUNNER_SECRET),
    socketPath: parseSocketPath(env.DSH_SCHEMATIC_RUNNER_SOCKET, { env }),
    socketPathIsDefault: env.DSH_SCHEMATIC_RUNNER_SOCKET === undefined,
  };
}

function stderrLogger(entry) {
  try {
    process.stderr.write(`${JSON.stringify(entry)}\n`);
  } catch {
    // Logging must never take the daemon down.
  }
}

/**
 * Validate configuration, build the fixed-command executor and start listening.
 * No backend dependency is probed here: a missing backend or bubblewrap fails
 * the corresponding request closed instead of running unsandboxed.
 */
export async function startRunnerFromEnv({ env = process.env, logger = stderrLogger } = {}) {
  const { secret, socketPath, socketPathIsDefault } = readRunnerConfig(env);
  const executor = createFixedExecutor({ env });
  const server = createRunnerServer({
    secret,
    socketPath,
    executor,
    logger,
    ensureParent: socketPathIsDefault,
  });
  await server.start();
  logger({ event: 'runner-started', socket_path: socketPath, pid: process.pid });
  return server;
}

export async function main({ env = process.env, argv = process.argv.slice(2) } = {}) {
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(
      [
        'usage: schematic-runner',
        '',
        'Environment:',
        '  DSH_SCHEMATIC_RUNNER_SECRET  required shared HMAC secret (32+ UTF-8 bytes, used verbatim)',
        '  DSH_SCHEMATIC_RUNNER_SOCKET  Unix socket path (default $XDG_RUNTIME_DIR/dsh-schematic-runner-<uid>/runner.sock)',
        '  DSH_SCHEMATIC_BWRAP          bubblewrap binary (default bwrap)',
        '  DSH_SCHEMATIC_BWRAP_PROC     proc mode: mount (default), tmpfs, or none',
        '  DSH_SCHEMATIC_LATEX          latex binary (default latex)',
        '  DSH_SCHEMATIC_DVISVGM        dvisvgm binary (default dvisvgm)',
        '  DSH_SCHEMATIC_PYTHON         python3 binary (default python3)',
        '  DSH_SCHEMATIC_NGSPICE        ngspice binary (default ngspice)',
        '  DSH_SCHEMATIC_SCHEMDRAW_PATH read-only Schemdraw install path (optional)',
        '',
      ].join('\n'),
    );
    return null;
  }

  let server;
  try {
    server = await startRunnerFromEnv({ env, logger: stderrLogger });
  } catch (error) {
    process.stderr.write(
      `schematic-runner: ${error?.code ?? 'ERROR'}: ${error?.message ?? 'startup failed'}\n`,
    );
    process.exitCode = 1;
    return null;
  }
  const stop = (signal) => {
    stderrLogger({ event: 'runner-stopping', signal });
    void server.close().then(() => {
      stderrLogger({ event: 'runner-stopped' });
    });
  };
  process.once('SIGINT', () => stop('SIGINT'));
  process.once('SIGTERM', () => stop('SIGTERM'));
  return server;
}
