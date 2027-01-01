import { compactMissionStep, missionDeadline, splitTimeLeft } from "../../components/Stats/growthReport";

describe("goal countdowns", () => {
  const now = Date.UTC(2026, 11, 24, 3, 39, 2);

  it("ends the day, the month and the year in UTC", () => {
    expect(missionDeadline("activeDaily", now)).toEqual({ clock: "today", ends: Date.UTC(2026, 11, 25) });
    expect(missionDeadline("activeMonthly", now)).toEqual({ clock: "month", ends: Date.UTC(2027, 0, 1) });
    expect(missionDeadline("agents", Date.UTC(2026, 1, 28, 23, 59, 59)).ends).toBe(Date.UTC(2026, 2, 1));
    expect(missionDeadline("registered", now)).toEqual({ clock: "year", ends: Date.UTC(2027, 0, 1) });
  });

  it("starts the next day the moment one ends", () => {
    const midnight = Date.UTC(2026, 11, 25);
    expect(missionDeadline("activeDaily", midnight).ends).toBe(Date.UTC(2026, 11, 26));
  });

  it("splits the time left and never goes below zero", () => {
    expect(splitTimeLeft(Date.UTC(2027, 0, 1), now)).toEqual({ days: 7, hours: 20, minutes: 20, seconds: 58 });
    expect(splitTimeLeft(now, now + 5000)).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  });
});

it('keeps the active daily target and all non-daily steps on narrow screens', () => {
  const steps = [100, 200, 250, 300, 500, 750, 1000];
  for (const target of steps) {
    const visible = steps.filter(n => compactMissionStep({ key: 'activeDaily', target }, n));
    expect(visible).toContain(target);
    expect(visible.filter(n => n !== target)).toEqual([100, 250, 500, 750, 1000].filter(n => n !== target));
    expect(steps.every(n => compactMissionStep({ key: 'registered', target }, n))).toBe(true);
  }
});
