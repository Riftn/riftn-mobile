/**
 * Christmas decorations (libs/christmasDecor): Santa hat, string lights, bow
 * and a snowy Home, in react-native-svg. Web draws the same shapes
 * (src/components/app/christmas/XmasDecor.tsx).
 *
 * Overlays never take room or taps: each one is absolutely placed inside the
 * box it decorates, with pointerEvents off. Colours are hsla() so System
 * Light's tone pass (libs/jsx/tone.js) leaves them alone; one-colour themes
 * (Minimal, Scroller, Hacker, War) draw the whole set in the icon colour.
 */
import { useLights, useLightControls } from './lights';
import { useReducedMotion } from 'react-native-reanimated';
import React, { memo, useState } from "react";
import { Animated, Pressable, Text, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";
import { useAppTheme } from "../../context/ThemeContext";
import { useAppPrefs } from "../../hooks/useAppPrefs";
import { christmasDecorShown } from "../../libs/christmasDecor";

/** Whether to draw the decorations now: switched on, and before 7 January. */
export function useChristmasDecor(): boolean {
  return christmasDecorShown(useAppPrefs().christmasDecor);
}

type Palette = {
  red: string; fold: string;
  trim: string; trimOpacity: number; edge: string;
  wire: string; bulbs: readonly [string, string, string];
};

const MONO_THEMES = new Set(["minimal", "scroller", "hacker", "war"]);

/** The set's colours for the current theme. `ink` is the icon colour beside it. */
function usePalette(ink: string): Palette {
  const { theme, isLight } = useAppTheme();
  if (MONO_THEMES.has(theme)) {
    return {
      red: ink, fold: ink,
      trim: ink, trimOpacity: 0.55, edge: "transparent",
      wire: ink, bulbs: [ink, ink, ink],
    };
  }
  return {
    red: "hsla(353, 88%, 59%, 1)",
    fold: "hsla(348, 78%, 41%, 1)",
    trim: "hsla(0, 0%, 100%, 1)",
    trimOpacity: 1,
    edge: isLight ? "hsla(0, 0%, 0%, 0.38)" : "hsla(0, 0%, 0%, 0.2)",
    wire: isLight ? "hsla(153, 30%, 30%, 1)" : theme === "winter" ? "hsla(205, 46%, 72%, 1)" : "hsla(96, 25%, 73%, 1)",
    bulbs: isLight
      ? ["hsla(35, 100%, 35%, 1)", "hsla(346, 75%, 44%, 1)", "hsla(166, 100%, 26%, 1)"]
      : theme === "winter"
        ? ["hsla(42, 100%, 76%, 1)", "hsla(203, 100%, 82%, 1)", "hsla(202, 100%, 98%, 1)"]
        : ["hsla(42, 100%, 76%, 1)", "hsla(353, 100%, 70%, 1)", "hsla(159, 71%, 64%, 1)"],
  };
}

/**
 * Santa hat over the top corner of a bell or avatar. Put it inside a box the
 * size of that thing (`box`); it hangs a little above it, inside the button.
 */
export const XmasHat = memo(function XmasHat({ box, avatar, ink = "hsla(0, 0%, 100%, 1)" }: { box: number; avatar?: boolean; ink?: string }) {
  const p = usePalette(ink);
  const { wreath } = useLights();
  return (<>
    {avatar && wreath && <View pointerEvents="none" style={{ position:'absolute', left:-2, top:-2 }}>
      <Svg width={box+4} height={box+4} viewBox="0 0 40 40">
        <Circle cx="20" cy="20" r="18" stroke={p.wire} strokeWidth="3" fill="none" />
        <Circle cx="20" cy="20" r="18" stroke={p.wire} strokeWidth="4" strokeDasharray="3 2" fill="none" />
        <Circle cx="5" cy="30" r="2" fill={p.red} /><Circle cx="35" cy="10" r="2" fill={p.red} />
      </Svg>
    </View>}
    <View pointerEvents="none" style={{
      position: "absolute", left: box * 0.27, top: -box * 0.22, width: box * 0.72, height: box * 0.54,
      transform: [{ rotate: "10deg" }],
    }}>
      <Svg width="100%" height="100%" viewBox="0 0 32 24">
        <Path fill={p.red} d="M2 19C4 8 10 1 19 1C26 1 29 7 29 14L26 15Q24 10 19 9L21 18Z" />
        <Path fill={p.fold} fillOpacity={0.8} d="M10 18Q18 15 18 7Q25 7 28 14L26 15Q24 11 20 10L21 18Z" />
        <Path fill={p.trim} fillOpacity={0.45} d="M6 13Q10 3 19 3Q12 5 6 13Z" />
        <Path fill={p.trim} fillOpacity={p.trimOpacity} stroke={p.edge} d="M1 19Q1 17 4 16Q12 14 21 16Q24 17 23 21Q22 23 19 22Q12 21 4 23Q1 23 1 19Z" strokeWidth="1" />
        <Path d="M4 15Q12 12 21 15" fill="none" stroke={p.trim} strokeDasharray="1 1.5" />
        <Circle fill={p.trim} fillOpacity={p.trimOpacity} stroke={p.edge} cx="27.5" cy="15" r="3.9" strokeWidth="1" />
      </Svg>
    </View></>
  );
});

// Fit a whole number of arcs on either side of the bow, even on tablets.


function XmasLights({ width, palette: p }: { width: number; palette: Palette }) {
  const lights = useLights();
  const count = 2 * Math.max(1, Math.round(width / 240));
  const span = width / count;
  const perArc = Math.max(1, Math.round(span / 20));
  return (
    <Svg width={width} height={12}>
      {Array.from({ length: count }, (_, arc) => (
        <G key={arc} transform={`translate(${span * arc} 0)`}>
          <Path d={`M0 1Q${span / 2} 7 ${span} 1`} fill="none" stroke={p.wire} strokeOpacity={0.55} />
          {Array.from({ length: perArc }, (_, i) => {
            const t = (i + 0.5) / perArc;
            const color = p.red === p.fold ? p.red : lights.color(arc * perArc + i);
            return (
              <G key={i} transform={`translate(${span * t} ${1 + 12 * t * (1 - t)}) rotate(${(0.5 - t) * 32})`}>
                <Circle cy={3.5} r={6} fill={color} fillOpacity={0.16} />
                <Circle cy={3.5} r={3.3} fill={color} fillOpacity={0.22} />
                <Path d="M0 0V2" stroke={p.wire} strokeWidth={2} strokeOpacity={0.55} />
                <Ellipse cy={3.5} rx={2.2} ry={2.85} fill={color} />
                <Path d="M-.6 2.5V3.5" stroke={p.trim} strokeLinecap="round" />
              </G>
            );
          })}
        </G>
      ))}
    </Svg>
  );
}

function XmasBow({ width, palette: p }: { width: number; palette: Palette }) {
  return (
    <Svg width={width} height={width * 70 / 120} viewBox="0 0 120 70">
      <Path fill={p.fold} fillOpacity={0.8} d="M55 29Q44 48 22 58L39 57L42 68L60 37L78 68L81 57L98 58Q76 48 65 29Z" />
      <Path fill={p.red} fillRule="evenodd" d="M60 26C35 -2 5 -5 5 19S22 52 60 34C98 52 115 43 115 19S85 -2 60 26ZM49 29Q12 10 16 24Q19 37 49 29ZM71 29Q108 10 104 24Q101 37 71 29Z" />
      <Path fill={p.trim} fillOpacity={0.45} d="M11 17Q18 -6 50 21Q21 5 11 17ZM109 17Q102 -6 70 21Q99 5 109 17Z" />
      <Path d="M6 17Q4 54 51 35M114 17Q116 54 69 35M56 40L42 65M64 40L78 65" fill="none" stroke={p.bulbs[0]} strokeWidth="3" />
      <Rect fill={p.bulbs[0]} stroke={p.fold} x="50" y="19" width="20" height="22" rx="7" strokeWidth="3" />
    </Svg>
  );
}

/**
 * Lights along the top edge and a bow at the top centre of a nav pill. Last
 * child of the pill; fills its box and clips to its corners.
 */
export const XmasPillDecor = memo(function XmasPillDecor({ radius, ink, bow = "md" }: {
  radius: number;
  ink: string;
  bow?: "sm" | "md";
}) {
  const palette = usePalette(ink);
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const inset = Math.min(28, Math.max(12, radius));
  const bowWidth = bow === "sm" ? 20 : 26;
  return (
    <View pointerEvents="none" onLayout={onLayout} style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]}>
      {width > inset * 2 + 40 ? (
        <View style={{ position: "absolute", top: 1, left: inset }}>
          <XmasLights width={width - inset * 2} palette={palette} />
        </View>
      ) : null}
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, alignItems: "center" }}>
        <XmasBow width={bowWidth} palette={palette} />
      </View>
      {width > 0 && <AmbientDetail width={width} ink={palette.trim} />}
    </View>
  );
});

