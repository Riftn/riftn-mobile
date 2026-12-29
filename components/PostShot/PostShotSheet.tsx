/**
 * The preview behind "Screenshot post" and "Screenshot comment": the finished
 * picture first, then what to do with it.
 *
 * The page that draws it sits out of sight in this sheet and is gone with it.
 * Dark values only: libs/jsx/tone flips them on the light themes.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Share, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import * as FileSystem from "expo-file-system/legacy";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../../context/ThemeContext";
import { track } from "../../libs/analytics";
import { copyImage, saveToLibrary } from "../../libs/assistantMedia";
import { reportError } from "../../libs/errorReporter";
import {
  POST_SHOT_DRAW_MS,
  POST_SHOT_PAGE,
  POST_SHOT_READY_MS,
  postShotScript,
  readPostShotAnswer,
  type PostShotFailure,
} from "../../libs/post-shot";
import { toastError } from "../../libs/toast";
import { canSharePicture, sharePicture } from "../../modules/media-bridge";
import { reportPostEvent } from "../../services/post-stats.service";
import { MOTION } from "../../theme/motion";
import SkeletonBlock from "../Feed/SkeletonBlock";
import { KitButton } from "../page/PageKit";
import CustomSwitch from "../ui/CustomSwitch";
import SwitchLine from "../ui/SwitchLine";
import { SheetScrollView } from "../ui/DraggableSheet";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";

const INK = "#F4F4F5";

interface Props {
  visible: boolean;
  onClose: () => void;
  tokenId: number | string;
  /** Set for a comment or a reply; the post it belongs to is drawn above it. */
  commentId?: number | string;
}

interface Picture { uri: string; ratio: number }

export default function PostShotSheet({ visible, onClose, tokenId, commentId }: Props) {
  const { t } = useTranslation();
  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" dragFromContent maxHeight="88%">
      <View style={styles.body} testID="post-shot-sheet">
        <View style={styles.handle} />
        <Text style={styles.title}>{commentId != null ? t("postShot.comment") : t("postShot.post")}</Text>
        <PostShotBody key={`${tokenId}:${commentId ?? ""}`} tokenId={tokenId} commentId={commentId} />
      </View>
    </GlassModal>
  );
}

