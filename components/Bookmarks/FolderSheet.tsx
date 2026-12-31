import React, { useState } from "react";
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { FOLDER_NAME_MAX } from "../../libs/folder-name";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRiseFocus } from "../../hooks/useRiseFocus";
import { useSurfaceDraft } from "../../hooks/useSurfaceDraft";
import { toastError, toastSuccess } from "../../libs";
import { createFolder, deleteFolder, updateFolder, type BookmarkFolder } from "../../services/bookmark.service";
import { KitButton } from "../page/PageKit";
import CustomSwitch from "../ui/CustomSwitch";
import SwitchLine from "../ui/SwitchLine";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";

/** `folder` null is a new one, straight on its form. */
export type FolderSheetState = { step: "menu" | "form"; folder: BookmarkFolder | null };

/** What a folder can do and its form, one after the other in the same drawer. */
export default function FolderSheet({ sheet, onStep, onClose, onSaved, onDeleted }: {
  sheet: FolderSheetState | null;
  onStep: (next: FolderSheetState) => void;
  onClose: () => void;
  onSaved: (folder: BookmarkFolder) => void;
  onDeleted: (folder: BookmarkFolder) => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { field, onRise, autoFocus } = useRiseFocus();
  const folder = sheet?.folder ?? null;

  const confirmDelete = (gone: BookmarkFolder) => {
    onClose();
    Alert.alert(t("savedPosts.deleteFolderTitle"), t("savedPosts.deleteFolderBody", { name: gone.name }), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          try {
            const res = await deleteFolder(gone._id);
            if (!res.status) throw new Error();
            toastSuccess(t("savedPosts.folderDeleted"));
            onDeleted(gone);
          } catch (err) {
            console.warn("[FolderSheet] Error deleting folder:", err);
            toastError(t("savedPosts.deleteFolderFailed"));
          }
        },
      },
    ]);
  };

  return (
    <GlassModal
      visible={!!sheet}
      onClose={onClose}
      onRise={onRise}
      onBack={sheet?.step === "form" && folder ? () => onStep({ step: "menu", folder }) : undefined}
      presentation="bottom"
      dragFromContent
    >
      <View style={{ paddingBottom: insets.bottom + 12 }}>
        <Text style={styles.title} numberOfLines={1}>
          {sheet?.step === "menu" ? folder?.name : folder ? t("savedPosts.editCollection") : t("savedPosts.newCollection")}
        </Text>
        {sheet?.step === "menu" && folder ? (
          <>
            <TouchableOpacity accessibilityRole="button" style={styles.row} onPress={() => onStep({ step: "form", folder })}>
              <Icon name="SquarePen" size={20} color="#FFFFFF" />
              <Text style={styles.rowText}>{t("savedPosts.editCollection")}</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" style={styles.row} onPress={() => confirmDelete(folder)}>
              <Icon name="Trash2" size={20} color="#F87171" />
              <Text style={[styles.rowText, { color: "#F87171" }]}>{t("savedPosts.deleteCollection")}</Text>
            </TouchableOpacity>
          </>
        ) : sheet ? (
          <FolderForm key={folder?._id ?? "new"} folder={folder} nameField={field} autoFocus={autoFocus || !!folder} onSaved={onSaved} />
        ) : null}
      </View>
    </GlassModal>
  );
}

function FolderForm({ folder, nameField, autoFocus, onSaved }: {
  folder: BookmarkFolder | null;
  nameField: React.RefObject<TextInput | null>;
  autoFocus: boolean;
  onSaved: (folder: BookmarkFolder) => void;
}) {
  const { t } = useTranslation();
  const id = folder?._id ?? "new";
  const [name, setName] = useSurfaceDraft("bookmarks:folderName", folder?.name ?? "", id);
  const [about, setAbout] = useSurfaceDraft("bookmarks:folderAbout", folder?.description ?? "", id);
  // Public means the folder is a playlist on the profile.
  const [isPublic, setPublic] = useState(!!folder?.isPublic);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const res = folder
        ? await updateFolder(folder._id, { name: name.trim(), description: about, isPublic })
        : await createFolder(name, about, isPublic);
      if (!res.status) throw new Error();
      toastSuccess(folder ? t("savedPosts.folderUpdated") : t("savedPosts.folderCreated", { name: res.result.name }));
      setName.complete(name, "");
      setAbout.complete(about, "");
      onSaved({ ...folder, ...res.result, name: res.result?.name ?? name.trim() } as BookmarkFolder);
    } catch (err: any) {
      console.warn("[FolderSheet] Error saving folder:", err);
      toastError(err?.message || t(folder ? "savedPosts.updateFolderFailed" : "savedPosts.createFolderFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.form}>
      <TextInput
        ref={nameField}
        autoFocus={autoFocus}
        placeholder={t("savedPosts.namePlaceholder")}
        placeholderTextColor="#A1A1AA"
        value={name}
        onChangeText={setName}
        style={styles.input}
        maxLength={FOLDER_NAME_MAX}
      />
      <TextInput
        placeholder={t("savedPosts.descriptionPlaceholder")}
        placeholderTextColor="#A1A1AA"
        value={about}
        onChangeText={setAbout}
        style={[styles.input, styles.about]}
        multiline
        maxLength={200}
      />
      <SwitchLine style={styles.publicRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.publicTitle}>{t("bookmarks.playlist.makePublic")}</Text>
          <Text style={styles.publicHint}>{t("bookmarks.playlist.makePublicHint")}</Text>
        </View>
        <CustomSwitch accessibilityLabel={t("bookmarks.playlist.makePublic")} value={isPublic} onValueChange={setPublic} />
      </SwitchLine>
      <KitButton label={folder ? t("common.saveChanges") : t("communities.create")} disabled={!name.trim() || busy} onPress={() => void save()} />
    </View>
  );
}

const styles = StyleSheet.create({
  title: { color: "#FFFFFF", fontSize: 18, fontWeight: "700", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingHorizontal: 16 },
  rowText: { color: "#FFFFFF", fontSize: 15, fontWeight: "500" },
  form: { paddingHorizontal: 16, gap: 12 },
  input: {
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    borderRadius: 12,
    color: "#FFFFFF",
    paddingHorizontal: 12,
    height: 44,
    fontSize: 15,
  },
  about: { height: 72, paddingTop: 11, textAlignVertical: "top" },
  publicRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  publicTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "500" },
  publicHint: { color: "#A1A1AA", fontSize: 13, marginTop: 2 },
});
