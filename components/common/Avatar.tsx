import React, { useState, useMemo } from "react";
import {
  TouchableOpacity,
  View,
  Text,
  ViewStyle,
  ImageSourcePropType,
} from "react-native";
import SmartImage from "./SmartImage";
import LiveRipple from "./LiveRipple";
import { FLUSH_ORBIT, LiveAvatarOrbit } from "./LiveAvatarOrbit";
import { isLightToneOn, KeepDark } from "../../libs/jsx/tone";
import { avatarRadius } from "../../libs/avatar-shape";
import { cdnImageSource } from "../../libs/cdnImage";

interface AvatarProps {
  uri?: string | null;
  /**
   * Tried when `uri` fails, before falling back to the initial: the wallet's
   * own picture, for rows that stored a path that has since gone stale.
   */
  fallbackUri?: string | null;
  size?: number;
  /** Corner radius; defaults to the shared avatar corner (20% of the size). */
  radius?: number;
  onPress?: () => void;
  /** Hold (450 ms). Only used where onPress is set too. */
  onLongPress?: () => void;
  style?: ViewStyle;
  fallback?: ImageSourcePropType;
  borderWidth?: number;
  borderColor?: string;
  className?: string;
  name?: string;
  /** On air right now: show the surface's live avatar effect. */
  live?: boolean;
  /** Use a highlight that follows the avatar edge; "flush" touches the photo. */
  liveOrbit?: boolean | "flush";
  /** An animated avatar (GIF/WebP) plays; false holds its first frame. */
  animate?: boolean;
  /**
   * The same person for as long as it is mounted (their own page): when the
   * photo's address changes, the old one stays until the new one is there.
   */
  steady?: boolean;
  onLoad?: () => void;
}

const INITIAL_BG = "#2A2C2E";
const INITIAL_COLOR = "#A6A9AC";
// System Light: a letter avatar is an outlined tile (paper fill, hairline that
// follows the rounded-square corners) so it still reads as an avatar on a
// pale card, same as web. Written as dark-theme greys because the light tone
// pass turns them around: #161618 -> #f4f4f6 and white at 16% -> ink at 16%.
const LIGHT_INITIAL_BG = "#161618";
const LIGHT_INITIAL_EDGE = "rgba(255,255,255,0.16)";

// The size of each picture that is already loaded. A bigger copy of the same
// face (a profile opened from a row) starts from it, not from an empty tile.
const loadedFaces = new Map<string, string>();
const LOADED_FACES_LIMIT = 300;

function rememberFace(uri: string) {
  const picture = cdnImageSource(uri);
  loadedFaces.delete(picture);
  loadedFaces.set(picture, uri);
  if (loadedFaces.size > LOADED_FACES_LIMIT) loadedFaces.delete(loadedFaces.keys().next().value as string);
}

function getInitial(name?: string): string {
  if (!name) return "?";
  // "@handle" stood as "@" on every face without a picture, and half an emoji
  // draws as a broken box.
  const trimmed = name.trim().replace(/^@+/, "");
  if (trimmed.startsWith("0x") && trimmed.length > 4) return trimmed.slice(2, 4).toUpperCase();
  return (Array.from(trimmed)[0] ?? "?").toUpperCase();
}

