/** Make an ad: add a picture, add a link, choose a budget, pay. */
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useUser } from "../../context/AuthContext";
import { useAbTestsReady, useAdAccount, useCreateCampaign, useCreateCreative, useEnsureAdAccount, useUpdateCampaign, useUpdateCreative, type AdCampaign, type AdCreative } from "../../hooks/useAds";
import { AD_CPM_USD, adLink, spreadBudget, viewsFor } from "../../libs/adPlan";
import { SMALL_SIDE, shapeOf } from "../../libs/adShapes";
import { DAILY_BUDGETS, RUN_DAYS, TOKENS_PER_USD, postAd, stillOwed, type AdArt, type PostAd } from "../../libs/adsManager";
import { appLocale } from "../../libs/date.util";
import { SHARE_ORIGIN } from "../../libs/dehub-links";
import { formatCount } from "../../libs/format-count";
import { buildFeedImageUrls, getVideoUrl } from "../../libs/misc";
import { toastInfo, toastSuccess } from "../../libs/toast";
import { getMyPosts } from "../../services/user.service";
import SponsoredAdCard from "../Advertising/SponsoredAdCard";
import { TokenAmount } from "../common/TokenAmount";
import { KitButton, PageEmpty, useKitColors } from "../page/PageKit";
import Icon from "../ui/Icon";
import { AdPay } from "./AdPay";
import { AdSizes } from "./AdSizes";
import { AdChoice, AdError, AdField, AdPicture, AdSheet, AdSwitchRow, adStyles } from "./AdsParts";
import { useAdPicture } from "./useAdPicture";

const DAY = 86_400_000;
const money = (usd: number) => `$${Number(usd.toFixed(2))}`;

export interface PromoteDraft { campaign: AdCampaign; creative?: AdCreative }
type Step = "start" | "build" | "pay";

interface Props {
  visible: boolean;
  onClose: () => void;
  /** An ad that was started before, to carry on with. */
  draft?: PromoteDraft;
  /** A whole budget picked on Advertise. */
  budget?: number;
}

export function PromoteSheet({ visible, onClose, draft, budget }: Props) {
  // A fresh ad each time it opens, but the last one stays drawn while it slides away.
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<Step>("start");
  const leaving = useRef<(() => void) | null>(null);
  const { t } = useTranslation();
  const resuming = !!draft?.creative;
  useEffect(() => { if (visible) { setRound((value) => value + 1); setStep(resuming ? "build" : "start"); } }, [visible, resuming]);
  return (
    <AdSheet visible={visible} onClose={() => { leaving.current?.(); onClose(); }} locked={busy}
      title={step === "pay" ? t("ads.payTitle") : t("ads.newAd")}
      subtitle={step === "pay" ? t("ads.payHint") : step === "build" ? t("ads.buildHint", { amount: `$${AD_CPM_USD}` }) : t("ads.startHint")}>
      {round ? <Promote key={round} draft={draft} budget={budget} leaving={leaving} onClose={onClose} onBusy={setBusy} onStep={setStep} /> : null}
    </AdSheet>
  );
}

