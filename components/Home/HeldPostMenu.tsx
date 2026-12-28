import React, { useCallback } from "react";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";
import type { PostLookRow } from "../common/PostOptionsMenu";
import { MessageMenuHost, useMessageMenu } from "../Chat/MessageMenuHost";
import FeedCard from "./FeedCard";

type HeldPost = { item: UnifiedFeedItem; look?: PostLookRow };

export function useHeldPostMenu() {
  const menu = useMessageMenu<HeldPost>();
  const hold = useCallback((item: UnifiedFeedItem, look?: PostLookRow) => menu.open({ item, look }), [menu]);
  return { menu, hold };
}

// Keep the full post action set, including secondary sheets and the owner's
// look picker. FeedCard in menu mode skips the post's image and video tree.
export default function HeldPostMenu({ menu }: { menu: ReturnType<typeof useMessageMenu<HeldPost>> }) {
  return (
    <MessageMenuHost menu={menu}>
      {(held, close) => held && (
        <FeedCard key={String(held.item.tokenId ?? held.item.id)} item={held.item}
          isVisible={false} isAutoplayActive={false} menuHost={{ onDone: close, look: held.look }} />
      )}
    </MessageMenuHost>
  );
}
