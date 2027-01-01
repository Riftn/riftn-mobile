import { postingCommunity, setPostingCommunity } from '../../libs/posting-community';

describe('the community a new post is filed under', () => {
  it('is the one on screen, and none once it is left', () => {
    const leave = setPostingCommunity('deso');
    expect(postingCommunity()).toBe('deso');
    leave();
    expect(postingCommunity()).toBeUndefined();
  });
  it('stays the one opened last when the one before it closes late', () => {
    const closeFirst = setPostingCommunity('deso');
    const leave = setPostingCommunity('town-hall');
    closeFirst();
    expect(postingCommunity()).toBe('town-hall');
    leave();
  });
});
