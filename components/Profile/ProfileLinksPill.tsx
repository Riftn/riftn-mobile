import { translateCopy as _translateCopy } from '../../i18n/copy';
import React, { useMemo, useState } from "react";
import { View, Text, TouchableOpacity, type StyleProp, type ViewStyle } from "react-native";
import { SvgXml } from "react-native-svg";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import { getSocialLink, openExternalLink } from "../../libs/links.utils";
import {
  TWITTER_SVG_XML,
  INSTAGRAM_SVG_XML,
  TIKTOK_SVG_XML,
  YOUTUBE_SVG_XML,
  DISCORD_SVG_XML,
  TELEGRAM_SVG_XML,
  FACEBOOK_SVG_XML,
  GITHUB_SVG_XML,
} from "../../config/socialIcons";
import { githubProfileUrl, verifiedGithubLogin } from "../../services/github-link.service";
import { presetById, splitProfileFields } from "../../libs/profile-field-presets";
import { PROFILE_FIELD_ICONS } from "./ProfileFieldsEditor";
import type { IconName } from "../ui/Icon";

const PLATFORMS = [
  { key: "twitter", get label() { return _translateCopy("copy.89c9b65356e3", { defaultValue: "X (Twitter)" }); }, host: "x.com", svg: TWITTER_SVG_XML },
  { key: "instagram", label: "Instagram", host: "instagram.com", svg: INSTAGRAM_SVG_XML },
  { key: "tiktok", label: "TikTok", host: "tiktok.com", svg: TIKTOK_SVG_XML },
  { key: "youtube", label: "YouTube", host: "youtube.com", svg: YOUTUBE_SVG_XML },
  { key: "discord", label: "Discord", host: "discord.com", svg: DISCORD_SVG_XML },
  { key: "telegram", label: "Telegram", host: "t.me", svg: TELEGRAM_SVG_XML },
  { key: "facebook", label: "Facebook", host: "facebook.com", svg: FACEBOOK_SVG_XML },
] as const;

const ICON_COLOR = "#A1A1AA";

const tint = (svg: string) => svg.replace(/currentColor/g, ICON_COLOR);
const displayUrl = (url: string) =>
  url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/+$/, "");

interface ProfileLinksPillProps {
  /** The account record: `twitterLink`, `instagramLink`, … at the top level. */
  source: Record<string, unknown> | null | undefined;
  /** Extra layout for the icon button, e.g. pushing it to the line's end. */
  style?: StyleProp<ViewStyle>;
}

type LinkRow = { key: string; label: string; url: string; verified: boolean; svg?: string; icon?: IconName };

