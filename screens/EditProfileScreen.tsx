import MentionSuggestions from "../components/common/MentionSuggestions";
import { useMentions } from "../hooks/useMentions";
import { CharCount } from "../components/ui/CharCount";
import { useTranslation as _useCopy } from 'react-i18next';
import { useQueryClient } from "@tanstack/react-query";
import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
import React, { useCallback, useMemo, useRef, useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useGateToHome } from "../hooks/useGateToHome";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
} from "react-native";
import SmartImage from "../components/common/SmartImage";
import { BrandMark } from "../components/ui/BrandMark";
import { useUser, useAuthState, useAuthActions } from "../context/AuthContext";
import { getAvatarUrl, getCoverUrl } from "../libs/misc";

/** Matches the Avatar `size={88}` below. */
const EDIT_AVATAR_PT = 88;

import Avatar from "../components/common/Avatar";
import Icon from "../components/ui/Icon";
import { AVATAR_RATIO, useCoverEditor } from "../components/Profile/useCoverEditor";
import AccountTypeSection from "../components/Profile/AccountTypeSection";
import ProfileSongSection from "../components/Profile/ProfileSongSection";
import ProfileExperienceSection from "../components/Profile/ProfileExperienceSection";
import AutoSaveStatus from "../components/ui/AutoSaveStatus";
import { useAutoSave, AUTO_SAVE_TYPING_MS } from "../hooks/useAutoSave";
import { openCroppedImagePicker, resizeAndCompress, createRNImageFile, AVATAR_UPLOAD_SIDE } from "../libs/assets.util";
import { runWithPermissions } from "../libs/permissions.util";
import { AuthService } from "../services/auth.service";
import { getAccountProfile } from "../services/user.service";
import CustomSwitch from "../components/ui/CustomSwitch";
import { readPublicTimeZone } from "../hooks/useProfileLocalTime";
import { toastError } from "../libs/toast";
import ScreenHeader from "../components/ScreenHeader";
import { ScenePane } from "../components/page/PageKit";
import { useKeyboardOffset } from "../hooks/useKeyboardLayout";
import { useScrollFieldIntoView } from "../hooks/useScrollFieldIntoView";
import { useDebounceCallback } from "../hooks/useDebounceCallback";
import { validateSocial } from "../libs/links.utils";
import { isReservedUsername } from "../libs/reserved-usernames";
import {
  mergeSocialFollowers,
  readSocialFollowerInputs,
  sameSocialFollowerInputs,
  sanitizeFollowerInput,
  type SocialFollowerInputs,
  type SocialPlatform,
} from "../libs/social-reach";
import type { ProfileField } from "../components/Profile/ProfileFieldsList";
import { saveProfileFields } from "../services/profile-fields.service";
import { openPostBgPicker } from "../components/Profile/PostBgPicker";
import { avatarSettings, type AvatarAsset } from "../libs/avatar-nft";
import { NftPhoto } from "../components/Profile/NftPhoto";
import ProfileImageMenu, { useProfileImageMenu, type ProfileImageKind } from "../components/Profile/ProfileImageMenu";
import ProfileFieldsEditor, { fieldsKey, hasUnverifiedLink, rowToField, rowsOf, type FieldRow } from "../components/Profile/ProfileFieldsEditor";
import GithubLinkRow from "../components/Profile/GithubLinkRow";
import { SettingsFieldLabel, SettingsLinkRow, SettingsToggleRow } from "../components/Settings/SettingsPrimitives";
import {
  TWITTER_SVG_XML,
  INSTAGRAM_SVG_XML,
  TIKTOK_SVG_XML,
  YOUTUBE_SVG_XML,
  DISCORD_SVG_XML,
  TELEGRAM_SVG_XML,
  FACEBOOK_SVG_XML,
} from "../config/socialIcons";

const BIO_MAX = 160;

type SocialField = {
  key: string;
  label: string;
  platform: "x" | "instagram" | "tiktok" | "youtube" | "discord" | "telegram" | "facebook";
  /** The platform's id in libs/social-reach, which keys its follower count. */
  reach: SocialPlatform;
  svg: string;
  placeholder: string;
  value: string;
  setter: (v: string) => void;
};

