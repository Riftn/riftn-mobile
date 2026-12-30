import React from 'react';
import { act, render } from '@testing-library/react-native';
import SharedInHost, { postParams } from '../../components/Share/SharedInHost';
import { ScreenNames } from '../../navigation/ScreenNames';
import { leaveShareLink, readShareLink, readSharedIn, takeShare } from '../../libs/shared-in';

let mockAuth = { isSignedIn: true, isBootLoading: false, needsUsername: false };
let mockQueue: any[] = [];
let mockLegacyPhoto: any = null;
let mockLook: (() => void) | undefined;
let mockSheet: any = null;
const mockDiscard = jest.fn();
const mockInfo = jest.fn();
const mockError = jest.fn();
jest.mock('react-native', () => ({ AppState: { currentState: 'active', addEventListener: () => ({ remove: jest.fn() }) }, StyleSheet: { create: (s: unknown) => s } }));
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('@react-navigation/native', () => ({ StackActions: { push: (name: string, params: object) => ({ type: 'PUSH', payload: { name, params } }) } }));
jest.mock('react-i18next', () => { const t = (key: string) => key; return { useTranslation: () => ({ t }) }; });
jest.mock('../../components/DM/ShareToDmSheet', () => (props: any) => { mockSheet = props; return null; });
jest.mock('../../components/Share/useShareTargets', () => ({ useShareTargets: jest.fn() }));
jest.mock('../../context/AuthContext', () => ({ useAuthState: () => mockAuth, useUser: () => ({ address: '0xME' }) }));
jest.mock('../../libs/deeplink.events', () => ({ closeProfileSheetForLink: jest.fn() }));
jest.mock('../../libs/toast', () => ({ toastInfo: (...a: unknown[]) => mockInfo(...a), toastError: (...a: unknown[]) => mockError(...a) }));
jest.mock('../../modules/media-bridge', () => ({
  addSharedListener: (fn: () => void) => { mockLook = fn; return { remove: jest.fn() }; },
  addSharedPhotoListener: () => undefined,
  addSharedVideoListener: () => undefined,
  discardShared: (id: string) => mockDiscard(id),
  takeShared: () => mockQueue.shift() ?? null,
  takeSharedPhoto: () => { const p = mockLegacyPhoto; mockLegacyPhoto = null; return p; },
  takeSharedVideo: () => null,
}));

const dispatch = jest.fn();
const nav: any = {
  isReady: () => true,
  getRootState: () => ({ index: 0, routes: [{ name: ScreenNames.App, state: { key: 'app-stack' } }] }),
  addListener: () => () => {},
  dispatch,
};
const photo = { uri: 'file:///a.jpg', name: 'a.jpg', mimeType: 'image/jpeg' };
const pushed = () => dispatch.mock.calls[0]?.[0].payload;

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth = { isSignedIn: true, isBootLoading: false, needsUsername: false };
  mockQueue = []; mockLegacyPhoto = null; mockSheet = null;
});

it('asks where a share should go and opens the picked chat with it', () => {
  mockQueue = [{ id: '1', text: 'hey', files: [photo] }];
  render(<SharedInHost navigationRef={nav} />);
  expect(mockSheet.incoming.id).toBe('1');
  expect(dispatch).not.toHaveBeenCalled();
  act(() => mockSheet.onPick({ to: 'chat', conversationId: 'c1' }));
  expect(pushed()).toEqual({ name: ScreenNames.Chat, params: { conversationId: 'c1', sharedIn: '1' } });
  expect(takeShare('1')?.files).toHaveLength(1);
});

it('goes straight to the chat tapped in the phone\'s own menu', () => {
  mockQueue = [{ id: '2', files: [photo], target: '0xme|dm|c9' }];
  render(<SharedInHost navigationRef={nav} />);
  expect(mockSheet).toBeNull();
  expect(pushed().params).toEqual({ conversationId: 'c9', sharedIn: '2' });
});

