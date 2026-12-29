import type { BigWords } from "./ImmersiveLooks";
import { displayPostTitle } from "../../libs/post-caption";
import { useUprightWindow } from "../../hooks/useUprightWindow";
import { usePerfProbe } from "../../libs/perfTrace";
import { useTranslation as _useCopy } from 'react-i18next';
/**
 * FeedCaption - Instagram-style expandable caption with hashtag categories
 * 
 * Shows title, description (max 2 lines with "see more"), and clickable category hashtags.
 * Detects URLs in text and renders them as blue, tappable links opened in-app.
 */
import React, { memo, useCallback, useEffect, useMemo, useRef } from "react";
import { View, Text, TouchableOpacity, NativeSyntheticEvent, TextLayoutEventData, type TextProps } from "react-native";
import { openInApp } from "../../libs/links.utils";
import { reportPostEvent } from "../../services/post-stats.service";
import { hasValidTLD } from "../../libs/tlds";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { stripSoundtrackTag } from "../../libs/parseSoundtrack";
import { needsMoreLines } from "../../libs/caption-lines";
import { openCategoryFeed } from "../../libs/openCategoryFeed";
import { expandEmojiTokens } from "../common/EmojiText";
import { postRunStyle } from "../common/PostTextFormatting";
import { createPostAcronymRegex, createPostLinkRegex, postTextRuns, stripPostAcronyms, stripPostLinks } from "../../libs/post-text-format";
import { INLINE_ICON_SAFE, LINK_EMOJI, LinkGlyph } from "../common/LinkEmoji";
import { getActiveTheme, LIGHT_INK } from "../../theme/colors";
import { useAppTheme } from "../../context/ThemeContext";
import { getThemeSkin, MONO_TEXT } from "../../theme/skins";
import { useCellState, useRecyclingState } from "../../hooks/useCellState";
import { TextGlide, useTextGlide } from "../common/TextGlide";
import CaptionScroll, { type CaptionScrollHandle } from "./CaptionScroll";
import { tabletPortraitTitleSize } from "../../libs/tablet-portrait-feed";
import { splitAcronyms } from "../../libs/acronyms";
import { toastInfo } from "../../libs/toast";

const ACRONYM_STYLE = { textDecorationLine: "underline", textDecorationStyle: "dotted" } as const;

type Segment =
  | { type: "text"; value: string }
  | { type: "link"; value: string; url: string; named?: boolean }
  | { type: "mention"; value: string; username: string }
  | { type: "cashtag"; value: string; symbol: string }
  | { type: "hashtag"; value: string; tag: string }
  | { type: "acronym"; value: string; meaning: string };

const ensureUrl = (raw: string): string => {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
};

/** Web's abbreviateUrl: no protocol or www, long ones cut in the middle. */
const abbreviateUrl = (url: string, max = 36): string => {
  const bare = url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
  if (bare.length <= max) return bare;
  const head = Math.ceil((max - 1) * 0.6);
  return `${bare.slice(0, head)}…${bare.slice(bare.length - (max - 1 - head))}`;
};

/**
 * Linked words, `[words](https://…)`, read as the words, underlined and
 * tappable (web renderTextWithLinks). Only http(s) addresses match.
 */
export const parseTextToSegments = (input: string): Segment[] => {
  if (!input) return [];
  if (!input.includes("](") && !input.includes("]{")) return parsePlainSegments(input);
  // Linked words and the author's own acronyms (`[GM]{Good morning}`), in order.
  const found = [
    ...Array.from(input.matchAll(createPostLinkRegex()), m => ({ m, acronym: false })),
    ...Array.from(input.matchAll(createPostAcronymRegex()), m => ({ m, acronym: true })),
  ].sort((a, b) => (a.m.index ?? 0) - (b.m.index ?? 0));
  const out: Segment[] = [];
  let cursor = 0;
  for (const { m, acronym } of found) {
    const index = m.index ?? 0;
    if (index < cursor) continue;
    if (index > cursor) out.push(...parsePlainSegments(input.slice(cursor, index)));
    out.push(acronym
      ? { type: "acronym", value: m[1], meaning: m[2] }
      : { type: "link", value: m[1], url: m[2], named: true });
    cursor = index + m[0].length;
  }
  if (cursor < input.length) out.push(...parsePlainSegments(input.slice(cursor)));
  return out;
};

