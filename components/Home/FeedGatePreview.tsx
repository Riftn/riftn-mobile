import React, { useState } from 'react';
import { Text, View } from 'react-native';
import BlurSafeImage from '../common/BlurSafeImage';
import { isImageTransformUrl } from '../../libs/cdnImage';
import SmartImage from '../common/SmartImage';

const watermarkText = Array.from({ length: 38 }, (_, row) =>
  (row % 2 ? '      ' : '') + 'RIFTN\u2003\u2003\u2003'.repeat(14)).join('\n');

export const GateWatermarks = React.memo(function GateWatermarks() {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      <Text allowFontScaling={false} style={{
        position: 'absolute', width: 1800, height: 2100, top: '50%', left: '50%',
        marginTop: -1050, marginLeft: -900, transform: [{ rotate: '-24deg' }],
        fontSize: 14, fontWeight: '700', letterSpacing: 2, lineHeight: 54,
        color: 'rgba(255,255,255,0.35)', textAlign: 'center',
      }}>
        {watermarkText}
      </Text>
    </View>
  );
});

const previewSize = { width: '100%', height: '100%' } as const;

export default function FeedGatePreview({ uri, priority }: { uri?: string; priority: 'high' | 'normal' }) {
  const [failedUri, setFailedUri] = useState<string>();
  if (!uri || failedUri === uri) return <View style={{ ...previewSize, backgroundColor: '#18181b' }} />;

  // Keep the blur on resized posters too. Never retry
  // their full-resolution source if a transform fails.
  const width = isImageTransformUrl(uri)
    ? Number(uri.split('/cdn-cgi/image/')[1]?.split('/')[0].match(/(?:^|,)width=(\d+)(?:,|$)/)?.[1])
    : 0;
  const props = { source: { uri }, recyclingKey: uri, priority, onError: () => setFailedUri(uri) };
  return (
    <>
      {width > 0 && width <= 160 ? <BlurSafeImage {...props} style={previewSize} contentFit="cover" blurRadius={20} transition={0} /> : <SmartImage {...props} style={previewSize} blurRadius={20} />}
      <GateWatermarks />
    </>
  );
}
