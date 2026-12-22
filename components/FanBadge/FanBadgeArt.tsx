/**
 * The fan badge drawing (libs/fanBadge), twin of web's
 * components/app/fan-badge/FanBadgeArt: a figure in a jersey of the club's
 * colours inside a glowing ring of those colours, the country flag on the
 * chest. Every colour goes in as hsla so the System Light tone pass leaves it.
 */
import React, { useId } from "react";
import { View } from "react-native";
import Svg, { Circle, ClipPath, Defs, G, Line, LinearGradient, Mask, Path, Polygon, RadialGradient, Rect, Stop } from "react-native-svg";
import { FAN_COLOURS, FAN_COUNTRIES, fanGlow, hx, type FanBadge, type FanCountry, type FlagMark } from "../../libs/fanBadge";

const cleanId = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, "");

/** Ring colours: black reads as nothing on a dark disc, so it rings in silver. */
const ringColour = (hex: string) => hx(hex === FAN_COLOURS.black ? "#9a9aa4" : hex);

function starPoints(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 ? r * 0.42 : r;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(" ");
}

/** One flag on a 30 x 20 box. */
export function FlagShapes({ country, uid }: { country: FanCountry; uid: string }) {
  const marks = FAN_COUNTRIES[country].marks as readonly FlagMark[];
  return (
    <>
      {marks.map((m, i) => {
        switch (m.k) {
          case 'bands': {
            const weights = m.weights ?? m.colors.map(() => 1);
            const total = weights.reduce((a, b) => a + b, 0);
            const span = m.dir === 'h' ? 20 : 30;
            let at = 0;
            return (
              <G key={i}>
                {m.colors.map((c, j) => {
                  const size = (weights[j] / total) * span;
                  const rect = m.dir === 'h'
                    ? <Rect key={j} x={0} y={at} width={30} height={size + 0.05} fill={hx(c)} />
                    : <Rect key={j} x={at} y={0} width={size + 0.05} height={20} fill={hx(c)} />;
                  at += size;
                  return rect;
                })}
              </G>
            );
          }
          case 'cross': {
            const x = m.nordic ? 11 : 15;
            return (
              <G key={i} fill={hx(m.color)}>
                <Rect x={0} y={10 - m.w / 2} width={30} height={m.w} />
                <Rect x={x - m.w / 2} y={0} width={m.w} height={20} />
              </G>
            );
          }
          case 'saltire':
            return (
              <G key={i} stroke={hx(m.color)} strokeWidth={m.w}>
                <Line x1={0} y1={0} x2={30} y2={20} />
                <Line x1={30} y1={0} x2={0} y2={20} />
              </G>
            );
          case 'disc':
            return m.lower ? (
              <G key={i}>
                <Path d={`M${m.cx - m.r} ${m.cy}a${m.r} ${m.r} 0 0 1 ${m.r * 2} 0Z`} fill={hx(m.color)} />
                <Path d={`M${m.cx - m.r} ${m.cy}a${m.r} ${m.r} 0 0 0 ${m.r * 2} 0Z`} fill={hx(m.lower)} />
              </G>
            ) : (
              <Circle key={i} cx={m.cx} cy={m.cy} r={m.r} fill={hx(m.color)} />
            );
          case 'diamond':
            return <Polygon key={i} points="15,2.2 27.6,10 15,17.8 2.4,10" fill={hx(m.color)} />;
          case 'crescent':
            return (
              <G key={i}>
                <Mask id={`${uid}m${i}`}>
                  <Rect width={30} height={20} fill="hsla(0, 0%, 0%, 1)" />
                  <Circle cx={m.cx} cy={m.cy} r={m.r} fill="hsla(0, 0%, 100%, 1)" />
                  <Circle cx={m.cx + m.r * 0.32} cy={m.cy} r={m.r * 0.8} fill="hsla(0, 0%, 0%, 1)" />
                </Mask>
                <Rect width={30} height={20} fill={hx(m.color)} mask={`url(#${uid}m${i})`} />
                {m.star && <Polygon points={starPoints(m.cx + m.r * 1.05, m.cy, m.r * 0.5)} fill={hx(m.color)} />}
              </G>
            );
          case 'star':
            return <Polygon key={i} points={starPoints(m.cx, m.cy, m.r)} fill="none" stroke={hx(m.color)} strokeWidth={1.2} strokeLinejoin="round" />;
          case 'canton':
            return <Rect key={i} x={0} y={0} width={m.w} height={m.h} fill={hx(m.color)} />;
          case 'bar':
            return <Rect key={i} x={m.x} y={m.y} width={m.w} height={m.h} rx={0.5} fill={hx(m.color)} />;
          default:
            return null;
        }
      })}
    </>
  );
}


/** A flag on its own, for the country picker. */
export function FlagArt({ country, width = 30 }: { country: FanCountry; width?: number }) {
  const uid = cleanId(useId());
  return (
    <Svg width={width} height={(width * 2) / 3} viewBox="0 0 30 20">
      <Defs>
        <ClipPath id={`${uid}c`}><Rect width={30} height={20} rx={2} /></ClipPath>
      </Defs>
      <G clipPath={`url(#${uid}c)`}><FlagShapes country={country} uid={uid} /></G>
      <Rect x={0.25} y={0.25} width={29.5} height={19.5} rx={2} fill="none" stroke="hsla(0, 0%, 0%, 0.25)" strokeWidth={0.5} />
    </Svg>
  );
}

