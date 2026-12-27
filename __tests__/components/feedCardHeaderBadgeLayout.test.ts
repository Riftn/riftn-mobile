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
  it("fits the shared badge to the name", () => {
    expect(source).toContain("size={DISPLAY_NAME_FONT_SIZE} lineHeight={DISPLAY_NAME_LINE_HEIGHT} />");
    expect(source).toMatch(/fontSize: DISPLAY_NAME_FONT_SIZE, lineHeight: DISPLAY_NAME_LINE_HEIGHT/);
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
    expect(newMemberChipSource).toContain("const CHIP_HEIGHT = 16");
    expect(newMemberChipSource).toContain("const CHIP_TEXT_LINE_HEIGHT = 12");
    expect(newMemberChipSource).not.toContain("py-0.5");
    expect(source).toContain("top: -1,");
  });

  it("renders the New chip as text only", () => {
    expect(newMemberChipSource).not.toContain('name="Sparkles"');
    expect(newMemberChipSource).not.toContain("CHIP_ICON_SIZE");
    expect(newMemberChipSource).not.toContain('../ui/Icon');
  });
});
