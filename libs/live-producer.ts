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
