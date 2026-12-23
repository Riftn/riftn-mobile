/** Turn one of your posts into an ad: pick it, set a budget, launch. */
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useUser } from "../../context/AuthContext";
import { useAbTestsReady, useAdAccount, useAudienceEstimate, useCreateCampaign, useCreateCreative, useEnsureAdAccount, useUpdateCampaign } from "../../hooks/useAds";
import { useFeedAdRates } from "../../hooks/useFeedAdRates";
import { DAILY_BUDGETS, MIN_PAY_USD, RUN_DAYS, TOKENS_PER_USD, postAd, viewRange, type PostAd } from "../../libs/adsManager";
import { useAdPayWith } from "../../libs/adsPrefs";
import { SHARE_ORIGIN } from "../../libs/dehub-links";
import { formatCount } from "../../libs/format-count";
import { buildFeedImageUrls } from "../../libs/misc";
import { toastInfo, toastSuccess } from "../../libs/toast";
import { getMyPosts } from "../../services/user.service";
import { KitButton, PageEmpty } from "../page/PageKit";
import { AdPay } from "./AdPay";
import { AdChoice, AdField, AdMoney, AdPicture, AdSheet, AdSwitchRow, adStyles } from "./AdsParts";
import { useAdPicture } from "./useAdPicture";

const EVERYONE = {};
interface Picked { id: string; ad: PostAd }

export function PromoteSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  // A fresh ad each time it opens, but the last one stays drawn while it slides away.
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<"pick" | "setup" | "pay">("pick");
  const { t } = useTranslation();
  useEffect(() => { if (visible) { setRound((value) => value + 1); setStep("pick"); } }, [visible]);
  return (
    <AdSheet visible={visible} onClose={onClose} locked={busy}
      title={step === "pay" ? t("ads.payTitle") : t("ads.promotePost")}
      subtitle={step === "pay" ? t("ads.payHint") : step === "setup" ? t("ads.promoteBody") : t("ads.pickPost")}>
      {round ? <Promote key={round} onClose={onClose} onBusy={setBusy} onStep={setStep} /> : null}
    </AdSheet>
  );
}

