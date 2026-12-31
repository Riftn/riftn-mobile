import { writeStory, type StoryAsk } from '../../services/shortStory.service';

const ask: StoryAsk = { idea: ' a lighthouse ', kind: 'mystery', minutes: 6, teller: 'narrator' };
const answer = (part: number) => ({ title: part === 1 ? 'The Lamp' : '', text: `Part ${part}.`, part, parts: 2 });

describe('writeStory', () => {
  it('joins the parts and hands each one the story so far', async () => {
    const send = jest.fn(async (body: any) => answer(body.part));
    const seen: string[] = [];
    const story = await writeStory(ask, (part, parts) => seen.push(`${part}/${parts}`), send);
    expect(story).toEqual({ title: 'The Lamp', text: 'Part 1.\n\nPart 2.', whole: true });
    expect(seen).toEqual(['1/2', '2/2']);
    expect(send.mock.calls[1][0]).toMatchObject({ idea: 'a lighthouse', part: 2, title: 'The Lamp', soFar: 'Part 1.' });
  });

  it('keeps what is written when a later part fails twice', async () => {
    const send = jest.fn(async (body: any) => { if (body.part === 2) throw new Error('busy'); return answer(1); });
    expect(await writeStory(ask, undefined, send)).toEqual({ title: 'The Lamp', text: 'Part 1.', whole: false });
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('says so when nothing could be written', async () => {
    await expect(writeStory(ask, undefined, async () => { throw new Error('busy'); })).rejects.toThrow('busy');
  });
});
