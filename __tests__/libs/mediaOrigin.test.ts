import { cdnImage, directMediaUrl, isMediaCdnUrl } from "../../libs/cdnImage";
import { ownMediaPath, RIFTN_MEDIA_BASE, SPACES_MEDIA_BASE } from "../../libs/media-origin";

describe("our two media addresses", () => {
  it("treats a file on either address as ours, and nothing else", () => {
    expect(ownMediaPath(`${RIFTN_MEDIA_BASE}videos/1.mp4`)).toBe("videos/1.mp4");
    expect(ownMediaPath(`${SPACES_MEDIA_BASE}videos/1.mp4`)).toBe("videos/1.mp4");
    expect(ownMediaPath("https://media.riftn.com.evil.example/videos/1.mp4")).toBeUndefined();
  });

  it("sizes pictures on media.riftn.com and knows their direct address", () => {
    const photo = `${RIFTN_MEDIA_BASE}feed-images/a.jpg`;
    expect(isMediaCdnUrl(photo)).toBe(true);
    expect(cdnImage(photo, { width: 100 })).toMatch(/^https:\/\/media\.riftn\.com\/feed-images\/a\.jpg\.w\d+\.webp$/);
    expect(directMediaUrl(photo)).toBe("https://dehubcdn.ams3.digitaloceanspaces.com/feed-images/a.jpg");
  });
});
