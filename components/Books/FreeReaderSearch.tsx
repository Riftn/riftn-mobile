/**
 * Book editor > people who read free: typing lists matching people, a tap adds
 * one (web FreeReaderSearch).
 */
import React, { useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import NameBadge from "../common/NameBadge";
import PageContentSkeleton from "../common/PageContentSkeleton";
import PersonAvatar from "../common/PersonAvatar";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { getAvatarUrl } from "../../libs/misc";
import { personName } from "../../libs/person-name";
import { mentionSearch, type MentionUser } from "../../services/mention.service";

const NOBODY: MentionUser[] = [];
const pictureOf = (person: MentionUser): string | null => {
  const picture = getAvatarUrl(person.avatarImageUrl || "");
  return picture && picture !== "default-avatar" ? picture : null;
};

export function FreeReaderSearch({ label, placeholder, placeholderColor, boxStyle, inputStyle, ink, muted, exclude, onPick, onReveal }: {
  label: string;
  placeholder: string;
  placeholderColor: string;
  boxStyle: StyleProp<ViewStyle>;
  inputStyle: StyleProp<TextStyle>;
  ink: string;
  muted: string;
  /** Lowercase wallets already on the list, and your own. */
  exclude: ReadonlySet<string>;
  onPick: (person: { address: string; username: string | null; displayName: string | null; avatar: string | null }) => void;
  /** Names are showing: the page brings the field up, so the keyboard does not cover them. */
  onReveal?: (field: View) => void;
}) {
  const { t } = useTranslation();
  const [input, setInput] = useState("");
  const query = input.trim().replace(/^@/, "");
  const debounced = useDebouncedValue(query, 220);
  const { data: found = NOBODY, isFetching } = useQuery({
    queryKey: ["story-mention-people", debounced],
    queryFn: () => mentionSearch(debounced),
    enabled: query === debounced && debounced.length > 1,
    staleTime: 30_000,
  });
  const people = found
    .filter((person) => person.username && /^0x[0-9a-f]{40}$/i.test(person.address) && !exclude.has(person.address.toLowerCase()))
    .slice(0, 6);
  const loading = query !== debounced || isFetching;
  const field = useRef<View>(null);
  const showing = query.length > 1;
  useEffect(() => {
    if (!showing) return;
    const frame = requestAnimationFrame(() => { if (field.current) onReveal?.(field.current); });
    return () => cancelAnimationFrame(frame);
    // Again when the names land: the page is taller then.
  }, [showing, loading, onReveal]);
  const pick = (person: MentionUser) => {
    onPick({
      address: person.address.toLowerCase(), username: person.username ?? null,
      displayName: person.displayName ?? null, avatar: pictureOf(person),
    });
    setInput("");
  };

  return (
    <>
      <View ref={field} collapsable={false} style={[boxStyle, { marginTop: 8 }]}>
        <TextInput
          value={input}
          onChangeText={(s) => setInput(s.slice(0, 40))}
          placeholder={placeholder}
          placeholderTextColor={placeholderColor}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          onSubmitEditing={() => { if (people[0] && !loading) pick(people[0]); }}
          accessibilityLabel={label}
          style={inputStyle}
        />
      </View>
      {showing ? (
        loading ? <PageContentSkeleton section count={3} style={{ paddingVertical: 8 }} />
          : people.length ? people.map((person) => {
            const name = personName(person);
            return (
              <Pressable key={person.address} accessibilityRole="button" accessibilityLabel={name} onPress={() => pick(person)}
                style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 }}>
                <View pointerEvents="none"><PersonAvatar person={person} uri={pictureOf(person) ?? undefined} size={36} name={name} /></View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: "row", alignItems: "center" }}>
                    <Text style={{ color: ink, fontSize: 14, fontWeight: "500", flexShrink: 1 }} numberOfLines={1}>{name}</Text>
                    <NameBadge address={person.address} size={14} />
                  </View>
                  <Text style={{ color: muted, fontSize: 12, marginTop: 2 }} numberOfLines={1}>@{person.username}</Text>
                </View>
              </Pressable>
            );
          }) : <Text style={{ color: muted, fontSize: 14, paddingVertical: 8 }}>{t("follow.noResults")}</Text>
      ) : null}
    </>
  );
}
