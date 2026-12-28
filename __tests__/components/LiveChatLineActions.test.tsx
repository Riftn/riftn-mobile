import React from "react";
import { act, fireEvent, render } from "@testing-library/react-native";
import { chatLineGem, wearPostGift } from "../../libs/post-gifts";
import LiveChatLineActions from "../../components/LiveChat/LiveChatLineActions";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", Text: "Text", Pressable: "Pressable", StyleSheet: { flatten: (s: unknown) => s } }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../components/ui/Icon", () => "Icon");
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({ isLight: false }) }));
jest.mock("../../libs/storage", () => ({ storage: { getString: () => undefined, set: () => {} } }));
jest.mock("../../components/Home/TipGemIcon", () => ({ TipGemIcon: "TipGemIcon" }));

it("offers only what applies to the line, and shows what it was tipped", () => {
  const reply = jest.fn();
  const tip = jest.fn();
  const view = render(<LiveChatLineActions onReply={reply} onTip={tip} onTranslate={jest.fn()} onMore={jest.fn()} />);
  for (const id of ["reply", "tip", "translate", "more"]) expect(view.getByTestId(`line-${id}`)).toBeTruthy();
  expect(view.queryByTestId("line-tips")).toBeNull();
  fireEvent.press(view.getByTestId("line-tip"));
  expect(tip).toHaveBeenCalledTimes(1);
  expect(reply).not.toHaveBeenCalled();

  // Your own line: no Tip, the total stays.
  view.rerender(<LiveChatLineActions onReply={reply} tips={1500} onMore={jest.fn()} />);
  expect(view.queryByTestId("line-tip")).toBeNull();
  expect(view.queryByTestId("line-translate")).toBeNull();
  expect(view.getByTestId("line-tips").props.children).toBe("1.5K");
});

it("wears the gift this person sent to the line, and only that line", () => {
  const view = render(
    <>
      <LiveChatLineActions messageId="m1" onTip={jest.fn()} onMore={jest.fn()} />
      <LiveChatLineActions messageId="m2" onTip={jest.fn()} onMore={jest.fn()} />
    </>,
  );
  act(() => wearPostGift(chatLineGem("m1"), "rose"));
  expect(view.UNSAFE_getAllByType("TipGemIcon" as never).map((gem) => gem.props.gift)).toEqual(["rose", undefined]);
});
