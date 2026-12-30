import React, { useEffect, useState } from "react";
import { TextInput, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import MentionSuggestions from "./MentionSuggestions";
import { mentionSearch, mentionSeed } from "../../services/mention.service";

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
  const [asked, setAsked] = useState(query);
  useEffect(() => {
    const timer = setTimeout(() => setAsked(query), ASK_AFTER_MS);
    return () => clearTimeout(timer);
  }, [query]);
  const { data, isLoading } = useQuery({
    queryKey: ["account-field", asked],
    queryFn: () => (asked ? mentionSearch(asked) : mentionSeed()),
    enabled: open && !isAddress,
    placeholderData: (previous) => previous,
    staleTime: 60_000,
  });
  const people = data ?? [];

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
        onFocus={() => setOpen(true)}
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
