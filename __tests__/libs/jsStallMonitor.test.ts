import { setFeedScrolling } from "../../libs/scrollActivity";
import { AppState } from "react-native";
import { __resetWorkNotesForTests, noteWork } from "../../libs/workNotes";
import { __resetJsStallMonitorForTests, flushStalls, installJsStallMonitor, summarizeStalls } from "../../libs/jsStallMonitor";

jest.mock("../../libs/errorReporter", () => ({ reportError: jest.fn() }));
const { reportError } = jest.requireMock("../../libs/errorReporter") as { reportError: jest.Mock };

describe("js stall monitor", () => {
  let clock = 0;
  let listeners: Record<string, (s?: any) => void> = {};

  beforeEach(() => {
    jest.useFakeTimers();
    reportError.mockClear();
    __resetJsStallMonitorForTests();
    __resetWorkNotesForTests();
    clock = 0;
    listeners = {};
    (globalThis as any).performance = { now: () => clock };
    jest.spyOn(AppState, "addEventListener").mockImplementation(((type: string, cb: any) => {
      listeners[type] = cb;
      return { remove: () => { delete listeners[type]; } };
    }) as any);
    Object.defineProperty(AppState, "currentState", { value: "active", configurable: true });
  });
  afterEach(() => jest.useRealTimers());

  const tick = (elapsed: number) => {
    clock += elapsed;
    jest.advanceTimersByTime(250);
  };

  it("ignores normal ticks and reports late ones with their screen", () => {
    installJsStallMonitor(() => "Home", () => ({ theme: "hazy" }));
    tick(260);
    tick(250 + 1500);
    flushStalls();
    expect(reportError).toHaveBeenCalledTimes(1);
    const [component, , options] = reportError.mock.calls[0];
    expect(component).toBe("JsStall");
    expect(options.metadata).toMatchObject({ n: 1, max: 1500, theme: "hazy", routes: [{ route: "Home", n: 1, max: 1500 }] });
  });

  it("distinguishes late heartbeats near scrolling without adding a timer", () => {
    installJsStallMonitor(() => "LiveChat");
    setFeedScrolling(true);
    tick(250);
    setFeedScrolling(false);
    tick(250 + 1200);
    tick(250 + 2000);
    flushStalls();
    expect(reportError.mock.calls[0][2].metadata.routes).toEqual([
      { route: "LiveChat", n: 2, max: 2000, scrollN: 1, scrollMax: 1200 },
    ]);
  });

  it("says what ran during a freeze, and only then", () => {
    installJsStallMonitor(() => "Home");
    tick(20_000);
    flushStalls();
    reportError.mockClear();
    noteWork("before");
    tick(250);
    clock += 100;
    noteWork("open Profile");
    tick(250 + 900);
    tick(250 + 800);
    flushStalls();
    expect(reportError.mock.calls[0][2].metadata.work).toEqual([
      { label: "open Profile", n: 1, ms: 1000 },
      { label: "no note", n: 1, ms: 800 },
    ]);
  });

  it("does not count time spent in the background", () => {
    installJsStallMonitor(() => "Home");
    listeners.change("background");
    clock += 60_000;
    listeners.change("active");
    tick(250);
    flushStalls();
    expect(reportError).not.toHaveBeenCalled();
  });

  it("reports memory warnings a few times per session", () => {
    installJsStallMonitor(() => "Shorts");
    for (let i = 0; i < 5; i++) listeners.memoryWarning();
    expect(reportError).toHaveBeenCalledTimes(3);
    expect(reportError.mock.calls[0][0]).toBe("MemoryWarning");
    expect(reportError.mock.calls[0][2].metadata.route).toBe("Shorts");
  });

  it("summarizes by route", () => {
    expect(summarizeStalls([{ ms: 800, route: "A" }, { ms: 2000, route: "B" }, { ms: 900, route: "A" }])).toMatchObject({
      n: 3, max: 2000, totalMs: 3700, routes: [{ route: "A", n: 2, max: 900 }, { route: "B", n: 1, max: 2000 }],
    });
  });
});
