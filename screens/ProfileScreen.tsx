import React, { startTransition, useCallback, useContext, useEffect, useState } from "react";
import { View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import ProfileTabs from "../components/Profile/ProfileTabs";
import { useUser, useAuthState, useAuthActions } from "../context/AuthContext";
import ProfileSignInPrompt from "../components/Profile/ProfileSignInPrompt";
import ScreenHeader from "../components/ScreenHeader";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useCanGoBack } from "../hooks/useCanGoBack";
import { RouteBusyContext } from "../context/RouteBusyContext";
import { TabBarHideProvider } from "../context/TabBarHideContext";
import ShellCover from "../navigation/ShellCover";
import StandaloneTabBar from "../navigation/StandaloneTabBar";
import UnderShell from "../navigation/UnderShell";
import { SHELL_REVEAL_MS, useShellCover } from "../navigation/useShellCover";
import { useProfileRefresh } from "../hooks/useProfileRefresh";
import { ScreenNames } from "../navigation/ScreenNames";
import UserProfileSkeleton from "../components/UserProfile/UserProfileSkeleton";
import { getAvatarUrl } from "../libs/misc";
import { PANE_ART_WAIT_MS } from "../components/Profile/usePaneHandover";
import { PROFILE_AVATAR_SIZE } from "../components/Profile/useProfileCollapse";
import { useTabSlideBack } from "../hooks/useSwipeBack";

const ProfileScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { isSignedIn } = useAuthState();
  const user = useUser();

  const { refreshUser } = useAuthActions();
  const canPop = useCanGoBack();
  // As a tab the real bottom bar is already there; pushed on the stack it
  // brings its own copy.
  const route = useRoute<any>();
  const asTab = route.name === ScreenNames.ProfileTab;
  // A notification can ask for one tab (the Cards tab after a card trade).
  const openTab = typeof route.params?.tab === "string" ? route.params.tab : undefined;

  // As a tab on iPhone the arrow slides the page off over Home, like the swipe.
  const slideBack = useTabSlideBack();
  const goBack = useCallback(() => {
    if (slideBack?.()) return;
    navigation.goBack();
  }, [navigation, slideBack]);

  // The full profile (header, tabs, grid, pinned communities) took ~0.7s to
  // build on a Galaxy S24+, and native-stack only starts the slide once the
  // first render commits, so the tap looked frozen. The first frame is a
  // skeleton with your own avatar and name in place; the page builds on the
  // next frame while the slide runs.
  const [built, setBuilt] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => startTransition(() => setBuilt(true)));
    return () => cancelAnimationFrame(frame);
  }, []);
  // That placeholder stays over the page until the page has drawn your photo,
  // then dissolves. When the route's own shell is still up, it does that.
  const reducedMotion = useReducedMotion();
  const routeShell = useContext(RouteBusyContext);
  const [underRoute] = useState(() => !!routeShell?.covers());
  const { busy, covered, hides, fading, dropped, gone } = useShellCover(built, { reducedMotion, off: underRoute, holdMs: PANE_ART_WAIT_MS });

  useProfileRefresh(isSignedIn ? user?.walletAddress || user?.address : undefined, refreshUser);

  if (!isSignedIn) {
    return (
      <View className="flex-1 bg-theme-neutrals-900">
        <ProfileSignInPrompt />
        <ScreenHeader overlay plainBack title="" canGoBack={canPop} onBackPress={goBack} />
        {!asTab && <StandaloneTabBar />}
      </View>
    );
  }

  const me = user as any;
  // Profile sits above the tabs on the root stack, so it brings its own copy
  // of the bottom nav, hiding on scroll the same way. No dehub mark bar on top:
  // that bar is Home's only. A pushed profile gets a plain back arrow
  // floating over its cover.
  const page = (
    <View className="flex-1 bg-theme-neutrals-900">
      <View className="flex-1">
        {built ? (
          <RouteBusyContext.Provider value={underRoute ? routeShell : busy}>
            <UnderShell covered={hides} fading={fading} duration={SHELL_REVEAL_MS}>
              <ProfileTabs canGoBack={canPop} onBackPress={goBack} openTab={openTab} />
            </UnderShell>
          </RouteBusyContext.Provider>
        ) : null}
        {!built || covered ? (
          <ShellCover over={built} fading={fading} dropped={dropped} duration={SHELL_REVEAL_MS} onGone={gone}>
            <View className="flex-1 bg-theme-neutrals-900">
              <UserProfileSkeleton
                seed={{
                  displayName: me?.displayName || me?.username,
                  avatarUrl: me?.avatarImageUrl ? getAvatarUrl(me.avatarImageUrl, PROFILE_AVATAR_SIZE) : undefined,
                }}
              />
              <ScreenHeader overlay plainBack title="" canGoBack={canPop} onBackPress={goBack} />
            </View>
          </ShellCover>
        ) : null}
      </View>

      {!asTab && <StandaloneTabBar />}
    </View>
  );
  // A tab scrolls the tab navigator's bar; a pushed page scrolls its own.
  return asTab ? page : <TabBarHideProvider>{page}</TabBarHideProvider>;
};

export default ProfileScreen;
