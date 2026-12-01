/**
 * Least-privilege policy for schematic Reader and role children.
 *
 * Mount this module inside an Agent Preset and select that preset for the child
 * (`subagents.roles.reader.preset_id`). The child keeps its own prompt and route
 * but cannot call any tool, so image text or model output cannot reach file,
 * shell, network, or credential capabilities.
 *
 * A preset is not a filesystem sandbox: the Host still loads the module and the
 * child shares the Host process. This only removes tool authority.
 */
export const name = 'dsh-electronic-schematic/child-policy';

export const inject = ['tools'];

export function apply(ctx) {
  ctx.effect(() => ctx.tools.restrict({ allow: [] }));
}
