import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { VideoView, type VideoPlayer } from '../lib/video';
import { fitBox, liveRatio } from '../lib/liveShape';
import { getStream } from '../services/live.service';

/** How often a live asks for the shape of its latest picture. */
const SHAPE_POLL_MS = 20_000;

/** The video, whole and in its true shape. `streamId` is set only for a live. */
export function LiveVideo({ player, streamId, right }: {
  player: VideoPlayer;
  streamId?: string;
  right: number;
}) {
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [changedAt, setChangedAt] = useState(0);
  const live = useQuery({
    queryKey: ['live', 'shape', streamId],
    queryFn: () => getStream(streamId!),
    enabled: !!streamId,
    refetchInterval: SHAPE_POLL_MS,
  });

  useEffect(() => {
    setChangedAt(0);
    if (!streamId) return;
    const sub = player.addListener('videoTrackChange', ({ videoTrack, oldVideoTrack }) => {
      const now = videoTrack?.size;
      const before = oldVideoTrack?.size;
      if (!now?.height || !before?.height) return;
      if (Math.abs(now.width / now.height - before.width / before.height) > 0.02) setChangedAt(Date.now());
    });
    return () => sub.remove();
  }, [player, streamId]);

  const ratio = streamId ? liveRatio(live.data, changedAt) : null;
  const box = ratio && room.width > 0 && room.height > 0 ? fitBox(room, ratio) : null;

  return (
    <View
      style={[StyleSheet.absoluteFill, { right }]}
      onLayout={({ nativeEvent: { layout } }) => setRoom({ width: layout.width, height: layout.height })}
    >
      <VideoView
        player={player}
        style={box ? [styles.box, box] : StyleSheet.absoluteFill}
        contentFit={box ? 'fill' : 'contain'}
        nativeControls={false}
        fullscreenOptions={{ enable: false }}
        allowsPictureInPicture={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({ box: { position: 'absolute' } });
