import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import React, { useMemo, useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { View, Text, TouchableOpacity, TextInput, FlatList, type StyleProp, type ViewStyle } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import GlassModal from "./GlassModal";
import { SheetScrollView } from "./DraggableSheet";
import { useAppTheme } from "../../context/ThemeContext";
import { FIELD_TEXT } from "../../theme/inputs";
import { useRiseFocus } from "../../hooks/useRiseFocus";
import SheetEmpty from "./SheetEmpty";

export type DropdownOption = { label: string; value: string; disabled?: boolean };

type Props = {
  options: DropdownOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchable?: boolean;
  disabled?: boolean;
  compact?: boolean;
  darkMenu?: boolean;
  /** Corner or size tweaks for the closed field, to match the keys beside it. */
  triggerStyle?: StyleProp<ViewStyle>;
};

const Dropdown: React.FC<Props> = ({
  options,
  value,
  onChange,
  placeholder,
  searchable = false,
  disabled = false,
  compact = false,
  darkMenu = false,
  triggerStyle,
}) => {
  const { t } = useTranslation();
  const { theme, colors } = useAppTheme();
  const scroller = theme === "scroller";
  const [open, setOpen] = useState(false);
  const { field, onRise, autoFocus } = useRiseFocus();
  const [query, setQuery] = useSurfaceDraft("components/ui/Dropdown.tsx:query", "", JSON.stringify(options.map(option => option.value)));

  const selected = useMemo(() => options.find((o) => o.value === value), [options, value]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, query]);

  const choose = useCallback(
    (val: string) => {
      onChange(val);
      setOpen(false);
      setQuery.complete(query, "");
    },
    [onChange, setQuery, query]
  );

  return (
    <>
      <TouchableOpacity
        disabled={disabled}
        activeOpacity={0.8}
        onPress={() => setOpen(true)}
        style={triggerStyle}
        className={`h-11 px-3 rounded-lg bg-theme-neutrals-800 border border-theme-neutrals-700 flex-row items-center justify-between ${
          disabled ? "opacity-60" : ""
        }`}
      >
        <Text numberOfLines={compact ? 1 : undefined} style={compact ? { flex: 1, minWidth: 0, fontSize: 13 } : undefined} className={selected ? "text-white" : "text-theme-neutrals-400"}>
          {selected ? selected.label : placeholder ?? t("common.select")}
        </Text>
        <Ionicons name="chevron-down" size={16} color={colors.neutrals[400]} />
      </TouchableOpacity>

      <GlassModal visible={open} onClose={() => setOpen(false)} onRise={searchable ? onRise : undefined} presentation="bottom" dragFromContent maxHeight="70%">
        <View className={darkMenu ? "dark-surface p-3" : "p-3"} style={darkMenu ? { backgroundColor: "#18181B" } : undefined}>
          {searchable && (
            <View className="mb-2">
              <View className="h-11 px-3 flex-row items-center" style={{ borderRadius: 12, backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.10)" }}>
                <Ionicons name="search" size={16} color={colors.neutrals[400]} />
                <TextInput
                  ref={field}
                  className="flex-1 ml-2 text-white"
                  placeholder={t("common.search")}
                  placeholderTextColor={colors.neutrals[500]}
                  value={query}
                  onChangeText={setQuery}
                  autoFocus={autoFocus}
                  style={FIELD_TEXT}
                />
              </View>
            </View>
          )}

          {filtered.length === 0 ? (
            <SheetEmpty icon="search" text={t("common.noResults")} />
          ) : (
            <FlatList
              renderScrollComponent={(props) => <SheetScrollView {...props} />}
              data={filtered}
              keyExtractor={(item) => item.value}
              renderItem={({ item }) => (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ selected: value === item.value, disabled: !!item.disabled }}
                  // Colours by value: in a sheet over a sheet on Android the class
                  // ones came out white on System Light's white.
                  style={scroller ? {
                    minHeight: 48, marginVertical: 2, borderRadius: 12, borderBottomWidth: 0,
                    backgroundColor: item.value === value ? colors.accent + "1F" : "transparent",
                  } : { borderBottomColor: "#2A2A2E" }}
                  disabled={!!item.disabled}
                  onPress={() => {
                    if (item.disabled) return;
                    choose(item.value);
                  }}
                  className={`px-3 py-3 border-b flex-row items-center justify-between ${
                    item.disabled ? "opacity-50" : ""
                  }`}
                >
                  <Text style={[{ color: item.disabled ? "#8B8D90" : "#FFFFFF" }, scroller ? { flex: 1, marginRight: 8, fontWeight: item.value === value ? "600" : "400" } : null]}>
                    {item.label}
                  </Text>
                  {item.value === value ? (
                    <Ionicons name="checkmark" size={16} color={scroller ? colors.accent : "#F4F4F5"} />
                  ) : null}
                </TouchableOpacity>
              )}
            />
          )}
        </View>
      </GlassModal>
    </>
  );
};

export default Dropdown;
