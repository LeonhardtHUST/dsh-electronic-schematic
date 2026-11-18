/**
 * dsh-electronic-schematic — Host entry.
 *
 * Reading, writing, and auditing schematics share one validated IR. The Host
 * registers a tiny activation gate and a conditional workbench tool; all
 * actions go through the same operation layer as the `/schematic` command.
 */
import { apply, inject } from './src/host/plugin.js';
import { tryLoadConfigSchema } from './src/host/config-schema.js';

export const name = 'dsh-electronic-schematic';
export { apply, inject };

/** Optional Config schema resolved from the running installation. */
export const Config = await tryLoadConfigSchema();
