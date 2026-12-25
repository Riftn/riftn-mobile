/**
 * The license a creator puts on a post: how others may reuse it.
 * Same list, same ids as the API (riftn-backend src/nft/post-license) and the
 * web (src/lib/post-license). Absent on a post means all rights reserved.
 *
 * The account's default for new posts is `customs.defaultLicense`.
 */
export const POST_LICENSES = ["all-rights-reserved", "cc-by", "cc-by-sa", "cc-by-nc", "cc0"] as const;
export type PostLicense = (typeof POST_LICENSES)[number];
export type CcLicense = Exclude<PostLicense, "all-rights-reserved">;

export const DEFAULT_LICENSE_KEY = "defaultLicense";

/** Short names. Creative Commons' own, never translated. */
export const CC_LICENSE_NAMES: Record<CcLicense, string> = {
  "cc-by": "CC BY",
  "cc-by-sa": "CC BY-SA",
  "cc-by-nc": "CC BY-NC",
  cc0: "CC0",
};

export const CC_LICENSE_URLS: Record<CcLicense, string> = {
  "cc-by": "https://creativecommons.org/licenses/by/4.0/",
  "cc-by-sa": "https://creativecommons.org/licenses/by-sa/4.0/",
  "cc-by-nc": "https://creativecommons.org/licenses/by-nc/4.0/",
  cc0: "https://creativecommons.org/publicdomain/zero/1.0/",
};

export function parsePostLicense(raw: unknown): PostLicense {
  return (POST_LICENSES as readonly unknown[]).includes(raw) ? (raw as PostLicense) : "all-rights-reserved";
}

/** A Creative Commons license, or null for all rights reserved / anything unknown. */
export function ccLicense(raw: unknown): CcLicense | null {
  const license = parsePostLicense(raw);
  return license === "all-rights-reserved" ? null : license;
}

/** The license the account's new posts start with. */
export function getDefaultLicense(customs: Record<string, unknown> | null | undefined): PostLicense {
  return parsePostLicense(customs?.[DEFAULT_LICENSE_KEY]);
}
