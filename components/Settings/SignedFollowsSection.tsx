/**
 * "Your follows, on chain" — Settings → Profile. Each follow is signed by the
 * wallet (through a device key it OKs once) and the daily list is stamped on
 * Base; this turns that on or off for this phone. Mirrors web's
 * SignedFollowsSetting; signing lives in libs/follow-graph, the EFP copy in
 * libs/efp.
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SettingsAnchor } from './SettingsAnchor';
import { Divider, SettingsToggleRow } from './SettingsPrimitives';
import { toastError, toastSuccess } from '../../libs/toast';
import { useProvider, useUser } from '../../context/AuthContext';
import { followSigningOn, turnOffFollowSigning, turnOnFollowSigning } from '../../libs/follow-graph';
import { efpState, turnOffEfp, turnOnEfp, type EfpState } from '../../libs/efp';

export default function SignedFollowsSection() {
  const { t } = useTranslation();
  const user = useUser();
  const { provider } = useProvider();
  const wallet = String(user?.address || '').toLowerCase();
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [efp, setEfp] = useState<EfpState | null>(null);
  const [efpBusy, setEfpBusy] = useState(false);

  useEffect(() => {
    if (wallet) followSigningOn(wallet).then(setOn).catch(() => {});
    if (wallet) efpState().then(setEfp).catch(() => {});
  }, [wallet]);

  const efpOn = efp?.status === 'on';
  const toggleEfp = async () => {
    if (!wallet || efpBusy) return;
    setEfpBusy(true);
    try {
      if (efpOn) {
        await turnOffEfp();
        toastSuccess(t('signedFollows.efpStopped'));
      } else {
        const result = await turnOnEfp(wallet);
        if (result === 'on') toastSuccess(t('signedFollows.efpDone'));
        else if (result === 'already-has-list') toastError(null, t('signedFollows.efpHasList'));
        else if (result === 'no-gas') toastError(null, t('signedFollows.efpNoGas'));
        else if (result === 'use-web') toastError(null, t('signedFollows.efpUseWeb'));
        else if (result !== 'unlock') toastError(null, t('signedFollows.efpFailed'));
      }
      setEfp(await efpState());
    } finally {
      setEfpBusy(false);
    }
  };

  const toggle = async () => {
    if (!wallet || busy) return;
    setBusy(true);
    try {
      if (on) {
        await turnOffFollowSigning(wallet);
        setOn(false);
        toastSuccess(t('signedFollows.turnedOff'));
      } else if (await turnOnFollowSigning(wallet, provider)) {
        setOn(true);
        toastSuccess(t('signedFollows.turnedOn'));
      } else {
        toastError(null, t('signedFollows.failed'));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsAnchor id="signed-follows">
      <SettingsToggleRow
        icon="Link2"
        label={t('signedFollows.title')}
        info={[t('signedFollows.description'), t('signedFollows.hiddenNote')]}
        value={on}
        busy={busy}
        onValueChange={() => void toggle()}
      />
      <Divider />
      <SettingsToggleRow
        icon="Users"
        label={t('signedFollows.efpOff')}
        info={t('signedFollows.efpNote')}
        description={efpOn ? t('signedFollows.efpOn', { count: efp?.synced ?? 0 }) : undefined}
        value={efpOn}
        busy={efpBusy}
        onValueChange={() => void toggleEfp()}
      />
    </SettingsAnchor>
  );
}
