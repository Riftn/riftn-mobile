/**
 * Settings > Privacy > Account security > Linked wallets.
 *
 * Wallets kept somewhere else that share the account's Token balance: each one
 * shows and spends the same total. Only the person sees which wallets. Same steps
 * and words as the website's LinkedWalletsSettings.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import GlassModal from '../ui/GlassModal';
import Icon from '../ui/Icon';
import BadgeArtwork from '../common/BadgeArtwork';
import { KitButton } from '../page/PageKit';
import { SettingsLinkRow } from './SettingsPrimitives';
import { Body, Danger, day, OutsideWalletProof, Problem, Quiet, shortAddress, Small, useProblemText } from './ColdWalletRow';
import { useUser } from '../../context/AuthContext';
import { useBadgeScale } from '../../hooks/useBadgeScale';
import { useBadgeTierLabel } from '../../i18n/badge-tier-label';
import { toastSuccess } from '../../libs';
import { forgetOutsideWallet } from '../../libs/cold-wallet';
import { formatCount } from '../../libs/format-count';
import { badgeImage, getBadgeStanding } from '../../libs/misc';
import { onwardChevron, useRtlRows } from '../../libs/rtl-rows';
import { LinkedWalletService, type LinkedWallet, type LinkedWallets } from '../../services/cold-wallet.service';

type Step = 'home' | 'link' | 'unlink';

function Line({ name, note, amount, off, onPress }: { name: string; note: string; amount: number; off?: boolean; onPress?: () => void }) {
  const rtl = useRtlRows();
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress}>
      <View style={s.line}>
        <View style={s.icon}><Icon name="Wallet" size={16} color="#fff" /></View>
        <View style={s.grow}>
          <Text numberOfLines={1} style={s.label}>{name}</Text>
          <Text style={s.muted}>{note}</Text>
        </View>
        <Text style={[s.label, off && s.off]}>{formatCount(amount)}</Text>
        <View style={s.chevron}>{onPress ? <Icon name={onwardChevron(rtl)} size={16} color="#9b9ba3" /> : null}</View>
      </View>
    </Pressable>
  );
}

export default function LinkedWalletsRow() {
  const { t } = useTranslation();
  const problem = useProblemText();
  const tierLabel = useBadgeTierLabel();
  const scale = useBadgeScale();
  const queryClient = useQueryClient();
  const user = useUser();
  const account = String(user?.address || user?.walletAddress || '').toLowerCase();
  const key = ['linked-wallets', account];
  const { data, isError, refetch } = useQuery({ queryKey: key, queryFn: LinkedWalletService.status, enabled: !!account, staleTime: 30_000 });
  const failed = isError && !data;

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>('home');
  const [picked, setPicked] = useState<LinkedWallet | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const balance = data?.balance ?? data?.total ?? 0;
  const go = (next: Step) => { setStep(next); setError(''); };
  const show = () => {
    if (failed) { void refetch(); return; }
    if (!data) return;
    go('home');
    setOpen(true);
  };
  const close = () => { if (!busy) { setOpen(false); void forgetOutsideWallet(); } };
  const act = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await work(); } catch (err) { setError(problem(err)); } finally { setBusy(false); }
  };
  const added = (next: LinkedWallets) => {
    queryClient.setQueryData(key, next);
    toastSuccess(t('linkedWallets.sharedAdded', 'Wallet linked. It shares your balance now'));
    go('home');
  };

  const note = (row: LinkedWallet) => row.shared ? t('linkedWallets.shares', 'Shares this balance') : ({
    counting: t('linkedWallets.counting', 'Counting since {{date}}', { date: day(row.countsFrom) }),
    waiting: t('linkedWallets.waiting', 'Counts from {{date}}', { date: day(row.countsFrom) }),
    has_account: t('linkedWallets.hasAccount', 'Not counted. It has its own Riftn account'),
    copied: t('linkedWallets.copied', 'Not counted. These tokens are already in Riftn'),
    not_allowed: t('linkedWallets.notAllowed', 'Not counted'),
  })[row.state];
  const back = <Quiet label={t('coldWallet.back', 'Back')} disabled={busy} onPress={() => go('home')} />;

  let body: React.ReactNode = null;
  if (data && step === 'home') {
    const tier = getBadgeStanding(data.total, { scale }).tier;
    const art = badgeImage(tier);
    const full = data.wallets.length >= data.limit;
    body = (
      <>
        <View>
          <Text style={s.total}>{formatCount(balance)}</Text>
          <Text style={[s.muted, s.center]}>{t('linkedWallets.sharedTotal', 'Tokens, one balance for every linked wallet')}</Text>
        </View>
        <View>
          <Line name={t('linkedWallets.own', 'Your Riftn account')} note={t('linkedWallets.holds', 'Holds the balance')} amount={balance} />
          {data.wallets.map(row => (
            <View key={row.wallet} style={s.divided}>
              <Line name={shortAddress(row.wallet)} note={note(row)} amount={row.shared ? balance : row.tokens} off={!row.shared} onPress={() => { setPicked(row); go('unlink'); }} />
            </View>
          ))}
          <View style={[s.line, s.divided]}>
            <Text style={[s.body, s.grow]}>{t('linkedWallets.badge', 'Your badge')}</Text>
            <Text style={s.label}>{tier ? tierLabel(tier) : t('linkedWallets.noBadge', 'No badge yet')}</Text>
            {art ? <BadgeArtwork source={art} style={s.badge} contentFit="contain" /> : null}
          </View>
        </View>
        <Problem>{error}</Problem>
        {!full && !!data.coldWallet && (
          <KitButton variant="quiet" disabled={busy} label={t('linkedWallets.addCold', 'Add your cold wallet {{address}}', { address: shortAddress(data.coldWallet) })} onPress={() => { void act(async () => added(await LinkedWalletService.add({ coldWallet: true }))); }} />
        )}
        {!full && (
          <KitButton variant="quiet" disabled={busy} label={data.wallets.length ? t('linkedWallets.another', 'Link another wallet') : t('linkedWallets.first', 'Link a wallet')} onPress={() => go('link')} />
        )}
        <Small>{t('linkedWallets.sharedRules', 'Spend from any of them and it comes off this balance. Up to {{limit}} wallets, each on one profile.', { limit: data.limit })}</Small>
      </>
    );
  } else if (data && step === 'link') {
    body = (
      <>
        <Body>{t('linkedWallets.sharedIntro', 'Sign a free message to show the wallet is yours. Its Tokens join this account’s balance, and either can spend them.')}</Body>
        <OutsideWalletProof purpose="count" onProof={async proof => added(await LinkedWalletService.add(proof))} />
        <Small>{t('linkedWallets.privacy', 'Others see how many wallets you linked, never which ones.')}</Small>
        {back}
      </>
    );
  } else if (data && picked) {
    body = (
      <>
        <View style={s.box}><Text selectable style={s.mono}>{picked.wallet}</Text></View>
        <Body>{t('linkedWallets.sharedUnlink', 'It stops sharing right away, and the Tokens stay in this account. To use it on another profile you’ll wait {{days}} days.', { days: data.cooldownDays })}</Body>
        <Problem>{error}</Problem>
        <Danger label={t('coldWallet.unlink')} busy={busy} onPress={() => { void act(async () => { queryClient.setQueryData(key, await LinkedWalletService.remove(picked.wallet)); go('home'); }); }} />
        {back}
      </>
    );
  }

  return (
    <>
      <SettingsLinkRow
        icon="Wallet"
        label={t('linkedWallets.title', 'Linked wallets')}
        description={failed ? t('coldWallet.loadFailed', 'Couldn’t load this. Try again.')
          : data?.wallets.length ? t('linkedWallets.sharedRow', '{{amount}} Tokens, shared by your linked wallets', { amount: formatCount(balance) })
          : t('linkedWallets.sharedDesc', 'Share one Token balance with your other wallets.')}
        onPress={show}
      />
      <GlassModal visible={open} onClose={close} onBack={data && step !== 'home' ? () => go('home') : undefined} presentation="bottom" maxHeight="92%" scrollable dismissible={!busy}>
        <View style={s.sheet}>
          <Text accessibilityRole="header" style={s.title}>{
            step === 'link' ? t('linkedWallets.first', 'Link a wallet') : step === 'unlink' ? t('coldWallet.unlinkTitle', 'Unlink this wallet?') : t('linkedWallets.title', 'Linked wallets')
          }</Text>
          {body}
        </View>
      </GlassModal>
    </>
  );
}

const s = StyleSheet.create({
  sheet: { padding: 20, gap: 16 }, grow: { flex: 1, minWidth: 0 }, center: { textAlign: 'center' },
  title: { color: '#fff', fontSize: 18, lineHeight: 24, fontWeight: '700' }, total: { color: '#fff', fontSize: 34, lineHeight: 40, fontWeight: '700', textAlign: 'center' },
  body: { color: '#d4d4d8', fontSize: 14, lineHeight: 21 }, label: { color: '#fff', fontSize: 15, fontWeight: '500' },
  muted: { color: '#9b9ba3', fontSize: 12, lineHeight: 18 }, off: { opacity: 0.6 }, badge: { width: 20, height: 20 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 10 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.15)' },
  icon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.1)' },
  chevron: { width: 16 }, mono: { color: '#fff', fontFamily: 'monospace', fontSize: 12, lineHeight: 18 },
  box: {  },
});
