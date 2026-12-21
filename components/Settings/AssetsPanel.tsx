/**
 * Assets panel — mirrors web's `AssetsSettings`
 * (dehubweb src/pages/app/SettingsPage.tsx): wallet address, DHB balance, gas
 * sponsorship, then the three ownership sections (Fractions, Usernames,
 * Offers) from the portfolio and username market.
 *
 * Active chain and Back up wallet live here too — web keeps the chain
 * selector in the settings header and Export under Privacy → Account Security
 * (`WalletRecoveryTools`); on mobile both are wallet concerns and this is the
 * wallet tab.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, Image, TouchableOpacity, Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import WhenOpened from '../ui/WhenOpened';
import ChainSwitchModal from './ChainSwitchModal';
import BackupWalletModal from './BackupWalletModal';
import ResetWalletModal from './ResetWalletModal';
import SwitchAccountModal from './SwitchAccountModal';
import CopyAddressSheet from '../Wallet/CopyAddressSheet';
import BadgeDelegationSection from './BadgeDelegationSection';
import SolanaWalletRow from './SolanaWalletRow';
import { useRtlRows, RTL_ALIGN, onwardChevron } from '../../libs/rtl-rows';
import { SettingsScrollView } from './SettingsAnchor';
import { SettingsSection, SettingsLinkRow, SettingsInfoRow, Divider } from './SettingsPrimitives';
import { fractionPostNumber } from '../../libs/fractionPostNumber';
import { livePositions, useFractionPortfolio } from '../../hooks/useFractionPortfolio';
import { useUsernameHoldings } from '../../hooks/useUsernameMarket';
import { useMyUsernameOffers } from '../../hooks/useUsernameOffers';
import { useUser, useProvider, useAuthActions, useAuthState } from '../../context/AuthContext';
import { toastSuccess, toastError, truncateAddress } from '../../libs';
import { ChainId } from '../../config/constants';
import { IS_APP_STORE_BUILD } from '../../config/storefront';
import { ScreenNames } from '../../navigation/ScreenNames';
import { DIGITAL_PURCHASES_ENABLED } from '../../config/storefront';
import { formatCompactNumber } from '../../libs/numbers.util';
import { dhbPosition } from '../../libs/dhb-position';
import { useAppTokens, useAppTokensEnabled } from '../../hooks/useAppTokens';
import { isChainAASupported } from '../../libs/wallet-core/smart-account';
import { forgetLocalWalletForIdentity } from '../../libs/identity-wallet';
import { getSupabaseUserId } from '../../services/auth/supabaseAuth.service';
import { useWalletBackupStatus } from '../../hooks/useWalletBackupStatus';
import { appLocale } from '../../libs/date.util';
import { AuthButton, AuthTextButton, authText } from '../auth/AuthControls';

const CHAIN_ICONS: Record<number, any> = {
  [ChainId.BASE_MAINNET]: require('../../assets/chains/base-icon.png'),
  [ChainId.BSC_MAINNET]: require('../../assets/chains/bnb-icon.png'),
};

const EmptyOwnership: React.FC<{ icon: any; label: string }> = ({ icon, label }) => (
  <View className="items-center justify-center py-8">
    <Icon name={icon} size={36} color="#4b5563" />
    <Text className="text-theme-neutrals-500 text-sm mt-3">{label}</Text>
  </View>
);

function OwnershipList({ query, rows, empty, unavailable = false }: {
  query: { isError: boolean; refetch: () => void };
  rows: { key: string; label: string }[] | undefined;
  empty: React.ReactNode;
  unavailable?: boolean;
}) {
  const { t } = useTranslation();
  const [limit, setLimit] = useState(5);
  if (unavailable) return <Text style={authText.body}>{t('postInfo.unavailable')}</Text>;
  if (query.isError) return (
    <View className="p-4">
      <Text style={authText.body}>{t('common.somethingWentWrong')}</Text>
      <AuthTextButton label={t('common.retry')} onPress={() => query.refetch()} />
    </View>
  );
  if (!rows) return <Text style={authText.body}>{t('common.loading')}</Text>;
  if (!rows.length) return <>{empty}</>;
  return (
    <View className="p-4" style={{ gap: 8 }}>
      {rows.slice(0, limit).map(row => <Text style={authText.body} key={row.key}>{row.label}</Text>)}
      {rows.length > limit && (
        <AuthTextButton label={t('common.loadMore')} onPress={() => setLimit(n => n + 10)} />
      )}
    </View>
  );
}

/**
 * Gentle nudge for a wallet whose 12 words were never saved. When it shows is
 * decided by shouldRemind (wallet-core/backup-status), shared with web.
 */
