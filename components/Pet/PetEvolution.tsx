import React, { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { PET_STAGES, type PetStage, type StreamPet } from "../../services/stream-pet.service";

import { evolutionScene } from "./evolution-scene";

export default function PetEvolution({ pet, stage, live, onEnd, onVisible }: {
  pet: StreamPet;
  stage: PetStage;
  live?: boolean;
  onVisible?: (visible: boolean) => void;
  onEnd?: () => void;
}) {
  const [ready, setReady] = useState(false);
  const source = useMemo(() => ({ html: evolutionScene(pet.look, pet.color, PET_STAGES.indexOf(stage), live) }),
    [pet.look, pet.color, stage, live]);
  const finish = () => {
    setReady(false);
    onVisible?.(false);
    onEnd?.();
  };
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: ready ? 1 : 0 }]}>
      <WebView
        source={source}
        originWhitelist={["*"]}
        style={{ flex: 1, backgroundColor: "transparent" }}
        containerStyle={{ backgroundColor: "transparent" }}
        scrollEnabled={false}
        bounces={false}
        allowFileAccess={false}
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={({ url }) => url.startsWith("data:text/html") || url === "about:blank"}
        onMessage={({ nativeEvent }) => {
          if (nativeEvent.data === "pet-evolution:ready") {
            setReady(true);
            onVisible?.(true);
          }
          if (nativeEvent.data === "pet-evolution:done" || nativeEvent.data === "pet-evolution:failed") finish();
        }}
        onError={finish}
        onHttpError={finish}
        onRenderProcessGone={finish}
        onContentProcessDidTerminate={finish}
      />
    </View>
  );
}
