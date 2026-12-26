import { createElement, useEffect, useRef, type ComponentType } from 'react';
import { View } from 'react-native';
import { onRemote } from './remote.web';

/** The Samsung build's side of lib/tv.ts. The focus engine is in remote.web.ts. */
export const isTV = true;

export type TVEvent = { eventType: string; eventKeyAction?: number; tag?: number };

export const TVFocusGuideView: ComponentType<any> = ({
  autoFocus,
  trapFocusUp,
  trapFocusDown,
  trapFocusLeft,
  trapFocusRight,
  ...props
}) => {
  const trapped = trapFocusUp && trapFocusDown && trapFocusLeft && trapFocusRight;
  const marks = { ...(autoFocus && { tvGuide: '1' }), ...(trapped && { tvTrap: '1' }) };
  return createElement(View, { ...props, dataSet: marks });
};

export function useTVEventHandler(handler: (event: TVEvent) => void): void {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => onRemote((event) => latest.current(event)), []);
}
