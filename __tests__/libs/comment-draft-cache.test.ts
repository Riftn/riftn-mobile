import {
  loadCommentDraft,
  saveCommentDraft,
  clearCommentDraft,
  commentDraftKey,
  __resetCommentDraftCacheForTests,
} from "../../libs/comment-draft-cache";
import { storage } from "../../libs/storage";

/**
 * Mirrors dehubweb's src/test/comment-draft-cache.test.ts. The report both
 * exist for: a comment typed into the sheet, the sheet closing on a stray tap,
 * and the text gone. It is on disk now, reply target and all, and reopening
 * the sheet hands it straight back.
 */

const STORAGE_KEY = "dehub-comment-drafts-v2";

describe("comment draft cache", () => {
  beforeEach(() => {
    storage.delete(STORAGE_KEY);
    __resetCommentDraftCacheForTests();
  });

  it("merges edits after an unreadable first load", () => {
    saveCommentDraft("1", { text: "keep" });
    __resetCommentDraftCacheForTests();
    const read = jest.spyOn(storage, "getString").mockImplementationOnce(() => {
      throw new Error("unavailable");
    });
    try {
      saveCommentDraft("2", { text: "new" });
    } finally {
      read.mockRestore();
    }
    saveCommentDraft("3", { text: "another" });
    __resetCommentDraftCacheForTests();
    expect(loadCommentDraft("1")?.text).toBe("keep");
    expect(loadCommentDraft("2")?.text).toBe("new");
  });

  it('restores guest replies after restart without mixing posts or signed-in accounts', () => {
    const guest = commentDraftKey(undefined, 42);
    const account = commentDraftKey('ALICE', 42);
    saveCommentDraft(guest, { text: '  guest reply\n', parentId: 7, parentUsername: 'ada' });
    saveCommentDraft(account, { text: 'account reply' });
    __resetCommentDraftCacheForTests();

    expect(loadCommentDraft(commentDraftKey(null, 42))).toMatchObject({ text: '  guest reply\n', parentId: 7 });
    expect(loadCommentDraft(commentDraftKey('alice', 42))?.text).toBe('account reply');
    expect(loadCommentDraft(commentDraftKey(undefined, 43))).toBeNull();
    expect(loadCommentDraft(commentDraftKey('bob', 42))).toBeNull();
  });

  it("gives a reply draft back on the next open, reply target and all", () => {
    saveCommentDraft(42, { text: "half a thought", parentId: 7, parentUsername: "ada" });

    __resetCommentDraftCacheForTests(); // as if the app had been killed
    const draft = loadCommentDraft(42);

    expect(draft?.text).toBe("half a thought");
    expect(draft?.parentId).toBe(7);
    expect(draft?.parentUsername).toBe("ada");
  });

  it("takes a number or a string for the same post", () => {
    saveCommentDraft("42", { text: "same post" });
    expect(loadCommentDraft(42)?.text).toBe("same post");
  });

  it("keeps one draft per post, so changing reply target cannot orphan text", () => {
    saveCommentDraft(42, { text: "still writing", parentId: 7 });
    saveCommentDraft(42, { text: "still writing", parentId: 9 });

    expect(loadCommentDraft(42)?.parentId).toBe(9);
    expect(Object.keys(JSON.parse(storage.getString(STORAGE_KEY) as string))).toEqual(["42"]);
  });

  it("holds a GIF with no text, and drops an entry once the box is empty", () => {
    saveCommentDraft(42, { text: "", gifUrl: "https://giphy.test/a.gif" });
    expect(loadCommentDraft(42)?.gifUrl).toBe("https://giphy.test/a.gif");

    saveCommentDraft(42, { text: "   " });
    expect(loadCommentDraft(42)?.text).toBe("   ");

    saveCommentDraft(42, { text: "" });
    expect(loadCommentDraft(42)).toBeNull();
  });

  it("keeps posts apart and clears only the one that posted", () => {
    saveCommentDraft(1, { text: "first" });
    saveCommentDraft(2, { text: "second" });

    clearCommentDraft(1);

    expect(loadCommentDraft(1)).toBeNull();
    expect(loadCommentDraft(2)?.text).toBe("second");
  });

  it("forgets a draft nobody came back to", () => {
    const ancient = Date.now() - 31 * 24 * 60 * 60 * 1000;
    storage.set(STORAGE_KEY, JSON.stringify({ "5": { text: "from last month", updatedAt: ancient } }));
    __resetCommentDraftCacheForTests();

    expect(loadCommentDraft(5)).toBeNull();
  });

  it('keeps other posts and accounts after a storage read fails', () => {
    const a = commentDraftKey('alice', 7);
    const b = commentDraftKey('bob', 9);
    saveCommentDraft(a, { text: 'first' });
    __resetCommentDraftCacheForTests();
    const read = jest.spyOn(storage, 'getString').mockImplementation(() => { throw new Error('blocked'); });
    try {
      saveCommentDraft(b, { text: 'second' });
      expect(loadCommentDraft(b)?.text).toBe('second');
    } finally {
      read.mockRestore();
    }
    saveCommentDraft(b, { text: 'second edit' });
    __resetCommentDraftCacheForTests();
    expect(loadCommentDraft(a)?.text).toBe('first');
    expect(loadCommentDraft(b)?.text).toBe('second edit');
  });

  it('merges a newer disk entry before saving a different draft', () => {
    saveCommentDraft('7', { text: 'first' });
    const key = 'dehub-comment-drafts-v2';
    storage.set(key, JSON.stringify({ '9': { text: 'elsewhere', updatedAt: Date.now() } }));
    saveCommentDraft('8', { text: 'second' });
    __resetCommentDraftCacheForTests();
    expect(loadCommentDraft('7')).toBeNull();
    expect(loadCommentDraft('9')?.text).toBe('elsewhere');
  });

  it('replays a failed clear without losing another writer’s draft', () => {
    saveCommentDraft('1', { text: 'sent' });
    saveCommentDraft('2', { text: 'keep' });
    const write = jest.spyOn(storage, 'set').mockImplementation(() => { throw new Error('full'); });
    try {
      clearCommentDraft('1');
    } finally {
      write.mockRestore();
    }
    const key = 'dehub-comment-drafts-v2';
    const disk = JSON.parse(storage.getString(key) ?? '{}');
    disk['3'] = { text: 'elsewhere', updatedAt: Date.now() };
    storage.set(key, JSON.stringify(disk));
    saveCommentDraft('4', { text: 'new' });
    __resetCommentDraftCacheForTests();
    expect(loadCommentDraft('1')).toBeNull();
    expect(loadCommentDraft('2')?.text).toBe('keep');
    expect(loadCommentDraft('3')?.text).toBe('elsewhere');
    expect(loadCommentDraft('4')?.text).toBe('new');
  });

  it("keeps unreadable data untouched across repeated edits until storage recovers", () => {
    for (const raw of ["{", "[]", "null", "false", ""]) {
      storage.set(STORAGE_KEY, raw);
      saveCommentDraft("8", { text: "edit" });
      saveCommentDraft("8", { text: "latest" });
      expect(storage.getString(STORAGE_KEY)).toBe(raw);
      expect(loadCommentDraft("8")?.text).toBe("latest");
    }
    storage.set(STORAGE_KEY, JSON.stringify({ "7": { text: "keep", updatedAt: Date.now() } }));
    saveCommentDraft("9", { text: "new" });
    __resetCommentDraftCacheForTests();
    expect(loadCommentDraft("7")?.text).toBe("keep");
    expect(loadCommentDraft("8")?.text).toBe("latest");
    expect(loadCommentDraft("9")?.text).toBe("new");
  });
});
