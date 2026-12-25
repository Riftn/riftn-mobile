import React from 'react';
// @ts-expect-error no types installed
import { act, create } from 'react-test-renderer';
import { ReportSheet } from '../components/ReportSheet';
import { apiClient, ApiError } from '../lib/api.client';

jest.mock('../lib/tv', () => ({ TVFocusGuideView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('../components/Focusable', () => ({
  Focusable: ({ children }: { children: (focused: boolean) => React.ReactNode }) => children(false),
}));
jest.mock('../components/Txt', () => ({ Txt: ({ children }: { children: React.ReactNode }) => children ?? null }));

const post = jest.spyOn(apiClient, 'post');

async function open(props: Partial<React.ComponentProps<typeof ReportSheet>> = {}) {
  let tree!: ReturnType<typeof create>;
  await act(async () => {
    tree = create(<ReportSheet target={{ kind: 'content', id: 7 }} isSignedIn onClose={jest.fn()} {...props} />);
  });
  const find = (label: string) =>
    tree.root.findAll((n: any) => n.props.accessibilityLabel === label && n.props.onPress)[0];
  return {
    text: () => JSON.stringify(tree.toJSON()),
    find,
    press: (label: string) => act(async () => { find(label).props.onPress(); }),
  };
}

beforeEach(() => post.mockReset().mockResolvedValue({ result: true }));

it('sends a post report with one press', async () => {
  const sheet = await open();
  await sheet.press('Hateful content');
  expect(post).toHaveBeenCalledWith('/report/content', { tokenId: 7, reason: 'hateful_content', additionalInfo: '' });
  expect(sheet.text()).toContain('Our moderators will take a look');
});

it('sends a comment report', async () => {
  const sheet = await open({ target: { kind: 'comment', id: '42' } });
  await sheet.press('Spam');
  expect(post).toHaveBeenCalledWith('/report/comment', { commentId: '42', reason: 'spam', additionalInfo: '' });
});

it('says so when it was already reported', async () => {
  post.mockRejectedValue(new ApiError('/report/content', 400, 'You have already reported this content'));
  const sheet = await open();
  await sheet.press('Scam or fraud');
  expect(sheet.text()).toContain('You already reported this');
});

it('tells a signed-out viewer where to report', async () => {
  const sheet = await open({ isSignedIn: false });
  expect(sheet.text()).toContain('riftn.com');
  expect(sheet.find('Spam or misleading')).toBeUndefined();
});
