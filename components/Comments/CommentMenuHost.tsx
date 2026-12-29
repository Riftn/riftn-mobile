import React, { useCallback, useState } from "react";
import { Platform } from "react-native";
import type { Comment } from "../../services/nft.service";
import { MessageMenuHost, useMessageMenu } from "../Chat/MessageMenuHost";
import CommentContextMenu, { type CommentHoldExtra, type CommentLayout } from "./CommentContextMenu";

type HeldComment = { comment: Comment; layout: CommentLayout; extra: CommentHoldExtra };
type Action = (comment: Comment) => void;

export function useCommentMenu(measureList?: () => void) {
  const menu = useMessageMenu<HeldComment>();
  const [lifting, setLifting] = useState(false);
  const open = useCallback((comment: Comment, layout: CommentLayout, extra: CommentHoldExtra) => {
    if (Platform.OS !== "android") measureList?.();
    menu.open({ comment, layout, extra });
  }, [measureList, menu]);
  return { menu, open, lifting, onVisibilityChange: Platform.OS !== "android" && measureList ? setLifting : undefined };
}

export default function CommentMenuHost({ controller, tokenId, keyboardInset, aboveTabBar, onLift, liftTop,
  onReply, onEdit, onDelete, onReport, onAnchor, onPin, onHide, canModerate, onLike, onDislike, onShowLikers,
}: {
  controller: ReturnType<typeof useCommentMenu>;
  tokenId: number | string | undefined;
  keyboardInset: number | "auto";
  aboveTabBar?: boolean;
  onLift?: (amount: number) => void;
  liftTop?: number;
  onReply: Action;
  onEdit: Action;
  onDelete: Action;
  onReport?: Action;
  onAnchor?: Action;
  onPin?: Action;
  onHide?: Action;
  /** A moderator may delete anybody's comment. */
  canModerate?: boolean;
  onLike: Action;
  onDislike: Action;
  onShowLikers: (id: number) => void;
}) {
  return (
    <MessageMenuHost key={tokenId} menu={controller.menu} onVisibilityChange={controller.onVisibilityChange}>
      {(held, close) => {
        // Keep the thread settings dialog alive after the menu closes. Each
        // action retains its original target even when iOS defers the callback.
        const bind = (fn?: Action) => held && fn ? () => fn(held.comment) : undefined;
        const meta = held?.extra;
        const mine = meta?.isOwnComment ?? false;
        // Post owners get the moderation handler. Editing stays author-only.
        const canDelete = mine || !!onHide || !!canModerate;
        return (
          <CommentContextMenu
            visible={!!held}
            comment={held?.comment ?? null}
            layout={held?.layout ?? null}
            keyboardInset={keyboardInset}
            aboveTabBar={aboveTabBar}
            isReply={meta?.isReply}
            isOwnComment={mine}
            liked={meta?.liked}
            disliked={meta?.disliked}
            canDelete={canDelete}
            onClose={close}
            onReply={bind(onReply)}
            onEdit={mine ? bind(onEdit) : undefined}
            onDelete={canDelete ? bind(onDelete) : undefined}
            onReport={mine ? undefined : bind(onReport)}
            onAnchor={mine && !meta?.isReply ? bind(onAnchor) : undefined}
            onPin={meta?.isReply ? undefined : bind(onPin)}
            onHide={mine ? undefined : bind(onHide)}
            onLike={bind(onLike)}
            onDislike={bind(onDislike)}
            onShowLikers={held ? () => onShowLikers(Number(held.comment.id)) : undefined}
            tokenId={tokenId}
            translate={meta?.translate}
            myReaction={meta?.myReaction}
            react={meta?.react}
            onLift={onLift}
            liftTop={liftTop}
          />
        );
      }}
    </MessageMenuHost>
  );
}
