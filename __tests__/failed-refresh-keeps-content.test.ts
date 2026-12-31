import { readdirSync, readFileSync } from "fs";
import { join } from "path";

/**
 * A query's `isError` is also true when only a refresh, or the next page,
 * failed. A screen that answers it with "Couldn't load" throws away the list,
 * or the running game, people were looking at. `isLoadingError` means "failed
 * and nothing to show", which is what that screen is for.
 */
const STRAIGHT_TO_FAILED =
  /(?:\w+\.)*\bisError\b\s*(?:\?|&&)\s*\(?\s*(?:\/\/[^\n]*\n\s*)*<(?:LoadErrorState|ProfileTabError)\b|if \((?:\w+\.)*isError\)\s*(?:\{\s*)?return\s*\(?\s*<(?:LoadErrorState|ProfileTabError)\b|failed=\{(?:\w+\.)*isError\}/g;

/** Keeps its list on screen and offers Retry under it. */
const RETRY_UNDER_THE_LIST = [join("components", "Stats", "FeedbackSection.tsx")];

const tsx = (root: string): string[] =>
  readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const path = join(root, entry.name);
    if (entry.isDirectory()) return tsx(path);
    return entry.name.endsWith(".tsx") ? [path] : [];
  });

describe("a refresh that fails keeps what is on the screen", () => {
  it('asks isLoadingError before it says "Couldn\'t load"', () => {
    const found = ["components", "screens"]
      .flatMap(tsx)
      .filter((file) => !RETRY_UNDER_THE_LIST.includes(file))
      .flatMap((file) =>
        [...readFileSync(file, "utf8").matchAll(STRAIGHT_TO_FAILED)].map((match) => `${file}: ${match[0].replace(/\s+/g, " ")}`));
    expect(found).toEqual([]);
  });
});
