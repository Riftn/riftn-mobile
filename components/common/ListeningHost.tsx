/**
 * Renders nothing. Feeds the corner player and the radio into the
 * "Listening on Riftn" reporter (libs/now-playing) for the whole session.
 */
import { useEffect } from "react";

import { subscribeAudioPostState } from "../../libs/audio-post-playback";
import { syncCornerListening, syncRadioListening } from "../../libs/now-playing";
import { subscribeRadioState } from "../../libs/radio-player";

export default function ListeningHost() {
  useEffect(() => {
    const offCorner = subscribeAudioPostState(syncCornerListening);
    const offRadio = subscribeRadioState(syncRadioListening);
    return () => {
      offCorner();
      offRadio();
    };
  }, []);
  return null;
}
