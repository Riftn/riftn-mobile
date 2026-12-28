import React, { useState, type ReactNode } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import Svg, { Path } from "react-native-svg";
import { PREMIUM_CROWN_PATHS, PREMIUM_TICK_PATHS, type PremiumLook } from "../../libs/premiumTick";
import { usePremiumLook } from "../../hooks/usePremiumStatus";

/** The blue tick itself. The white is hsla() because the tone pass turns hex whites dark in light themes. */
export function PremiumTick({ size = 16 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0.5 0.5 23 23" fill="none">
      <Path d={PREMIUM_TICK_PATHS.seal} fill="#1d6ff0" />
      <Path d={PREMIUM_TICK_PATHS.check} stroke="hsla(0,0%,100%,1)" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** The crown, in the ink of the page: the tone pass turns this white dark in light themes, as it does the name's. */
export function PremiumCrown({ size = 16 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="2.6 2.4 26.8 26.8" fill="none">
      <Path d={PREMIUM_CROWN_PATHS.line} stroke="#FFFFFF" strokeWidth={PREMIUM_CROWN_PATHS.width} strokeLinejoin="round" />
      <Path d={PREMIUM_CROWN_PATHS.base} fill="#FFFFFF" />
    </Svg>
  );
}

/** Whichever of the two someone wears. */
export function PremiumArt({ look, size }: { look: PremiumLook; size?: number }) {
  return look === "crown" ? <PremiumCrown size={size} /> : <PremiumTick size={size} />;
}

interface NoteProps { look: PremiumLook; open: boolean; onClose: () => void }

/** Loaded on the first tap: names are everywhere, the note almost never. */
function PremiumNote(props: NoteProps) {
  const Note = require("./PremiumNote").default as React.ComponentType<NoteProps>;
  return <Note {...props} />;
}

/**
 * The blue tick or the crown beside a paying member's name; a tap says what it is. Wraps the
 * animal badge, which shows for everyone else: a name carries one or the other.
 * Screens use components/common/NameBadge, which holds both and places them.
 */
export function PremiumMark({ address, size, style, children }: { address?: string | null; /** The mark's height; NameBadge works it out from the name. */ size?: number; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const { t } = useTranslation();
  // The note only mounts once the tick has been tapped: a chat draws hundreds of these.
  const [open, setOpen] = useState<boolean | null>(null);
  const look = usePremiumLook(address);
  if (!look) return <>{children}</>;
  return (
    <View style={[{ flexShrink: 0, justifyContent: "center" }, style]}>
      <Pressable
        onPress={(event) => { event.stopPropagation(); setOpen(true); }}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={t("premiumPlan.member")}
        testID="premium-mark"
      >
        <PremiumArt look={look} size={size} />
      </Pressable>
      {open !== null && <PremiumNote look={look} open={open} onClose={() => setOpen(false)} />}
    </View>
  );
}
