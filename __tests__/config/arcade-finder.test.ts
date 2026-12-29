import { ARCADE_GAMES } from "../../config/arcade-games";
import { ANY, findGames, GAME_FACTS, type Findable } from "../../config/arcade-finder";

const game = (id: string, title: string, creator: string, words = ""): Findable => ({ id, title, line: "", creator, words });
const GAMES = [game("tide-crown", "Tide Crown", "Arnoud"), game("okey", "Okey 101", "Çağla", "Online"), game("faultline", "Faultline", "Jesse")];
const ids = (look: Partial<typeof ANY>) => findGames(GAMES, (one) => one, { ...ANY, ...look }).map(({ id }) => id);

it("knows the kind of every game in the Arcade", () => {
  expect(ARCADE_GAMES.filter((one) => !GAME_FACTS[one.slug]).map((one) => one.slug)).toEqual([]);
});

it("finds, filters and orders", () => {
  expect(ids({ query: "crown arn" })).toEqual(["tide-crown"]);
  expect(ids({ query: "cagla" })).toEqual(["okey"]);
  expect(ids({ way: "multi" })).toEqual(["tide-crown", "okey"]);
  expect(ids({ way: "multi", genre: "table" })).toEqual(["okey"]);
  expect(ids({ creator: "Jesse" })).toEqual(["faultline"]);
  expect(ids({ sort: "name" })).toEqual(["faultline", "okey", "tide-crown"]);
  expect(ids({ sort: "newest" })).toEqual(["tide-crown", "faultline", "okey"]);
});
