import {
  addReadLanguage,
  baseLanguage,
  getReadLanguages,
  guessTextLanguage,
  isReadLanguage,
  MAX_READ_LANGUAGES,
  removeReadLanguage,
  resetReadLanguagesForTest,
  subscribeReadLanguages,
} from "../../libs/read-languages";
import { backgroundRoom, clampBackground } from "../../libs/chat-background";

describe("languages I read", () => {
  beforeEach(() => {
    for (const l of [...getReadLanguages()]) removeReadLanguage(l);
    resetReadLanguagesForTest();
  });

  it("matches regional codes to the base language", () => {
    expect(baseLanguage("el-GR")).toBe("el");
    expect(baseLanguage("zh-Hant")).toBe("zh-tw");
    expect(addReadLanguage("el-GR")).toBe(true);
    expect(isReadLanguage("el")).toBe(true);
    expect(isReadLanguage("en")).toBe(false);
    expect(isReadLanguage("auto")).toBe(false);
  });

  it("keeps at most five and no repeats", () => {
    expect(addReadLanguage("tr")).toBe(true);
    expect(addReadLanguage("tr-TR")).toBe(false);
    for (const l of ["es", "fr", "nl", "ar"]) addReadLanguage(l);
    expect(getReadLanguages()).toHaveLength(MAX_READ_LANGUAGES);
    expect(addReadLanguage("de")).toBe(false);
  });

  it("tells listeners and survives a reload from storage", () => {
    const heard = jest.fn();
    const stop = subscribeReadLanguages(heard);
    addReadLanguage("ja");
    stop();
    expect(heard).toHaveBeenCalledTimes(1);
    resetReadLanguagesForTest();
    expect(getReadLanguages()).toEqual(["ja"]);
    removeReadLanguage("ja");
    expect(isReadLanguage("ja")).toBe(false);
  });

  it("guesses a line's language from its script", () => {
    expect(guessTextLanguage("Καλημέρα σε όλους")).toBe("el");
    expect(guessTextLanguage("Привет всем")).toBe("ru");
    expect(guessTextLanguage("😀 👍")).toBeNull();
  });
});

describe("chat background", () => {
  it("never moves the photo far enough to show an edge", () => {
    expect(backgroundRoom(1)).toBe(0);
    expect(backgroundRoom(2)).toBe(25);
    expect(clampBackground({ url: "u", scale: 1, x: 30, y: -30 })).toEqual({ url: "u", scale: 1, x: 0, y: 0 });
    expect(clampBackground({ url: "u", scale: 9, x: 99, y: -99 })).toEqual({ url: "u", scale: 4, x: 37.5, y: -37.5 });
  });
});
