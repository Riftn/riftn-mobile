import { CHAT_LIMIT, PREVIEW_LIMIT, cleanLinks, insertLine, messagePreview, prepareDraft, toolCopy } from '../community-tools';

describe('community chat tools', () => {
  it('keeps long messages intact and previews without splitting a surrogate pair', () => {
    expect(CHAT_LIMIT).toBe(20000);
    const start = 'a'.repeat(PREVIEW_LIMIT - 1);
    expect(messagePreview(start + '🎲')).toBe(start + '…');
    expect(messagePreview(start + 'a')).toBe(start + 'a');
    expect(prepareDraft('clean', 'b'.repeat(CHAT_LIMIT), 'en')).toEqual({ text: 'b'.repeat(CHAT_LIMIT) });
    expect(prepareDraft('clock', 'a'.repeat(CHAT_LIMIT), 'en')).toEqual({ error: toolCopy().long });
  });

  it('cleans links on demand, leaving signed URLs and functional query values intact', () => {
    const link = 'https://riftn.com/r/abc?to=%2Fstream&u=1&u=2';
    const signed = 'https://cdn.example/a?utm_id=x&X-Amz-Signature=abc';
    expect(cleanLinks('(' + link + '&utm_source=test#here), ' + signed)).toBe('(' + link + '#here), ' + signed);
    expect(cleanLinks('https://x.example/?gclid=1. https://y.example/?FBCLID=a')).toBe('https://x.example/. https://y.example/');
    expect(cleanLinks('keep utm_campaign=abc and https://x.example/?next=utm_id')).toBe('keep utm_campaign=abc and https://x.example/?next=utm_id');
  });

  it('rejects invalid dice and accounts for modifiers', () => {
    expect(prepareDraft('roll', '2d6-1', 'en', () => 0.99)).toEqual({ text: '🎲 2d6-1 → [6, 6] = 11' });
    for (const spec of ['0d20', 'd1', '101d6', '1d1001', 'notes']) {
      expect(prepareDraft('roll', spec, 'en')).toEqual({ error: toolCopy().dice });
    }
  });

  it('keeps one vote option per distinct choice and splits teams evenly', () => {
    expect(prepareDraft('vote', 'Red |Blue\n Red', 'en')).toEqual({ text: '🗳️ Vote\n🔥 Red\n❤️ Blue' });
    expect(prepareDraft('vote', 'a |a', 'en')).toEqual({ error: toolCopy().options });
    expect(prepareDraft('pick', 'a|b', 'en', () => 0.99)).toEqual({ text: '🎯 b' });
    expect(prepareDraft('teams', 'Ava\nLou\nAl', 'en', () => 0.99)).toEqual({ text: 'A · Ava, Lou\nB · Al' });
  });

  it('preserves drafts on insert and formats clock times at the same instant', () => {
    expect(insertLine('Before', 'After')).toBe('Before\nAfter');
    expect(insertLine('', 'After')).toBe('After');
    const clock = prepareDraft('clock', 'Now', 'en', Math.random, new Date('2026-01-02T18:00:00Z'));
    expect(clock).toEqual({ text: expect.stringContaining('London · Fri, 18:00') });
    expect(clock).toEqual({ text: expect.stringContaining('Tokyo · Sat, 03:00') });
    expect(toolCopy('es-MX').note).toBe('Nota');
    expect(toolCopy('unknown').tools).toBe('Chat tools');
  });
});
