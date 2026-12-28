import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Comment and reply boxes on long pages. A KeyboardAvoidingView around the
 * page plus the app-wide screen pan lifted the box twice: it fell below its
 * scroll view, the pan measured it far under the keys and slid the whole
 * screen off into black (governance comments on iPhone).
 */
const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

describe("governance comment box", () => {
  const source = read("screens/GovernanceProposalScreen.tsx");

  it("docks outside the scroll and rides the keyboard itself", () => {
    expect(source).not.toContain("<KeyboardAvoidingView");
    expect(source).toContain("useKeyboardRide(");
    const scrollEnd = source.indexOf("</ScrollView>");
    expect(source.indexOf("ref={composerRef}")).toBeGreaterThan(scrollEnd);
    expect(source.indexOf("ref={inputRef}")).toBeGreaterThan(scrollEnd);
  });
});

describe.each([
  "screens/CinemaScreen.tsx",
  "screens/ListingDetailScreen.tsx",
  "screens/StageRecordingScreen.tsx",
])("%s leaves the keyboard to the screen pan", (path) => {
  it("has no KeyboardAvoidingView", () => {
    expect(read(path)).not.toContain("KeyboardAvoidingView");
  });
});

describe("job detail page", () => {
  it("leaves the keyboard to the screen pan, and to the drawer for the rejection reason", () => {
    const source = read("screens/WorkJobDetailScreen.tsx");
    expect(source).not.toContain("<KeyboardAvoidingView");
    expect(source).toMatch(/<GlassModal visible=\{!!rejectTarget\}.*presentation="bottom"/);
  });
});

describe("screen pan", () => {
  it("never moves the screen further than the keyboard is tall", () => {
    const source = read("components/common/KeyboardPanView.tsx");
    expect(source).toContain("Math.min(overlap + CLEARANCE, keyboardHeight)");
  });
});

describe("comments under a full-screen video or photo", () => {
  it.each(["screens/ShortsViewerScreen.tsx", "screens/ImageViewerScreen.tsx"])(
    "%s lets the sheet follow the keys itself",
    (path) => {
      const source = read(path);
      expect(source).toContain("inlineMost=");
      expect(source).not.toContain("bottomOffset={keyboardOffset");
      expect(source).not.toContain("useKeyboard()");
    },
  );

  it("rides the keys on Android too, where the window never shrinks", () => {
    const source = read("components/Comments/CommentBottomSheet.tsx");
    expect(source).toContain('const rides = Platform.OS === "android" || inline');
    expect(source).toContain("useKeyboardRide(");
  });
});

describe("message boxes that used to hide everything past one line", () => {
  it.each([
    "components/Stories/StoryComments.tsx",
    "components/Stories/StoryViewer.tsx",
    "components/DM/NotesSheet.tsx",
    "components/Home/AskAISheet.tsx",
    "components/UserProfile/ProfileAskAiRows.tsx",
    "components/UserProfile/ProfileChat.tsx",
    "screens/BookReaderScreen.tsx",
    "screens/FeatureRequestsScreen.tsx",
  ])("%s grows with its words", (path) => {
    expect(read(path)).toContain("<GrowingInput");
  });
});
