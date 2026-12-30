import React, { memo, useState } from "react";
import { DmVideoTile, useVideoPoster } from "../DM/DmVideoTile";
import FullScreenVideoPlayer from "../common/FullScreenVideoPlayer";
import WhenOpened from "../ui/WhenOpened";

/** A video sent in public chat: its first frame, played in the chat on tap. The corner button opens it full screen. */
const LiveChatVideo: React.FC<{ uri: string; mine: boolean; messageId: string; onLongPress?: () => void }> = memo(
  ({ uri, mine, messageId, onLongPress }) => {
    const { poster, failed } = useVideoPoster(uri);
    const [full, setFull] = useState(false);
    return (
      <>
        <DmVideoTile
          posterUri={poster?.uri}
          width={poster?.w}
          height={poster?.h}
          mine={mine}
          messageId={messageId}
          maxW={240}
          maxH={260}
          failed={failed}
          inlineUri={uri}
          onOpen={() => setFull(true)}
          onLongPress={onLongPress}
        />
        <WhenOpened open={full}>
          {() => <FullScreenVideoPlayer visible={full} uri={uri} onClose={() => setFull(false)} />}
        </WhenOpened>
      </>
    );
  },
);
LiveChatVideo.displayName = "LiveChatVideo";

export default LiveChatVideo;
