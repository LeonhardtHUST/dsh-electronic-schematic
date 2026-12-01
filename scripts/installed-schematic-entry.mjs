import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Only load from a caller-designated isolated test profile, not the running profile. */
export async function installedSchematicEntry(profile) {
  assert.ok(isAbsolute(profile), 'Pass the absolute path of the isolated test profile');
  const root = realpathSync(profile);
  const pkg = 'dsh-electronic-schematic';
  const require = createRequire(join(root, 'package.json'));
  const entry = realpathSync(require.resolve(pkg));
  const fromModules = relative(join(root, 'node_modules'), entry);
  assert.ok(
    fromModules && !isAbsolute(fromModules) && fromModules.split(sep)[0] !== '..',
    'Entry must resolve inside the explicit test profile',
  );
  assert.equal(basename(entry), 'index.js');
  const info = JSON.parse(readFileSync(join(dirname(entry), 'package.json'), 'utf8'));
  assert.equal(info.name, pkg);
  assert.equal(info.version, '0.1.0');
  const plugin = await import(pathToFileURL(entry).href);
  assert.equal(plugin.name, pkg);
  assert.ok(plugin.Config, 'Installed Host config schema must load');
  return plugin;
}
