import { linkWords } from "../libs/link-words";

test("a post link reads as its title", () => {
  expect(linkWords("https://riftn.com/app/post/waiting-for-the-bnb")).toBe("Waiting for the bnb");
  expect(linkWords(" https://riftn.com/app/post/two-words/?ref=ada ")).toBe("Two words");
});

test("everything else is left alone", () => {
  for (const text of ["", "hello", "https://riftn.com/app/post/10215", "https://example.com/some-page", "see https://riftn.com/app/post/two-words", "https://riftn.com/app/post/%E0-bad"])
    expect(linkWords(text)).toBe(text);
});
