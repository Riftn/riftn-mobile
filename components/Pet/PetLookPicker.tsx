/**
 * Pick what a pet grows into, the app side of web's PetLookPicker: by its egg
 * (hatching) or by its look at the stage the pet is at (an older pet changing
 * once). Under the choice, every stage of it.
 */
import React from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { PET_STAGES, type PetLook, type PetStage } from "../../services/stream-pet.service";
import PetSprite from "./PetSprite";

interface Props {
  looks: PetLook[];
  value: PetLook;
  onChange: (look: PetLook) => void;
  /** What the choice is called, for screen readers. */
  label?: string;
  /** What the choices are drawn as. */
  stage?: PetStage;
  disabled?: boolean;
  /** Show all six stages of the picked one. */
  path?: boolean;
}

export default function PetLookPicker({ looks, value, onChange, label, stage = "egg", disabled, path = false }: Props) {
  const { t } = useTranslation();
  return (
    <View style={{ gap: 12 }} testID="pet-look-picker">
      <View accessibilityRole="radiogroup" accessibilityLabel={label ?? t("streamPet.egg.choose")} className="flex-row" style={{ gap: 8 }}>
        {looks.map((look) => {
          const picked = look === value;
          return (
            <Pressable
              key={look}
              accessibilityRole="radio"
              accessibilityState={{ checked: picked, disabled }}
              disabled={disabled}
              onPress={() => onChange(look)}
              style={({ pressed }) => ({ flex: 1, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 })}
            >
              <View
                className={`flex-1 items-center rounded-xl border ${picked ? "border-white/60 bg-white/10" : "border-white/10"}`}
                style={{ gap: 8, paddingHorizontal: 6, paddingTop: 12, paddingBottom: 10 }}
              >
                <PetSprite look={look} color="violet" stage={stage} mood={stage === "egg" ? "egg" : "happy"} size={72} fit />
                <View>
                  <Text className="text-white text-xs font-semibold text-center">{t(`streamPet.${stage === "egg" ? "egg" : "look"}.${look}`)}</Text>
                  {stage === "egg" ? <Text className="text-white/60 text-[11px] text-center" style={{ marginTop: 2 }}>{t(`streamPet.egg.${look}Grows`)}</Text> : null}
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
      {path ? (
        <View accessibilityLabel={t("streamPet.egg.path")} className="flex-row items-end justify-between">
          {PET_STAGES.map((s) => (
            <View key={s} className="flex-1 items-center" style={{ gap: 4 }}>
              <PetSprite look={value} color="violet" stage={s} mood={s === "egg" ? "egg" : "happy"} size={48} />
              <Text numberOfLines={1} className="text-white/60 text-[11px]">{t(`streamPet.stage.${s}`)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
