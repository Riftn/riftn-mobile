/**
 * CorrespondenceChessScreen
 * =========================
 * Native twin of riftn-web /arcade/correspondence-chess. Challenge a friend,
 * then take days, not minutes, over each move; a push arrives when it is your
 * turn (type game_turn, see services/push). `game` opens one board.
 *
 * The server keeps the rules (riftn-backend src/games/chess.service.ts) and
 * sends the legal moves for whoever is on move, so this screen only draws.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Icon from '../components/ui/Icon';
import Avatar from '../components/common/Avatar';
import ScreenHeader from '../components/ScreenHeader';
import { KitButton, PageEmpty, PageSection } from '../components/page/PageKit';
import ChessBoardNative, { type BoardMove } from '../components/games/ChessBoardNative';
import CustomSwitch from '../components/ui/CustomSwitch';
import { useAppTheme } from '../context/ThemeContext';
import { ScreenNames } from '../navigation/ScreenNames';
import { useAuth } from '../context/AuthContext';
import { toastError, toastSuccess } from '../libs/toast';
import { shareWithRef } from '../libs/shareRef';
import { WEBSITE_LINK } from '../config/links';
import {
  chessAction, chessComputer, chessCreate, chessDraw, chessGet, chessList, chessMove, fenBoard,
  type ChessGame, type ChessLevel, type ChessPickReveal, type GamePlayer,
} from '../services/games.service';
import PageContentSkeleton from '../components/common/PageContentSkeleton';

const PAGE_URL = `${WEBSITE_LINK}/arcade/correspondence-chess`;
const DAY_CHOICES = [1, 2, 3, 5, 7];
const LEVELS: ChessLevel[] = ['easy', 'normal', 'strong'];
const COMPUTER = 'computer';
const PICKED = 'hsla(160, 84%, 30%, 1)';
const MUTED = 'hsla(240, 4%, 46%, 1)';
const SOFT = 'hsla(240, 5%, 65%, 1)';

const nameOf = (p: GamePlayer | null | undefined) => (p ? p.displayName || (p.username ? `@${p.username}` : `${p.address.slice(0, 6)}…`) : '');
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** "2d 4h", "5h 20m", "12m" until the deadline. */
function timeLeft(deadline: string | null, now: number): string {
  if (!deadline) return '';
  const ms = Math.max(0, new Date(deadline).getTime() - now);
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function PlayerChip({ player, active, clock }: { player: GamePlayer | null; active?: boolean; clock?: string }) {
  const name = nameOf(player);
  const { colors } = useAppTheme();
  return (
    <View style={[styles.chip, active && styles.chipActive]}>
      {player?.address === COMPUTER ? (
        <View style={[styles.cpu, { width: 30, height: 30 }]}><Icon name="Cpu" size={16} color="hsla(0, 0%, 100%, 1)" /></View>
      ) : (
        <Avatar uri={player?.avatarImageUrl} size={30} name={name.replace('@', '')} />
      )}
      <Text style={[styles.chipName, { color: colors.foreground }]} numberOfLines={1}>{name || '…'}</Text>
      {clock ? <Text style={[styles.clock, { color: active ? 'hsla(0, 0%, 100%, 1)' : MUTED }]}>{clock}</Text> : null}
    </View>
  );
}

function ActionButton({ label, onPress, disabled, icon, tone = 'quiet' }: { label: string; onPress: () => void; disabled?: boolean; icon?: string; tone?: 'primary' | 'quiet' | 'danger' }) {
  const ink = tone === 'primary' ? 'hsla(240, 6%, 5%, 1)' : tone === 'danger' ? 'hsla(0, 94%, 82%, 1)' : 'hsla(240, 5%, 90%, 1)';
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={({ pressed }) => ({ opacity: disabled ? 0.5 : pressed ? 0.85 : 1 })}>
      <View style={[styles.action, { backgroundColor: tone === 'primary' ? 'hsla(0, 0%, 100%, 1)' : 'hsla(240, 4%, 16%, 1)' }]}>
        {icon ? <Icon name={icon as never} size={14} color={ink} /> : null}
        <Text style={[styles.actionLabel, { color: ink }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

// --------------------------------------------------------------- pick your move

/** The offered moves as big buttons. Tap one to see it on the board, tap Play. */
function ChoicePanel({
  choices, selected, busy, onSelect, onPlay,
}: {
  choices: NonNullable<ChessGame['choices']>;
  selected: number | null;
  busy: boolean;
  onSelect: (index: number) => void;
  onPlay: () => void;
}) {
  const { t } = useTranslation();
  const pick = selected != null ? choices[selected] : null;
  const { colors } = useAppTheme();
  return (
    <PageSection>
      <View style={styles.pickHead}>
        <Icon name="Target" size={15} color={colors.foreground} />
        <Text className="text-theme-neutrals-100" style={styles.status}>{t('games.chess.pickTitle')}</Text>
      </View>
      <View style={styles.pickGrid}>
        {choices.map((c, i) => (
          <Pressable
            key={`${c.from}${c.to}${c.promotion ?? ''}`}
            onPress={() => onSelect(i)}
            disabled={busy}
            accessibilityRole="button"
            accessibilityState={{ selected: selected === i }}
            style={({ pressed }) => [styles.pickCell, { opacity: busy ? 0.5 : pressed ? 0.85 : 1 }]}
          >
            <View style={[styles.pickButton, { backgroundColor: selected === i ? PICKED : 'hsla(240, 4%, 16%, 1)' }]}>
              <Text style={styles.pickSan}>{c.san}</Text>
            </View>
          </Pressable>
        ))}
      </View>
      <KitButton
        style={{ marginTop: 10 }}
        disabled={busy || !pick}
        onPress={onPlay}
        label={pick ? t('games.chess.playMove', { san: pick.san }) : t('games.chess.pickHint')}
      />
    </PageSection>
  );
}

/** After a pick: was it the best, what every option was worth, the engine's line. */
function PickReveal({ pick, title }: { pick: ChessPickReveal; title: string }) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  return (
    <PageSection>
      <Text style={styles.sub}>{title}</Text>
      <View style={styles.revealHead}>
        <Text className="text-theme-neutrals-100" style={[styles.status, { flexShrink: 1 }]}>
          {pick.best ? t('games.chess.pickBest', { san: pick.san }) : t('games.chess.pickNotBest', { best: pick.bestSan, san: pick.san })}
        </Text>
        <View style={[styles.pill, { backgroundColor: 'hsla(240, 4%, 16%, 1)' }]}>
          <Text style={[styles.pillText, { color: 'hsla(240, 5%, 84%, 1)' }]}>{t('games.chess.pickPoints', { n: pick.points })}</Text>
        </View>
      </View>
      <View style={{ gap: 2, marginTop: 6 }}>
        {pick.options.map((o, i) => (
          <View key={o.san} style={[styles.revealRow, o.picked && { backgroundColor: 'hsla(0, 0%, 100%, 0.1)' }]}>
            <Text style={[styles.moveText, { width: 56, color: colors.foreground, fontWeight: '700' }]}>{o.san}</Text>
            <Text style={[styles.moveText, { width: 48, color: i === 0 ? 'hsla(158, 64%, 42%, 1)' : colors.foreground }]}>{o.eval}</Text>
            <Text style={[styles.moveText, { flex: 1, color: MUTED }]} numberOfLines={1}>{o.line.slice(1).join(' ')}</Text>
            {o.picked ? <Icon name="Check" size={14} color={colors.foreground} /> : null}
          </View>
        ))}
      </View>
    </PageSection>
  );
}

// --------------------------------------------------------------- one game

function GameView({ id, wallet }: { id: string; wallet: string | null }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [chosen, setChosen] = useState<number | null>(null);
  const { colors } = useAppTheme();
  const key = useMemo(() => ['corr-chess', id, wallet], [id, wallet]);
  const { data, error, refetch } = useQuery({
    queryKey: key,
    queryFn: () => chessGet(id, !!wallet),
    // Correspondence: nobody needs a live socket, a quiet poll is plenty.
    refetchInterval: (q) => (q.state.data?.game.status === 'active' && !q.state.data.game.yourTurn ? 15_000 : false),
  });
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const game = data?.game;
  // A new position clears the picked choice.
  const ply = game?.moves.length ?? 0;
  useEffect(() => setChosen(null), [ply]);

  const run = useCallback(async (work: () => Promise<{ game: ChessGame }>) => {
    setBusy(true);
    try {
      const next = await work();
      queryClient.setQueryData(key, next);
      void queryClient.invalidateQueries({ queryKey: ['corr-chess-list'] });
    } catch (e) {
      toastError(errorText(e));
      void refetch();
    } finally {
      setBusy(false);
    }
  }, [key, queryClient, refetch]);

  const checkSquare = useMemo(() => {
    if (!game?.inCheck) return null;
    const king = game.turn === 'w' ? 'K' : 'k';
    return fenBoard(game.fen).find((s) => s.piece === king)?.square ?? null;
  }, [game]);

  if (error) return <PageEmpty title={t('games.chess.notFound')} />;
  if (!game) return <PageContentSkeleton style={{ marginTop: 80 }} />;

  const flipped = game.you === 'b';
  const top = flipped ? game.white : game.black;
  const bottom = flipped ? game.black : game.white;
  const topSide = flipped ? 'w' : 'b';
  const computer = !!game.vsComputer;
  const clock = game.status === 'active' && !computer ? timeLeft(game.moveDeadline, now) : '';
  const choices = game.yourTurn && game.choices?.length ? game.choices : null;
  const preview = choices && chosen != null ? choices[chosen] ?? null : null;
  const tally = game.pickScore && game.you ? game.pickScore[game.you] : null;
  const theirTally = game.pickScore && game.you && !computer ? game.pickScore[game.you === 'w' ? 'b' : 'w'] : null;
  const opponentOffered = !!game.drawOfferBy && !!wallet && game.drawOfferBy !== wallet;
  const iOffered = !!game.drawOfferBy && !!wallet && game.drawOfferBy === wallet;

  let status = '';
  if (game.status === 'pending') {
    status = game.invitee && wallet === game.invitee.address
      ? t('games.chess.statusInvited', { name: nameOf(game.createdBy), days: game.daysPerMove })
      : t('games.chess.statusWaiting');
  } else if (game.status === 'active' && computer) {
    status = game.yourTurn ? t('games.chess.statusYourMoveNoClock') : t('games.chess.statusComputerThinking');
  } else if (game.status === 'active') {
    status = game.yourTurn
      ? t('games.chess.statusYourMove', { time: clock })
      : t('games.chess.statusTheirMove', { name: nameOf(game.turn === 'w' ? game.white : game.black), time: clock });
  } else if (game.status === 'finished') {
    const reason = t(`games.chess.end.${game.endReason}`, { defaultValue: game.endReason ?? '' });
    status = game.result === '1/2-1/2'
      ? t('games.chess.statusDraw', { reason })
      : t('games.chess.statusWon', { name: nameOf(game.result === '1-0' ? game.white : game.black), reason });
  } else {
    status = t('games.chess.statusClosed');
  }

  const pairs: Array<[number, string, string | undefined]> = [];
  for (let i = 0; i < game.moves.length; i += 2) pairs.push([i / 2 + 1, game.moves[i], game.moves[i + 1]]);
  const boardSize = Math.min(width - 16, 520);

  return (
    <View style={{ gap: 8 }}>
      <View style={{ paddingHorizontal: 8, gap: 6 }}>
        <PlayerChip player={top} active={game.status === 'active' && game.turn === topSide} clock={game.status === 'active' && game.turn === topSide ? clock : undefined} />
        <ChessBoardNative
          fen={game.fen}
          flipped={flipped}
          legal={game.yourTurn ? game.legal : undefined}
          lastMove={game.lastMove}
          checkSquare={checkSquare}
          disabled={busy || !game.yourTurn}
          size={boardSize}
          preview={preview}
          onMove={(move: BoardMove) => void run(() => chessMove(id, move))}
        />
        <PlayerChip player={bottom} active={game.status === 'active' && game.turn !== topSide} clock={game.status === 'active' && game.turn !== topSide ? clock : undefined} />
      </View>

      <PageSection>
        <Text className="text-theme-neutrals-100" style={styles.status}>{status}</Text>
        <Text style={styles.sub}>
          {computer
            ? t('games.chess.vsComputerLevel', { level: t(`games.chess.level.${game.level ?? 'normal'}`) })
            : t('games.chess.daysEach', { days: game.daysPerMove })}
          {game.choiceMode ? ` · ${t('games.chess.pickTitle')}` : ''}
        </Text>
        {tally && tally.picks ? (
          <Text style={[styles.sub, { color: SOFT }]}>
            {t('games.chess.pickScore', { points: tally.points, best: tally.best, picks: tally.picks })}
            {theirTally && theirTally.picks ? ` · ${t('games.chess.pickScoreThem', { points: theirTally.points })}` : ''}
          </Text>
        ) : null}
        <View style={styles.actions}>
          {game.status === 'pending' && wallet && wallet !== game.createdBy?.address && (!game.invitee || game.invitee.address === wallet) ? (
            <>
              <ActionButton tone="primary" label={t('games.chess.accept')} disabled={busy} onPress={() => void run(() => chessAction(id, 'accept'))} />
              {game.invitee?.address === wallet ? (
                <ActionButton label={t('games.chess.decline')} disabled={busy} onPress={() => void run(() => chessAction(id, 'decline'))} />
              ) : null}
            </>
          ) : null}
          {game.status === 'pending' && wallet === game.createdBy?.address ? (
            <ActionButton label={t('games.chess.cancel')} disabled={busy} onPress={() => void run(() => chessAction(id, 'decline'))} />
          ) : null}
          {game.status === 'active' && game.you ? (
            <>
              {computer ? null : opponentOffered ? (
                <>
                  <ActionButton tone="primary" icon="Handshake" label={t('games.chess.acceptDraw')} disabled={busy} onPress={() => void run(() => chessDraw(id, 'accept'))} />
                  <ActionButton label={t('games.chess.declineDraw')} disabled={busy} onPress={() => void run(() => chessDraw(id, 'decline'))} />
                </>
              ) : (
                <ActionButton
                  icon="Handshake"
                  label={iOffered ? t('games.chess.drawOffered') : t('games.chess.offerDraw')}
                  disabled={busy || iOffered}
                  onPress={() => void run(() => chessDraw(id, 'offer'))}
                />
              )}
              <ActionButton
                tone="danger"
                icon="Flag"
                label={t('games.chess.resign')}
                disabled={busy}
                onPress={() => Alert.alert(t('games.chess.resignConfirm'), undefined, [
                  { text: t('games.chess.declineDraw'), style: 'cancel' },
                  { text: t('games.chess.resign'), style: 'destructive', onPress: () => void run(() => chessAction(id, 'resign')) },
                ])}
              />
            </>
          ) : null}
          <ActionButton
            icon="Share2"
            label={t('games.share')}
            onPress={() => void shareWithRef({ url: `${PAGE_URL}?game=${id}`, message: `${t('games.chess.title')} ${PAGE_URL}?game=${id}` }).catch(() => undefined)}
          />
        </View>
      </PageSection>

      {choices ? (
        <ChoicePanel
          choices={choices}
          selected={chosen}
          busy={busy}
          onSelect={(i) => setChosen((cur) => (cur === i ? null : i))}
          onPlay={() => {
            if (!preview) return;
            void run(() => chessMove(id, { from: preview.from, to: preview.to, ...(preview.promotion ? { promotion: preview.promotion } : {}) }));
          }}
        />
      ) : null}
      {game.yourLastPick ? <PickReveal pick={game.yourLastPick} title={t('games.chess.yourLastPick')} /> : null}
      {game.opponentLastPick ? <PickReveal pick={game.opponentLastPick} title={t('games.chess.theirLastPick')} /> : null}

      {pairs.length ? (
        <PageSection>
          {pairs.map(([n, w, b]) => (
            <View key={n} style={styles.moveRow}>
              <Text style={[styles.moveText, { width: 36, color: MUTED }]}>{n}.</Text>
              <Text style={[styles.moveText, { flex: 1, color: colors.foreground }]}>{w}</Text>
              <Text style={[styles.moveText, { flex: 1, color: colors.foreground }]}>{b ?? ''}</Text>
            </View>
          ))}
        </PageSection>
      ) : null}
    </View>
  );
}

// --------------------------------------------------------------- the lobby

function GameRow({ game, wallet, onOpen }: { game: ChessGame; wallet: string | null; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const opponent = game.status === 'pending'
    ? (game.createdBy?.address === wallet ? game.invitee : game.createdBy)
    : (game.white?.address === wallet ? game.black : game.white);
  let note = '';
  if (game.status === 'active') note = game.yourTurn ? t('games.chess.rowYourMove') : t('games.chess.rowTheirMove');
  else if (game.status === 'pending') note = game.createdBy?.address === wallet ? t('games.chess.rowSent') : t('games.chess.rowChallenge');
  else if (game.status === 'finished') note = game.result === '1/2-1/2' ? t('games.chess.rowDraw') : (game.result === '1-0') === (game.white?.address === wallet) ? t('games.chess.rowWon') : t('games.chess.rowLost');
  else note = t('games.chess.rowClosed');
  const hot = game.yourTurn || (game.status === 'pending' && game.createdBy?.address !== wallet);
  return (
    <Pressable onPress={() => onOpen(game.id)} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <View style={styles.row}>
        {opponent?.address === COMPUTER ? (
          <View style={[styles.cpu, { width: 36, height: 36 }]}><Icon name="Cpu" size={18} color="hsla(0, 0%, 100%, 1)" /></View>
        ) : (
          <Avatar uri={opponent?.avatarImageUrl} size={36} name={nameOf(opponent).replace('@', '')} />
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text className="text-theme-neutrals-100" style={styles.rowTitle} numberOfLines={1}>{opponent ? nameOf(opponent) : t('games.chess.anyone')}</Text>
          <Text style={styles.sub}>
            {game.vsComputer ? t('games.chess.vsComputer') : t('games.chess.daysEach', { days: game.daysPerMove })}
            {game.choiceMode ? ` · ${t('games.chess.pickTitle')}` : ''}
            {game.status === 'active' ? ` · ${t('games.chess.moveNumber', { n: Math.floor(game.moves.length / 2) + 1 })}` : ''}
          </Text>
        </View>
        <View style={[styles.pill, { backgroundColor: hot ? 'hsla(161, 94%, 30%, 1)' : 'hsla(240, 4%, 16%, 1)' }]}>
          <Text style={[styles.pillText, { color: hot ? 'hsla(0, 0%, 100%, 1)' : 'hsla(240, 5%, 84%, 1)' }]}>{note}</Text>
        </View>
      </View>
    </Pressable>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: active }}>
      <View style={[styles.choice, { backgroundColor: active ? 'hsla(0, 0%, 100%, 1)' : 'hsla(240, 4%, 16%, 1)' }]}>
        <Text style={[styles.choiceText, { color: active ? 'hsla(240, 6%, 5%, 1)' : 'hsla(240, 5%, 84%, 1)' }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

function Lobby({ wallet, onOpen, startComputer }: { wallet: string; onOpen: (id: string) => void; startComputer?: boolean }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [opponent, setOpponent] = useState('');
  const [days, setDays] = useState(3);
  const [color, setColor] = useState<'white' | 'black' | 'random'>(startComputer ? 'white' : 'random');
  const [against, setAgainst] = useState<'friend' | 'computer'>(startComputer ? 'computer' : 'friend');
  const [level, setLevel] = useState<ChessLevel>('normal');
  const [pickMode, setPickMode] = useState(!!startComputer);
  const [busy, setBusy] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ['corr-chess-list', wallet], queryFn: chessList, refetchInterval: 30_000 });

  const send = async () => {
    setBusy(true);
    try {
      if (against === 'computer') {
        const { game } = await chessComputer({ level, color, choiceMode: pickMode });
        void queryClient.invalidateQueries({ queryKey: ['corr-chess-list'] });
        onOpen(game.id);
        return;
      }
      const { game } = await chessCreate({ opponent: opponent.trim() || undefined, days, color, choiceMode: pickMode });
      toastSuccess(opponent.trim() ? t('games.chess.sent') : t('games.chess.openPosted'));
      setOpponent('');
      void queryClient.invalidateQueries({ queryKey: ['corr-chess-list'] });
      onOpen(game.id);
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const games = data?.games ?? [];
  const sections: Array<[string, ChessGame[]]> = [
    [t('games.chess.yourMove'), games.filter((g) => g.status === 'active' && g.yourTurn)],
    [t('games.chess.challenges'), games.filter((g) => g.status === 'pending')],
    [t('games.chess.waitingOnThem'), games.filter((g) => g.status === 'active' && !g.yourTurn)],
    [t('games.chess.openChallenges'), data?.open ?? []],
    [t('games.chess.finished'), games.filter((g) => !['active', 'pending'].includes(g.status)).slice(0, 15)],
  ];

  return (
    <View>
      <PageSection title={t('games.chess.newGame')}>
        <View style={styles.segment} accessibilityRole="tablist">
          {(['friend', 'computer'] as const).map((a) => (
            <Pressable
              key={a}
              onPress={() => setAgainst(a)}
              accessibilityRole="tab"
              accessibilityState={{ selected: against === a }}
              style={{ flex: 1 }}
            >
              <View style={[styles.segmentItem, { backgroundColor: against === a ? 'hsla(0, 0%, 100%, 1)' : 'transparent' }]}>
                <Icon name={a === 'computer' ? 'Cpu' : 'Users'} size={13} color={against === a ? 'hsla(240, 6%, 5%, 1)' : 'hsla(240, 5%, 84%, 1)'} />
                <Text style={[styles.choiceText, { color: against === a ? 'hsla(240, 6%, 5%, 1)' : 'hsla(240, 5%, 84%, 1)' }]}>
                  {a === 'computer' ? t('games.chess.againstComputer') : t('games.chess.againstFriend')}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
        {against === 'friend' ? (
          <>
            <TextInput
              value={opponent}
              onChangeText={setOpponent}
              placeholder={t('games.chess.opponentPlaceholder')}
              placeholderTextColor={MUTED}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
            />
            <Text style={styles.label}>{t('games.chess.daysLabel')}</Text>
            <View style={styles.chips}>
              {DAY_CHOICES.map((d) => <Chip key={d} label={t('games.chess.dayChip', { days: d })} active={days === d} onPress={() => setDays(d)} />)}
            </View>
          </>
        ) : (
          <>
            <Text style={[styles.label, { marginTop: 0 }]}>{t('games.chess.levelLabel')}</Text>
            <View style={styles.chips}>
              {LEVELS.map((l) => <Chip key={l} label={t(`games.chess.level.${l}`)} active={level === l} onPress={() => setLevel(l)} />)}
            </View>
          </>
        )}
        <Text style={styles.label}>{t('games.chess.colorLabel')}</Text>
        <View style={styles.chips}>
          {(['random', 'white', 'black'] as const).map((c) => <Chip key={c} label={t(`games.chess.color.${c}`)} active={color === c} onPress={() => setColor(c)} />)}
        </View>
        <View style={styles.pickRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text className="text-theme-neutrals-100" style={styles.rowTitle}>{t('games.chess.pickTitle')}</Text>
            <Text style={styles.sub}>{against === 'friend' ? t('games.chess.pickHelpFriend') : t('games.chess.pickHelp')}</Text>
          </View>
          <CustomSwitch value={pickMode} onValueChange={setPickMode} accessibilityLabel={t('games.chess.pickTitle')} />
        </View>
        <KitButton
          style={{ marginTop: 14 }}
          disabled={busy}
          onPress={() => void send()}
          label={against === 'computer'
            ? t('games.chess.startComputer')
            : opponent.trim() ? t('games.chess.sendChallenge') : t('games.chess.postOpen')}
        />
      </PageSection>

      {isLoading ? <PageContentSkeleton style={{ marginTop: 24 }} /> : null}
      {sections.map(([title, list]) => (list.length ? (
        <PageSection key={title} title={title}>
          <View style={{ gap: 8 }}>
            {list.map((g) => <GameRow key={g.id} game={g} wallet={wallet} onOpen={onOpen} />)}
          </View>
        </PageSection>
      ) : null))}
      {!isLoading && !games.length && !(data?.open ?? []).length ? <PageEmpty title={t('games.chess.emptyComputer')} /> : null}
    </View>
  );
}

const CorrespondenceChessScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const wallet = (user?.walletAddress || user?.address)?.toLowerCase() ?? null;
  const gameId: string | undefined = route.params?.game;
  const open = useCallback((id: string) => navigation.push(ScreenNames.CorrespondenceChess, { game: id }), [navigation]);

  return (
    <View className="bg-theme-background" style={{ flex: 1 }}>
      <ScreenHeader title={t('games.chess.title')} icon="arcade" />
      <ScrollView contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + 32 }} keyboardShouldPersistTaps="handled">
        {!gameId ? <Text style={styles.intro}>{t('games.chess.intro')}</Text> : null}
        {gameId ? (
          <GameView id={gameId} wallet={wallet} />
        ) : wallet ? (
          <Lobby wallet={wallet} onOpen={open} startComputer={route.params?.play === 'computer'} />
        ) : (
          <PageEmpty
            icon={<Icon name="Crown" size={40} color={SOFT} />}
            title={t('games.signInToPlay')}
            action={<KitButton label={t('games.signIn')} onPress={() => navigation.navigate(ScreenNames.SignIn)} />}
          />
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  intro: { color: SOFT, fontSize: 12, lineHeight: 18, paddingHorizontal: 16, paddingBottom: 12 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 },
  chipActive: { backgroundColor: 'hsla(0, 0%, 100%, 0.1)', borderWidth: 1, borderColor: 'hsla(0, 0%, 100%, 0.25)' },
  chipName: { flex: 1, minWidth: 0, color: 'hsla(0, 0%, 100%, 1)', fontSize: 14, fontWeight: '600' },
  clock: { fontSize: 12, fontVariant: ['tabular-nums'] },
  status: { fontSize: 14, fontWeight: '600' },
  sub: { color: MUTED, fontSize: 12, marginTop: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
  actionLabel: { fontSize: 12, fontWeight: '600' },
  moveRow: { flexDirection: 'row', paddingVertical: 2 },
  moveText: { color: 'hsla(240, 5%, 84%, 1)', fontSize: 12, fontFamily: 'monospace' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  rowTitle: { fontSize: 14, fontWeight: '600' },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 11, fontWeight: '600' },
  input: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: 'hsla(0, 0%, 100%, 1)', backgroundColor: 'hsla(240, 4%, 16%, 1)' },
  label: { color: MUTED, fontSize: 12, marginTop: 12, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  choice: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  choiceText: { fontSize: 12, fontWeight: '600' },
  cpu: { borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: 'hsla(240, 4%, 16%, 1)' },
  segment: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 999, backgroundColor: 'hsla(240, 4%, 16%, 1)', marginBottom: 12 },
  segmentItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 999, paddingVertical: 7 },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14, padding: 12, borderRadius: 10, backgroundColor: 'hsla(240, 4%, 16%, 0.6)' },
  pickHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  pickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pickCell: { width: '48%', flexGrow: 1 },
  pickButton: { borderRadius: 10, paddingVertical: 14, alignItems: 'center' },
  pickSan: { color: 'hsla(0, 0%, 100%, 1)', fontSize: 17, fontWeight: '700', fontFamily: 'monospace' },
  revealHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  revealRow: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 5 },
});

export default CorrespondenceChessScreen;
