import { arabicAge, isArabic } from "../../i18n/arabic-age";
import { formatPostAge } from "../../i18n/post-timestamp";

const t = ((key: string) => key) as never;
const now = Date.parse("2026-12-30T12:00:00Z");
const ago = (minutes: number) => new Date(now - minutes * 60_000);

describe("a post's age in Arabic", () => {
  it("counts one, two, a few and many the way Arabic does", () => {
    expect([1, 2, 3, 10, 11, 50, 103].map((n) => arabicAge(n, "day"))).toEqual([
      "يوم", "يومين", "3 أيام", "10 أيام", "11 يوم", "50 يوم", "103 أيام",
    ]);
  });
  it("leaves out the word for ago on a card", () => {
    expect(formatPostAge(ago(50), "ar", t, now)).toBe("50 دقيقة");
    expect(formatPostAge(ago(2 * 1440), "ar", t, now)).toBe("يومين");
    expect(formatPostAge(ago(50), "en", t, now)).toBe("50m ago");
  });
  it("knows every Arabic, and nothing else", () => {
    expect(["ar", "ar-SA", "arz", "ajp"].every(isArabic)).toBe(true);
    expect(["en", "fa", "ku", undefined].some(isArabic)).toBe(false);
  });
});
