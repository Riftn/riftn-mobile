import { useEffect, useState } from 'react';
import { useWebSocket } from '../context/WebSocketContext';
import { LivestreamEvents } from '../services/enums/livestream.enum';

/** Keep visible feed/profile players in step with the broadcaster. */
export function useLivePaused(streamId?: string, initialStatus?: string, onRefresh?: (refreshing: boolean) => void) {
  const [refreshing, setRefreshing] = useState(false);
  const refresh = onRefresh ?? setRefreshing;
  const [paused, setPaused] = useState(initialStatus?.toUpperCase() === 'PAUSED');
  const { on, emit, coreConnected, connectionEpoch } = useWebSocket();
  useEffect(() => setPaused(initialStatus?.toUpperCase() === 'PAUSED'), [streamId, initialStatus]);
  useEffect(() => {
    refresh(false);
    if (!streamId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = (value: boolean) => (data: any) => {
      if (data?.streamId !== streamId) return;
      if (data.refreshOnly) {
        if (!value) return;
        if (timer !== undefined) clearTimeout(timer);
        refresh(true);
        timer = setTimeout(() => refresh(false), 250);
        return;
      }
      if (timer !== undefined) clearTimeout(timer);
      refresh(false);
      setPaused(value);
    };
    const offPaused = on(LivestreamEvents.StreamPaused, update(true));
    const offResumed = on(LivestreamEvents.StreamResumed, update(false));
    const offStarted = on(LivestreamEvents.StartStream, update(false));
    if (coreConnected) emit(LivestreamEvents.JoinRoom, { streamId });
    return () => {
      if (timer !== undefined) clearTimeout(timer);
      offPaused(); offResumed(); offStarted();
    };
  }, [streamId, coreConnected, connectionEpoch, on, emit, refresh]);
  return paused || refreshing;
}
