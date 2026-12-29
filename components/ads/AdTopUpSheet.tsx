import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { AdPay } from "./AdPay";
import { AdSheet } from "./AdsParts";

/** Add to the ads balance. With `need`, the smallest choice covers it. */
export function AdTopUpSheet({ visible, onClose, need, onPaid }: { visible: boolean; onClose: () => void; need?: number; onPaid?: () => void }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  return (
    <AdSheet visible={visible} onClose={onClose} locked={busy} title={t("ads.addToBalance")} subtitle={t("ads.payHint")}>
      <AdPay need={need} onBusy={setBusy} onPaid={() => { onClose(); onPaid?.(); }} />
    </AdSheet>
  );
}
