/**
 * What a live shows while it connects: the picture the viewer just tapped
 * (the card's cover, or the broadcast's latest frame) dimmed, with the
 * loader on top. Before this the screen went black until the first frame,
 * which read as "nothing is happening" on a slow connection.
 */
import { usePlaybackWait } from '../../hooks/usePlaybackWait';
import React, { memo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import LiveBufferRing from "./LiveBufferRing";

interface Props {
  uri?: string | null;
  /** Takes over from one already on screen: no fade in, and the player draws the loader. */
  still?: boolean;
}

const LiveLoadingPoster: React.FC<Props> = ({ uri, still = false }) => {
  const [failed, setFailed] = useState(false);
  const showPicture = !!uri && !failed;
  const showLoader = usePlaybackWait(!still, uri || "poster");
  return (
    <View style={styles.fill} pointerEvents="none">
      {showPicture ? (
        <>
          <Image
            source={{ uri }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={still ? 0 : 120}
            cachePolicy="memory-disk"
            onError={() => setFailed(true)}
          />
          <View style={[StyleSheet.absoluteFill, styles.dim]} />
        </>
      ) : null}
      {showLoader && <LiveBufferRing />}
    </View>
  );
};

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    backgroundColor: "#000",
    alignItems: "center",
    justifyContent: "center",
  },
  dim: { backgroundColor: "rgba(0,0,0,0.45)" },
});

export default memo(LiveLoadingPoster);