const parsePlainSegments = (input: string): Segment[] => {
  if (!input) return [];
  // Group 1: @mention, Group 2: URL, Group 3: $cashtag, Group 4: #hashtag.
  // The hashtag pattern matches web's (TranslatableText) exactly, so the same
  // caption produces the same set of tags on both platforms.
  // Group 5: a link written `<riftn.com>` — the author asked for the address
  // as text instead of a card or 🔗 (web lib/link-display): tappable, shown
  // without the brackets.
  const combinedRegex = /(@\w(?:[\w.-]*\w)?)|\b((?:https?:\/\/|www\.)[^\s]+)|(\$[a-zA-Z]{1,20})|(#[a-zA-Z][a-zA-Z0-9_]*)|<((?:https?:\/\/)?[^\s<>@]+\.[a-zA-Z]{2,}[^\s<>]*)>/g;
  const matches = Array.from(input.matchAll(combinedRegex));
  if (matches.length === 0) return [{ type: "text", value: input }];

  const segments: Segment[] = [];
  let cursor = 0;

  for (const m of matches) {
    const index = m.index ?? 0;
    if (index > cursor) {
      segments.push({ type: "text", value: input.slice(cursor, index) });
    }

    if (m[5]) {
      segments.push({ type: "link", value: abbreviateUrl(m[5]), url: ensureUrl(m[5]) });
      cursor = index + m[0].length;
    } else if (m[1]) {
      // @mention
      if (index > 0 && /[\w@./]/.test(input[index - 1])) {
        segments.push({ type: "text", value: m[1] });
      } else {
        segments.push({ type: "mention", value: m[1], username: m[1].slice(1) });
      }
      cursor = index + m[0].length;
    } else if (m[3]) {
      // $cashtag
      segments.push({ type: "cashtag", value: m[3], symbol: m[3].slice(1).toUpperCase() });
      cursor = index + m[0].length;
    } else if (m[4]) {
      // #hashtag
      segments.push({ type: "hashtag", value: m[4], tag: m[4].slice(1).toLowerCase() });
      cursor = index + m[0].length;
    } else {
      // URL
      let value = m[0];
      let trailing = "";
      while (value.length > 0 && /[\]\)\}.,!?;:]+$/.test(value)) {
        trailing = value.slice(-1) + trailing;
        value = value.slice(0, -1);
      }
      const url = ensureUrl(value);
      if (url && hasValidTLD(value)) {
        // Shown as a tappable 🔗, like web posts; the card under the post says where it goes.
        segments.push({ type: "link", value: LINK_EMOJI, url });
      } else {
        segments.push({ type: "text", value });
      }
      if (trailing) segments.push({ type: "text", value: trailing });
      cursor = index + m[0].length;
    }
  }
  if (cursor < input.length) {
    segments.push({ type: "text", value: input.slice(cursor) });
  }
  return segments;
};

interface FeedCaptionProps {
  title?: string;
  description?: string;
  categories?: string[];
  onCategoryPress?: (category: string) => void;
  onCashtagPress?: (symbol: string) => void;
  maxLines?: number;
  /** When true, shows full content without truncation */
  fullContent?: boolean;
  /** When true, shows category hashtags (default: true) */
  showCategories?: boolean;
  /** Community Alert tripped on this post — border the link like a highlighter instead of plain blue text. */
  flagged?: boolean;
  /** Which post this is, for a list that reuses one card for another: "see more" starts over when it changes. */
  resetKey?: string;
  /**
   * `media`: under edge-to-edge media in the cinematic feed — white, one run
   * of text, two lines at most, nothing to expand.
   * `large`: the body of a text-only post, set bigger since it is the post.
   */
  /** "chart": the picked post on a Music chart, web's 14px `hideActions` title. */
  variant?: "default" | "media" | "large" | "portrait" | "chart";
  /** Immersive: a post of only a few words is set as a headline; longer ones keep their size. */
  big?: BigWords;
  /** Smaller headline cap when the portrait card fits a wide phone. */
  compactPortrait?: boolean;
  /** The post this caption belongs to; a link tap counts in its stats. */
  statsTokenId?: string | number | null;
  /**
   * Filled with "open the rest of this caption": returns true when the tap
   * was spent expanding a cut-off caption, false when there was nothing left
   * to open and the tap should go on to the post.
   */
  tapExpand?: React.MutableRefObject<(() => boolean) | null>;
}

