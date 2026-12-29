import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { Pressable, Share, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import ChevronLeft from "lucide-react-native/dist/esm/icons/chevron-left";
import Link2 from "lucide-react-native/dist/esm/icons/link-2";
import UserPlus from "lucide-react-native/dist/esm/icons/user-plus";
import Users from "lucide-react-native/dist/esm/icons/users";
import X from "lucide-react-native/dist/esm/icons/x";
import { search, type SearchAccountResult } from "../../services/search.service";
import {
  changeRoom, changeSeat, GUEST_LIMIT, hostedRoom, inviteToLive, mayInvite, startRoom,
  matchesOutput, type GuestOutput, type GuestAction, type HostedRoom, type HostIdentity,
} from "../../services/hostedLiveRoom";
import type { GuestRoomSeat } from "../../services/live-costream";
import { toastError } from "../../libs/toast";
import { usePersonName } from "../../hooks/usePersonName";
import { getAvatarUrl } from "../../libs/misc";
import Avatar from "../common/Avatar";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { SettingsToggleRow } from "../Settings/SettingsPrimitives";
import GlassModal from "../ui/GlassModal";
import LoadErrorState from "../ui/LoadErrorState";
import SheetRow from "../ui/SheetRow";
import SheetTitle from "../ui/SheetTitle";

// Only the outgoing publisher can supply this. A viewer connection or an
// accepted database row does not put anyone in the audience's picture.
export const GuestOutputContext = createContext<GuestOutput | null>(null);

type Controls = { host: HostIdentity; onGuests: (active: boolean) => void };

export default function CoHostButton({ host, onGuests }: Controls) {
  const output = useContext(GuestOutputContext);
  if (!matchesOutput(host, output)) return null;
  return <ConnectedHost key={host.streamId + ":" + host.wallet} host={host} output={output} onGuests={onGuests} />;
}

function ConnectedHost({ host, output, onGuests }: Controls & { output: GuestOutput }) {
  const { t } = useTranslation();
  const [page, setPage] = useState<"closed" | "guests" | "invite">("closed");
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const alive = useRef(true);
  const ownRoom = useRef<string | null>(null);
  const query = useQuery({
    queryKey: ["live-host-room", host.wallet, host.streamId],
    queryFn: ({ signal }) => hostedRoom(host, signal),
    refetchInterval: current => current.state.data ? 3000 : false,
    refetchIntervalInBackground: false,
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const room = query.data;
  const requests = room?.seats.filter(s => s.status === "requested") ?? [];
  const invited = room?.seats.filter(s => s.status === "invited") ?? [];
  const accepted = room?.seats.filter(s => s.status === "accepted") ?? [];
  const full = accepted.length >= GUEST_LIMIT;
  const close = () => setPage("closed");
  const back = () => setPage("guests");

  useEffect(() => {
    if (query.isError) {
      output.setGuests(null, []);
      onGuests(false);
      return;
    }
    if (room === undefined) return;
    ownRoom.current = room?.id ?? null;
    const liveSeats = room?.seats.filter(s => s.status === "accepted") ?? [];
    output.setGuests(room?.id ?? null, liveSeats);
    onGuests(liveSeats.length > 0);
  }, [room, output, onGuests, query.isError]);
  useEffect(() => () => {
    output.setGuests(null, []);
    onGuests(false);
  }, [output, onGuests]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      const id = ownRoom.current;
      if (id) void changeRoom(host, id, "close").catch(() => undefined);
    };
  }, [host.wallet, host.streamId]);

  async function run(task: () => Promise<void>) {
    if (writing.current || !alive.current || room === undefined) return;
    writing.current = true;
    setBusy(true);
    try {
      await task();
    } catch {
      if (alive.current) toastError(t("coHost.changed", "Couldn't update guests. Try again."));
    } finally {
      if (alive.current) await query.refetch();
      writing.current = false;
      if (alive.current) setBusy(false);
    }
  }

  async function ensureRoom(requestsOn = false): Promise<HostedRoom | null> {
    if (room) return room;
    const id = await startRoom(host, requestsOn);
    if (!alive.current) {
      await changeRoom(host, id, "close");
      return null;
    }
    ownRoom.current = id;
    return { id, requests: requestsOn, seats: [] };
  }

  function seatAction(id: string, action: GuestAction) {
    if (!room) return;
    void run(async () => {
      await changeSeat(host, room, id, action);
      if (!alive.current) return;
      if (action === "accept") close();
      // Don't wait for polling to remove live audio or a revoked seat.
      if (action === "mute" || action === "remove") {
        const keep = accepted.filter(seat => action !== "remove" || seat.id !== id);
        output.setGuests(room.id, keep.map(seat => seat.id === id ? { ...seat, muted: true } : seat));
      }
    });
  }

  const title = t("coHost.title", "Co-host");
  const invite = t("coHost.inviteSomeone", "Invite someone");
  const people = (seats: GuestRoomSeat[], heading: string) => seats.length ? (
    <View className="px-4 pt-3">
      <Text className="text-xs font-semibold text-zinc-400">{heading}</Text>
      {seats.map(seat => <Seat key={seat.id} seat={seat} full={full} busy={busy} onChange={seatAction} />)}
    </View>
  ) : null;
  const open = page !== "closed";
  return (
    <>
      <Pressable onPress={() => { back(); if (!query.isFetching) void query.refetch(); }}
        accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityLabel={requests.length ? t("coHost.awaiting", "Co-host, requests waiting") : title}
        className="relative min-h-11 min-w-11 flex-row items-center justify-center gap-1">
        <UserPlus size={21} color="#fff" />
        <Text numberOfLines={1} adjustsFontSizeToFit className="text-white font-bold text-[13px] max-w-[58px]">{title}</Text>
        {requests.length > 0 && <View className="absolute left-4 top-1 h-2 w-2 rounded-full bg-red-500" />}
      </Pressable>
      <GlassModal visible={open} onClose={close} presentation="bottom" maxHeight="78%" scrollable
        onBack={page === "invite" ? back : undefined}>
        <View className="flex-row items-center pr-2">
          {page === "invite" && <Pressable onPress={back} accessibilityRole="button" accessibilityLabel={t("common.goBack")} className="w-11 h-11 items-center justify-center"><ChevronLeft size={20} color="#fff" /></Pressable>}
          <View className="flex-1"><SheetTitle>{page === "invite" ? invite : title}</SheetTitle></View>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={t("common.close")} className="w-11 h-11 items-center justify-center"><X size={20} color="#fff" /></Pressable>
        </View>
        {query.isPending ? <PageContentSkeleton section round count={3} /> : query.isError ? (
          <LoadErrorState compact onRetry={query.refetch} />
        ) : page === "invite" ? (
          <InvitePeople host={host} room={room ?? null} busy={busy} onInvite={guest => void run(async () => {
            const target = await ensureRoom();
            if (!target || !alive.current) return;
            await inviteToLive(host, target, guest);
            if (alive.current) back();
          })} />
        ) : (
          <View className="pb-4">
            {!full && <SheetRow opens icon={<UserPlus size={20} color="#fff" />} label={invite} onPress={() => setPage("invite")} />}
            <SettingsToggleRow icon={<Users size={20} color="#fff" />} label={t("coHost.requestsOn", "Allow requests")}
              value={!!room?.requests} disabled={busy} onValueChange={on => void run(async () => {
                if (room) await changeRoom(host, room.id, on);
                else if (on) await ensureRoom(true);
              })} />
            {room?.requests && !full && <SheetRow icon={<Link2 size={20} color="#fff" />} label={t("coHost.share", "Share invite link")}
              onPress={() => { void Share.share({ message: "https://riftn.com/app/live/join/" + encodeURIComponent(room.id) })
                .catch(() => toastError(t("coHost.shareError", "Couldn't share. Try again."))); }} />}
            {people(requests, t("coHost.requests", "Requests"))}
            {people(invited, t("coHost.invited", "Invited"))}
            {people(accepted, t("coHost.accepted", "Accepted"))}
          </View>
        )}
      </GlassModal>
    </>
  );
}

function Seat({ seat, busy, full, onChange }: {
  seat: GuestRoomSeat; busy: boolean; full: boolean; onChange: (id: string, action: GuestAction) => void;
}) {
  const { t } = useTranslation();
  const guest = t("coHost.guest", "Guest");
  const resolved = usePersonName(seat.wallet, { username: seat.username || undefined }, guest);
  const name = /^0x[0-9a-f]{4}/i.test(resolved) ? guest : resolved;
  const button = (action: GuestAction, label: string, primary = false, disabled = false) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label + " " + name}
      disabled={busy || disabled} accessibilityState={{ disabled: busy || disabled }}
      onPress={() => onChange(seat.id, action)}
      className={primary ? "min-h-11 min-w-11 justify-center items-center rounded-[10px] bg-white px-3" : "min-h-11 min-w-11 items-center justify-center px-1"}>
      <Text className={primary ? "font-semibold text-sm text-black" : "text-sm text-white"}
        style={{ opacity: busy || disabled ? 0.45 : 1 }}>{label}</Text>
    </Pressable>
  );
  return (
    <View className="min-h-14 flex-row items-center gap-2">
      <Avatar size={30} name={name} />
      <Text numberOfLines={1} className="text-sm text-white flex-1">{name}</Text>
      {seat.status === "requested" ? <>
        {button("decline", t("coHost.decline", "Decline"))}
        {button("accept", full ? t("coHost.full", "Full") : t("coHost.accept", "Accept"), true, full)}
      </> : seat.status === "invited" ? button("cancel", t("coHost.cancel", "Cancel invite")) : <>
        {seat.muted ? button("unmute", t("coHost.unmute", "Unmute")) : button("mute", t("coHost.mute", "Mute"))}
        {button("remove", t("coHost.remove", "Remove"))}
      </>}
    </View>
  );
}

