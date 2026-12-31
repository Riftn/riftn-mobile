import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import Avatar from '../../common/Avatar';
import NameBadge from '../../common/NameBadge';
import Icon from '../../ui/Icon';
import { KeepDarkScope } from '../../../libs/jsx/tone';
import { getAvatarUrl, getBadgeUrlFor } from '../../../libs/misc';
import { personHandle } from '../../../libs/person-name';
import { avatarRadius } from '../../../libs/avatar-shape';
import { getAccountSummaries, type AccountSummary } from '../../../services/user.service';
import type { PokerLine, PokerSeatView, PokerTable } from '../../../services/poker.service';
import PlayingCard from './PlayingCard';
import { useSecondsTo } from './usePokerTable';
import { chips, handText, seatLine, stickerText } from './words';

export const seatName = (seat: PokerSeatView) => (seat.bot ? seat.name ?? '' : seat.name || personHandle(seat, ''));

const HEIGHT = 480;
/** Where everybody sits and bets, in parts of the table. You are always seat 0, at the bottom. */
const SEATS = [[0.5, 0.88], [0.13, 0.63], [0.13, 0.27], [0.5, 0.1], [0.87, 0.27], [0.87, 0.63]] as const;
const BETS = [[0.5, 0.66], [0.35, 0.64], [0.36, 0.26], [0.68, 0.17], [0.64, 0.26], [0.65, 0.64]] as const;
const WHITE = 'hsla(0, 0%, 100%, 1)', SOFT = 'hsla(0, 0%, 100%, 0.76)', GREEN = 'hsla(156, 72%, 67%, 1)';
const RED = 'hsla(2, 63%, 48%, 1)', PLATE = 'hsla(160, 20%, 6%, 0.9)', CLEAR = 'hsla(0, 0%, 0%, 0)';

/** The animal badges of the people at a table, by wallet. */
export function useBadges(addresses: string[]): (address: string | null | undefined) => number | undefined {
  const asked = [...new Set(addresses)].sort().join();
  const { data } = useQuery({ queryKey: ['poker-badges', asked], queryFn: () => getAccountSummaries(asked.split(',')), enabled: !!asked, staleTime: 300_000, placeholderData: (kept) => kept });
  const people = useMemo(() => new Map((data ?? []).map((one) => [one.address.toLowerCase(), one] as const)), [data]);
  return (address) => {
    const person: AccountSummary | undefined = address ? people.get(address.toLowerCase()) : undefined;
    return person ? getBadgeUrlFor(person) : undefined;
  };
}

/** Stickers and voice notes said in the last few seconds, by who said them. */
function useJustSaid(chat: PokerLine[]): Record<string, PokerLine> {
  const [said, setSaid] = useState<Record<string, PokerLine>>({});
  const last = useRef<string | null>(chat.at(-1)?.id ?? null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => {
    const from = chat.findIndex((line) => line.id === last.current);
    const fresh = chat.slice(from + 1);
    if (!fresh.length) return;
    last.current = fresh.at(-1)!.id;
    for (const line of fresh) {
      if (line.kind === 'text') continue;
      setSaid((now) => ({ ...now, [line.by]: line }));
      timers.current.push(setTimeout(() => setSaid((now) => {
        if (now[line.by]?.id !== line.id) return now;
        const { [line.by]: _gone, ...rest } = now;
        return rest;
      }), 4000));
    }
  }, [chat]);
  return said;
}

function Bubble({ line }: { line: PokerLine }) {
  const { t } = useTranslation();
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.value = withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) });
    const timer = setTimeout(() => { shown.value = withTiming(0, { duration: 200 }); }, 3700);
    return () => clearTimeout(timer);
  }, [shown]);
  const pop = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ rotate: '-5deg' }, { scale: 0.8 + shown.value * 0.2 }] }));
  return (
    <Animated.View style={[styles.bubble, pop]}>
      {line.kind === 'voice' ? <Icon name="Mic" size={16} color="hsla(0, 0%, 0%, 1)" /> : <Text style={styles.bubbleText}>{stickerText(t, line.text)}</Text>}
    </Animated.View>
  );
}

/** A white ring with a dark one round it. Its room is always there, so nothing moves when the turn does. */
function Ring({ on, radius, children, fill }: { on: boolean; radius: number; children: React.ReactNode; fill?: boolean }) {
  return (
    <View style={[{ borderWidth: 2, borderRadius: radius + 4, borderColor: on ? 'hsla(160, 20%, 6%, 1)' : CLEAR }, fill && styles.fill]}>
      <View style={{ borderWidth: 2, borderRadius: radius + 2, borderColor: on ? WHITE : CLEAR }}>{children}</View>
    </View>
  );
}

