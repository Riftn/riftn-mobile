import i18next from "i18next";
import { fillMissingPluralForms } from "../../i18n/plural-fallback";

const load = async (lng: string, words: Record<string, string>) => {
  const i18n = i18next.createInstance();
  await i18n.init({ lng, fallbackLng: false, resources: { [lng]: { translation: words } } });
  fillMissingPluralForms(i18n, lng);
  return i18n;
};

describe("plural words a language has not got", () => {
  it("keeps the singular that sits under the bare key", async () => {
    const i18n = await load("en", { owner: "{{count}} owner", owner_other: "{{count}} owners" });
    expect(i18n.t("owner", { count: 1 })).toBe("1 owner");
    expect(i18n.t("owner", { count: 2 })).toBe("2 owners");
  });
  it("still uses the language's own words for every other count", async () => {
    const i18n = await load("ar", { owner_one: "one", owner_other: "other" });
    expect([1, 2, 5, 11].map((count) => i18n.t("owner", { count }))).toEqual(["one", "other", "other", "other"]);
  });
});
