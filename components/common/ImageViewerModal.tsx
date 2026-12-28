import React, { useEffect } from "react";
import { Modal } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ImageViewer } from "../../screens/ImageViewerScreen";
import { registerNavigationOverlay } from "../../libs/clear-for-navigation";

/**
 * The fullscreen image viewer as an overlay, for surfaces that sit above the
 * navigator (a profile on Android), where navigating to ImageViewer opens it
 * underneath them.
 */
export default function ImageViewerModal({ images, onClose, allowDownload, initialIndex = 0 }: {
  /** Nothing to show closes it. */
  images: string[] | null;
  onClose: () => void;
  /** Show the Download button (saves to the gallery). */
  allowDownload?: boolean;
  /** Which picture opens first. */
  initialIndex?: number;
}) {
  const open = !!images?.length;
  // A notification tap closes it first, or the page it opens lands under it.
  useEffect(() => (open ? registerNavigationOverlay(onClose) : undefined), [open, onClose]);
  if (!images?.length) return null;
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <ImageViewer params={{ images, initialIndex: Math.min(Math.max(0, initialIndex), images.length - 1), allowDownload }} onClose={onClose} />
      </GestureHandlerRootView>
    </Modal>
  );
}
