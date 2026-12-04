import { readProfileMenu, receiveProfileMenu, stageMenuEdits } from '../../libs/menuArrangedAt';

describe('profile menu persistence', () => {
  it('restores distinct arrangements across A → B → A including new profiles', async () => {
    receiveProfileMenu('A', { menuOrder: ['nav.home'], theme: 'dark' });
    expect(await readProfileMenu('B')).toEqual({ saved: {}, pending: {} });
    receiveProfileMenu('B', { menuOrder: ['nav.wallet'] });
    expect((await readProfileMenu('a')).saved).toEqual({ menuOrder: ['nav.home'] });
    expect((await readProfileMenu('b')).saved).toEqual({ menuOrder: ['nav.wallet'] });
  });

  it('keeps a newer drag and explicit reset across a stale fetch and an older write', async () => {
    const first = await stageMenuEdits('C', { menuOrder: ['nav.home'] });
    const second = await stageMenuEdits('C', { menuOrder: [], menuFavorites: ['nav.home'] });
    expect(receiveProfileMenu('C', first, first)).toEqual({ menuOrder: [], menuFavorites: ['nav.home'] });
    expect(receiveProfileMenu('C', {})).toEqual({ menuOrder: [], menuFavorites: ['nav.home'] });
    receiveProfileMenu('C', second, second);
    expect((await readProfileMenu('C')).pending).toEqual({});
  });

  it('does not stamp unrelated preferences', async () => {
    const patch = { feedInterests: ['music'] };
    expect(await stageMenuEdits('D', patch)).toBe(patch);
  });
});
