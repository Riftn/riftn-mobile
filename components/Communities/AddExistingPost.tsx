import React,{useState} from 'react';
import {View,Text,TextInput} from 'react-native';
import {useTranslation} from 'react-i18next';
import {useQueryClient} from '@tanstack/react-query';
import {addCommunityPost} from '../../services/community-posts.service';
import {toastSuccess} from '../../libs/toast';
import {KitButton,ScenePane} from '../page/PageKit';
import {ButtonLoader} from '../DeHubLoader';

export default function AddExistingPost({communityId,wallet}:{communityId:string;wallet:string}) {
  const {t}=useTranslation();
  const qc=useQueryClient();
  const [input,setInput]=useState('');
  const [busy,setBusy]=useState(false);
  const [errorKey,setErrorKey]=useState<string | null>(null);
  const add=async()=> {
    if(busy || !input.trim()) return;
    setErrorKey(null);
    setBusy(true);
    try {
      await addCommunityPost(communityId,wallet,input);
      setInput('');
      // The post is in once the call above returns: say so now and let the
      // feed reload behind it, instead of holding the spinner for the reload.
      void qc.invalidateQueries({queryKey:['infinite-feed','community-feed',communityId]});
      toastSuccess(t('communities.existingPost.added'));
    } catch(error) {
      const key=error instanceof Error && ['invalidLink','unavailable','signIn'].includes(error.message)?error.message:'failed';
      setErrorKey(key);
    } finally {setBusy(false);}
  };
  return <ScenePane openStyle={{marginVertical:12,paddingHorizontal:16}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
    <TextInput value={input} onChangeText={value=>{setInput(value);setErrorKey(null);}} autoCapitalize="none" autoCorrect={false} editable={!busy}
      accessibilityLabel={t('communities.existingPost.add')} placeholder={t('communities.existingPost.placeholder')}
      accessibilityHint={errorKey ? t(`communities.existingPost.${errorKey}`) : undefined}
      placeholderTextColor="#A1A1AA" className="flex-1 min-w-0 border border-white/10 bg-white/5 rounded-[12px] px-3 text-theme-neutrals-50" style={{height:42,fontSize:14}} />
    <KitButton variant="quiet" label={t('readLanguages.add')} onPress={()=>void add()} disabled={busy || !input.trim()} icon={busy ? <ButtonLoader /> : undefined} />
    </View>
    {errorKey && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" className="text-sm text-red-400" style={{marginTop:8}}>
      {t(`communities.existingPost.${errorKey}`)}
    </Text>}
  </ScenePane>;
}
