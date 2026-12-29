import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const readSource = (path: string) =>
  readFileSync(resolve(__dirname, "../..", path), "utf8");

describe("post page when the post fails to load", () => {
  const detail = readSource("screens/FeedDetailScreen.tsx");
  const fetchBody = detail.slice(
    detail.indexOf("const fetchData = useCallback"),
    detail.indexOf("const handleUserPress"),
  );

  it("waits for the post before drawing media, text or comment placeholders", () => {
    const pending = detail.slice(detail.indexOf(") : loading ? ("), detail.indexOf(") : privateError ? ("));
    expect(pending).toContain("<RouteBusyMark />");
    expect(pending).toContain("<PostCreatorPlaceholder />");
    expect(pending).not.toContain("Skeleton");
  });

  it("tells a removed post apart from a failed load", () => {
    expect(fetchBody).toContain('setLoadError(status === 404 || status === 410 ? "notFound" : "failed")');
    // Cleared on every attempt, so a retry starts from the skeleton.
    expect(fetchBody.indexOf("setLoadError(null)")).toBeLessThan(fetchBody.indexOf("try {"));
  });

  it("keeps the comments already on screen through a failed refetch", () => {
    expect(fetchBody).toContain("setComments((prev) => (isPrivate ? [] : prev))");
    expect(fetchBody).not.toContain("setComments([])");
  });

  it("shows the error with a retry in place of the post", () => {
    const header = detail.slice(
      detail.indexOf("const renderHeader = useCallback"),
      detail.indexOf("{/* Repost & Quote stats row */}"),
    );
    expect(header).toContain('loadError === "failed" ? (');
    expect(header).toContain('<LoadErrorState art="posts" onRetry={() => fetchData()} />');
    expect(header).toContain('<PageEmpty icon="posts" title={t("common.postNotFound")} />');
  });

  it("shows no comments row when there is no post", () => {
    expect(detail).toContain("{!!item && !(commentsDisabled && displayCommentCount === 0) && (");
    expect(detail).not.toContain("<TextInput");
  });
});
