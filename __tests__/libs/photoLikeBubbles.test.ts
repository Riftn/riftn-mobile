import { photoLikeBubbles } from "../../libs/photoLikeBubbles";

const like = { address: "A", avatarImageUrl: "a.jpg", reaction: "like", badgeBalance: 3_000_000 };

it("uses the large artwork tiers and only explicit likes", () => {
  for (const badgeBalance of [3_000_000, 5_000_000, 10_000_000, 25_000_000]) {
    expect(photoLikeBubbles([{ ...like, badgeBalance }])).toHaveLength(1);
  }
  for (const row of [
    { badgeBalance: 2_000_000 }, { badgeBalance: 50_000_000 }, { badgeBalance: undefined },
    { reaction: "dislike" }, { reaction: "love" }, { reaction: undefined },
    { hideBadgeAndBalance: true }, { address: "" }, { avatarImageUrl: " " },
  ]) {
    expect(photoLikeBubbles([{ ...like, ...row }])).toEqual([]);
  }
});

it("keeps up to three distinct disclosed avatars in list order", () => {
  expect(photoLikeBubbles([])).toEqual([]);
  const people = ["A", "a", "B", "C", "D"].map(address => ({ ...like, address }));
  expect(photoLikeBubbles(people).map(person => person.address)).toEqual(["A", "B", "C"]);
});
