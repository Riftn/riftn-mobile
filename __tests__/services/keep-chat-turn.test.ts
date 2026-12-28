import { keepChatTurn } from '../../services/keep-chat-turn';

it('drops failed replies after reload but keeps quotes and valid answers', () => {
  const content = 'Something went wrong reaching Riftn data just then. Please try again.';
  const quote = { role: 'user', content };
  const answer = { role: 'assistant', content: 'The network error was temporary.' };
  expect([quote, { role: 'assistant', content }, { ...answer, isError: true }, answer]
    .filter(keepChatTurn)).toEqual([quote, answer]);
});
