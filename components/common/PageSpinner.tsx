import React from 'react';
import { ActivityIndicator, type ActivityIndicatorProps } from 'react-native';
import { useRouteBusy } from '../../context/RouteBusyContext';

/**
 * A page's own main spinner. While it is on screen the page's opening
 * placeholder stays up (for a short, capped time), so the placeholder is
 * followed by the finished page and nothing moves once it shows.
 *
 * For what a page needs before it has anything to show. A spinner in a button,
 * a sheet or a list footer stays a plain ActivityIndicator.
 */
export default function PageSpinner(props: ActivityIndicatorProps) {
  useRouteBusy();
  return <ActivityIndicator {...props} />;
}
