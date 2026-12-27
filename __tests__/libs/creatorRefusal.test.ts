import { failedJobText, refusalIn } from '../../libs/creatorRefusal';
import { signedFileKey } from '../../libs/signedFileKey';

jest.mock('../../i18n', () => ({
  __esModule: true,
  default: { t: (_key: string, o: { defaultValue: string; why?: string }) => o.defaultValue.replace('{{why}}', o.why ?? '') },
}));

describe('a job the model turned down', () => {
  it('says why, and that the tokens are back only once they are', () => {
    expect(failedJobText({ reason: 'picture-unreadable', error: 'x', paymentRestored: true }))
      .toBe('The model could not read this picture. Try a JPG or PNG. Your tokens are back.');
    expect(failedJobText({ reason: 'refused' })).toBe('The model could not make this one. Try again, or pick another model.');
    expect(failedJobText({ paymentRestored: true })).toBe('The render failed. Your tokens are back.');
    expect(failedJobText({ error: 'Out of memory.' })).toBe('Out of memory.');
    expect(failedJobText({})).toBe('Generation failed.');
  });

  it('is told apart from a check that is worth making again', () => {
    expect(refusalIn(new Error('fal.ai result error (422): {"detail":[{"type":"image_load_error"}]}'))).toBe('picture-unreadable');
    expect(refusalIn(new Error('fal.ai result error (422): nope'))).toBe('refused');
    expect(refusalIn(new Error('fal.ai status error (503): busy'))).toBeNull();
    expect(refusalIn(new Error('Network request failed'))).toBeNull();
  });
});

describe('signedFileKey', () => {
  it('is the same for every signing of one file', () => {
    const file = 'https://x.supabase.co/storage/v1/object/sign/creator-assets/w/a.png';
    expect(signedFileKey(`${file}?token=one`)).toBe(signedFileKey(`${file}?token=two`));
    expect(signedFileKey('https://x.com/a.png?w=20')).toBe('https://x.com/a.png?w=20');
    expect(signedFileKey('file:///a.png')).toBe('file:///a.png');
  });
});
