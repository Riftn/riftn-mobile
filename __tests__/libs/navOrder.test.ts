import { barEditor } from '../../libs/barEditor';
import { applyNavOrder, mergeNavOrder, navOrderId, sanitiseNavOrder } from "../../libs/navOrder";

jest.mock("../../libs/feed-interests", () => ({ saveAccountPrefs: jest.fn(() => Promise.resolve()) }));

const id = (s: string) => s;

describe("nav order", () => {
  it("keeps the default order when nothing is saved", () => {
    expect(applyNavOrder(["a", "b", "c"], [], id)).toEqual(["a", "b", "c"]);
  });
  it("applies a saved order and slots new items after their default neighbour", () => {
    expect(applyNavOrder(["a", "b", "new", "c"], ["c", "a", "b"], id)).toEqual(["c", "a", "b", "new"]);
  });
  it("keeps hidden and web-only ids in place when saving", () => {
    expect(mergeNavOrder(["a", "x", "b", "c"], ["c", "a", "b"])).toEqual(["c", "a", "x", "b"]);
  });
  it("sanitises junk from the account blob", () => {
    expect(sanitiseNavOrder(["a", "a", 3, "", null, "b"])).toEqual(["a", "b"]);
  });
  it("shares ids with web where the label keys differ", () => {
    expect(navOrderId("nav.stages")).toBe("stages.title");
    expect(navOrderId("nav.home")).toBe("nav.home");
  });
});

it('keeps the first Market pin across both spellings and preserves hidden neighbours', () => {
  const old = ['nav.market', 'hidden', 'nav.home', 'fractions.title'];
  expect(sanitiseNavOrder(old)).toEqual(['nftMarket.title', 'hidden', 'nav.home']);
  expect(applyNavOrder(['nav.home', 'nav.market'], ['fractions.title', 'nav.home'], x => x))
    .toEqual(['nav.market', 'nav.home']);
  expect(mergeNavOrder(old, ['nav.home', 'nav.market'])).toEqual(['nav.home', 'nftMarket.title', 'hidden']);
});

it('maps the old Market row and Activity onto NFTs & Fractions', () => {
  expect(sanitiseNavOrder(['nav.activity', 'nav.market', 'fractions.title', 'nftMarket.title'])).toEqual(['nftMarket.title']);
  expect(applyNavOrder(['nav.home', 'nftMarket.title'], ['fractions.title', 'nav.home'], x => x))
    .toEqual(['nftMarket.title', 'nav.home']);
});

describe('bottom bar editor', () => {
  const editor = barEditor(['home', 'a', 'messages', 'b', 'c'], ['home', 'create', 'messages']);

  it('keeps pinned slots and restores a hidden destination after a reorder', () => {
    expect(editor.ids).toEqual(['a', 'b', 'c']);
    const moved = editor.move('b', -1)!;
    expect(moved).toEqual(['home', 'b', 'messages', 'a', 'c']);
    expect(editor.restore(['b', 'a', 'c'])).toEqual(moved);
    const saved = mergeNavOrder(['home', 'a', 'hidden', 'messages', 'b', 'c'], moved);
    expect(applyNavOrder(['home', 'a', 'hidden', 'messages', 'b', 'c'], saved, id))
      .toEqual(['home', 'b', 'messages', 'a', 'hidden', 'c']);
  });

  it('rejects stale drops, duplicates and moves past either end', () => {
    expect(editor.restore(['a', 'create', 'c'])).toBeNull();
    expect(editor.restore(['a', 'a', 'b'])).toBeNull();
    expect(editor.restore(['a', 'b'])).toBeNull();
    expect(editor.move('home', 1)).toBeNull();
    expect(editor.move('a', -1)).toBeNull();
    expect(editor.move('c', 1)).toBeNull();
  });
});
