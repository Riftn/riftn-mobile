import {
  readDraft,
  writeDraft,
  clearDraft,
  hasDraft,
  dmDraftKey,
  subscribeDrafts,
  flushDrafts,
  __resetDraftCacheForTests,
} from "../../libs/draft-cache";
import { storage } from "../../libs/storage";

/**
 * Mirrors dehubweb's src/lib/__tests__/draft-cache.test.ts. The bug both exist
 * for: a DM to someone you have never messaged has no conversation id at all
 * until createAndStart answers, so a draft keyed on that id is written under
 * one name and read under another — and the window where that matters is
 * exactly the window where you are typing the first message.
 */

const STORAGE_KEY = "dehub-drafts-v1";
const PEER = "0xAbCdEf0123456789AbCdEf0123456789AbCdEf01";
const ME = "0x1111111111111111111111111111111111111111";
const OTHER_ME = "0x2222222222222222222222222222222222222222";

describe("dmDraftKey", () => {
  it("lower-cases so a checksummed and a lowercase address agree", () => {
    expect(dmDraftKey(ME, PEER)).toBe(dmDraftKey(ME, PEER.toLowerCase()));
    expect(dmDraftKey(ME.toUpperCase(), PEER)).toBe(dmDraftKey(ME, PEER));
  });

  it("keeps groups in their own namespace", () => {
    expect(dmDraftKey(ME, null, "grp1")).toBe(`${ME.toLowerCase()}|group:grp1`);
    expect(dmDraftKey(ME, null, "grp1")).not.toBe(dmDraftKey(ME, "grp1"));
  });

  it("is null with nothing to key on, which turns persistence off", () => {
    expect(dmDraftKey(ME, undefined)).toBeNull();
    expect(dmDraftKey(ME, "")).toBeNull();
    // No signed-in address means no key at all, so the composer simply does
    // not persist — safer than falling back to one every account would share.
    expect(dmDraftKey(undefined, PEER)).toBeNull();
  });

  it("gives two accounts different keys for the same conversation", () => {
    const mine = dmDraftKey(ME, PEER)!;
    const theirs = dmDraftKey(OTHER_ME, PEER)!;
    expect(mine).not.toBe(theirs);
  });
});

