import { randomUUID } from 'node:crypto';

/** Count only usage reported on the exact native child Session, not its text or history. */
export function watchSpawnOutputUsage(ctx, parent) {
  const parentId = parent?.session?.header?.id;
  if (typeof ctx.on !== 'function' || typeof parentId !== 'string' || !parentId) return null;
  // Register before startActivation; a fast child may finish before its handle returns.
  const childId = randomUUID();
  let assistantMessages = 0;
  let reportedMessages = 0;
  let outputTokens = 0;
  let overflow = false;
  const release = ctx.on('session/event', (session, event) => {
    if (
      event?.type !== 'assistant/message' ||
      session?.header?.id !== childId ||
      session.header.parentSession !== parentId ||
      overflow
    )
      return;
    const n = event.data?.usage?.outputTokens;
    if (!Number.isSafeInteger(++assistantMessages)) {
      overflow = true;
      return;
    }
    if (!Number.isSafeInteger(n) || n < 0) return;
    if (!Number.isSafeInteger(outputTokens + n)) {
      overflow = true;
      return;
    }
    outputTokens += n;
    reportedMessages++;
  });
  return {
    childId,
    close: () => release?.(),
    read(actualChildId) {
      if (actualChildId !== childId || overflow || !reportedMessages) return undefined;
      return {
        source: 'child_assistant_messages',
        output_tokens_observed: outputTokens,
        assistant_messages_observed: assistantMessages,
        messages_reporting_output_tokens: reportedMessages,
      };
    },
  };
}