function InvitePeople({ host, room, onInvite, busy }: {
  host: HostIdentity; room: HostedRoom | null; onInvite: (person: SearchAccountResult) => void; busy: boolean;
}) {
  const { t } = useTranslation();
  const [input, setInput] = useState("");
  const [term, setTerm] = useState("");
  const word = input.trim().replace(/^@/, "");
  useEffect(() => {
    const timer = setTimeout(() => setTerm(word), 300);
    return () => clearTimeout(timer);
  }, [word]);
  const result = useQuery({
    queryKey: ["co-host-people", term],
    enabled: term.length > 0 && term === word,
    queryFn: async () => {
      const match = await search({ type: "accounts", q: term, limit: 12 });
      if (!match.status || !match.accounts) throw new Error("Search unavailable");
      return match.accounts.items;
    },
    retry: false,
  });
  const people = result.data?.filter(p => p.address && (p.username || p.displayName)
    && mayInvite(host.wallet, p.address, room?.seats ?? [])) ?? [];
  return (
    <View className="px-4 pb-4">
      <TextInput autoFocus autoCapitalize="none" autoCorrect={false} value={input} onChangeText={setInput}
        accessibilityLabel={t("coHost.username", "Find by username")} placeholder={t("coHost.username", "Find by username")}
        placeholderTextColor="#a1a1aa" className="rounded-xl bg-white/10 min-h-11 text-white text-base px-3 mb-2" />
      {!word ? null : term !== word || result.isPending ? <PageContentSkeleton section round count={3} /> :
        result.isError ? <LoadErrorState compact onRetry={result.refetch} /> :
        !people.length ? <Text className="text-zinc-400 text-sm py-4">{t("coHost.noMatches", "No matches")}</Text> :
        people.map(person => {
          const label = person.username ? "@" + person.username : person.displayName!;
          return (
            <Pressable key={person.address} disabled={busy} accessibilityRole="button"
              onPress={() => onInvite(person)} className="min-h-14 flex-row items-center gap-3">
              <Avatar uri={getAvatarUrl(person.avatarImageUrl)} size={32} name={label} />
              <Text numberOfLines={1} className="flex-1 text-white text-sm">{label}</Text>
              <Text className="text-white text-sm font-semibold">{t("coHost.invite", "Invite")}</Text>
            </Pressable>
          );
        })}
    </View>
  );
}
