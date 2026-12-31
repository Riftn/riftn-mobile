/** What the composer sends along with a video. */
export interface CoverTest {
  covers: string[];
  titles: string[];
  /** After this many hours the winner takes over. */
  hours: 6 | 24 | 72;
}

/** The test as it is being set up. */
export interface CoverTestDraft {
  covers: Array<string | undefined>;
  title: string;
  hours: CoverTest["hours"];
  /** The two covers it starts with are in, or the creator changed them. */
  touched?: boolean;
}

/** What there is to test, or undefined when nothing was added to the post's own cover and title. */
export function coverTestOf(draft: CoverTestDraft | undefined, title: string): CoverTest | undefined {
  if (!draft) return undefined;
  const covers = draft.covers.filter((c): c is string => !!c);
  const other = draft.title.trim();
  const titles = other && other !== title.trim() ? [other] : [];
  return covers.length || titles.length ? { covers, titles, hours: draft.hours } : undefined;
}
