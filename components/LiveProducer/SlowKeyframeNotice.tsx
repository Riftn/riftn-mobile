import React, { memo, useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getIngestStatus } from '../../services/livepeer.service';

/** Over this (seconds) the encoder is spacing keyframes too far apart. */
export const SLOW_KEYFRAME_WARN_SEC = 2.5;

/** How often the streaming screen asks again while it is open. */
const POLL_MS = 15_000;

/**
 * Shown on the external encoder (OBS) screen while on air, only when the
 * encoder sends keyframes more than 2 s apart. Viewers can only start on a
 * keyframe, so this one setting decides how fast the live opens for them.
 * The in-app camera and screen share always send one every 2 s.
 */
function SlowKeyframeNotice({ streamId }: { streamId?: string | null }) {
  const { t } = useTranslation();
  const [gap, setGap] = useState<number | null>(null);

  useEffect(() => {
    if (!streamId) return;
    let alive = true;
    const read = async () => {
      try {
        const status: any = await getIngestStatus(streamId);
        if (!alive) return;
        const sec = status?.isActive ? Number(status?.keyframeSec) : NaN;
        setGap(Number.isFinite(sec) ? sec : null);
      } catch {
        // Keep whatever was last shown; the next poll tries again.
      }
    };
    void read();
    const timer = setInterval(read, POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [streamId]);

  if (gap == null || gap <= SLOW_KEYFRAME_WARN_SEC) return null;
  const secs = Math.max(3, Math.round(gap));
  return (
    <View
      testID="slow-keyframe-notice"
      accessibilityRole="alert"
      className="w-full max-w-xs mb-4 rounded-xl border border-white/15 bg-white/10 px-3 py-3"
    >
      <Text className="text-white text-[13px] font-semibold leading-5">
        {t('goLive.slowKeyframesTitle', { secs, defaultValue: 'Viewers wait about {{secs}} s for your picture' })}
      </Text>
      <Text className="text-white/80 text-[12px] leading-5 mt-1">
        {t('goLive.slowKeyframesBody', {
          secs,
          defaultValue:
            'Your encoder sends a keyframe only every {{secs}} seconds, and viewers can only start on one. In OBS: Settings → Output → Output Mode Advanced → Keyframe Interval 2 (B-frames 0 if you see it), then restart the stream.',
        })}
      </Text>
    </View>
  );
}

export default memo(SlowKeyframeNotice);
