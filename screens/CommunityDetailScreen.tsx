import EntityCover from '../components/covers/EntityCover';
import { DIGITAL_PURCHASES_ENABLED, iosWebPurchaseLinkAllowed, usePurchaseOfferVisible } from "../config/storefront";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
  FlatList,
  KeyboardAvoidingView,
  useWindowDimensions,
  Alert,
} from "react-native";
import { Linking } from "react-native";

import { shareWithRef } from "../libs/shareRef";

import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import { Image } from "expo-image";
import { storageImageSource } from "../libs/cdnImage";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { toolCopy } from "../libs/community-tools";
import ScreenHeader from "../components/ScreenHeader";
import { KitButton, PageEmpty, PaneRow, ScenePane, useKitColors, useSideGap } from "../components/page/PageKit";
import { OnPaneContext } from "../components/page/openPage";
import { SceneGlass, useTilePane } from "../components/page/tileGlass";
import { useBackPress } from "../hooks/useBackPress";
import { typingLine, useRoomTypers } from "../libs/community-typing";
import CommunityFeedRoute from "../components/Communities/CommunityFeedRoute";
import CommunityShareMenu from '../components/Communities/CommunityShareMenu';
import { setPostingCommunity } from '../libs/posting-community';
import AddExistingPost from '../components/Communities/AddExistingPost';
import Icon from "../components/ui/Icon";
import { theme } from "../theme";
import { useUser, useAuthActions, useAuthState } from "../context/AuthContext";
import {
  getCommunityBySlug,
  knownCommunity,
  getCommunityMembers,
  getCommunityMembership,
  joinCommunity,
  leaveCommunity,
  pinCommunity,
  unpinCommunity,
  getPinnedCommunities,
  uploadCommunityMedia,
} from "../services/communities.service";
import type { Community, CommunityMember } from "../types/community";
import { ScreenNames } from "../navigation/ScreenNames";
import { ShareLinks } from "../navigation/linking.config";
import { copyToClipboard } from "../libs";
import { memberCountLabel } from "../libs/member-count";
import { toastError, toastInfo, toastSuccess } from "../libs/toast";
import * as ImagePicker from "expo-image-picker";
import { runWithPermissions } from "../libs/permissions.util";
import {
  getCommunityAbilities,
  communityErrorMessage,
  isEffectivelyActive,
  isActivelyBanned,
} from "../libs/community-permissions";
import { usePendingMembersQuery, useCommunityModeration } from "../hooks/useCommunityAdmin";
import CustomSwitch from "../components/ui/CustomSwitch";
import SwitchLine from "../components/ui/SwitchLine";
import { CommunityInfoEditor } from "../components/Communities/CommunityInfoEditor";
import { GroupBoost } from "../components/Communities/GroupBoost";
import CommunityEventsTab from "../components/Events/CommunityEventsTab";
import { CommunityChatPanel } from "../components/Communities/CommunityChatPanel";
import { CommunityManageSheet, type ManageTabKey } from "../components/Communities/manage/CommunityManageSheet";
import Avatar from "../components/common/Avatar";
import { avatarRadius } from "../libs/avatar-shape";
import { getAvatarUrl } from "../libs/misc";
import { getAccountSummaries, type AccountSummary } from "../services/user.service";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import LoadErrorState from "../components/ui/LoadErrorState";
import { useKeyboardOffset } from "../hooks/useKeyboardLayout";
import { useChatPrefs, isPrefMuted } from "../hooks/useChatPrefs";
import OnlineDot from "../components/common/OnlineDot";
import { roomChatId } from "../services/dm/dm.api";
import { ChatBackgroundEditor, ChatBackgroundLayer } from "../components/DM/ChatBackground";
import ChatBubbleColorSheet from "../components/DM/ChatBubbleColorSheet";
import WhenOpened from "../components/ui/WhenOpened";
import CommunityDescription from "../components/Communities/CommunityDescription";
import { TopHolders } from "../components/Communities/TopHolders";
import { formatHolderAmount, holderGateMessage, holderGateOf, isDehubToken, runHolderCheck } from "../libs/holder-gate";
import GroupCallButtons from "../components/Call/GroupCallButtons";
import CatchUpSheet, { CATCH_UP_ICON, runCatchUp } from "../components/Communities/CatchUpSheet";
import LiveChatSearch, { rememberChatSearch, useChatSearch, type ChatSearchPerson, type ChatSearchSource } from "../components/LiveChat/LiveChatSearch";
import { searchCommunityChat } from "../services/community-chat-search";
import { SEARCH_FILTERS } from "../libs/community-search-filters";
import { publicRoom } from '../libs/community-sessions';
import TokenEntrySheet from "../components/common/TokenEntrySheet";
import { useTokenCheckout } from "../hooks/useTokenCheckout";
import { communityKindOf, confirmEntry, entryPriceOf, entryStatus, isPublicChatCommunity } from "../libs/community-kinds";
import { useWeb3Provider, useERC20Contract } from "../hooks/use-web3";
import { writeContractAA } from "../libs/aa.write";
import { supportedTokens } from "../config/constants";
import * as ethersImport from "ethers";
import { useRegisterOwnTabBar } from "../libs/tab-bar-presence";
import { AboveButtons } from "../components/common/WindowEdges";
import CoverHold, { useCoverHold } from "../components/Communities/CoverHold";
import CommunityPageSkeleton from "../components/Communities/CommunityPageSkeleton";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { ChatLinesSkeleton } from "../components/LiveChat/ChatLinesSkeleton";
import SkeletonBlock from "../components/Feed/SkeletonBlock";
import EarnNftStrip from "../components/Earn/EarnNft";
import { personName, personHandle } from "../libs/person-name";
import { holdPerson } from "../libs/item-menu";
import { ConfirmTick } from "../components/ui/ConfirmTick";
import { haptic } from "../libs/haptics";
import { PAGE_LEAD } from "../libs/pageLead";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

const DEHUB_COIN = require("../assets/web-icons/dehub-coin.png");

/** Members rendered (and profile-resolved) per page of the Members tab. */
const MEMBERS_PAGE = 30;

type Tab = "posts" | "chat" | "events" | "members" | "about";

const startsOnPosts = (c: Community) => communityKindOf(c) === "community" || isPublicChatCommunity(c.id);

