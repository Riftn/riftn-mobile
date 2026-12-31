import React, { useState } from "react";
import { Share, Text, TextInput, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";
import Icon from "../ui/Icon";
import PageContentSkeleton from "../common/PageContentSkeleton";
import LoadErrorState from "../ui/LoadErrorState";
import { ButtonLoader } from "../DeHubLoader";
import { KitButton, useKitColors } from "../page/PageKit";
import { useListInviteLinks } from "../../hooks/useListInvites";
import { FIELD_TEXT } from "../../theme/inputs";
import { MAX_GROUP_NAME, type FollowGroup } from "../../libs/follow-groups";
import type { ListLook } from "../../libs/follow-group-looks";
import { toastError, toastSuccess } from "../../libs/toast";
import { ShareLinks } from "../../navigation/linking.config";
import { closeListInvite, saveListInvite } from "../../services/list-invites.service";

/** A link to one list. Whoever opens it decides themselves whether to join. */
export default function ListInviteView({ group, name, me, look }: {
  group: FollowGroup;
  name: string;
  me: string;
  look?: ListLook;
}) {
  const { t } = useTranslation();
  const kit = useKitColors();
  const invites = useListInviteLinks(me);
  const link = invites.data?.links.find((l) => l.listId === group.id);
  const [draft, setDraft] = useState<string>();
  const shown = draft ?? link?.title ?? name;
  const refresh = () => invites.refetch();
  const failed = (error: any) => { toastError(error?.message || t("common.somethingWentWrong")); };
  const save = useMutation({ mutationFn: () => saveListInvite(group.id, shown.trim(), look), onSuccess: refresh, onError: failed });
  const close = useMutation({
    mutationFn: () => closeListInvite(group.id),
    onSuccess: async () => { await refresh(); toastSuccess(t("network.invite.closed")); },
    onError: failed,
  });
  const url = link ? ShareLinks.listInvite(link.token) : "";
  const copy = async () => { await Clipboard.setStringAsync(url); toastSuccess(t("communities.linkCopied")); };
  const share = () => { Share.share({ message: url }).catch(() => { /* closed without sharing */ }); };
  const busy = (on: boolean) => (on ? <ButtonLoader size={16} /> : undefined);
  const unnamed = !shown.trim();

  if (!invites.data) {
    return invites.isError && !invites.isFetching
      ? <LoadErrorState art="accounts" onRetry={() => void refresh()} />
      : <PageContentSkeleton section count={2} />;
  }
  return (
    <View className="px-4" style={{ gap: 12 }}>
      <Text className="text-theme-neutrals-400 text-[13px] leading-[18px]">{t("network.invite.hint")}</Text>
      <View style={{ gap: 6 }}>
        <Text className="text-white text-[13px] font-semibold">{t("network.invite.nameLabel")}</Text>
        <View className="flex-row" style={{ gap: 8 }}>
          <TextInput
            value={shown}
            onChangeText={setDraft}
            maxLength={MAX_GROUP_NAME}
            accessibilityLabel={t("network.invite.nameLabel")}
            className="flex-1 bg-white/5 border border-white/10 rounded-[12px] px-3 text-white text-[15px]"
            style={[FIELD_TEXT, { height: 42 }]}
          />
          {link && shown.trim() !== link.title ? (
            <KitButton label={t("common.save")} icon={busy(save.isPending)} disabled={unnamed || save.isPending} onPress={() => save.mutate()} />
          ) : null}
        </View>
        <Text className="text-theme-neutrals-400 text-[12px] leading-4">{t("network.invite.nameHint")}</Text>
      </View>
      {link ? (
        <>
          <View className="border border-white/10 rounded-[12px] px-3 py-3">
            <Text className="text-white text-[13px]" numberOfLines={1}>{url.replace(/^https?:\/\//, "")}</Text>
          </View>
          <View className="flex-row" style={{ gap: 8 }}>
            <KitButton label={t("communities.copyLink")} icon={<Icon name="Copy" size={16} color={kit.activeInk} />} onPress={copy} style={{ flex: 1 }} />
            <KitButton variant="quiet" label={t("communities.shareLink")} icon={<Icon name="Share2" size={16} color="#fff" />} onPress={share} style={{ flex: 1 }} />
          </View>
          <KitButton variant="quiet" label={t("network.invite.close")} icon={busy(close.isPending)} disabled={close.isPending} onPress={() => close.mutate()} />
        </>
      ) : (
        <KitButton label={t("network.invite.create")} icon={busy(save.isPending)} disabled={unnamed || save.isPending} onPress={() => save.mutate()} />
      )}
    </View>
  );
}
