import { panesForPlainPage, splitPanes, type Bone } from '../../libs/bonePanes';

const bones = (raw: string) => raw.split(';').map((b) => {
  const p = b.split(',');
  return [...p.slice(0, 5).map(Number), p[5]] as Bone;
});

it('finds the bar and the panes, and leaves what stands on them', () => {
  const { panes, rest } = splitPanes(bones('21,8,959,36,0,s;21,54,959,164,16,s;701,120,235,38,12,s;64,72,865,9,5,t;49,17,46,18,0,b'));
  expect(panes).toEqual([
    { x: 21, y: 8, w: 959, h: 36, r: 16, bar: true, runsOn: false },
    { x: 21, y: 54, w: 959, h: 164, r: 16, bar: false, runsOn: false },
  ]);
  expect(rest.map((b) => b[5])).toEqual(['s', 't', 'b']);
});

it('puts a pane back together from rows that paint their own piece, down to the end of the screen', () => {
  const { panes, rest } = splitPanes(bones('21,250,959,69,16,s;21,319,959,68,0,s;21,387,959,457,0,s;64,330,300,9,5,t'));
  expect(panes).toEqual([{ x: 21, y: 250, w: 959, h: 594, r: 16, bar: false, runsOn: true }]);
  expect(rest).toHaveLength(1);
});

it('keeps separate cards apart, and a picture across the whole page is no pane', () => {
  const { panes, rest } = splitPanes(bones('0,52,1000,430,0,s;41,554,444,173,12,s;515,554,444,173,12,s'));
  expect(panes.map((p) => [p.x, p.h])).toEqual([[41, 173], [515, 173]]);
  expect(rest).toHaveLength(1);
});

it('reads every measured page', () => {
  const pages = require('../../navigation/screenBonesPhone.json') as Record<string, [string]>;
  for (const [name, [scene]] of Object.entries(pages)) {
    if (!scene) continue;
    const { panes } = splitPanes(bones(scene));
    expect([name, panes.length <= 16]).toEqual([name, true]);
  }
});

describe('a page measured on a plain theme', () => {
  const HEADER = '21,8,959,36,0,s';

  it('gets one pane under its list, icon squares and all', () => {
    const { panes, rest } = panesForPlainPage(bones(`${HEADER};41,214,113,44,9,s;185,221,246,10,5,t;185,243,143,9,4,t;41,279,113,44,9,s;185,286,248,10,5,t`));
    expect(panes.map((p) => [p.y, p.h])).toEqual([[8, 36], [202, 133]]);
    expect(rest).toHaveLength(5);
  });

  it('leaves a single heading and a tall picture on the scenery', () => {
    expect(panesForPlainPage(bones(`${HEADER};41,80,300,12,5,t;40,130,920,300,12,b`)).panes).toHaveLength(1);
  });

  it('keeps clear of the panes the page does have', () => {
    const { panes } = panesForPlainPage(bones(`${HEADER};41,54,300,10,5,t;41,70,300,10,5,t;21,90,959,200,16,s;841,100,118,40,12,s`));
    expect(panes.map((p) => [p.y, p.y + p.h])).toEqual([[8, 44], [90, 290], [52, 82]]);
  });
});