// Web renders every avatar as a rounded square -- its Avatar primitive is
// rounded-lg and nothing overrides it -- so there is no circular variant here
// to reach for. Only coins and chain logos stay round, and those are images,
// not avatars.
const Avatar: React.FC<AvatarProps> = ({
  uri,
  fallbackUri,
  size = 40,
  radius: radiusProp,
  onPress,
  onLongPress,
  style,
  fallback,
  borderWidth = 0,
  borderColor = "#000",
  className,
  name,
  live = false,
  liveOrbit = false,
  animate,
  steady = false,
  onLoad,
}) => {
  // There used to be a `loaded` flag set from the Image's onLoad, purely to
  // decide whether to show the initial behind it. That was a guaranteed extra
  // render for every avatar in the feed as it scrolled into view. The initial
  // now simply sits underneath the (opaque) image, so there is nothing to
  // toggle and only the failure count survives: `step` walks the sources in
  // order, the stored picture, then the fallback, then the initial alone.
  //
  // It is keyed on the sources and reset during render rather than in an
  // effect: in a recycling list the same Avatar instance is handed a different
  // user's uri, and carrying the previous failures over left a row that had
  // once failed stuck on the initial letter for every user after it.
  const sources = useMemo(() => {
    const out: string[] = [];
    for (const u of [uri, fallbackUri]) {
      if (u && u !== "default-avatar" && !out.includes(u)) out.push(u);
    }
    return out;
  }, [uri, fallbackUri]);
  const key = sources.join("|");
  const [load, setLoad] = useState({ key, step: 0 });
  if (load.key !== key) setLoad({ key, step: 0 });
  const current = load.key === key ? sources[load.step] : sources[0];

  // Read once per picture: a placeholder that changes makes the image load again.
  const placeholder = useMemo(() => {
    const loaded = current ? loadedFaces.get(cdnImageSource(current)) : undefined;
    return loaded && loaded !== current ? { uri: loaded } : undefined;
  }, [current]);

  const radius = radiusProp ?? avatarRadius(size);
  const showImage = !!current;
  // Media and live surfaces stay dark under System Light; keep the dark chip there.
  const keepDark = React.useContext(KeepDark);
  const lightTile = !showImage && isLightToneOn() && !keepDark;

  const initial = useMemo(() => getInitial(name), [name]);
  const fontSize = Math.max(10, Math.round(size * 0.42));

  // When live, the className (usually a margin) moves to the wrapper
  // so the effect stays centred on the box itself.
  const content = (
    <View
      className={!onPress && !live ? className : undefined}
      style={[
        {
          width: size,
          height: size,
          borderRadius: radius,
          overflow: "hidden",
          borderWidth,
          borderColor,
          backgroundColor: lightTile ? LIGHT_INITIAL_BG : INITIAL_BG,
          alignItems: "center",
          justifyContent: "center",
        },
        style,
      ]}
    >
      {/* The letter is only for a user with no picture (or every source
          failed). While a picture downloads the tile stays plain, so feed
          authors no longer flash "J" before their face. No extra render:
          `current` is already what decides this. */}
      {!showImage && (
        <Text
          style={{ fontSize, fontWeight: "700", color: INITIAL_COLOR }}
          numberOfLines={1}
        >
          {initial}
        </Text>
      )}
      {lightTile && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            borderRadius: Math.max(0, radius - borderWidth),
            borderWidth: 1,
            borderColor: LIGHT_INITIAL_EDGE,
          }}
        />
      )}
      {/* SmartImage (expo-image), not RN Image: every avatar in the app comes
          through here, and RN's Image has no disk cache — each one was
          re-downloaded and re-decoded on every scroll-back. It sits on top of
          the initial rather than swapping with it, so nothing re-renders once
          the bytes arrive. */}
      {showImage && (
        <SmartImage
          source={{ uri: current }}
          style={{
            width: "100%",
            height: "100%",
            // Inside a border the corner left is radius - borderWidth; the
            // full radius makes the picture rounder than the ring around it.
            borderRadius: Math.max(0, radius - borderWidth),
            position: "absolute",
          }}
          contentFit="cover"
          placeholder={placeholder}
          placeholderContentFit="cover"
          // Same avatar across many rows is the common case, so the memory half
          // of the cache does most of the work here; the recycling key keeps a
          // reused row from flashing the previous user's face.
          recyclingKey={steady ? undefined : current}
          autoplay={animate}
          transition={0}
          onLoad={() => { rememberFace(current); onLoad?.(); }}
          onError={() => setLoad((s) => (s.key === key ? { ...s, step: s.step + 1 } : s))}
        />
      )}
    </View>
  );

  const box = live ? (
    liveOrbit ? (
      <View className={!onPress ? className : undefined}>
        {content}
        <LiveAvatarOrbit size={size} radius={radius} {...(liveOrbit === "flush" ? FLUSH_ORBIT : null)} />
      </View>
    ) : (
      <LiveRipple size={size} radius={radius} className={!onPress ? className : undefined}>
        {content}
      </LiveRipple>
    )
  ) : content;

  if (onPress) {
    return (
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={name || undefined} activeOpacity={0.8} onPress={onPress} onLongPress={onLongPress} delayLongPress={450} className={className}>
        {box}
      </TouchableOpacity>
    );
  }

  return box;
};

export default React.memo(Avatar);
