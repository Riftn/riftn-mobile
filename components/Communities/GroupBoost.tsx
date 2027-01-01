import React, { useState } from 'react';
import { View, Text, Pressable, TextInput, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { CoinAmount } from '../common/TokenAmount';
import { KitButton } from '../page/PageKit';
import GlassModal from '../ui/GlassModal';
import Icon from '../ui/Icon';
import BuyTokensSheet from '../Wallet/BuyTokensSheet';
import { SheetScrollView } from '../ui/DraggableSheet';
import { DIGITAL_PURCHASES_ENABLED, TOKEN_SPENDING_ENABLED } from '../../config/storefront';
import { ScreenNames } from '../../navigation/ScreenNames';
import { toastError } from '../../libs/toast';
import { remaining, usePurchase, price, useBoosters } from './useGroupBoost';

export function GroupBoost({ id, name, wallet, locked=false }: {id:string; name:string; wallet:string; locked?:boolean}) {
  const { t, i18n } = useTranslation();
  const locale = (i18n.language || 'en').replace('_','-');
  const navigation = useNavigation<any>();
  const [open,setOpen] = useState(false);
  const [expanded,setExpanded] = useState(false);
  const members = useBoosters(id,wallet,open && expanded);
  const [buy,setBuy] = useState(false);
  const { term, months, choose, pay, total, next, busy, short, balance, account } = usePurchase(id,wallet);
  const title = t('boost.title',{defaultValue:'Boost group'});
  const retry = t('boost.retry',{defaultValue:'Retry'});
  if (!TOKEN_SPENDING_ENABLED && !term.active) return null;
  if (term.isError) return <Pressable style={s.row} onPress={()=>void term.refetch()}><Text style={s.text}>{title}</Text><Text style={s.text}>{retry}</Text></Pressable>;
  if (!term.data) return <View style={s.row}><View style={{height:20,width:'75%',backgroundColor:'#ffffff18',borderRadius:6}}/></View>;
  if (buy) return <BuyTokensSheet open onClose={()=>setBuy(false)}/>;
  const form = <View style={{paddingHorizontal:locked?0:16,paddingBottom:16}}>
    <View style={s.row}><Text accessibilityRole="header" style={s.title}>{title}</Text>{Number.isFinite(balance) && <CoinAmount amount={Math.floor(balance).toLocaleString()} style={s.muted}/>}</View>
    <View style={s.row}><Text numberOfLines={1} style={[s.text,{flex:1}]}>{name}</Text><CoinAmount amount={price.toLocaleString()} style={s.text}/></View>
    <View style={s.row}>
      <Text style={[s.text,{flex:1}]}>{t('boost.months',{defaultValue:'Months'})}</Text>
      <Pressable style={s.step} accessibilityLabel={t('boost.less',{defaultValue:'One less month'})} disabled={busy || months<=1} onPress={()=>choose(months-1)}><Icon name="Minus" size={18} color="#fff"/></Pressable>
      <TextInput accessibilityLabel={t('boost.months',{defaultValue:'Months'})} style={[s.text,{width:55,textAlign:'center',height:44}]} keyboardType="number-pad" editable={!busy} value={months?String(months):''} onChangeText={v=>choose(Number(v.replace(/\D/g,'')))}/>
      <Pressable style={s.step} accessibilityLabel={t('boost.more',{defaultValue:'One more month'})} disabled={busy} onPress={()=>choose(months+1)}><Icon name="Plus" size={18} color="#fff"/></Pressable>
    </View>
    <View style={s.row}>{[1,3,6,12].map(n=><Pressable key={n} accessibilityRole="button" accessibilityState={{selected:n===months}} style={[s.step,{flex:1,borderRadius:10,backgroundColor:n===months?'#fff':'#ffffff14'}]} disabled={busy} onPress={()=>choose(n)}><Text style={[s.text,n===months && {color:'#0b0b0c'}]}>{n}</Text></Pressable>)}</View>
    {term.active && <View style={[s.row,s.line]}><Text style={s.text}>{t('boost.current',{defaultValue:'Current expiry'})}</Text><Text style={s.muted}>{new Date(term.end).toLocaleDateString(locale)}</Text></View>}
    <View style={[s.row,s.line]}><Text style={s.text}>{t('boost.expiry',{defaultValue:'New expiry'})}</Text><Text style={s.text}>{months?next.toLocaleDateString(locale):'—'}</Text></View>
    <View style={[s.row,s.line]}><Text style={s.text}>{t('boost.total',{defaultValue:'Total'})}</Text><CoinAmount amount={total.toLocaleString()} style={s.text}/></View>
    <KitButton label={account.isError?retry:short?t('jackpotPage.getTokens',{defaultValue:'Get tokens'}):title} disabled={busy || !months || (!Number.isFinite(balance) && !account.isError)} onPress={async()=>{
      if(account.isError){void account.refetch();return;}
      if(short){
        if(!DIGITAL_PURCHASES_ENABLED){setBuy(true);return;}
        setOpen(false);
        navigation.navigate(ScreenNames.Dpay,{initialTab:'buy'});
        return;
      }
      if(await pay())setOpen(false);
      else toastError(t('boost.check',{defaultValue:'Check your balance and try again'}));
    }}/>
    <Pressable style={s.row} accessibilityRole="button" accessibilityState={{expanded}} onPress={()=>setExpanded(!expanded)}>
      <Text style={s.text}>{t('boost.members')}</Text>
      <View style={{transform:[{rotate:expanded?'90deg':'0deg'}]}}><Icon name="ChevronRight" size={16} color="#a1a1aa"/></View>
    </Pressable>
    {expanded && (members.isError ? <Pressable style={s.row} onPress={()=>void members.refetch()}><Text style={s.text}>{retry}</Text></Pressable>
      : !members.data ? <View style={s.row}><View style={{width:'75%',height:20,backgroundColor:'#ffffff18',borderRadius:6}}/></View>
      : members.data.boosters.length ? members.data.boosters.map(({name,months},i)=>
        <View key={i} style={[s.row,s.line]}><Text style={[s.text,{flex:1}]} numberOfLines={1}>{name}</Text>
          <Text style={s.muted}>{t('boost.month',{count:months})}</Text></View>)
      : <Text style={s.muted}>{t('boost.empty')}</Text>)}
  </View>;
  if (locked && open) return form;
  return <>
    <Pressable disabled={!TOKEN_SPENDING_ENABLED} accessibilityRole="button" onPress={()=>setOpen(true)} style={{paddingBottom:10}}>
      <View style={s.row}>
        <Icon name={locked?'Lock':'Zap'} size={18} color="#fff"/>
        <Text style={[s.text,{flex:1,fontWeight:'600'}]}>{locked?t('boost.bot',{defaultValue:'Buy Bot'}):term.active?t('boost.active',{defaultValue:'Boosted'}):title}</Text>
        {term.active?<Text style={s.text}>{t('boost.left',{defaultValue:'{{time}} left',time:remaining(term.now,term.end)})}</Text>:<CoinAmount amount={price.toLocaleString()} style={s.text}/>}
        <Icon name="ChevronRight" size={16} color="#a1a1aa"/>
      </View>
      {term.active && <View style={{height:4,backgroundColor:'#ffffff22',borderRadius:2,overflow:'hidden'}}><View style={{height:4,backgroundColor:'#fff',width:`${term.fraction*100}%`}}/></View>}
    </Pressable>
    {open && <GlassModal visible presentation="bottom" maxHeight="88%" onClose={()=>{if(!busy)setOpen(false)}}><SheetScrollView keyboardShouldPersistTaps="handled">{form}</SheetScrollView></GlassModal>}
  </>;
}
const s=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,minHeight:56},
  text:{fontSize:14,color:'#fff'},muted:{fontSize:14,color:'#a1a1aa'},title:{fontSize:18,fontWeight:'700',color:'#fff'},
  line:{borderTopColor:'#ffffff1a',borderTopWidth:1},step:{width:44,height:44,alignItems:'center',justifyContent:'center'}
});
