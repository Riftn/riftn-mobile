/**
 * A person's stream pet, drawn small by their name in Public Chat and group
 * chats. Tapping it opens a little sheet: the pet, its stage and mood, and a
 * "Give a treat" button anyone else can use once a day. Same as riftn-web
 * src/components/app/pet/ChatPetBadge.tsx.
 *
 * Their own chat messages feed it too (one snack a minute, up to 10 a day),
 * which the sheet says on your own pet.
 *
 * Every name on screen asks the shared store for its pet; those asks go out
 * as one request (services/stream-pet.service.ts).
 */
import React, { useEffect, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import { useThemeRootStyle } from "../../context/ThemeContext";
import { useAuthState } from "../../context/AuthContext";
import { toastError, toastSuccess } from "../../libs/toast";
import { formatCount } from "../../libs/format-count";
import { ScreenNames } from "../../navigation/ScreenNames";
import { PET_STAGES, readChatPet, requestChatPet, subscribeChatPets, treatChatPet, type ChatPet } from "../../services/stream-pet.service";
import PetSprite from "./PetSprite";
import { BADGE_CAP_SCALE } from "../../libs/misc";


export function useChatPet(address: string | null | undefined) {
  const { isSignedIn } = useAuthState();
  const key = String(address || "").toLowerCase();
  useEffect(() => {
    if (key) requestChatPet(key, !!isSignedIn);
  }, [key, isSignedIn]);
  return useSyncExternalStore(subscribeChatPets, () => (key ? readChatPet(key) : null), () => null);
}

/**
 * By a name the pet matches the tier badge beside it (getBadgeOpticalStyle):
 * the badge's body is 1.27 cap heights (0.72em) tall and rests on the name's
 * baseline. In the `fit` crop the pet's head-to-feet fills 90 of the box's 94
 * units (the rest is its shadow), so the box is 94/90 of the badge's height.
 * The row centres it; then it moves so the feet land on the baseline, which
 * native text puts 0.383em below the line's centre (Manrope).
 */
function namePetLayout(fontSize: number) {
  const box = (fontSize * 0.72 * BADGE_CAP_SCALE * 94) / 90;
  const feetBelowCentre = box / 2 - (box * 4) / 94;
  return { box, shift: fontSize * 0.383 - feetBelowCentre };
}

export default function ChatPetBadge({
  address,
  fontSize = 14,
  lineHeight,
  marginLeft = 3,
}: {
  address: string | null | undefined;
  /** The name's font size: the pet takes the badge's size and baseline for it. */
  fontSize?: number;
  /** The name row's line height, so a pet never makes the row taller. */
  lineHeight?: number;
  /** Space after the badge; 0 in rows that already set a gap. */
  marginLeft?: number;
}) {
  // This sits by every name in a chat and most people have no pet: those rows
  // stop here, before the sheet's hooks and state are set up for nothing.
  const pet = useChatPet(address);
  if (!pet) return null;
  return <ChatPetBadgeBody pet={pet} fontSize={fontSize} lineHeight={lineHeight ?? Math.round(fontSize * 1.4)} marginLeft={marginLeft} />;
}

function ChatPetBadgeBody({ pet, fontSize, lineHeight, marginLeft }: { pet: ChatPet; fontSize: number; lineHeight: number; marginLeft: number }) {
  const { box, shift } = namePetLayout(fontSize);
  const margin = Math.min(0, (lineHeight - box) / 2);
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { isSignedIn } = useAuthState();
  const rootStyle = useThemeRootStyle();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [chomp, setChomp] = useState(0);

  const stage = t(`streamPet.stage.${pet.stage}`);
  const toNext = pet.nextStageFood == null ? null : Math.max(0, pet.nextStageFood - pet.food);
  const nextStage = PET_STAGES[PET_STAGES.indexOf(pet.stage) + 1] ?? null;
  const mood =
    pet.mood === "asleep" ? t("streamPet.chat.asleep") : pet.mood === "hungry" ? t("streamPet.chat.hungry") : t("streamPet.chat.happy");

  const giveTreat = async () => {
    if (!isSignedIn) {
      setOpen(false);
      navigation.navigate(ScreenNames.SignIn);
      return;
    }
    setBusy(true);
    try {
      await treatChatPet(pet.owner);
      setChomp((n) => n + 1);
      toastSuccess(t("streamPet.chat.treated", { pet: pet.name }));
    } catch (err) {
      const message = String((err as Error)?.message || "");
      toastError(/today/i.test(message) ? t("streamPet.chat.alreadyToday", { pet: pet.name }) : t("streamPet.errors.failed"));
    } finally {
      setBusy(false);
    }
  };

  const treatLabel = pet.treatedToday
    ? t("streamPet.chat.treatedToday")
    : isSignedIn
      ? t("streamPet.chat.treat")
      : t("streamPet.chat.signIn");

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("streamPet.chat.open", { pet: pet.name, stage })}
        onPress={() => setOpen(true)}
        hitSlop={10}
        style={{ width: box, height: box, marginLeft, marginTop: margin, marginBottom: margin, alignSelf: "center", transform: [{ translateY: shift }] }}
      >
        <PetSprite color={pet.color} stage={pet.stage} mood={pet.mood} size={box} chomp={chomp} fit />
      </Pressable>
      <GlassModal visible={open} onClose={() => setOpen(false)} presentation="bottom" dragFromContent blurIntensity={50}>
        <View style={[{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 28, gap: 14 }, rootStyle]}>
          <View style={{ alignItems: "center" }}>
            <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.2)" }} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View className="border border-white/10 bg-white/5" style={{ width: 64, height: 64, borderRadius: 12, alignItems: "center", justifyContent: "flex-end" }}>
              <PetSprite color={pet.color} stage={pet.stage} mood={pet.mood} size={60} chomp={chomp} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text className="text-white text-base font-bold" numberOfLines={1}>{pet.name}</Text>
              <Text className="text-white/70 text-[13px]" style={{ marginTop: 2 }}>{stage} · {mood}</Text>
              {toNext != null && nextStage ? (
                <Text className="text-white/60 text-xs" style={{ marginTop: 2 }}>
                  {t("streamPet.toNext", { count: toNext, formatted: formatCount(toNext), stage: t(`streamPet.stage.${nextStage}`) })}
                </Text>
              ) : null}
            </View>
          </View>
          {pet.mine ? (
            <Text className="text-white/70 text-[13px]" style={{ lineHeight: 19 }}>{t("streamPet.chat.ownHint")}</Text>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={treatLabel}
              disabled={busy || pet.treatedToday}
              onPress={() => void giveTreat()}
              style={({ pressed }) => ({ opacity: pet.treatedToday ? 0.5 : pressed ? 0.85 : 1 })}
            >
              <View className="border border-white/15" style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 14, paddingVertical: 13, backgroundColor: "rgba(255,255,255,0.12)" }}>
                {busy ? <ActivityIndicator size="small" color="#fff" /> : null}
                <Text className="text-white text-sm font-semibold">{treatLabel}</Text>
              </View>
            </Pressable>
          )}
        </View>
      </GlassModal>
    </>
  );
}
