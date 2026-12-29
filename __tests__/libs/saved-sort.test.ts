import { moveSavedChat, orderSavedChats, parseSavedSort } from '../../libs/saved-sort';

const names: Record<string, string> = { a: 'zoe', b: 'Adam', c: 'mira 10', d: 'mira 2' };
const nameOf = (id: string) => names[id];

describe('saved messages order', () => {
  it('goes A to Z without minding capitals, and counts numbers as numbers', () => {
    expect(orderSavedChats(['a', 'b', 'c', 'd'], { by: 'name', order: [] }, nameOf)).toEqual(['b', 'd', 'c', 'a']);
  });
  it('keeps your own order, with new names under it', () => {
    let order: string[] = [];
    let shown = ['a', 'b', 'c'];
    order = moveSavedChat(shown, 'c', -1, order);
    shown = orderSavedChats(['d', 'a', 'b', 'c'], { by: 'mine', order }, nameOf);
    expect(shown).toEqual(['a', 'c', 'b', 'd']);
    expect(moveSavedChat(shown, 'a', -1, order)).toEqual(order);
  });
  it('does not forget names that are not loaded yet', () => {
    expect(moveSavedChat(['a', 'b'], 'b', -1, ['x', 'a', 'b'])).toEqual(['b', 'a', 'x']);
  });
  it('starts as before when nothing, or nonsense, was kept', () => {
    expect(parseSavedSort(null)).toEqual({ by: 'chat', order: [] });
    expect(parseSavedSort('{oops')).toEqual({ by: 'chat', order: [] });
  });
});
