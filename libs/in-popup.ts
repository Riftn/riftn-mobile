/**
 * The pop-up (a React Native `Modal`) a view is drawn in, or null on the page.
 *
 * `measureLayout` against the app's root used to fail for a pop-up's field; on
 * the new architecture it answers, so anything that moved "the page the field
 * is on" also moved the page behind an open drawer.
 */
export function popupOf(view: unknown): unknown {
  let at = (view as { __internalInstanceHandle?: Fiber } | null)?.__internalInstanceHandle;
  for (; at; at = at.return ?? undefined) {
    if (typeof at.type === "string" && at.type.includes("ModalHostView")) return at.stateNode ?? at;
  }
  return null;
}

type Fiber = { type?: unknown; stateNode?: unknown; return?: Fiber | null };