function Promote({ draft, budget, leaving, onClose, onBusy, onStep }: Omit<Props, "visible"> & {
  /** What to do when the sheet is closed half way. */
  leaving: React.MutableRefObject<(() => void) | null>;
  onBusy: (busy: boolean) => void;
  onStep: (step: Step) => void;
}) {
  const { t } = useTranslation();
  const c = useKitColors();
  const user = useUser();
  const wallet = user?.walletAddress || user?.address;
  const planned = budget ? spreadBudget(budget) : null;
  const runs = draft?.campaign.end_at ? Math.max(1, Math.round((Date.parse(draft.campaign.end_at) - Date.parse(draft.campaign.start_at)) / DAY)) : null;
  const [art, setArt] = useState<AdArt | null>(draft?.creative ? pickArt(draft.creative) : null);
  const [post, setPost] = useState(false);
  const [words, setWords] = useState(draft?.creative?.headline ?? "");
  const [link, setLink] = useState(draft?.creative?.cta_url ?? (user?.username ? `${SHARE_ORIGIN}/${user.username}` : ""));
  const [daily, setDaily] = useState(planned?.daily ?? (draft ? Number(draft.campaign.daily_budget_usd) : 10));
  const [days, setDays] = useState(planned?.days ?? runs ?? 7);
  const [testing, setTesting] = useState(draft?.campaign.ab_test ?? false);
  const [other, setOther] = useState<{ headline: string; art: AdArt | null }>({ headline: "", art: null });
  const [tried, setTried] = useState(false);
  const [owed, setOwed] = useState(0);

  const posts = useQuery({ queryKey: ["ads", "my-posts", wallet], queryFn: () => getMyPosts({ page: 0, unit: 30 }), enabled: !!wallet && !art });
  const account = useAdAccount();
  const abReady = useAbTestsReady();
  const ensureAccount = useEnsureAdAccount();
  const createCampaign = useCreateCampaign(true);
  const createCreative = useCreateCreative();
  const updateCampaign = useUpdateCampaign();
  const updateCreative = useUpdateCreative();

  const total = Math.round(daily * days * 100) / 100;
  const address = adLink(link);
  const versionB = other.art ?? art;
  const button = post ? t("ads.seePost") : draft?.creative?.cta_label || t("ads.learnMore");
  const missing = {
    link: address === null ? t("ads.needLink") : address === false ? t("ads.badLink") : "",
    words: art?.kind === "text" && !words.trim() ? t("ads.needWords") : "",
    other: testing && !(other.art || (other.headline.trim() && other.headline.trim() !== words.trim())) ? t("ads.needOther") : "",
  };

  // The ad is saved the moment it has a picture. Saves run one after the other,
  // and a retry carries on with what is there, so there is never a second ad.
  const made = useRef<{ campaign?: string; a?: string; b?: string }>({ campaign: draft?.campaign.id, a: draft?.creative?.id });
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const save = (next: AdArt, seen = { link, headline: words, post }) => {
    const run = async () => {
      const cta_url = adLink(seen.link) || null;
      const headline = seen.headline.trim();
      const date = new Date().toLocaleDateString(appLocale(), { day: "numeric", month: "short" });
      const plan = {
        name: headline || draft?.campaign.name || t("ads.adFrom", { date }),
        daily_budget_usd: daily, total_budget_usd: total, cta_url, targeting: draft?.campaign.targeting ?? {},
        end_at: new Date(Date.now() + days * DAY).toISOString(), ...(abReady ? { ab_test: testing } : {}),
      };
      const ad = { ...next, headline, cta_url, cta_label: seen.post ? t("ads.seePost") : button };
      const now = made.current;
      if (now.campaign) await updateCampaign.mutateAsync({ id: now.campaign, start_at: new Date().toISOString(), ...plan });
      else {
        await ensureAccount.mutateAsync(undefined);
        now.campaign = (await createCampaign.mutateAsync({ ...plan, objective: "engagement", status: "draft", frequency_cap: 4 })).id;
      }
      if (now.a) await updateCreative.mutateAsync({ id: now.a, ...ad });
      else now.a = (await createCreative.mutateAsync({ ...ad, campaign_id: now.campaign })).id;
      return now.campaign;
    };
    const turn = queue.current.then(run, run);
    queue.current = turn.catch(() => undefined);
    return turn;
  };
  const place = (next: AdArt, seen?: { link: string; headline: string; post: boolean }) => {
    setArt(next);
    onStep("build");
    // Saving says what went wrong itself, and Launch tries again.
    void save(next, seen).catch(() => undefined);
  };

  const main = useAdPicture((next) => { setPost(false); place(next, { link, headline: words, post: false }); });
  const second = useAdPicture((next) => setOther((now) => ({ ...now, art: next })));

  const choose = ({ id, ad: { headline, ...picture } }: { id: string; ad: PostAd }) => {
    const seen = { link: `${SHARE_ORIGIN}/app/post/${id}`, headline, post: true };
    setWords(headline);
    setLink(seen.link);
    setPost(true);
    place(picture, seen);
    if (picture.kind === "image") void main.adopt(picture.media_url);
  };

  const launch = useMutation({
    mutationFn: async (next: AdArt) => {
      const campaign = await save(next);
      if (testing) {
        const b = { ...versionB!, headline: other.headline.trim() || words.trim(), cta_url: address || null, cta_label: button };
        if (made.current.b) await updateCreative.mutateAsync({ id: made.current.b, ...b });
        else made.current.b = (await createCreative.mutateAsync({ ...b, campaign_id: campaign })).id;
      }
      const balance = Number((await account.refetch()).data?.balance_usd ?? 0);
      if (balance < total) return stillOwed({ total_budget_usd: total, spent_usd: 0 }, balance);
      await updateCampaign.mutateAsync({ id: campaign, status: "pending_review" });
      return 0;
    },
    onSuccess: (usd) => {
      if (!usd) return done();
      setOwed(usd);
      onStep("pay");
    },
    // Each step says what went wrong itself.
    onError: () => undefined,
  });
  const launching = launch.isPending;
  const busy = launching || main.uploading || second.uploading;
  useEffect(() => { onBusy(busy); }, [busy, onBusy]);

  const later = () => { toastInfo(t("ads.keptDraft")); };
  const done = () => { toastSuccess(t("ads.launched")); onClose(); };
  const paid = () => updateCampaign.mutate({ id: made.current.campaign!, status: "pending_review" }, { onSuccess: done });
  leaving.current = !art ? null : owed ? later : () => { void save(art).catch(() => undefined); later(); };

  if (owed) return <AdPay need={owed} onBusy={onBusy} onPaid={paid} onLater={() => { later(); onClose(); }} />;

  if (!art) {
    const mine = (posts.data?.result ?? []).filter((item: any) => !item.isHidden && !item.is_ppv && !item.is_locked).map((item: any) => ({
      id: String(item.tokenId),
      ad: postAd(item, buildFeedImageUrls(item.imageUrl ? [item.imageUrl] : item.imageUrls, 360)[0], getVideoUrl(item.tokenId)),
    })).filter(({ ad }: { ad: PostAd }) => ad.headline || ad.media_url);
    return (
      <View style={adStyles.form}>
        <Pressable accessibilityRole="button" disabled={busy} onPress={main.pick}>
          <View style={[styles.drop, { borderRadius: c.isMinimal ? 0 : 12, borderColor: "rgba(255,255,255,0.32)", backgroundColor: c.chipBg }]}>
            {main.uploading ? <ActivityIndicator color="#FFFFFF" /> : <Icon name="ImagePlus" size={24} color="#FFFFFF" />}
            <Text style={adStyles.strong}>{main.uploading ? t("ads.uploading") : t("ads.addArt")}</Text>
          </View>
        </Pressable>
        <AdSizes />
        <Text style={adStyles.muted}>{t("ads.sizesHint")}</Text>
        <Text style={adStyles.strong}>{t("ads.orPost")}</Text>
        {posts.isLoading ? <PageContentSkeleton section shape="tiles" count={4} style={{ paddingHorizontal: 0, paddingVertical: 8 }} /> : !mine.length ? (
          <PageEmpty icon="ads" title={posts.isError ? t("ads.postsFailed") : t("ads.noPosts")}
            action={posts.isError ? <KitButton label={t("common.retry")} onPress={() => void posts.refetch()} /> : undefined} />
        ) : (
          <View style={styles.posts}>
            {mine.map((item: { id: string; ad: PostAd }) => (
              <Pressable key={item.id} accessibilityRole="button" disabled={busy} style={styles.post} onPress={() => choose(item)}>
                <AdPicture creative={item.ad} wide />
                <Text numberOfLines={2} style={[adStyles.muted, { marginTop: 6 }]}>{item.ad.headline || t("ads.untitledPost")}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    );
  }

  const small = art.kind === "image" && !!art.width && !!art.height && Math.min(art.width, art.height) < SMALL_SIDE;
  const stopped = tried && (missing.link || missing.words || missing.other);
  return (
    <View style={adStyles.form}>
      <View pointerEvents="none">
        <SponsoredAdCard ad={{
          serveId: "preview", token: "", campaignId: "", creativeId: "", kind: art.kind, mediaUrl: art.media_url, thumbnailUrl: art.thumbnail_url,
          headline: words.trim(), body: null, ctaLabel: button, ctaUrl: address || null, advertiser: "", advertiserWallet: wallet,
          width: art.width, height: art.height, durationSeconds: art.duration_seconds,
        }} />
      </View>
      {main.cropTo ? <AdSizes value={shapeOf(art.width, art.height)} disabled={busy} onPick={main.cropTo} /> : null}
      {small ? <Text style={adStyles.muted}>{t("ads.smallPicture", { size: `${art.width} x ${art.height}` })}</Text> : null}
      <KitButton variant="quiet" label={main.uploading ? t("ads.uploading") : art.kind === "text" ? t("ads.addArt") : t("ads.changeArt")} disabled={busy} onPress={main.pick} />
      <AdField label={t("ads.linkField")} value={link} placeholder="https://" autoCapitalize="none" autoCorrect={false} keyboardType="url" onChangeText={setLink} error={tried && missing.link} />
      <AdField label={art.kind === "text" ? t("ads.adWords") : t("ads.adWordsOptional")} value={words} maxLength={90} onChangeText={setWords} error={tried && missing.words} />
      <View style={{ gap: 6 }}>
        <Text style={adStyles.label}>{t("ads.dailyBudgetWord")}</Text>
        <AdChoice<number> label={t("ads.dailyBudgetWord")} value={daily} onChange={setDaily}
          options={withOwn(DAILY_BUDGETS, planned?.daily ?? (draft && Number(draft.campaign.daily_budget_usd))).map((value) => ({ id: value, label: money(value) }))} />
      </View>
      <View style={{ gap: 6 }}>
        <Text style={adStyles.label}>{t("ads.runFor")}</Text>
        <AdChoice<number> label={t("ads.runFor")} value={days} onChange={setDays}
          options={withOwn(RUN_DAYS, planned?.days ?? runs).map((length) => ({ id: length, label: t("ads.daysCount", { count: length }) }))} />
      </View>
      {abReady ? (
        <View style={{ gap: 10 }}>
          <AdSwitchRow label={t("ads.testTwo")} value={testing} onChange={setTesting} />
          {testing ? (
            <>
              <View style={adStyles.pair}>
                {[art, versionB].map((picture, index) => (
                  <View key={index} style={adStyles.half}>
                    <AdPicture creative={picture} wide />
                    <Text style={[adStyles.muted, { marginTop: 6 }]}>{index ? t("ads.versionB") : t("ads.versionA")} · 50%</Text>
                  </View>
                ))}
              </View>
              <KitButton variant="quiet" label={second.uploading ? t("ads.uploading") : t("ads.pictureB")} disabled={busy} onPress={second.pick} />
              <AdField label={t("ads.wordsB")} value={other.headline} maxLength={90} placeholder={t("ads.wordsBHint")} error={tried && missing.other}
                onChangeText={(headline) => setOther((now) => ({ ...now, headline }))} />
              <Text style={adStyles.muted}>{t("ads.winnerHint")}</Text>
            </>
          ) : null}
        </View>
      ) : null}
      <View style={adStyles.between}>
        <Text style={[adStyles.muted, { flexShrink: 1 }]}>{t("ads.upToViews", { views: formatCount(viewsFor(total)) })}</Text>
        <View style={[adStyles.inline, { gap: 10 }]}>
          <Text style={styles.total}>{money(total)}</Text>
          <TokenAmount amount={formatCount(total * TOKENS_PER_USD)} size={13} style={adStyles.muted} />
        </View>
      </View>
      <KitButton label={launching ? t("ads.launching") : t("ads.launchAd")} disabled={busy}
        onPress={() => { if (missing.link || missing.words || missing.other) setTried(true); else launch.mutate(art); }} />
      <AdError text={stopped} />
      {main.editor}
    </View>
  );
}

const pickArt = ({ kind, media_url, thumbnail_url, width, height, duration_seconds }: AdCreative): AdArt =>
  ({ kind, media_url, thumbnail_url, width: width ?? null, height: height ?? null, duration_seconds: duration_seconds ?? null });

/** The usual choices, with the ad's own number among them. */
const withOwn = (usual: readonly number[], own: number | null | undefined) =>
  own ? [...new Set([...usual, own])].sort((a, b) => a - b) : usual;

const styles = StyleSheet.create({
  drop: { minHeight: 132, alignItems: "center", justifyContent: "center", gap: 10, borderWidth: 1, borderStyle: "dashed" },
  total: { color: "#FFFFFF", fontSize: 18, fontWeight: "700" },
  posts: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 14 },
  post: { width: "48.5%" },
});