// Measured "see more" verdicts, keyed on the caption content. The verdict
// arrives from onTextLayout one frame after mount, and appending the link row
// then grows the card — under maintainVisibleContentPosition every growth
// above the viewport becomes a scroll correction, so a feed whose cards
// remount as they scroll back into the render window jiggled mid-scroll.
// Remounts hit this cache and render their final height in the first frame; a
// caption's first mount goes by needsMoreLines until its text is laid out.
// Keyed on text rather than post id so an edited caption re-measures naturally.
const seeMoreVerdicts = new Map<string, boolean>();
const SEE_MORE_CACHE_MAX = 500;
/** What a post card keeps free beside its text, both sides together. */
const CARD_SIDES = 44;

/**
 * Lines that show something. Blank lines at the end (a caption ending in a
 * line break or spaces) take a line in the layout but hide nothing, and
 * counting them put "see more" under captions that already fit.
 */
function shownLineCount(lines: ReadonlyArray<{ text: string }>): number {
  let count = lines.length;
  while (count > 0 && !lines[count - 1].text.trim()) count -= 1;
  return count;
}

const FeedCaptionComponent: React.FC<FeedCaptionProps> = ({
  title,
  description,
  categories,
  onCategoryPress,
  onCashtagPress,
  maxLines = 2,
  fullContent = false,
  showCategories = true,
  flagged = false,
  statsTokenId,
  resetKey,
  variant = "default",
  big,
  compactPortrait = false,
  tapExpand,
}) => {
  usePerfProbe("CardCaption");
  const { t: _copy } = _useCopy();
  const { height: windowHeight, width, fontScale } = useUprightWindow();
  const mono = getThemeSkin(getActiveTheme())?.mono ? MONO_TEXT : null;
  const lineLimit = variant === "media" ? 2 : big ? BIG_LINES : maxLines;
  const bodyText = big ? BIG_TEXT[big] : variant === "large" ? LARGE_TEXT : BODY_TEXT;
  const verdictKey = JSON.stringify([variant, lineLimit, width, fontScale, !!mono, variant === "media" ? title : null, description]);
  // A recycled post, edit, translation or change of text metrics needs a fresh verdict.
  const [expanded, setExpanded] = useRecyclingState(fullContent, [resetKey, fullContent, verdictKey]);
  const [measured, setMeasured] = useRecyclingState<boolean | null>(
    () => fullContent ? false : seeMoreVerdicts.get(verdictKey) ?? null,
    [resetKey, fullContent, verdictKey],
  );
  const [needsProbe, setNeedsProbe] = useCellState(false, [resetKey, fullContent, verdictKey]);
  const { showUserProfile } = useUserProfileSheet();
  const boxMax = Math.min(Math.round(windowHeight * 0.36), 260);

  // Strip soundtrack tag from description before display. Windows line breaks
  // (\r\n, from text pasted on a PC) become plain ones; nothing else changes.
  const cleanDescription = useMemo(() => stripSoundtrackTag(description).replace(/\r\n?/g, "\n"), [description]);
  const descriptionRuns = useMemo(() => postTextRuns(cleanDescription), [cleanDescription]);
  const plainDescription = stripPostAcronyms(stripPostLinks(descriptionRuns.map(run => run.text).join("")));
  const displayTitle = displayPostTitle(title, plainDescription);

  // Parse links in title & description
  const titleSegments = useMemo(() => parseTextToSegments(displayTitle || ""), [displayTitle]);
  const descRuns = useMemo(() => descriptionRuns.map(run => ({
    styles: run.styles,
    segments: parseTextToSegments(run.text),
  })), [descriptionRuns]);
  // Until the text is laid out, the row is there or not by the look of the
  // words: added afterwards, it pushed everything under the card down.
  const guessed = useMemo(() => variant !== "media" && needsMoreLines(
    descRuns.map(run => run.segments.map(segment => segment.value).join("")).join(""),
    lineLimit, width - CARD_SIDES, bodyText.fontSize * fontScale,
  ), [descRuns, lineLimit, width, fontScale, variant, bodyText]);
  const showSeeMore = measured ?? guessed;

  const recordOverflow = useCallback((overflows: boolean) => {
    if (seeMoreVerdicts.size >= SEE_MORE_CACHE_MAX) seeMoreVerdicts.clear();
    seeMoreVerdicts.set(verdictKey, overflows);
    if (measured !== overflows) setMeasured(overflows, showSeeMore === overflows);
  }, [verdictKey, measured, showSeeMore, setMeasured]);

  const handleTextLayout = useCallback((e: NativeSyntheticEvent<TextLayoutEventData>) => {
    if (fullContent || expanded) return;
    const { lines } = e.nativeEvent;
    // Fewer lines than the limit: it all fits. More lines with words in them
    // than the limit (some platforms report past the clamp): it is cut.
    // Anything else needs the unclamped copy below to tell.
    const fits = lines.length < lineLimit;
    const cut = !fits && shownLineCount(lines) > lineLimit;
    setNeedsProbe(!fits && !cut);
    if (fits || cut) recordOverflow(cut);
  }, [expanded, fullContent, lineLimit, recordOverflow, setNeedsProbe]);

  // Native text can report only the clamped lines. When that is not enough,
  // lay the caption out unclamped at the same width (styled runs, links and
  // emoji included) and count the lines that show something. Keep the
  // measurement out of layout, hit testing and screen readers.
  const preview = (caption: React.ReactElement<TextProps>) => (
    <View>
      {caption}
      {needsProbe && !expanded && !fullContent && (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ position: "absolute", top: 0, left: 0, right: 0, opacity: 0 }}
        >
          {React.cloneElement(caption, {
            numberOfLines: undefined,
            onTextLayout: event => recordOverflow(shownLineCount(event.nativeEvent.lines) > lineLimit),
          })}
        </View>
      )}
    </View>
  );

  const glide = useTextGlide(setExpanded, [resetKey, fullContent, verdictKey]);
  const { toggle: glideTo } = glide;
  const openedText = useRef<CaptionScrollHandle>(null);
  const toggleExpanded = useCallback(() => {
    if (expanded) openedText.current?.toTop();
    glideTo(!expanded);
  }, [expanded, glideTo]);

  // A tap on a cut-off caption opens the rest first; the next one opens the post.
  const canExpand = showSeeMore && !expanded && !fullContent;
  useEffect(() => {
    if (!tapExpand) return;
    tapExpand.current = canExpand ? () => { glideTo(true); return true; } : null;
    return () => { tapExpand.current = null; };
  }, [tapExpand, canExpand, glideTo]);

  const handleCategoryPress = useCallback((cat: string) => {
    onCategoryPress?.(cat);
  }, [onCategoryPress]);

  const handleOpenLink = useCallback((url: string) => {
    reportPostEvent(statsTokenId, "link");
    openInApp(url);
  }, [statsTokenId]);

  const handleMentionPress = useCallback((username: string) => {
    showUserProfile(username);
  }, [showUserProfile]);

  const handleCashtagPress = useCallback((symbol: string) => {
    onCashtagPress?.(symbol);
  }, [onCashtagPress]);

  // Not `onCategoryPress`: that is the filter panel's handler, which persists
  // the pick as the default category for every launch afterwards. A tag tapped
  // mid-caption is a look at one topic, and this component renders on screens
  // that own no feed at all — so it always goes through the shared route.
  const handleHashtagPress = useCallback((tag: string) => {
    openCategoryFeed(tag);
  }, []);

  // System Light drew the title and hashtags' class colour near-white on
  // white while the description beside them was ink; an explicit ink holds.
  const { isLight } = useAppTheme();
  const lightInk = isLight ? LIGHT_INK_TEXT : null;

  const renderSegments = useCallback(
    (segments: Segment[], keyPrefix: string, fontSize: number) =>
      // Plain runs stay strings until one emoji + **bold** pass over the
      // whole caption, so a bold run can hold a link, @mention or #tag.
      expandEmojiTokens(segments.flatMap<React.ReactNode>((seg, idx) => {
        if (seg.type === "link") {
          if (seg.named) {
            return (
              <Text
                key={`${keyPrefix}-${idx}`}
                style={{ textDecorationLine: "underline" }}
                onPress={() => handleOpenLink(seg.url)}
                accessibilityRole="link"
                accessibilityHint={seg.url}
                suppressHighlighting
              >
                {seg.value}
              </Text>
            );
          }
          const icon = seg.value === LINK_EMOJI;
          return (
            <Text
              key={`${keyPrefix}-${idx}`}
              className={
                flagged
                  ? "text-blue-400 border-2 border-white/20 rounded-md px-1"
                  : icon ? undefined : "text-blue-400"
              }
              onPress={() => handleOpenLink(seg.url)}
              accessibilityRole="link"
              accessibilityLabel={seg.url}
              suppressHighlighting
            >
              {/* iOS misplaces an inline icon in a caption cut short by "see more"
                  (it jumped to the line start above the words); the 🔗 flows as text. */}
              {icon ? (INLINE_ICON_SAFE ? <LinkGlyph size={Math.round(fontSize * 1.05)} /> : LINK_EMOJI) : seg.value}
            </Text>
          );
        }
        if (seg.type === "mention") {
          return (
            <Text
              key={`${keyPrefix}-m-${idx}`}
              className="font-bold"
              onPress={() => handleMentionPress(seg.username)}
              suppressHighlighting
            >
              {seg.value}
            </Text>
          );
        }
        if (seg.type === "cashtag") {
          return (
            <Text
              key={`${keyPrefix}-c-${idx}`}
              style={{ color: "#D4D4D8", fontWeight: "700" }}
              onPress={() => handleCashtagPress(seg.symbol)}
              suppressHighlighting
            >
              {seg.value}
            </Text>
          );
        }
        if (seg.type === "hashtag") {
          return (
            <Text
              key={`${keyPrefix}-h-${idx}`}
              className="font-bold text-theme-neutrals-100"
              style={lightInk}
              onPress={() => handleHashtagPress(seg.tag)}
              suppressHighlighting
            >
              {seg.value}
            </Text>
          );
        }
        if (seg.type === "acronym") {
          return (
            <Text
              key={`${keyPrefix}-o-${idx}`}
              style={ACRONYM_STYLE}
              onPress={() => toastInfo(`${seg.value} · ${seg.meaning}`)}
              accessibilityRole="button"
              accessibilityLabel={`${seg.value}: ${seg.meaning}`}
              suppressHighlighting
            >
              {seg.value}
            </Text>
          );
        }
        // Popular abbreviations (ICYMI, DYOR...): dotted underline, tap for
        // the meaning — same list as riftn.com.
        return splitAcronyms(seg.value).map((piece, i) =>
          typeof piece === "string" ? piece : (
            <Text
              key={`${keyPrefix}-a-${idx}-${i}`}
              style={ACRONYM_STYLE}
              onPress={() => toastInfo(`${piece.acronym} · ${piece.meaning}`)}
              accessibilityRole="button"
              accessibilityLabel={`${piece.acronym}: ${piece.meaning}`}
              suppressHighlighting
            >
              {piece.acronym}
            </Text>
          ));
      }), { fontSize, keyPrefix: `${keyPrefix}-e`, heavy: keyPrefix === "t" }),
    [handleOpenLink, handleMentionPress, handleCashtagPress, handleHashtagPress, flagged, lightInk],
  );

  // Build the caption text
  const hasTitle = !!displayTitle?.trim();
  const renderDescription = (fontSize: number) => descRuns.map((run, index) => {
    const content = renderSegments(run.segments, "d-" + index, fontSize);
    return run.styles.length
      ? <Text key={index} style={postRunStyle(run.styles)}>{content}</Text>
      : <React.Fragment key={index}>{content}</React.Fragment>;
  });
  const hasDescription = !!plainDescription.trim();
  const hasCategories = showCategories && categories && categories.length > 0;

  if (!hasTitle && !hasDescription && !hasCategories) {
    return null;
  }

  if (variant === "media") {
    if (!hasTitle && !hasDescription) return null;
    return (
      <>
        <TextGlide glide={glide}>{preview(
          <Text style={[MEDIA_TEXT, mono]} numberOfLines={expanded ? MEDIA_OPEN_LINES : 2} ellipsizeMode="tail" onTextLayout={handleTextLayout}>
            {hasTitle && (
              <Text style={{ fontWeight: "600" }}>{renderSegments(titleSegments, "t", 15)}</Text>
            )}
            {hasTitle && hasDescription ? " " : null}
            {hasDescription && renderDescription(15)}
          </Text>
        )}</TextGlide>
        {canExpand && (
          <Text style={MEDIA_MORE} onPress={toggleExpanded} suppressHighlighting>
            {_copy("copy.b19a6f63eaf3", { defaultValue: "see more" })}
          </Text>
        )}
      </>
    );
  }

  const large = variant === "large";
  const portraitSize = variant === "portrait" ? Math.min(compactPortrait ? 22 : 26, tabletPortraitTitleSize(displayTitle || "", 16.8)) : null;

  return (
    <View className={variant === "portrait" ? undefined : variant === "chart" ? "mt-3" : "mt-2"}>
      {/* Titles label the media; they should sit with the caption rather than
          compete with it as a headline. */}
      {hasTitle && (
        <Text
          className="text-theme-neutrals-100"
          style={[portraitSize ? { fontSize: portraitSize, lineHeight: portraitSize * 1.35, fontWeight: portraitSize > 16.8 ? "600" : "400", marginBottom: 8 } : large ? LARGE_TEXT : variant === "chart" ? { fontSize: 14, lineHeight: 21 } : { fontSize: 16.8, lineHeight: 23.1 }, mono, lightInk]}
          numberOfLines={fullContent ? undefined : 2}
          ellipsizeMode="tail"
        >
          {renderSegments(titleSegments, "t", variant === "chart" ? 14 : 16.8)}
        </Text>
      )}

      {/* Description with "see more" */}
      {hasDescription && (
        <>
          <TextGlide glide={glide}>{expanded && !fullContent ? (
            // Opened from "see more": the rest scrolls inside a box with a
            // height cap instead of pouring into the feed, so the feed only
            // grows by the cap (36% of the screen, 260pt at most).
            <CaptionScroll ref={openedText} maxHeight={boxMax}>
              <Text
                className={large ? "text-theme-neutrals-100 mt-1" : "text-theme-neutrals-300 mt-1"}
                style={[bodyText, mono]}
              >
                {renderDescription(bodyText.fontSize)}
              </Text>
            </CaptionScroll>
          ) : preview(
            <Text
              className={large ? "text-theme-neutrals-100 mt-1" : "text-theme-neutrals-300 mt-1"}
              style={[bodyText, mono]}
              numberOfLines={fullContent || expanded ? undefined : lineLimit}
              ellipsizeMode="tail"
              onTextLayout={handleTextLayout}
            >
              {renderDescription(bodyText.fontSize)}
            </Text>
          )}</TextGlide>
          {showSeeMore && !fullContent && (
            <TouchableOpacity onPress={toggleExpanded} activeOpacity={0.7}>
              <Text className="text-theme-neutrals-500 mt-0.5" style={{ fontSize: 14.7, lineHeight: 18.9 }}>
                {expanded ? _copy("copy.8fc6889d642b", { defaultValue: "see less" }) : _copy("copy.b19a6f63eaf3", { defaultValue: "see more" })}
              </Text>
            </TouchableOpacity>
          )}
        </>
      )}

      {/* Category hashtags */}
      {/* {hasCategories && (
        <View className="flex-row flex-wrap mt-1">
          {categories!.map((cat, idx) => (
            <TouchableOpacity
              key={`cat-${idx}-${cat}`}
              onPress={() => handleCategoryPress(cat)}
              activeOpacity={0.7}
              className="mr-2"
            >
              <Text className="text-theme-neutrals-300" style={{ fontSize: 15, lineHeight: 20 }}>
                #{cat.charAt(0).toUpperCase() + cat.slice(1).toLowerCase().replace(/\s+/g, '')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )} */}
    </View>
  );
};

const MEDIA_TEXT = { color: "#FFFFFF", fontSize: 15, lineHeight: 21 } as const;
const MEDIA_MORE = { color: "rgba(255,255,255,0.6)", fontSize: 14, lineHeight: 19, marginTop: 2 } as const;
const MEDIA_OPEN_LINES = 14;
const LIGHT_INK_TEXT = { color: LIGHT_INK } as const;
const BODY_TEXT = { fontSize: 15.75, lineHeight: 23.1 } as const;
const BIG_LINES = 14;
const BIG_TEXT = {
  xl: { fontSize: 32, lineHeight: 38, fontWeight: "700", letterSpacing: -0.3 },
  l: { fontSize: 25, lineHeight: 31, fontWeight: "700", letterSpacing: -0.2 },
  m: { fontSize: 20, lineHeight: 27, fontWeight: "600" },
} as const;
const LARGE_TEXT = { fontSize: 19, lineHeight: 26, fontWeight: "500" } as const;

export const FeedCaption = memo(FeedCaptionComponent);
export default FeedCaption;
