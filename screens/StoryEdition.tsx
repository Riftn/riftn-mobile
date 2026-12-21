import React, { useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useReducedMotion } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { draw, edition, usePlayhead } from "./storyPages";

function Illustration({page,description}: {page:number;description:string}) {
  const reduced = useReducedMotion();
  const [still,stop] = useState(reduced);
  const [take,replay] = useState(0);
  const time = usePlayhead(true,still,page,take);
  return <View style={{height:"31%"}}>
    <Svg width="100%" height="100%" viewBox="0 0 480 240" accessible accessibilityLabel={description}>
      {draw(page,time).map((mark,i)=><Path key={i} {...mark}/>)}
    </Svg>
    <Pressable accessibilityRole="button" style={{position:"absolute",bottom:4,right:8,borderRadius:18,backgroundColor:"#151515dd",padding:9}} onPress={()=>{
      if (time===1) { stop(false); replay(take+1); } else stop(true);
    }}><Text style={{color:"#fff"}}>{time===1?"Replay":"Skip animation"}</Text></Pressable>
  </View>;
}

export function StoryEdition({ slug, paragraphs, title, size }: {slug:string; paragraphs:string[]; title:string; size:number}) {
  const pages = useMemo(() => edition(slug,paragraphs), [slug,paragraphs]);
  const [index, turn] = useState(0);
  const [open, show] = useState(false);
  const page = pages[index];
  if (!page) return null;
  const close = () => show(false);
  const last = index+1 === pages.length;
  const button = (label:string, action:()=>void, disabled=false) => (
    <Pressable accessibilityRole="button" onPress={action} disabled={disabled} style={{padding:14,opacity:disabled ? 0.4 : 1}}>
      <Text style={{color:"#ffe8bf",fontWeight:"600"}}>{label}</Text>
    </Pressable>
  );
  return <>
    <View style={{alignSelf:"flex-start",backgroundColor:"#183c33",borderRadius:24,marginTop:16}}>{button("Animated pages",()=>show(true))}</View>
    <Modal visible={open} onRequestClose={close}>
      <SafeAreaView style={{flex:1,backgroundColor:"#183c33"}}>
        <View style={{flexDirection:"row",alignItems:"center",paddingHorizontal:10}}>
          <Text numberOfLines={1} style={{flex:1,color:"#ffe8bf",fontWeight:"600"}}>{title}</Text>{button("Close",close)}
        </View>
        {open && <Illustration key={page.scene} page={page.scene} description={page.description}/>}
        <ScrollView key={"page"+index} style={{flex:1,backgroundColor:"#faf5e8"}} contentContainerStyle={{padding:22}}>
          <Text style={{color:"#29241e",fontSize:size,lineHeight:Math.round(size*1.65)}}>{page.body}</Text>
        </ScrollView>
        <View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center"}}>
          {button("Previous",()=>turn(index-1),!index)}
          <Text accessibilityLiveRegion="polite" style={{color:"#ffe8bf"}}>{index+1} / {pages.length}</Text>
          {button(last?"Done":"Next",last?close:()=>turn(index+1))}
        </View>
      </SafeAreaView>
    </Modal>
  </>;
}
