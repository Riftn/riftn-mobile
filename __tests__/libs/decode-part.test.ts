import { decodePart } from '../../libs/decode-part';

describe('decodePart', () => {
  it('reads an encoded piece of an address', () => {
    expect(decodePart('caf%C3%A9')).toBe('café');
  });
  it('leaves one that cannot be decoded as written', () => {
    expect(decodePart('100%')).toBe('100%');
    expect(decodePart('%E0%A4%A')).toBe('%E0%A4%A');
  });
});
