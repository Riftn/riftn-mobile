import React, { memo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ButtonLoader } from "../DeHubLoader";
import GlassModal from "../ui/GlassModal";
import { KitButton } from "../page/PageKit";

interface UnfollowSheetProps {
  visible: boolean;
  username?: string;
  followLoading: boolean;
  onClose: () => void;
  onUnfollow: () => void;
  /** When true, shows "Cancel Request" instead of "Unfollow" */
  isCancelRequest?: boolean;
}

const UnfollowSheet: React.FC<UnfollowSheetProps> = memo(
  ({ visible, username, followLoading, onClose, onUnfollow, isCancelRequest = false }) => {
    const { t } = useTranslation();
    return (
      <GlassModal visible={visible} onClose={onClose} presentation="bottom">
        <View className="px-4 pb-4 pt-2" style={{ gap: 8 }}>
          <Text className="text-white text-base font-semibold text-center mb-2">
            {isCancelRequest
              ? t("follow.cancelRequestTo", { username })
              : t("follow.followingUser", { username })}
          </Text>
          <KitButton
            label={isCancelRequest ? t("postOptions.cancelRequest") : t("profileOptions.unfollow")}
            onPress={onUnfollow}
            disabled={followLoading}
            icon={followLoading ? <ButtonLoader size={16} /> : undefined}
          />
          <KitButton label={t("common.cancel")} variant="quiet" onPress={onClose} disabled={followLoading} />
        </View>
      </GlassModal>
    );
  }
);

UnfollowSheet.displayName = "UnfollowSheet";

export default UnfollowSheet;