/** Snowy Home: the Home cut icon with snow along its roof, in the icon's colour. */
export function XmasHomeIcon({ size = 24, color, strokeWidth = 2 }: { size?: number; color: string; strokeWidth?: number }) {
  const p = usePalette(color);
  return (
    <View pointerEvents="none" style={{ width:size,height:size }}>
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Path d="M4.9 13.4L16 4.9L27.1 13.4V24Q27.1 27.1 24 27.1H20V18.8H12V27.1H8Q4.9 27.1 4.9 24Z" fill="none" fillRule="evenodd" stroke={color} strokeWidth={strokeWidth * 1.3} strokeLinejoin="round" />
      <Path d="M3.4 11.5L16 1.9L28.6 11.5Q29.2 13.6 27.4 13.6L24.6 11.5Q24.4 14.4 22.6 13.4Q21.6 12.6 21.2 10.4L16 6.5L10.8 10.4Q10 13.2 8.6 12.9Q7.6 12.6 7.6 11.2L4.6 13.6Q2.8 13.6 3.4 11.5Z" fill={color} />
      <Path d="M21 7V4H24V9" stroke={color} fill="none" strokeWidth="2" />
      <Circle cx="23" cy="2" r="1.2" fill={color} fillOpacity={0.55} />
      <Rect x="14" y="12" width="4" height="4" rx="1" fill={p.bulbs[0]} />
    </Svg>
    <AmbientDetail width={size} ink={color} smoke />
    </View>
  );
}

