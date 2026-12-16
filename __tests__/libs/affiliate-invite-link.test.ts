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

describe("personal invite passes", () => {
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
