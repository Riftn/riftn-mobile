import React from "react";
import { View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

/*
 * Colourful only: the profile after karincatraders' pick C (Requests
 * 58430b4a), same look as the website's styles/colourful-profile.css. A
 * violet-pink-blue ring round the picture and a gradient Follow key. Every
 * other theme is untouched.
 */

export const CF_RING = ["#8B5CFF", "#FF4FA3", "#4AA8FF"] as const;
export const CF_FOLLOW = ["#8B5CFF", "#C13FD9", "#FF4FA3"] as const;
const RING = 3;

/** Sits behind the profile picture and shows 3pt round it. */
export function ColourfulAvatarRing({ size, radius }: { size: number; radius: number }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: -RING,
        left: -RING,
        width: size + RING * 2,
        height: size + RING * 2,
        borderRadius: radius + RING,
        overflow: "hidden",
        boxShadow: "0px 0px 20px rgba(139,92,255,0.55)",
      }}
    >
      <LinearGradient colors={CF_RING} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }} />
    </View>
  );
}
