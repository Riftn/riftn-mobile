import { draftListAudience, listReach, toggleList } from "../../libs/post-lists";
import { shownVisibility } from "../../libs/post-visibility";

const groups = [
  { id: "a", name: "Best friends", members: ["0x1", "0x2", "0xme"] },
  { id: "b", name: "Trance crew", members: ["0x2", "0x3"] },
];

describe("posting to saved lists", () => {
  it("uses only the current draft's lists and respects exclusions", () => {
    const listAudience = { lists: ["a"], except: [{ address: "0X2", name: "Ann" }] };
    const restored = draftListAudience({ visibility: "lists", listAudience });
    expect(listReach(restored, groups, "0xme")).toEqual(["0x1"]);
    for (const draft of [undefined, {}, { visibility: "lists" }, { visibility: "self", listAudience }]) {
      expect(listReach(draftListAudience(draft), groups, "0xme")).toEqual([]);
    }
  });
  it("never sends to a list when the saved exclusions are unreadable", () => {
    const draft = JSON.parse('{"visibility":"lists","listAudience":{"lists":["a"],"except":[null]}}');
    expect(listReach(draftListAudience(draft), groups, "0xme")).toEqual([]);
  });
  it("counts someone on two lists once and never yourself", () => {
    expect(listReach({ lists: ["a", "b"], except: [] }, groups, "0xME")).toEqual(["0x1", "0x2", "0x3"]);
  });
  it("leaves out who was left out, and forgets a list that is gone", () => {
    expect(listReach({ lists: ["a", "gone"], except: [{ address: "0X2", name: "Moggel" }] }, groups, "0xme")).toEqual(["0x1"]);
  });
  it("picks and unpicks a list", () => {
    expect(toggleList(toggleList({ lists: ["a"], except: [] }, "b"), "a").lists).toEqual(["b"]);
  });
  it("tells a post for lists or for yourself apart from one for mentioned people", () => {
    expect(shownVisibility({ visibility: "direct", toLists: true })).toBe("lists");
    expect(shownVisibility({ visibility: "direct", justMe: true })).toBe("self");
    expect(shownVisibility({ visibility: "direct" })).toBe("direct");
    expect(shownVisibility({})).toBeUndefined();
  });
});
