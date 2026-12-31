import { askBeforeLeaving, hasLookalikeLetters, isDownloadLink, isRememberedSite, isShortLink, opensStraightAway, outsideUrl, rememberSite } from '../../libs/outside-links';
import { isPlainFile, saveWithCare } from '../../libs/file-safety';
import { addSafetyHost } from '../../libs/safety-host';

const u = (s: string) => new URL(s);

describe('links that leave Riftn', () => {
  it('leaves our own pages alone, but not a site that borrows the name', () => {
    for (const ours of ['https://riftn.com/app', 'https://docs.dehub.io/x', 'mailto:a@b.c', 'riftn://x', '']) expect(outsideUrl(ours)).toBeNull();
    for (const other of ['https://riftn.com.evil.io', 'https://notriftn.com']) expect(outsideUrl(other)).not.toBeNull();
  });

  it('opens known sites straight away and asks about the rest', () => {
    for (const known of ['https://www.youtube.com/watch?v=1', 'https://x.com/a', 'https://t.me/riftn_com']) expect(opensStraightAway(u(known))).toBe(true);
    for (const ask of ['https://youtube.com.evil.io', 'https://t.me/riftn_support', 'https://youtube.com@evil.io/', 'https://x.com/app.apk']) expect(opensStraightAway(u(ask))).toBe(false);
  });

  it('spots downloads, short links and borrowed letters', () => {
    expect(isDownloadLink(u('https://a.io/setup.EXE?x=1'))).toBe(true);
    expect(isDownloadLink(u('https://a.io/page.html'))).toBe(false);
    expect(isShortLink(u('https://bit.ly/3x'))).toBe(true);
    expect(hasLookalikeLetters(u('https://xn--pple-43d.com'))).toBe(true);
  });

  it('remembers one site, not its neighbours', () => {
    rememberSite(u('https://www.shop.io/a'));
    expect(isRememberedSite(u('https://shop.io/b'))).toBe(true);
    expect(isRememberedSite(u('https://evil.shop.io/b'))).toBe(false);
  });
});

describe('who answers', () => {
  it('opens and saves when nobody can ask', () => {
    const go = jest.fn();
    askBeforeLeaving('https://shop.io', go);
    saveWithCare({ name: 'a.zip', save: go });
    expect(go).toHaveBeenCalledTimes(2);
  });

  it('asks the newest open sheet, then the root again once it closes', () => {
    const root = jest.fn();
    const sheet = jest.fn();
    const go = jest.fn();
    const offRoot = addSafetyHost(root, false);
    const offSheet = addSafetyHost(sheet, true);
    askBeforeLeaving('https://shop.io', go);
    expect(sheet).toHaveBeenCalledTimes(1);
    offSheet();
    saveWithCare({ name: 'a.zip', save: go });
    expect(root).toHaveBeenCalledTimes(1);
    expect(go).not.toHaveBeenCalled();
    saveWithCare({ name: 'a.jpg', check: { state: 'clean', reason: null }, save: go });
    askBeforeLeaving('https://youtube.com/watch?v=1', go);
    expect(go).toHaveBeenCalledTimes(2);
    offRoot();
  });

  it('knows which files show as themselves', () => {
    expect(isPlainFile('Mix.WAV')).toBe(true);
    expect(isPlainFile('photo.jpg.exe')).toBe(false);
  });
});