function Seat({ seat, at, width, mine, turn, dealer, left, stack, said, settled, cardCount, own, badge }: {
  seat: PokerSeatView; at: number; width: number; mine: boolean; turn: boolean; dealer: boolean; left: number | null; stack: number;
  said?: PokerLine; settled: boolean; cardCount: number; own: PokerTable['hand']; badge?: number;
}) {
  const { t } = useTranslation();
  const name = seatName(seat);
  const won = settled && seat.won > 0;
  const wide = at ? 96 : 240;
  const dealt = mine && !!own?.cards.length;
  const omaha = cardCount === 4;
  const shown = mine ? null : seat.cards;
  const dim = seat.folded || seat.place ? 0.45 : 1;
  const [x, y] = SEATS[at];
  return (
    <View pointerEvents="none" style={[styles.seat, { width: wide, left: x * width - wide / 2, top: y * HEIGHT - 100 }]}>
      <View style={{ alignItems: 'center' }}>
        {said ? <View style={styles.bubbleSpot}><Bubble key={said.id} line={said} /></View> : null}
        {dealt ? (
          <View style={[styles.row, { opacity: seat.folded ? 0.45 : 1, gap: omaha ? 0 : 4 }]}>
            {own!.cards.map((card, i) => <PlayingCard key={`${own!.number}-${card}`} card={card} width={omaha ? 56 : 62} delay={i * 90} style={omaha && i ? { marginStart: -12 } : undefined} />)}
          </View>
        ) : (
          <View style={styles.face}>
            <Ring on={turn} radius={avatarRadius(48)}><View style={{ opacity: shown ? 0 : dim }}><Avatar uri={getAvatarUrl(seat.avatarImageUrl, 48)} size={48} name={name.replace('@', '')} /></View></Ring>
            {shown ? (
              <View style={[styles.row, styles.shown]}>
                {shown.map((card, i) => <PlayingCard key={card} card={card} width={shown.length === 4 ? 30 : 34} delay={i * 80} style={i ? { marginStart: shown.length === 4 ? -13 : -4 } : undefined} />)}
              </View>
            ) : null}
          </View>
        )}
        <Ring on={turn && mine} radius={8} fill={!!at}>
          <View style={[styles.plate, !at && { paddingHorizontal: 12, minWidth: 92 }, !mine && seat.folded && { opacity: 0.6 }]}>
            {mine ? <Text style={styles.name}>{t('games.poker.youChips', { n: chips(stack) })}</Text> : (
              <>
                <View style={[styles.row, { maxWidth: '100%' }]}>
                  <Text style={[styles.name, { flexShrink: 1 }]} numberOfLines={1}>{name}</Text>
                  {seat.address ? <NameBadge address={seat.address} badge={badge} size={12} lineHeight={16} /> : null}
                </View>
                <Text style={styles.small} numberOfLines={1}>{seatLine(t, seat, stack)}</Text>
              </>
            )}
            {won ? <Text style={[styles.small, styles.won]} numberOfLines={1}>{`+${chips(seat.won)}${mine && seat.best ? `, ${handText(t, seat.best)}` : ''}`}</Text> : null}
            {won && !mine && seat.best ? <Text style={[styles.small, { textAlign: 'center' }]}>{handText(t, seat.best)}</Text> : null}
            {!won && mine && settled && own?.best && !seat.folded ? <Text style={styles.small} numberOfLines={1}>{handText(t, own.best)}</Text> : null}
          </View>
          {dealer ? <View style={[styles.dot, { end: -12, backgroundColor: WHITE, borderWidth: 1, borderColor: PLATE }]}><Text allowFontScaling={false} style={[styles.dotText, { color: 'hsla(0, 0%, 0%, 1)' }]}>D</Text></View> : null}
          {turn && left !== null ? <View style={[styles.dot, { start: -12, backgroundColor: left <= 5 ? RED : 'hsla(24, 15%, 13%, 1)' }]}><Text allowFontScaling={false} style={styles.dotText}>{left}</Text></View> : null}
        </Ring>
      </View>
    </View>
  );
}

