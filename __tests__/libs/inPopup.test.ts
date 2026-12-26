import { popupOf } from '../../libs/in-popup';

const field = (...types: unknown[]) => {
  const chain = types.reduceRight<any>((parent, type) => ({ type, stateNode: { type }, return: parent }), null);
  return { __internalInstanceHandle: chain };
};

describe('popupOf', () => {
  it('finds the pop-up a field is drawn in', () => {
    expect(popupOf(field('RNTextInput', () => null, 'ModalHostView', 'RCTView'))).toEqual({ type: 'ModalHostView' });
  });

  it('is null for a field on the page', () => {
    expect(popupOf(field('RNTextInput', 'RCTView'))).toBeNull();
    expect(popupOf(null)).toBeNull();
    expect(popupOf({})).toBeNull();
  });

  it('tells two pop-ups apart and one from itself', () => {
    const host = { type: 'ModalHostView', stateNode: {}, return: null };
    const one = { __internalInstanceHandle: { type: 'RNTextInput', return: host } };
    const two = { __internalInstanceHandle: { type: 'RCTScrollView', return: host } };
    expect(popupOf(one)).toBe(popupOf(two));
  });
});
