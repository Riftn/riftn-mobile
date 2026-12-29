import React from "react";
import { Alert } from "react-native";
import { fireEvent, render } from "@testing-library/react-native";
import { DmDecryptButton } from "../../components/DM/DmDecryptButton";
import { isExternalSigner } from "../../libs/provider.registry";

jest.mock("react-native", () => ({
  Pressable: "Pressable", Text: "Text", ActivityIndicator: "ActivityIndicator",
  Alert: { alert: jest.fn() },
  StyleSheet: { create: (styles: unknown) => styles, flatten: (styles: unknown) => styles },
  Platform: { OS: "android" },
}));
jest.mock("dehub-jsx/jsx-runtime", () => require("react/jsx-runtime"));
jest.mock("../../components/ui/Icon", () => () => null);
jest.mock("../../libs/provider.registry", () => ({ isExternalSigner: jest.fn(() => false) }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

afterEach(() => { jest.clearAllMocks(); });

it.each([true, false])("waits for wallet confirmation before decryption (grouped %s)", grouped => {
  const prompt = jest.mocked(Alert.alert);
  const sign = jest.fn();
  const view = render(<DmDecryptButton grouped={grouped} ink="white" busy={false} onDecrypt={sign} />);
  expect(prompt).not.toHaveBeenCalled();
  fireEvent.press(view.getByLabelText(/^messages\.decryptMessages?$/));
  expect(prompt).toHaveBeenCalledTimes(1);
  const [title, body, actions] = prompt.mock.calls[0];
  expect(title).toBe(grouped ? "messages.decryptMessages" : "messages.decryptMessage");
  expect(body).toBe("messages.confirmDecryption");
  expect(actions?.[0].style).toBe("cancel");
  expect(sign).not.toHaveBeenCalled();
  actions?.[1].onPress?.();
  expect(sign).toHaveBeenCalledTimes(1);
});

it("hands an external request to the wallet once", () => {
  jest.mocked(isExternalSigner).mockReturnValueOnce(true);
  const sign = jest.fn();
  const view = render(<DmDecryptButton ink="white" busy={false} onDecrypt={sign} />);
  fireEvent.press(view.getByLabelText(/^messages\.decryptMessages?$/));
  view.rerender(<DmDecryptButton ink="white" busy onDecrypt={sign} />);
  fireEvent.press(view.getByLabelText(/^messages\.decryptMessages?$/));
  expect(sign).toHaveBeenCalledTimes(1);
});
