/** Effective activation for a live agent. The Set stores only temporary activation. */
export function activationState(config, active, agent, autoActivation, options) {
  const mode = config.enabled === false ? 'off' : (config.activation ?? 'auto');
  const hasSession = typeof agent?.id === 'string' && agent.id.length > 0;
  const held =
    hasSession &&
    (active.has(agent.id) || (mode === 'auto' && autoActivation?.has(agent, options)));
  return {
    mode,
    enabled: mode !== 'off',
    active: hasSession && (mode === 'always' || (mode !== 'off' && held)),
    canActivateFromModel: hasSession && mode === 'auto' && !held,
    canDeactivateFromModel: (mode === 'auto' || mode === 'explicit') && held,
  };
}
