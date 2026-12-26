import { requestCommentScroll, featureInputScrollOffset, promptSection, featurePromptFields, isRequestBoardCommand } from '../../libs/feature-prompt';

describe('Requests comment links', () => {
  it('ignores a late measurement after the reader starts dragging', () => {
    const reveal = jest.fn();
    const link = requestCommentScroll(reveal);
    link.onScrollBeginDrag();
    link.onHighlightMeasured(600, 50);
    expect(reveal).not.toHaveBeenCalled();
  });

  it('jumps once per link even when the thread reopens', () => {
    const reveal = jest.fn();
    const link = requestCommentScroll(reveal);
    link.onHighlightMeasured(600, 50);
    link.onHighlightMeasured(800, 70);
    requestCommentScroll(reveal).onHighlightMeasured(400, 40);
    expect(reveal.mock.calls).toEqual([[600, 50], [400, 40]]);
  });
});

describe('Build input visibility', () => {
  it.each([
    [0, 250, 48, 112, 0],
    [0, 135, 48, 112, 33],
    [400, 250, 48, 112, 40],
    [0, 100, 48, 112, 40],
  ])('reveals the input frame from offset %i with a %i-point viewport', (offset, viewport, y, height, expected) => {
    expect(featureInputScrollOffset(offset, viewport, y, height)).toBe(expected);
    expect(featureInputScrollOffset(expected, viewport, y, height)).toBe(expected);
  });
});

describe('prompt request compatibility', () => {
  it('posts without a separate title and preserves the entire prompt', () => {
    expect(featurePromptFields('  Pin our posts\nLet us choose three favourites.  ')).toEqual({
      title: 'Pin our posts', description: 'Pin our posts\nLet us choose three favourites.',
    });
  });
  it('bounds the generated heading without truncating the request or splitting emoji', () => {
    const prompt = 'a'.repeat(99) + '🙂 more context';
    const row = featurePromptFields(prompt);
    expect(row.title).toBe('a'.repeat(99));
    expect(row.description).toBe(prompt);
  });
  it('retains an optional title and bug device details', () => {
    expect(featurePromptFields('  Upload freezes  ', ' Upload bug ', ' Android 15 ')).toEqual({
      title: 'Upload bug', description: 'Upload freezes\n\nDevice & OS: Android 15',
    });
  });

  it('routes a board request mentioning video generation to chat', () => {
    expect(isRequestBoardCommand('Add a request to generate longer videos')).toBe(true);
    expect(isRequestBoardCommand('Post this bug to the Requests board')).toBe(true);
    expect(isRequestBoardCommand('Generate a video for my last request')).toBe(false);
  });
});

it('routes private prompts to the section for their current status', () => {
  expect(['open', 'under_review', 'planned', 'in_progress', 'completed', 'shipped', 'declined'].map(promptSection))
    .toEqual(['requests', 'requests', 'requests', 'shipping', 'shipped', 'shipped', 'declined']);
});

describe('a comment just posted', () => {
  const { postedCommentShift } = require('../../libs/feature-prompt');
  it('moves the board only as far as it takes to show it', () => {
    expect(postedCommentShift(300, 80, 800)).toBe(0);
    expect(postedCommentShift(700, 80, 800)).toBe(70);
    expect(postedCommentShift(50, 80, 800)).toBe(-80);
    expect(postedCommentShift(400, 900, 800)).toBe(270);
  });
});
