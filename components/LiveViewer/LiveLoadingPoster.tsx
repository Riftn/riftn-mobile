/**
 * What a live shows while it connects: the picture the viewer just tapped
 * (the card's cover, or the broadcast's latest frame) dimmed, with the
 * loader on top. Before this the screen went black until the first frame,
 * which read as "nothing is happening" on a slow connection.
 */
import { usePlaybackWait } from '../../hooks/usePlaybackWait';
import React, { memo, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { Image } from "expo-image";
import LiveBufferRing from "./LiveBufferRing";
import TappedPicture from "../Home/TappedPicture";
import type { OpenFrom } from "../../libs/videoOpening";

interface Props {
  uri?: string | null;
  /** Takes over from one already on screen: no fade in, and the player draws the loader. */
  still?: boolean;
  /** How the player will show the live. Unknown: the picture's own shape decides. */
  fit?: "cover" | "contain";
  /** The picture on the card that was tapped: there from the first moment, while `uri` is still decoded at this size. */
  card?: OpenFrom;
  /** The picture is on screen, or will not come. */
  onShown?: () => void;
}

function CardPicture({ card, fills, onShown }: { card: OpenFrom; fills: boolean; onShown?: () => void }) {
  const room = useWindowDimensions();
  const width = fills ? Math.max(room.width, room.height * card.aspect) : room.width;
  return (
    // Out of the loader's way: side by side in the middle, the two pushed each
    // other apart, and the picture was there twice.
    <View style={styles.middle}>
      <View style={{ width, height: width / card.aspect }}>
        <TappedPicture from={card} width={width} onShown={onShown} />
      </View>
    </View>
  );
}

const LiveLoadingPoster: React.FC<Props> = ({ uri, still = false, fit, card, onShown }) => {
  const [failed, setFailed] = useState(false);
  // A wide live never fills the screen. Its cover filled it anyway, so every
  // wide live opened tall and then turned. Drawn once its shape is known.
  const [ownFit, setOwnFit] = useState<{ uri: string; fit: "cover" | "contain" } | null>(null);
  const shownFit = fit ?? (ownFit && ownFit.uri === uri ? ownFit.fit : null);
  const showPicture = !!uri && !failed;
  const showLoader = usePlaybackWait(!still, uri || "poster");
  const ownCard = card?.picture && card.picture === uri ? card : null;
  return (
    <View style={styles.fill} pointerEvents="none">
      {showPicture ? (
        <>
          {ownCard ? <CardPicture card={ownCard} fills={ownCard.aspect < 1 && fit !== "contain"} onShown={onShown} /> : null}
          <Image
            source={{ uri }}
            style={[StyleSheet.absoluteFill, !shownFit && styles.unknown]}
            contentFit={shownFit ?? "contain"}
            transition={still || ownCard ? 0 : 120}
            cachePolicy="memory-disk"
            onLoad={({ source }) => { if (uri) setOwnFit({ uri, fit: source.height > source.width ? "cover" : "contain" }); }}
            onDisplay={onShown}
            onError={() => { setFailed(true); onShown?.(); }}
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
  middle: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  unknown: { opacity: 0 },
  dim: { backgroundColor: "rgba(0,0,0,0.45)" },
});

export default memo(LiveLoadingPoster);
