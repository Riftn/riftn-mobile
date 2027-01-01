import { copiedDmVideoUrl, SPACES_MEDIA_BASE, RIFTN_MEDIA_BASE } from "../../libs/media-origin";

it("copies an unsigned DM video on the Riftn host only", () => {
  const path = "dm-videos/example-12.mp4";
  const old = SPACES_MEDIA_BASE + path;
  expect(copiedDmVideoUrl(old)).toBe(RIFTN_MEDIA_BASE + path);
  for (const url of [RIFTN_MEDIA_BASE + path, old + "?signature=test", "https://example.org/" + path, SPACES_MEDIA_BASE + "videos/a.mp4"]) {
    expect(copiedDmVideoUrl(url)).toBe(url);
  }
});