const CommunityDetailScreen: React.FC = () => {
  const { flat } = useKitColors();
  const sideGap = useSideGap();
  const showPurchaseOffer = usePurchaseOfferVisible();
  const { t, i18n } = useTranslation();
  const { width: windowWidth } = useWindowDimensions();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const slug: string = route.params?.slug || "";
  const user = useUser() as any;
  const walletAddress = user?.address || user?.walletAddress || "";
  const walletRef = useRef(walletAddress);
  walletRef.current = walletAddress;
  const { requireAuth } = useAuthActions();
  // While the saved sign-in is still being read there is no wallet yet, and
  // "no wallet" must not be taken as "not a member".
  const { isBootLoading } = useAuthState();
  // A community's chat joins the Messages list only when the member adds it.
  const { byId: chatPrefs, update: updateChatPref } = useChatPrefs(!!walletAddress);
  const [backgroundOpen, setBackgroundOpen] = useState(false);
  const [bubbleColorOpen, setBubbleColorOpen] = useState(false);

  // What the list it was tapped in knows of it: its picture, name and members
  // are there at once, and the rest comes in behind them.
  const [seed] = useState(() => knownCommunity(slug));
  const [community, setCommunity] = useState<Community | null>(seed);
  // Over a painted scene the chat stands on one pane of glass, unless its
  // reader picked a background for it.
  const chatBackground = chatPrefs.get(roomChatId(community?.id ?? ""))?.background;
  const chatGlass = !!useTilePane() && !chatBackground;
  const [members, setMembers] = useState<CommunityMember[]>([]);
  // undefined = not known yet. The chat holds back "Join this community"
  // until it is, so a member never sees it flash.
  const [membership, setMembership] = useState<CommunityMember | null | undefined>(undefined);
  const [isPinned, setIsPinned] = useState(false);
  const [loading, setLoading] = useState(!seed);
  const [headerDrawn, setHeaderDrawn] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  // Says "Joined" where Join was, for a moment, with the reader counted in.
  const [welcome, setWelcome] = useState<{ members: number } | null>(null);
  useEffect(() => {
    if (!welcome || actionLoading) return;
    const timer = setTimeout(() => setWelcome(null), 1600);
    return () => clearTimeout(timer);
  }, [welcome, actionLoading]);
  const [tab, setTab] = useState<Tab>(route.params?.tab === "chat" || (seed && !route.params?.tab && !startsOnPosts(seed)) ? "chat" : "posts");
  const coverHold = useCoverHold(tab);
  // Search inside the chat tab: the public chat's search box, reading this
  // community's messages. Picking a result opens the chat on that message.
  const [searchOpen, setSearchOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [catchUpOpen, setCatchUpOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [searchPerson, setSearchPerson] = useState<ChatSearchPerson | null>(null);
  const [chatJump, setChatJump] = useState<{ id: string; n: number } | null>(null);
  const searchCommunityId = community?.id ?? "";
  const searchSource = useCallback<ChatSearchSource>(
    (params) => searchCommunityChat(searchCommunityId, params, walletAddress),
    [searchCommunityId, walletAddress],
  );
  const chatSearch = useChatSearch(searchOpen && !!searchCommunityId, searchText, searchPerson?.address ?? null, searchSource);
  const closeChatSearch = useCallback(() => {
    setSearchOpen(false);
    setSearchText("");
    setSearchPerson(null);
  }, []);
  // The chat tab has its own message box at the bottom: the app-wide bar
  // would sit on top of it (and its Send button), so it stands down there.
  useRegisterOwnTabBar(tab === "chat");
  // The official Riftn community's chat is Public Chat: its Chat tab (or a
  // link to it) opens the public room instead of a second, separate chat.
  const isPublicChat = isPublicChatCommunity(community?.id);
  // "Araf is typing…" under the header while someone types in the chat (Requests 627a12c9).
  const typingText = typingLine(useRoomTypers(tab === "chat" && !isPublicChat ? community?.id : null, walletAddress), t);
  useEffect(() => {
    if (isPublicChat && tab === "chat") {
      setTab("posts");
      navigation.navigate(ScreenNames.LiveChat as any);
    }
  }, [isPublicChat, tab, navigation]);
  const [manageOpen, setManageOpen] = useState(false);
  const [manageTab, setManageTab] = useState<ManageTabKey | null>(null);
  const [shareOpen, setShareOpen] = useState(!!route.params?.invite);
  const [loadError, setLoadError] = useState(false);
  // Which slug the community on screen was loaded for, so a failed read can
  // keep that page up without leaving it behind when the route has moved on.
  const loadedSlugRef = useRef<string | null>(null);

  // Role alone no longer decides what a moderator may do — each control asks for
  // the right it needs, so a partially-privileged admin gets exactly the subset
  // of the panel the server would let them use.
  const abilities = getCommunityAbilities(community, membership);
  const holderGate = holderGateOf(community);
  const kind = communityKindOf(community);
  // A new link can reuse this screen. Leaving Chat restores the Create bar.
  const askedTab = route.params?.tab;
  useEffect(() => {
    if (askedTab === "chat" || askedTab === "posts") {
      setTab(askedTab);
    } else if (!askedTab && !route.params?.manage) {
      setTab(kind === "community" ? "posts" : "chat");
    }
  }, [slug, kind, askedTab, route.params?.manage]);
  // A join request notification: open Manage on Members, where it waits.
  const manageParam = route.params?.manage;
  useEffect(() => {
    if (manageParam !== "members" || !community || !abilities.canManage) return;
    setManageTab("members");
    setManageOpen(true);
    navigation.setParams({ manage: undefined } as never);
  }, [manageParam, community, abilities.canManage, navigation]);
  // A group's or channel's info, members or media sit on top of its chat:
  // Back returns to the chat instead of leaving for the Messages list.
  const backToChat = !!community && kind !== "community" && tab !== "chat" && !isPublicChat;
  const showChat = useCallback(() => setTab("chat"), []);
  useBackPress(showChat, backToChat);
  const entryPrice = entryPriceOf(community);
  const entryWithTokens = useTokenCheckout(entryPrice, false, "markets").on;
  const [payingWallet, setPayingWallet] = useState<string | null>(null);
  const { chainId } = useWeb3Provider();
  const dhbMeta = useMemo(
    () => (chainId === 56 || chainId === 8453) ? supportedTokens.find((tk: any) => tk.chainId === chainId && tk.symbol === "DHB") : undefined,
    [chainId],
  );
  const dhbContract = useERC20Contract(dhbMeta?.address);
  /** Pays the owner the entry price in tokens; the database confirms it from the chain. */
  const payEntry = async (wallet: string): Promise<boolean> => {
    if (!community) return false;
    const before = await entryStatus(community.id, wallet).catch(() => null);
    if (before?.status === "paid" || before?.status === "free") return true;
    if (entryWithTokens) {
      setPayingWallet(wallet);
      return false;
    }
    if (!DIGITAL_PURCHASES_ENABLED) {
      // Paid digital access is bought on the web, and Apple allows pointing
      // there only on the US App Store (3.1.1).
      if (iosWebPurchaseLinkAllowed()) void Linking.openURL(`https://riftn.com/app/communities/${community.slug}`);
      else toastInfo(t("storefront.unavailable"));
      return false;
    }
    if (!dhbContract || !chainId || !dhbMeta) {
      toastError(t("communities.entry.switchChain", { defaultValue: "Switch your wallet to BNB Chain or Base to pay." }));
      return false;
    }
    const ethers = (ethersImport as any).ethers || ethersImport;
    const amount = ethers.utils.parseUnits(String(entryPrice), dhbMeta.decimals || 18);
    const res = await writeContractAA(dhbContract, "transfer", [community.creator_wallet_address, amount], { context: "channel-entry" });
    if (!res.hash) throw new Error("no_tx_hash");
    const result = await confirmEntry(community.id, wallet, chainId, res.hash);
    if (result.status !== "paid") {
      toastError(t("communities.entry.failed", { defaultValue: "We couldn't confirm your payment yet. If tokens left your wallet, tap Join again in a minute." }));
      return false;
    }
    return true;
  };
  const { data: pendingMembers = [] } = usePendingMembersQuery(
    community?.id,
    abilities.can("restrict_members"),
  );
  const moderation = useCommunityModeration(community?.id);
  const privacySaving = moderation.busy === "__community__";

  const load = useCallback(async () => {
    if (!slug) return;
    try {
      const c = await getCommunityBySlug(slug);
      if (!c) {
        // The read worked and found no row: this one really is not found.
        loadedSlugRef.current = slug;
        setCommunity(null);
        setLoadError(false);
        return;
      }
      const [m, mem, pins] = await Promise.all([
        // The roster read has to identify the caller: a private community's
        // members are no longer world-readable, so an unheadered request comes
        // back empty rather than failing.
        getCommunityMembers(c.id, walletAddress || null).catch(() => null),
        // Membership decides Join/Leave/Owner, Manage and chat access, so a
        // failure here still fails the load rather than showing a wrong role.
        walletAddress
          ? getCommunityMembership(c.id, walletAddress)
          : Promise.resolve(isBootLoading ? undefined : null),
        walletAddress
          ? getPinnedCommunities(walletAddress).catch(() => null)
          : Promise.resolve([]),
      ]);
      // The tab a group or a community starts on goes in with it: chosen a
      // moment later, a group showed its posts first and then its chat.
      if (loadedSlugRef.current !== slug && seed?.id !== c.id && !askedTab) setTab(startsOnPosts(c) ? "posts" : "chat");
      loadedSlugRef.current = slug;
      setCommunity(c);
      setMembership(mem);
      // A failed roster or pin read keeps whatever was there before.
      if (m) setMembers(m);
      if (pins) setIsPinned(pins.some((p) => p.community_id === c.id));
      setLoadError(false);
    } catch {
      // A failed read is not "not found". Keep a page that is already showing
      // (a flaky pull-to-refresh or post-join reload), and let the empty state
      // offer a retry instead.
      if (loadedSlugRef.current !== slug) setCommunity(null);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [slug, walletAddress, isBootLoading, askedTab, seed]);

  // Picture and banner. Web edits them by clicking the header; here the same
  // taps open the photo library for anyone holding change_info.
  const canEditBranding = abilities.can("change_info");
  const [brandingBusy, setBrandingBusy] = useState<"avatar" | "banner" | null>(null);
  // With a picture already set, ask first: replace it or remove it.
  const changeBranding = (type: "avatar" | "banner") => {
    if (!community || brandingBusy) return;
    const current = type === "avatar" ? community.avatar_url : community.banner_url;
    if (!current) {
      void pickBranding(type);
      return;
    }
    Alert.alert(
      type === "avatar"
        ? t("communities.changeAvatar", { defaultValue: "Change picture" })
        : t("communities.changeBanner", { defaultValue: "Change banner" }),
      undefined,
      [
        {
          text: type === "avatar"
            ? t("communities.changeAvatar", { defaultValue: "Change picture" })
            : t("communities.changeBanner", { defaultValue: "Change banner" }),
          onPress: () => void pickBranding(type),
        },
        { text: t("common.remove", { defaultValue: "Remove" }), style: "destructive", onPress: () => void removeBranding(type) },
        { text: t("common.cancel", { defaultValue: "Cancel" }), style: "cancel" },
      ],
    );
  };

  const removeBranding = async (type: "avatar" | "banner") => {
    if (!community) return;
    setBrandingBusy(type);
    try {
      const ok = await moderation.updateSettings(
        type === "avatar" ? { avatar_url: null } : { banner_url: null },
        type === "avatar"
          ? t("communities.avatarUpdated", { defaultValue: "Picture updated" })
          : t("communities.bannerUpdated", { defaultValue: "Banner updated" }),
      );
      if (ok) await load();
    } finally {
      setBrandingBusy(null);
    }
  };

  const pickBranding = async (type: "avatar" | "banner") => {
    if (!community) return;
    await runWithPermissions(["photos"], async () => {
      const mediaTypesCompat: any = (ImagePicker as any).MediaType
        ? [(ImagePicker as any).MediaType.image]
        : ImagePicker.MediaTypeOptions.Images;
      const pick = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: mediaTypesCompat,
        allowsEditing: true,
        aspect: type === "avatar" ? [1, 1] : [3, 1],
        quality: 0.85,
      });
      const uri = pick.canceled ? null : pick.assets?.[0]?.uri;
      if (!uri) return;
      setBrandingBusy(type);
      try {
        const url = await uploadCommunityMedia(uri, community.slug, type);
        const ok = await moderation.updateSettings(
          type === "avatar" ? { avatar_url: url } : { banner_url: url },
          type === "avatar"
            ? t("communities.avatarUpdated", { defaultValue: "Picture updated" })
            : t("communities.bannerUpdated", { defaultValue: "Banner updated" }),
        );
        if (ok) await load();
      } catch {
        toastError(t("communities.imageUploadFailed", { defaultValue: "Couldn't upload that image. Try again." }));
      } finally {
        setBrandingBusy(null);
      }
    });
  };


  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const handlePrivacyToggle = async (next: boolean) => {
    const ok = await moderation.updateSettings(
      { is_private: next },
      next
        ? t("communities.nowPrivate", { defaultValue: "Community is now private" })
        : t("communities.nowPublic", { defaultValue: "Community is now public" }),
    );
    // Reopening a community auto-approves the queue behind it server-side, so
    // re-read rather than patching is_private in place.
    if (ok) await load();
  };

  const memberAddresses = useMemo(
    () => new Set(members.map((m) => m.wallet_address.toLowerCase())),
    [members],
  );

  const sortedMembers = useMemo(() => {
    const order: Record<string, number> = { owner: 0, admin: 1, member: 2 };
    return [...members].sort((a, b) => (order[a.role] ?? 3) - (order[b.role] ?? 3));
  }, [members]);

  // The roster rows only carry a wallet. Profiles are looked up a page at a
  // time as the list scrolls, so a large community costs one batch request
  // per page rather than one for the whole roster up front.
  const { showUserProfile } = useUserProfileSheet();
  const [visibleMembers, setVisibleMembers] = useState(MEMBERS_PAGE);
  const [memberProfiles, setMemberProfiles] = useState<Record<string, AccountSummary>>({});
  const requestedProfilesRef = useRef<Set<string>>(new Set());
  /** Addresses already asked about: until then a row waits instead of saying "Someone". */
  const [answeredProfiles, setAnsweredProfiles] = useState<ReadonlySet<string>>(new Set());
  const [profileTries, setProfileTries] = useState(0);
  const pagedMembers = useMemo(
    () => sortedMembers.slice(0, visibleMembers),
    [sortedMembers, visibleMembers],
  );

  useEffect(() => {
    if (tab !== "members") return;
    const missing = pagedMembers
      .map((m) => m.wallet_address.toLowerCase())
      .filter((addr) => !requestedProfilesRef.current.has(addr));
    if (!missing.length) return;
    missing.forEach((addr) => requestedProfilesRef.current.add(addr));
    getAccountSummaries(missing)
      .then((summaries) => {
        setMemberProfiles((prev) => {
          const next = { ...prev };
          summaries.forEach((s) => {
            if (s?.address) next[s.address.toLowerCase()] = s;
          });
          return next;
        });
        setAnsweredProfiles((prev) => new Set([...prev, ...missing]));
      })
      .catch(() => {
        if (profileTries >= 3) { setAnsweredProfiles((prev) => new Set([...prev, ...missing])); return; }
        // The names are asked for again by themselves, a little later each time.
        setTimeout(() => {
          missing.forEach((addr) => requestedProfilesRef.current.delete(addr));
          setProfileTries((n) => n + 1);
        }, 1500 * (profileTries + 1));
      });
  }, [tab, pagedMembers, profileTries]);

  // Membership is resolved through the same helper the permission mirror uses,
  // so an elapsed timed ban reads as active here too — the server already lets
  // that member post again, and the row is reused rather than re-inserted.
  const isMember = isEffectivelyActive(membership);
  // Every way to start a post from this page files it here.
  const postsInto = isMember ? community?.slug : undefined;
  useFocusEffect(useCallback(() => (postsInto ? setPostingCommunity(postsInto) : undefined), [postsInto]));
  const isPending = !!membership && membership.status === "pending";
  const isBanned = isActivelyBanned(membership);
  const isOwner = abilities.isOwner;

  const joinAfterPaying = async (wallet: string) => {
    if (!community) return;
    setActionLoading(true);
    try {
      await joinCommunity(wallet, community.id);
      await load();
    } catch (error) {
      toastError(communityErrorMessage(error, t("communities.actionFailed")));
    } finally {
      setActionLoading(false);
    }
  };

  const handleJoinLeave = () => {
    if (!community) return;
    if (isBanned) {
      toastError(
        t("communities.bannedFromCommunity", {
          defaultValue: "You are banned from this community",
        }),
      );
      return;
    }
    requireAuth(async () => {
      // requireAuth stores this closure and replays it after sign-in, when the
      // walletAddress it captured is still the signed-out "". Read the live
      // value from the ref, as the invite screen does.
      const wallet = walletRef.current;
      if (!wallet) return;
      setActionLoading(true);
      try {
        if (isMember) {
          // The owner has to transfer or delete rather than walk away — the
          // database refuses the delete, so do not offer it.
          if (isOwner) return;
          await leaveCommunity(wallet, community.id);
          toastSuccess(t("communities.leftCommunity"));
        } else if (isPending) {
          await leaveCommunity(wallet, community.id);
          toastSuccess(t("communities.requestCancelled"));
        } else {
          // Whether this lands as 'active' or 'pending' is decided server-side
          // from the community's privacy, not asked for by the client.
          // Holder groups: the database reads the wallet's balance first, and
          // only a passing read lets the membership row in.
          const gate = holderGateOf(community);
          const celebrate = () => {
            if (community.is_private) return;
            haptic.tap();
            setWelcome({ members: community.member_count + 1 });
          };
          // Nothing between the reader and the door: answer the tap.
          const walkIn = !gate && entryPrice <= 0;
          if (walkIn) celebrate();
          if (gate) {
            const check = await runHolderCheck(community.id, wallet);
            if (check.status !== "open" && !check.eligible) {
              // The iPhone app names no token amounts (App Store 3.1.1).
              if (DIGITAL_PURCHASES_ENABLED) toastError(holderGateMessage(check, gate));
              else toastInfo(t("storefront.unavailable"));
              return;
            }
          }
          // Last, so nobody pays for a door the check above keeps shut.
          if (entryPrice > 0 && !isOwner && !(await payEntry(wallet))) return;
          await joinCommunity(wallet, community.id);
          if (!walkIn) celebrate();
          toastSuccess(
            community.is_private ? t("communities.joinRequestSent") : t("communities.joined"),
          );
        }
        await load();
      } catch (error) {
        setWelcome(null);
        toastError(communityErrorMessage(error, t("communities.actionFailed")));
      } finally {
        setActionLoading(false);
      }
    });
  };

  const handlePin = () => {
    if (!community || !walletAddress) return;
    requireAuth(async () => {
      setActionLoading(true);
      try {
        if (isPinned) {
          await unpinCommunity(walletAddress, community.id);
          setIsPinned(false);
          toastSuccess(t("communities.unpin"));
        } else {
          const pins = await getPinnedCommunities(walletAddress);
          if (pins.length >= 3) {
            toastError(t("communities.maxPins"));
            return;
          }
          await pinCommunity(walletAddress, community.id, pins.length);
          setIsPinned(true);
          toastSuccess(t("communities.pin"));
        }
      } catch {
        toastError(t("communities.pinUpdateFailed"));
      } finally {
        setActionLoading(false);
      }
    });
  };

  // The About tab's KeyboardAvoidingView sits under ScreenHeader, and its
  // onLayout y already counts that header, so only the root inset goes here.
  const keyboardOffset = useKeyboardOffset();

  if (loading) {
    return (
      <View className="flex-1 bg-theme-neutrals-900">
        {/* A group's bar carries its own name, so nothing is written before it is known. */}
        <ScreenHeader title="" />
        <CommunityPageSkeleton />
      </View>
    );
  }

  if (!community) {
    if (loadError) {
      return (
        <View className="flex-1 bg-theme-neutrals-900">
          <ScreenHeader title={t("communities.title")} />
          <LoadErrorState art="communities"
            onRetry={() => {
              setLoading(true);
              void load();
            }}
          />
        </View>
      );
    }
    return (
      <View className="flex-1 bg-theme-neutrals-900">
        <ScreenHeader title={t("communities.title")} />
        {/* popTo returns to a Communities page already below this one, or
            replaces this dead page, so back never lands on it again. */}
        <PageEmpty
          icon="communities"
          title={t("communities.communityNotFound")}
          action={<KitButton label={t("communities.backButton")} onPress={() => navigation.popTo(ScreenNames.Communities)} />}
        />
      </View>
    );
  }

  const canMute = !!walletAddress && (isMember || isOwner) && !isPublicChat;
  const chatId = roomChatId(community.id);
  const chatMuted = isPrefMuted(chatPrefs.get(chatId));
  const toggleMute = () => void updateChatPref(chatId, { mutedUntil: chatMuted ? null : "forever" });
  const muteHint = chatMuted
    ? t("communities.unmuteChatHint", { defaultValue: "Get alerts from this community's chat again" })
    : t("communities.muteChatHint", { defaultValue: "Stop alerts from this community's chat. You can still read it" });

  const openOwnerMenu = () => {
    Alert.alert(community.name, undefined, [
      {
        text: t("communities.manageButton", { defaultValue: "Manage" }),
        onPress: () => { setManageTab(null); setManageOpen(true); },
      },
      {
        text: t("communities.manage.danger.deleteHeading", { defaultValue: "Delete community" }),
        style: "destructive",
        onPress: () => { setManageTab("danger"); setManageOpen(true); },
      },
      { text: t("common.cancel", { defaultValue: "Cancel" }), style: "cancel" },
    ]);
  };

  const joinLabel = isOwner
    ? t("communities.owner")
    : isPending
      ? t("communities.requested")
      : isMember
        ? t("communities.leave")
        : t("communities.join");

  // Split out so the chat tab can render the strip on its own — the full header
  // plus a message list leaves the composer almost no room on a phone.
  const TabBar = (
    <View style={styles.tabBar}>
      {(
        [
          ...(kind === "community"
            ? [{ key: "posts" as Tab, label: t("communities.posts") }, { key: "chat" as Tab, label: t("communities.chat") }]
            : [{ key: "chat" as Tab, label: t("communities.chat") }, { key: "posts" as Tab, label: t("communities.posts") }]),
          { key: "events" as Tab, label: t("copy.8d14f6e72de8", { defaultValue: "Events" }) },
          { key: "members" as Tab, label: t("communities.membersLabel") },
          { key: "about" as Tab, label: t("communities.about") },
        ] as const
      ).map((item) => (
        <TouchableOpacity
          key={item.key}
          style={[styles.tab, tab === item.key && styles.tabActive]}
          onPress={() => setTab(item.key)}
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === item.key }}
        >
          {/* Five cells on one line, each as wide as its word needs. A long
              translation shrinks to fit instead of pushing the last tab off a
              360dp screen; equal cells shrank "Members" on its own. */}
          <Text
            style={[styles.tabText, tab === item.key && styles.tabTextActive]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
          >
            {item.label}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  const cover = (
    <View style={styles.bannerWrap}>
      <TouchableOpacity
        activeOpacity={canEditBranding ? 0.8 : 1}
        disabled={!canEditBranding || !!brandingBusy}
        onPress={() => changeBranding("banner")}
        accessibilityRole={canEditBranding ? "button" : undefined}
        accessibilityLabel={canEditBranding ? t("communities.changeBanner", { defaultValue: "Change banner" }) : undefined}
        style={styles.banner}
      >
        {community.banner_url ? (
          <>
            <SkeletonBlock style={[StyleSheet.absoluteFillObject, { borderRadius: 0 }]} />
            <Image source={storageImageSource(community.banner_url, windowWidth)} style={styles.banner} contentFit="cover" />
          </>
        ) : (
          <EntityCover kind="community" source={{ id: community.id, title: community.name }} variant="scene" />
        )}
        {canEditBranding && (
          <View style={styles.bannerEditBadge} pointerEvents="none">
            {brandingBusy === "banner" ? <ActivityIndicator size="small" color="#fff" /> : <Icon name="Camera" size={14} color="#fff" />}
          </View>
        )}
      </TouchableOpacity>
      <View style={styles.avatarOverlay}>
        <TouchableOpacity
          activeOpacity={canEditBranding ? 0.8 : 1}
          disabled={!canEditBranding || !!brandingBusy}
          onPress={() => changeBranding("avatar")}
          accessibilityRole={canEditBranding ? "button" : undefined}
          accessibilityLabel={canEditBranding ? t("communities.changeAvatar", { defaultValue: "Change picture" }) : undefined}
          style={styles.avatarBox}
        >
          {community.avatar_url ? (
            <Image source={storageImageSource(community.avatar_url, 72)} style={styles.avatar} contentFit="cover" />
          ) : (
            <Icon name="Users" size={28} color="#808089" />
          )}
          {canEditBranding && (
            <View style={styles.avatarEditBadge} pointerEvents="none">
              {brandingBusy === "avatar" ? <ActivityIndicator size="small" color="#fff" /> : <Icon name="Camera" size={12} color="#fff" />}
            </View>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );

  const HeaderBlock = (
    <View onLayout={headerDrawn ? undefined : () => requestAnimationFrame(() => setHeaderDrawn(true))}>
      {cover}

      <ScenePane style={flat ? undefined : styles.words}>
      <View className="px-4 pt-12 pb-3">
        <View className="flex-row items-start justify-between gap-2">
          <View className="flex-1">
            <View className="flex-row items-center gap-2">
              <Text
                className="text-white text-xl font-bold"
                style={{ flexShrink: 1 }}
                numberOfLines={2}
                accessibilityRole={kind === "group" ? "button" : "header"}
                onPress={kind === "group" ? () => setTab("about") : undefined}
              >
                {community.name}
              </Text>
              {community.is_private && <Icon name="Lock" size={14} color="#808089" />}
            </View>
            {!!community.slug && (
              <TouchableOpacity
                onPress={() => {
                  copyToClipboard(ShareLinks.community(community.slug));
                  toastSuccess(t("communities.linkCopied"));
                }}
                accessibilityRole="button"
                testID="community-handle"
                hitSlop={6}
              >
                <Text className="text-zinc-400 text-sm mt-0.5" numberOfLines={1}>
                  riftn/{community.slug.toLowerCase()}
                </Text>
              </TouchableOpacity>
            )}
            <Text className="text-zinc-400 text-sm mt-1">
              {memberCountLabel(t, Math.max(community.member_count, welcome?.members ?? 0))}
            </Text>
            {/* The token a chat is gated on: not advertised in the App Store build. */}
            {holderGate && DIGITAL_PURCHASES_ENABLED && (
              <View style={styles.factRow}>
                {isDehubToken(holderGate)
                  ? <Image source={DEHUB_COIN} style={{ width: 14, height: 14 }} contentFit="contain" />
                  : <Icon name="Coins" size={13} color="#a1a1aa" />}
                <Text className="text-zinc-400 text-xs">
                  {t("communities.holderGate.chip", {
                    defaultValue: "Holders only · {{amount}}+",
                    amount: formatHolderAmount(holderGate.min, holderGate.symbol),
                  })}
                </Text>
              </View>
            )}
            {kind !== "community" && (
              <View style={styles.factRow} testID={`community-kind-${kind}`}>
                <Icon name={kind === "channel" ? "Megaphone" : "Users"} size={13} color="#a1a1aa" />
                <Text className="text-zinc-400 text-xs">
                  {kind === "channel"
                    ? t("communities.newChat.channel", { defaultValue: "Channel" })
                    : t("communities.newChat.group", { defaultValue: "Group" })}
                </Text>
                {entryPrice > 0 && showPurchaseOffer && (
                  <>
                    <Text className="text-zinc-400 text-xs">·</Text>
                    <Image source={DEHUB_COIN} style={{ width: 14, height: 14 }} contentFit="contain" />
                    <Text className="text-zinc-400 text-xs">
                      {t("communities.entry.chip", { defaultValue: "{{amount}} to join", amount: `${entryPrice.toLocaleString("en-US")} ${t("tip.tokensUnit", { defaultValue: "tokens" })}` })}
                    </Text>
                  </>
                )}
              </View>
            )}
          </View>
        </View>

        {!!community.description && (
          <CommunityDescription text={community.description} className="text-zinc-300 text-sm mt-3 leading-5" />
        )}

        <View className="flex-row flex-wrap gap-2 mt-4">
          <TouchableOpacity
            style={[styles.actionBtn, isMember && !isOwner && !welcome && styles.leaveBtn, membership === undefined && !isOwner && { opacity: 0 }]}
            // The owner's pill opens Manage or Delete: deleting sat three
            // taps deep in Manage > Danger zone and owners never found it.
            onPress={isOwner ? openOwnerMenu : handleJoinLeave}
            disabled={actionLoading || !!welcome || (membership === undefined && !isOwner)}
          >
            {welcome ? (
              <View style={styles.welcome}>
                <ConfirmTick cheer={1} color="#000" />
                <Text style={styles.actionBtnText}>{t("communities.joined")}</Text>
              </View>
            ) : actionLoading ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={[styles.actionBtnText, isMember && !isOwner && styles.leaveBtnText]}>
                {joinLabel}
              </Text>
            )}
          </TouchableOpacity>
          {isMember && (
            <TouchableOpacity style={styles.secondaryBtn} onPress={handlePin} disabled={actionLoading}>
              <Icon name="Pin" size={16} color="#fff" />
              <Text style={styles.secondaryBtnText}>
                {isPinned ? t("communities.unpin") : t("communities.pin")}
              </Text>
            </TouchableOpacity>
          )}
          {isMember && !!walletAddress && communityKindOf(community) === "community" && !isPublicChat && (() => {
            const listed = !!chatPrefs.get(roomChatId(community.id))?.listedAt;
            return (
              <TouchableOpacity
                style={styles.secondaryBtn}
                testID="community-add-to-messages"
                accessibilityState={{ checked: listed }}
                onPress={() => void updateChatPref(roomChatId(community.id), listed ? { listed: false, pinned: false } : { listed: true })}
              >
                <Icon name={listed ? "MessageCircle" : "Plus"} size={16} color="#fff" />
                <Text style={styles.secondaryBtnText}>
                  {listed
                    ? t("communities.chatPanel.inMessages", { defaultValue: "In Messages" })
                    : t("communities.chatPanel.addToMessages", { defaultValue: "Add to Messages" })}
                </Text>
              </TouchableOpacity>
            );
          })()}
          {canMute && (
            <TouchableOpacity
              style={styles.secondaryBtn}
              testID="community-mute"
              accessibilityRole="togglebutton"
              accessibilityState={{ checked: chatMuted }}
              accessibilityHint={muteHint}
              onPress={toggleMute}
            >
              <Icon name={chatMuted ? "BellOff" : "Bell"} size={16} color="#fff" />
              <Text style={styles.secondaryBtnText}>
                {chatMuted
                  ? t("communities.mutedChat", { defaultValue: "Muted" })
                  : t("communities.muteChat", { defaultValue: "Mute" })}
              </Text>
            </TouchableOpacity>
          )}
          {isMember && !!walletAddress && (
            // Your own photo behind this chat; only you see it.
            <TouchableOpacity style={styles.secondaryBtn} testID="community-chat-background" onPress={() => setBackgroundOpen(true)}>
              <Icon name="Image" size={16} color="#fff" />
              <Text style={styles.secondaryBtnText}>{t("chatBackground.menu", { defaultValue: "Background" })}</Text>
            </TouchableOpacity>
          )}
          {isMember && !!walletAddress && (
            // Your own bubbles in this chat, in a colour only you see.
            <TouchableOpacity style={styles.secondaryBtn} testID="community-chat-bubble-color" onPress={() => setBubbleColorOpen(true)}>
              <Icon name="Palette" size={16} color="#fff" />
              <Text style={styles.secondaryBtnText}>{t("chatBubble.title")}</Text>
            </TouchableOpacity>
          )}
          {isMember && !!walletAddress && (
            // Every photo, GIF and voice note sent in this chat.
            <TouchableOpacity style={styles.secondaryBtn} testID="community-chat-media" onPress={() => navigation.navigate(ScreenNames.ChatMedia, { communityId: community.id })}>
              <Icon name="Images" size={16} color="#fff" />
              <Text style={styles.secondaryBtnText}>{t("chatMedia.media", { defaultValue: "Media" })}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => setShareOpen(true)}>
            <Icon name="Share2" size={16} color="#fff" />
            <Text style={styles.secondaryBtnText}>{t("communities.share")}</Text>
          </TouchableOpacity>
          {abilities.canManage && (
            <TouchableOpacity style={styles.secondaryBtn} onPress={() => setManageOpen(true)}>
              <Icon name="Settings" size={16} color="#fff" />
              <Text style={styles.secondaryBtnText}>
                {t("communities.manageButton", { defaultValue: "Manage" })}
              </Text>
              {pendingMembers.length > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>
                    {pendingMembers.length > 99 ? "99+" : pendingMembers.length}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          )}
        </View>
      </View>

      <EarnNftStrip action="join_community" targetId={community.id} refreshKey={isMember} style={styles.earnStrip} />
      {TabBar}
      </ScenePane>
      {tab === "posts" && walletAddress && isMember && (
        <View style={{ marginTop: flat ? 12 : 0, marginBottom: flat ? 0 : 10, paddingHorizontal: sideGap }}>
          <KitButton label={t("shareIn.newPost")} icon={<Icon name="SquarePen" size={16} />} onPress={() => navigation.navigate(ScreenNames.Upload, { tab: "feed", community: community.slug })} />
        </View>
      )}
      {tab==='posts' && walletAddress && abilities.can('send_messages') && abilities.can('embed_links') && (
        <AddExistingPost communityId={community.id} wallet={walletAddress} />
      )}
    </View>
  );

  const refreshControl = (
    <DeHubRefreshControl
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
      tintColor={theme.colors.accent}
    />
  );

  return (
    <View className="flex-1 bg-theme-neutrals-900" onTouchMove={coverHold.holding ? coverHold.release : undefined}>
      <CatchUpSheet
        visible={catchUpOpen}
        onClose={() => setCatchUpOpen(false)}
        onPick={(period) => {
          if (!walletAddress) return;
          void runCatchUp({ communityId: community.id, walletAddress, period, t, lang: i18n.language, navigation });
        }}
      />
      <ScreenHeader
        title={kind === "group" ? community.name : t("communities.title")}
        onBackPress={backToChat ? showChat : undefined}
        pillLine={tab === "chat" ? (
          // Club top row: the group's picture, name and member count (or who
          // is typing). Tapping it opens About, where the full card lives.
          <TouchableOpacity
            onPress={() => setTab("about")}
            accessibilityRole="button"
            accessibilityHint={t("communities.about")}
            style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 }}
          >
            <View style={styles.pillAvatar}>
              {community.avatar_url ? (
                <Image source={storageImageSource(community.avatar_url, 32)} style={styles.pillAvatarImg} contentFit="cover" />
              ) : (
                <Icon name="Users" size={16} color="#808089" />
              )}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} className="text-theme-neutrals-100 font-semibold" style={styles.pillName}>
                {community.name}
              </Text>
              <Text numberOfLines={1} className="text-theme-neutrals-400" style={styles.pillCount}>
                {typingText ?? memberCountLabel(t, community.member_count)}
              </Text>
            </View>
          </TouchableOpacity>
        ) : undefined}
        subtitle={tab === "chat" ? typingText ?? undefined : undefined}
        rightContent={(isMember && kind === "group") || (tab === "chat" && (isMember || !community.is_private)) ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            {tab === "chat" && (isMember || !community.is_private) ? (
              <TouchableOpacity
                onPress={() => setSearchOpen(true)}
                style={{ width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" }}
                activeOpacity={0.6}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={t("publicChat.searchMessages")}
              >
                <Icon name="Search" size={18} color="#FFFFFF" />
              </TouchableOpacity>
            ) : null}
            {tab === "chat" && isMember && walletAddress ? (
              <TouchableOpacity
                onPress={() => setToolsOpen(!toolsOpen)}
                style={{ width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center",
                  backgroundColor: toolsOpen ? "rgba(255,255,255,0.12)" : "transparent" }}
                activeOpacity={0.6}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityState={{ expanded: toolsOpen }}
                accessibilityLabel={toolCopy(i18n.language).tools}
                testID="community-chat-tools"
              >
                <Icon name="Plus" size={19} color="#FFFFFF" />
              </TouchableOpacity>
            ) : null}
            {tab === "chat" && isMember && walletAddress ? (
              <TouchableOpacity
                onPress={() => setCatchUpOpen(true)}
                style={{ width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" }}
                activeOpacity={0.6}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={t("communities.catchUp.button", { defaultValue: "Catch me up" })}
                testID="community-catch-up"
              >
                <Icon name={CATCH_UP_ICON} size={18} color="#FFFFFF" />
              </TouchableOpacity>
            ) : null}
            {isMember && !isPublicChat && (kind === "group" || (kind === "community" && tab === "chat")) ? (
              <GroupCallButtons roomOnly={kind !== "group"} groupId={community.id} groupName={community.name} groupTopic={community.description} members={members.map((m) => m.wallet_address)} canStart={abilities.isOwner || abilities.isAdmin || abilities.can("start_calls")} />
            ) : null}
          </View>
        ) : undefined}
      />
      <CoverHold shown={coverHold.holding && tab !== "chat"}>{cover}</CoverHold>
      {tab === "posts" ? (
        <View className="flex-1">
          <View collapsable={false} style={{ flex: 1, opacity: headerDrawn ? 1 : 0 }}>
          {community.is_private && !isMember ? <ScrollView showsVerticalScrollIndicator={false}>{HeaderBlock}{membership === undefined ? <PageContentSkeleton section={false} /> : <View style={styles.joinFirst}><PageEmpty icon="communities" title={t('communities.joinToSeePosts')} /></View>}</ScrollView> : <CommunityFeedRoute
            communityId={community.id}
            wallet={walletAddress || null}
            canModerate={abilities.can('delete_messages')}
            communitySlug={community.slug}
            memberAddresses={memberAddresses}
            isMember={isMember}
            listHeader={HeaderBlock}
          />}
          </View>
          {/* A list draws nothing until it has measured itself, so the page went
              blank between its placeholder and its header. */}
          {!headerDrawn && <View pointerEvents="none" style={StyleSheet.absoluteFill}><CommunityPageSkeleton /></View>}
        </View>
      ) : tab === "chat" ? (
        <View className="flex-1">
          <ScenePane pinned>{TabBar}</ScenePane>
          <View className="flex-1">
            <ChatBackgroundLayer background={chatBackground} />
            <AboveButtons>
            {/* The server keeps a private room's messages from anyone outside
                it: asking for them only drew "Failed to load". */}
            {community.is_private && !isMember ? (membership === undefined && walletAddress ? <ChatLinesSkeleton /> : (
              <View style={styles.joinFirst}>
                <PageEmpty
                  icon="messages"
                  title={t(isPending ? "communities.joinRequestSent" : "communities.joinToChat")}
                  action={isPending ? undefined : <KitButton label={joinLabel} disabled={actionLoading} onPress={handleJoinLeave} />}
                />
              </View>
            )) : <View style={chatGlass ? styles.chatPane : styles.chatOpen}>
            {chatGlass ? <SceneGlass /> : null}
            <OnPaneContext.Provider value={chatGlass}><CommunityChatPanel
              community={community}
              membership={membership}
              isMember={isMember}
              onJoin={handleJoinLeave}
              joining={actionLoading}
              jumpTo={chatJump}
              onLeave={() => { if (navigation.canGoBack()) navigation.goBack(); }}
              toolsOpen={toolsOpen}
              onToolsOpenChange={setToolsOpen}
              onBubbleColor={() => setBubbleColorOpen(true)}
              sharedIn={route.params?.sharedIn}
            /></OnPaneContext.Provider>
            </View>}
            </AboveButtons>
          </View>
        </View>
      ) : tab === "events" ? (
        <CommunityEventsTab
          communityId={community.id}
          allowExport={publicRoom(community)}
          canCreate={abilities.can("create_events")}
          listHeader={HeaderBlock}
          refreshControl={refreshControl}
        />
      ) : tab === "members" ? (
        <FlatList
          className="flex-1"
          data={pagedMembers}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ paddingBottom: TAB_BAR_CONTENT_INSET + 24 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={refreshControl}
          ListHeaderComponent={HeaderBlock}
          onEndReached={() => {
            if (visibleMembers < sortedMembers.length) setVisibleMembers((n) => n + MEMBERS_PAGE);
          }}
          onEndReachedThreshold={PAGE_LEAD}
          ListEmptyComponent={
            <PageEmpty icon="communities" title={t(community.is_private && !isMember ? "communities.joinToSeeMembers" : "communities.noMembers")} />
          }
          renderItem={({ item: m, index }) => {
            const muted = !!m.muted_until && new Date(m.muted_until).getTime() > Date.now();
            const profile = memberProfiles[m.wallet_address.toLowerCase()];
            const waiting = !profile && !answeredProfiles.has(m.wallet_address.toLowerCase());
            const name = waiting ? "" : personName(profile);
            const avatar = getAvatarUrl(profile?.avatarImageUrl || "");
            return (
              <PaneRow first={index === 0} last={index === pagedMembers.length - 1}><TouchableOpacity
                activeOpacity={0.7}
                onPress={() =>
                  showUserProfile(profile?.username || m.wallet_address, { source: "community-members" })
                }
                onLongPress={() => holdPerson(
                  { ...profile, address: m.wallet_address },
                  () => showUserProfile(profile?.username || m.wallet_address, { source: "community-members" }),
                )}
                className="mx-4 py-3 border-b border-white/5 flex-row items-center justify-between gap-2"
              >
                <View className="flex-row items-center gap-3 flex-1 min-w-0">
                  {waiting ? <SkeletonBlock style={styles.faceWaiting} /> : (
                    <Avatar
                      uri={avatar && avatar !== "default-avatar" ? avatar : undefined}
                      size={36}
                      name={name}
                    />
                  )}
                  <View className="flex-1 min-w-0">
                    <View className="flex-row items-center gap-1.5">
                      {m.role === "owner" && <Icon name="Crown" size={13} color="#fff" />}
                      {m.role === "admin" && <Icon name="Shield" size={13} color="#A1A1AA" />}
                      {waiting ? <SkeletonBlock style={styles.nameWaiting} /> : (
                        <Text className="text-white text-sm font-medium flex-shrink" numberOfLines={1}>
                          {name}
                        </Text>
                      )}
                      {kind === "group" && <OnlineDot address={m.wallet_address} />}
                      {muted && (
                        <Text className="text-white/60 text-xs">
                          {t("communities.muted", { defaultValue: "Muted" })}
                        </Text>
                      )}
                    </View>
                    {waiting ? <SkeletonBlock style={styles.handleWaiting} /> : (
                      <Text className="text-zinc-500 text-xs mt-0.5" numberOfLines={1}>
                        {personHandle(profile)}
                      </Text>
                    )}
                  </View>
                </View>
                <Text className="text-zinc-500 text-xs capitalize">
                  {m.custom_title || t(`communities.roles.${m.role}`, { defaultValue: m.role })}
                </Text>
              </TouchableOpacity></PaneRow>
            );
          }}
          showsVerticalScrollIndicator={false}
        />
      ) : (
        // Edge-to-edge Android no longer resizes the window for the keyboard,
        // so the About editor's fields would sit behind it. Shrinking the
        // ScrollView lets it scroll the focused field into view.
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior="padding"
          keyboardVerticalOffset={keyboardOffset}
        >
          <ScrollView
            className="flex-1"
            contentContainerStyle={{ paddingBottom: TAB_BAR_CONTENT_INSET + 24 }}
            keyboardShouldPersistTaps="handled"
            refreshControl={refreshControl}
            showsVerticalScrollIndicator={false}
          >
            {HeaderBlock}
            {tab === "about" && (
              <ScenePane><View className="px-4 pt-2 pb-4">
                {kind === "group" && canMute && walletAddress && (
                  <GroupBoost key={community.id+walletAddress} id={community.id} name={community.name} wallet={walletAddress}/>
                )}
                <TopHolders community={community} />

                {abilities.can("change_info") ? (
                  <CommunityInfoEditor community={community} onSaved={load} />
                ) : null}

                {/*
                  Privacy is a governance setting, not a cosmetic edit — the RPC
                  requires rank on top of change_info, so a plain member holding
                  the "change info" member right must not see this switch.
                */}
                {abilities.canManageSettings ? (
                  <View style={styles.settingCard}>
                    <SwitchLine className="flex-row items-center justify-between gap-3">
                      <View className="flex-1">
                        <Text className="text-white text-sm font-medium">
                          {community.is_private
                            ? t("communities.privateLabel")
                            : t("communities.publicLabel")}
                        </Text>
                        <Text className="text-zinc-500 text-xs mt-0.5">
                          {community.is_private
                            ? t("communities.privateHint", {
                                defaultValue: "New members must be approved to join.",
                              })
                            : t("communities.publicHint", {
                                defaultValue: "Anyone can join instantly.",
                              })}
                        </Text>
                      </View>
                      {privacySaving ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <CustomSwitch accessibilityLabel={community.is_private ? t("communities.privateLabel") : t("communities.publicLabel")}
                          value={community.is_private}
                          onValueChange={handlePrivacyToggle}
                        />
                      )}
                    </SwitchLine>
                  </View>
                ) : (
                  <Text className="text-zinc-500 text-xs mt-4">
                    {community.is_private
                      ? t("communities.privateLabel")
                      : t("communities.publicLabel")}
                  </Text>
                )}

                {kind === "group" && canMute && (
                  <View style={styles.settingCard}>
                    <SwitchLine className="flex-row items-center justify-between gap-3">
                      <View className="flex-1">
                        <Text className="text-white text-sm font-medium">{t("communities.muteChat")}</Text>
                      </View>
                      <CustomSwitch accessibilityLabel={t("communities.muteChat")} value={chatMuted} onValueChange={toggleMute} />
                    </SwitchLine>
                  </View>
                )}
              </View></ScenePane>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      {abilities.canManage && (
        <CommunityManageSheet
          community={community}
          membership={membership}
          visible={manageOpen}
          initialTab={manageTab}
          onClose={() => {
            setManageOpen(false);
            setManageTab(null);
            void load();
          }}
        />
      )}
      {searchOpen && tab === "chat" ? (
        <LiveChatSearch
          filters={SEARCH_FILTERS}
          text={searchText}
          person={searchPerson}
          search={chatSearch}
          activeId={chatJump?.id ?? null}
          onText={setSearchText}
          onPickPerson={(person) => { setSearchPerson(person); setSearchText(""); }}
          onOpenResult={(index) => {
            const hit = chatSearch.results[index];
            if (!hit) return;
            rememberChatSearch(searchText);
            setChatJump((prev) => ({ id: hit._id, n: (prev?.n ?? 0) + 1 }));
            closeChatSearch();
          }}
          onClose={closeChatSearch}
        />
      ) : null}
      <DeHubRefreshMark refreshing={refreshing} />
      <WhenOpened open={backgroundOpen}>
        {() => (
        <ChatBackgroundEditor
          visible={backgroundOpen}
          onClose={() => setBackgroundOpen(false)}
          current={chatPrefs.get(roomChatId(community.id))?.background}
          walletAddress={walletAddress}
          onSave={(background) => updateChatPref(roomChatId(community.id), { background })}
        />
        )}
      </WhenOpened>
      <WhenOpened open={bubbleColorOpen}>
        {() => (
          <ChatBubbleColorSheet chatId={roomChatId(community.id)} visible={bubbleColorOpen} onClose={() => setBubbleColorOpen(false)} />
        )}
      </WhenOpened>
      {entryWithTokens ? (
        <TokenEntrySheet
          visible={!!payingWallet}
          onClose={() => setPayingWallet(null)}
          kind="community"
          id={community.id}
          name={community.name}
          price={entryPrice}
          wallet={payingWallet ?? ""}
          onPaid={() => { if (payingWallet) void joinAfterPaying(payingWallet); }}
        />
      ) : null}
      <CommunityShareMenu open={shareOpen} onClose={() => setShareOpen(false)} community={community} wallet={walletAddress} canInvite={abilities.can('add_members')} isMember={isMember} />
    </View>
  );
};

const styles = StyleSheet.create({
  faceWaiting: { width: 36, height: 36, borderRadius: avatarRadius(36) },
  nameWaiting: { width: 112, height: 12, borderRadius: 4, marginVertical: 4 },
  handleWaiting: { width: 76, height: 10, borderRadius: 4, marginTop: 5, marginBottom: 3 },
  joinFirst: { padding: 12 },
  chatOpen: { flex: 1 },
  chatPane: { flex: 1, marginHorizontal: 8, marginBottom: 6, borderRadius: 12, overflow: "hidden" },
  earnStrip: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
  factRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 6,
  },
  // Above the words' pane, which the picture hangs over.
  bannerWrap: { height: 140, position: "relative", zIndex: 1 },
  words: { marginTop: 8 },
  banner: { width: "100%", height: "100%" },
  bannerEditBadge: { position: "absolute", right: 12, bottom: 12, width: 30, height: 30, borderRadius: 15, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" },
  avatarEditBadge: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.35)", alignItems: "center", justifyContent: "center" },
  avatarOverlay: { position: "absolute", left: 16, bottom: -32 },
  avatarBox: {
    width: 72,
    height: 72,
    borderRadius: 12,
    backgroundColor: theme.colors.neutrals[800],
    borderWidth: 3,
    borderColor: theme.colors.neutrals[900],
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatar: { width: "100%", height: "100%" },
  actionBtn: {
    backgroundColor: "#fff",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
    minWidth: 88,
    alignItems: "center",
  },
  leaveBtn: { backgroundColor: "rgba(255,255,255,0.1)" },
  welcome: { flexDirection: "row", alignItems: "center", gap: 6 },
  actionBtnText: { color: "#000", fontWeight: "600", fontSize: 14 },
  leaveBtnText: { color: "#fff" },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.1)",
  },
  secondaryBtnText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  badge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: theme.colors.destructive,
    alignItems: "center",
    justifyContent: "center",
  },
  // destructive is #F4F4F5 on the monochrome ramp; white on it is invisible.
  badgeText: { color: theme.colors.accentForeground, fontSize: 10, fontWeight: "700", lineHeight: 12 },
  settingCard: {
    marginTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.1)",
    paddingVertical: 16,
  },
  pillName: { fontSize: 14, lineHeight: 18 },
  pillCount: { fontSize: 11, lineHeight: 14 },
  pillAvatar: { width: 28, height: 28, borderRadius: 7, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.08)", alignItems: "center", justifyContent: "center", flexShrink: 0 },
  pillAvatarImg: { width: 28, height: 28 },
  tabBar: {
    flexDirection: "row",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.08)",
    paddingHorizontal: 8,
  },
  tab: {
    flexGrow: 1,
    flexShrink: 1,
    alignItems: "center",
    paddingHorizontal: 4,
    paddingVertical: 12,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabActive: { borderBottomColor: "#fff" },
  tabText: { color: "#A1A1AA", fontSize: 14, fontWeight: "500" },
  tabTextActive: { color: "#fff", fontWeight: "600" },
});

export default CommunityDetailScreen;
