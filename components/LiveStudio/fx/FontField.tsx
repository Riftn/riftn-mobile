/** A look's typeface: the built-in ones, and the creator's own. The twin of the web Live Studio's FontField. */
import React, { useState } from "react";
import { View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KitButton } from "../../page/PageKit";
import { toastError } from "../../../libs";
import { baseFace, isOwnFont, ownFace, type Look, type OwnFont } from "../../../libs/live-overlay/fx/config";
import { FONT_IDS, FONT_NAMES, type FaceId } from "../../../libs/live-overlay/fx/pen";
import { FONT_LICENSES, MAX_FONT_BYTES, addFont, errorCode, isMissing, myFonts, removeFont, type FontLicense, type LicensedFont } from "../../../services/overlay-packs.service";
import { Pick, TextButton } from "./controls";

const myFontsKey = ["my-overlay-fonts"] as const;

/** Why a font was not taken, in the studio's own words. */
const WHY: Record<string, string> = { FONT_TYPE: "type", FONT_WOFF2: "woff2", FONT_COLLECTION: "collection", FONT_SIZE: "size", FONT_DAMAGED: "damaged", FONT_RESTRICTED: "restricted" };

interface Props {
  face: FaceId;
  /** Typefaces this overlay already carries. */
  fonts: readonly OwnFont[];
  onBuiltIn: (font: Look["font"]) => void;
  onOwn: (font: OwnFont) => void;
}

export function FontField({ face, fonts, onBuiltIn, onOwn }: Props) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [license, setLicense] = useState<FontLicense>("open");
  const { data: mine, isSuccess } = useQuery<LicensedFont[]>({
    queryKey: myFontsKey,
    queryFn: myFonts,
    staleTime: 5 * 60_000,
    retry: (count, err) => !isMissing(err) && count < 2,
  });
  const all: OwnFont[] = [...(mine ?? []), ...fonts.filter((f) => !mine?.some((m) => m.id === f.id))];
  const id = ownFace(face);
  const worn = mine?.find((f) => f.id === id);

  const add = useMutation({
    mutationFn: async () => {
      // Phones name font files in many ways, or not at all. The server reads the file itself.
      const picked = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true, multiple: false });
      const file = picked.canceled ? null : picked.assets[0];
      if (!file) return null;
      if ((file.size ?? 0) > MAX_FONT_BYTES) throw Object.assign(new Error("size"), { code: "FONT_SIZE" });
      return addFont({ uri: file.uri, name: file.name || "font", type: file.mimeType || "application/octet-stream" }, license);
    },
    onSuccess: (font) => {
      if (!font) return;
      queryClient.setQueryData<LicensedFont[]>(myFontsKey, (had) => [font, ...(had ?? []).filter((f) => f.id !== font.id)]);
      setAdding(false);
      onOwn(font);
    },
    onError: (err) => toastError(t(`liveStudio.fx.font.problems.${WHY[errorCode(err)] ?? "failed"}`)),
  });
  const remove = useMutation({
    mutationFn: (font: LicensedFont) => removeFont(font.id),
    onSuccess: (_, font) => {
      queryClient.setQueryData<LicensedFont[]>(myFontsKey, (had) => (had ?? []).filter((f) => f.id !== font.id));
      onBuiltIn(undefined);
    },
    onError: () => toastError(t("liveStudio.fx.font.inUse")),
  });

  return (
    <View>
      <Pick<string>
        label={t("liveStudio.fx.look.font")}
        value={id ? `own:${id}` : baseFace(face)}
        options={[...all.map((f) => [`own:${f.id}`, f.name] as const), ...FONT_IDS.map((f) => [f, FONT_NAMES[f]] as const)]}
        onChange={(v) => {
          const own = isOwnFont(v) ? all.find((f) => `own:${f.id}` === v) : undefined;
          if (own) onOwn(own);
          else onBuiltIn(v as Look["font"]);
        }}
      />
      {isSuccess ? (
        <View className="flex-row flex-wrap gap-3">
          <TextButton expanded={adding} onPress={() => setAdding((v) => !v)}>{t("liveStudio.fx.font.add")}</TextButton>
          {worn ? <TextButton disabled={remove.isPending} label={`${t("common.delete")}: ${worn.name}`} onPress={() => remove.mutate(worn)}>{t("common.delete")}</TextButton> : null}
        </View>
      ) : null}
      {isSuccess && adding ? (
        <View className="gap-2">
          <Pick<FontLicense> label={t("liveStudio.fx.font.license")} value={license} options={FONT_LICENSES.map((l) => [l, t(`liveStudio.fx.font.licenses.${l}`)] as const)} onChange={setLicense} />
          <KitButton variant="quiet" fit disabled={add.isPending} label={t(add.isPending ? "liveStudio.fx.upload.busy" : "liveStudio.fx.font.pick")} onPress={() => add.mutate()} />
        </View>
      ) : null}
    </View>
  );
}
