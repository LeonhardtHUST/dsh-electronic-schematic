/**
 * Client bundle entry: register the lazy module factory with the page loader.
 *
 * The bundle is built as a classic script (no imports or exports), matching
 * the `window.__ModuleLoader__.load({ id, factory })` contract used by shipped
 * DSH client bundles. React comes from the loader's module table.
 */
import { CLIENT_ID } from './helpers.js';
import { createPlugin } from './plugin.js';

if (typeof window !== 'undefined' && window.__ModuleLoader__ !== undefined) {
  window.__ModuleLoader__.load({
    id: CLIENT_ID,
    factory(require) {
      return createPlugin(require('react'));
    },
  });
}
