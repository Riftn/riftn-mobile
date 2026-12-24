/** A campaign from scratch: goal, budget, dates and who sees it. Its ads come next. */
import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAudienceEstimate, useAdAccount, useCreateCampaign, useEnsureAdAccount, tierLabel, type AdTargeting } from "../../hooks/useAds";
import { managerRates, useFeedAdRates } from "../../hooks/useFeedAdRates";
import { useSurfaceDraft } from "../../hooks/useSurfaceDraft";
import { campaignCpm, dailyLimit, type Plan } from "../../libs/adPlan";
import { RUN_DAYS, viewRange } from "../../libs/adsManager";
import { sanitizeAmountInput } from "../../libs/amount-input";
import { appLocale } from "../../libs/date.util";
import { formatCount } from "../../libs/format-count";
import { getCategoriesCached } from "../../services/nft.service";
import { KitButton, useKitColors } from "../page/PageKit";
import { languageName } from "./AdsAdvanced";
import { AdChoice, AdError, AdField, AdSheet, AdSwitchRow, adStyles, usd } from "./AdsParts";

const OBJECTIVES = ["awareness", "traffic", "engagement"] as const;
const LANGUAGES = ["en", "es", "pt", "fr", "de", "ru", "hi", "zh", "ja", "ko", "ar", "tr", "id", "vi", "th"];
const CAPS = [1, 2, 4, 8] as const;

