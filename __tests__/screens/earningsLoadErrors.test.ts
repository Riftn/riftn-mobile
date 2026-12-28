import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const readSource = (path: string) =>
  readFileSync(resolve(__dirname, "../..", path), "utf8");

// A failed earnings read used to render as "No income" and 0 DHB. Both screens
// now show Failed to load with a Retry, but only when there is nothing else to
// show: a failed refresh keeps the last good numbers.
// The Command screen's cards now live on Earnings > Audience and the Wallet
// (CommandSections); the income donut is covered by Earnings > Sources.
describe("Command sections load errors", () => {
  const screen = readSource("screens/CommandCentreScreen.tsx");

  it("shows the failure only when a query errored with no data", () => {
    expect(screen).toContain("const activityError = activity.isError && !activity.data;");
  });

  it("checks the activity error before the no-transactions copy", () => {
    const error = screen.indexOf(") : activityError ? (");
    expect(error).toBeGreaterThan(screen.indexOf("{activity.isLoading ? ("));
    expect(error).toBeLessThan(screen.indexOf('t("commandCentre.noTransactionsYet")'));
  });

  it("retries the queries that failed, with the shared Couldn't load line", () => {
    expect(screen).toContain('import LoadErrorState from "../components/ui/LoadErrorState";');
    expect(screen).toContain("<LoadErrorState compact onRetry={() => void activity.refetch()} />");
    expect(screen).toContain("<LoadErrorState compact onRetry={() => void analytics.refetch()} />");
    expect(screen).toContain("<LoadErrorState compact onRetry={subs.refetch} />");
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
    expect(screen.indexOf('t("common.failedToLoad"')).toBeGreaterThan(failed);
    expect(screen).toContain('onPress={() => refetch()}');
  });

  it("retries a failed transactions page without dropping the statement", () => {
    expect(screen).toContain(") : list.isLoadingError ? (");
    expect(screen).toContain("onPress={() => list.refetch()}");
  });
});
