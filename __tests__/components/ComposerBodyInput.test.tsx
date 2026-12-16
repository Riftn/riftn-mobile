import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import ComposerBodyInput from "../../components/Upload/ComposerBodyInput";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  Platform: { OS: "android", select: (o: Record<string, unknown>) => o.android }, TextInput: "TextInput",
  StyleSheet: { flatten: (style: unknown) => style },
}));

it("keeps the latest quote words as older updates arrive and accepts a new draft", () => {
  const change = jest.fn();
  const field = (value: string) => (
    <ComposerBodyInput placeholder="Add your own words" multiline value={value} onChangeText={change} />
  );
  const view = render(field(""));
  const input = () => view.getByPlaceholderText("Add your own words");
  expect(input().props.underlineColorAndroid).toBe("transparent");
  fireEvent.changeText(input(), "One");
  fireEvent.changeText(input(), "One\nTwo");
  expect(change).toHaveBeenLastCalledWith("One\nTwo");
  view.rerender(field("One"));
  expect(input().props.value).toBe("One\nTwo");
  view.rerender(field("One\nTwo"));
  view.rerender(field("Other draft"));
  expect(input().props.value).toBe("Other draft");
});
