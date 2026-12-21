import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useReducedMotion } from 'react-native-reanimated';
import { PENCIL_PLATE } from '../libs/books-api';
import { pencilPages, usePencilFrames, type PencilPage } from './pencilPages';

const ink='#352921';
function action(label:string,onPress:()=>void,disabled=false) {
  return <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={{padding:14,opacity:disabled?0.45:1}}>
    <Text style={{color:ink,fontWeight:'600'}}>{label}</Text>
  </Pressable>;
}
function Plate({page}:{page:PencilPage}) {
  const motion=usePencilFrames(page,useReducedMotion());
  const [width,measure]=useState(0);
  const cell=motion.frame%9;
  if(motion.failed)return <Text style={{color:ink,padding:12}}>{page.alt}</Text>;
  return <View style={{width:'100%',maxWidth:512,alignSelf:'center'}}>
    <View accessible accessibilityLabel={page.alt} accessibilityRole="image"
      onLayout={e=>measure(e.nativeEvent.layout.width)}
      style={{width:'100%',aspectRatio:504/332,overflow:'hidden'}}>
      {width>0&&page.files.map((file,i)=><Image key={file}
        source={{uri:PENCIL_PLATE(file)}} contentFit="fill" cachePolicy="disk"
        onLoad={()=>motion.onLoad(file)} onError={motion.onError}
        style={{position:'absolute',width:width*1536/504,height:width*1024/504,
          left:-(4+cell%3*512)*width/504,top:-(5+Math.floor(cell/3)*1024/3)*width/504,
          opacity:i===Math.floor(motion.frame/9)?1:0}}/>)}
    </View>
    <View style={{position:'absolute',bottom:6,right:8,borderRadius:24,backgroundColor:'#faf5e8'}}>
      {action(!motion.loaded?'Loading…':motion.ended?'Replay':motion.playing?'Pause':'Play',motion.toggle,!motion.loaded)}
    </View>
  </View>;
}
export function PencilReader({paragraphs,size,title}:{paragraphs:string[];size:number;title:string}) {
  const pages=useMemo(()=>pencilPages(paragraphs),[paragraphs]);
  const [index,turn]=useState(0);
  const [open,show]=useState(false);
  const page=pages[index];
  if(!page)return null;
  const close=()=>show(false);
  const last=index===pages.length-1;
  return <>
    <View style={{alignSelf:'flex-start',backgroundColor:'#eee3ce',borderRadius:24,marginTop:16}}>
      {action('Read with pencil illustrations',()=>show(true))}
    </View>
    <Modal visible={open} onRequestClose={close}>
      <SafeAreaView style={{flex:1,backgroundColor:'#faf5e8'}}>
        <View style={{flexDirection:'row',alignItems:'center',paddingHorizontal:14}}>
          <Text numberOfLines={1} style={{flex:1,color:ink,fontWeight:'600'}}>{title}</Text>
          {action('Close',close)}
        </View>
        {open&&<ScrollView key={index} style={{flex:1}}>
          <Plate page={page}/>
          <Text style={{color:ink,padding:22,fontSize:size,lineHeight:Math.round(1.65*size)}}>{page.body}</Text>
        </ScrollView>}
        <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
          {action('Previous',()=>turn(index-1),index===0)}
          <Text accessibilityLiveRegion="polite" style={{color:ink}}>{index+1} / {pages.length}</Text>
          {action(last?'Done':'Next',last?close:()=>turn(index+1))}
        </View>
      </SafeAreaView>
    </Modal>
  </>;
}
