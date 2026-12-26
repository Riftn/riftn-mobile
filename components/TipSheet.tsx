import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Txt } from './Txt';
import { Focusable } from './Focusable';
import { TVFocusGuideView } from '../lib/tv';
import { BackHandler } from '../lib/remoteKeys';
import {
  requestTip,
  pollRequest,
  TvRequestError,
  type TvRequest,
  type TipIntent,
} from '../services/tvRequest.service';
import { newTipKey, sendTvTip, tvTipRoom, type TvTipRoom } from '../services/tvTip.service';
import { tokenAmount } from '../lib/format';
import { buttonPad, colors, radius, spacing, s } from '../config/theme';
import { t } from '../lib/i18n';

/** Matches the phone app's quick amounts, trimmed to what fits one TV row. */
const QUICK_AMOUNTS = [500, 1_000, 5_000, 10_000, 25_000, 50_000] as const;

const POLL_INTERVAL_MS = 3_000;

type Phase = 'choosing' | 'confirming' | 'sending' | 'waiting' | 'done' | 'error';

export interface TipSheetProps {
  tokenId: number | string;
  recipient: string;
  recipientName?: string;
  postTitle?: string;
  onClose: () => void;
}

/**
 * Tipping from the sofa.
 *
 * Up to the daily limit the tip goes straight through: pick an amount, press
 * Send. A second press is asked for because a remote is easy to press by
 * accident and the first screen is one click from the player.
 *
 * Past the limit, or with the owner's switch off, it becomes a request the
 * owner's phone approves. There the waiting state is the real screen: nothing
 * more happens on the television until they pick up the phone, and if that is
 * not said plainly the natural reading is that the app is broken.
 *
 * Amounts are presets only. A free-text amount field means typing digits on a
 * D-pad, and the one place that is least acceptable is the screen where the
 * number is how much money leaves your account.
 */
