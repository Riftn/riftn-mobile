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

it("starts compact, grows with wrapped lines and shrinks again without losing Android's spare line", () => {
  const view = render(<ComposerBodyInput compact placeholder="Post" multiline value="" onChangeText={jest.fn()} />);
  const input = () => view.getByPlaceholderText("Post");
  const height = () => Object.assign({}, ...input().props.style).minHeight;
  const measure = (height: number) =>
    fireEvent(input(), "contentSizeChange", { nativeEvent: { contentSize: { height } } });

  measure(24);
  expect(height()).toBe(44);
  fireEvent.changeText(input(), "A line that wraps");
  measure(48);
  expect(height()).toBe(76);
  fireEvent.changeText(input(), "One");
  measure(24);
  expect(height()).toBe(52);
  fireEvent.changeText(input(), "");
  expect(height()).toBe(44);
});
