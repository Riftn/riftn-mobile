import React from 'react';
import { Image } from 'expo-image';
import PageContentSkeleton from './common/PageContentSkeleton';

const SOURCE = require('../assets/dehub-loader.gif');

interface DeHubLoaderProps {
  /** Rendered size in px (square). */
  size?: number;
  style?: any;
}

const Mark = ({ size, style }: { size: number; style?: any }) => (
  <Image
    source={SOURCE}
    style={[{ width: size, height: size, minWidth: size, minHeight: size, flexShrink: 0, aspectRatio: 1 }, style]}
    tintColor="#FFFFFF"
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
export const ButtonLoader = ({ size = 18, style }: DeHubLoaderProps) => (
  <Mark size={size} style={style} />
);

export default DeHubLoader;
