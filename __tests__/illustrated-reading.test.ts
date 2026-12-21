import { draw, edition } from '../screens/storyPages';

describe('Illustrated reading', () => {
  it('draws finite geometry and changes the composition within each shot', () => {
    const ranges = [[0,22],[30,43],[50,62],[70,75],[80,84],[90,112],[120,127],[130,144]];
    for (const [first,last] of ranges) {
      for (let scene=first;scene<=last;scene++) {
        const frames = [0,.28,.69,1].map(time=>JSON.stringify(draw(scene,time)));
        expect(frames.join('')).not.toMatch(/NaN|undefined|Infinity/);
        expect(new Set(frames).size).toBeGreaterThan(1);
      }
    }
  });

  it('retains the epilogue in order and refuses incomplete or unrelated chapters', () => {
    const fragments = ['One cannot choose …','Or did he go forward …','He, I know …','If that is so …','And I have by me … heart of man.'];
    const pages = edition('the-time-machine',[fragments.join(' ')]);
    expect(pages.map(page=>page.body)).toEqual(fragments);
    expect(pages.map(page=>page.scene)).toEqual([80,81,82,83,84]);
    expect(edition('the-time-machine',fragments.slice(1))).toEqual([]);
    expect(edition('another-book',fragments)).toEqual([]);
  });
});