function Many({ label, options, value, onChange }: { label: string; options: { id: string; label: string }[]; value: string[]; onChange: (value: string[]) => void }) {
  const c = useKitColors();
  return (
    <View style={{ gap: 6 }}>
      <Text style={adStyles.label}>{label}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {options.map((option) => {
          const on = value.includes(option.id);
          return (
            <Pressable key={option.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} hitSlop={4}
              onPress={() => onChange(on ? value.filter((id) => id !== option.id) : [...value, option.id])}>
              <View style={{ minHeight: 36, justifyContent: "center", paddingHorizontal: 12, borderWidth: 1, borderRadius: c.isMinimal ? 0 : 8, borderColor: on ? "transparent" : c.hairline, ...(on ? { backgroundColor: c.activeBg } : null) }}>
                <Text style={{ fontSize: 13, fontWeight: "600", color: on ? c.activeInk : "#FFFFFF" }}>{option.label}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function NewCampaignSheet({ visible, onClose, onCreated, plan }: { visible: boolean; onClose: () => void; onCreated: (id: string) => void; plan?: Plan }) {
  const { t } = useTranslation();
  const create = useCreateCampaign(true);
  const account = useAdAccount();
  const ensureAccount = useEnsureAdAccount();
  const busy = create.isPending || ensureAccount.isPending;
  const [name, setName] = useSurfaceDraft("screens/AdsScreen.tsx:name", "");
  const [objective, setObjective] = useState<(typeof OBJECTIVES)[number]>("awareness");
  const [daily, setDaily] = useSurfaceDraft("screens/AdsScreen.tsx:daily", plan ? String(dailyLimit(plan.budget)) : "", plan ? null : undefined);
  const [total, setTotal] = useSurfaceDraft("screens/AdsScreen.tsx:total", plan ? String(plan.budget) : "", plan ? null : undefined);
  const [tiers, setTiers] = useState<string[]>(plan ? [plan.tier] : []);
  const [languages, setLanguages] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [creatorSupport, setCreatorSupport] = useState(false);
  const [cap, setCap] = useState<number>(4);
  const [startIn, setStartIn] = useState(0);
  const [days, setDays] = useState<number>(14);

  const targeting: AdTargeting = {
    ...(tiers.length ? { tiers } : {}), ...(languages.length ? { languages } : {}), ...(categories.length ? { categories } : {}),
  };
  const interests = useQuery({ queryKey: ["ads", "interests"], queryFn: () => getCategoriesCached(), enabled: visible, staleTime: 300_000 });
  const audience = useAudienceEstimate(targeting, visible);
  const prices = useFeedAdRates(visible);
  const cpm = campaignCpm(tiers, managerRates, prices.data ?? []);
  // The advertised price has to still be the real one.
  const priceChanged = !!plan && tiers.includes(plan.tier) && (prices.isError ||
    prices.data?.find((row) => row.name === plan.tier)?.cpmUsd !== plan.cpm);
  const range = viewRange(Number(total) || 0, audience.data?.byTier ?? {}, prices.data ?? []);
  /** Save was pressed with something missing, so say what. */
  const [tried, setTried] = useState(false);
  const missing = {
    name: name.trim() ? "" : t("ads.needName"),
    daily: Number(daily) >= 1 ? "" : t("ads.needDaily"),
    total: Number(total) >= Math.max(1, Number(daily)) ? "" : t("ads.totalAtLeastDaily"),
  };
  const incomplete = !!(missing.name || missing.daily || missing.total);
  const [today, setToday] = useState(() => Date.now());
  useEffect(() => { if (visible) setToday(Date.now()); }, [visible]);
  const dayName = (ahead: number) => new Date(today + ahead * 86_400_000).toLocaleDateString(appLocale(), { weekday: "short", day: "numeric" });

  const submit = async () => {
    if (incomplete) { setTried(true); return; }
    if (!account.data) {
      try { await ensureAccount.mutateAsync(undefined); } catch { return; }
    }
    const start = new Date();
    if (startIn) { start.setDate(start.getDate() + startIn); start.setHours(0, 0, 0, 0); }
    create.mutate({
      name: name.trim(), objective, daily_budget_usd: Number(daily), total_budget_usd: Number(total),
      ...(startIn ? { start_at: start.toISOString() } : {}),
      end_at: new Date(start.getTime() + days * 86_400_000).toISOString(),
      targeting: { ...targeting, creatorSupport }, frequency_cap: cap, status: "draft",
    }, {
      onSuccess: (campaign) => {
        setName.complete(name, ""); setDaily.complete(daily, ""); setTotal.complete(total, "");
        setTried(false);
        setTiers([]); setLanguages([]); setCategories([]); setCreatorSupport(false); setStartIn(0);
        onCreated(campaign.id);
      },
    });
  };

  return (
    <AdSheet visible={visible} onClose={onClose} locked={busy} title={t("ads.newCampaign")}>
      <View style={adStyles.form}>
        <AdField label={t("ads.campaignName")} value={name} onChangeText={setName} error={tried && missing.name} />
        <View style={{ gap: 6 }}>
          <Text style={adStyles.label}>{t("ads.objective")}</Text>
          <AdChoice label={t("ads.objective")} value={objective} onChange={setObjective} options={OBJECTIVES.map((id) => ({ id, label: t(`ads.objectives.${id}`) }))} />
        </View>
        <View style={adStyles.pair}>
          <AdField label={t("ads.dailyBudget")} value={daily} keyboardType="decimal-pad" onChangeText={(value) => setDaily(sanitizeAmountInput(value, 2))} error={tried && missing.daily} />
          <AdField label={t("ads.totalBudget")} value={total} keyboardType="decimal-pad" onChangeText={(value) => setTotal(sanitizeAmountInput(value, 2))} error={tried && missing.total} />
        </View>
        <View style={{ gap: 6 }}>
          <Text style={adStyles.label}>{t("ads.startOn")}</Text>
          <AdChoice<number> label={t("ads.startOn")} value={startIn} onChange={setStartIn}
            options={[0, 1, 2, 3, 4, 5, 6, 7].map((ahead) => ({ id: ahead, label: ahead ? dayName(ahead) : t("ads.startNow") }))} />
        </View>
        <View style={{ gap: 6 }}>
          <Text style={adStyles.label}>{t("ads.runFor")}</Text>
          <AdChoice<number> label={t("ads.runFor")} value={days} onChange={setDays} options={RUN_DAYS.map((length) => ({ id: length, label: t("ads.daysCount", { count: length }) }))} />
        </View>
        <View style={{ gap: 6 }}>
          <Text style={adStyles.label}>{t("ads.viewsPerPerson")}</Text>
          <AdChoice<number> label={t("ads.viewsPerPerson")} value={cap} onChange={setCap} options={CAPS.map((id) => ({ id, label: String(id) }))} />
        </View>
        <Many label={t("ads.targetTiers")} value={tiers} onChange={setTiers} options={managerRates.map((rate) => ({ id: rate.name, label: tierLabel(rate.name) }))} />
        <Many label={t("ads.languages")} value={languages} onChange={setLanguages} options={LANGUAGES.map((id) => ({ id, label: languageName(id) }))} />
        {interests.data?.length ? (
          <Many label={t("ads.interests")} value={categories} onChange={setCategories}
            options={[...new Set(interests.data.map((category) => category.toLowerCase()))].slice(0, 30).map((id) => ({ id, label: `#${id}` }))} />
        ) : null}
        <View>
          <AdSwitchRow label={t("creatorSupport.campaignLabel")} value={creatorSupport} onChange={setCreatorSupport} />
          <Text style={adStyles.muted}>{t("creatorSupport.campaignDescription")}</Text>
        </View>
        <View>
          {audience.data ? <Text style={adStyles.strong}>{t("ads.peopleReached", { amount: formatCount(audience.data.audience) })}</Text> : null}
          {range ? <Text style={adStyles.muted}>{t("ads.aboutViews", { from: formatCount(range[0]), to: formatCount(range[1]) })}</Text> : null}
          <Text style={adStyles.muted}>{t("ads.blendedCpm")}: {usd(cpm)}</Text>
          {priceChanged ? <Text style={adStyles.muted}>{t("ads.priceUnavailable")}</Text> : null}
        </View>
        <AdError text={tried && (missing.name || missing.daily || missing.total)} />
        <KitButton label={t("ads.saveDraft")} disabled={priceChanged || busy} onPress={() => void submit()} />
      </View>
    </AdSheet>
  );
}