export function useChristmasGold(ink: string) {
  return usePalette(ink).bulbs[0];
}

function usePulse() {
  const value = React.useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();
  React.useEffect(() => () => value.stopAnimation(), [value]);
  return { value, play(duration: number) {
    if (reduced) return;
    value.setValue(0);
    Animated.timing(value, { toValue:1, duration, useNativeDriver:true, isInteraction:false }).start();
  }};
}

export function ChristmasControls({ ink }: { ink: string }) {
  const p = usePalette(ink);
  const lights = useLights();
  const controls = useLightControls(useReducedMotion());
  const snow = usePulse();
  const flight = usePulse();
  const pop = usePulse();
  const [picked, pick] = useState(-2);
  const start = React.useRef({ x:0, y:0 });
  const moved = React.useRef(false);
  const scale = pop.value.interpolate({ inputRange:[0,.4,1], outputRange:[1,1.3,1] });
  const action = { minHeight:48, minWidth:44, alignItems:'center', justifyContent:'center' } as const;
  const row = { flexDirection:'row', alignItems:'center', justifyContent:'space-between' } as const;
  return <View style={{ overflow:'hidden', paddingBottom:14, paddingHorizontal:8 }}>
    <View style={row}
      onTouchStart={e => {
        start.current = { x:e.nativeEvent.pageX, y:e.nativeEvent.pageY };
        moved.current = false;
      }}
      onTouchMove={e => {
        const dx = Math.abs(e.nativeEvent.pageX - start.current.x);
        const dy = Math.abs(e.nativeEvent.pageY - start.current.y);
        if (!moved.current && dx > 32 && dx > 2 * dy) {
          moved.current = true;
          controls.show();
        }
      }}>
      <View pointerEvents="none" style={{ position:'absolute', left:'6%', right:'6%', top:16, borderBottomWidth:2, borderColor:p.wire }} />
      {[0,1,2,-1,3,4,5].map(i => {
        const color = p.red === p.fold ? ink : lights.color(i < 0 ? 0 : i);
        return <Pressable key={i} style={{ ...action, minWidth:0, flex:1 }} accessibilityRole="button"
          accessibilityLabel={i < 0 ? 'Change palette' : 'Change light ' + (i+1)}
          onLongPress={i < 0 ? () => { if (!moved.current) controls.show(true); } : undefined}
          onPress={() => {
            if (moved.current) return;
            if (i < 0) { controls.bow(); snow.play(950); }
            else { controls.bulb(i); pick(i); pop.play(340); }
          }}>
          <Animated.View pointerEvents="none" style={{ transform:[{ scale:picked === i ? scale : 1 }] }}>
            {i < 0 ? <XmasBow width={38} palette={p} /> :
              <Svg width={36} height={46} viewBox="0 0 36 46">
                <Circle cx={18} cy={27} r={18} fill={color} fillOpacity={.13} />
                <Circle cx={18} cy={27} r={13} fill={color} fillOpacity={.22} />
                <Rect x={14} y={12} width={8} height={7} rx={2} fill={p.bulbs[0]} />
                <Ellipse cx={18} cy={27} rx={8} ry={11} fill={color} />
                <Ellipse cx={15} cy={23} rx={2} ry={3} fill={p.trim} fillOpacity={.85} />
              </Svg>}
          </Animated.View>
        </Pressable>;
      })}
    </View>
    <View style={row}>
      <Pressable style={action} accessibilityRole="button" accessibilityLabel="Santa hat"
        onPress={() => { pick(-2); pop.play(300); if (controls.hat()) flight.play(2100); }}>
        <Animated.View pointerEvents="none" style={{ width:42,height:42,top:17,left:-5,transform:[{ scale:picked === -2 ? scale : 1 }] }}><XmasHat box={42} ink={ink} /></Animated.View>
      </Pressable>
      <Pressable style={action} accessibilityRole="button" onPress={() => controls.show(true)}><Text style={{ color:ink }}>{lights.name} ✧</Text></Pressable>
      <Pressable style={action} accessibilityRole="switch" accessibilityState={{checked:lights.wreath}} onPress={controls.wreath}><Text style={{ color:ink }}>Wreath {lights.wreath ? '✓' : '+'}</Text></Pressable>
    </View>
    <Text style={{ color:ink, textAlign:'center',fontSize:12,opacity:.76 }}>Tap a light or bow · Swipe for a ripple · Hold the bow for a show</Text>
    <Animated.View pointerEvents="none" style={{ position:'absolute',left:0,right:0,top:0,
      opacity:snow.value.interpolate({ inputRange:[0,.12,1],outputRange:[0,1,0] }),
      transform:[{ translateY:Animated.multiply(snow.value,65) }] }}>
      <Text style={{ textAlign:'center',color:ink }}>✧ · ❄ · ✧ · ❄ · ✧</Text>
    </Animated.View>
    <Animated.View pointerEvents="none" style={{ position:'absolute',top:20,
      left:'50%',transform:[{translateX:flight.value.interpolate({inputRange:[0,1],outputRange:[-420,420]})}],
      opacity:flight.value.interpolate({inputRange:[0,.1,.9,1],outputRange:[0,1,1,0]}) }}>
      <Text style={{fontSize:32}}>🛷</Text>
    </Animated.View>
  </View>;
}

