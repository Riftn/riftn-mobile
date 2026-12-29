import React, { memo, useEffect } from "react";
import { Animated, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { animatedChatEmoji } from "../../libs/chatReactionEmoji";
import { EmojiClip } from "../ChatReactions/EmojiClip";
import { useClipPlayer } from "../ChatReactions/useClipPlayer";

const SIZE = 48;
const BOX = 58;

/** A private message that is one emoji: big, no bubble. The common ones move once when they show. */
export const SoloEmoji = memo(function SoloEmoji({ emoji }: { emoji: string }) {
  const player = useClipPlayer();
  const reduceMotion = useReducedMotion();
  const { prepare, begin } = player;
  useEffect(() => {
    const art = animatedChatEmoji(emoji);
    if (art && !reduceMotion && prepare(art)) begin(false);
  }, [emoji, reduceMotion, prepare, begin]);
  const clip = player.clip;
  return (
    <View collapsable={false} style={{ width: 68, height: 64, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={{ opacity: player.stillOpacity }}>
        <Text allowFontScaling={false} style={{ fontSize: SIZE, lineHeight: 60, includeFontPadding: false, textAlignVertical: "center" }}>{emoji}</Text>
      </Animated.View>
      {clip ? (
        <Animated.View pointerEvents="none" style={{ position: "absolute", width: BOX, height: BOX, opacity: player.clipOpacity }}>
          <EmojiClip
            key={clip.key}
            uri={clip.uri}
            ms={clip.ms}
            size={BOX}
            play={player.playing}
            onReady={() => player.onReady(clip.key)}
            onEnd={() => player.onEnd(clip.key)}
          />
        </Animated.View>
      ) : null}
    </View>
  );
});
