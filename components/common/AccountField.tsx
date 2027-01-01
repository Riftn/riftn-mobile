import React, { useEffect, useState } from "react";
import { TextInput, View } from "react-native";
import MentionSuggestions from "./MentionSuggestions";
import { mentionSeed, type MentionUser } from "../../services/mention.service";
import { fetchPeople, guessPeople, keepStill, settledPeople, warmMentionPeople } from "../../libs/mentionPeople";

interface AccountFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  editable?: boolean;
  onSubmit?: () => void;
}

const ASK_AFTER_MS = 150;

/** One person, by username or wallet address, with the list an @ opens anywhere else. */
export function AccountField({ value, onChange, placeholder, editable = true, onSubmit }: AccountFieldProps) {
  const [open, setOpen] = useState(false);
  const query = value.trim().replace(/^@/, "").toLowerCase();
  const isAddress = /^0(x|$)/.test(query);
  const [people, setPeople] = useState<MentionUser[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  useEffect(() => {
    if (!open || isAddress) return;
    let current = true;
    const known = query ? settledPeople(query) : null;
    setPeople(known ?? guessPeople(query));
    setIsLoading(!known);
    if (known) return;
    const timer = setTimeout(() => {
      (query ? fetchPeople(query) : mentionSeed())
        .then((found) => {
          if (current) setPeople((shown) => keepStill(shown, found));
        })
        .catch(() => undefined)
        .finally(() => {
          if (current) setIsLoading(false);
        });
    }, ASK_AFTER_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [open, query, isAddress]);

  return (
    <View className="gap-1.5">
      {/* Above the field: under it the keyboard would cover the list. */}
      <MentionSuggestions
        visible={open && !isAddress && (isLoading || people.length > 0)}
        suggestions={people}
        loading={isLoading}
        onSelect={(person) => {
          onChange(person.username);
          setOpen(false);
        }}
      />
      <TextInput
        value={value}
        onFocus={() => {
          warmMentionPeople();
          setOpen(true);
        }}
        onChangeText={(typed) => {
          onChange(typed);
          setOpen(true);
        }}
        placeholder={placeholder}
        placeholderTextColor="#71717A"
        autoCapitalize="none"
        autoCorrect={false}
        editable={editable}
        onSubmitEditing={onSubmit}
        returnKeyType={onSubmit ? "send" : undefined}
        className="rounded-[12px] border border-white/10 bg-white/5 px-3 py-3 text-[16px] text-white"
      />
    </View>
  );
}
