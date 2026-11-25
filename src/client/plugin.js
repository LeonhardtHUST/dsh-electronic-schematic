/** Cordis client plugin assembly for the schematic workbench. */
import { createCommands } from './command-client.js';
import { CLIENT_ID, LOCALE_NS, PANEL_ID } from './helpers.js';
import { en, zh } from './locales.js';
import { createWorkbench } from './workbench.js';

/**
 * Build the client plugin object for one React instance.
 * @param {object} React - React from the page module table.
 * @returns {{inject: string[], apply: (ctx: object) => void}}
 */
export function createPlugin(React) {
  return {
    inject: ['slots', 'locale', 'remote', 'remote.commands'],
    apply(ctx) {
      const commands = createCommands(ctx);
      const { Workbench, WorkbenchIcon } = createWorkbench({ React, commands });
      ctx.effect(
        () => ctx.locale.register(LOCALE_NS, { zh, en }),
        `${CLIENT_ID}: locale dictionaries`,
      );
      const t = ctx.locale.bind(LOCALE_NS);
      ctx.slots.inject('main', () =>
        ctx.slots.register(
          {
            name: 'main',
            key: PANEL_ID,
            locale: LOCALE_NS,
          },
          Workbench,
        ),
      );
      ctx.slots.inject('sidebar.panellist', () =>
        ctx.slots.register(
          {
            name: 'sidebar.panellist',
            id: PANEL_ID,
            order: 10,
            label: () => t('title'),
            locale: LOCALE_NS,
          },
          WorkbenchIcon,
        ),
      );
    },
  };
}
