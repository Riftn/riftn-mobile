/**
 * On a live's own post page the card's tap is off (it would open the page it
 * is on), and the playing live did nothing when tapped. The live picture opens
 * the live viewer there too.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = readFileSync(resolve(__dirname, "../../components/Home/FeedCard.tsx"), "utf8");

function body(name: string): string {
  const start = source.indexOf(`const ${name} = useCallback(`);
  expect(start).toBeGreaterThan(-1);
  return source.slice(start, source.indexOf("}, [", start));
}

describe("tapping the live picture in a post card", () => {
  it("is wired to the live picture handler, not the card's own tap", () => {
    const preview = source.slice(source.indexOf("<LiveFeedPreview"), source.indexOf("/>", source.indexOf("<LiveFeedPreview")));
    expect(preview).toContain("onPress={handleLivePicturePress}");
  });

  it("opens the live even where the card's tap is off", () => {
    const handler = body("handleLivePicturePress");
    expect(handler).toMatch(/if \(!disablePress\) \{\s+handleCardPress\(\);\s+return;\s+\}/);
    expect(handler).toContain("openLive();");
  });

  it("opens an on-air owner's post in the viewer with its chat token", () => {
    const open = body("openLive");
    expect(open).toMatch(/isOwnerPost && !isCurrentlyLive && stream\?\.provider !== "external"\s*\? ScreenNames.LiveProducer\s*: ScreenNames.LiveViewer/);
    expect(open).toContain("tokenId,");
    const player = readFileSync(resolve(__dirname, "../../components/VideoPlayer/LiveStreamPlayer.tsx"), "utf8");
    const guard = player.indexOf("if (embedded || isLiveEffective || isStreamLive(streamEntity)) return;");
    expect(guard).toBeGreaterThan(-1);
    expect(player.indexOf("navigation.replace(ScreenNames.LiveProducer")).toBeGreaterThan(guard);
  });

  it("requires confirmation for the producer logo and local swipe, while monitors can leave", () => {
    const producer = readFileSync(resolve(__dirname, "../../screens/LiveProducerScreen.tsx"), "utf8");
    const close = producer.slice(producer.indexOf("const requestClose ="), producer.indexOf("useSwipeBackAction(requestClose)"));
    expect(close).toMatch(/if \(localPublisher && .*\{\s*openEndConfirm\(\);\s*return;/);
    expect(close).toContain("navigation.goBack()");
    expect(close).not.toMatch(/EndStream|\bend\(|onEnd\(/);
    expect(producer).toMatch(/const bottomBarProps:[^;]*onEnd: openEndConfirm,/);
    expect(producer).toContain("onPress={handleConfirmEnd}");
  });

  it("keeps the card's own tap off on the post page", () => {
    expect(body("openPost")).toContain("if (disablePress) return;");
  });
});
