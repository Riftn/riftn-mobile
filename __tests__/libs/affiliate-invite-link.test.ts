jest.mock("../../services/supabase", () => ({ supabase: {} }));
jest.mock("../../libs/misc", () => ({ shareProfile: jest.fn() }));
jest.mock("../../libs/supabase-wallet-client", () => ({ withWalletHeader: (q: unknown) => q }));
jest.mock("../../libs/shareRef", () => ({ setShareRefCode: jest.fn() }));

import { buildInviteLink, inviteLinkTag, getAffiliateShareImageUrl, buildInviteMessage } from "../../libs/affiliate";

describe("invite link name tag", () => {
  it("matches the web app's hash", () => {
    // riftn-web src/lib/inviteLink.test.ts pins the same value.
    expect(inviteLinkTag("Mart Vader")).toBe("z95t");
    expect(inviteLinkTag("@martvader")).toBe(inviteLinkTag(" MartVader "));
  });
  it("changes with the name", () => {
    expect(inviteLinkTag("Mart Vader")).not.toBe(inviteLinkTag("Brave Mercury"));
  });
  it("builds tagged and bare links", () => {
    expect(buildInviteLink("YWXRY67Q", "Mart Vader")).toBe("https://riftn.com/r/YWXRY67Q?n=z95t");
    expect(buildInviteLink("YWXRY67Q")).toBe("https://riftn.com/r/YWXRY67Q");
  });
});

import { DEFAULT_PASS, PASS_STYLES, BACKGROUNDS, backgroundId, passStyle, withPass } from "../../libs/guestPass";

describe("personal invite passes", () => {
  it("preserves all background and ticket pairs, using the existing cover by default", () => {
    const urls = new Set<string>();
    for (const { id } of BACKGROUNDS) {
      for (const style of PASS_STYLES) urls.add(withPass("/r/ABCD?n=abc", style.id, id));
    }
    expect(urls.size).toBe(110);
    expect(backgroundId("unknown")).toBe("cover");
    expect(withPass("/r/ABCD?n=abc", "echo", "ascii")).toBe("/r/ABCD?n=abc&pass=echo&bg=ascii");
  });
  it("preserves tracking tags and selects only supported artwork", () => {
    expect(new Set(PASS_STYLES.map(({ id }) => id)).size).toBe(10);
    expect(passStyle("unknown")).toBe(DEFAULT_PASS);
    expect(withPass("", "steel")).toBe("");
    for (const { id } of PASS_STYLES) {
      expect(withPass("/r/ABCD?n=tag", id)).toBe("/r/ABCD?n=tag&pass=" + id);
      expect(withPass(getAffiliateShareImageUrl("abcd", "story"), id)).toContain("story.png?v=1&pass=" + id);
    }
  });
  it("uses the same three social assets and QR-free welcome art as web", () => {
    for (const format of ["wide", "square", "story", "welcome"] as const) {
      expect(getAffiliateShareImageUrl("abcd", format, "g1")).toBe(`https://riftn.com/_og/invite/v1/ABCD/${format}.png?v=g1`);
    }
  });

  it("refreshes shared links after a profile picture or cover change, keeping media paths private", () => {
    const profile = { avatarImageUrl: "avatars/a.jpg", coverImageUrl: "covers/b.jpg", username: "kim" };
    const url = buildInviteLink("ABCD", "Kim", profile);
    expect(url).toMatch(/^https:\/\/riftn\.com\/r\/ABCD\?n=g1[a-z0-9]{8}$/);
    expect(buildInviteLink("ABCD", "Kim", { ...profile, avatarImageUrl: "avatars/c.jpg" })).not.toBe(url);
    expect(buildInviteLink("ABCD", "Kim", { ...profile, coverImageUrl: "" })).not.toBe(url);
    expect(buildInviteMessage("ABCD", url, "See you here!")).toBe(`See you here!\n\n${url}`);
  });
});
