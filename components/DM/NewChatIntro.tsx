/**
 * NewChatIntro — Shown when opening a chat with someone for the first time
 * (before a conversation has been created).
 *
 * Displays the peer's profile info and DM policy details so the user knows
 * what to expect before sending the first message:
 *   - Avatar, display name, username
 *   - DM status (enabled / disabled)
 *   - Per-message fee (if any)
 *   - Free access indicator
 *   - Block status
 */
import React, { memo } from "react";
import { View, Text } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import PersonAvatar from "../common/PersonAvatar";

interface PeerInfo {
  address?: string;
  displayName?: string;
  username?: string;
  avatarImageUrl?: string;
}

interface DmPolicyInfo {
  dmEnabled: boolean;
  dmDisabledReason?: string | null;
  perMessageFee: number;
  hasFreeAccess: boolean;
  isBlocked: boolean;
}

interface NewChatIntroProps {
  peer: PeerInfo;
  policy: DmPolicyInfo;
}

const InfoRow: React.FC<{
  icon: string;
  iconColor: string;
  text: string;
  subtext?: string;
}> = ({ icon, iconColor, text, subtext }) => (
  <View className="flex-row items-center py-1.5">
    <View className="w-7 items-center">
      <Ionicons name={icon as any} size={16} color={iconColor} />
    </View>
    <View className="flex-1 ml-1">
      <Text className="text-[13px] text-theme-neutrals-200">{text}</Text>
      {subtext ? (
        <Text className="text-[11px] text-theme-neutrals-500 mt-0.5">{subtext}</Text>
      ) : null}
    </View>
  </View>
);

const NewChatIntroComponent: React.FC<NewChatIntroProps> = ({
  peer,
  policy,
}) => {
  const { t } = useTranslation();
  const name =
    peer.displayName ||
    peer.username ||
    t("dm.user");

  return (
    <Animated.View
      entering={FadeIn.duration(300)}
      className="flex-1 items-center justify-center px-6 pb-4"
    >
      <View className="items-center mb-4">
        <PersonAvatar person={peer} uri={peer.avatarImageUrl} size={72} name={name} />
        <Text className="text-white text-[18px] font-semibold mt-3">
          {name}
        </Text>
        {peer.username && peer.displayName ? (
          <Text className="text-theme-neutrals-400 text-[13px] mt-0.5">
            @{peer.username}
          </Text>
        ) : null}
      </View>

      {/* Said only when something is in the way or costs money: a free, open
          chat needs no list of things that are fine. */}
      <View className="w-full max-w-[300px]">
        {policy.dmEnabled ? null : (
          <InfoRow
            icon="chatbubble-ellipses-outline"
            iconColor="#F4F4F5"
            text={t("dm.dmsClosed")}
            subtext={policy.dmDisabledReason || t("dm.notAccepting")}
          />
        )}

        {/* Per-message fee */}
        {policy.perMessageFee > 0 && (
          <>
            {policy.hasFreeAccess ? (
              <InfoRow
                icon="shield-checkmark"
                iconColor="#F4F4F5"
                text={t("dm.freeAccessGranted")}
                subtext={t("dm.normallyFee", { fee: policy.perMessageFee })}
              />
            ) : (
              <InfoRow
                icon="diamond"
                iconColor="#F4F4F5"
                text={t("dm.feePerMessage", { fee: policy.perMessageFee })}
                subtext={t("dm.eachMessagePaid")}
              />
            )}
          </>
        )}

        {/* Block status */}
        {policy.isBlocked && (
          <InfoRow
            icon="ban-outline"
            iconColor="#F4F4F5"
            text={t("dm.youBlocked")}
            subtext={t("dm.unblockToSend")}
          />
        )}
      </View>
    </Animated.View>
  );
};

export default memo(NewChatIntroComponent);
