export const CHECK = "https://riftn.com/phone-check.html";

// iPhones ask about every frame inside the page, not only the page itself, and
// the check draws itself in blank inner frames. Refusing those leaves it on
// "Verifying..." forever.
export const CHECK_ORIGINS = ["https://*", "about:*", "blob:*"];
const CHECK_FRAMES = ["https://challenges.cloudflare.com/", "blob:https://challenges.cloudflare.com/"];

export function isPhoneCheckUrl(url: string): boolean {
  return url.split("#")[0] === CHECK || url === "about:blank" || url === "about:srcdoc" ||
    CHECK_FRAMES.some(frame => url.startsWith(frame));
}
