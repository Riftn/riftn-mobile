import { canOpenOfferPost, fractionOfferTarget } from "../../libs/fraction-offer-target";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CommonActions, StackRouter } from "@react-navigation/routers";

const readSource = (path: string) =>
  readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * Notification taps have to land where the thing they are about lives. Each
 * of these used to open the right screen on the wrong tab, or nothing at all.
 */
describe("notification tap targets", () => {
  it("opens Settings on Assets for badge lending, from the row and the push", () => {
    const screen = readSource("screens/NotificationScreen.tsx");
    const push = readSource("services/push/PushNotificationsProvider.tsx");

    expect(screen).toContain(
      "leaveTo(ScreenNames.AccountSettings, { initialTab: 'assets' });",
    );
    expect(push).toContain(
      "navigation.navigate(ScreenNames.AccountSettings, { initialTab: 'assets' });",
    );
    expect(screen).not.toContain("navigate(ScreenNames.AccountSettings as never)");
    expect(push).not.toContain("navigate(ScreenNames.AccountSettings);");
  });

  it("opens Settings on Assets from the wrong-network pay-per-view gate", () => {
    const videoArea = readSource("components/VideoPlayer/VideoArea.tsx");

    expect(videoArea).toContain(
      'navigation.navigate(ScreenNames.AccountSettings, { initialTab: "assets" });',
    );
  });

  it("opens Usernames on Offers for an offer row, including on an open screen", () => {
    const screen = readSource("screens/NotificationScreen.tsx");
    const usernames = readSource("screens/UsernamesScreen.tsx");
    const types = readSource("navigation/types.ts");

    expect(screen).toContain("leaveTo(ScreenNames.Usernames, { tab: 'offers' });");
    expect(types).toContain(
      '[ScreenNames.Usernames]: { handle?: string; tab?: "browse" | "mine" | "sell" | "offers" } | undefined;',
    );
    // Starts from the param, guarded, so a junk ?tab= from a link is ignored.
    expect(usernames).toContain(
      'useState<UsernamesTab>(() => asUsernamesTab(route.params?.tab) ?? "browse")',
    );
    // And re-selects when navigate() reuses an already-open Usernames screen.
    expect(usernames).toMatch(
      /useEffect\(\(\) => \{\s*const next = asUsernamesTab\(routeParams\?\.tab\);\s*if \(next\) setTab\(next\);\s*\}, \[routeParams\]\);/,
    );
  });

  it("makes DAO rows tappable and sends them to the DAO screen with their proposal", () => {
    const screen = readSource("screens/NotificationScreen.tsx");

    expect(screen).toContain("if (String(typeStr).startsWith('dao_')) return true;");
    expect(screen).toMatch(
      /default:[\s\S]*?if \(String\(type\)\.startsWith\('dao_'\)\) \{\s*const proposalId = \(notification as CustomNotificationItem\)\.customReferenceId;\s*leaveTo\(ScreenNames\.Dao as never, \(proposalId \? \{ proposalId \} : undefined\) as never\);\s*break;\s*\}/,
    );
  });

  describe("new-message push", () => {
    const push = readSource("services/push/PushNotificationsProvider.tsx");

    it("reads the conversation from the /dm/<id> deep link before falling back", () => {
      expect(push).toContain("deepLink.match(/\\/dm\\/([^/?#]+)/)?.[1]");
      expect(push).toContain(
        "const chatId = conversationId || conversationIdFromDeepLink(data.deepLink);",
      );

      const re = /\/dm\/([^/?#]+)/;
      expect("/dm/abc123".match(re)?.[1]).toBe("abc123");
      expect("https://dehub.io/app/dm/abc123?ref=push".match(re)?.[1]).toBe("abc123");
      expect("/dm/".match(re)).toBeNull();
    });

    it("names Root and pops back to it for the Messages list", () => {
      expect(push).toContain(
        "navigation.navigate(ScreenNames.Root, { screen: ScreenNames.DM }, { pop: true });",
      );
      expect(push).not.toContain("navigation.navigate(ScreenNames.DM);");
    });

    // The App stack holds Root (the tab navigator) plus pushed pages. DM is a
    // tab inside Root, so the stack cannot resolve it by name.
    const options = {
      routeNames: ["Root", "Leaderboard", "Chat"],
      routeParamList: {},
      routeGetIdList: {},
    };
    const router = StackRouter({});
    const onPushedPage = () =>
      router.getStateForAction(
        router.getInitialState(options),
        CommonActions.navigate("Leaderboard"),
        options,
      )!;

    it("was dropped by the App stack when it named DM directly", () => {
      const state = onPushedPage();
      expect(state.routes.map((r) => r.name)).toEqual(["Root", "Leaderboard"]);
      expect(router.getStateForAction(state as any, CommonActions.navigate("DM"), options)).toBeNull();
    });

    it("goes back to the existing Root instead of stacking a second one", () => {
      const state = onPushedPage();
      const next = router.getStateForAction(
        state as any,
        CommonActions.navigate("Root", { screen: "DM" }, { pop: true }),
        options,
      )!;
      expect(next.routes.map((r) => r.name)).toEqual(["Root"]);
      expect(next.routes[0].params).toEqual({ screen: "DM" });

      // Without pop the stack pushes a second tab navigator on top.
      const pushed = router.getStateForAction(
        state as any,
        CommonActions.navigate("Root", { screen: "DM" }),
        options,
      )!;
      expect(pushed.routes.map((r) => r.name)).toEqual(["Root", "Leaderboard", "Root"]);
    });
  });

  it("opens the creator's reply itself, from the row and the push", () => {
    const screen = readSource("screens/NotificationScreen.tsx");
    const push = readSource("services/push/PushNotificationsProvider.tsx");

    expect(screen).toMatch(/case 'creator_comment_reply':\s*case 'comment_like':\s*if \(tokenId\) navigateToFeed\(tokenId, commentId, postType\);/);
    expect(push).toMatch(/case NotificationType\.CREATOR_COMMENT_REPLY:\s*case NotificationType\.COMMENT_LIKE:/);
    // An unknown type with a post still opens that post, not the list.
    expect(push).toContain("if (tokenId) navigation.navigate(ScreenNames.FeedDetail, { tokenId, commentId });\n          else navigation.navigate(ScreenNames.Notifications);");
  });
});

describe("leaving the notifications drawer on iOS", () => {
  // iOS presents the drawer as a native modal, so pages pushed from it and the
  // profile overlay opened underneath it and a tap only marked the row read.
  it("closes the drawer before opening a profile or a pushed page", () => {
    const screen = readSource("screens/NotificationScreen.tsx");

    expect(screen).toMatch(/const leaveDrawerOnIOS = useCallback\(\(\) => \{\s*if \(Platform\.OS !== 'ios'/);
    expect(screen).toMatch(/leaveDrawerOnIOS\(\);\s*showUserProfile\(identifier\);/);
    expect(screen).toContain("leaveTo(ScreenNames.FollowList, {");
    expect(screen).toContain("leaveTo(ScreenNames.Chat, { conversationId });");
    // Posts still open over the drawer, so Back returns to the list.
    expect(screen).toContain("navigation.navigate(ScreenNames.FeedDetail, { tokenId, commentId, postType, overDrawer: true });");
  });

  // That post covers the bottom bar on iPhone. Its reply box kept the bar's
  // room anyway and floated over the comments.
  it("rests the reply box on the screen edge when the post covers the bottom bar", () => {
    const post = readSource("screens/FeedDetailScreen.tsx");

    expect(post).toContain('const overBar = !embedded && Platform.OS === "ios" && !!route?.params?.overDrawer;');
    expect(post).toContain("embedded ? embeddedBottomInset : overBar ? 0 : TAB_BAR_CONTENT_INSET");
  });
});

describe("incoming fraction offers", () => {
  it('recovers the exact offer from an internal link and rejects conflicting targets', () => {
    const deepLink = '/app/post/42/info?tab=ownership&from=fraction-offer&offerId=original&buy=1';
    const expected = { tokenId: '42', tab: 'ownership', offerId: 'original' };
    expect(fractionOfferTarget(undefined, { metadata: { deepLink } })).toMatchObject(expected);
    expect(fractionOfferTarget(42, { deepLink })).toMatchObject(expected);
    expect(fractionOfferTarget(43, { deepLink })).toBeNull();
    expect(fractionOfferTarget(42, { deepLink, offerId: 'other' })).toBeNull();
    expect(fractionOfferTarget(42, { deepLink: deepLink + '&offerId=other' })).toBeNull();
    expect(fractionOfferTarget(42, { deepLink: '/app/post/42/info?offerId=bad%26buy' })).toBeNull();
    expect(fractionOfferTarget(undefined, { deepLink: 'https://example.com/app/post/42' })).toBeNull();
    expect(fractionOfferTarget(undefined, { deepLink: '/app/post/0' })).toBeNull();
  });

  it("uses the same Ownership target for the notification row and push", () => {
    expect(fractionOfferTarget(42)).toEqual({ tokenId: "42", tab: "ownership" });
    expect(fractionOfferTarget("42")).toEqual(fractionOfferTarget(42));
    expect(fractionOfferTarget(42, { metadata: { offer_id: "original" } })).toEqual({ tokenId: "42", tab: "ownership", offerId: "original", offerEntry: expect.any(Number) });
    for (const id of [null, undefined, 0, "0", -1, 1.5, "42?buy=1", "../42", {}, Number.MAX_SAFE_INTEGER + 1]) {
      expect(fractionOfferTarget(id)).toBeNull();
    }
    for (const file of ["screens/NotificationScreen.tsx", "services/push/PushNotificationsProvider.tsx"]) {
      expect(readSource(file)).toMatch(/case NotificationType.FRACTION_OFFER: \{\s+const target = fractionOfferTarget\(tokenId, (?:notification|data)\);\s+if \(target\) .*\(ScreenNames.PostInfo, target\);/);
    }
  });

  it("keeps unavailable and restricted posts out of the market", () => {
    const post = { tokenId: 42, status: "minted" };
    expect(canOpenOfferPost(post, "42", false)).toBe(true);
    expect(canOpenOfferPost(undefined, "42", true)).toBe(false);
    for (const flag of [{ isDeleted: true }, { nftOnly: true }, { tokenId: 43 }, { contentRating: "blocked" }, { status: "pending" }]) {
      expect(canOpenOfferPost({ ...post, ...flag }, "42", true)).toBe(false);
    }
    for (const flag of [{ isHidden: true }, { justMe: true }, { visibility: "followers" }]) {
      expect(canOpenOfferPost({ ...post, ...flag }, "42", false)).toBe(false);
      expect(canOpenOfferPost({ ...post, ...flag }, "42", true)).toBe(true);
    }
  });
});