const BackupReminderBanner: React.FC<{ onBackUp: () => void; onDismiss: () => void }> = ({
  onBackUp,
  onDismiss,
}) => {
  const { t } = useTranslation();
  return (
    <View className="mx-4 mt-4 p-4 rounded-xl bg-theme-neutrals-800 border border-theme-neutrals-700">
      <Text style={authText.body}>{t('walletBackup.backupDescription')}</Text>
      <View className="flex-row items-center mt-3" style={{ gap: 12 }}>
        <AuthButton variant="primary" size="compact" icon="shield-checkmark-outline" label={t('walletBackup.backUp')} onPress={onBackUp} />
        <AuthTextButton label={t('walletBackup.notNow')} onPress={onDismiss} />
      </View>
    </View>
  );
};

const AssetsPanel: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { t } = useTranslation();
  const rtl = useRtlRows();
  const user = useUser();
  const { chainId, authMethod } = useProvider();
  const { signOut } = useAuthActions();
  const [chainModalVisible, setChainModalVisible] = useState(false);
  const [exportPkVisible, setExportPkVisible] = useState(false);
  const [switchAccountVisible, setSwitchAccountVisible] = useState(false);
  const [resettingLink, setResettingLink] = useState(false);

  const address = (user?.walletAddress || user?.address || '') as string;
  const { isSignedIn, needsUsername, isLoading } = useAuthState();
  const showOwnership = isSignedIn && !isLoading && !needsUsername && !IS_APP_STORE_BUILD;
  // A saved profile switch must not reuse another account's ownership rows.
  const owner = (user?.address || address).toLowerCase();
  const portfolio = useFractionPortfolio(address, { enabled: showOwnership });
  const holdings = useUsernameHoldings(showOwnership && !!owner, owner);
  const offers = useMyUsernameOffers(showOwnership && !!owner, owner);
  const isImported = authMethod === 'local';
  const backup = useWalletBackupStatus(authMethod === 'local');
  // Formatting a date with options is slow on Hermes; do it when the date or
  // the app language changes, not on every render.
  const backedUpAt = backup.status?.backedUpAt;
  const dateLocale = appLocale();
  const backedUpDate = useMemo(
    () =>
      backedUpAt
        ? new Date(backedUpAt).toLocaleDateString(dateLocale, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          })
        : null,
    [backedUpAt, dateLocale],
  );
  // Gas is sponsored for any local wallet on a chain with Safe/Pimlico support (Base, BNB) --
  // "local" alone (used for the "Imported" label) no longer implies self-paid gas.
  const gasSponsored = authMethod === 'local' && isChainAASupported(chainId ?? ChainId.BASE_MAINNET);
  // Was `tokenBalances.DHB`, the liquid half only — and most DHB is staked, so
  // a staker saw a fraction of what they hold. This is the whole position.
  const legacyDhb = dhbPosition(user, user?.tokenBalances?.DHB ?? 0);
  // With app tokens on, the Wallet shows the in-app balance plus in-app staked
  // (tips land there, not on chain), so this row reads the same (Requests 378b4de2).
  const appTokensOn = useAppTokensEnabled();
  const { data: appTokens } = useAppTokens(appTokensOn);
  const dhbBalance = appTokensOn
    ? Number(appTokens?.balance ?? 0) + Number(appTokens?.staked ?? 0)
    : legacyDhb;

  const chainLabel =
    chainId === ChainId.BASE_MAINNET
      ? 'Base'
      : chainId === ChainId.BSC_MAINNET
        ? 'BNB'
        : t("copy.f68ce866a5b4", { defaultValue: "Chain {{value1}}", value1: chainId ?? 'N/A' });

  /**
   * The wallet is payable on two address spaces, so this row asks which one
   * instead of silently handing over the EVM address — a Solana deposit sent to
   * an `0x…` address is unrecoverable.
   */
  const [copyAddressVisible, setCopyAddressVisible] = useState(false);
  const [resetWalletVisible, setResetWalletVisible] = useState(false);

  /**
   * Fixes the case where THIS PHONE resolves Google/email sign-in to the
   * wrong account: resolveEvmWalletForIdentity checks this device's local
   * identity->address cache BEFORE ever asking Supabase, so a wallet that
   * was created/tested on this phone before it was linked to Supabase
   * permanently shadows the real, Supabase-linked account (which the
   * website always resolves correctly, since it has no such local
   * shortcut). Clearing the cache and signing out makes the next Google/
   * email sign-in fall through to Supabase's record — same one the website
   * uses — instead of trusting this device's stale memory.
   */
  const handleResetDeviceLink = useCallback(async () => {
    if (resettingLink) return;
    const supabaseUserId = await getSupabaseUserId();
    if (!supabaseUserId) {
      toastError(null, t('settings.notSignedInGoogleEmail'));
      return;
    }
    Alert.alert(
      t('settings.resetDeviceLinkTitle'),
      t('settings.resetDeviceLinkBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('settings.resetAndSignOut'),
          style: 'destructive',
          onPress: async () => {
            setResettingLink(true);
            try {
              await forgetLocalWalletForIdentity(supabaseUserId);
              await signOut();
              toastSuccess(t('settings.deviceLinkReset'));
            } catch (e) {
              console.error('[AssetsPanel] resetDeviceLink error', e);
              toastError(e, t('settings.deviceLinkResetFailed'));
            } finally {
              setResettingLink(false);
            }
          },
        },
      ]
    );
  }, [resettingLink, signOut, t]);

  return (
    <SettingsScrollView className="flex-1" contentContainerStyle={{ paddingBottom: 40 }}>
      {backup.remind && (
        <BackupReminderBanner onBackUp={() => setExportPkVisible(true)} onDismiss={backup.dismiss} />
      )}
      <SettingsSection label={t('settings.assets')} icon="Wallet" className="mt-4" anchor="assets">
        <TouchableOpacity onPress={() => setCopyAddressVisible(true)} disabled={!address} activeOpacity={0.7}>
          <View className={`px-4 py-2 ${rtl ? 'flex-row-reverse' : 'flex-row'} items-center ${address ? '' : 'opacity-40'}`}>
            <View className={`${rtl ? 'ml-3' : 'mr-3'} w-5 h-5 items-center justify-center`}>
              <Icon name="Wallet" size={20} color="#8B8D90" />
            </View>
            <Text className="flex-1 text-white text-sm font-mono" style={rtl ? RTL_ALIGN : undefined}>
              {address ? truncateAddress(address, 8, 6) : t('settings.notConnected')}
            </Text>
            <Icon name="Copy" size={18} color="#6b7280" />
          </View>
        </TouchableOpacity>
        <Divider />
        {/* Where Solana money arrives, as on web: a Solana tip or unlock goes
            straight to this address. */}
        <SolanaWalletRow />
        <Divider />
        <SettingsLinkRow
          icon="Coins"
          label={t('settings.tokenBalanceAmount', { amount: formatCompactNumber(dhbBalance) })}
          description={t('settings.dhbBalanceIncludesStaked')}
          onPress={() => navigation.navigate(ScreenNames.Dpay, { initialTab: "wallet" })}
        />
        <Divider />
        <TouchableOpacity
          onPress={() => setChainModalVisible(true)}
          activeOpacity={0.7}
          className={`px-4 py-2 ${rtl ? 'flex-row-reverse' : 'flex-row'} items-center`}
        >
          <View className={`${rtl ? 'ml-3' : 'mr-3'} w-5 h-5 items-center justify-center`}>
            {chainId && CHAIN_ICONS[chainId] ? (
              <Image source={CHAIN_ICONS[chainId]} className="w-5 h-5 rounded-full" />
            ) : (
              <Icon name="Link" size={20} color="#8B8D90" />
            )}
          </View>
          <View className={rtl ? 'flex-1 ml-2' : 'flex-1 mr-2'}>
            <Text className="text-white text-base leading-5 font-medium">{t('settings.activeChain')}</Text>
            <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5" style={rtl ? RTL_ALIGN : undefined}>{chainLabel}</Text>
          </View>
          <Icon name={onwardChevron(rtl)} size={18} color="#6b7280" />
        </TouchableOpacity>
        <Divider />
        <SettingsInfoRow
          icon="Fuel"
          label={t('settings.gasSponsorship')}
          description={gasSponsored ? t('settings.gasSponsoredDesc') : t('settings.gasImportedDesc')}
          right={
            <View
              className={`px-2.5 py-1 rounded-full ${gasSponsored ? 'bg-white/15' : 'bg-theme-neutrals-700/40'}`}
            >
              <Text
                className={`text-[10px] font-semibold ${gasSponsored ? 'text-white/80' : 'text-theme-neutrals-400'}`}
              >
                {gasSponsored ? t('settings.gasActive') : t('settings.gasOff')}
              </Text>
            </View>
          }
        />
        <Divider />
        <SettingsLinkRow
          icon="KeyRound"
          label={t('walletBackup.title')}
          description={
            backedUpDate
              ? t('walletBackup.backedUpOn', { date: backedUpDate })
              : t('walletBackup.backupDescription')
          }
          dot={!!backup.status && !backup.status.backedUpAt}
          onPress={() => setExportPkVisible(true)}
        />
        <Divider />
        <SettingsLinkRow
          icon="RefreshCw"
          label={t('resetWallet.title', { defaultValue: 'Reset wallet' })}
          description={t('resetWallet.rowDesc', { defaultValue: 'Lost your wallet, or someone else has its key? Move your account to a new wallet. Your username, posts and followers come with you.' })}
          onPress={() => setResetWalletVisible(true)}
        />
        {isImported && (
          <>
            <Divider />
            <SettingsLinkRow
              icon="RefreshCw"
              label={t('settings.resetDeviceLink')}
              description={t('settings.resetDeviceLinkDesc')}
              disabled={resettingLink}
              onPress={handleResetDeviceLink}
            />
            <Divider />
            <SettingsLinkRow
              icon="SwitchAccounts"
              label={t('settings.switchAccount')}
              description={t('settings.switchAccountDesc')}
              onPress={() => setSwitchAccountVisible(true)}
            />
          </>
        )}
        {/* Tip and PPV earnings: not in the App Store build (config/storefront). */}
        {DIGITAL_PURCHASES_ENABLED && (
          <>
            <Divider />
            <SettingsLinkRow
              icon="TrendingUp"
              label={t('settings.earnings')}
              description={t('settings.earningsDesc')}
              onPress={() => navigation.navigate(ScreenNames.Earnings)}
            />
          </>
        )}
      </SettingsSection>

      {/* A badge is bought with tokens, so lending one belongs with the rest of
          what DHB buys rather than off in Profile. */}
      {/* On iPhone too: badges come from in-app tokens. */}
      <BadgeDelegationSection />

      {/* Fractions, usernames and offers are bought and sold on the web,
          not in the App Store build (3.1.1). */}
      {showOwnership && (
        <>
          <SettingsSection label={t('settings.fractionsOwn')} icon="ChartPie" anchor="fractions">
            <OwnershipList
              query={portfolio}
              unavailable={!address}
              rows={portfolio.data && livePositions(portfolio.data).map(position => ({
                key: `${position.chainId}:${position.tokenId}`,
                label: [
                  position.title?.trim() || t('fractions.postNumber', { id: position.tokenId }),
                  fractionPostNumber(position.title, position.tokenId),
                  `${position.balance} (${Number(position.percentage.toFixed(1))}%)`,
                ].filter(Boolean).join(' · '),
              }))}
              empty={<EmptyOwnership icon="ChartPie" label={t('settings.noFractions')} />}
            />
          </SettingsSection>

          <SettingsSection label={t('settings.usernamesOwn')} icon="AtSign" anchor="owned-usernames">
            <OwnershipList
              query={holdings}
              unavailable={!owner}
              rows={holdings.data?.map(holding => ({
                key: holding.username,
                label: `@${holding.username}`,
              }))}
              empty={<EmptyOwnership icon="AtSign" label={t('settings.noUsernames')} />}
            />
          </SettingsSection>

          <SettingsSection label={t('settings.offersMade')} icon="Handshake" anchor="offers-made">
            <OwnershipList
              query={offers}
              unavailable={!owner}
              rows={offers.data?.outgoing.map(offer => ({
                key: offer.id,
                label: `@${offer.username} · ${t(`usernames.offerStatus.${offer.status}`)}`,
              }))}
              empty={<EmptyOwnership icon="Handshake" label={t('settings.noOffers')} />}
            />
          </SettingsSection>
        </>
      )}

      {/* Five sheets that are nearly always closed: none is mounted until the
          first time it is opened. */}
      <WhenOpened open={chainModalVisible}>
        {() => (
          <ChainSwitchModal
            visible={chainModalVisible}
            onClose={() => setChainModalVisible(false)}
          />
        )}
      </WhenOpened>
      <WhenOpened open={exportPkVisible}>
        {() => (
          <BackupWalletModal
            visible={exportPkVisible}
            onClose={() => setExportPkVisible(false)}
            onBackedUp={backup.markLocal}
          />
        )}
      </WhenOpened>
      <WhenOpened open={resetWalletVisible}>
        {() => (
          <ResetWalletModal
            visible={resetWalletVisible}
            onClose={() => setResetWalletVisible(false)}
            // The account's own address: the API refuses to move any other one.
            currentAddress={(user?.address || address) as string}
          />
        )}
      </WhenOpened>
      <WhenOpened open={switchAccountVisible}>
        {() => (
          <SwitchAccountModal
            visible={switchAccountVisible}
            onClose={() => setSwitchAccountVisible(false)}
            currentAddress={address}
          />
        )}
      </WhenOpened>
      <WhenOpened open={copyAddressVisible}>
        {() => (
          <CopyAddressSheet
            visible={copyAddressVisible}
            onClose={() => setCopyAddressVisible(false)}
            evmAddress={address}
          />
        )}
      </WhenOpened>
    </SettingsScrollView>
  );
};

export default AssetsPanel;
