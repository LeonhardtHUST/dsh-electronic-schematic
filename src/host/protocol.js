/**
 * Stable wire protocol shared by the `/schematic` command and the model tools.
 *
 * Every operation answers one JSON envelope. The command returns that envelope
 * as `CommandResult.text`; the UI parses it instead of treating prose as data.
 */

export const ACTIONS = Object.freeze([
  'status',
  'activate',
  'deactivate',
  'examples',
  'validate',
  'report',
  'components_csv',
  'erc',
  'simulate',
  'simulate_execute',
  'preset',
  'power',
  'catalog',
  'route',
  'netlist',
  'render',
  'draw_text',
  'render_execute',
  'confirm_execution',
  'confirm_crossing',
  'reader',
  'role',
  'settings',
  'save_settings',
]);

export class ProtocolError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'ProtocolError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

export function ok(data) {
  return { ok: true, data };
}

export function fail(code, message, details) {
  const error = {
    code: String(code || 'CORE_ERROR'),
    message: String(message || 'operation failed'),
  };
  if (details !== undefined) error.details = details;
  return { ok: false, error };
}

export function stringifyEnvelope(envelope) {
  return JSON.stringify(envelope);
}

/** One JSON-safe object with only own enumerable string keys. */
export function requireRequest(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new ProtocolError('INVALID_REQUEST', 'request must be a JSON object');
  }
  const action = value.action;
  if (typeof action !== 'string' || !ACTIONS.includes(action)) {
    throw new ProtocolError('UNKNOWN_ACTION', `action must be one of: ${ACTIONS.join(', ')}`);
  }
  const execution = action === 'simulate_execute' || action === 'render_execute';
  if (execution && Object.keys(value).some((key) => !['action', 'ir', 'options'].includes(key))) {
    throw new ProtocolError(
      'INVALID_REQUEST',
      'execution accepts only an IR and operation options',
    );
  }
  if (
    value.ir !== undefined &&
    (value.ir === null || typeof value.ir !== 'object' || Array.isArray(value.ir))
  ) {
    throw new ProtocolError('INVALID_REQUEST', 'ir must be a JSON object');
  }
  if (
    value.options !== undefined &&
    (value.options === null || typeof value.options !== 'object' || Array.isArray(value.options))
  ) {
    throw new ProtocolError('INVALID_REQUEST', 'options must be a JSON object');
  }
  if (execution) return { action, ir: value.ir, options: value.options ?? {} };
  // Keep this action from accepting an IR, a free-form prompt, or runner options.
  if (action === 'draw_text') {
    if (Object.keys(value).some((key) => key !== 'action' && key !== 'options'))
      throw new ProtocolError('INVALID_REQUEST', 'draw_text accepts only operation options');
    return { action, options: value.options ?? {} };
  }
  if (value.prompt !== undefined && typeof value.prompt !== 'string') {
    throw new ProtocolError('INVALID_REQUEST', 'prompt must be a string');
  }
  if (value.role !== undefined && typeof value.role !== 'string') {
    throw new ProtocolError('INVALID_REQUEST', 'role must be a string');
  }
  return {
    action,
    ir: value.ir,
    options: value.options ?? {},
    prompt: value.prompt,
    role: value.role,
  };
}

/**
 * Parse the text after `/schematic`.
 * Accepted forms: a JSON request object, or one bare action name.
 */
export function parseCommandLine(line) {
  const text = String(line ?? '').trim();
  if (text === '')
    throw new ProtocolError('INVALID_JSON', 'expected a JSON request after /schematic');
  if (text.startsWith('{')) {
    let value;
    try {
      value = JSON.parse(text);
    } catch {
      throw new ProtocolError('INVALID_JSON', 'request is not valid JSON');
    }
    return requireRequest(value);
  }
  if (ACTIONS.includes(text)) return { action: text, options: {} };
  throw new ProtocolError('INVALID_JSON', 'expected a JSON object or one action name');
}

/** Reject request fields the operation layer does not understand. */
export function assertKnownFields(request, allowed) {
  for (const key of Object.keys(request)) {
    if (!allowed.includes(key)) {
      throw new ProtocolError('INVALID_REQUEST', `unknown request field: ${key}`);
    }
  }
}

export function actionOptions(request, allowed) {
  const options = request.options ?? {};
  for (const key of Object.keys(options)) {
    if (!allowed.includes(key)) {
      throw new ProtocolError('INVALID_REQUEST', `unknown option: ${key}`);
    }
  }
  return options;
}

export function requireString(value, label, { nonEmpty = true } = {}) {
  if (typeof value !== 'string' || (nonEmpty && value.trim() === '')) {
    throw new ProtocolError('INVALID_REQUEST', `${label} must be a non-empty string`);
  }
  return value;
}
