import React from "react";
import renderer, { act } from "react-test-renderer";
import { readFileSync } from "fs";
import { join } from "path";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ Modal: "Modal", View: "View" }));
const mockTheme = { isLight: true };
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => mockTheme }));
jest.mock("../../hooks/useLightClock", () => ({ useLightClock: () => true }));

import DarkPageModal from "../../components/ui/DarkPageModal";

function pageClass(): string {
  let tree: renderer.ReactTestRenderer;
  act(() => { tree = renderer.create(<DarkPageModal><></></DarkPageModal>); });
  const box = tree!.root.findAll((n) => typeof n.props.className === "string")[0];
  return box.props.className;
}

describe("a page that is black on every theme", () => {
  it("keeps its white words white on a light theme", () => {
    mockTheme.isLight = true;
    expect(pageClass()).toContain("dark-surface");
  });
  it("leaves the colours alone on a dark theme", () => {
    mockTheme.isLight = false;
    expect(pageClass()).not.toContain("dark-surface");
  });
  it("is not used by pages that turn light themselves: their clock would be white on white", () => {
    for (const file of ["components/DM/DmVideoStudio.tsx", "components/CreatorFlow/FlowAuthor.tsx"]) {
      expect(readFileSync(join(__dirname, "../..", file), "utf8")).not.toContain("DarkPageModal");
    }
  });
});
