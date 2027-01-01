import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

const mockInject = jest.fn(), mockEnsure = jest.fn(), mockSet = jest.fn();
let mockAllowed = false, mockOn = false;
jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ Share: {}, Text: "Text", View: "View", StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} } }));
jest.mock("react-native-webview", () => {
  const { Component } = jest.requireActual("react");
  class WebView extends Component {
    injectJavaScript = (code: string) => mockInject(code);
    postMessage = () => {};
    render() { return null; }
  }
  return { WebView };
});
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: "tr" } }) }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("react-native-reanimated", () => ({ __esModule: true, default: { View: "AnimatedView" }, FadeOut: { duration: () => undefined } }));
jest.mock("expo-image", () => ({ Image: "Image" }));
jest.mock("../../context/AuthContext", () => ({ useAuthState: () => ({ isSignedIn: true }) }));
jest.mock("../../hooks/useOpenSignIn", () => ({ useOpenSignIn: () => jest.fn() }));
jest.mock("../../hooks/useSquareNow", () => ({ useSquareNow: () => undefined }));
jest.mock("../../libs/auth.utils", () => ({ getAuthToken: jest.fn() }));
jest.mock("../../libs/kids-mode-lock", () => ({ isKidsModeLocked: () => false }));
jest.mock("../../libs/jsx/tone", () => ({ KeepDarkScope: "KeepDarkScope" }));
jest.mock("../../libs/read-languages", () => ({ getReadLanguages: () => ["de"] }));
jest.mock("../../libs/ai-consent", () => ({ hasAiConsent: () => mockAllowed, ensureAiConsent: () => mockEnsure() }));
jest.mock("../../libs/auto-translate-setting", () => ({
  autoTranslateEnabled: () => mockAllowed && mockOn,
  setAutoTranslateEnabled: (on: boolean) => { mockOn = on; mockSet(on); },
}));
jest.mock("../../components/Arcade/StreetWait", () => "StreetWait");
jest.mock("../../components/page/PageKit", () => ({ KitButton: "KitButton", ScenePane: "ScenePane", useFlatPage: () => false }));
jest.mock("../../components/ui/DarkPageModal", () => "DarkPageModal");
jest.mock("../../components/ui/LoadErrorState", () => "LoadErrorState");

import { WebView } from "react-native-webview";
import { SquareWorld } from "../../components/Stages/SquareDoor";

let tree: ReactTestRenderer;
const page = () => tree.root.findByType(WebView);
const say = (data: string, url = "https://riftn.com/square?app=1") => act(async () => { page().props.onMessage({ nativeEvent: { url, data } }); });
const open = () => act(async () => { tree = create(<SquareWorld onLeave={jest.fn()} />); });

beforeEach(() => { jest.clearAllMocks(); mockAllowed = false; mockOn = false; });
afterEach(() => act(() => tree.unmount()));

it("opens the square in the language of the app, with its choices", async () => {
  await open();
  const start = page().props.injectedJavaScriptBeforeContentLoaded as string;
  const kept: Record<string, string> = {}, window = {} as { riftnTranslate?: object };
  new Function("localStorage", "window", start)({ setItem: (key: string, value: string) => { kept[key] = value; } }, window);
  expect(kept).toEqual({ "user-preferred-language": "tr", "riftn.translate.readLanguages": '["de"]' });
  expect(window.riftnTranslate).toEqual({ allowed: false, on: false });
});

it("asks for permission before anything is translated", async () => {
  await open();
  mockEnsure.mockResolvedValue(false);
  await say("square:translate:on");
  expect(mockSet).not.toHaveBeenCalled();
  expect(mockInject.mock.calls.at(-1)[0]).toContain('{"allowed":false,"on":false}');
  mockEnsure.mockImplementation(async () => { mockAllowed = true; return true; });
  await say("square:translate:on");
  expect(mockSet).toHaveBeenLastCalledWith(true);
  expect(mockInject.mock.calls.at(-1)[0]).toContain('{"allowed":true,"on":true}');
});

it("switches off without asking, and listens to the square alone", async () => {
  await open();
  await say("square:translate:off");
  expect(mockEnsure).not.toHaveBeenCalled();
  expect(mockSet).toHaveBeenCalledWith(false);
  mockSet.mockClear();
  await say("square:translate:off", "https://example.com/");
  expect(mockSet).not.toHaveBeenCalled();
});