export function XmasGift({ color, lid }: { color:string; lid:Animated.Value }) {
  return <View pointerEvents="none" style={{ width:26,height:26 }}>
    <Svg width={26} height={26} viewBox="0 0 32 32">
      <Path d="M6 17V27H26V17M16 17V27" stroke={color} strokeWidth={2.3} strokeLinejoin="round" fill="none" />
    </Svg>
    <Animated.View style={[StyleSheet.absoluteFill, { transform:[
      {translateY:Animated.multiply(lid,-3)},
      {rotate:lid.interpolate({inputRange:[0,1],outputRange:['0deg','-10deg']})}
    ] }]}>
      <Svg width={26} height={26} viewBox="0 0 32 32">
        <Path d="M4 12H28V17H4ZM16 12C3 12 6 -4 16 12C26 -4 29 12 16 12Z" stroke={color} strokeWidth={2.3} strokeLinejoin="round" fill="none" />
      </Svg>
    </Animated.View>
  </View>;
}

function AmbientDetail({ width, smoke = false, ink }: { width:number; smoke?:boolean; ink:string }) {
  const phase = React.useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();
  React.useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.timing(phase, {
      toValue:1, duration:smoke ? 3300 : 14000, isInteraction:false, useNativeDriver:true,
    }));
    loop.start();
    return () => loop.stop();
  }, [phase, reduced, smoke]);
  if (reduced) return null;
  return <Animated.View pointerEvents="none" style={{
    position:'absolute', left:smoke ? width*.68 : 0, top:smoke ? 2 : 1,
    opacity:phase.interpolate({inputRange:smoke ? [0,.25,1] : [0,.65,.79,.97,1],outputRange:smoke ? [0,.65,0] : [0,0,.95,.8,0]}),
    transform:[{translateX:phase.interpolate({inputRange:[smoke ? 0 : .65,1],outputRange:smoke ? [0,-3] : [-12,width],extrapolate:'clamp'})},
      {translateY:Animated.multiply(phase,smoke ? -5 : 0)}],
  }}>
    {smoke ? <View style={{ width:3,height:3,borderRadius:2,backgroundColor:ink }} /> :
      <Text allowFontScaling={false} style={{color:ink,fontSize:11,lineHeight:12}}>✦</Text>}
  </Animated.View>;
}
