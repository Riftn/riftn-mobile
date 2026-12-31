import { avatarRadius } from './Avatar';
import React, { useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../contexts/AuthContext';
import { useFocusColors } from '../lib/useFocusColors';
import { Txt } from './Txt';
import { Focusable } from './Focusable';
import { getComments, postComment } from '../services/comments.service';
import { colors, radius, spacing, OVERSCAN, s } from '../config/theme';
import { NameBadge } from './NameBadge';
import { t } from '../lib/i18n';

/**
 * What the room said, in its own column on the right. The player shrinks the
 * picture to the left while this is open, so nothing covers the video.
 *
 * Signed in, a "Write a comment" box sits on top: the system keyboard (or
 * voice typing) fills it, OK on the Send button posts it.
 *
 * Every row is focusable, and OK on one offers to report it. The focus ring is the only cursor a TV has, so a list you cannot move
 * through is a list you cannot read past the first screenful — the ring is
 * what scrolls it.
 */
export function CommentsPanel({
  tokenId,
  visible,
  onReport,
  children,
}: {
  children?: React.ReactNode;
  tokenId: string | number;
  visible: boolean;
  /** Opens the report sheet for one comment. */
  onReport?: (commentId: string) => void;
}) {
  const { isSignedIn, user } = useAuth();
  const queryClient = useQueryClient();
  const focus = useFocusColors();
  // Shorts advances without unmounting this panel. Keep unsent text
  // with the viewer and clip it belongs to for this screen's lifetime.
  const scope = JSON.stringify([user?.address?.toLowerCase(), String(tokenId)]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const draft = drafts[scope] ?? '';
  const setDraft = (value: string) => setDrafts(previous => {
    const next = { ...previous };
    if (value) next[scope] = value;
    else delete next[scope];
    return next;
  });
  const inFlight = useRef(false);
  const [sending, setSending] = useState(false);
  const [failedScope, setFailedScope] = useState<string | null>(null);
  const sendError = failedScope === scope;
  const [inputFocused, setInputFocused] = useState(false);

  const send = async () => {
    const text = draft.trim();
    if (!text || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setFailedScope(null);
    try {
      await postComment(tokenId, text);
      setDraft('');
      await queryClient.invalidateQueries({ queryKey: ['comments', String(tokenId)] });
    } catch {
      setFailedScope(scope);
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  const { data, isLoading, isError } = useQuery({
    queryKey: ['comments', String(tokenId)],
    queryFn: () => getComments(tokenId),
    enabled: visible,
    staleTime: 2 * 60 * 1000,
  });

  if (!visible) return null;

  const comments = data ?? [];

  return (
    <View style={styles.panel}>
      {children}
      <Txt variant="rail" color={colors.neutrals[300]} style={styles.heading}>{t('Comments')}{comments.length ? ` · ${comments.length}` : ''}
      </Txt>

      {isSignedIn && (
        <View style={styles.composer}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onFocus={() => setInputFocused(true)}
            onBlur={() => setInputFocused(false)}
            onSubmitEditing={() => void send()}
            placeholder={t('Write a comment')}
            placeholderTextColor={colors.dimForeground}
            style={[styles.input, inputFocused && { borderColor: focus.ring }]}
            maxLength={500}
            returnKeyType="send"
            editable={!sending}
          />
          <Focusable onPress={() => void send()} scaleOnFocus={false} ring={false} borderRadius={radius.button}>
            {(focused) => (
              <View
                style={[
                  styles.send,
                  focused && { backgroundColor: focus.fill, borderColor: focus.fill },
                  (!draft.trim() || sending) && styles.sendIdle,
                ]}
              >
                <Ionicons name="send" size={s(18)} color={focused ? focus.onFill : colors.foreground} />
              </View>
            )}
          </Focusable>
        </View>
      )}
      <Txt variant="meta" color={colors.neutrals[400]} style={styles.heading}>
        {isSignedIn ? t('Press OK on a comment to report it. Riftn rules: riftn.com/docs/terms') : t('Press OK on a comment to report it.')}
      </Txt>
      {sendError && (
        <Txt variant="meta" color={colors.neutrals[300]} style={styles.heading}>{t('Comment could not be posted. Try again.')}</Txt>
      )}

      {isLoading && (
        <Txt variant="body" color={colors.neutrals[300]}>{t('Loading…')}</Txt>
      )}

      {isError && (
        <Txt variant="body" color={colors.neutrals[300]}>{t('Comments could not be loaded.')}</Txt>
      )}

      {!isLoading && !isError && comments.length === 0 && (
        <Txt variant="body" color={colors.neutrals[300]}>{t('No comments yet.')}</Txt>
      )}

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
        {comments.map((comment, index) => (
          <Focusable
            key={comment.id}
            onPress={onReport && (() => onReport(comment.id))}
            autoFocus={index === 0 && !isSignedIn}
            scaleOnFocus={false}
            borderRadius={radius.md}
            style={styles.row}
          >
            <View style={styles.rowInner}>
              {!!comment.avatar && (
                <Image source={{ uri: comment.avatar }} style={avatarStyle} contentFit="cover" />
              )}
              <View style={styles.body}>
                <View style={styles.nameRow}>
                  <Txt variant="meta" color={colors.neutrals[300]} numberOfLines={1} style={styles.name}>
                    {comment.author}
                  </Txt>
                  <NameBadge address={comment.address} tier={comment.tier} variant="meta" />
                  {!!comment.when && (
                    <Txt variant="meta" color={colors.neutrals[300]} numberOfLines={1}>{`·  ${comment.when}`}</Txt>
                  )}
                </View>
                <Txt variant="body" numberOfLines={6}>
                  {comment.text}
                </Txt>
              </View>
            </View>
          </Focusable>
        ))}
      </ScrollView>
    </View>
  );
}

/** Width of the comments column. The player leaves this much (plus the edge
 *  gap) free on the right while comments are open. */
export const COMMENTS_PANEL_WIDTH = s(340);

/** Kept out of the sheet: StyleSheet.create widens a mixed sheet to a union
 *  and expo-image will not take a ViewStyle. */
const avatarStyle = {
  width: s(44),
  height: s(44),
  borderRadius: avatarRadius(s(44)),
  backgroundColor: colors.neutrals[800],
} as const;

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    top: OVERSCAN.y,
    right: OVERSCAN.x,
    bottom: OVERSCAN.y,
    width: COMMENTS_PANEL_WIDTH,
    backgroundColor: 'rgba(1,3,5,0.88)',
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  heading: {
    marginBottom: spacing.sm,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  input: {
    flex: 1,
    height: s(44),
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    borderWidth: s(2),
    borderColor: colors.border,
    backgroundColor: colors.control,
    color: colors.foreground,
    fontSize: s(16),
  },
  send: {
    width: s(44),
    height: s(44),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.button,
    borderWidth: s(2),
    borderColor: colors.border,
    backgroundColor: colors.control,
  },
  sendIdle: {
    opacity: 0.55,
  },
  list: {
    paddingBottom: spacing.lg,
  },
  row: {
    marginBottom: spacing.sm,
  },
  rowInner: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
  },
  name: {
    flexShrink: 1,
  },
  body: {
    flex: 1,
    gap: s(4),
  },
});
