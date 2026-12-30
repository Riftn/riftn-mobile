/**
 * How each cover and title of your own post is doing, and one button to use a
 * version for everyone: web's /app/post/:id/test. Only the creator gets an
 * answer. A winner is only named when the server is sure of it.
 */
import React, { useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useRoute, type RouteProp } from "@react-navigation/native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import ScreenHeader from "../components/ScreenHeader";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import SmartImage from "../components/common/SmartImage";
import { KitButton, PageEmpty, PageSection, PageTabs, useSideGap } from "../components/page/PageKit";
import Icon from "../components/ui/Icon";
import LoadErrorState from "../components/ui/LoadErrorState";
import { useAuthState } from "../context/AuthContext";
import { useOpenSignIn } from "../hooks/useOpenSignIn";
import { countWord } from "../libs/count-word";
import { formatCount } from "../libs/format-count";
import { getImageUrl } from "../libs/misc";
import { shortestSpan, spanText } from "../libs/short-span";
import { toastError } from "../libs/toast";
import { tokenLabel } from "../libs/token-label";
import { ScreenNames } from "../navigation/ScreenNames";
import { TAB_BAR_PAGE_END } from "../navigation/tabBarPageEnd";
import type { AppStackParamList } from "../navigation/types";
import { getPostTest, pickPostTest, type PostTestResults, type TestPart, type TestVersion } from "../services/postTest.service";

type Tab = "covers" | "titles" | "first" | "time";
const LETTERS = ["A", "B", "C"];
const SOFT = "rgba(255,255,255,0.12)";
const HAIRLINE = "rgba(255,255,255,0.1)";
const DIM = "rgba(255,255,255,0.6)";
const share = (part: number, all: number) => (all ? Math.round((part / all) * 100) : 0);