const EditProfileScreen = () => {
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  // The KeyboardAvoidingView's frame is measured from its parent, so the
  // ScreenHeader above it is already counted. Only the status-bar inset is
  // added, on both platforms.
  const keyboardOffset = useKeyboardOffset();
  // The social-link rows are the last thing on a long form; focusing one
  // raised the keyboard straight over it. Each row (link + follower count) is
  // scrolled clear of the keyboard when either of its inputs takes focus.
  const { scrollViewProps, scrollIntoView } = useScrollFieldIntoView();
  const socialRowRefs = useRef<Record<string, View | null>>({});
  const user = useUser();
  const { isSignedIn, needsUsername } = useAuthState();
  const queryClient = useQueryClient();
  const { refreshUser, patchUser } = useAuthActions();
  const allow = isSignedIn && !needsUsername;
  useGateToHome(allow);

  const [displayName, setDisplayName] = useSurfaceDraft<string>("screens/EditProfileScreen.tsx:displayName", user?.displayName || "");
  const [username, setUsername] = useSurfaceDraft<string>("screens/EditProfileScreen.tsx:username", user?.username || "");
  const [aboutMe, setAboutMe] = useSurfaceDraft<string>("screens/EditProfileScreen.tsx:aboutMe", user?.aboutMe || "");
  const bioMentions = useMentions(aboutMe, (value) => setAboutMe(value.slice(0, BIO_MAX)));
  const [twitterLink, setTwitterLink] = useSurfaceDraft<string>("screens/EditProfileScreen.tsx:twitterLink", user?.twitterLink || "");
  const [instagramLink, setInstagramLink] = useSurfaceDraft<string>("screens/EditProfileScreen.tsx:instagramLink", user?.instagramLink || "");
  const [tiktokLink, setTiktokLink] = useSurfaceDraft<string>("screens/EditProfileScreen.tsx:tiktokLink", user?.tiktokLink || "");
  const [youtubeLink, setYoutubeLink] = useSurfaceDraft<string>("screens/EditProfileScreen.tsx:youtubeLink", user?.youtubeLink || "");
  const [discordLink, setDiscordLink] = useSurfaceDraft<string>("screens/EditProfileScreen.tsx:discordLink", user?.discordLink || "");
  const [telegramLink, setTelegramLink] = useSurfaceDraft<string>("screens/EditProfileScreen.tsx:telegramLink", user?.telegramLink || "");
  const [facebookLink, setFacebookLink] = useSurfaceDraft<string>("screens/EditProfileScreen.tsx:facebookLink", user?.facebookLink || "");
  const storedTimeZone = readPublicTimeZone(user?.customs?.publicTimeZone);
  const [publicTimeZone, setPublicTimeZone] = useState<string | null>(null);
  const selectedTimeZone = publicTimeZone ?? storedTimeZone;
  const timeZoneChanged = selectedTimeZone !== storedTimeZone;
  const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  // Self-reported follower counts for the linked socials, feeding the profile's
  // total reach. They live in `customs`, which the API replaces wholesale, so
  // a save resends the whole blob around the counts.
  const [socialFollowers, setSocialFollowers] = useSurfaceDraft<SocialFollowerInputs>("screens/EditProfileScreen.tsx:socialFollowers", () =>
    readSocialFollowerInputs((user as any)?.customs)
  );
  const setFollowerInput = useCallback((platform: SocialPlatform, value: string) => {
    setSocialFollowers((prev) => ({ ...prev, [platform]: sanitizeFollowerInput(value) }));
  }, [setSocialFollowers]);

  const [checkOpen, setCheckOpen] = useState(false);
  const [localAvatar, setLocalAvatar] = useState<string | null>(null);
  const [localCover, setLocalCover] = useState<string | null>(null);
  // Delete on the picture / banner hold menu: cleared on screen now, saved straight after.
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [removeCover, setRemoveCover] = useState(false);
  // The picked picture stays on screen after it uploads (no flash back to an
  // old CDN copy); these mark the ones already sent so they don't go again.
  const nftPhoto = useRef<{ uri: string; owner: string; asset: AvatarAsset } | null>(null);
  const [sentAvatar, setSentAvatar] = useState<string | null>(null);
  const [sentCover, setSentCover] = useState<string | null>(null);
  const newAvatar = localAvatar && localAvatar !== sentAvatar ? localAvatar : null;
  const newCover = localCover && localCover !== sentCover ? localCover : null;
  const imageMenu = useProfileImageMenu();
  const [saving, setSaving] = useState(false);
  const [processingAvatar, setProcessingAvatar] = useState(false);
  const [processingCover, setProcessingCover] = useState(false);
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);
  const [socialErrors, setSocialErrors] = useState<Record<string, string | undefined>>({});

  // Explicit sizes — this avatar renders at 88pt and the cover is full-bleed,
  // both larger than getAvatarUrl's feed-row default. The cover strip is
  // full-bleed, so it follows the live window width.
  const { width: EDIT_COVER_WIDTH_PT } = useWindowDimensions();
  const avatarUrl = useMemo(
    () => getAvatarUrl(user?.avatarImageUrl, EDIT_AVATAR_PT),
    [user?.avatarImageUrl],
  );
  const coverUrl = useMemo(
    () => getCoverUrl(user?.coverImageUrl, EDIT_COVER_WIDTH_PT),
    [user?.coverImageUrl, EDIT_COVER_WIDTH_PT],
  );

  const initial = useMemo(
    () => ({
      displayName: user?.displayName || "",
      username: user?.username || "",
      aboutMe: user?.aboutMe || "",
      twitterLink: user?.twitterLink || "",
      instagramLink: user?.instagramLink || "",
      tiktokLink: user?.tiktokLink || "",
      youtubeLink: user?.youtubeLink || "",
      discordLink: user?.discordLink || "",
      telegramLink: user?.telegramLink || "",
      facebookLink: user?.facebookLink || "",
      socialFollowers: readSocialFollowerInputs((user as any)?.customs),
    }),
    [user]
  );

  // Profile fields — four label/value rows, saved through their own endpoint
  // because that save is when the server checks links for a rel="me".
  const storedFields: ProfileField[] = Array.isArray((user as any)?.profileFields) ? (user as any).profileFields : [];
  const [fieldRows, setFieldRows] = useState<FieldRow[]>(() => rowsOf(storedFields));
  const fieldsChanged = fieldsKey(fieldRows.map(rowToField)) !== fieldsKey(storedFields);

  const isDirty = useMemo(() => {
    return (
      fieldsChanged ||
      timeZoneChanged ||
      displayName.trim() !== initial.displayName.trim() ||
      username.trim() !== initial.username.trim() ||
      aboutMe.trim() !== initial.aboutMe.trim() ||
      twitterLink.trim() !== initial.twitterLink.trim() ||
      instagramLink.trim() !== initial.instagramLink.trim() ||
      tiktokLink.trim() !== initial.tiktokLink.trim() ||
      youtubeLink.trim() !== initial.youtubeLink.trim() ||
      discordLink.trim() !== initial.discordLink.trim() ||
      telegramLink.trim() !== initial.telegramLink.trim() ||
      facebookLink.trim() !== initial.facebookLink.trim() ||
      !sameSocialFollowerInputs(socialFollowers, initial.socialFollowers) ||
      !!newAvatar ||
      !!newCover ||
      removeAvatar ||
      removeCover
    );
  }, [
    displayName, username, aboutMe,
    twitterLink, instagramLink, tiktokLink, youtubeLink, discordLink, telegramLink, facebookLink,
    socialFollowers, newAvatar, newCover, removeAvatar, removeCover, initial, fieldsChanged, timeZoneChanged,
  ]);

  const runUsernameCheck = useDebounceCallback(async (name: string) => {
    if (!name || name.trim() === initial.username.trim()) {
      setUsernameAvailable(null);
      setCheckingUsername(false);
      return;
    }
    // Names that collide with a web route leave the profile unreachable at
    // dehub.io/:username. Checked before the availability call, which reports
    // every one of them as free.
    if (isReservedUsername(name)) {
      setUsernameAvailable(false);
      setCheckingUsername(false);
      return;
    }
    setCheckingUsername(true);
    try {
      const res = await AuthService.checkUsernameAvailability(name.trim());
      setUsernameAvailable(res.available);
    } catch {
      setUsernameAvailable(null);
    } finally {
      setCheckingUsername(false);
    }
  }, 450);

  useEffect(() => {
    runUsernameCheck(username);
  }, [username]);

  const handlePickAvatar = useCallback(async () => {
    try {
      setProcessingAvatar(true);
      await runWithPermissions(["photos"], async () => {
        const picked = await openCroppedImagePicker({
          width: AVATAR_UPLOAD_SIDE,
          height: AVATAR_UPLOAD_SIDE,
          circle: false,
          quality: 0.9,
          forceJpg: true,
          keepGif: true,
        });
        if (!picked) return;
        setRemoveAvatar(false);
        setLocalAvatar(picked);
        const manip = await resizeAndCompress(picked, {
          width: AVATAR_UPLOAD_SIDE,
          height: AVATAR_UPLOAD_SIDE,
          compress: 0.9,
          format: "jpeg",
        });
        setLocalAvatar(manip);
      });
    } catch (e) {
      toastError(e, t("settings.avatarUpdateFailed"));
      setLocalAvatar(null);
    } finally {
      setProcessingAvatar(false);
    }
  }, []);

  // A pasted image comes in already cropped (ProfileImageMenu); size it like a picked one.
  const handlePasted = useCallback(async (kind: ProfileImageKind, uri: string) => {
    const isAvatar = kind === "avatar";
    const setLocal = isAvatar ? setLocalAvatar : setLocalCover;
    const setProcessing = isAvatar ? setProcessingAvatar : setProcessingCover;
    try {
      setProcessing(true);
      (isAvatar ? setRemoveAvatar : setRemoveCover)(false);
      setLocal(uri);
      const manip = await resizeAndCompress(uri, isAvatar
        ? { width: AVATAR_UPLOAD_SIDE, height: AVATAR_UPLOAD_SIDE, compress: 0.9, format: "jpeg" }
        : { width: 1500, height: 500, compress: 0.85, format: "jpeg" });
      setLocal(manip);
    } catch (e) {
      toastError(e, t(isAvatar ? "settings.avatarUpdateFailed" : "settings.coverUpdateFailed"));
      setLocal(null);
    } finally {
      setProcessing(false);
    }
  }, [t]);

  const { pickCover, editCurrent: editCover, editor: coverEditor } = useCoverEditor(useCallback((uri: string) => { void handlePasted("cover", uri); }, [handlePasted]));
  const { editCurrent: editAvatar, editor: avatarEditor } = useCoverEditor(useCallback((uri: string) => { void handlePasted("avatar", uri); }, [handlePasted]), AVATAR_RATIO);
  const handlePickCover = useCallback(async () => {
    try {
      await runWithPermissions(["photos"], pickCover);
    } catch (e) {
      toastError(e, t("settings.coverUpdateFailed"));
    }
  }, [pickCover, t]);

  // A changed username has to be positively cleared before it is sent. The
  // answer is null for the whole debounce window, so it waits for a clear
  // "available"; everything else on the form still saves meanwhile.
  const usernameEdited = username.trim() !== initial.username.trim();
  const usernameSavable =
    usernameEdited && !checkingUsername && usernameAvailable === true && !isReservedUsername(username);
  // A custom field needs its label before the fields can go.
  const fieldsBlocked = fieldRows.some((r) => r.preset === "custom" && r.value.trim() && !r.name.trim());
  const fieldRowsRef = useRef(fieldRows);
  fieldRowsRef.current = fieldRows;

  const saveNow = useCallback(async (): Promise<boolean> => {
    const prevUserSnapshot = user;
    try {
      setSaving(true);
      const tw = validateSocial("x", twitterLink);
      const ig = validateSocial("instagram", instagramLink);
      const tk = validateSocial("tiktok", tiktokLink);
      const yt = validateSocial("youtube", youtubeLink);
      const dc = validateSocial("discord", discordLink);
      const tg = validateSocial("telegram", telegramLink);
      const fb = validateSocial("facebook", facebookLink);
      const errs: Record<string, string | undefined> = {
        twitterLink: tw.valid ? undefined : tw.reason,
        instagramLink: ig.valid ? undefined : ig.reason,
        tiktokLink: tk.valid ? undefined : tk.reason,
        youtubeLink: yt.valid ? undefined : yt.reason,
        discordLink: dc.valid ? undefined : dc.reason,
        telegramLink: tg.valid ? undefined : tg.reason,
        facebookLink: fb.valid ? undefined : fb.reason,
      };
      // Shown under the link. A link that doesn't check out keeps its saved
      // value until it is fixed; the rest of the form still saves.
      setSocialErrors(errs);
      const link = (check: { valid: boolean; normalized?: string }, stored: string) =>
        check.valid ? check.normalized : stored;

      const payload: Record<string, any> = {
        displayName: displayName?.trim(),
        // Only sent when it changed and cleared the checks. It used to go on
        // every save, so once a name became reserved its existing holder could
        // no longer edit their own bio without the whole save being refused.
        ...(usernameSavable ? { username: username?.trim() } : {}),
        aboutMe: aboutMe?.trim(),
        twitterLink: link(tw, initial.twitterLink),
        instagramLink: link(ig, initial.instagramLink),
        tiktokLink: link(tk, initial.tiktokLink),
        youtubeLink: link(yt, initial.youtubeLink),
        discordLink: link(dc, initial.discordLink),
        telegramLink: link(tg, initial.telegramLink),
        facebookLink: link(fb, initial.facebookLink),
      };
      // Follower counts ride in `customs`, which the API replaces wholesale
      // and posts as JSON over FormData (see PrivacySettingsScreen). Sent only
      // when a count changed, so an unrelated save cannot overwrite a blob
      // another screen has since written.
      let customsBase = user?.customs;
      const owner = user?.address || user?.walletAddress;
      const picked = newAvatar && nftPhoto.current?.uri === newAvatar ? nftPhoto.current : null;
      if (picked) {
        const { holding } = await import("../services/nft-market.service");
        if (!owner || picked.owner !== owner || await holding(owner.toLowerCase(), picked.asset) <= 0n) {
          throw new Error(t("settings.avatarUpdateFailed"));
        }
      }
      if (newAvatar || removeAvatar || timeZoneChanged || !sameSocialFollowerInputs(socialFollowers, initial.socialFollowers)) {
        if (!owner) throw new Error(t("settings.updateFailed"));
        const account = await getAccountProfile(owner);
        if (!account) throw new Error(t("settings.updateFailed"));
        customsBase = account.customs;
      }
      const socialCustoms = sameSocialFollowerInputs(socialFollowers, initial.socialFollowers)
        ? undefined
        : mergeSocialFollowers(customsBase, socialFollowers, {
            twitter: payload.twitterLink,
            instagram: payload.instagramLink,
            tiktok: payload.tiktokLink,
            youtube: payload.youtubeLink,
            discord: payload.discordLink,
            telegram: payload.telegramLink,
            facebook: payload.facebookLink,
          });
      const changedCustoms = timeZoneChanged
        ? { ...(socialCustoms ?? customsBase), publicTimeZone: selectedTimeZone || false }
        : socialCustoms;
      const mergedCustoms = newAvatar || removeAvatar
        ? avatarSettings(changedCustoms ?? customsBase, picked?.asset ?? null)
        : changedCustoms;
      if (mergedCustoms) payload.customs = JSON.stringify(mergedCustoms);
      const applySavedProfile = () => patchUser?.({
        ...(mergedCustoms ? { customs: mergedCustoms as any } : {}),
        displayName: payload.displayName,
        ...(payload.username ? { username: payload.username } : {}),
        aboutMe: payload.aboutMe,
        twitterLink: payload.twitterLink,
        instagramLink: payload.instagramLink,
        tiktokLink: payload.tiktokLink,
        youtubeLink: payload.youtubeLink,
        discordLink: payload.discordLink,
        telegramLink: payload.telegramLink,
        facebookLink: payload.facebookLink,
        ...(newAvatar ? { avatarImageUrl: newAvatar } : removeAvatar ? { avatarImageUrl: "" } : {}),
        ...(newCover ? { coverImageUrl: newCover } : removeCover ? { coverImageUrl: "" } : {}),
      });
      if (removeAvatar && !newAvatar) payload.removeAvatar = true;
      if (removeCover && !newCover) payload.removeCover = true;
      if (newAvatar) {
        const avatarFile = createRNImageFile(newAvatar, "avatar");
        payload.avatar = avatarFile;
        payload.avatarImg = avatarFile;
      }
      if (newCover) {
        const coverFile = createRNImageFile(newCover, "cover");
        payload.cover = coverFile;
        payload.coverImg = coverFile;
      }
      await AuthService.updateProfile(payload);
      await applySavedProfile();
      const address = user?.address || user?.walletAddress;
      if ((newAvatar || payload.removeAvatar) && address) {
        void queryClient.invalidateQueries({ queryKey: ["social-avatar", address.toLowerCase()] });
      }
      if (newAvatar) setSentAvatar(newAvatar);
      if (newCover) setSentCover(newCover);
      if (payload.removeAvatar) setRemoveAvatar(false);
      if (payload.removeCover) setRemoveCover(false);
      if (fieldsChanged && !fieldsBlocked) {
        const sentRows = fieldRows;
        const saved = await saveProfileFields(
          fieldRows.map(rowToField).filter((f): f is { name: string; value: string } => !!f),
        ).catch(() => {
          throw new Error(t("profileFields.failed"));
        });
        // Not over rows typed while this was on the way.
        if (fieldRowsRef.current === sentRows) setFieldRows(rowsOf(saved));
        await patchUser?.({ profileFields: saved } as any);
      }
      setDisplayName.complete(displayName, displayName);
      if (payload.username) setUsername.complete(username, username);
      setAboutMe.complete(aboutMe, aboutMe);
      setTwitterLink.complete(twitterLink, twitterLink);
      setInstagramLink.complete(instagramLink, instagramLink);
      setTiktokLink.complete(tiktokLink, tiktokLink);
      setYoutubeLink.complete(youtubeLink, youtubeLink);
      setDiscordLink.complete(discordLink, discordLink);
      setTelegramLink.complete(telegramLink, telegramLink);
      setFacebookLink.complete(facebookLink, facebookLink);
      setSocialFollowers.complete(socialFollowers, socialFollowers);
      await refreshUser?.();
      return true;
    } catch (e) {
      if (prevUserSnapshot && typeof patchUser === "function") {
        try {
          await patchUser(prevUserSnapshot as any);
        } catch {}
      }
      toastError(e, t("settings.updateFailed"));
      return false;
    } finally {
      setSaving(false);
    }
  }, [displayName, username, aboutMe,
    twitterLink, instagramLink, tiktokLink, youtubeLink, discordLink, telegramLink, facebookLink,
    socialFollowers, newAvatar, newCover, removeAvatar, removeCover, user, queryClient, patchUser, refreshUser, initial, fieldsChanged, fieldsBlocked, fieldRows, selectedTimeZone, timeZoneChanged, usernameSavable, setAboutMe, setDiscordLink, setDisplayName, setFacebookLink, setInstagramLink, setSocialFollowers, setTelegramLink, setTiktokLink, setTwitterLink, setUsername, setYoutubeLink, t]);

  // Saves on its own: typing 5 s after the last key; a picture, banner or
  // switch straight away; anything still waiting when the screen closes.
  const otherDirty = isDirty && (
    !usernameEdited ||
    displayName.trim() !== initial.displayName.trim() ||
    aboutMe.trim() !== initial.aboutMe.trim() ||
    fieldsChanged || timeZoneChanged || !!newAvatar || !!newCover || removeAvatar || removeCover ||
    [twitterLink, instagramLink, tiktokLink, youtubeLink, discordLink, telegramLink, facebookLink].join("|") !==
      [initial.twitterLink, initial.instagramLink, initial.tiktokLink, initial.youtubeLink, initial.discordLink, initial.telegramLink, initial.facebookLink].join("|") ||
    !sameSocialFollowerInputs(socialFollowers, initial.socialFollowers)
  );
  const pickKey = JSON.stringify([newAvatar, newCover, removeAvatar, removeCover, selectedTimeZone]);
  const lastPickKey = useRef(pickKey);
  const pickChanged = lastPickKey.current !== pickKey;
  useEffect(() => { lastPickKey.current = pickKey; });
  const pendingKey =
    (otherDirty || usernameSavable) && !processingAvatar && !processingCover
      ? JSON.stringify([
          displayName.trim(), usernameSavable ? username.trim() : null, aboutMe.trim(),
          twitterLink, instagramLink, tiktokLink, youtubeLink, discordLink, telegramLink, facebookLink,
          socialFollowers, fieldsBlocked ? null : fieldsKey(fieldRows.map(rowToField)), pickKey,
        ])
      : null;
  const autoSave = useAutoSave({
    pendingKey,
    delay: pickChanged ? 0 : AUTO_SAVE_TYPING_MS,
    save: saveNow,
  });

  const socialFields: SocialField[] = useMemo(
    () => [
      { key: "twitterLink", label: _copy("copy.89c9b65356e3", { defaultValue: "X (Twitter)" }), platform: "x", reach: "twitter", svg: TWITTER_SVG_XML, placeholder: t("settings.username"), value: twitterLink, setter: setTwitterLink },
      { key: "instagramLink", label: "Instagram", platform: "instagram", reach: "instagram", svg: INSTAGRAM_SVG_XML, placeholder: t("settings.username"), value: instagramLink, setter: setInstagramLink },
      { key: "tiktokLink", label: "TikTok", platform: "tiktok", reach: "tiktok", svg: TIKTOK_SVG_XML, placeholder: t("settings.username"), value: tiktokLink, setter: setTiktokLink },
      { key: "youtubeLink", label: "YouTube", platform: "youtube", reach: "youtube", svg: YOUTUBE_SVG_XML, placeholder: t("settings.channelUrlOrHandle"), value: youtubeLink, setter: setYoutubeLink },
      { key: "discordLink", label: "Discord", platform: "discord", reach: "discord", svg: DISCORD_SVG_XML, placeholder: t("settings.inviteLinkPlaceholder"), value: discordLink, setter: setDiscordLink },
      { key: "telegramLink", label: "Telegram", platform: "telegram", reach: "telegram", svg: TELEGRAM_SVG_XML, placeholder: t("settings.username"), value: telegramLink, setter: setTelegramLink },
      { key: "facebookLink", label: "Facebook", platform: "facebook", reach: "facebook", svg: FACEBOOK_SVG_XML, placeholder: t("settings.profileUrlOrUsername"), value: facebookLink, setter: setFacebookLink },
    ],
    [twitterLink, instagramLink, tiktokLink, youtubeLink, discordLink, telegramLink, facebookLink, t, setDiscordLink, setFacebookLink, setInstagramLink, setTelegramLink, setTiktokLink, setTwitterLink, setYoutubeLink, _copy]
  );

  return (
    <View className="flex-1 bg-theme-background">
      <ScreenHeader
        title={t("screens.editProfile")}
        rightContent={<AutoSaveStatus status={autoSave.status} onRetry={autoSave.retry} style={{ paddingRight: 8 }} />}
      />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={keyboardOffset}
        style={{ flex: 1 }}
      >
        <ScrollView
          {...scrollViewProps}
          contentContainerStyle={{ paddingBottom: 40 }}
          keyboardDismissMode="on-drag"
        >
          <View className="px-4">
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("postFile.changeCover")}
              ref={imageMenu.coverRef as any}
              onPress={handlePickCover}
              onLongPress={() => imageMenu.open("cover")}
              delayLongPress={450}
              activeOpacity={0.85}
              className="w-full rounded-xl overflow-hidden bg-theme-neutrals-900 mt-2"
              style={{ aspectRatio: 3 }}
            >
              {(localCover || (!removeCover && coverUrl && coverUrl !== "default-banner")) && (
                <SmartImage
                  source={{ uri: localCover || coverUrl }}
                  recyclingKey={localCover || coverUrl}
                  style={{ position: "absolute", width: "100%", height: "100%" }}
                  contentFit="cover"
                />
              )}
              <View className="flex-1 items-center justify-center dark-surface bg-black/30">
                {processingCover ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <View className="dark-surface bg-black/50 rounded-xl p-3">
                    <Icon name="Camera" size={20} color="#fff" />
                  </View>
                )}
              </View>
            </TouchableOpacity>
          </View>

          <View className="items-center -mt-11 mb-4">
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("setProfile.changePicture")} onPress={handlePickAvatar} onLongPress={() => imageMenu.open("avatar")} delayLongPress={450} activeOpacity={0.85}>
              <View ref={imageMenu.avatarRef} collapsable={false}>
                <Avatar
                  uri={localAvatar ? localAvatar : removeAvatar || avatarUrl === "default-avatar" ? undefined : avatarUrl}
                  size={88}
                  borderWidth={4}
                  borderColor="#010305"
                  name={displayName}
                />
                <View className="dark-surface absolute bottom-0 right-0 bg-black/70 rounded-lg p-1.5 border border-white/20">
                  {processingAvatar ? (
                    <ActivityIndicator size={14} color="#fff" />
                  ) : (
                    <Icon name="Camera" size={14} color="#fff" />
                  )}
                </View>
              </View>
            </TouchableOpacity>
          </View>
          {allow && user?.address && !processingAvatar && !newAvatar && !removeAvatar && (
            <NftPhoto key={user.address} address={user.address} onSave={(uri, asset) => {
              nftPhoto.current = { uri, owner: user.address!, asset };
              setLocalAvatar(uri);
              setRemoveAvatar(false);
            }} />
          )}

          <ScenePane edge><View className="px-4 gap-5">
            <View>
              <Text className="text-neutral-400 text-xs font-medium mb-1.5">{t("settings.displayName")}</Text>
              <TextInput
                className="border border-white/10 bg-white/5 text-white text-base px-4 py-3 rounded-[12px] "
                placeholderTextColor="#6b7280"
                placeholder={t("settings.yourDisplayName")}
                value={displayName}
                onChangeText={setDisplayName}
                autoCapitalize="words"
              />
            </View>

            <View>
              <Text className="text-neutral-400 text-xs font-medium mb-1.5">{t("settings.username")}</Text>
              <TextInput
                className="border border-white/10 bg-white/5 text-white text-base px-4 py-3 rounded-[12px] "
                placeholderTextColor="#6b7280"
                placeholder={_copy("copy.93100fc44c0a", { defaultValue: "@username" })}
                value={username}
                // Was `setUsername` raw: this field accepted uppercase, spaces,
                // punctuation and any length, none of which the web signup form
                // allows and none of which survives being put in a URL. Match
                // the web rule at the keystroke.
                onChangeText={(text) =>
                  setUsername(text.replace(/[^a-zA-Z0-9_]/g, "").toLowerCase().slice(0, 30))
                }
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={30}
              />
              <View className="mt-1 min-h-[16px]">
                {checkingUsername && (
                  <Text className="text-[11px] text-neutral-400">{t("auth.checkingAvailability")}</Text>
                )}
                {!checkingUsername &&
                  username.trim().length > 0 &&
                  username.trim() !== initial.username.trim() &&
                  usernameAvailable === true && (
                    <Text className="text-[11px] text-white/80">{t("settings.usernameAvailable")}</Text>
                  )}
                {!checkingUsername &&
                  username.trim().length > 0 &&
                  username.trim() !== initial.username.trim() &&
                  usernameAvailable === false && (
                    <Text className="text-[11px] text-white/80">
                      {isReservedUsername(username) ? t("setProfile.usernameReserved") : t("setProfile.usernameTaken")}
                    </Text>
                  )}
                {!checkingUsername && username.trim().length === 0 && (
                  <Text className="text-[11px] text-neutral-500">{t("setProfile.usernameHint")}</Text>
                )}
              </View>
            </View>

            <View>
              <Text className="text-neutral-400 text-xs font-medium mb-1.5">{t("settings.bio")}</Text>
              <TextInput
                className="border border-white/10 bg-white/5 text-white text-base px-4 py-3 rounded-[12px] h-28"
                placeholderTextColor="#6b7280"
                placeholder={t("settings.bioPlaceholder")}
                value={aboutMe}
                onChangeText={(val) => bioMentions.handleChangeText(val.slice(0, BIO_MAX))}
                onSelectionChange={bioMentions.handleSelectionChange}
                multiline
                numberOfLines={4}
                style={{ textAlignVertical: "top" }}
              />
              <View className="flex-row justify-end mt-1">
                <CharCount className={`text-[11px] ${aboutMe.length >= BIO_MAX ? "text-white/80" : "text-neutral-400"}`} length={aboutMe.length} max={BIO_MAX} />
              </View>
              <MentionSuggestions
                visible={bioMentions.showSuggestions}
                suggestions={bioMentions.suggestions}
                onSelect={bioMentions.selectMention}
                loading={bioMentions.loading}
              />
            </View>

            {/* Profile song — one song under the bio; saves on its own. */}
            <ProfileSongSection />

            {/* Profile fields — label/value lines under the bio, links verified by rel="me". */}
            <View className="mt-2" testID="edit-profile-fields">
              <SettingsFieldLabel
                label={t("profileFields.title")}
              />
              <ProfileFieldsEditor
                rows={fieldRows}
                onChange={setFieldRows}
                onFocusRow={(node) => scrollIntoView(node)}
              />
              {fieldsBlocked ? (
                <Text className="text-xs text-red-400 mt-2" accessibilityRole="alert">
                  {t("profileFields.needsLabel", { defaultValue: "Give each custom field a label" })}
                </Text>
              ) : null}
              {/* Any link saves and opens as it is. The check mark is an extra, so its steps wait for a tap. */}
              {hasUnverifiedLink(fieldRows) && !checkOpen ? (
                <TouchableOpacity onPress={() => setCheckOpen(true)} accessibilityRole="button" activeOpacity={0.7}
                  className="flex-row items-center self-start mt-1" style={{ minHeight: 44, gap: 6 }}>
                  <Icon name="CircleCheck" size={16} color="#A1A1AA" />
                  <Text className="text-neutral-400 text-xs">{t("profileFields.getCheck")}</Text>
                </TouchableOpacity>
              ) : null}
              {hasUnverifiedLink(fieldRows) && checkOpen ? (
                <Text className="text-neutral-500 text-xs mt-3" selectable>
                  {t("profileFields.verifyHint", {
                    snippet: relMeSnippet(String(user?.username || user?.address || "").replace(/^@/, "")),
                  })}
                </Text>
              ) : null}
            </View>

            {/* Experience — jobs with company logos, shown as a strip under the bio; saves on its own. */}
            <ProfileExperienceSection />

            <View className="-mx-4">
              <SettingsToggleRow
                icon="Clock"
                label={t("profile.shareLocalTime", { defaultValue: "Show my local time" })}
                value={!!selectedTimeZone}
                disabled={!deviceTimeZone && !selectedTimeZone}
                onValueChange={enabled => setPublicTimeZone(enabled ? deviceTimeZone || "" : "")}
              />
            </View>

            {/* Personal, Creator or Business: a category under the name, a Contact button. */}
            <AccountTypeSection />

            {/* Backdrop behind your text posts on your profile (also: hold your profile). */}
            <View className="-mx-4">
              <SettingsLinkRow
                icon="Image"
                label={t("postBg.title", { defaultValue: "Post background" })}
                onPress={() => openPostBgPicker()}
              />
            </View>

            <View className="mt-2">
              <SettingsFieldLabel label={t("settings.socialLinks")} />
              <View className="gap-3">
                {socialFields.map((field) => {
                  const hasError = !!socialErrors[field.key];
                  const linked = field.value.trim().length > 0;
                  const followersLabel = t("settings.socialFollowers", { platform: field.label });
                  return (
                    <View
                      key={field.key}
                      ref={(node) => { socialRowRefs.current[field.key] = node; }}
                    >
                      <View
                        className={`flex-row items-center bg-white/5 rounded-xl border ${
                          hasError ? "border-white/40" : "border-white/10"
                        } overflow-hidden`}
                      >
                        <View className="pl-3.5 pr-2.5 py-3">
                          <BrandMark xml={field.svg} size={18} color={hasError ? "#F4F4F5" : "#9ca3af"} />
                        </View>
                        <TextInput
                          className="flex-1 text-white text-base py-3 pr-4"
                          placeholderTextColor="#6b7280"
                          placeholder={field.placeholder}
                          value={field.value}
                          onChangeText={(val) => {
                            field.setter(val);
                            setSocialErrors((prev) => ({ ...prev, [field.key]: undefined }));
                            // A count only means something next to its link,
                            // so clearing the link retires the count with it.
                            if (!val.trim()) setFollowerInput(field.reach, "");
                          }}
                          onFocus={() => scrollIntoView(socialRowRefs.current[field.key] ?? null)}
                          autoCapitalize="none"
                        />
                      </View>
                      {/* A count only means something next to a link. */}
                      {linked ? (
                        <View className="flex-row items-center mt-2">
                          <TextInput
                            className="w-36 border border-white/10 bg-white/5 text-white text-sm px-3 py-2 rounded-[12px]"
                            placeholderTextColor="#6b7280"
                            placeholder={t("settings.socialFollowersPlaceholder")}
                            value={socialFollowers[field.reach]}
                            keyboardType="number-pad"
                            onChangeText={(val) => setFollowerInput(field.reach, val)}
                            onFocus={() => scrollIntoView(socialRowRefs.current[field.key] ?? null)}
                            accessibilityLabel={followersLabel}
                          />
                          <Text className="flex-1 text-neutral-400 text-xs ml-3" numberOfLines={2}>
                            {followersLabel}
                          </Text>
                        </View>
                      ) : null}
                      {hasError && (
                        <Text className="text-[11px] text-white/80 mt-1 ml-1">
                          {socialErrors[field.key]}
                        </Text>
                      )}
                    </View>
                  );
                })}
                {/* Proven by signing in to GitHub, never typed. */}
                <GithubLinkRow />
              </View>
            </View>
          </View></ScenePane>
        </ScrollView>
      </KeyboardAvoidingView>
      <ProfileImageMenu
        target={imageMenu.target}
        onClose={imageMenu.close}
        canEdit
        imageUrl={(kind) => {
          if (kind === "avatar") {
            if (localAvatar) return localAvatar;
            const full = getAvatarUrl(user?.avatarImageUrl, 0);
            return removeAvatar || full === "default-avatar" ? undefined : full;
          }
          if (localCover) return localCover;
          const full = getCoverUrl(user?.coverImageUrl);
          return removeCover || full === "default-banner" ? undefined : full;
        }}
        hasImage={(kind) =>
          kind === "avatar"
            ? !!localAvatar || (!removeAvatar && avatarUrl !== "default-avatar")
            : !!localCover || (!removeCover && !!coverUrl && coverUrl !== "default-banner")
        }
        onChange={(kind) => { void (kind === "avatar" ? handlePickAvatar() : handlePickCover()); }}
        onEdit={editAvatar && editCover ? (kind, url) => {
          (kind === "avatar" ? editAvatar(url) : editCover(url)).catch((e) => toastError(e, t(kind === "avatar" ? "settings.avatarUpdateFailed" : "settings.coverUpdateFailed")));
        } : undefined}
        onPasted={(kind, uri) => { void handlePasted(kind, uri); }}
        onRemove={(kind) => {
          if (kind === "avatar") { setLocalAvatar(null); setRemoveAvatar(true); }
          else { setLocalCover(null); setRemoveCover(true); }
        }}
      />
      {coverEditor}
      {avatarEditor}
    </View>
  );
};

export default EditProfileScreen;

/** The tag a linked page adds so its link here verifies. It draws nothing on that page. Markup to paste, not copy to translate. */
function relMeSnippet(handle: string): string {
  return `<link rel="me" href="https://riftn.com/${handle}">`;
}
