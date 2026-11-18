/**
 * Late-bound renderer access.
 *
 * The renderer is a separate task surface. Until its module exists, render
 * actions answer `RENDER_UNAVAILABLE` rather than pretending the IR was drawn.
 */

let cooldownUntil = 0;

export async function loadRenderer() {
  if (Date.now() < cooldownUntil) return null;
  try {
    const module = await import(new URL('../render/index.js', import.meta.url).href);
    const render = module.renderSchematic ?? module.default;
    if (typeof render !== 'function') {
      cooldownUntil = Date.now() + 5_000;
      return null;
    }
    return render;
  } catch {
    cooldownUntil = Date.now() + 5_000;
    return null;
  }
}

export async function rendererAvailable() {
  return (await loadRenderer()) !== null;
}

/**
 * Run the renderer over one IR.
 * @returns {{ svg?: string, source?: string, format: string, report?: unknown, warnings?: string[] }}
 */
export async function renderSchematic(ir, options) {
  const render = await loadRenderer();
  if (render === null) {
    const error = new Error('render module is not built yet');
    error.code = 'RENDER_UNAVAILABLE';
    throw error;
  }
  try {
    return await render(ir, options);
  } catch (error) {
    if (error && typeof error === 'object' && typeof error.code !== 'string')
      error.code = 'RENDER_FAILED';
    throw error;
  }
}
