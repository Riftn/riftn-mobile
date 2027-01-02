import { BACKDROPS } from '../../libs/arcade-loader';
import { ARCADE_GAMES } from "../../config/arcade-games";
import { ANY, findGames, GAME_FACTS, type Findable } from "../../config/arcade-finder";

const game = (id: string, title: string, creator: string, words = ""): Findable => ({ id, title, line: "", creator, words });
const GAMES = [game("tide-crown", "Tide Crown", "Arnoud"), game("okey", "Okey 101", "Çağla", "Online"), game("faultline", "Faultline", "Jesse")];
const ids = (look: Partial<typeof ANY>) => findGames(GAMES, (one) => one, { ...ANY, ...look }).map(({ id }) => id);

it("knows the kind of every game in the Arcade", () => {
  expect(ARCADE_GAMES.filter((one) => !GAME_FACTS[one.slug]).map((one) => one.slug)).toEqual([]);
});

it("leaves Home for Christmas loading to the same snowflake bar as the website", () => {
  expect(ARCADE_GAMES.find(one => one.slug === "home-for-christmas")).toMatchObject({
    url: "https://riftn.com/home-for-christmas-game/index.html?app=1",
    ownScreen: true,
  });
});

it("opens with Last Chad Standing, Smashed and the other originals, then the rest, newest first", () => {
  const made = ["square", "street-slayer", "smashed", "hq", "last-chad-standing"].map(id => ({ ...game(id, id, "Riftn"), original: true }));
  const others = ["okey", "gods-eye", "frostline", "tide-crown"].map(id => game(id, id, "Maker"));
  expect(findGames([...others, ...made], one => one, ANY).map(one => one.id)).toEqual([
    "last-chad-standing", "smashed", "hq", "street-slayer", "square", "frostline", "tide-crown", "okey", "gods-eye",
  ]);
  const after = ARCADE_GAMES.findIndex(one => one.creator !== "riftn");
  expect(ARCADE_GAMES.slice(0, 2).map(game => game.slug)).toEqual(["last-chad-standing", "smashed"]);
  expect(ARCADE_GAMES.slice(after).filter(one => one.creator === "riftn")).toEqual([]);
});

it("sorts by newest with the square at the end", () => {
  const games = ["square", "okey", "frostline", "tide-crown", "home-for-christmas"].map(id => game(id, id, "Maker"));
  expect(findGames(games, one => one, { ...ANY, sort: "newest" }).map(one => one.id)).toEqual([
    "home-for-christmas", "frostline", "tide-crown", "okey", "square",
  ]);
  expect(ids({ sort: "creator" })).toEqual(["tide-crown", "okey", "faultline"]);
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

it("leaves only the games with a loading screen of their own to that", () => {
  expect(ARCADE_GAMES.filter(one => one.ownScreen).map(one => one.slug)).toEqual(ARCADE_GAMES.filter(one => BACKDROPS[one.slug]).map(one => one.slug));
});

it('finds a game however its name is typed', () => {
  const named = [game('gods-eye', "God’s Eye", 'Riftn'), game('kings-gambit', 'Crownfall', 'Riftn'), game('last-chad-standing', 'Last Chad Standing', 'Riftn'), game('home-for-christmas', 'Home for Christmas', 'Riftn')];
  const found = (query: string) => findGames(named, (one) => one, { ...ANY, query }).map(({ id }) => id);
  for (const query of ['gods eye', "god's eye", 'God’s', 'godseye']) expect(found(query)).toEqual(['gods-eye']);
  for (const query of ["king's gambit", 'kings gambit', 'crownfall']) expect(found(query)).toEqual(['kings-gambit']);
  expect(found('lastchad')).toEqual(['last-chad-standing']);
  expect(found('home-for')).toEqual(['home-for-christmas']);
  expect(found('@riftn')).toHaveLength(4);
});
