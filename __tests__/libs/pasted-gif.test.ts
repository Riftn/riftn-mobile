import { gifLink, pastedGif, rememberCopiedGif } from '../../libs/pasted-gif';

const GIF = 'https://media2.giphy.com/media/abc/200w.gif?cid=1';

describe('pasted GIFs', () => {
  it('knows a GIF link on its own', () => {
    expect(gifLink(` ${GIF} `)).toBe(GIF);
    expect(gifLink('https://media.giphy.com/media/abc/giphy.webp')).toBe('https://media.giphy.com/media/abc/giphy.webp');
    expect(gifLink('https://giphy.com/gifs/abc')).toBeNull();
    expect(gifLink('https://media.giphy.com/media/abc/giphy.mp4')).toBeNull();
    expect(gifLink('https://example.com/?file=a.gif')).toBeNull();
  });

  it('finds the link wherever it was pasted', () => {
    expect(pastedGif('', GIF)).toBe(GIF);
    expect(pastedGif('hello ', `hello ${GIF}`)).toBe(GIF);
    expect(pastedGif('hello', `${GIF}hello`)).toBe(GIF);
    expect(pastedGif('oh ', `oh ${GIF} `)).toBe(GIF);
    expect(pastedGif('oh  wow', `oh ${GIF} wow`)).toBe(GIF);
  });

  it('leaves typing and ordinary pastes alone', () => {
    expect(pastedGif(GIF.slice(0, -1), GIF)).toBeNull();
    expect(pastedGif('', `look ${GIF}`)).toBeNull();
    expect(pastedGif('hello', 'hell')).toBeNull();
    expect(pastedGif(`${GIF} a`, GIF)).toBeNull();
  });

  it('knows a GIF copied here when the address does not say so', () => {
    const url = 'https://cdn.example/packs/1';
    expect(pastedGif('', url)).toBeNull();
    rememberCopiedGif(url);
    expect(pastedGif('', url)).toBe(url);
  });
});
