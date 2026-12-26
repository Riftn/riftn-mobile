import { PixelRatio } from 'react-native';
import { maxImageDensity } from './deviceTier';

/** A photo post's picture before its row has been measured: the screen minus the list's and the card's padding. */
export const imageWidthFor = (screenWidth: number) => screenWidth - 40;

// Feed pictures are fetched at no more than 2x pixels, about what X serves
// its timeline. At 2.8x a full-width photo came back 1080px wide, and each
// new picture's bitmap is copied to the GPU on the frame it scrolls in: on a
// Galaxy S24+ those copies were most of the slow frames while scrolling.
// Tapping a picture still opens the full original.
export const feedFetchWidth = (widthPt: number) => widthPt * Math.min(1, maxImageDensity() / PixelRatio.get());

/** The width a card on this screen asks for its photos at, so whoever asks ahead gets the same copy. */
export const feedPhotoWidth = (screenWidth: number) => feedFetchWidth(imageWidthFor(screenWidth));
