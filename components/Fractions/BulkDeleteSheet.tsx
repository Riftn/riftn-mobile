/**
 * Delete the fractions you hold of several posts in one go. One post at a time,
 * so when one fails the rest stay selected and nothing is counted as gone.
 */
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useDeleteFractions } from "../../hooks/useDeleteFractions";
import type { PortfolioPosition } from "../../hooks/useFractionPortfolio";
import { formatCount } from "../../libs/format-count";
import { cardKey } from "../../libs/hidden-cards";
import { toastError, toastSuccess } from "../../libs/toast";
import TickRow from "../ui/TickRow";
import { FractionArt } from "./FractionTile";
import { FractionSheet, Panel } from "./SheetParts";

const BulkDeleteSheet: React.FC<{
  visible: boolean;
  onClose: () => void;
  positions: PortfolioPosition[];
  onDone: () => void;
}> = ({ visible, onClose, positions, onDone }) => {
  const { t } = useTranslation();
  const { remove, explain } = useDeleteFractions();
  const [sure, setSure] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const busy = !!progress;
  useEffect(() => {
    if (visible) setSure(false);
  }, [visible]);

  const confirm = async () => {
    if (!sure || busy || !positions.length) return;
    // Deleted posts leave `positions` as they go, so walk a copy.
    const posts = [...positions];
    let done = 0;
    setProgress({ done, total: posts.length });
    try {
      for (const post of posts) {
        await remove(post, true);
        done++;
        setProgress({ done, total: posts.length });
      }
      toastSuccess(t("fractions.delDone", { defaultValue: "Fractions deleted" }));
      onDone();
    } catch (err) {
      const message = explain(err);
      if (message) toastError(message);
      else if (done) toastSuccess(t("fractions.delPartial", { done, total: posts.length, defaultValue: "Deleted {{done}} of {{total}}. The rest are still selected." }));
    } finally {
      setProgress(null);
    }
  };

  const label = t("fractions.delFractions", { defaultValue: "Delete fractions" });
  return (
    <FractionSheet visible={visible} onClose={onClose} busy={busy} title={label}>
      <Text style={styles.body}>
        {t("fractions.delManyBody", { n: formatCount(positions.length), defaultValue: "Every fraction you hold of the selected posts ({{n}}) is destroyed. They stop earning, and nobody can bring them back." })}
      </Text>
      <Panel>
        <ScrollView style={styles.list} nestedScrollEnabled showsVerticalScrollIndicator={false}>
          {positions.map((p) => (
            <View key={cardKey(p)} style={styles.row}>
              <View style={styles.thumb}>
                <FractionArt compact tokenId={p.tokenId} title={p.title} imageUrl={p.imageUrl} postType={p.postType} />
              </View>
              <Text style={styles.name} numberOfLines={1}>{p.title?.trim() || t("fractions.postNumber", { id: p.tokenId })}</Text>
              <Text style={styles.units}>{formatCount(p.balance)}</Text>
            </View>
          ))}
        </ScrollView>
      </Panel>
      <TickRow
        checked={sure}
        onChange={setSure}
        disabled={busy}
        label={t("fractions.delSure", { defaultValue: "I understand this can’t be undone" })}
        testID="bulk-delete-sure"
      />
      <Pressable
        onPress={() => void confirm()}
        disabled={!sure || busy}
        accessibilityRole="button"
        accessibilityState={{ disabled: !sure || busy, busy }}
        testID="bulk-delete-confirm"
      >
        {({ pressed }) => (
          <View style={[styles.confirm, (pressed || busy) && styles.confirmDeep, !sure && styles.off]}>
            {busy ? <ActivityIndicator size="small" color="hsla(0,0%,100%,1)" /> : null}
            <Text style={styles.confirmText}>
              {progress ? t("fractions.delProgress", { done: progress.done, total: progress.total, defaultValue: "Deleting {{done}} of {{total}}" }) : label}
            </Text>
          </View>
        )}
      </Pressable>
    </FractionSheet>
  );
};

const styles = StyleSheet.create({
  body: { color: "#A1A1AA", fontSize: 14, lineHeight: 20, marginTop: -8 },
  list: { maxHeight: 260 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  thumb: { width: 40, height: 40, borderRadius: 8, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.06)" },
  name: { flex: 1, minWidth: 0, color: "#FFFFFF", fontSize: 14 },
  units: { color: "#D4D4D8", fontSize: 14, flexShrink: 0 },
  // hsla: the System Light tone pass leaves the white label alone.
  confirm: { minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 12, backgroundColor: "#DC2626" },
  confirmDeep: { backgroundColor: "#991B1B" },
  confirmText: { color: "hsla(0,0%,100%,1)", fontSize: 15, fontWeight: "700" },
  off: { opacity: 0.45 },
});

export default BulkDeleteSheet;
