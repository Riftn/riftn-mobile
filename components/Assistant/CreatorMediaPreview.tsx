import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Icon from '../ui/Icon';
import { getThumbnailAsync } from 'expo-video-thumbnails';
import SmartImage from '../common/SmartImage';
import type { CreatorAsset } from '../../services/creator.service';
import { signedFileKey } from '../../libs/signedFileKey';

const thumbnails = new Map<string, string>();

/** One still per visible result; video players only mount when opened. */
export default function CreatorMediaPreview({ kind, url, posterUrl, width, height }: {
  kind: CreatorAsset['kind']; url?: string; posterUrl?: string; width: number; height: number;
}) {
  // Known by file, not by link: the library signs new links on every read.
  const file = url && signedFileKey(url);
  const [still, setStill] = useState<{ file: string; uri: string }>();
  const [failed, setFailed] = useState<string>();
  const made = kind === 'video' && file ? thumbnails.get(file) ?? (still?.file === file ? still.uri : undefined) : undefined;
  const uri = kind === 'image' ? url : posterUrl ?? made;
  useEffect(() => {
    if (kind !== 'video' || !url || !file || posterUrl || thumbnails.has(file)) return;
    let active = true;
    void getThumbnailAsync(url, { time: 100, quality: 0.5 }).then((result) => {
      thumbnails.set(file, result.uri);
      if (thumbnails.size > 80) thumbnails.delete(thumbnails.keys().next().value!);
      if (active) setStill({ file, uri: result.uri });
    }).catch(() => {});
    return () => { active = false; };
    // A new link to the same file is not a reason to read the video again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, file, posterUrl]);
  const picture = useMemo(() => uri ? { uri, cacheKey: signedFileKey(uri) } : undefined, [uri]);
  return (
    <View style={{ width, height, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.04)', overflow: 'hidden' }}>
      {picture && failed !== uri
        ? <SmartImage source={picture} recyclingKey={picture.cacheKey} transition={140} style={{ width, height }} contentFit="cover" onError={() => setFailed(uri)} />
        : <Icon name={kind === 'video' ? 'Film' : kind === 'audio' ? 'Music' : kind === 'model3d' ? 'Package' : 'Image'} size={28} color="rgba(255,255,255,0.5)" />}
      {(kind === 'model3d' || kind === 'video') && <View style={{ position: 'absolute', right: 6, bottom: 6, padding: 5, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.6)' }}>
        <Icon name={kind === 'model3d' ? 'Package' : 'Play'} size={14} color="#fff" fill={kind === 'model3d' ? undefined : '#fff'} />
      </View>}
    </View>
  );
}
