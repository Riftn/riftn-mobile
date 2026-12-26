import React, { memo, useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { TipGemIcon } from "../Home/TipGemIcon";
import { chatLineGem, measureGem, openPostGem, usePostGift } from "../../libs/post-gifts";
import { useAppTheme } from "../../context/ThemeContext";
import { formatCount } from "../../libs/format-count";

const INK = "#A1A1AA";
const SIZE = 16;
// 24pt tall in the line, 44pt to the thumb.
const SLOP = { top: 8, bottom: 12 };

function LineButton({ id, label, onPress, onLongPress, children }: {
  id: string; label: string; onPress: () => void; onLongPress?: () => void; children: React.ReactNode;
}) {
  return (
    <Pressable
      testID={`line-${id}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      hitSlop={SLOP}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, minWidth: 40, height: 24, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 6 })}
    >
      {children}
    </Pressable>
  );
}

/**
 * The small row under a Public Chat line: Reply, Tip, Translate and More.
 * A button only shows when its action applies, and a tipped line keeps its
 * total beside the gem (on your own lines too, where there is no Tip).
 */
function LiveChatLineActions({ messageId, onReply, onTip, tips = 0, onTranslate, translated, onMore, hidden = false, textScale = 1, ink = INK }: {
  /** The line, so a gift sent to it knows which diamond to land in. */
  messageId?: string;
  onReply?: () => void;
  onTip?: () => void;
  /** Tokens the line has received. */
  tips?: number;
  onTranslate?: () => void;
  translated?: boolean;
  onMore: () => void;
  /** While lines are being picked: the row goes but keeps its room, so nothing moves. */
  hidden?: boolean;
  textScale?: number;
  /** Icon colour, for a line on a coloured bubble. */
  ink?: string;
}) {
  const { t } = useTranslation();
  // The gem swirls when a tip lands while the line is on screen, not on load.
  const [burst, setBurst] = useState(0);
  const last = useRef(tips);
  useEffect(() => {
    if (tips > last.current) setBurst((n) => n + 1);
    last.current = tips;
  }, [tips]);

  const gemId = messageId ? chatLineGem(messageId) : undefined;
  const gift = usePostGift(gemId);
  const gem = useRef<View | null>(null);
  const { isLight } = useAppTheme();
  const canTip = !!onTip;
  // The icons on a coloured bubble are always light.
  const light = isLight && ink === INK;
  useEffect(() => {
    if (!gemId || !canTip) return;
    return openPostGem(gemId, { light, measure: measureGem(() => gem.current) });
  }, [gemId, canTip, light]);

  const tipLabel = t("comments.tip");
  const tipFace = (
    <>
      <View ref={gem} collapsable={false}>
        <TipGemIcon tipped={tips > 0} burstKey={burst} gift={gift} size={SIZE} color={ink} quiet counted />
      </View>
      {tips > 0 ? (
        <Text testID="line-tips" style={{ fontSize: 11 * textScale, color: ink, fontVariant: ["tabular-nums"] }}>{formatCount(tips)}</Text>
      ) : null}
    </>
  );

  return (
    <View
      testID="line-actions"
      pointerEvents={hidden ? "none" : "auto"}
      // The first icon, not its touch box, lines up with the words above.
      style={{ flexDirection: "row", alignItems: "center", alignSelf: "flex-start", marginTop: 2, marginLeft: onReply ? -12 : -6, opacity: hidden ? 0 : 1 }}
    >
      {onReply ? (
        <LineButton id="reply" label={t("liveChat.reply")} onPress={onReply} onLongPress={onMore}>
          <Icon name="Reply" size={SIZE} color={ink} />
        </LineButton>
      ) : null}
      {onTip ? (
        <LineButton id="tip" label={tips > 0 ? `${tipLabel}, ${formatCount(tips)}` : tipLabel} onPress={onTip} onLongPress={onMore}>
          {tipFace}
        </LineButton>
      ) : tips > 0 ? (
        <View style={{ height: 24, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10 }}>{tipFace}</View>
      ) : null}
      {onTranslate ? (
        <LineButton id="translate" label={translated ? t("common.showOriginal") : t("common.translate")} onPress={onTranslate} onLongPress={onMore}>
          <Icon name="Languages" size={SIZE} color={ink} />
        </LineButton>
      ) : null}
      <LineButton id="more" label={t("player.moreOptions")} onPress={onMore}>
        <Icon name="MoreHorizontal" size={SIZE} color={ink} />
      </LineButton>
    </View>
  );
}

export default memo(LiveChatLineActions);
