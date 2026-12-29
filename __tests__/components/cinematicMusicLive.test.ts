import { readFileSync } from "fs";
import { resolve } from "path";
import { LIVE_GAMES, streamMatchesGame } from "../../libs/live-games";

const read = (...parts: string[]) => readFileSync(resolve(__dirname, "..", "..", ...parts), "utf8");

describe("cinematic Music and Live tabs (System theme, phones)", () => {
  it("swaps the Music and Live pages only on System phones", () => {
    const home = read("screens", "HomeScreen.tsx");
    const hook = read("hooks", "useCinematicPhone.ts");

    expect(hook).toContain('theme === "immersive" && !skin && Math.min(width, height) <= CINEMATIC_PHONE_MAX_WIDTH');
    expect(hook).toContain("CINEMATIC_PHONE_MAX_WIDTH = 639");
    expect(home).toContain("if (cinematicPhone) {\n        return (\n          <ImmersiveMusic");
    expect(home).toContain('if (feedType === "live" && cinematicPhone) {');
  });

  it("keeps web's game list, art sources and matching", () => {
    expect(LIVE_GAMES.map((g) => g.id).slice(0, 5)).toEqual(["lcs", "gta", "league", "valorant", "cs2"]);
    expect(LIVE_GAMES).toHaveLength(21);
    expect(LIVE_GAMES.find((g) => g.id === "cs2")?.image).toEqual({
      uri: "https://cdn.cloudflare.steamstatic.com/steam/apps/730/library_600x900_2x.jpg",
    });
    const cod = LIVE_GAMES.find((g) => g.id === "cod")!;
    expect(streamMatchesGame("Call of Duty: Warzone", cod)).toBe(true);
    expect(streamMatchesGame(undefined, cod)).toBe(false);
  });

  it("puts the song on the deck and steps through the chart as shown", () => {
    const music = read("components", "Music", "ImmersiveMusic.tsx");
    expect(music).toContain('postType: "feed-audio", unit: CHART_SIZE, sortMode: songSort');
    expect(music).toContain("const song = picked ?? songChart[0];");
    expect(music).toContain("(index + by + rows.length) % rows.length");
    // Hidden, not unmounted: a playing song survives the other tabs.
    expect(music).toContain("<View collapsable={false} style={!onSongs && PUT_AWAY}>");
  });

  it("draws the record from the same file as web, wherever the hand is tested", () => {
    const scratch = read("components", "Home", "useVinylScratch.ts");
    expect(scratch).toContain("vinylDisc(width, height)");
  });
});
