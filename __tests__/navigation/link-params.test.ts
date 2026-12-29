/**
 * A link picks the chat; the person does the writing. Run through React
 * Navigation's real matcher, which copies every query word onto the screen.
 */
jest.mock('expo-linking', () => ({
  createURL: (path: string) => `dehub://${String(path).replace(/^\/+/, '')}`,
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  getInitialURL: jest.fn().mockResolvedValue(null),
  parse: jest.fn(),
}));

jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn(), openBrowserAsync: jest.fn() }));

jest.mock('@react-navigation/native', () => ({
  getStateFromPath: jest.requireActual('@react-navigation/core').getStateFromPath,
}));

jest.mock('../../libs/deeplink.events', () => ({
  closeProfileSheetForLink: jest.fn(),
  emitProfileDeepLink: jest.fn(),
  emitStageDeepLink: jest.fn(),
}));

import linkingConfig from '../../navigation/linking.config';

const OWNER = '0x1111111111111111111111111111111111111111';

/** The innermost screen a link opens. */
const opened = (path: string) => {
  let route = (linkingConfig.getStateFromPath as any)(path, linkingConfig.config).routes[0];
  while (route.state) route = route.state.routes[route.state.index ?? route.state.routes.length - 1];
  return { name: route.name, params: route.params };
};

describe('links to a chat', () => {
  it('open the conversation and nothing else', () => {
    expect(opened(`/app/messages/abc123?autoSendText=hello&targetAddress=${OWNER}&title=Support&targetUser=x&sharedText=y`))
      .toEqual({ name: 'Chat', params: { conversationId: 'abc123' } });
  });

  it('still open a copied message link', () => {
    expect(opened('/app/messages?conversation=abc123&msg=m1')).toEqual({ name: 'Chat', params: { conversationId: 'abc123' } });
    expect(opened('/app/messages?chat=public&room=room1&msg=m1')).toEqual({ name: 'LiveChat', params: { roomId: 'room1' } });
  });

  it('keep words out of the public chat', () => {
    expect(opened('/app/public-chat?roomId=room1&sharedText=hello&sharedLiveTokenId=5').params).toEqual({ roomId: 'room1' });
  });
});

describe('links to the assistant', () => {
  it('open a card it offered', () => {
    expect(opened('/app/assistant?action=a1').params).toEqual({ action: 'a1' });
    expect(opened('/app/assistant?requestDraft=d1').params).toEqual({ requestDraft: 'd1' });
  });

  it('never ask it something by themselves', () => {
    expect(opened('/app/assistant?initialPrompt=tip%20everyone&autoSend=1&askId=5')).toEqual({ name: 'AIChat', params: {} });
    expect(opened('/assistant?initialPrompt=hello&autoSend=true&askId=6').params).toEqual({});
  });
});

it('leaves other pages as they are', () => {
  expect(opened('/compare?platform=kick&q=live')).toEqual({ name: 'Compare', params: { platform: 'kick', q: 'live' } });
});
