// A reconnect keeps the previous room visible until the new join is acknowledged.
export function retryProducerChatJoin(hasRoom: boolean, joining: boolean, retry: () => void) {
  if (hasRoom && !joining) return;
  const timer = setTimeout(retry, 4000);
  return () => clearTimeout(timer);
}

/** The shared socket can still receive events for rooms visited in the feed. */
export function inProducerRoom(streamId: string | undefined, handle: (event: any) => void) {
  return (event: any) => {
    if (!streamId || (event?.streamId != null && String(event.streamId) !== streamId)) return;
    handle(event);
  };
}

/** A monitor can explicitly end a broadcast, but leaving it must never do so. */
export function ownsLivePublisher(startedHere: boolean, externalMode: boolean) {
  return startedHere && !externalMode;
}
