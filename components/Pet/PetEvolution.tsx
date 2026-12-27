import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { PET_STAGES, type PetStage, type StreamPet } from "../../services/stream-pet.service";

const PLAYER = "https://riftn.com/pets/ascend-v1/play";

export default function PetEvolution({ pet, stage, live, onEnd, onVisible }: {
  pet: StreamPet;
  stage: PetStage;
  live?: boolean;
  onVisible?: (visible: boolean) => void;
  onEnd?: () => void;
}) {
  const [ready, setReady] = useState(false);
  const uri = PLAYER + "#look=" + encodeURIComponent(pet.look) + "&color=" + encodeURIComponent(pet.color)
    + "&stage=" + PET_STAGES.indexOf(stage) + (live ? "&live=1" : "");
  const finish = () => {
    setReady(false);
    onVisible?.(false);
    onEnd?.();
  };
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: ready ? 1 : 0 }]}>
      <WebView
        source={{ uri }}
        style={{ flex: 1, backgroundColor: "transparent" }}
        containerStyle={{ backgroundColor: "transparent" }}
        scrollEnabled={false}
        bounces={false}
        allowFileAccess={false}
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={({ url }) => url === uri || url === PLAYER || url === "about:blank"}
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
