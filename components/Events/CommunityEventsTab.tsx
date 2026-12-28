/**
 * A community's Events tab, port of dehubweb's communities/CommunityEvents:
 * upcoming then past events of this community, a Create Event button for
 * members with the create events right, and the event sheet on tap.
 */
import { TAB_BAR_PAGE_END } from "../../navigation/tabBarPageEnd";
import React, { useCallback, useMemo, useState } from "react";
import { FlatList, Platform, Pressable, Share, StyleSheet, Text, View, type ListRenderItem } from "react-native";
import PageContentSkeleton from "../common/PageContentSkeleton";
import * as FileSystem from "expo-file-system/legacy";
import { ShareLinks } from "../../navigation/linking.config";
import { upcomingCalendar } from "../../libs/community-calendar";
import { sessionLabels } from "../../libs/community-sessions";
import { toastError, toastSuccess } from "../../libs/toast";
import { formatCount } from "../../libs/format-count";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import Icon from "../ui/Icon";
import { DeHubLoader } from "../DeHubLoader";
import { PageEmpty } from "../page/PageKit";
import WhenOpened from "../ui/WhenOpened";
import { EventCard } from "../../screens/EventsScreen";
import EventDetailSheet from "./EventDetailSheet";
import EventFormSheet from "./EventFormSheet";
import { useAuthActions } from "../../context/AuthContext";
import { getCommunityEvents, type CommunityEvent } from "../../services/events.service";
import { wallRows } from "../common/RowWall";
import LoadErrorState from "../ui/LoadErrorState";

type Row = { kind: "head"; label: string } | { kind: "event"; event: CommunityEvent };

const keyExtractor = (r: Row, i: number) => (r.kind === "event" ? r.event.id : `h-${i}`);

interface Props {
  allowExport?: boolean;
  communityId: string;
  canCreate: boolean;
  listHeader?: React.ReactElement;
  refreshControl?: React.ReactElement<any>;
}

export default function CommunityEventsTab({ communityId, canCreate, listHeader, refreshControl, allowExport }: Props) {
  const { t, i18n } = useTranslation();
  const labels = sessionLabels(i18n.language);
  const [saving, setSaving] = useState(false);
  const { requireAuth } = useAuthActions();
  const [open, setOpen] = useState<CommunityEvent | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const { data: events = [], isLoading, isLoadingError, refetch } = useQuery({
    queryKey: ["community-events", communityId],
    queryFn: () => getCommunityEvents(communityId),
  });

  const exportable = useMemo(() => allowExport && events.length > 0
    ? upcomingCalendar(events, communityId, id => ShareLinks.event(id)) : null, [allowExport, communityId, events]);
  const download = async () => {
    if (saving || !allowExport) return;
    const data = upcomingCalendar(events, communityId, id => ShareLinks.event(id));
    if (!data) return;
    setSaving(true);
    try {
      const name = 'riftn-events-' + Date.now() + '.ics';
      if (Platform.OS === 'android') {
        const saf = FileSystem.StorageAccessFramework;
        const folder = await saf.requestDirectoryPermissionsAsync();
        if (!folder.granted) return;
        const uri = await saf.createFileAsync(folder.directoryUri, name, 'text/calendar');
        await FileSystem.writeAsStringAsync(uri, data.ics);
        toastSuccess(labels.saved);
      } else if (FileSystem.cacheDirectory) {
        const url = FileSystem.cacheDirectory + name;
        await FileSystem.writeAsStringAsync(url, data.ics);
        try { await Share.share({ url, title: labels.download }); }
        finally { await FileSystem.deleteAsync(url, { idempotent: true }).catch(() => undefined); }
      } else toastError(labels.failed);
    } catch { toastError(labels.failed); }
    finally { setSaving(false); }
  };

  const rows = useMemo<Row[]>(() => {
    const now = Date.now();
    const upcoming = events.filter((e) => new Date(e.starts_at).getTime() >= now);
    const past = events.filter((e) => new Date(e.starts_at).getTime() < now).reverse();
    const out: Row[] = [];
    if (upcoming.length) {
      out.push({ kind: "head", label: t("copy.5f1a2542e4e4", { defaultValue: "Upcoming" }) });
      upcoming.forEach((event) => out.push({ kind: "event", event }));
    }
    if (past.length) {
      out.push({ kind: "head", label: t("copy.ca1530e8d701", { defaultValue: "Past" }) });
      past.forEach((event) => out.push({ kind: "event", event }));
    }
    return out;
  }, [events, t]);

  // Stable callbacks and list props, so opening the sheet doesn't hand every
  // row a new function.
  const openEvent = useCallback((e: CommunityEvent) => setOpen(e), []);
  const renderItem = useCallback<ListRenderItem<Row>>(({ item }) =>
    item.kind === "head" ? (
      <Text style={styles.head}>{item.label}</Text>
    ) : (
      // RSVP happens in the sheet here, where privacy and fees are handled.
      <EventCard event={item.event} onOpen={setOpen} onRsvp={openEvent} />
    ), [openEvent]);

  return (
    <>
      <FlatList
        style={{ flex: 1 }}
        data={rows}
        keyExtractor={keyExtractor}
        renderItem={wallRows(renderItem, "community-events")}
        refreshControl={refreshControl}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <>
            {listHeader}
            {exportable && (
              <Pressable style={styles.create} onPress={download} disabled={saving}
                accessibilityRole="button" accessibilityState={{ busy: saving }}>
                <Text style={{ ...styles.createText, flexShrink: 1 }}>{labels.download} · {formatCount(exportable.count)}</Text>
              </Pressable>
            )}
            {canCreate && (
              <Pressable style={styles.create} onPress={() => requireAuth(() => setCreateOpen(true))} accessibilityRole="button">
                <Icon name="Plus" size={15} color="#fff" />
                <Text style={styles.createText}>{t("copy.7a9f7d429145", { defaultValue: "Create event" })}</Text>
              </Pressable>
            )}
          </>
        }
        ListEmptyComponent={
          isLoading ? (
            <PageContentSkeleton section pane count={4} style={{ paddingVertical: 16 }} />
          ) : isLoadingError ? (
            <LoadErrorState art="events" onRetry={refetch} />
          ) : (
            <PageEmpty
              icon="events"
              title={t("copy.de54ef8dc9c2", { defaultValue: "No events yet" })}
            />
          )
        }
      />
      {/* Its queries and mutations are not set up until an event is first opened. */}
      <WhenOpened open={!!open}>
        {() => <EventDetailSheet event={open} visible={!!open} onClose={() => setOpen(null)} />}
      </WhenOpened>
      {createOpen && (
        <EventFormSheet visible={createOpen} onClose={() => setCreateOpen(false)} communityId={communityId} onCreated={setOpen} />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: TAB_BAR_PAGE_END },
  head: { color: "#A1A1AA", fontSize: 13, fontWeight: "600", paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
  create: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginHorizontal: 16, marginTop: 12, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  createText: { color: "#fff", fontSize: 13, fontWeight: "600" },
});
