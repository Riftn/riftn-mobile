import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const readSource = (path: string) =>
  readFileSync(resolve(__dirname, "../..", path), "utf8");

// A failed earnings read used to render as "No income" and 0 DHB. Both screens
// now show Failed to load with a Retry, but only when there is nothing else to
// show: a failed refresh keeps the last good numbers.
describe("Command Centre load errors", () => {
  const screen = readSource("screens/CommandCentreScreen.tsx");

  it("shows the failure only when a query errored with no data", () => {
    expect(screen).toContain(
      "const incomeError = (tips.isError && !tips.data) || (ppv.isError && !ppv.data);",
    );
    expect(screen).toContain("const activityError = activity.isError && !activity.data;");
  });

  it("checks the income error after loading and before the empty state", () => {
    const loading = screen.indexOf("{incomeLoading ? (");
    const error = screen.indexOf(") : incomeError ? (");
    const empty = screen.indexOf('t("commandCentre.noIncomeInPeriod")');
    expect(loading).toBeGreaterThan(-1);
    expect(error).toBeGreaterThan(loading);
    expect(empty).toBeGreaterThan(error);
  });

  it("keeps zero-income sources in the legend and out of the donut", () => {
    expect(screen).toContain("slices: INCOME_SOURCES.map(");
    expect(screen).toContain("<IncomeDonut slices={slices.filter((s) => s.raw > 0)}");
    expect(screen.indexOf("{slices.map((s) =>")).toBeGreaterThan(
      screen.indexOf('t("commandCentre.noIncomeInPeriod")'),
    );
  });

  it("checks the activity error before the no-transactions copy", () => {
    const error = screen.indexOf(") : activityError ? (");
    expect(error).toBeGreaterThan(screen.indexOf("{activity.isLoading ? ("));
    expect(error).toBeLessThan(screen.indexOf('t("commandCentre.noTransactionsYet")'));
  });

  it("retries the queries that failed, with the shared strings", () => {
    expect(screen).toContain('t("common.failedToLoad")');
    expect(screen).toContain('t("common.retry")');
    expect(screen).toMatch(/incomeError \? \(\s*<LoadError\s+onRetry=\{\(\) => \{\s*void tips\.refetch\(\);\s*void ppv\.refetch\(\);/);
    expect(screen).toContain("<LoadError onRetry={() => void activity.refetch()} />");
  });
});

describe("Earnings load errors", () => {
  const screen = readSource("screens/EarningsScreen.tsx");

  it("keeps the last good statement while a new range loads or a refresh fails", () => {
    expect(screen).toContain("placeholderData: keepPreviousData,");
  });

  it("shows the failure card only when there is nothing to show", () => {
    const loading = screen.indexOf("{isLoading ? (");
    const failed = screen.indexOf(") : !data ? (");
    expect(loading).toBeGreaterThan(-1);
    expect(failed).toBeGreaterThan(loading);
    expect(screen).not.toContain(") : isError || !data ? (");
    expect(screen.indexOf('t("earnings.loadFailed"')).toBeGreaterThan(failed);
    expect(screen).toContain('onPress={() => refetch()}');
  });

  it("retries a failed transactions page without dropping the statement", () => {
    expect(screen).toContain(") : list.isError ? (");
    expect(screen).toContain("onPress={() => list.refetch()}");
  });
});
