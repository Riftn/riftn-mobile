import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { View } from "react-native";
import { newWidget } from "../../libs/live-overlay/registry";
import type { PublicOverlay } from "../../libs/live-overlay/types";
import LiveOverlayLayer from "./LiveOverlayLayer";

jest.mock("../../libs/jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", StyleSheet: { absoluteFill: {} } }));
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

const { OverlayWidgetView } = jest.requireMock("./OverlayWidgets");

function drawn(renderIn: PublicOverlay["renderIn"]) {
  const overlay = {
    renderIn, version: 1, stats: { totalTips: 0, followers: 0 },
    widgets: [newWidget("viewer_count", []), newWidget("chat_box", [])],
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
