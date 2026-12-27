import React, { useState } from 'react';
import { Image, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import Svg, { Path, SvgXml } from 'react-native-svg';
import { ArrowLeft, ChevronRight } from 'lucide-react-native';
import { buyMethods, isFiat, type BuyMethod, type PeerRoute } from './buyMethods';
import { flags, marks } from './buyMethodMarks';
import { platforms } from './peerIdentityApi';
import { KeepDarkScope } from '../../libs/jsx/tone';

export function BuyIcon({ method, size = 44 }: { method: BuyMethod; size?: number }) {
  if (method === 'crypto') {
    const coin = { width: size * 0.66, height: size * 0.66 };
    return <View style={{ width: size, height: size }}>
      <Image source={require('../../assets/tokens/BTC.png')} style={coin} />
      <Image source={require('../../assets/tokens/ETH.png')} style={[coin, { position: 'absolute', bottom: 0, right: 0 }]} />
    </View>;
  }
  // A flag is a picture: light themes would turn its whites to ink, and its round cut-out with them.
  if (isFiat(method)) return <KeepDarkScope><SvgXml xml={flags[method]} width={size} height={size} /></KeepDarkScope>;
  const mark = marks[method];
  const width = size * (method === 'venmo' ? 0.74 : 0.55);
  const badge = <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: mark.color, justifyContent: 'center', alignItems: 'center' }}>
    {mark.path ? <Svg width={width} height={width} viewBox="0 0 24 24"><Path d={mark.path} fill={mark.ink} /></Svg> :
      <Text style={{ color: mark.ink, fontSize: 13, fontWeight: '800' }}>{mark.text}</Text>}
  </View>;
  // Revolut is black and white, so it turns with the page. The others keep their own colours.
  return method === 'revolut' ? badge : <KeepDarkScope>{badge}</KeepDarkScope>;
}

/** A method's name as its button says it. */
export function useBuyMethodName() {
  const { t } = useTranslation();
  return (method: BuyMethod) => method === 'crypto' ? t('peerBuy.crypto') :
    method === 'EUR' ? t('peerBuy.euro') : isFiat(method) ? method : platforms[method];
}

export function BuyShortcuts({ onCrypto, onPeer, onBack }: { onCrypto: () => void; onPeer: (method: PeerRoute) => void; onBack: () => void }) {
  const { t } = useTranslation();
  const name = useBuyMethodName();
  const [expanded, setExpanded] = useState(false);
  const { width, fontScale } = useWindowDimensions();
  const wide = width >= 620 && fontScale <= 1.2;
  const column = expanded ? (wide ? '20%' : '33.33%') : wide ? '12.5%' : '25%';
  return <View>
    <View className="flex-row items-center justify-between gap-2">
      <Pressable accessibilityRole="button" onPress={onBack} className="min-h-11 flex-shrink flex-row items-center gap-2">
        <ArrowLeft color="#fff" size={18} />
        <Text className="flex-shrink text-base font-semibold" style={{ color: '#fff' }}>{t('tokenPacks.payWith')}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)}
        className="min-h-11 flex-row items-center gap-1">
        {expanded && <ArrowLeft size={16} color="#b1b1b8" />}
        <Text className="text-sm text-zinc-300">{expanded ? t('peerBuy.back') : t('peerBuy.all')}</Text>
        {!expanded && <ChevronRight size={16} color="#b1b1b8" />}
      </Pressable>
    </View>
    <View className="flex-row flex-wrap">
      {buyMethods(true, expanded).map(method => {
        const label = name(method);
        return <Pressable key={method} accessibilityRole="button" accessibilityLabel={label}
          style={{ width: column }} className="items-center gap-2 py-3 active:opacity-60"
          onPress={() => method === 'crypto' ? onCrypto() : onPeer(method)}>
          <BuyIcon method={method} />
          <Text className="text-center text-[13px] font-semibold" style={{ color: '#fff' }}>{label}</Text>
        </Pressable>;
      })}
    </View>
  </View>;
}
