/**
 * A stream pet's card, the app side of web's PetCard: the pet, its name and
 * stage, how it feels, and how far it is from growing up. On the creator's
 * profile and in Live Studio.
 */
import React, { useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatCount } from "../../libs/format-count";
import { getCreatorPet, saveMyPet, petMoodKey, petPostKey, petRequestKey, PET_STAGES, type StreamPet } from "../../services/stream-pet.service";
import PetSprite from "./PetSprite";
import Icon from "../ui/Icon";
import LateArrival from "../common/LateArrival";
import { toastError, toastSuccess } from "../../libs/toast";

export function PetCard({ pet, own = false, className, onHide }: { pet: StreamPet; own?: boolean; className?: string; onHide?: () => void }) {
  const { t } = useTranslation();
  const mood = petMoodKey(pet, own);
  const percent = Math.round(pet.progress * 100);
  const toNext = pet.nextStageFood == null ? 0 : Math.max(0, pet.nextStageFood - pet.food);
  const nextStage = pet.nextStageFood == null ? null : PET_STAGES[pet.stageIndex + 1];
  const hours = Math.floor(pet.streamedMinutes / 60);
  const requests = petRequestKey(pet, own);
  const post = petPostKey(pet, own);

  return (
    <View testID="stream-pet-card" className={`rounded-2xl border border-white/10 bg-white/5 p-4 ${className || ""}`}>
      <View className="flex-row items-center gap-4">
        <View className="h-24 w-24 items-center justify-end rounded-xl border border-white/10 bg-white/5">
          <PetSprite color={pet.color} stage={pet.stage} mood={pet.mood} size={88} />
        </View>
        <View className="flex-1 min-w-0">
          <View className="flex-row flex-wrap items-center gap-2">
            <Text numberOfLines={1} className="text-white text-base font-semibold">{pet.name}</Text>
            <View className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5">
              <Text className="text-white/80 text-[11px]">{t(`streamPet.stage.${pet.stage}`)}</Text>
            </View>
            {onHide ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={t("profileCards.hideFromProfile")}
                hitSlop={8}
                onPress={onHide}
                className="ml-auto h-8 w-8 items-center justify-center rounded-full"
              >
                <Icon name="EyeOff" size={16} color="rgba(255,255,255,0.55)" />
              </TouchableOpacity>
            ) : null}
          </View>
          <Text className="text-white/70 text-sm mt-1 leading-5">{t(mood.key, { hours: mood.hours })}</Text>
          <Text className="text-white/45 text-[11px] mt-1">
            {t("streamPet.snacks", { count: pet.food, formatted: formatCount(pet.food) })}
            {hours > 0 ? ` · ${t("streamPet.hoursStreamed", { count: hours, formatted: formatCount(hours) })}` : ""}
          </Text>
          {post ? (
            <Text testID="stream-pet-post" className={`${post.fed ? "text-white/75" : "text-white/45"} text-[11px] mt-0.5`}>
              {t(post.key)}
            </Text>
          ) : null}
          {requests ? (
            <Text testID="stream-pet-requests" className="text-white/45 text-[11px] mt-0.5">
              {requests.count != null
                ? t(requests.key, { count: requests.count, formatted: formatCount(requests.count) })
                : t(requests.key)}
            </Text>
          ) : null}
          {(own || pet.chatFoodToday > 0) && pet.mood !== "egg" ? (
            <Text testID="stream-pet-chat" className="text-white/45 text-[11px] mt-0.5">
              {t("streamPet.chatToday", { done: formatCount(pet.chatFoodToday), cap: formatCount(pet.chatSnacksPerDay) })}
            </Text>
          ) : null}
        </View>
      </View>
      {nextStage ? (
        <>
          <View className="mt-4 h-2 rounded-full bg-white/10 border border-white/10 overflow-hidden">
            <View className="h-full rounded-full bg-white" style={{ width: `${Math.max(percent, pet.progress > 0 ? 3 : 0)}%` }} />
          </View>
          <Text className="text-white/60 text-[11px] mt-2 text-right">
            {t("streamPet.toNext", { count: toNext, formatted: formatCount(toNext), stage: t(`streamPet.stage.${nextStage}`) })}
          </Text>
        </>
      ) : null}
    </View>
  );
}

/** A creator's pet on their profile. Nothing for someone without one, or who keeps it off their profile. */
export default function ProfilePetCard({ address, own, className }: { address?: string | null; own?: boolean; className?: string }) {
  const { data } = useQuery({
    queryKey: ["creator-pet", (address || "").toLowerCase()],
    queryFn: () => getCreatorPet(address || ""),
    enabled: !!address,
    staleTime: 60_000,
    retry: false,
  });
  const { t } = useTranslation();
  const qc = useQueryClient();
  // The owner tucks it away from here; Settings > Privacy brings it back.
  const hide = useMutation({
    mutationFn: () => saveMyPet({ showOnProfile: false }),
    onSuccess: () => {
      qc.setQueryData(["creator-pet", (address || "").toLowerCase()], null);
      void qc.invalidateQueries({ queryKey: ["my-stream-pet"] });
      toastSuccess(t("profileCards.hidden"));
    },
    onError: (error) => toastError(error, t("settings.failedUpdateSetting")),
  });
  const [late] = useState(!data);
  if (!data) return null;
  return (
    <LateArrival late={late}>
      <PetCard pet={data} own={own} className={className} onHide={own ? () => hide.mutate() : undefined} />
    </LateArrival>
  );
}