export default function PostTestScreen() {
  const { t } = useTranslation();
  const { params } = useRoute<RouteProp<AppStackParamList, ScreenNames.PostTest>>();
  const tokenId = String(params?.tokenId ?? "");
  const { isSignedIn } = useAuthState();
  const openSignIn = useOpenSignIn();
  const queryClient = useQueryClient();
  const side = useSideGap();
  const [tab, setTab] = useState<Tab | null>(null);
  const [chosen, setChosen] = useState<Partial<Record<Tab, number>>>({});
  const key = ["post-test", tokenId];
  const valid = /^\d+$/.test(tokenId);
  const { data, error, refetch } = useQuery({
    queryKey: key,
    queryFn: () => getPostTest(tokenId),
    enabled: isSignedIn && valid,
    refetchInterval: (query) => (query.state.data && !query.state.data.done ? 60_000 : false),
    retry: false,
  });
  const pick = useMutation({
    mutationFn: ({ part, version }: { part: "cover" | "title"; version: number }) => pickPostTest(tokenId, part, version),
    onSuccess: (next) => {
      queryClient.setQueryData(key, next);
      void queryClient.invalidateQueries({ queryKey: ["single-post", tokenId] });
    },
    onError: () => { toastError(t("postTest.notSaved")); },
  });

  const tabs: Array<{ id: Tab; label: string }> = data ? [
    ...(data.covers ? [{ id: "covers" as const, label: t("postTest.covers") }] : []),
    ...(data.titles ? [{ id: "titles" as const, label: t("postTest.titles") }] : []),
    { id: "first", label: t("postTest.firstSeconds") },
    { id: "time", label: t("postTest.time") },
  ] : [];
  const open = tab ?? tabs[0]?.id;
  const part = data && (open === "covers" ? data.covers : open === "titles" ? data.titles : null);
  const now = part?.settled && part.settled.by !== "edited" ? part.settled.version : null;
  const picked = open ? chosen[open] ?? now ?? part?.best ?? null : null;
  const refused = [403, 404].includes((error as { status?: number } | null)?.status ?? 0);

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      <ScreenHeader
        title={t("postTest.results")}
        tabs={open ? <PageTabs<Tab> value={open} onChange={setTab} tabs={tabs} /> : undefined}
      />
      {!isSignedIn || !valid || refused ? (
        <PageEmpty
          icon="posts"
          title={t("postTest.none")}
          action={!isSignedIn ? <KitButton label={t("myWeek.signInAction")} onPress={() => openSignIn()} /> : undefined}
        />
      ) : error && !data ? (
        <LoadErrorState art="posts" onRetry={() => refetch()} />
      ) : !data || !open ? (
        <PageContentSkeleton count={3} />
      ) : (
        <ScrollView contentContainerStyle={{ paddingTop: 8, paddingBottom: TAB_BAR_PAGE_END }}>
          <PageSection flush>
            {part ? (
              <>
                {part.versions.map((v, i) => (
                  <Pressable
                    key={v.version}
                    onPress={() => setChosen((c) => ({ ...c, [open]: v.version }))}
                    accessibilityRole="button"
                    accessibilityState={{ selected: picked === v.version }}
                  >
                    <Row first={i === 0}>
                      <Mark v={v} />
                      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                        <Name
                          best={part.best === v.version}
                          end={picked === v.version ? <Icon name="Check" size={20} color="#FFFFFF" /> : null}
                        >
                          {open === "titles" ? v.text || t("postTest.titleName", { letter: LETTERS[v.version] }) : t("postTest.cover", { letter: LETTERS[v.version] })}
                        </Name>
                        {v.people ? (
                          <>
                            <Bar pct={share(v.watched, v.people)} />
                            <Facts list={[
                              t("postTest.watched", { pct: share(v.watched, v.people) }),
                              v.followers > 0 && t("botCheckPage.followers", { followers: formatCount(v.followers) }),
                              v.tokens > 0 && `${formatCount(v.tokens)} ${countWord(tokenLabel(), v.tokens)}`,
                            ]} />
                          </>
                        ) : <Facts list={[t("postTest.noViews")]} />}
                      </View>
                    </Row>
                  </Pressable>
                ))}
                <Standing data={data} part={part} now={now} name={(letter) => t(open === "titles" ? "postTest.titleName" : "postTest.cover", { letter })} />
              </>
            ) : open === "first" ? <FirstSeconds data={data} /> : <DayParts data={data} />}
          </PageSection>
          {part && picked !== null && picked !== now ? (
            <KitButton
              style={{ marginHorizontal: side, marginTop: 8 }}
              disabled={pick.isPending}
              label={t(open === "titles" ? "postTest.useTitle" : "postTest.useCover", { letter: LETTERS[picked] })}
              onPress={() => pick.mutate({ part: open === "titles" ? "title" : "cover", version: picked })}
            />
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

function Row({ first, children }: { first?: boolean; children: ReactNode }) {
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: HAIRLINE }}>{children}</View>;
}

/** The cover with its letter, or the letter alone for a title. */
function Mark({ v }: { v: TestVersion }) {
  const letter = LETTERS[v.version];
  if (!v.imageUrl) {
    return (
      <View style={{ width: 24, height: 24, borderRadius: 6, alignItems: "center", justifyContent: "center", backgroundColor: SOFT }}>
        <Text className="text-white" style={{ fontSize: 12, fontWeight: "600" }}>{letter}</Text>
      </View>
    );
  }
  return (
    <View style={{ width: 96, height: 64, borderRadius: 8, overflow: "hidden", backgroundColor: SOFT }}>
      <SmartImage source={{ uri: getImageUrl(v.imageUrl, 480) }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
      <View className="dark-surface" style={{ position: "absolute", left: 4, bottom: 4, width: 20, height: 20, borderRadius: 5, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.75)" }}>
        <Text className="text-white" style={{ fontSize: 11, fontWeight: "600" }}>{letter}</Text>
      </View>
    </View>
  );
}

function Name({ children, best, end }: { children: string; best: boolean; end?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 20 }}>
      <Text className="text-white" numberOfLines={2} style={{ flexShrink: 1, fontSize: 14, fontWeight: "500", lineHeight: 19 }}>{children}</Text>
      {best ? (
        <View style={{ borderWidth: 1, borderColor: "#FFFFFF", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
          <Text className="text-white" style={{ fontSize: 11, fontWeight: "600", lineHeight: 14 }}>{t("postTest.best")}</Text>
        </View>
      ) : null}
      {end ? <View style={{ marginStart: "auto" }}>{end}</View> : null}
    </View>
  );
}

function Bar({ pct }: { pct: number }) {
  return (
    <View style={{ height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: SOFT }}>
      <View style={{ height: "100%", width: `${pct}%`, borderRadius: 3, backgroundColor: "#FFFFFF" }} />
    </View>
  );
}

function Facts({ list }: { list: Array<string | false> }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 12 }}>
      {list.filter(Boolean).map((fact, i) => <Text key={i} style={{ fontSize: 13, lineHeight: 18, color: DIM, fontVariant: ["tabular-nums"] }}>{fact}</Text>)}
    </View>
  );
}

function Line({ label, value }: { label: string; value?: string }) {
  return (
    <View style={{ minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: 16, paddingVertical: 8, borderTopWidth: 1, borderTopColor: HAIRLINE }}>
      <Text className="text-white" style={{ fontSize: 14, flexShrink: 1 }}>{label}</Text>
      {value ? <Text style={{ fontSize: 14, color: DIM, fontVariant: ["tabular-nums"] }}>{value}</Text> : null}
    </View>
  );
}

/** How sure the numbers are, and what everyone sees or when that is settled. */
function Standing({ data, part, now, name }: { data: PostTestResults; part: TestPart; now: number | null; name: (letter: string) => string }) {
  const { t } = useTranslation();
  const left = data.endsAt ? (new Date(data.endsAt).getTime() - Date.now()) / 1000 : 0;
  return (
    <>
      {part.surePct === null ? <Line label={t("postTest.fewViews")} /> : <Line label={t("postTest.sure")} value={`${part.surePct}%`} />}
      {now !== null ? <Line label={t("postTest.everyoneSees")} value={name(LETTERS[now])} />
        : part.settled ? null
          : !data.startsAt ? <Line label={t("postTest.waiting")} />
            : <Line label={t("postTest.takesOverIn")} value={shortestSpan(Math.max(60, left))} />}
    </>
  );
}

/** The share of plays still going 3, 10 and 30 seconds in, per version. */
function FirstSeconds({ data }: { data: PostTestResults }) {
  const { t } = useTranslation();
  const part = data.covers ?? data.titles;
  return (
    <>
      {part?.versions.map((v, i) => (
        <Row key={v.version} first={i === 0}>
          <Mark v={v} />
          <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
            <Name best={false}>{v.text || t("postTest.cover", { letter: LETTERS[v.version] })}</Name>
            {v.plays ? (
              <>
                <Bar pct={share(v.still[0] ?? 0, v.plays)} />
                <Facts list={data.marks.map((second, m) => t("postTest.stillAt", { pct: share(v.still[m], v.plays), time: spanText({ second }) }))} />
              </>
            ) : <Facts list={[t("postTest.noViews")]} />}
          </View>
        </Row>
      ))}
    </>
  );
}

function DayParts({ data }: { data: PostTestResults }) {
  const { t } = useTranslation();
  const names = [t("postTest.night"), t("postTest.morning"), t("postTest.afternoon"), t("postTest.evening")];
  return (
    <>
      {data.day.parts.filter((p) => p.people > 0).map((p, i) => (
        <Row key={p.part} first={i === 0}>
          <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
            <Name best={data.day.best === p.part}>{names[p.part]}</Name>
            <Bar pct={share(p.watched, p.people)} />
            <Facts list={[t("postTest.watched", { pct: share(p.watched, p.people) }), t("network.peopleCount", { count: p.people, n: formatCount(p.people) })]} />
          </View>
        </Row>
      ))}
      {data.day.surePct === null ? <Line label={t("postTest.fewViews")} /> : <Line label={t("postTest.sure")} value={`${data.day.surePct}%`} />}
    </>
  );
}