export function TipSheet({
  tokenId,
  recipient,
  recipientName,
  postTitle,
  onClose,
}: TipSheetProps) {
  const [phase, setPhase] = useState<Phase>('choosing');
  const [amount, setAmount] = useState<number | null>(null);
  const [request, setRequest] = useState<TvRequest | null>(null);
  const [message, setMessage] = useState<string>('');
  const [unsure, setUnsure] = useState(false);
  const [room, setRoom] = useState<TvTipRoom | null>(null);
  const roomRead = useRef<Promise<TvTipRoom> | null>(null);
  const tipKey = useRef('');
  /** Set while one press is being answered, so a second does nothing. */
  const busy = useRef(false);
  const closed = useRef(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => {
    closed.current = false;
    roomRead.current = tvTipRoom();
    void roomRead.current.then((next) => {
      if (!closed.current) setRoom(next);
    });
    return () => {
      closed.current = true;
      stopPolling();
    };
  }, [stopPolling]);

  // Back from the confirm step returns to the amounts. Anywhere else it
  // closes the sheet rather than leaving the player, and keeps doing so
  // while a request is in flight — abandoning the wait is a legitimate choice,
  // and the request expires on its own.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (phase === 'confirming') setPhase('choosing');
      else onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose, phase]);

  const askPhone = useCallback(
    async (value: number) => {
      setRequest(null);
      setAmount(value);
      setPhase('waiting');
      setMessage('');

      const intent: TipIntent = {
        tokenId,
        amount: value,
        // The symbol the phone resolves the token by. People only ever see
        // "tokens" for it.
        tokenSymbol: 'DHB',
        recipient,
        recipientName,
        postTitle,
      };

      let created: TvRequest;
      try {
        created = await requestTip(intent);
      } catch (error) {
        if (closed.current) return;
        setPhase('error');
        setMessage(
          error instanceof TvRequestError ? t(error.message) : t('Could not raise that request.'),
        );
        return;
      }

      if (closed.current) return;
      setRequest(created);

      timer.current = setInterval(async () => {
        try {
          const next = await pollRequest(created.requestId);

          // Gone means it expired. Saying "declined" here would tell somebody
          // their tip was refused when in truth nobody looked at it in time.
          if (!next) {
            stopPolling();
            setPhase('error');
            setMessage(t('Nobody answered in time. You can ask again.'));
            return;
          }

          if (next.status === 'pending') return;

          stopPolling();
          setRequest(next);
          if (next.status === 'approved') {
            setPhase('done');
          } else {
            setPhase('error');
            setMessage(
              next.status === 'rejected'
                ? t('Declined on your phone.')
                : next.error || t('The transaction did not go through.'),
            );
          }
        } catch {
          // A single failed poll is a blip, not an outcome. The request is
          // still live on the server and the next tick will pick it up.
        }
      }, POLL_INTERVAL_MS);
    },
    [postTitle, recipient, recipientName, stopPolling, tokenId],
  );

  const pick = useCallback(
    async (value: number) => {
      if (busy.current) return;
      busy.current = true;
      try {
        const now = room ?? (await roomRead.current);
        if (closed.current) return;
        if (now?.direct && value <= now.left) {
          tipKey.current = newTipKey();
          setAmount(value);
          setPhase('confirming');
        } else {
          await askPhone(value);
        }
      } finally {
        busy.current = false;
      }
    },
    [askPhone, room],
  );

  const sendNow = useCallback(async () => {
    if (busy.current || !amount) return;
    busy.current = true;
    setMessage('');
    setUnsure(false);
    setPhase('sending');
    try {
      const result = await sendTvTip(tokenId, amount, tipKey.current);
      if (closed.current) return;
      if (result.ok) {
        setRoom((old) => old && { ...old, balance: result.balance });
        setPhase('done');
      } else if (result.askPhone) {
        await askPhone(amount);
      } else {
        setUnsure(result.unsure);
        setMessage(t(result.message));
        setPhase('error');
      }
    } finally {
      busy.current = false;
    }
  }, [amount, askPhone, tokenId]);

  const direct = !!room?.direct && room.left > 0;

  return (
    <View style={styles.scrim}>
      <TVFocusGuideView autoFocus style={styles.panel}>
        {phase === 'choosing' && (
          <>
            <Txt variant="title">{t('Tip')}{' '}{recipientName || 'this creator'}</Txt>
            {direct ? (
              <>
                <Txt variant="meta" color={colors.mutedForeground}>{t('You have {amount} tokens.', { amount: tokenAmount(room.balance) })}</Txt>
                <Txt variant="meta" color={colors.mutedForeground}>{t('Up to {amount} tokens go straight from this TV today. More than that asks your phone.', { amount: tokenAmount(room.left) })}</Txt>
              </>
            ) : (
              <>
                <Txt variant="meta" color={colors.mutedForeground}>{room ? t('You will approve it on your phone.') : ' '}</Txt>
                <Txt variant="meta" color={colors.mutedForeground}>{room ? t('Or tip any amount from your phone: Settings → Privacy → TV requests.') : ' '}</Txt>
              </>
            )}
            <View style={styles.amounts}>
              {QUICK_AMOUNTS.map((value, index) => (
                <Focusable
                  key={value}
                  onPress={() => void pick(value)}
                  autoFocus={index === 0}
                  scaleOnFocus={false}
                  ring={false}
                  borderRadius={radius.button}
                >
                  {(focused) => (
                    <View style={[styles.amount, focused && styles.amountFocused]}>
                      {direct && value > room.left && (
                        <Ionicons
                          name="phone-portrait-outline"
                          size={s(18)}
                          color={focused ? colors.controlFocusedForeground : colors.mutedForeground}
                        />
                      )}
                      <Txt
                        variant="card"
                        color={focused ? colors.controlFocusedForeground : colors.foreground}
                      >
                        {t('{amount} tokens', { amount: tokenAmount(value) })}
                      </Txt>
                    </View>
                  )}
                </Focusable>
              ))}
            </View>
          </>
        )}

        {phase === 'confirming' && (
          <View style={styles.centred}>
            <Txt variant="title" style={styles.centredText}>
              {recipientName
                ? t('Send {amount} tokens to {name}?', { amount: tokenAmount(amount), name: recipientName })
                : t('Send {amount} tokens?', { amount: tokenAmount(amount) })}
            </Txt>
            {!!postTitle && (
              <Txt variant="meta" color={colors.mutedForeground} numberOfLines={2} style={styles.centredText}>
                {postTitle}
              </Txt>
            )}
          </View>
        )}

        {phase === 'sending' && (
          <View style={styles.centred}>
            <ActivityIndicator size="large" color={colors.foreground} />
            <Txt variant="title">{t('Sending your tip')}</Txt>
          </View>
        )}

        {phase === 'waiting' && (
          <View style={styles.centred}>
            {request ? (
              <Image
                source={require('../assets/tv-tips.png')}
                accessibilityLabel="https://riftn.com/link?tvTips=1"
                style={{ width: s(148), height: s(148) }}
              />
            ) : <ActivityIndicator size="large" color={colors.foreground} />}
            <Txt variant="title">{request ? t('Scan to review on your phone') : t('Check your phone')}</Txt>
            <Txt variant="body" color={colors.neutrals[300]} style={styles.centredText}>{recipientName ? t('Approve the {amount} token tip to {name} in the Riftn app.', { amount: tokenAmount(amount ?? 0), name: recipientName }) : t('Approve the {amount} token tip in the Riftn app.', { amount: tokenAmount(amount ?? 0) })}</Txt>
            {/* The exact path, not just "on your phone". The request expires in
                five minutes, and a person hunting through settings for a screen
                they have never opened will not make it in time. */}
            <Txt variant="meta" color={colors.neutrals[400]} style={styles.centredText}>{t('Settings → Privacy → TV requests')}</Txt>
            <Txt variant="meta" color={colors.dimForeground}>{t('This request expires in five minutes.')}</Txt>
          </View>
        )}

        {phase === 'done' && (
          <View style={styles.centred}>
            <Ionicons name="checkmark-circle" size={s(52)} color={colors.success} />
            <Txt variant="title">{t('Tip sent')}</Txt>
            <Txt variant="body" color={colors.neutrals[300]}>
              {recipientName
                ? t('{amount} tokens to {name}', { amount: tokenAmount(amount ?? 0), name: recipientName })
                : t('{amount} tokens', { amount: tokenAmount(amount ?? 0) })}
            </Txt>
            {!request && !!room?.direct && (
              <Txt variant="meta" color={colors.dimForeground}>
                {t('You have {amount} tokens.', { amount: tokenAmount(room.balance) })}
              </Txt>
            )}
            {!!request?.txHash && (
              <Txt variant="meta" color={colors.dimForeground}>
                {shortHash(request.txHash)}
              </Txt>
            )}
          </View>
        )}

        {phase === 'error' && (
          <View style={styles.centred}>
            <Ionicons name="alert-circle-outline" size={s(52)} color={colors.live} />
            <Txt variant="title">{t('Not sent')}</Txt>
            <Txt variant="body" color={colors.neutrals[300]} style={styles.centredText}>
              {message}
            </Txt>
          </View>
        )}

        {phase === 'confirming' && (
          <View style={styles.actions}>
            <Action label={t('Send tip')} icon="checkmark" autoFocus onPress={() => void sendNow()} />
            <Action label={t('Back')} icon="arrow-back" onPress={() => setPhase('choosing')} />
          </View>
        )}

        {phase !== 'choosing' && phase !== 'confirming' && phase !== 'sending' && (
          <View style={styles.actions}>
            {phase === 'error' && (
              <Action
                label={t('Try again')}
                icon="refresh"
                autoFocus
                onPress={() => {
                  // It may have gone through: the same key can't pay twice.
                  if (unsure) {
                    void sendNow();
                    return;
                  }
                  setPhase('choosing');
                  setRequest(null);
                  setMessage('');
                }}
              />
            )}
            <Action
              label={phase === 'done' ? t('Back to the video') : t('Close')}
              icon="close"
              iconOnly
              autoFocus={phase !== 'error'}
              onPress={onClose}
            />
          </View>
        )}
      </TVFocusGuideView>
    </View>
  );
}

