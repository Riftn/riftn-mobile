import React, { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";
import { scene, storyPages } from "./storyPages";

export function StoryEdition({ slug, paragraphs, title, size }: {slug:string; paragraphs:string[]; title:string; size:number}) {
  const pages = useMemo(() => storyPages(paragraphs), [paragraphs]);
  const [index, turn] = useState(0);
  const [open, show] = useState(false);
  const reduced = useReducedMotion();
  const s = scene(slug, pages[index] || "");
  const phase = useSharedValue(0);
  useEffect(() => {
    phase.value = 0;
    if (open && !reduced) {
      phase.value = 1;
      phase.value = withTiming(0, { duration: 3000 });
    }
  }, [open, index, reduced, phase]);
  const dx = s?.dx ?? 0;
  const dy = s?.dy ?? 0;
  const angle = s?.angle ?? 0;
  const motion = useAnimatedStyle(() => ({
    opacity: 1 - phase.value * 0.8,
    transform: [{translateX: dx * phase.value}, {translateY: dy * phase.value}, {rotate: (angle * phase.value) + 'deg'}],
  }));
  if (!s || !pages[index]) return null;
  const close = () => show(false);
  const last = index+1 === pages.length;
  const button = (label:string, action:()=>void, disabled=false) => (
    <Pressable accessibilityRole="button" onPress={action} disabled={disabled} style={{padding:14,opacity:disabled ? 0.4 : 1}}>
      <Text style={{color:s.light,fontWeight:"600"}}>{label}</Text>
    </Pressable>
  );
  return <>
    <View style={{alignSelf:"flex-start",backgroundColor:s.sky,borderRadius:24,marginTop:16}}>{button("Animated pages",()=>show(true))}</View>
    <Modal visible={open} onRequestClose={close}>
      <SafeAreaView style={{flex:1,backgroundColor:s.sky}}>
        <View style={{flexDirection:"row",alignItems:"center",paddingHorizontal:10}}>
          <Text numberOfLines={1} style={{flex:1,color:s.light,fontWeight:"600"}}>{title}</Text>{button("Close",close)}
        </View>
        {open && <View style={{height:"23%"}}>
          <Svg width="100%" height="100%" viewBox="0 0 360 130">
            <Circle cx={s.left} cy={57} r={44} fill={s.land}/>
            <Path d={s.horizon} fill={s.land}/>
            <Path transform={'translate('+s.left+' 57)'} d={s.emblem} fill="none" stroke={s.light} strokeWidth={1.7}/>
          </Svg>
          <Animated.View style={[{position:"absolute",top:0,bottom:0,left:0,right:0}, motion]}>
            <Svg width="100%" height="100%" viewBox="0 0 360 130">
              <Path transform={'translate('+s.x+' 60)'} d={s.subject} fill="none" stroke={s.light} strokeWidth={1.7}/>
            </Svg>
          </Animated.View>
        </View>}
        <ScrollView key={"page"+index} style={{flex:1,backgroundColor:"#faf5e8"}} contentContainerStyle={{padding:22}}>
          <Text style={{color:"#29241e",fontSize:size,lineHeight:Math.round(size*1.65)}}>{pages[index]}</Text>
        </ScrollView>
        <View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center"}}>
          {button("Previous",()=>turn(index-1),!index)}
          <Text accessibilityLiveRegion="polite" style={{color:s.light}}>{index+1} / {pages.length}</Text>
          {button(last?"Done":"Next",last?close:()=>turn(index+1))}
        </View>
      </SafeAreaView>
    </Modal>
  </>;
}
