import React, { type ReactNode, type RefObject, useCallback, useRef, useState } from "react";
import { Pressable, Text, TextInput, View, type TextStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { BoldText } from "../../libs/bold-markup";
import {
  applyPostAcronym, applyPostLink, createPostAcronymRegex, createPostLinkRegex, postTextRuns, safePostLinkUrl, togglePostTextStyle,
  type PostTextSelection, type PostTextStyle,
} from "../../libs/post-text-format";
import { openInApp } from "../../libs/links.utils";
import { toastInfo } from "../../libs/toast";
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
  if (!text.includes("](") && !text.includes("]{")) return <BoldText text={text} />;
  const found = [
    ...Array.from(text.matchAll(createPostLinkRegex()), m => ({ m, acronym: false })),
    ...Array.from(text.matchAll(createPostAcronymRegex()), m => ({ m, acronym: true })),
  ].sort((a, b) => (a.m.index ?? 0) - (b.m.index ?? 0));
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const { m, acronym } of found) {
    const index = m.index ?? 0;
    if (index < cursor) continue;
    if (index > cursor) parts.push(<BoldText key={`t${cursor}`} text={text.slice(cursor, index)} />);
    const [, word, target] = m;
    parts.push(acronym ? (
      <Text key={`a${index}`} accessibilityRole="button" accessibilityLabel={`${word}: ${target}`} suppressHighlighting
        style={{ textDecorationLine: "underline", textDecorationStyle: "dotted" }} onPress={() => toastInfo(`${word} · ${target}`)}>
        {word}
      </Text>
    ) : (
      <Text key={`l${index}`} accessibilityRole="link" accessibilityHint={target} suppressHighlighting
        style={{ textDecorationLine: "underline" }} onPress={() => openInApp(target)}>
        {word}
      </Text>
    ));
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
  // "link" asks for an address, "acronym" for what the words mean.
  const [asking, setAsking] = useState<"link" | "acronym">("link");
  const [address, setAddress] = useState("");
  const [invalid, setInvalid] = useState(false);
  const hasFormatting = postTextRuns(value).some(run => run.styles.length > 0) ||
    createPostLinkRegex().test(value) || createPostAcronymRegex().test(value);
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
  const startLink = (kind: "link" | "acronym" = "link") => {
    const { start, end } = selectionRef.current;
    if (start === end) return;
    setAsking(kind);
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
    if (asking === "link" && !safePostLinkUrl(address)) {
      setInvalid(true);
      return;
    }
    const next = asking === "acronym"
      ? applyPostAcronym(value, linkTarget, address, maxLength)
      : applyPostLink(value, linkTarget, address, maxLength);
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
          placeholder={asking === "acronym"
            ? t("postComposer.acronymMeaning", { defaultValue: "What it means" })
            : t("postComposer.linkAddress", { defaultValue: "Paste a link" })}
          placeholderTextColor="#6F7174"
          keyboardType={asking === "acronym" ? "default" : "url"}
          autoCapitalize={asking === "acronym" ? "sentences" : "none"}
          autoCorrect={asking === "acronym"}
          maxLength={asking === "acronym" ? 200 : undefined}
          returnKeyType="done"
          accessibilityLabel={asking === "acronym"
            ? t("postComposer.acronymMeaning", { defaultValue: "What it means" })
            : t("postComposer.linkAddress", { defaultValue: "Paste a link" })}
          className={`flex-1 h-11 rounded-[12px] px-3 text-theme-neutrals-100 border bg-white/5 ${invalid ? "border-red-500" : "border-white/10"}`}
        />
        <Pressable accessibilityRole="button" className="h-11 justify-center rounded-lg px-3" onPress={addLink}>
          <Text className="text-theme-neutrals-100 text-sm font-bold">
            {asking === "acronym" ? t("common.save", { defaultValue: "Save" }) : t("postComposer.addLink", { defaultValue: "Add link" })}
          </Text>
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
            className="h-11 flex-row items-center justify-center gap-1.5 rounded-lg px-3" onPress={() => startLink("link")}>
            <LinkGlyph size={16} inline={false} />
            <Text className="text-theme-neutrals-100 text-sm">{t("postComposer.addLink", { defaultValue: "Add link" })}</Text>
          </Pressable>
        )}
        {hasSelection && (
          <Pressable accessibilityRole="button" accessibilityLabel={t("postComposer.addAcronym", { defaultValue: "Acronym" })}
            className="h-11 justify-center rounded-lg px-3" onPress={() => startLink("acronym")}>
            <Text className="text-theme-neutrals-100 text-sm" style={{ textDecorationLine: "underline", textDecorationStyle: "dotted" }}>
              {t("postComposer.addAcronym", { defaultValue: "Acronym" })}
            </Text>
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
