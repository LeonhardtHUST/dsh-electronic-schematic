/**
 * Thin command client over the Host Remote.
 *
 * The Host registers `/schematic`; this module builds the line, calls
 * `ctx.remote.commands.execute(sessionId, line, attachments)`, and reduces the
 * Remote envelope plus its JSON text payload to one result shape the view can
 * render without knowing the transport.
 */
import { buildSchematicLine, unwrapRemoteResult } from './helpers.js';

/**
 * @param {{remote?: {commands?: {execute?: Function}}}} ctx - client context.
 * @returns {{execute: (sessionId: string, request: object, attachments?: unknown[]) => Promise<object>}}
 */
export function createCommands(ctx) {
  const commands = ctx?.remote?.commands;
  return {
    /**
     * @param {string} sessionId
     * @param {object} request
     * @param {unknown[]} [attachments]
     */
    async execute(sessionId, request, attachments) {
      if (typeof sessionId !== 'string' || sessionId === '') {
        return {
          ok: false,
          error: { code: 'NO_SESSION', message: 'No session selected' },
        };
      }
      if (commands === undefined || typeof commands.execute !== 'function') {
        return {
          ok: false,
          error: { code: 'REMOTE_UNAVAILABLE', message: 'The command Remote is unavailable' },
        };
      }
      let remote;
      try {
        remote = await commands.execute(sessionId, buildSchematicLine(request), attachments ?? []);
      } catch (error) {
        return {
          ok: false,
          error: {
            code: 'REMOTE_FAILED',
            message: String(error?.message ?? error),
          },
        };
      }
      return unwrapRemoteResult(remote);
    },
  };
}
