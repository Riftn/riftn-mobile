import React from "react";
import { Text } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import StepOver from "../../components/ui/StepOver";

jest.mock("react-native", () => ({ StyleSheet: { create: (styles: object) => styles, absoluteFill: {} }, View: "View", Text: "Text" }));
jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));

test("the list stays mounted under what opened over it", () => {
  const born = jest.fn();
  const List = () => {
    React.useEffect(() => { born(); }, []);
    return <Text>List</Text>;
  };
  const page = (open: boolean) => <StepOver over={open ? <Text>Detail</Text> : null}><List /></StepOver>;
  let view!: ReactTestRenderer;
  act(() => { view = create(page(false)); });
  act(() => view.update(page(true)));
  expect(JSON.stringify(view.toJSON())).toContain("Detail");
  act(() => view.update(page(false)));
  expect(JSON.stringify(view.toJSON())).toContain("List");
  expect(born).toHaveBeenCalledTimes(1);
});
