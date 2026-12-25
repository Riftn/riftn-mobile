import { liveReactionType } from '../../libs/live-reaction-flow';
import { LIVE_REACTION_OPTIONS, STRIP_TO_POST_REACTION } from '../../libs/live-reaction-picker';

describe('live viewer reaction picker', () => {
  it('keeps the original picks and offers the remaining distinct positive emoji', () => {
    expect(LIVE_REACTION_OPTIONS.map(option => option.emoji)).toEqual([
      '❤️', '🎉', '😂', '✊', '🔥', '💯', '😢', '😭', '💩',
    ]);
  });

  it('round-trips each post reaction through the live feed and keeps celebration live-only', () => {
    for (const { type } of LIVE_REACTION_OPTIONS) {
      const post = STRIP_TO_POST_REACTION[type];
      if (type === 'CELEBRATE') expect(post).toBeUndefined();
      else expect(liveReactionType(post)).toBe(type);
    }
  });
});
