import React from "react";
import renderer, { act } from "react-test-renderer";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", Text: "Text" }));
jest.mock("../../components/ui/EmptyArt", () => ({ __esModule: true, default: "EmptyArt" }));

import SheetEmpty from "../../components/ui/SheetEmpty";

describe("an empty list in a sheet", () => {
  it("shows the theme's drawing with one line under it", () => {
    let tree!: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(<SheetEmpty icon="messages" text="No chats yet" />);
    });
    const art = tree.root.findByType("EmptyArt" as never);
    expect(art.props.icon).toBe("messages");
    expect(tree.root.findByType("Text" as never).props.children).toBe("No chats yet");
  });
});
