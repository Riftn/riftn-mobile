import React from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import Icon from "../ui/Icon";
import { KitButton, useKitColors } from "../page/PageKit";
import type { VideoSuggestions } from "../../services/ai.service";
import { hasHashtag } from "../../libs/video-suggest";

export interface VideoSuggestProps {
  loading: boolean;
  result: VideoSuggestions | null;
  onSuggest: () => void;
  /** The post's title and description now, to show what is already in. */
  title: string;
  text: string;
  onUseTitle: (title: string) => void;
  onUseDescription: (description: string) => void;
  onToggleHashtag: (tag: string) => void;
  onAddAllHashtags: (tags: string[]) => void;
}

function Skeleton({ h, w }: { h: number; w?: number }) {
  return <View style={{ height: h, width: w, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.08)" }} />;
}

/** AI menu > Suggest title & tags: tap a suggestion to put it in the post. */
export default function VideoSuggestPanel({ loading, result, onSuggest, title, text, onUseTitle, onUseDescription, onToggleHashtag, onAddAllHashtags }: VideoSuggestProps) {
  const { t } = useTranslation();
  const c = useKitColors();

  if (loading || !result) {
    return (
      <View style={{ paddingHorizontal: 12, paddingVertical: 12, gap: 12 }} accessibilityState={{ busy: true }}>
        <Text className="text-theme-neutrals-400 text-sm" style={{ paddingHorizontal: 4 }}>{t("upload.suggest.working")}</Text>
        <Skeleton h={40} />
        <Skeleton h={40} />
        <Skeleton h={40} />
        <Skeleton h={64} />
        <View style={{ flexDirection: "row", gap: 8 }}>
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} h={30} w={76} />)}
        </View>
      </View>
    );
  }

  const description = result.description.trim();
  const descriptionIn = !!description && text.includes(description);
  const allTagsIn = result.hashtags.every((h) => hasHashtag(text, h));
  const head = (label: string) => (
    <Text className="text-theme-neutrals-400" style={{ fontSize: 12, fontWeight: "500", paddingHorizontal: 12, marginBottom: 2 }}>{label}</Text>
  );

  return (
    <View style={{ paddingHorizontal: 4, paddingVertical: 8, gap: 16 }}>
      {result.titles.length > 0 && (
        <View>
          {head(t("upload.suggest.titles"))}
          {result.titles.map((s) => {
            const used = title.trim() === s;
            return (
              <Pressable
                key={s}
                onPress={() => onUseTitle(s)}
                accessibilityRole="button"
                accessibilityState={{ selected: used }}
                style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 10 }}>
                  <Text className="text-white text-sm" style={{ flex: 1 }}>{s}</Text>
                  {used
                    ? <Icon name="Check" size={16} color="#fff" />
                    : <Text className="text-theme-neutrals-400" style={{ fontSize: 12, fontWeight: "600" }}>{t("upload.suggest.use")}</Text>}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      {description ? (
        <View>
          {head(t("upload.suggest.description"))}
          <Pressable
            onPress={() => !descriptionIn && onUseDescription(description)}
            accessibilityRole="button"
            accessibilityState={{ selected: descriptionIn }}
            style={({ pressed }) => ({ opacity: pressed && !descriptionIn ? 0.85 : 1 })}
          >
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 12, paddingVertical: 10 }}>
              <Text className="text-white text-sm" style={{ flex: 1, lineHeight: 19 }}>{description}</Text>
              {descriptionIn
                ? <Icon name="Check" size={16} color="#fff" />
                : <Text className="text-theme-neutrals-400" style={{ fontSize: 12, fontWeight: "600" }}>{t("upload.suggest.use")}</Text>}
            </View>
          </Pressable>
        </View>
      ) : null}

      {result.hashtags.length > 0 && (
        <View>
          {head(t("upload.suggest.hashtags"))}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 12, paddingTop: 6 }}>
            {result.hashtags.map((h) => {
              const on = hasHashtag(text, h);
              return (
                <Pressable
                  key={h}
                  onPress={() => onToggleHashtag(h)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
                >
                  <View style={{ height: 30, paddingHorizontal: 10, borderRadius: 8, justifyContent: "center", backgroundColor: on ? c.activeBg : c.chipBg, borderWidth: c.isMinimal && !on ? 1 : 0, borderColor: c.hairline }}>
                    <Text style={{ fontSize: 12, fontWeight: "600", color: on ? c.activeInk : c.chipInk }}>#{h}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 12 }}>
        {result.hashtags.length > 0 && (
          <KitButton label={t("upload.suggest.addAllTags")} disabled={allTagsIn} onPress={() => onAddAllHashtags(result.hashtags)} style={{ flex: 1 }} />
        )}
        <KitButton
          variant="quiet"
          label={t("upload.suggest.again")}
          icon={<Icon name="RefreshCw" size={16} color="#fff" />}
          onPress={onSuggest}
          style={result.hashtags.length ? undefined : { flex: 1 }}
        />
      </View>
    </View>
  );
}
