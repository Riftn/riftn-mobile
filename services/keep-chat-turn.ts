// Saved conversations retain the reply text but can lose the error flag.
const failures = new Set([
  'Network error talking to the assistant',
  'Something went wrong reaching Riftn data just then. Please try again.',
  'I could not finish looking that up in time. Try asking again, or narrow the question down.',
  'AI features are off. You can turn them on in Settings → Privacy.',
]);

export function keepChatTurn(turn: { role: string; content: string; isError?: boolean }): boolean {
  return turn.role !== 'assistant' || (!turn.isError && !failures.has(turn.content.trim()));
}
