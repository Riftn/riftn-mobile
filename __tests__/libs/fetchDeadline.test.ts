import { READ_DEADLINE_MS, SEND_DEADLINE_MS, withDeadline } from "../../libs/fetchDeadline";

const silent = () =>
  jest.fn((_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted")))));

describe("fetch deadline", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const start = (url: string, init?: RequestInit) => {
    const ended = jest.fn();
    void withDeadline(silent() as unknown as typeof fetch)(url, init).catch(ended);
    return ended;
  };

  it("ends a read nobody answers as a network failure", async () => {
    const ended = start("https://riftn.com/a");
    await jest.advanceTimersByTimeAsync(READ_DEADLINE_MS - 1);
    expect(ended).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(ended).toHaveBeenCalledWith(expect.any(TypeError));
  });

  it("gives a send longer", async () => {
    const ended = start("https://riftn.com/a", { method: "POST", body: "{}" });
    await jest.advanceTimersByTimeAsync(READ_DEADLINE_MS);
    expect(ended).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(SEND_DEADLINE_MS);
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it("leaves uploads, local files and callers with their own signal alone", async () => {
    const base = jest.fn(async () => ({ ok: true }) as Response);
    const f = withDeadline(base as unknown as typeof fetch);
    const upload = { method: "POST", body: new FormData() };
    const own = { signal: new AbortController().signal };
    await f("https://riftn.com/a", upload);
    await f("file:///clip.mp4");
    await f("https://riftn.com/a", own);
    expect(base.mock.calls).toEqual([["https://riftn.com/a", upload], ["file:///clip.mp4", undefined], ["https://riftn.com/a", own]]);
  });

  it("passes an answer straight through and stops the clock", async () => {
    const answer = { ok: true } as Response;
    await expect(withDeadline(jest.fn(async () => answer) as unknown as typeof fetch)("https://riftn.com/a")).resolves.toBe(answer);
    expect(jest.getTimerCount()).toBe(0);
  });
});
