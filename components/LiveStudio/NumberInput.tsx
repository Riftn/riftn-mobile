import React, { useState } from "react";
import { TextInput, type TextInputProps } from "react-native";

type Props = Omit<TextInputProps, "value" | "onChangeText" | "onBlur" | "keyboardType"> & {
  value: number;
  min: number;
  max: number;
  onValue: (next: number) => void;
};

/**
 * A number box that can be emptied while typing. Only a number inside the
 * limits is passed on; leaving the box puts back the last good one.
 */
export function NumberInput({ value, min, max, onValue, ...rest }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <TextInput
      {...rest}
      keyboardType="number-pad"
      value={draft ?? String(value)}
      onChangeText={(text) => {
        const raw = text.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
        const n = Number(raw);
        setDraft(raw && n > max ? String(max) : raw);
        if (raw && n >= min) onValue(Math.min(max, n));
      }}
      onBlur={() => {
        if (draft && Number(draft) < min) onValue(min);
        setDraft(null);
      }}
    />
  );
}
