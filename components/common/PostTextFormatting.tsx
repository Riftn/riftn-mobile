import React, { type ReactNode, type RefObject, useCallback, useRef, useState } from "react";
import { Pressable, Text, TextInput, View, type TextStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { BoldText } from "../../libs/bold-markup";
import {
  applyPostLink, createPostLinkRegex, postTextRuns, safePostLinkUrl, togglePostTextStyle,
  type PostTextSelection, type PostTextStyle,
} from "../../libs/post-text-format";
import { openInApp } from "../../libs/links.utils";
import { LinkGlyph } from "./LinkEmoji";

export function postRunStyle(styles: readonly PostTextStyle[]): TextStyle {
  return {
    fontWeight: styles.includes("b") ? "700" : undefined,
    fontStyle: styles.includes("i") ? "italic" : undefined,
    textDecorationLine: styles.includes("u") ? "underline" : undefined,
  };
}

/** A run of post text with its linked words (`[words](https://…)`) tappable. */
function RunWithLinks({ text }: { text: string }) {
  if (!text.includes("](")) return <BoldText text={text} />;
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const m of text.matchAll(createPostLinkRegex())) {
    const index = m.index ?? 0;
    if (index > cursor) parts.push(<BoldText key={`t${cursor}`} text={text.slice(cursor, index)} />);
    const url = m[2];
    parts.push(
      <Text key={`l${index}`} accessibilityRole="link" accessibilityHint={url} suppressHighlighting
        style={{ textDecorationLine: "underline" }} onPress={() => openInApp(url)}>
        {m[1]}
      </Text>,
    );
    cursor = index + m[0].length;
  }
  if (cursor < text.length) parts.push(<BoldText key={`t${cursor}`} text={text.slice(cursor)} />);
  return <>{parts}</>;
}

export function PostStyledText({ text }: { text?: string | null }) {
  if (!text) return null;
  return <>{postTextRuns(text).map((run, index) => {
    const content: ReactNode = <RunWithLinks text={run.text} />;
    return run.styles.length
      ? <Text key={index} style={postRunStyle(run.styles)}>{content}</Text>
      : <React.Fragment key={index}>{content}</React.Fragment>;
  })}</>;
}

export function usePostTextSelection() {
  const selectionRef = useRef<PostTextSelection>({ start: 0, end: 0 });
  const [hasSelection, setHasSelection] = useState(false);
  const updateSelection = useCallback((selection: PostTextSelection) => {
    selectionRef.current = selection;
    setHasSelection(selection.start !== selection.end);
  }, []);
  const hideSelectionMenu = useCallback(() => setHasSelection(false), []);
  return {
    selectionRef,
    hasSelection,
    updateSelection,
    hideSelectionMenu,
  };
}

interface PostFormatControlsProps {
  value: string;
  inputRef: RefObject<TextInput | null>;
  selectionRef: RefObject<PostTextSelection>;
  hasSelection: boolean;
  maxLength: number;
  onChangeText: (text: string) => void;
}

export function PostFormatControls({ value, inputRef, selectionRef, hasSelection, maxLength, onChangeText }: PostFormatControlsProps) {
  const { t } = useTranslation();
  const [preview, setPreview] = useState(false);
  // The words being linked, kept while the address box has the keyboard.
  const [linkTarget, setLinkTarget] = useState<PostTextSelection | null>(null);
  const [address, setAddress] = useState("");
  const [invalid, setInvalid] = useState(false);
  const hasFormatting = postTextRuns(value).some(run => run.styles.length > 0) || createPostLinkRegex().test(value);
  const buttons = [
    { style: "b", label: t("editor.layer.bold") },
    { style: "i", label: t("editor.layer.italic") },
  ] as const;
  const refocus = (selection: PostTextSelection) => requestAnimationFrame(() => {
    inputRef.current?.focus();
    inputRef.current?.setNativeProps({ selection });
  });
  const apply = (style: PostTextStyle) => {
    const next = togglePostTextStyle(value, selectionRef.current, style, maxLength);
    if (!next) return;
    selectionRef.current = next.selection;
    onChangeText(next.text);
    refocus(next.selection);
  };
  const startLink = () => {
    const { start, end } = selectionRef.current;
    if (start === end) return;
    setLinkTarget({ start, end });
    setAddress("");
    setInvalid(false);
  };
  const cancelLink = () => {
    const target = linkTarget;
    setLinkTarget(null);
    if (target) refocus(target);
  };
  const addLink = () => {
    if (!linkTarget) return;
    if (!safePostLinkUrl(address)) {
      setInvalid(true);
      return;
    }
    const next = applyPostLink(value, linkTarget, address, maxLength);
    if (!next) {
      setInvalid(true);
      return;
    }
    setLinkTarget(null);
    selectionRef.current = next.selection;
    onChangeText(next.text);
    refocus(next.selection);
  };
  if (linkTarget) {
    return (
      <View className="flex-row items-center gap-1 my-1">
        <TextInput
          autoFocus
          value={address}
          onChangeText={(text) => { setAddress(text); setInvalid(false); }}
          onSubmitEditing={addLink}
          placeholder={t("postComposer.linkAddress", { defaultValue: "Paste a link" })}
          placeholderTextColor="#6F7174"
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          accessibilityLabel={t("postComposer.linkAddress", { defaultValue: "Paste a link" })}
          className={`flex-1 h-11 rounded-lg px-3 text-theme-neutrals-100 bg-white/10 ${invalid ? "border border-red-500" : ""}`}
        />
        <Pressable accessibilityRole="button" className="h-11 justify-center rounded-lg px-3" onPress={addLink}>
          <Text className="text-theme-neutrals-100 text-sm font-bold">{t("postComposer.addLink", { defaultValue: "Add link" })}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" className="h-11 justify-center rounded-lg px-2" onPress={cancelLink}>
          <Text className="text-theme-neutrals-300 text-sm">{t("common.cancel", { defaultValue: "Cancel" })}</Text>
        </Pressable>
      </View>
    );
  }
  if (!hasSelection && !hasFormatting) return null;
  return (
    <View>
      <View className="flex-row flex-wrap items-center gap-1">
        {hasSelection && buttons.map(({ style, label }) => (
          <Pressable key={style} accessibilityRole="button" accessibilityLabel={label}
            className="h-11 items-center justify-center rounded-lg px-3" onPress={() => apply(style)}>
            <Text className="text-theme-neutrals-100 text-sm" style={postRunStyle([style])}>{label}</Text>
          </Pressable>
        ))}
        {hasSelection && (
          <Pressable accessibilityRole="button" accessibilityLabel={t("postComposer.addLink", { defaultValue: "Add link" })}
            className="h-11 flex-row items-center justify-center gap-1.5 rounded-lg px-3" onPress={startLink}>
            <LinkGlyph size={16} inline={false} />
            <Text className="text-theme-neutrals-100 text-sm">{t("postComposer.addLink", { defaultValue: "Add link" })}</Text>
          </Pressable>
        )}
        {hasFormatting && (
          <Pressable accessibilityRole="button" accessibilityState={{ selected: preview }}
            className="h-11 justify-center rounded-lg px-3" onPress={() => setPreview(open => !open)}>
            <Text className="text-theme-neutrals-300 text-sm">{t("articles.preview", { defaultValue: "Preview" })}</Text>
          </Pressable>
        )}
      </View>
      {preview && hasFormatting && (
        <Text className="text-theme-neutrals-100 my-2"><PostStyledText text={value} /></Text>
      )}
    </View>
  );
}
