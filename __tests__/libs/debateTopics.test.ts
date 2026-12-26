import en from '../../i18n/locales/en.json';
import { DEBATE_TOPICS, TOPICS_SHOWN, topicsForPage } from '../../libs/debate-topics';

describe('debate topics', () => {
  it('fits the limits of the start form', () => {
    for (const topic of DEBATE_TOPICS) {
      expect(topic.title.length).toBeGreaterThanOrEqual(4);
      expect(topic.title.length).toBeLessThanOrEqual(140);
      expect(Math.max(topic.a.length, topic.b.length)).toBeLessThanOrEqual(80);
      expect(topic.a).not.toBe(topic.b);
    }
  });

  it('has the same words in the locale file', () => {
    const ideas = (en as unknown as { debates: { ideas: Record<string, { title: string; a: string; b: string }> } }).debates.ideas;
    for (const { id, title, a, b } of DEBATE_TOPICS) expect(ideas[id]).toEqual({ title, a, b });
  });

  it('goes through every topic, then starts again', () => {
    expect([...topicsForPage(0), ...topicsForPage(1)]).toEqual(DEBATE_TOPICS);
    expect(topicsForPage(2)).toEqual(topicsForPage(0));
    expect(topicsForPage(0)).toHaveLength(TOPICS_SHOWN);
  });
});
