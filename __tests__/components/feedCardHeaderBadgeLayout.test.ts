import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = readFileSync(
  resolve(__dirname, "../../components/Home/FeedCardHeader.tsx"),
  "utf8",
);
const newMemberChipSource = readFileSync(
  resolve(__dirname, "../../components/common/NewMemberChip.tsx"),
  "utf8",
);

describe("feed card badge layout", () => {
  it("matches the shared badge to the default name size and line height", () => {
    expect(source).toContain("size={DISPLAY_NAME_FONT_SIZE} lineHeight={DISPLAY_NAME_LINE_HEIGHT} />");
    expect(source).toMatch(/nameSize\s*=\s*DISPLAY_NAME_FONT_SIZE,/);
    expect(source).toMatch(/fontSize: nameSize, lineHeight: DISPLAY_NAME_LINE_HEIGHT/);
  });

  it("uses the compact name and avatar in embedded quotes", () => {
    const quote = readFileSync(
      resolve(__dirname, "../../components/common/QuotedPostEmbed.tsx"),
      "utf8",
    );
    expect(quote).toMatch(/<FeedCardHeader\s+avatarSize=\{28\}\s+nameSize=\{13\}/);
  });

  it("keeps the New chip a step away from the badge", () => {
    expect(source).toMatch(/height: DISPLAY_NAME_LINE_HEIGHT,\s+marginLeft: 4,/);
  });

  it("locks the identity row and the New chip to the name line height", () => {
    expect(source).toContain(
      'alignItems: "center", minWidth: 0, height: DISPLAY_NAME_LINE_HEIGHT',
    );
    expect(source.match(/height: DISPLAY_NAME_LINE_HEIGHT/g)).toHaveLength(2);
    expect(source.match(/justifyContent: "center"/g)).toHaveLength(1);
  });

  it("keeps the New chip inside the name line instead of overflowing toward the username", () => {
    expect(newMemberChipSource).toContain("lineHeight: 16");
    expect(source).toContain("top: -1,");
  });

  it("renders New as a plain word, without a box or a picture", () => {
    expect(newMemberChipSource).not.toMatch(/backgroundColor|borderWidth|borderRadius/);
    expect(newMemberChipSource).not.toContain('name="Sparkles"');
    expect(newMemberChipSource).not.toContain("CHIP_ICON_SIZE");
    expect(newMemberChipSource).not.toContain('../ui/Icon');
  });
});
