import React from 'react';
import { Image } from 'expo-image';
import PageContentSkeleton from './common/PageContentSkeleton';

const SOURCE = require('../assets/dehub-loader.gif');

interface DeHubLoaderProps {
  /** Rendered size in px (square). */
  size?: number;
  style?: any;
  /** The ink of the button it stands in: a white mark on the solid white key could not be seen. */
  color?: string;
}

const Mark = ({ size, style, color = "#FFFFFF" }: { size: number; style?: any; color?: string }) => (
  <Image
    source={SOURCE}
    style={[{ width: size, height: size, minWidth: size, minHeight: size, flexShrink: 0, aspectRatio: 1 }, style]}
    tintColor={color}
    contentFit="contain"
    // The mark loops forever by design; caching it keeps a re-mount from
    // flashing an empty box on the first frame.
    cachePolicy="memory-disk"
    accessible={false}
  />
);

export const DeHubLoader = ({ size = 64, style }: DeHubLoaderProps) =>
  size >= 40 ? <PageContentSkeleton style={style} /> : <Mark size={size} style={style} />;

/** Icon-sized mark for inside a button. Default 18 px matches the icon slots. */
export const ButtonLoader = ({ size = 18, style, color }: DeHubLoaderProps) => (
  <Mark size={size} style={style} color={color} />
);

export default DeHubLoader;