/** The table from above. Whoever looks at it sits at the bottom, the others clockwise from there. */
export default function PokerFelt({ table, board, settled, offset, badgeOf, facts }: { table: PokerTable; board: number[]; settled: boolean; offset: number; badgeOf: ReturnType<typeof useBadges>;
  /** The game and blinds, and when they go up: the two top corners. */
  facts: string[];
}) {
  const { t } = useTranslation();
  const width = Math.min(useWindowDimensions().width - 16, 400);
  const { hand, seats, mySeat } = table;
  const said = useJustSaid(table.chat);
  const left = useSecondsTo(hand?.turnEndsAt, offset);
  const cardCount = table.game === 'omaha' ? 4 : 2;
  const on = !!hand && hand.street !== 'done';
  const pot = hand ? (on ? hand.pot - seats.reduce((sum, seat) => sum + seat.bet, 0) : hand.pot) : 0;
  return (
    <KeepDarkScope>
      <View style={{ width, height: HEIGHT, alignSelf: 'center' }}>
        <LinearGradient colors={['hsla(163, 50%, 25%, 1)', 'hsla(162, 60%, 17%, 1)', 'hsla(163, 61%, 11%, 1)']} style={[styles.felt, { left: width * 0.09, right: width * 0.09 }]}>
          <View style={styles.feltLine} />
        </LinearGradient>
        <View pointerEvents="none" style={styles.facts}>
          {facts.map((fact, i) => (fact ? <View key={i} style={styles.pot}><Text style={styles.potText}>{fact}</Text></View> : null))}
        </View>
        {hand ? (
          <View pointerEvents="none" style={styles.middle}>
            <View style={[styles.row, { gap: 4 }]}>
              {Array.from({ length: 5 }, (_, i) => board[i] === undefined
                ? <View key={i} style={styles.slot} />
                : <PlayingCard key={`${hand.number}-${board[i]}`} card={board[i]} width={40} delay={i < 3 ? i * 90 : 0} />)}
            </View>
            {pot > 0 ? <View style={styles.pot}><Text style={styles.potText}>{t('games.poker.pot', { n: chips(pot) })}</Text></View> : null}
          </View>
        ) : null}
        {seats.map((seat) => {
          if (!seat.address && !seat.bot) return null;
          const at = (seat.seat - (mySeat ?? 0) + seats.length) % seats.length;
          return (
            <React.Fragment key={seat.seat}>
              <Seat seat={settled ? seat : { ...seat, place: null }} at={at} width={width} mine={seat.seat === mySeat} turn={on && hand.turn === seat.seat} dealer={!!hand && hand.dealer === seat.seat}
                left={left} stack={settled ? seat.stack : seat.stack - seat.won} said={seat.address ? said[seat.address] : undefined} settled={settled} cardCount={cardCount} own={hand} badge={badgeOf(seat.address)} />
              {on && seat.bet > 0 ? (
                <View pointerEvents="none" style={[styles.betSpot, { left: BETS[at][0] * width - 50, top: BETS[at][1] * HEIGHT - 12 }]}>
                  <View style={styles.bet}>
                    <Svg viewBox="0 0 16 16" width={12} height={12}><Circle cx={8} cy={8} r={7} fill={RED} /><Circle cx={8} cy={8} r={5.5} fill="none" stroke={WHITE} strokeWidth={2.5} strokeDasharray="3 2.76" /></Svg>
                    <Text style={styles.potText}>{chips(seat.bet)}</Text>
                  </View>
                </View>
              ) : null}
            </React.Fragment>
          );
        })}
      </View>
    </KeepDarkScope>
  );
}

const styles = StyleSheet.create({
  fill: { alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  felt: { position: 'absolute', top: 44, bottom: 46, borderRadius: 180, borderWidth: 10, borderColor: 'hsla(24, 15%, 13%, 1)', overflow: 'hidden' },
  feltLine: { ...StyleSheet.absoluteFillObject, borderRadius: 170, borderWidth: 2, borderColor: 'hsla(0, 0%, 100%, 0.13)' },
  middle: { position: 'absolute', left: 0, right: 0, top: HEIGHT * 0.49 - 60, height: 120, alignItems: 'center', justifyContent: 'center', gap: 8 },
  facts: { position: 'absolute', top: 4, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between' },
  slot: { width: 40, height: 56, borderRadius: 6, borderWidth: 1, borderStyle: 'dashed', borderColor: 'hsla(0, 0%, 100%, 0.3)' },
  pot: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: 'hsla(0, 0%, 0%, 0.5)' },
  potText: { color: WHITE, fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  seat: { position: 'absolute', height: 200, justifyContent: 'center', alignItems: 'center' },
  face: { alignItems: 'center', justifyContent: 'center' },
  shown: { position: 'absolute' },
  plate: { alignItems: 'center', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 4, backgroundColor: PLATE },
  name: { color: WHITE, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  small: { color: SOFT, fontSize: 12, lineHeight: 15, fontVariant: ['tabular-nums'] },
  won: { color: GREEN, fontWeight: '700' },
  dot: { position: 'absolute', top: -10, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  dotText: { color: WHITE, fontSize: 11, lineHeight: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  betSpot: { position: 'absolute', width: 100, height: 24, alignItems: 'center', justifyContent: 'center' },
  bet: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2, backgroundColor: 'hsla(0, 0%, 0%, 0.5)' },
  bubbleSpot: { position: 'absolute', bottom: '100%', width: 140, alignItems: 'center', zIndex: 5 },
  bubble: { minHeight: 34, minWidth: 72, borderRadius: 8, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: WHITE },
  bubbleText: { color: 'hsla(0, 0%, 0%, 1)', fontSize: 14, fontWeight: '800' },
});