function PatternShapes({ pattern, color }: { pattern: FanBadge["pattern"]; color: string }) {
  switch (pattern) {
    case "stripes":
      return <G fill={color}>{[-3, -2, -1, 0, 1, 2, 3].map((k) => <Rect key={k} x={22.4 + k * 6.4} y={0} width={3.2} height={48} />)}</G>;
    case "halves":
      return <Rect x={24} y={0} width={24} height={48} fill={color} />;
    case "hoops":
      return <G fill={color}>{[0, 1, 2, 3, 4, 5, 6].map((k) => <Rect key={k} x={0} y={11.5 + k * 5.4} width={48} height={2.7} />)}</G>;
    case "sash":
      return <Polygon points="8,31 15,28.4 40,47 32,48" fill={color} />;
    default:
      return null;
  }
}

export function FanBadgeArt({ badge, size, glow = true }: { badge: FanBadge; size: number; glow?: boolean }) {
  const uid = cleanId(useId());
  const a = hx(FAN_COLOURS[badge.primary]);
  const b = hx(FAN_COLOURS[badge.secondary]);
  const collar = badge.pattern === "plain" || badge.primary === badge.secondary ? (badge.primary === "white" ? hx(FAN_COLOURS.black) : b) : b;
  const halo = Math.round(size * 1.5);
  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {glow ? (
        <View pointerEvents="none" style={{ position: "absolute", left: (size - halo) / 2, top: (size - halo) / 2 }}>
          <Svg width={halo} height={halo}>
            <Defs>
              <RadialGradient id={`${uid}g`} cx="50%" cy="50%" r="50%">
                <Stop offset="0.3" stopColor={fanGlow(badge)} stopOpacity={0.45} />
                <Stop offset="1" stopColor={fanGlow(badge)} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={halo / 2} cy={halo / 2} r={halo / 2} fill={`url(#${uid}g)`} />
          </Svg>
        </View>
      ) : null}
      {/* Positioned too, so on web it paints above the glow (positioned layers sit over static ones). */}
      <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0 }}>
      <Svg width={size} height={size} viewBox="0 0 48 48">
        <Defs>
          <LinearGradient id={`${uid}r`} x1="0.1" y1="0.05" x2="0.9" y2="0.95">
            <Stop offset="0" stopColor={ringColour(FAN_COLOURS[badge.primary])} />
            <Stop offset="0.5" stopColor={ringColour(FAN_COLOURS[badge.secondary])} />
            <Stop offset="1" stopColor={ringColour(FAN_COLOURS[badge.primary])} />
          </LinearGradient>
          <RadialGradient id={`${uid}s`} cx="40%" cy="30%" r="75%">
            <Stop offset="0" stopColor="hsla(0, 0%, 100%, 1)" stopOpacity={0.32} />
            <Stop offset="0.45" stopColor="hsla(0, 0%, 100%, 1)" stopOpacity={0} />
            <Stop offset="1" stopColor="hsla(0, 0%, 0%, 1)" stopOpacity={0.4} />
          </RadialGradient>
          <ClipPath id={`${uid}in`}><Circle cx="24" cy="24" r="19.4" /></ClipPath>
          <ClipPath id={`${uid}fig`}>
            <Circle cx="24" cy="17.6" r="7" />
            <Path d="M9.6 46C10.4 34.6 15.6 29.2 24 29.2S37.6 34.6 38.4 46Z" />
          </ClipPath>
          <ClipPath id={`${uid}fl`}><Rect x="26" y="34.2" width="7.6" height="5.07" rx="0.7" /></ClipPath>
        </Defs>
        <Circle cx="24" cy="24" r="22.6" fill="hsla(240, 20%, 6%, 1)" />
        <G clipPath={`url(#${uid}in)`}>
          <G clipPath={`url(#${uid}fig)`}>
            <Rect width="48" height="48" fill={a} />
            <PatternShapes pattern={badge.pattern} color={b} />
            <Rect width="48" height="48" fill={`url(#${uid}s)`} />
          </G>
          <Path d="M19.4 29.9 24 34.2 28.6 29.9" fill="none" stroke={collar} strokeWidth={1.6} strokeLinejoin="round" />
          <G clipPath={`url(#${uid}fl)`}>
            <G transform="translate(26 34.2) scale(0.2533)">
              <FlagShapes country={badge.country} uid={uid} />
            </G>
          </G>
          <Rect x="26" y="34.2" width="7.6" height="5.07" rx="0.7" fill="none" stroke="hsla(0, 0%, 0%, 0.35)" strokeWidth={0.3} />
        </G>
        <Circle cx="24" cy="24" r="21.2" fill="none" stroke={`url(#${uid}r)`} strokeWidth={2.6} />
        <Circle cx="24" cy="24" r="19.7" fill="none" stroke="hsla(0, 0%, 100%, 0.14)" strokeWidth={0.5} />
        <Path d="M10.4 5.2 11.6 9.2 15.6 10.4 11.6 11.6 10.4 15.6 9.2 11.6 5.2 10.4 9.2 9.2Z" fill="hsla(48, 100%, 92%, 1)" />
      </Svg>
      </View>
    </View>
  );
}
