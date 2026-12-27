import React, { createContext, useCallback, useContext, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";

type Entry = { layer: React.ReactElement; close: () => void };
const Viewport = createContext<React.Dispatch<React.SetStateAction<Entry | null>> | null>(null);

export function useHasMenuViewport() {
  return useContext(Viewport) !== null;
}

type MenuBackHandle = { close?: () => void };

// Native Modal consumes Android Back before BackHandler sees it. Give the
// menu first refusal without pushing another window over the current one.
export function useMenuBack(closeParent: () => void) {
  const backRef = useRef<MenuBackHandle>(null);
  const onRequestClose = useCallback(() => {
    if (backRef.current?.close) backRef.current.close();
    else closeParent();
  }, [closeParent]);
  return { backRef, onRequestClose };
}

/** A row inside a scrolling card needs the viewport of the enclosing panel.
 * The child element stays identical while only the overlay changes. */
export function MenuViewport({ children, backRef }: {
  children: React.ReactNode;
  backRef?: React.Ref<MenuBackHandle>;
}) {
  const [entry, setEntry] = useState<Entry | null>(null);
  useImperativeHandle(backRef, () => ({ close: entry?.close }), [entry]);
  return (
    <>
      <Viewport.Provider value={setEntry}>{children}</Viewport.Provider>
      {entry?.layer}
    </>
  );
}

export function MenuInViewport({ children, close }: { children: React.ReactElement; close: () => void }) {
  const publish = useContext(Viewport);
  useLayoutEffect(() => {
    if (!publish) return;
    const entry = { layer: children, close };
    publish(entry);
    // A recycled card must not dismiss the next card's menu.
    return () => publish(current => current === entry ? null : current);
  }, [publish, children, close]);
  return publish ? null : children;
}
