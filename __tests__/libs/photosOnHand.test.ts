jest.mock("../../libs/cdnImage", () => ({ cdnImageSource: (uri: string) => uri.replace(/\.w\d+\.webp$/, "") }));
import { photoOnHand, rememberPhoto } from "../../libs/photos-on-hand";

describe("feed photos already on the phone", () => {
  it("finds a small copy from the full picture and from any other size", () => {
    rememberPhoto("https://cdn/1.jpg.w400.webp");
    expect(photoOnHand("https://cdn/1.jpg")).toBe("https://cdn/1.jpg.w400.webp");
    expect(photoOnHand("https://cdn/1.jpg.w1080.webp")).toBe("https://cdn/1.jpg.w400.webp");
    expect(photoOnHand("https://cdn/2.jpg")).toBeUndefined();
    expect(photoOnHand(undefined)).toBeUndefined();
  });

  it("forgets the oldest ones first", () => {
    for (let i = 0; i < 300; i++) rememberPhoto(`https://cdn/many-${i}.jpg`);
    expect(photoOnHand("https://cdn/1.jpg")).toBeUndefined();
    expect(photoOnHand("https://cdn/many-0.jpg")).toBe("https://cdn/many-0.jpg");
  });
});
