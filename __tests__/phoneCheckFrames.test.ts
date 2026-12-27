import { isPhoneCheckUrl } from "../libs/phone-check-url";

describe("phone security check frames", () => {
  it("lets the check page and the frames it draws itself in load", () => {
    for (const url of [
      "https://riftn.com/phone-check.html",
      "https://riftn.com/phone-check.html#0x4AAAAAAA",
      "https://riftn.com/phone-check.html?theme=light#0x4AAAAAAA",
      "https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/g/turnstile",
      "about:blank",
      "about:srcdoc",
      "blob:https://challenges.cloudflare.com/1b9d6bcd",
    ]) expect(isPhoneCheckUrl(url)).toBe(true);
  });

  it("keeps everything else out", () => {
    for (const url of [
      "https://riftn.com/app",
      "https://riftn.com/phone-check.html.evil.com",
      "https://evil.com/?https://riftn.com/phone-check.html",
      "https://challenges.cloudflare.com.evil.com/",
      "blob:https://evil.com/1",
      "about:config",
      "javascript:alert(1)",
    ]) expect(isPhoneCheckUrl(url)).toBe(false);
  });
});
