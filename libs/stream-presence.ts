import { LivestreamEvents } from '../services/enums/livestream.enum';

type Emit = (event: string, payload: { streamId: string; opened?: true }) => void;
type Viewer = { refs: number; opened?: boolean };
const connections = new WeakMap<Emit, { epoch: number; viewers: Map<string, Viewer> }>();

/**
 * One viewer registration shared by the preview and the full player. `opened`
 * says the live itself is open: the seat is the same, and the room greets a
 * whale only then, not while the live plays in their feed.
 */
export function acquireStreamViewer(emit: Emit, isConnected: () => boolean, epoch: number, streamId: string, opened = false) {
  let connection = connections.get(emit);
  if (!connection || connection.epoch !== epoch) {
    connection = { epoch, viewers: new Map() };
    connections.set(emit, connection);
  }
  let viewer = connection.viewers.get(streamId);
  if (!viewer) {
    viewer = { refs: 0, opened };
    connection.viewers.set(streamId, viewer);
    emit(LivestreamEvents.JoinStream, opened ? { streamId, opened: true } : { streamId });
  } else if (opened && !viewer.opened) {
    viewer.opened = true;
    emit(LivestreamEvents.JoinStream, { streamId, opened: true });
  }
  viewer.refs += 1;
  let left = false;
  return () => {
    if (left) return;
    left = true;
    if (--viewer.refs > 0 || connections.get(emit) !== connection) return;
    connection.viewers.delete(streamId);
    if (isConnected()) emit(LivestreamEvents.LeaveStream, { streamId });
  };
}

/**
 * One more seat for a moment, while one player hands a live to another: the
 * streamer sees the same viewer stay, not one leave and one arrive.
 */
export function holdStreamSeat(emit: Emit, isConnected: () => boolean, epoch: number, streamId?: string | null, ms = 3000) {
  if (streamId && isConnected()) setTimeout(acquireStreamViewer(emit, isConnected, epoch, streamId), ms);
}
