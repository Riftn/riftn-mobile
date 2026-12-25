import { useCallback, useEffect, useRef } from "react";

type AutoStartLiveOptions = {
  /** Opened from the post screen's Go Live, where the devices were picked. */
  enabled: boolean;
  /** The producer is still before going on air, on this phone's own devices. */
  waiting: boolean;
  streamChecked: boolean;
  /** The camera is wanted and the system was never asked for it. */
  needsCameraPrompt: boolean;
  requestCamera: () => unknown;
  /** The picture is up and the stream can take it. */
  canStart: boolean;
  onStart: () => void;
};

/**
 * Go Live means live: asks for the camera if it was never asked for, then goes
 * on air the moment the picture is ready. Runs once. Changing a device while
 * waiting cancels it, so a later preview never goes on air by itself.
 */
export function useAutoStartLive({
  enabled,
  waiting,
  streamChecked,
  needsCameraPrompt,
  requestCamera,
  canStart,
  onStart,
}: AutoStartLiveOptions) {
  const armedRef = useRef(enabled);
  const askedRef = useRef(false);
  const cancel = useCallback(() => {
    armedRef.current = false;
  }, []);

  useEffect(() => {
    if (!armedRef.current || !streamChecked) return;
    if (!waiting) {
      armedRef.current = false;
      return;
    }
    if (needsCameraPrompt && !askedRef.current) {
      askedRef.current = true;
      void requestCamera();
    }
    if (!canStart) return;
    armedRef.current = false;
    onStart();
  }, [waiting, streamChecked, needsCameraPrompt, requestCamera, canStart, onStart]);

  return cancel;
}
