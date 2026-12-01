// Fixture mounted only in the isolated rc.5 cold-resume probe, not shipped.
export const inject = ['tools'];

export function apply(ctx) {
  ctx.effect(() => ctx.tools.restrict({ allow: [] }));
  ctx.effect(() =>
    ctx.on(
      'agent/request',
      async (_event, next) => {
        const config = await next();
        const maxTokens = Math.min(config.maxTokens ?? 128, 128);
        return config.maxTokens === maxTokens ? config : { ...config, maxTokens };
      },
      { prepend: true },
    ),
  );
}
