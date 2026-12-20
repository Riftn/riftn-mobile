import { createElement, Fragment } from 'react';
import renderer, { act } from 'react-test-renderer';
import { videoNeedsAccess } from '../../libs/video-access';
import { usePaidPostMetadata } from '../../libs/paid-post-metadata';
import { computeStreamAccessInfo, type NFTMetadataLike } from '../../libs/validators.util';
import { clearUnlockedTokens, markTokenUnlocked, useTokenUnlocked, viewerTokenKey } from '../../libs/unlocked-tokens';

jest.mock('react-native-css-interop', () => ({ createInteropElement: jest.requireActual('react').createElement }));
jest.mock('../../libs/api.client', () => ({}));
jest.mock('../../context/AuthContext', () => ({ useUser: jest.fn(), useProvider: jest.fn() }));

type Props = { item: NFTMetadataLike; viewer: string; ready: boolean; purchases?: number[] };

function Card({ item, viewer, ready, purchases }: Props) {
  const post = usePaidPostMetadata(item, viewer, item.tokenId, 'author', item.streamInfo, ready);
  const local = useTokenUnlocked(viewerTokenKey(ready ? viewer : '', item.tokenId));
  const access = computeStreamAccessInfo(post, ready ? { address: viewer, unlocked: purchases } : null, 56);
  return createElement(Fragment, null, access.streamStatus?.isLockedWithPPV && !local ? 'preview' : 'open');
}

describe('paid post preview', () => {
  let tree: renderer.ReactTestRenderer;
  function show(item: NFTMetadataLike, viewer = 'reader', ready = true, purchases?: number[]) {
    const card = createElement(Card, { item, viewer, ready, purchases });
    act(() => { tree.update(card); });
    return tree.toJSON();
  }
  beforeEach(() => {
    clearUnlockedTokens();
    act(() => { tree = renderer.create(null); });
  });
  afterEach(() => { act(() => tree.unmount()); });

  it.each([{ is_ppv: true }, { streamInfo: { isPayPerView: true } }])('locks either paid marker %j', flags => {
    const post = { ...flags, tokenId: 7 };
    expect(show(post, '', false)).toBe('preview');
    expect(show(post)).toBe('preview');
    expect(show(post, 'author')).toBe('open');
    expect(show(post, 'buyer', true, [7])).toBe('open');
    expect(show({ tokenId: 8 }, '', false)).toBe('open');
  });

  it('waits for the viewer and rejects stale buyer flags after switching', () => {
    const post = { tokenId: 7, is_ppv: true, isUnlocked: true };
    expect(show(post, 'buyer', false)).toBe('preview');
    expect(show(post, 'buyer')).toBe('open');
    expect(show(post, 'other')).toBe('preview');
    expect(show(post, '', false)).toBe('preview');
    expect(show({ ...post }, 'other')).toBe('open');
  });

  it('keeps paid files private and respects a separate subscriber requirement', () => {
    expect(videoNeedsAccess({ is_ppv: true })).toBe(true);
    expect(videoNeedsAccess({})).toBe(false);
    const plan = { isPublished: true, alreadySubscribed: false };
    const post = { is_ppv: true, tokenId: 7, isUnlocked: true, videoUrl: 'fixture' };
    const access = (alreadySubscribed: boolean) => computeStreamAccessInfo(
      { ...post, plansDetails: [{ ...plan, alreadySubscribed }] }, { address: 'buyer' }, 56,
    );
    expect(access(false).playableVideoUrl).toBeNull();
    expect(access(true).playableVideoUrl).toBe('fixture');
  });

  it('keeps a late unlock on its original post and wallet', () => {
    const post = { tokenId: 7, is_ppv: true };
    expect(show(post)).toBe('preview');
    expect(show({ ...post, tokenId: 8 })).toBe('preview');
    act(() => markTokenUnlocked(viewerTokenKey('reader', 7)));
    expect(tree.toJSON()).toBe('preview');
    expect(show(post, 'other')).toBe('preview');
    expect(show(post)).toBe('open');
  });
});
