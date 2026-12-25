import { ReactionFlowQueue, MAX_VALUE_TAGS, reactionValue } from '../../libs/live-reaction-flow';
import { bumpLiveLikes, liveLikes } from '../../libs/live-like-count';

describe('a tap worth more than one like', () => {
  it('tags a badge holder\'s own tap with its worth and a plain tap with nothing', () => {
    expect(reactionValue(14)).toBe(14);
    expect(reactionValue(1)).toBeUndefined();
    expect(reactionValue(99)).toBe(14);
    const queue = new ReactionFlowQueue();
    queue.launch('HEART', 14, 0);
    queue.launch('HEART', 1, 10);
    const own = queue.tick(20).filter(item => item.own);
    expect(own.map(item => item.value)).toEqual([14, undefined]);
  });

  it('keeps only the newest few tags in the air when the button is hammered', () => {
    const queue = new ReactionFlowQueue();
    for (let i = 0; i < 12; i++) queue.launch('HEART', 14, i * 30);
    const own = queue.tick(400).filter(item => item.own);
    expect(own).toHaveLength(12);
    expect(own.filter(item => item.value)).toHaveLength(MAX_VALUE_TAGS);
    expect(own.slice(-MAX_VALUE_TAGS).every(item => item.value === 14)).toBe(true);
  });

  it('moves the local like counter by the tap\'s weight', () => {
    bumpLiveLikes('weighted-room', 14);
    bumpLiveLikes('weighted-room');
    expect(liveLikes('weighted-room')).toBe(15);
  });
});