function Promote({ onClose, onBusy, onStep }: { onClose: () => void; onBusy: (busy: boolean) => void; onStep: (step: "pick" | "setup" | "pay") => void }) {
  const { t } = useTranslation();
  const user = useUser();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [headline, setHeadline] = useState("");
  const [daily, setDaily] = useState<number>(10);
  const [days, setDays] = useState<number>(7);
  const [testing, setTesting] = useState(false);
  const [headlineB, setHeadlineB] = useState("");
  const [pictureB, setPictureB] = useState<string | null>(null);
  const { pick, uploading } = useAdPicture(setPictureB);
  const [payWith, setPayWith] = useAdPayWith();
  const [owed, setOwed] = useState(0);

  const wallet = user?.walletAddress || user?.address;
  const posts = useQuery({ queryKey: ["ads", "my-posts", wallet], queryFn: () => getMyPosts({ page: 0, unit: 30 }), enabled: !!wallet });
  const account = useAdAccount();
  const abReady = useAbTestsReady();
  const audience = useAudienceEstimate(EVERYONE, !!picked);
  const rates = useFeedAdRates(!!picked);
  const ensureAccount = useEnsureAdAccount();
  const createCampaign = useCreateCampaign(true);
  const createCreative = useCreateCreative();
  const updateCampaign = useUpdateCampaign();

  const total = daily * days;
  const range = viewRange(total, audience.data?.byTier ?? {}, rates.data ?? []);
  const versionB = { headline: headlineB.trim(), picture: pictureB ?? picked?.ad.media_url ?? null };
  const testReady = !testing || (!!versionB.headline && (versionB.headline !== headline.trim() || !!pictureB));

  // What is already saved, so a retry after a failed step never makes a second ad.
  const made = useRef<{ campaign?: string; a?: boolean; b?: boolean }>({});
  const launch = useMutation({
    mutationFn: async (post: Picked) => {
      const link = `${SHARE_ORIGIN}/app/post/${post.id}`;
      if (!account.data) await ensureAccount.mutateAsync(undefined);
      const plan = {
        name: headline.trim(), daily_budget_usd: daily, total_budget_usd: total, cta_url: link, targeting: EVERYONE,
        end_at: new Date(Date.now() + days * 86_400_000).toISOString(), ...(abReady ? { ab_test: testing } : {}),
      };
      if (made.current.campaign) await updateCampaign.mutateAsync({ id: made.current.campaign, ...plan });
      else made.current.campaign = (await createCampaign.mutateAsync({ ...plan, objective: "engagement", status: "draft", frequency_cap: 4 })).id;
      const campaign = made.current.campaign;
      const ad = { campaign_id: campaign, cta_label: t("ads.seePost"), cta_url: link };
      if (!made.current.a) await createCreative.mutateAsync({ ...ad, kind: post.ad.kind, media_url: post.ad.media_url, headline: headline.trim() });
      made.current.a = true;
      if (testing && !made.current.b) {
        await createCreative.mutateAsync({ ...ad, kind: versionB.picture ? "image" : "text", media_url: versionB.picture, headline: versionB.headline });
        made.current.b = true;
      }
      const { data: fresh } = await account.refetch();
      const short = total - Number(fresh?.balance_usd ?? 0);
      if (short <= 0) await updateCampaign.mutateAsync({ id: campaign, status: "pending_review" });
      return short;
    },
    onSuccess: (short) => {
      if (short <= 0) return done();
      setOwed(Math.max(MIN_PAY_USD, Math.ceil(short)));
      onStep("pay");
    },
    // Each step says what went wrong itself.
    onError: () => undefined,
  });
  const launching = launch.isPending;
  useEffect(() => { onBusy(launching); }, [launching, onBusy]);

  const done = () => { toastSuccess(t("ads.launched")); onClose(); };
  const paid = () => updateCampaign.mutate({ id: made.current.campaign!, status: "pending_review" }, { onSuccess: done });
  const later = () => { toastInfo(t("ads.keptDraft")); onClose(); };
  const choose = (post: Picked) => { setPicked(post); setHeadline(post.ad.headline); onStep("setup"); };

  if (owed) return <AdPay need={owed} onBusy={onBusy} onPaid={paid} onLater={later} />;

  if (!picked) {
    const mine: Picked[] = (posts.data?.result ?? []).filter((post: any) => !post.isHidden).map((post: any) => ({
      id: String(post.tokenId), ad: postAd(post, buildFeedImageUrls(post.imageUrl ? [post.imageUrl] : post.imageUrls, 360)[0]),
    })).filter((post: Picked) => post.ad.headline || post.ad.media_url);
    if (posts.isLoading) return <ActivityIndicator color="#FFFFFF" style={{ marginVertical: 48 }} />;
    if (!mine.length) {
      return <PageEmpty icon="ads" title={posts.isError ? t("ads.postsFailed") : t("ads.noPosts")}
        action={posts.isError ? <KitButton label={t("common.retry")} onPress={() => void posts.refetch()} /> : undefined} />;
    }
    return (
      <View style={styles.posts}>
        {mine.map((post) => (
          <Pressable key={post.id} accessibilityRole="button" style={styles.post} onPress={() => choose(post)}>
            <AdPicture creative={{ ...post.ad, thumbnail_url: null }} wide />
            <Text numberOfLines={2} style={[adStyles.muted, { marginTop: 6 }]}>{post.ad.headline || t("ads.untitledPost")}</Text>
          </Pressable>
        ))}
      </View>
    );
  }

  return (
    <View style={adStyles.form}>
      <View style={adStyles.row}>
        <AdPicture creative={{ ...picked.ad, thumbnail_url: null }} />
        <AdField label={t("ads.adWords")} value={headline} maxLength={90} onChangeText={setHeadline} />
      </View>
      <AdChoice segment grow label={t("ads.payWith")} value={payWith} onChange={setPayWith}
        options={[{ id: "tokens", label: t("ads.payTokens") }, { id: "usd", label: t("ads.payUsd") }]} />
      <View style={{ gap: 6 }}>
        <Text style={adStyles.label}>{t("ads.dailyBudgetWord")}</Text>
        <AdChoice<number> label={t("ads.dailyBudgetWord")} value={daily} onChange={setDaily}
          options={DAILY_BUDGETS.map((value) => ({ id: value, label: payWith === "tokens" ? formatCount(value * TOKENS_PER_USD) : `$${value}` }))} />
      </View>
      <View style={{ gap: 6 }}>
        <Text style={adStyles.label}>{t("ads.runFor")}</Text>
        <AdChoice<number> label={t("ads.runFor")} value={days} onChange={setDays}
          options={RUN_DAYS.map((length) => ({ id: length, label: t("ads.daysCount", { count: length }) }))} />
      </View>
      {abReady ? (
        <View style={{ gap: 10 }}>
          <AdSwitchRow label={t("ads.testTwo")} value={testing} onChange={setTesting} />
          {testing ? (
            <>
              <View style={adStyles.pair}>
                <View style={adStyles.half}>
                  <AdPicture creative={{ ...picked.ad, thumbnail_url: null }} wide />
                  <Text style={[adStyles.muted, { marginTop: 6 }]}>{t("ads.versionA")} · 50%</Text>
                </View>
                <View style={adStyles.half}>
                  <AdPicture creative={{ kind: versionB.picture ? "image" : "text", media_url: versionB.picture, thumbnail_url: null }} wide />
                  <Text style={[adStyles.muted, { marginTop: 6 }]}>{t("ads.versionB")} · 50%</Text>
                </View>
              </View>
              <KitButton variant="quiet" label={uploading ? t("common.loading") : t("ads.changePicture")} disabled={uploading} onPress={pick} />
              <AdField label={t("ads.wordsB")} value={headlineB} maxLength={90} placeholder={t("ads.wordsBHint")} onChangeText={setHeadlineB} />
            </>
          ) : null}
          <Text style={adStyles.muted}>{t("ads.winnerHint")}</Text>
        </View>
      ) : null}
      <View style={adStyles.between}>
        <Text style={[adStyles.muted, { flexShrink: 1 }]}>{range ? t("ads.aboutViews", { from: formatCount(range[0]), to: formatCount(range[1]) }) : " "}</Text>
        <View style={adStyles.inline}><Text style={adStyles.strong}>{t("ads.totalWord")}</Text><AdMoney value={total} size={14} bold /></View>
      </View>
      <KitButton label={launching ? t("ads.launching") : t("ads.launchAd")} disabled={launching || uploading || !headline.trim() || !testReady} onPress={() => launch.mutate(picked)} />
      {!made.current.campaign ? <KitButton variant="quiet" label={t("ads.pickOther")} disabled={launching} onPress={() => { setPicked(null); onStep("pick"); }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  posts: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 14 },
  post: { width: "48.5%" },
});