it('asks instead when that chat belongs to another account, or cannot take the file', () => {
  mockQueue = [{ id: '3', files: [photo], target: '0xother|dm|c9' }];
  render(<SharedInHost navigationRef={nav} />);
  expect(mockSheet.incoming.id).toBe('3');
  mockQueue = [{ id: '4', files: [{ uri: 'file:///a.pdf', name: 'a.pdf', mimeType: 'application/pdf' }], target: '0xme|group|riftn' }];
  act(() => mockLook?.());
  expect(mockSheet.incoming.id).toBe('4');
  expect(dispatch).not.toHaveBeenCalled();
});

it('keeps a share that arrives signed out until the person signs in', () => {
  mockAuth = { ...mockAuth, isSignedIn: false };
  mockQueue = [{ id: '5', text: 'hi' }];
  const view = render(<SharedInHost navigationRef={nav} />);
  expect(mockInfo).toHaveBeenCalledWith('shareIn.signInFirst');
  expect(mockSheet).toBeNull();
  mockAuth = { ...mockAuth, isSignedIn: true };
  view.rerender(<SharedInHost navigationRef={nav} />);
  expect(mockSheet.incoming.text).toBe('hi');
});

it('still takes the single photo older Android builds send', () => {
  mockLegacyPhoto = { kind: 'photo', id: '6', uri: 'file:///b.jpg', mimeType: 'image/jpeg' };
  render(<SharedInHost navigationRef={nav} />);
  act(() => mockSheet.onPick({ to: 'post' }));
  expect(pushed()).toEqual({
    name: ScreenNames.Upload,
    params: { sharedPhotoId: '6', images: [{ uri: 'file:///b.jpg', mimeType: 'image/jpeg', width: 0, height: 0 }] },
  });
});

it('throws the copies away when the picker is closed, and says when a file could not be read', () => {
  mockQueue = [{ id: '7', files: [photo] }];
  render(<SharedInHost navigationRef={nav} />);
  act(() => mockSheet.onClose());
  expect(mockDiscard).toHaveBeenCalledWith('7');
  mockQueue = [{ id: '', error: true }];
  act(() => mockLook?.());
  expect(mockError).toHaveBeenCalledWith('reactionInfo.fileError');
});

it('keeps the copies once a send has begun, so its chats can still read them', () => {
  mockQueue = [{ id: '8', files: [photo] }];
  render(<SharedInHost navigationRef={nav} />);
  act(() => mockSheet.onSending());
  act(() => mockSheet.onClose());
  expect(mockDiscard).not.toHaveBeenCalled();
});

it('fills a new post with the words, the video or the song', () => {
  expect(postParams(readSharedIn({ id: '1', text: 'https://riftn.com' })!)).toEqual({ sharedPhotoId: '1', initialText: 'https://riftn.com' });
  expect(postParams(readSharedIn({ id: '2', files: [{ uri: 'file:///v.mp4', name: 'v.mp4', mimeType: 'video/mp4' }] })!)).toMatchObject({ sharedVideoId: '2', video: { fileName: 'v.mp4' } });
  expect(postParams(readSharedIn({ id: '3', files: [{ uri: 'file:///s.mp3', name: 's.mp3', mimeType: 'audio/mpeg' }] })!)).toMatchObject({ sharedPhotoId: '3', audio: { name: 's.mp3' } });
});

it('asks where a Share to Riftn link from a website should go, whether it opened the app or found it open', () => {
  leaveShareLink(readShareLink('url=https://a.b/c&title=Page')!);
  render(<SharedInHost navigationRef={nav} />);
  expect(mockSheet.incoming.text).toBe('Page\nhttps://a.b/c');
  act(() => mockSheet.onPick({ to: 'public' }));
  expect(pushed()).toMatchObject({ name: ScreenNames.LiveChat, params: { sharedText: 'Page\nhttps://a.b/c' } });
  act(() => leaveShareLink(readShareLink('text=second')!));
  expect(mockSheet.incoming.text).toBe('second');
});