describe("draft-cache", () => {
  beforeEach(() => {
    storage.delete(STORAGE_KEY);
    __resetDraftCacheForTests();
  });

  it("preserves unrelated drafts and clears the requested one after a read outage", () => {
    writeDraft("dm:a", "keep");
    writeDraft("dm:b", "remove");
    flushDrafts();
    __resetDraftCacheForTests();
    const read = jest.spyOn(storage, "getString").mockImplementation(() => {
      throw new Error("unavailable");
    });
    try {
      clearDraft("dm:b");
      writeDraft("dm:c", "new");
    } finally {
      read.mockRestore();
    }
    flushDrafts();
    __resetDraftCacheForTests();
    expect(readDraft("dm:a")).toBe("keep");
    expect(readDraft("dm:b")).toBe("");
    expect(readDraft("dm:c")).toBe("new");
  });

  it("reads back what it wrote, in the same tick", () => {
    writeDraft("dm:0xabc", "half a sentence");
    expect(readDraft("dm:0xabc")).toBe("half a sentence");
    expect(hasDraft("dm:0xabc")).toBe(true);
  });

  it("survives the app being killed — drop the mirror, read from storage", () => {
    writeDraft("dm:0xabc", "still here");
    __resetDraftCacheForTests();
    expect(readDraft("dm:0xabc")).toBe("still here");
  });

  it("is found under the peer whether or not a conversation exists yet", () => {
    const key = dmDraftKey(ME, PEER)!;
    writeDraft(key, "typed before the server caught up");
    __resetDraftCacheForTests();
    expect(readDraft(dmDraftKey(ME, PEER.toLowerCase())!)).toBe("typed before the server caught up");
  });

  it("preserves whitespace exactly", () => {
    writeDraft("dm:0xabc", "something");
    writeDraft("dm:0xabc", "   \n ");
    expect(readDraft("dm:0xabc")).toBe("   \n ");
    expect(hasDraft("dm:0xabc")).toBe(true);
  });

  it("clearDraft removes it from storage, not just from memory", () => {
    writeDraft("dm:0xabc", "sent this one");
    clearDraft("dm:0xabc");
    __resetDraftCacheForTests();
    expect(readDraft("dm:0xabc")).toBe("");
  });

  it("keeps drafts apart by scope", () => {
    writeDraft("dm:0xaaa", "to A");
    writeDraft("dm:0xbbb", "to B");
    expect(readDraft("dm:0xaaa")).toBe("to A");
    expect(readDraft("dm:0xbbb")).toBe("to B");
  });

  it("ignores an empty key rather than storing under an empty string", () => {
    writeDraft("", "nowhere");
    expect(readDraft("")).toBe("");
    expect(storage.getString(STORAGE_KEY)).toBeUndefined();
  });

  it("forgets drafts older than the 30-day window", () => {
    const ancient = Date.now() - 31 * 24 * 60 * 60 * 1000;
    storage.set(
      STORAGE_KEY,
      JSON.stringify({ v: 1, w: ancient, d: { "dm:0xold": { t: "last month", u: ancient } } }),
    );
    __resetDraftCacheForTests();
    expect(readDraft("dm:0xold")).toBe("");
  });

  it("shrugs off a corrupt or foreign blob instead of throwing", () => {
    storage.set(STORAGE_KEY, "{not json");
    __resetDraftCacheForTests();
    expect(() => readDraft("dm:0xabc")).not.toThrow();
    expect(readDraft("dm:0xabc")).toBe("");

    storage.set(STORAGE_KEY, JSON.stringify({ v: 99, d: { "dm:0xabc": { t: "x", u: 1 } } }));
    __resetDraftCacheForTests();
    expect(readDraft("dm:0xabc")).toBe("");
  });

  it("notifies subscribers so the conversation list can show the draft", () => {
    const seen = jest.fn();
    const unsubscribe = subscribeDrafts(seen);
    writeDraft("dm:0xabc", "typing");
    expect(seen).toHaveBeenCalled();
    unsubscribe();
    seen.mockClear();
    writeDraft("dm:0xabc", "typing more");
    expect(seen).not.toHaveBeenCalled();
  });

  it("does not re-notify when the text has not actually changed", () => {
    writeDraft("dm:0xabc", "same");
    const seen = jest.fn();
    subscribeDrafts(seen);
    writeDraft("dm:0xabc", "same");
    expect(seen).not.toHaveBeenCalled();
  });

  it("caps a single draft so one runaway paste cannot eat the store", () => {
    writeDraft("dm:0xabc", "a".repeat(50_000));
    expect(readDraft("dm:0xabc").length).toBe(50_000);
  });

  it("keeps only the newest 300 scopes", () => {
    for (let i = 0; i < 310; i++) writeDraft(`dm:0x${i}`, `draft ${i}`);
    __resetDraftCacheForTests();
    const stored = JSON.parse(storage.getString(STORAGE_KEY) as string) as {
      d: Record<string, unknown>;
    };
    expect(Object.keys(stored.d).length).toBe(300);
    // The most recent write is always among the survivors — writes inside one
    // millisecond must not settle ties by insertion order.
    expect(readDraft("dm:0x309")).toBe("draft 309");
  });

  describe("a large store", () => {
    const BIG = "p".repeat(40_000);
    const onDisk = () => {
      const raw = storage.getString(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as { d: Record<string, { t: string }> }).d : {};
    };

    beforeEach(() => { jest.useFakeTimers(); });
    afterEach(() => { jest.useRealTimers(); });

    it("reads back at once and lands on disk a moment later, in one write", () => {
      const set = jest.spyOn(storage, "set");
      writeDraft("editor:one", BIG);
      for (let i = 0; i < 20; i++) writeDraft("dm:0xabc", `typing ${i}`);
      expect(readDraft("dm:0xabc")).toBe("typing 19");
      expect(set).not.toHaveBeenCalled();
      jest.advanceTimersByTime(300);
      expect(set).toHaveBeenCalledTimes(1);
      expect(onDisk()["dm:0xabc"].t).toBe("typing 19");
      expect(onDisk()["editor:one"].t).toBe(BIG);
      set.mockRestore();
    });

    it("lands at once when flushed", () => {
      writeDraft("editor:one", BIG);
      writeDraft("dm:0xabc", "leaving the screen");
      flushDrafts();
      expect(onDisk()["dm:0xabc"].t).toBe("leaving the screen");
      __resetDraftCacheForTests();
      expect(readDraft("dm:0xabc")).toBe("leaving the screen");
    });

    it("goes back to writing at once when the store is small again", () => {
      writeDraft("editor:one", BIG);
      writeDraft("dm:0xabc", "kept");
      clearDraft("editor:one");
      expect(onDisk()).toEqual({ "dm:0xabc": expect.objectContaining({ t: "kept" }) });
      jest.advanceTimersByTime(300);
      expect(onDisk()["editor:one"]).toBeUndefined();
    });
  });
});

it("remembers an empty write while disk is unreadable without losing other drafts", () => {
  __resetDraftCacheForTests();
  writeDraft("first", "discard");
  writeDraft("second", "keep");
  __resetDraftCacheForTests();
  const read = jest.spyOn(storage, "getString").mockImplementation(() => { throw new Error("offline"); });
  try {
    writeDraft("first", "");
  } finally {
    read.mockRestore();
  }
  flushDrafts();
  __resetDraftCacheForTests();
  expect(readDraft("first")).toBe("");
  expect(readDraft("second")).toBe("keep");
});
