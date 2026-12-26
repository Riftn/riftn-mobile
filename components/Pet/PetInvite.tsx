/**
 * "Bring a pet?" while someone sets up a live, the app side of web's PetInvite.
 * They pick one of three eggs and one tap puts it on the stream; someone whose pet is hidden
 * is asked to show it instead. The pet is never put on a live without that tap.
 * "Not now" keeps the question away for a month on this phone.
 */
import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toastError } from "../../libs/toast";
import { getMyPet, hatchPet, PET_COLORS, saveMyPet, type MyPet, type PetLook, type StreamPet } from "../../services/stream-pet.service";
import PetLookPicker from "./PetLookPicker";
import PetSprite from "./PetSprite";

const KEY = ["my-stream-pet"];
const HIDE_KEY = "riftn.petInvite.hiddenAt";
const HIDE_MS = 30 * 24 * 60 * 60 * 1000;
/** Starter names; the streamer renames it in Live Studio. */
const NAMES = ["Pip", "Mochi", "Biscuit", "Nova", "Ziggy", "Miso", "Pixel", "Waffle"];

const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

function InviteButton({ label, primary = false, disabled, onPress }: { label: string; primary?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={{ top: 6, bottom: 6 }}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: disabled ? 0.45 : pressed ? 0.85 : 1 })}
    >
      <View style={{ height: 34, borderRadius: 10, paddingHorizontal: 14, justifyContent: "center", backgroundColor: primary ? "hsl(0, 0%, 100%)" : "hsla(0, 0%, 100%, 0.14)" }}>
        <Text style={{ fontSize: 13, fontWeight: "600", color: primary ? "hsl(240, 6%, 7%)" : "hsl(0, 0%, 100%)" }}>{label}</Text>
      </View>
    </Pressable>
  );
}

export default function PetInvite() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  // Hidden until the phone says otherwise, so a dismissed card never flashes up.
  const [hidden, setHidden] = useState(true);
  const [brought, setBrought] = useState<StreamPet | null>(null);
  const [starter] = useState(() => ({ name: pick(NAMES), color: pick(PET_COLORS) }));

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(HIDE_KEY)
      .catch(() => null)
      .then((at) => {
        if (alive) setHidden(Date.now() - Number(at || 0) < HIDE_MS);
      });
    return () => {
      alive = false;
    };
  }, []);

  const { data } = useQuery({ queryKey: KEY, queryFn: getMyPet, staleTime: 30_000, retry: false, enabled: !hidden });
  const mine = data?.pet ?? null;
  const eggs = data?.eggs ?? [];
  const [picked, setPicked] = useState<PetLook | null>(null);
  const look = picked ?? eggs[0] ?? "halo";

  const bring = useMutation({
    mutationFn: async () => {
      const pet = mine ?? (await hatchPet({ ...starter, look, showOnStream: true }));
      return pet && !pet.showOnStream ? saveMyPet({ showOnStream: true }) : pet;
    },
    onSuccess: (pet) => {
      if (!pet) return;
      setBrought(pet);
      qc.setQueryData<MyPet>(KEY, (prev) => ({ feeders: prev?.feeders ?? [], eggs: prev?.eggs ?? [], pet }));
    },
    onError: (err) => toastError(err, t("streamPet.errors.failed")),
  });

  if (hidden || !data || (mine?.showOnStream && !brought)) return null;
  const pet = brought ?? mine;
  const choosing = !pet && eggs.length > 0;

  return (
    <View testID="pet-invite" className="dark-surface mx-3 mb-2 flex-row items-center rounded-xl bg-black/60 p-3" style={{ gap: 12 }}>
      {choosing ? null : <PetSprite look={pet?.look ?? look} color={pet?.color ?? starter.color} stage={pet?.stage ?? "egg"} mood={pet?.mood ?? "egg"} size={64} />}
      <View className="flex-1">
        <Text className="text-white text-sm font-semibold">
          {brought
            ? t("streamPet.invite.done", { pet: brought.name })
            : mine
              ? t("streamPet.invite.showTitle", { pet: mine.name })
              : t("streamPet.invite.title")}
        </Text>
        {brought ? null : (
          <>
            {mine ? null : <Text className="text-white/70 text-xs mt-0.5">{t("streamPet.invite.body")}</Text>}
            {choosing ? (
              <View className="my-3">
                <PetLookPicker looks={eggs} value={look} onChange={setPicked} disabled={bring.isPending} />
              </View>
            ) : null}
            <View className="flex-row flex-wrap mt-2" style={{ gap: 8 }}>
              <InviteButton primary disabled={bring.isPending} label={mine ? t("streamPet.invite.show") : t("streamPet.invite.bring")} onPress={() => bring.mutate()} />
              <InviteButton
                disabled={bring.isPending}
                label={t("streamPet.invite.notNow")}
                onPress={() => {
                  AsyncStorage.setItem(HIDE_KEY, String(Date.now())).catch(() => undefined);
                  setHidden(true);
                }}
              />
            </View>
          </>
        )}
      </View>
    </View>
  );
}
