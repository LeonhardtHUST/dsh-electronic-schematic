/**
 * Optional Config schema for the installed DSH.
 *
 * The plugin is installed outside the DSH source tree, so schemastery is
 * resolved from the running installation rather than assumed as a local
 * dependency. When it is unavailable the plugin still loads; the schema is
 * then absent and `save_settings` reports the limitation.
 */
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function loadConfigSchema() {
  const anchor = process.env.DSH_INSTALL_DIR;
  if (typeof anchor !== 'string' || anchor.length === 0) return undefined;
  let resolved;
  try {
    const require = createRequire(join(anchor, 'package.json'));
    resolved = require.resolve('@deepseek-ai/schemastery');
  } catch {
    return undefined;
  }
  let module;
  try {
    module = await import(pathToFileURL(resolved).href);
  } catch {
    return undefined;
  }
  const z = module.default ?? module;
  if (typeof z?.object !== 'function') return undefined;
  return z.object({
    enabled: z.boolean().default(true),
    activation: z.string().default('auto'),
    preset: z.string().default('default'),
    backend: z.string().default('auto'),
    diagramContext: z.string().default('textbook_concept'),
    maxImages: z.number().step(1).min(1).max(8).default(4),
    readerMode: z.string().default('follow_main_session'),
    readerCatalogProvider: z.string().default(''),
    readerCatalogModel: z.string().default(''),
    readerCustomProvider: z.string().default(''),
    readerCustomModel: z.string().default(''),
    readerThinking: z.string().default('inherit'),
    readerEffort: z.string().default(''),
    readerPreset: z.string().default(''),
    subagentsEnabled: z.boolean().default(false),
    allowBackendExecution: z.boolean().default(false),
    // The runner HMAC secret is environment-only (DSH_SCHEMATIC_RUNNER_SECRET)
    // and intentionally absent from the persisted schema.
    runnerSocket: z.string().default(''),
    reader: z.any().default(null),
    render: z.any().default({}),
  });
}

export async function tryLoadConfigSchema() {
  try {
    return await loadConfigSchema();
  } catch {
    return undefined;
  }
}
