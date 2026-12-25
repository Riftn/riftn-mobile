import { chunksOf, cutPages, isRtlBook, linesOf, pageOfAnchor, type MeasuredLine } from "../../libs/book-pages";

/** Greedy wrap, the way a phone breaks plain text, with or without the trailing space. */
function wrap(text: string, width: number, keepSpace: boolean): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/(?<= )/)) {
      if ((line + word.trimEnd()).length > width && line) { out.push(line); line = ""; }
      line += word;
    }
    out.push(line);
  }
  return keepSpace ? out : out.map((l) => l.trimEnd());
}

const words = "the caravan stopped where the road turned white and none of them wanted to say so out loud".split(" ");
const paras = Array.from({ length: 40 }, (_, i) => Array.from({ length: 8 + ((i * 13) % 60) }, (__, k) => words[(i * 7 + k) % words.length]).join(" "));

describe.each([true, false])("book pages (line keeps its space: %s)", (keepSpace) => {
  const lines: MeasuredLine[] = chunksOf(paras).flatMap((c) => linesOf(c, wrap(c.text, 34, keepSpace)));
  const pages = cutPages(paras, lines, 18, 6);

  it("puts every letter on exactly one page, in order", () => {
    const got = paras.map(() => "");
    let last = -1;
    for (const s of pages.flat()) {
      expect(s.para).toBeGreaterThanOrEqual(last);
      last = s.para;
      expect(s.start).toBe(got[s.para].length);
      got[s.para] += paras[s.para].slice(s.start, s.end);
    }
    expect(got).toEqual(paras);
  });

  it("never starts a page inside a word", () => {
    for (const p of pages) if (p[0].start) expect(paras[p[0].para][p[0].start - 1]).toBe(" ");
  });

  it("keeps your place when the page size changes", () => {
    const small = cutPages(paras, lines, 9, 3);
    for (const p of pages) {
      const page = small[pageOfAnchor(small, p[0].para, p[0].start)];
      expect(page.some((s) => s.para === p[0].para && s.start <= p[0].start && s.end > p[0].start)).toBe(true);
    }
  });
});

test("Arabic and Hebrew books turn from the other side", () => {
  expect(isRtlBook("ar")).toBe(true);
  expect(isRtlBook("en")).toBe(false);
});
