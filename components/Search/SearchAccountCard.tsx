import { useTranslation as _useCopy } from 'react-i18next';
import React, { FC, useCallback } from "react";
import { View, Text, TouchableOpacity} from "react-native";
import SmartImage from "../common/SmartImage";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { useUser } from "../../context/AuthContext";
import { getAvatarUrl } from "../../libs/misc";
import { formatCompactNumber } from "../../libs/numbers.util";
import { getBadgeUrlFor } from "../../libs/misc";
import { useSearchFollowState } from "../../hooks/useSearchFollowState";
import Avatar from "../common/Avatar";
import GlassFollowButton from "../ui/GlassFollowButton";
import { reportActionError } from "../../libs/error-feedback";
import type { SearchAccountResult } from "../../services/search.service";
import { parseFollowLists } from "../../libs/profile-privacy";
import type { FollowState } from "./SearchAccountChip";
import { holdPerson } from "../../libs/item-menu";
import NameBadge from "../common/NameBadge";
import { countWord } from '../../libs/count-word';

interface SearchAccountCardProps {
  account: SearchAccountResult;
  onFollowChange?: (address: string, newState: FollowState) => void;
  /** The list ends here: no line under it. */
  last?: boolean;
  /** Only the picture, name and handle, for the list shown while typing. */
  brief?: boolean;
}

const SearchAccountCard: FC<SearchAccountCardProps> = ({ account, onFollowChange, last, brief }) => {
  const { t: _copy } = _useCopy();
  const { showUserProfile } = useUserProfileSheet();
  const authUser = useUser() as { address?: string } | null;
  const myAddress = authUser?.address;

  const isOwnAccount = !!(
    myAddress &&
    account.address &&
    myAddress.toLowerCase() === account.address.toLowerCase()
  );

  const { isFollowing, isPending, isLoading: followLoading, toggle } = useSearchFollowState(account.address, {
    isFollowing: !!account.isFollowing,
    isFollowRequestPending: !!account.isFollowRequestPending,
  });

  const handlePress = useCallback(() => {
    const identifier = account.username || account.address;
    if (!identifier) return;
    showUserProfile(identifier);
  }, [account.username, account.address, showUserProfile]);

  const handleFollowToggle = useCallback(async () => {
    if (!myAddress || !account.address || isOwnAccount || followLoading) return;
    try {
      const next = await toggle();
      if (next) onFollowChange?.(account.address, { isFollowing: next.isFollowing, isFollowRequestPending: !!next.isFollowRequestPending });
    } catch (e) {
      console.error("[SearchAccountCard] follow error", e);
      reportActionError(e, _copy("copy.fb6a282ca6d7", { defaultValue: "Couldn't update follow" }));
    }
  }, [myAddress, account.address, isOwnAccount, followLoading, toggle, onFollowChange, _copy]);

  const username = account.username || _copy("copy.b23a6a8439c0", { defaultValue: "unknown" });
  const displayName = account.displayName || username;
  const avatarSrc = getAvatarUrl(account.avatarImageUrl || "");
  const displayAvatar = avatarSrc && avatarSrc !== "default-avatar" ? avatarSrc : undefined;
  const followers = account.followers ?? 0;
  const showCount = isOwnAccount || parseFollowLists(account.customs).showCounts;
  // A line break in a bio left the second line as three dots.
  const aboutMe = (account.aboutMe || "").replace(/\s+/g, " ").trim();
  // Balance and grandfathered tier together, so a result row wears the badge
  // its owner wears on their own profile.
  const badgeImg = account.hideBadgeAndBalance ? undefined : getBadgeUrlFor(account);

  const renderFollowButton = () => {
    if (isOwnAccount) return null;
    return (
      <GlassFollowButton
        isFollowing={isFollowing}
        isPending={isPending}
        isLoading={followLoading}
        onPress={handleFollowToggle}
        className="px-4"
      />
    );
  };

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={handlePress}
      onLongPress={() => holdPerson(account, handlePress)}
      className={`${brief ? "py-2.5" : "py-3"} flex-row items-center ${last ? "" : "border-b border-theme-neutrals-800"}`}
    >
      <Avatar uri={displayAvatar} size={brief ? 40 : 48} name={displayName} />
      <View className="flex-1 ml-3 mr-2">
        <View className="flex-row items-center">
          <Text
            className="text-white font-semibold text-sm"
            style={{ flexShrink: 1, minWidth: 0 }}
            numberOfLines={1}
          >
            {displayName}
          </Text>
          <NameBadge address={account.address} badge={badgeImg} size={14} lineHeight={20} />
        </View>
        <Text className="text-theme-neutrals-400 text-xs mt-0.5" numberOfLines={1}>
          @{username}{showCount && !brief ? ` · ${formatCompactNumber(followers)}${countWord(_copy("copy.916a8b871759", { defaultValue: " followers" }), followers)}` : ""}
        </Text>
        {aboutMe && !brief ? (
          <Text className="text-theme-neutrals-400 text-xs mt-1" numberOfLines={2}>
            {aboutMe}
          </Text>
        ) : null}
      </View>
      {brief ? null : renderFollowButton()}
    </TouchableOpacity>
  );
};

export default React.memo(SearchAccountCard);
