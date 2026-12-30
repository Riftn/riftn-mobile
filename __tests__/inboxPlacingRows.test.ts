import { readFileSync } from "fs";
import { join } from "path";

// The rows wait until Public Chat knows its place. The private chats can be
// there before that, and the list then showed neither rows nor their shapes.
it("shows the row shapes for as long as the rows are held back", () => {
  const src = readFileSync(join(__dirname, "../screens/DirectMessagesScreen.tsx"), "utf8");
  expect(src).toContain("(firstLoad ? [] : sortChats<ChatListRow>([");
  expect(src).toMatch(/ListFooterComponent=\{\s*firstLoad \? <ChatListSkeleton \/> :/);
});