function xHandle(url: string): string | null {
  return displayUrl(url).match(/^(?:mobile\.)?(?:x|twitter)\.com\/@?([a-z0-9_]{1,15})(?:[?#].*)?$/i)?.[1] ?? null;
}

/**
 * The words beside the icons. A lone X profile shows just its icon, like web:
 * the handle appears in the sheet a tap opens, not on the profile itself.
 */
function linkCaption(links: LinkRow[], label: string): string | null {
  if (links.length !== 1) return label;
  return links[0].key === "twitter" ? null : links[0].label;
}

const ProfileLinksPill: React.FC<ProfileLinksPillProps> = ({ source, style }) => {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);

  const links = useMemo(() => {
    if (!source) return [];
    // A GitHub the owner proved by signing in. Only the top-level
    // `githubLogin` counts, which nothing but that sign-in writes.
    const github = verifiedGithubLogin(source.githubLogin);
    const verified: LinkRow[] = github
      ? [{ key: "github", label: "GitHub", svg: GITHUB_SVG_XML, url: githubProfileUrl(github), verified: true }]
      : [];
    // The owner's own sites (profile fields picked as Website, Blog, …) lead,
    // right after a proven GitHub.
    const fields = Array.isArray(source.profileFields) ? (source.profileFields as any[]) : [];
    const sites: LinkRow[] = splitProfileFields(fields).links.map((f, i) => ({
      key: `field-${i}`,
      label: t(`profileFields.presets.${f.preset}`, { defaultValue: presetById(f.preset)!.name }),
      url: f.url,
      verified: !!f.verifiedAt,
      icon: PROFILE_FIELD_ICONS[f.preset],
    }));
    return [...verified, ...sites, ...PLATFORMS.flatMap((p): LinkRow[] => {
      const raw = source[`${p.key}Link`] ?? source[p.key];
      if (typeof raw !== "string" || !raw.trim()) return [];
      const url = getSocialLink(raw, p.host);
      if (!url || url === "#") return [];
      return [{ key: p.key, label: p.label, svg: p.svg, url, verified: false }];
    })];
  }, [source, t]);

  if (links.length === 0) return null;

  const label = t("upload.shopLinks");
  const caption = linkCaption(links, label);
  const loneX = links.length === 1 && links[0].key === "twitter" ? xHandle(links[0].url) : null;
  const spokenLabel = caption ?? (loneX ? `${links[0].label} @${loneX}` : links[0].label);

  return (
    <>
      <TouchableOpacity
        onPress={() => setVisible(true)}
        activeOpacity={0.6}
        accessibilityRole="button"
        accessibilityLabel={spokenLabel}
        hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
        className="flex-row items-center"
        style={[{ gap: 5, maxWidth: "100%", minHeight: 24 }, style]}
      >
        {links.slice(0, 3).map((l) =>
          l.svg ? (
            <SvgXml key={l.key} xml={tint(l.svg)} width={12} height={12} />
          ) : (
            <Icon key={l.key} name={l.icon!} size={12} color={ICON_COLOR} />
          ),
        )}
        {caption ? (
          <Text numberOfLines={1} className="text-zinc-400 text-xs font-medium" style={{ flexShrink: 1 }}>{caption}</Text>
        ) : null}
      </TouchableOpacity>

      <GlassModal visible={visible} onClose={() => setVisible(false)} presentation="bottom" scrollable>
        <View className="px-5 pt-5 pb-3">
          <Text className="text-white text-base font-semibold">{label}</Text>
        </View>
        <View className="mx-4 mb-5 rounded-2xl bg-theme-neutrals-800/60 px-4">
          {links.map((l, i) => (
            <TouchableOpacity
              key={l.key}
              onPress={() => {
                setVisible(false);
                openExternalLink(l.url);
              }}
              activeOpacity={0.7}
              accessibilityRole="link"
              accessibilityLabel={l.label}
              className={`flex-row items-center py-3${i > 0 ? " border-t border-white/10" : ""}`}
            >
              <View className="mr-3 w-9 h-9 rounded-xl bg-theme-neutrals-700/50 items-center justify-center">
                {l.svg ? (
                  <SvgXml xml={tint(l.svg)} width={18} height={18} />
                ) : (
                  <Icon name={l.icon!} size={18} color={ICON_COLOR} />
                )}
              </View>
              <View className="flex-1" style={{ minWidth: 0 }}>
                <View className="flex-row items-center" style={{ gap: 4 }}>
                  <Text className="text-white text-sm font-semibold">{l.label}</Text>
                  {l.verified ? (
                    <View accessible accessibilityLabel={l.key === "github" ? t("githubLink.verifiedAria") : t("profileFields.verified")}>
                      <Icon name="CircleCheck" size={14} color="#34D399" />
                    </View>
                  ) : null}
                </View>
                <Text className="text-theme-neutrals-400 text-xs" numberOfLines={1}>
                  {l.key === "twitter" && xHandle(l.url) ? `@${xHandle(l.url)}` : displayUrl(l.url)}
                </Text>
              </View>
              <Icon name="ExternalLink" size={16} color={ICON_COLOR} />
            </TouchableOpacity>
          ))}
        </View>
      </GlassModal>
    </>
  );
};

export default ProfileLinksPill;