function Action({
  label,
  icon,
  iconOnly,
  onPress,
  autoFocus,
}: {
  label: string;
  iconOnly?: boolean;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  autoFocus?: boolean;
}) {
  return (
    <Focusable
      accessibilityLabel={label}
      onPress={onPress}
      autoFocus={autoFocus}
      scaleOnFocus={false}
      ring={false}
      borderRadius={radius.button}
    >
      {(focused) => (
        <View style={[styles.action, iconOnly && styles.iconButton, focused && styles.actionFocused]}>
          <Ionicons
            name={icon}
            size={s(20)}
            color={focused ? colors.controlFocusedForeground : colors.foreground}
          />
          {!iconOnly && (
            <Txt variant="card" color={focused ? colors.controlFocusedForeground : colors.foreground}>
              {label}
            </Txt>
          )}
        </View>
      )}
    </Focusable>
  );
}

function shortHash(hash: string): string {
  return hash.length > 14 ? `${hash.slice(0, 8)}…${hash.slice(-6)}` : hash;
}

const styles = StyleSheet.create({
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.scrim,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 60,
  },
  panel: {
    width: s(560),
    padding: spacing.xl,
    borderRadius: radius.xl,
    borderWidth: s(2),
    borderColor: colors.border,
    backgroundColor: colors.cardSolid,
    gap: spacing.md,
  },
  amounts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  amount: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.md,
    borderRadius: radius.button,
    borderWidth: s(2),
    borderColor: colors.border,
    backgroundColor: colors.control,
    // Three to a row, with room for the phone mark.
    minWidth: s(156),
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.xs,
    alignItems: 'center',
  },
  amountFocused: {
    backgroundColor: colors.controlFocused,
    borderColor: colors.borderFocused,
  },
  centred: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.lg,
  },
  centredText: {
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'center',
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    ...buttonPad,
    borderRadius: radius.button,
    borderWidth: s(2),
    borderColor: colors.border,
    backgroundColor: colors.control,
  },
  iconButton: {
    paddingHorizontal: buttonPad.paddingVertical,
  },
  actionFocused: {
    backgroundColor: colors.controlFocused,
    borderColor: colors.borderFocused,
  },
});
