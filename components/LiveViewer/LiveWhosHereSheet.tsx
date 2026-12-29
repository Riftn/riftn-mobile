/**
 * "Who's here": the live room's people, in one sheet.
 *
 * Opened from the faces pill under the header. Four lists, best first:
 *   Host          who started the stream, and when
 *   Top tippers   confirmed DHB sent to this stream, summed per person
 *   Most active   chat lines since the stream went on air
 *   Here now      who is watching, newest first
 *
 * Canvas themes draw each list as a glass bento. System has no boxes (the
 * full-immersive rule): the lists sit full width between hairlines.
 */
import React, { memo, useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { I18nManager, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import Avatar from "../common/Avatar";
import { DhbCoin } from "../common/DhbCoin";
import { getAvatarUrl } from "../../libs/misc";
import { formatCompactNumber } from "../../libs/numbers.util";
import { useAppTheme } from "../../context/ThemeContext";
import type { LiveAudience, LiveAudienceAccount } from "../../services/live.service";
import { liveAccent } from "./liveAccent";
import { personName } from "../../libs/person-name";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { formatRelativeFromNow } from "../../libs/date.util";

const TEXT = "#F4F4F5";
const MUTED = "#9A9AA2";
const LINE = "rgba(255,255,255,0.10)";

interface Props {
  visible: boolean;
  onClose: () => void;
  onOpenProfile: (identifier: string) => void;
  audience: LiveAudience | undefined;
  /** How many of the people here are listed. */
  limit?: number;
  /** A stage's host can bring a listener up from the list. */
  action?: (account: LiveAudienceAccount) => React.ReactNode;
  /** A stage: who set a reminder and is not in yet. */
  going?: LiveAudienceAccount[];
}

export const audienceName = (a: LiveAudienceAccount) =>
  personName(a);

const Row: React.FC<{
  account: LiveAudienceAccount;
  meta: React.ReactNode;
  right?: React.ReactNode;
  large?: boolean;
  onOpen: (identifier: string) => void;
  divider: boolean;
}> = ({ account, meta, right, large, onOpen, divider }) => {
  const identifier = account.username?.trim().replace(/^@+/, "") || account.address?.trim();
  return (
    <Pressable
      onPress={() => { if (identifier) onOpen(identifier); }}
      disabled={!identifier}
      accessibilityRole="button"
      accessibilityLabel={audienceName(account)}
      accessibilityState={{ disabled: !identifier }}
      style={({ pressed }) => [
        styles.row,
        divider && styles.rowDivider,
        pressed && styles.pressedRow,
        !identifier && styles.disabledRow,
      ]}
    >
      <Avatar uri={getAvatarUrl(account.avatarImageUrl) || undefined} size={large ? 36 : 32} name={audienceName(account)} />
      <View style={styles.rowText}>
        <Text style={styles.name} numberOfLines={1}>{audienceName(account)}</Text>
        <View style={styles.metaRow}>{meta}</View>
      </View>
      {right}
    </Pressable>
  );
};

/**
 * Everything inside the sheet. A component of its own so the lists (up to 41
 * rows, most with a "5 minutes ago" worked out) are only built while the sheet
 * is on screen: the player re-renders on every chat line, and with this inline
 * the closed sheet rebuilt all of it each time.
 */
function WhosHereBody({ audience, onOpen, onClose, limit = 30, action, going }: Pick<Props, "limit" | "action" | "going"> & {
  onClose: () => void;
  audience: LiveAudience | undefined;
  onOpen: (identifier: string) => void;
}) {
  const { t } = useTranslation();
  const { left, right } = useSafeAreaInsets();
  const start = I18nManager.isRTL ? right : left;
  const end = I18nManager.isRTL ? left : right;
  const { theme, accent } = useAppTheme();
  const tint = liveAccent(theme, accent);

  const section = (label: string, children: React.ReactNode) => (
    <View style={styles.flat}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );

  const host = audience?.host;
  const startedAt = host?.startedAt ? new Date(host.startedAt) : null;
  const tippers = audience?.topTippers ?? [];
  const active = audience?.mostActive ?? [];
  const here = audience?.here ?? [];

  return (
    <>
      <View style={styles.grabWrap}>
        <View style={styles.grab} />
      </View>
      <View style={styles.body} testID="live-whos-here-sheet">
        <View style={[styles.head, { paddingStart: start + 16, paddingEnd: end + 6 }]}>
          <Text style={styles.title}>{t("liveViewer.whosHere")}</Text>
          <View
            accessible
            accessibilityLabel={t("liveViewer.watchingCount", { count: audience?.watching ?? 0, formatted: formatCompactNumber(audience?.watching ?? 0) }) as string}
            style={styles.watching}
          >
            <Icon name="Eye" size={14} color={MUTED} />
            <Text style={styles.watchingText}>
              {formatCompactNumber(audience?.watching ?? 0)}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.close", { defaultValue: "Close" })}
            onPress={onClose}
            style={styles.close}
          >
            <Icon name="X" size={20} color={TEXT} />
          </Pressable>
        </View>

        {host
          ? section(
              t("liveViewer.host"),
              <Row
                account={host}
                large
                onOpen={onOpen}
                divider={false}
                meta={
                  startedAt ? (
                    <Text style={styles.meta}>
                      {t("liveViewer.startedAgo", { time: formatRelativeFromNow(startedAt) })}
                    </Text>
                  ) : null
                }
              />,
            )
          : null}

        {tippers.length
          ? section(
              t("liveViewer.topTippers"),
              tippers.slice(0, 5).map((p, i) => (
                <Row
                  key={p.address}
                  account={p}
                  onOpen={onOpen}
                  divider={i > 0}
                  meta={
                    <>
                      <DhbCoin size={11} />
                      <Text style={styles.meta}>{formatCompactNumber(p.total)}</Text>
                    </>
                  }
                  right={i === 0 ? <Icon name="Crown" size={16} color={tint} /> : null}
                />
              )),
            )
          : null}

        {active.length
          ? section(
              t("liveViewer.mostActive"),
              active.slice(0, 5).map((p, i) => (
                <Row
                  key={p.address}
                  account={p}
                  onOpen={onOpen}
                  divider={i > 0}
                  meta={
                    <>
                      <Icon name="MessageCircle" size={11} color={MUTED} />
                      <Text style={styles.meta}>{formatCompactNumber(p.messages)}</Text>
                    </>
                  }
                />
              )),
            )
          : null}

        {section(
          t("liveViewer.hereNow"),
          here.length ? (
            here.slice(0, limit).map((p, i) => (
              <Row
                key={p.address}
                account={p}
                right={action?.(p)}
                onOpen={onOpen}
                divider={i > 0}
                meta={
                  <Text style={styles.meta}>
                    {t("liveViewer.joined")} {formatRelativeFromNow(p.joinedAt)}
                  </Text>
                }
              />
            ))
          ) : audience ? (
            <Text style={styles.empty}>{t("liveViewer.nobodyYet")}</Text>
          ) : (
            <PageContentSkeleton section count={4} style={{ paddingHorizontal: 0 }} />
          ),
        )}

        {going?.length
          ? section(
              t("stories.do.going", { defaultValue: "Going" }),
              going.map((p, i) => <Row key={p.address} account={p} onOpen={onOpen} divider={i > 0} meta={null} />),
            )
          : null}
      </View>
    </>
  );
}

function LiveWhosHereSheetComponent({ visible, onClose, onOpenProfile, audience, limit, action, going }: Props) {
  const pendingProfile = useRef<string | null>(null);
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishDismiss = useCallback(() => {
    if (dismissTimer.current) clearTimeout(dismissTimer.current);
    dismissTimer.current = null;
    const identifier = pendingProfile.current;
    pendingProfile.current = null;
    if (identifier) onOpenProfile(identifier);
  }, [onOpenProfile]);
  useEffect(() => () => {
    if (dismissTimer.current) clearTimeout(dismissTimer.current);
    pendingProfile.current = null;
  }, []);

  const open = useCallback((identifier: string) => {
    if (pendingProfile.current) return;
    pendingProfile.current = identifier;
    onClose();
    // iOS reports when its native window has gone. Android slides out in JS
    // and does not emit onDismiss, so keep the same delay as other glass sheets.
    dismissTimer.current = setTimeout(finishDismiss, Platform.OS === "ios" ? 800 : 250);
  }, [onClose, finishDismiss]);

  return (
    <GlassModal visible={visible} onClose={onClose} onDismiss={finishDismiss} presentation="bottom" scrollable dragFromContent maxHeight="82%" blurIntensity={50}>
      <WhosHereBody audience={audience} onOpen={open} onClose={onClose} limit={limit} action={action} going={going} />
    </GlassModal>
  );
}

const styles = StyleSheet.create({
  grabWrap: { alignItems: "center", paddingTop: 10, paddingBottom: 2 },
  grab: { width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.22)" },
  body: { paddingBottom: 18 },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: 0.7 },
  title: { flex: 1, color: TEXT, fontSize: 18, fontWeight: "700" },
  watching: { maxWidth: "50%", flexDirection: "row", alignItems: "center", gap: 5 },
  watchingText: { flexShrink: 1, color: MUTED, fontSize: 13, fontWeight: "600" },
  flat: { paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.16)" },
  label: { color: MUTED, fontSize: 12, fontWeight: "800", marginBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 7 },
  pressedRow: { backgroundColor: LINE },
  disabledRow: { opacity: 0.6 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: LINE },
  rowText: { flex: 1, minWidth: 0 },
  name: { color: TEXT, fontSize: 14, fontWeight: "700" },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 1 },
  meta: { color: MUTED, fontSize: 12 },
  empty: { color: MUTED, fontSize: 13, paddingVertical: 8 },
});

export default memo(LiveWhosHereSheetComponent);
