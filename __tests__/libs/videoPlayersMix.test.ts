import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

/**
 * On iPhone, expo-video's default `doNotMix` (or a muted player carrying the
 * Now Playing flag) stops other apps' music the moment a clip plays. Every
 * player must go through libs/videoAudioMixing, and only sound or picture in
 * picture may switch the Now Playing flag on.
 */
const root = resolve(__dirname, "../..");
const dirs = ["components", "screens", "hooks", "libs", "navigation", "context"];

function files(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...files(full));
    else if (/\.(tsx?|jsx?)$/.test(name)) out.push(full);
  }
  return out;
}

const code = (text: string) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");

const sources = dirs.flatMap((d) => files(join(root, d))).map((file) => ({
  file: relative(root, file),
  text: code(readFileSync(file, "utf8")),
}));

describe("video players share the iPhone audio session", () => {
  it("every player that is created gets a mixing mode", () => {
    const missing = sources
      .filter(({ text }) => /\b(useVideoPlayer|createVideoPlayer)\(/.test(text))
      .filter(({ text }) => !/shareAudioWhenSilent\(|mixWhileSilent\(|audioMixingMode = ["']auto["']/.test(text))
      .map(({ file }) => file);
    expect(missing).toEqual([]);
  });

  it("only backgroundVideoAudio and picture in picture switch Now Playing on", () => {
    const allowed = new Set([
      "libs/backgroundVideoAudio.ts",
      "components/common/PersistentVideoView.tsx",
      "components/Home/FeedVideoPlayer.tsx",
      "screens/ShortsViewerScreen.tsx",
    ]);
    const offenders = sources
      .filter(({ text }) => /showNowPlayingNotification\s*=\s*true|"showNowPlayingNotification",\s*true/.test(text))
      .map(({ file }) => file)
      .filter((file) => !allowed.has(file));
    expect(offenders).toEqual([]);
    const feed = sources.find(({ file }) => file === "components/Home/FeedVideoPlayer.tsx")!.text;
    expect(feed).toContain("if (isPictureInPicturePlayer(player)) player.showNowPlayingNotification = true;");
  });
});
