import { tokenizeChatText } from '../../libs/chat-links';
import { isEnsName, splitEnsName } from '../../libs/ens-names';

describe('.eth names in text', () => {
  it('knows a name from a website', () => {
    expect(isEnsName('nick.eth')).toBe(true);
    expect(isEnsName('pay.nick.eth')).toBe(true);
    expect(isEnsName('nick.eth.limo')).toBe(false);
    expect(isEnsName('ens.domains')).toBe(false);
    expect(splitEnsName('nick.eth.')).toEqual({ name: 'nick.eth', rest: '.' });
  });

  it('flags a bare name for the name chip and gives the full stop back', () => {
    expect(tokenizeChatText('ask nick.eth.')).toEqual([
      { type: 'text', value: 'ask ' },
      { type: 'link', value: 'nick.eth', url: 'https://nick.eth', ens: 'nick.eth' },
      { type: 'text', value: '.' },
    ]);
  });

  it('leaves real links and written-out links alone', () => {
    const [, link] = tokenizeChatText('see https://nick.eth.limo now');
    expect(link).toMatchObject({ type: 'link' });
    expect((link as { ens?: string }).ens).toBeUndefined();
    const written = tokenizeChatText('a <nick.eth> b').find((t) => t.type === 'link') as { ens?: string; asText?: boolean };
    expect(written.asText).toBe(true);
    expect(written.ens).toBeUndefined();
  });
});
