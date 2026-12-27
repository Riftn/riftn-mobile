import React from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { View, Text } from "react-native";
import { ButtonLoader } from "../DeHubLoader";
import GlassModal from "../ui/GlassModal";
import { KitButton } from "../page/PageKit";

export type UploadStage =
  | "idle"
  | "uploading"
  | "processing"
  | "awaiting-wallet"
  | "minting"
  | "finalizing"
  | "done";

type Props = {
  visible: boolean;
  onClose: () => void;
  onConfirm: () => void;
  confirmText: string;
  stage: UploadStage;
  title?: string;
};

const stageLabel = (stage: UploadStage, t: TFunction) => {
  switch (stage) {
    case "uploading":
      return t("upload.stageUploading");
    case "processing":
      return t("upload.stageUploading");
    case "awaiting-wallet":
      return t("upload.stageConfirming");
    case "minting":
      return t("upload.stageMinting");
    case "finalizing":
      return t("upload.stageFinalizing");
    default:
      return t("commandCentre.processingDeposit");
  }
};

const ConfirmUploadModal: React.FC<Props> = ({
  visible,
  onClose,
  onConfirm,
  confirmText,
  stage,
  title,
}) => {
  const { t } = useTranslation();
  const busy = stage !== "idle" && stage !== "done";
  return (
    <GlassModal
      visible={visible}
      onClose={() => {
        if (!busy) onClose();
      }}
      presentation="center"
      maxHeight="60%"
      blurIntensity={30}
    >
      <View className="p-4">
        <Text className="text-white font-bold text-lg mb-2">{title ?? t("common.confirm")}</Text>
        <Text className="text-theme-neutrals-300 text-sm">{confirmText}</Text>
        <View className="flex-row justify-end mt-4" style={{ gap: 8 }}>
          <KitButton variant="quiet" label={t("common.cancel")} disabled={busy} onPress={onClose} />
          <KitButton
            label={busy ? stageLabel(stage, t) : t("common.continue")}
            icon={busy ? <ButtonLoader /> : undefined}
            disabled={busy}
            onPress={onConfirm}
          />
        </View>
      </View>
    </GlassModal>
  );
};

export default ConfirmUploadModal;
