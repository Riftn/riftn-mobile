import React, { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { useTranslation } from 'react-i18next';
import { archiveImage, archiveOriginal, archiveVideo, type DesoArchiveSource } from '../../libs/deso-archive';

/** Remote-only archive media; native images use the source host directly.
 * Video opens the source's player in the system browser. Never hand a DeSo
 * URL to the Riftn CDN/proxy/transcoder or auto-play it in the feed. */
export function DesoArchiveCard({ archive }: { archive: DesoArchiveSource }) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  const [failed, setFailed] = useState(false);
  const original = archiveOriginal(archive.postHash);
  if (!original) return null;
  const images = (Array.isArray(archive.images) ? archive.images : []).slice(0,20).map(archiveImage).filter((value): value is string => !!value);
  const video = archiveVideo(archive.video, archive.videoKind);
  const open = (url: string) => void WebBrowser.openBrowserAsync(url).catch(() => setFailed(true));
  return <View className="rounded-xl border border-theme-neutrals-700 bg-theme-neutrals-900 p-3 mx-2 mt-2 gap-2">
    <View className="flex-row flex-wrap items-center justify-between gap-2">
      <Text className="text-theme-neutrals-50 font-semibold text-sm">{t('migrate.deso.hosted', { defaultValue: 'Hosted on DeSo' })}</Text>
      <Pressable onPress={e => { e.stopPropagation(); open(original); }} accessibilityRole="link">
        <Text className="text-theme-neutrals-200 underline text-sm">{t('migrate.deso.original', { defaultValue: 'Original DeSo post' })}</Text>
      </Pressable>
    </View>
    {images.length > 0 && !shown && <Pressable className="rounded-lg border border-theme-neutrals-600 px-3 py-2 self-start" accessibilityRole="button" onPress={e => { e.stopPropagation(); setShown(true); }}>
      <Text className="text-theme-neutrals-50 text-sm">{t('migrate.deso.showMedia', { defaultValue: 'Show original media' })}</Text>
    </Pressable>}
    {shown && <View className="gap-2">
      {images.map((uri,i) => <Image key={i} source={{ uri }} resizeMode="contain" onError={() => setFailed(true)} style={{ width:'100%', aspectRatio: 4/3 }} />)}
    </View>}
    {video && <Pressable className="rounded-lg border border-theme-neutrals-600 px-3 py-2 self-start" accessibilityRole="link" onPress={e => { e.stopPropagation(); open(video); }}>
      <Text className="text-theme-neutrals-50 text-sm">{t('migrate.deso.playSource', { defaultValue: 'Play on original host' })}</Text>
    </Pressable>}
    {video && <Text className="text-theme-neutrals-300 text-xs">{t('migrate.deso.fallback', { defaultValue: 'If the media cannot play here, open the original post.' })}</Text>}
    {(archive.sourceLinkOnly || failed || (!images.length && !video && !!archive.video)) && <Text className="text-theme-neutrals-300 text-xs">{t('migrate.deso.linkOnly', { defaultValue: 'Some media is available only on the source post.' })}</Text>}
  </View>;
}
