/**
 * Settings → Privacy → On my profile: switches for the stream cards and books
 * under your profile (Requests c131a094). Mirrors web's ProfileCardsSetting. The pet row
 * only shows once a pet has hatched.
 */
import React from "react";
import { useTranslation } from "react-i18next";
import { Divider, SettingsSection, SettingsToggleRow } from "./SettingsPrimitives";
import { useBooksRowVisibility, usePetProfileVisibility, useStreamerLevelVisibility } from "../../libs/profile-cards";

export default function ProfileCardsSection() {
  const { t } = useTranslation();
  const level = useStreamerLevelVisibility();
  const books = useBooksRowVisibility();
  const pet = usePetProfileVisibility();
  return (
    <SettingsSection label={t("profileCards.title")} icon="LayoutList" anchor="profile-cards">
      <SettingsToggleRow
        icon="Radio"
        label={t("profileCards.level")}
        description={t("profileCards.levelHint")}
        value={level.shown}
        disabled={level.saving}
        busy={level.saving}
        onValueChange={level.setShown}
      />
      <Divider />
      <SettingsToggleRow
        icon="BookOpen"
        label={t("profileCards.books")}
        description={t("profileCards.booksHint")}
        value={books.shown}
        disabled={books.saving}
        busy={books.saving}
        onValueChange={books.setShown}
      />
      {pet.hasPet ? (
        <>
          <Divider />
          <SettingsToggleRow
            icon="PawPrint"
            label={t("profileCards.pet")}
            description={t("profileCards.petHint")}
            value={pet.shown}
            disabled={pet.saving}
            busy={pet.saving}
            onValueChange={pet.setShown}
          />
        </>
      ) : null}
    </SettingsSection>
  );
}
