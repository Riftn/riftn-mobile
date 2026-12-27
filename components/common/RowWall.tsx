import React, { Component, type ErrorInfo, type ReactElement, type ReactNode } from "react";
import { createLogger } from "../../libs/logger";

const logger = createLogger("RowWall");

/** Faults already in the log: a line that fails each time it scrolls by is told once. */
const told = new Set<string>();

interface RowWallProps {
  /** What the row shows. A list hands a row's place on to the next item, and that one starts fresh. */
  item: unknown;
  /** Which list this is, for the log. */
  scope: string;
  children: ReactNode;
}

interface RowWallState {
  item: unknown;
  failed: boolean;
}

/**
 * One row of a list behind its own wall: a row that can't be drawn is left out
 * and the rest of the list stays.
 *
 * ErrorBoundary guards a whole screen, so it throws the saved cache away and
 * restarts the app when the fault comes back. One odd row is worth neither.
 */
export class RowWall extends Component<RowWallProps, RowWallState> {
  state: RowWallState = { item: this.props.item, failed: false };

  static getDerivedStateFromError(): Partial<RowWallState> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: RowWallProps, state: RowWallState): RowWallState | null {
    return Object.is(props.item, state.item) ? null : { item: props.item, failed: false };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    const { scope } = this.props;
    const fault = `${scope}: ${error?.message}`;
    if (told.has(fault)) return;
    told.add(fault);
    logger.error("A row could not be drawn", error, { scope, componentStack: info.componentStack?.slice(0, 1500) });
  }

  render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

type DrawRow<Info> = (info: Info) => ReactElement | null;

/** Runs the list's own renderItem inside the wall, so what it works out on the way is covered too. */
function Row<Info>({ draw, info }: { draw: DrawRow<Info>; info: Info }) {
  return draw(info);
}

const walled = new WeakMap<object, unknown>();

/**
 * `renderItem={wallRows(renderItem, "chat")}` puts every row of a list behind
 * its own wall. The same function in gives the same function out, so a list
 * whose renderItem holds still keeps skipping its re-renders.
 */
export function wallRows<Info extends { item: unknown }>(draw: DrawRow<Info>, scope: string): DrawRow<Info> {
  const made = walled.get(draw) as DrawRow<Info> | undefined;
  if (made) return made;
  const drawWalled: DrawRow<Info> = (info) => (
    <RowWall item={info.item} scope={scope}>
      <Row draw={draw} info={info} />
    </RowWall>
  );
  walled.set(draw, drawWalled);
  return drawWalled;
}