function PostShotBody({ tokenId, commentId }: Pick<Props, "tokenId" | "commentId">) {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const { height } = useWindowDimensions();
  const isComment = commentId != null;
  const theme = isLight ? "light" : "dark";
  const quoteGone = t("postShot.quoteGone");

  const web = useRef<WebView>(null);
  const [pageUp, setPageUp] = useState(false);
  // A web view takes the phone's whole attention while it starts: the sheet comes up first.
  const [sheetUp, setSheetUp] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSheetUp(true), MOTION.open + 40);
    return () => clearTimeout(timer);
  }, []);
  const [attempt, setAttempt] = useState(0);
  const [showPost, setShowPost] = useState(true);
  const [picture, setPicture] = useState<Picture | null>(null);
  const [failure, setFailure] = useState<PostShotFailure | null>(null);
  const [saving, setSaving] = useState(false);
  /** The picture being waited for; an answer to an older ask is dropped. */
  const asked = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const fail = useCallback((reason: PostShotFailure, detail?: string) => {
    if (!mounted.current) return;
    asked.current += 1;
    if (detail) {
      reportError("PostShotSheet", [`post picture was not made: ${detail}`], {
        level: "warn",
        metadata: { platform: Platform.OS, tokenId: String(tokenId), comment: isComment },
      });
    }
    setPicture(null);
    setFailure(reason);
  }, [tokenId, isComment]);

  useEffect(() => {
    if (!sheetUp || pageUp || failure) return;
    const timer = setTimeout(() => fail("unavailable", "no answer from the page"), POST_SHOT_READY_MS);
    return () => clearTimeout(timer);
  }, [sheetUp, pageUp, failure, attempt, fail]);

  useEffect(() => {
    if (!pageUp) return;
    const id = (asked.current += 1);
    web.current?.injectJavaScript(postShotScript({
      id,
      tokenId: String(tokenId),
      commentId: isComment ? String(commentId) : undefined,
      theme,
      showPost,
      labels: { quoteGone },
    }));
    const timer = setTimeout(() => { if (asked.current === id) fail("unavailable", "drawing took too long"); }, POST_SHOT_DRAW_MS);
    return () => clearTimeout(timer);
  }, [pageUp, tokenId, commentId, isComment, theme, showPost, quoteGone, fail]);

  const onMessage = useCallback(async (event: WebViewMessageEvent) => {
    const answer = readPostShotAnswer(event.nativeEvent.data);
    if (!answer) return;
    if (answer.type === "ready") return setPageUp(true);
    if (answer.id !== asked.current) return;
    if (answer.type === "failed") return fail(answer.reason);
    try {
      // A name of its own per picture: the image view keeps what it read under a path.
      const uri = `${FileSystem.cacheDirectory}riftn-${isComment ? `comment-${commentId}` : `post-${tokenId}`}-${Date.now()}.png`;
      await FileSystem.writeAsStringAsync(uri, answer.base64, { encoding: FileSystem.EncodingType.Base64 });
      if (!mounted.current || answer.id !== asked.current) return;
      setPicture({ uri, ratio: answer.width / answer.height });
    } catch (error) {
      fail("unavailable", `could not write the file: ${(error as Error)?.message}`);
    }
  }, [fail, isComment, commentId, tokenId]);

  const again = useCallback(() => {
    setFailure(null);
    setPageUp(false);
    setAttempt((n) => n + 1);
  }, []);

  const count = useCallback((how: string) => {
    track("share", { kind: isComment ? "comment" : "post", channel: `screenshot_${how}`, has_ref: false });
    if (!isComment) reportPostEvent(String(tokenId), "share");
  }, [isComment, tokenId]);

  const save = useCallback(async () => {
    if (!picture || saving) return;
    setSaving(true);
    try {
      if (await saveToLibrary(picture.uri, "image")) count("save");
    } finally {
      if (mounted.current) setSaving(false);
    }
  }, [picture, saving, count]);

  // Android builds from before 1.21.2 can only share text, so they get Copy image.
  const canShareFile = Platform.OS === "ios" || canSharePicture();
  const pass = useCallback(async () => {
    if (!picture) return;
    if (!canShareFile) {
      await copyImage(picture.uri);
      return count("copy");
    }
    try {
      if (Platform.OS === "android") {
        if (!sharePicture(await FileSystem.getContentUriAsync(picture.uri))) throw new Error("No share screen");
        return count("share");
      }
      const result = await Share.share({ url: picture.uri });
      if (result.action === Share.sharedAction) count("share");
    } catch {
      toastError(t("postShot.shareFailed"));
    }
  }, [picture, canShareFile, count, t]);

  const messages: Record<PostShotFailure, string> = {
    restricted: t("postShot.restricted"),
    photo: t("postShot.photoFailed"),
    long: t("postShot.tooLong"),
    unavailable: t("postShot.failed"),
  };

  return (
    <>
      <SheetScrollView
        style={{ height: Math.round(height * 0.46), flexGrow: 0 }}
        contentContainerStyle={styles.preview}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
      >
        {picture ? (
          <Image
            source={{ uri: picture.uri }}
            style={{ width: "100%", aspectRatio: picture.ratio }}
            contentFit="contain"
            transition={160}
            accessible
            accessibilityLabel={isComment ? t("postShot.commentAlt") : t("postShot.postAlt")}
            testID="post-shot-picture"
          />
        ) : failure ? (
          <View style={styles.notice} accessibilityRole="alert">
            <Text style={styles.noticeText}>{messages[failure]}</Text>
            {(failure === "photo" || failure === "unavailable") && (
              <KitButton variant="quiet" label={t("common.tryAgain")} onPress={again} />
            )}
          </View>
        ) : (
          <SkeletonBlock style={{ width: "100%", height: Math.round(height * 0.46), borderRadius: 12 }} />
        )}
      </SheetScrollView>

      {isComment && failure !== "restricted" && (
        <SwitchLine style={styles.option}>
          <Text style={styles.optionText}>{t("postShot.showPost")}</Text>
          <CustomSwitch value={showPost} onValueChange={setShowPost} disabled={!!failure} accessibilityLabel={t("postShot.showPost")} />
        </SwitchLine>
      )}

      {!failure && (
        <View style={styles.actions}>
          <KitButton
            fit
            style={styles.action}
            label={t("postShot.saveToPhotos")}
            icon={<Icon name="Download" size={16} />}
            disabled={!picture || saving}
            onPress={() => void save()}
          />
          <KitButton
            fit
            style={styles.action}
            variant="quiet"
            label={canShareFile ? t("postOptions.share") : t("postOptions.copyImage")}
            icon={<Icon name={canShareFile ? "Share2" : "Copy"} size={16} />}
            disabled={!picture}
            onPress={() => void pass()}
          />
        </View>
      )}

      {sheetUp && !failure && (
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.page}>
          <WebView
            key={attempt}
            ref={web}
            source={{ uri: POST_SHOT_PAGE }}
            originWhitelist={["https://riftn.com"]}
            javaScriptEnabled
            scrollEnabled={false}
            setSupportMultipleWindows={false}
            onMessage={(event) => void onMessage(event)}
            onError={() => fail("unavailable", "page did not load")}
            onHttpError={(event) => fail("unavailable", `page answered ${event.nativeEvent.statusCode}`)}
            onContentProcessDidTerminate={() => fail("unavailable", "web view stopped")}
            onRenderProcessGone={() => fail("unavailable", "web view stopped")}
          />
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 20, gap: 14 },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.22)" },
  title: { color: INK, fontSize: 18, fontWeight: "700" },
  preview: { flexGrow: 1, justifyContent: "center" },
  notice: { minHeight: 180, alignItems: "center", justifyContent: "center", gap: 14, paddingHorizontal: 16 },
  noticeText: { color: INK, fontSize: 15, lineHeight: 21, textAlign: "center", maxWidth: 320 },
  option: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 },
  optionText: { color: INK, fontSize: 15, fontWeight: "500", flexShrink: 1 },
  actions: { flexDirection: "row", gap: 8 },
  action: { flex: 1 },
  // Kept in the sheet, not off screen: a web view that is out of view stops drawing.
  page: { position: "absolute", left: 0, bottom: 0, width: 2, height: 2, opacity: 0.01, overflow: "hidden" },
});
