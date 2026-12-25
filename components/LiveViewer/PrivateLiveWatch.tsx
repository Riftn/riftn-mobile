/** Inside a private live: closes it when the streamer takes this viewer out. */
import { useEffect } from "react";
import { useMyPrivateLive } from "../../hooks/usePrivateLive";

export default function PrivateLiveWatch({ streamId, onShownOut }: { streamId: string; onShownOut: () => void }) {
  const { data } = useMyPrivateLive(streamId);
  const out = !!data && data.status !== "accepted" && data.status !== "host";
  useEffect(() => { if (out) onShownOut(); }, [out, onShownOut]);
  return null;
}
