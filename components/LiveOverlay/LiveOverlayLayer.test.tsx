import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { View } from "react-native";
import { newWidget } from "../../libs/live-overlay/registry";
import type { PublicOverlay } from "../../libs/live-overlay/types";
import LiveOverlayLayer from "./LiveOverlayLayer";

jest.mock("../../libs/jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  View: "View",
  StyleSheet: { absoluteFill: {} },
  Animated: { View: "AnimatedView", ValueXY: class { getTranslateTransform() { return []; } } },
}));
jest.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));
jest.mock("../../context/AuthContext", () => ({ useUser: () => null }));
jest.mock("../../context/WebSocketContext", () => ({ useWebSocket: () => ({ on: () => () => {} }) }));
jest.mock("../../hooks/useStreamOverlay", () => ({ streamOverlayKey: () => [] }));
jest.mock("./OverlayWidgets", () => ({ OverlayWidgetView: () => null }));
jest.mock("./ruleBus", () => ({
  createRuleBus: () => ({ publish: jest.fn() }),
  RuleAudio: () => null,
  RuleBusContext: jest.requireActual("react").createContext(null),
}));
jest.mock("./poll", () => ({
  PollContext: jest.requireActual("react").createContext(null),
  PollWidget: () => null,
  useStreamPoll: () => ({ poll: null }),
}));
jest.mock("./subathon", () => ({
  OverlayCreatorContext: jest.requireActual("react").createContext(""),
  SubathonContext: jest.requireActual("react").createContext(null),
  useStreamSubathon: () => null,
}));

jest.mock("./hypeTrain", () => ({ HypeContext: jest.requireActual("react").createContext(null) }));
jest.mock("../LiveViewer/HypeTrainBar", () => ({ useStreamHype: jest.fn(() => null) }));
jest.mock("../../libs/tipTts", () => ({ isTipTtsEnabled: () => true }));
jest.mock("./fx/FxHits", () => ({ FxHits: () => null }));
const mockFx = { Layer: null as unknown, state: null, onState: () => {}, takes: (w: { kind: string }) => w.kind === "studio_fx" };
jest.mock("./fx/useFxLayer", () => ({ useFxLayer: () => mockFx }));

const { useStreamHype } = jest.requireMock("../LiveViewer/HypeTrainBar");
const { OverlayWidgetView } = jest.requireMock("./OverlayWidgets");

function drawn(renderIn: PublicOverlay["renderIn"], widgets = [newWidget("viewer_count", []), newWidget("chat_box", [])]) {
  const overlay = {
    renderIn, version: 1, stats: { totalTips: 0, followers: 0 },
    widgets,
  } as PublicOverlay;
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(
      <LiveOverlayLayer streamId="s" overlay={overlay} videoSize={{ width: 1280, height: 720 }} initialViewers={0} />,
    );
  });
  const layer = tree.root.findAllByType(View).find((v) => v.props.onLayout)!;
  act(() => layer.props.onLayout({ nativeEvent: { layout: { width: 400, height: 800 } } }));
  const kinds = tree.root.findAllByType(OverlayWidgetView).map((w) => w.props.kind);
  act(() => tree.unmount());
  return kinds;
}

it("never draws the creator's chat box behind the live chat", () => {
  expect(drawn("app")).toEqual(["viewer_count"]);
  expect(drawn("video")).toEqual([]);
});

it("leaves a dressed widget to the engine, and never draws it twice", () => {
  const shows: Record<string, boolean> = {};
  mockFx.Layer = (props: any) => {
    for (const w of props.overlay.widgets) shows[w.kind] = props.shows(w);
    return null;
  };
  mockFx.takes = (w) => w.kind !== "viewer_count";
  const widgets = ["viewer_count", "goal_bar", "chat_box", "poll"].map((kind) => newWidget(kind as any, []));
  expect(drawn("app", widgets)).toEqual(["viewer_count"]);
  expect(shows).toEqual({ viewer_count: true, goal_bar: true, chat_box: false, poll: true });
  // Drawn into the video already: only the poll, which people touch, is left for the app.
  expect(drawn("video", widgets)).toEqual([]);
  expect(shows).toEqual({ viewer_count: false, goal_bar: false, chat_box: false, poll: true });
});

it("asks for the hype train only when the creator placed it", () => {
  drawn("app");
  expect(useStreamHype).toHaveBeenLastCalledWith(null, expect.anything());
  drawn("app", [newWidget("hype_train", [])]);
  expect(useStreamHype).toHaveBeenLastCalledWith("s", expect.anything());
  drawn("video", [newWidget("hype_train", [])]);
  expect(useStreamHype).toHaveBeenLastCalledWith(null, expect.anything());
});
