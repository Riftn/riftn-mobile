import GraphicSettingsSection from "./GraphicSettingsSection";
import TableSummaryControls from "./TableSummaryControls";
import TableCellControls from "./TableCellControls";
import TableStructureControls from "./TableStructureControls";
import { transposeTableCellStyles, reorderTableCellStyleRows } from "../../libs/editor/tableCellStyles";
import TableMergeControls from "./TableMergeControls";
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import CustomSwitch from "../ui/CustomSwitch";
import Slider from "@react-native-community/slider";
import { useTranslation } from "react-i18next";
import { parseTableData, type TableData } from "../../libs/editor/dataVisuals";
import { sortTableSource, transposeTableSource } from "../../libs/editor/tableOperations";

export default function TableFormattingPanel({ value, source, onChange, onSource, focusedCell }: {
  value: Omit<TableData, "rows">; source: string; focusedCell?: string; onChange: (value: Omit<TableData, "rows">) => void; onSource: (value: string) => void;
}) {
  const { t } = useTranslation();
  const [sizing, setSizing] = useState<"columnWidths" | "rowHeights" | null>(null), [offset, setOffset] = useState(0), [sortColumn, setSortColumn] = useState(0), [error, setError] = useState("");
  const dimensions = useMemo(() => { try { const rows = parseTableData(source); return { rows: rows.length, columns: Math.max(0, ...rows.map(row => row.length)) }; } catch { return { rows: 0, columns: 0 }; } }, [source]);
  const total = sizing === "columnWidths" ? dimensions.columns : dimensions.rows, first = Math.min(offset, Math.max(0, Math.floor((total - 1) / 5) * 5));
  const button = (label: string, onPress: () => void, active = false, disabled = false) => <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: active, disabled }} disabled={disabled} onPress={onPress} className={`min-h-[40px] justify-center rounded-lg border px-3 ${active ? "border-white bg-white/10" : "border-white/20"}`} style={{ opacity: disabled ? 0.35 : 1 }}><Text className="text-xs text-white/75">{label}</Text></Pressable>;
  const range = (label: string, number: number, min: number, max: number, step: number, change: (next: number) => void) => <View key={label}><Text className="text-xs text-white/65">{label}: {Number(number.toFixed(2))}</Text><Slider minimumValue={min} maximumValue={max} step={step} value={number} onValueChange={change} accessibilityLabel={label} minimumTrackTintColor="#ffffff" maximumTrackTintColor="#444444" thumbTintColor="#ffffff" /></View>;
  const operation = (transpose: boolean, descending = false) => { try { if (!transpose && value.merges?.length) throw new Error("Unmerge cells before sorting the table"); onSource(transpose ? transposeTableSource(source) : sortTableSource(source, Math.min(sortColumn, dimensions.columns - 1), value.header, descending, order => { if (value.cellStyles || value.rowHeights) onChange({ ...value, cellStyles: reorderTableCellStyleRows(value.cellStyles, order), rowHeights: value.rowHeights ? order.map(index => value.rowHeights?.[index] ?? 1) : undefined }); })); if (transpose) onChange({ ...value, fitRows: false, fitColumns: false, header: !!value.headerColumn, headerColumn: value.header, stripeAxis: (value.stripeAxis ?? "row") === "row" ? "column" : "row", columnWidths: value.rowHeights, rowHeights: value.columnWidths, cellStyles: transposeTableCellStyles(value.cellStyles), merges: value.merges?.map(merge => ({ row: merge.column, column: merge.row, rowSpan: merge.columnSpan, columnSpan: merge.rowSpan })) }); setError(""); } catch (value) { setError(value instanceof Error ? value.message : "Could not change this table"); } };
  return <View className="border-t border-white/10 py-3" style={{ gap: 10 }}>
    <GraphicSettingsSection title={t("editor.tables.layoutSection", { defaultValue: "Layout and text fitting" })}>
    <View className="flex-row items-center" style={{ gap: 8 }}><CustomSwitch value={!!value.wrap} onValueChange={wrap => onChange({ ...value, wrap })} accessibilityLabel={t("editor.tables.wrap", { defaultValue: "Wrap cell text" })} /><Text className="text-xs text-white/65">{t("editor.tables.wrap", { defaultValue: "Wrap cell text" })}</Text></View>
    <View className="flex-row items-center" style={{ gap: 8 }}><CustomSwitch value={!!value.headerColumn} onValueChange={headerColumn => onChange({ ...value, headerColumn })} accessibilityLabel={t("editor.tables.headerColumn", { defaultValue: "First column header" })} /><Text className="text-xs text-white/65">{t("editor.tables.headerColumn", { defaultValue: "First column header" })}</Text></View>
    {!!value.stripeColour && <View style={{ gap: 8 }}><Text className="text-xs text-white/65">{t("editor.tables.stripeAxis", { defaultValue: "Alternate colours by" })}</Text><View className="flex-row flex-wrap" style={{ gap: 8 }}>{(["row", "column"] as const).map(axis => button(t(`editor.tables.stripeAxis.${axis}`, { defaultValue: axis === "row" ? "Rows" : "Columns" }), () => onChange({ ...value, stripeAxis: axis }), (value.stripeAxis ?? "row") === axis))}</View></View>}
    <Text className="text-xs text-white/65">{t("editor.tables.vertical", { defaultValue: "Vertical alignment" })}</Text><View className="flex-row flex-wrap" style={{ gap: 8 }}>{(["top", "middle", "bottom"] as const).map(align => button(t(`editor.tables.align.${align}`, { defaultValue: ({ top: "Top", middle: "Middle", bottom: "Bottom" })[align] }), () => onChange({ ...value, verticalAlign: align }), (value.verticalAlign ?? "middle") === align))}</View>
    <View className="flex-row items-center" style={{ gap: 8 }}><CustomSwitch value={!!value.fitText} onValueChange={fitText => onChange({ ...value, fitText })} accessibilityLabel={t("editor.tables.fitText", { defaultValue: "Shrink text to fit cells" })} /><Text className="text-xs text-white/65">{t("editor.tables.fitText", { defaultValue: "Shrink text to fit cells" })}</Text></View>
    
    <View style={{ gap: 4 }}><View className="flex-row items-center" style={{ gap: 8 }}><CustomSwitch value={!!value.fitColumns} onValueChange={fitColumns => onChange({ ...value, fitColumns })} accessibilityLabel={t("editor.tables.fitColumns", { defaultValue: "Fit columns to content" })} /><Text className="text-xs text-white/65">{t("editor.tables.fitColumns", { defaultValue: "Fit columns to content" })}</Text></View></View>
    <View style={{ gap: 4 }}><View className="flex-row items-center" style={{ gap: 8 }}><CustomSwitch value={!!value.fitRows} onValueChange={fitRows => onChange({ ...value, fitRows })} accessibilityLabel={t("editor.tables.fitRows", { defaultValue: "Fit row heights to content" })} /><Text className="text-xs text-white/65">{t("editor.tables.fitRows", { defaultValue: "Fit row heights to content" })}</Text></View></View>
    {range(t("editor.tables.padding", { defaultValue: "Cell padding" }), value.padding ?? 12, 0, 80, 1, padding => onChange({ ...value, padding }))}
    {range(t("editor.tables.fontSizePercent", { defaultValue: "Text size (%)" }), Math.round((value.fontScale ?? 1) * 100), 50, 300, 5, fontScale => onChange({ ...value, fontScale: fontScale / 100 }))}
    </GraphicSettingsSection>
    <GraphicSettingsSection title={t("editor.tables.sizingSection", { defaultValue: "Row heights and column widths" })}>
    <View className="flex-row flex-wrap" style={{ gap: 8 }}>{(["columnWidths", "rowHeights"] as const).map(key => button(t(`editor.tables.${key}`, { defaultValue: key === "columnWidths" ? "Column widths" : "Row heights" }), () => { setSizing(sizing === key ? null : key); setOffset(0); }, sizing === key))}{button(t("editor.tables.equalSize", { defaultValue: "Equal cell sizes" }), () => onChange({ ...value, fitRows: false, fitColumns: false, columnWidths: undefined, rowHeights: undefined }))}</View>
    {sizing && <View style={{ gap: 8 }}><Text className="text-xs text-white/45">{t("editor.tables.weightsHint", { defaultValue: "2 is twice as big as 1." })}</Text>{Array.from({ length: Math.max(0, Math.min(5, total - first)) }, (_, i) => { const index = first + i, name = sizing === "columnWidths" ? String.fromCharCode(65 + index) : String(index + 1); return range(t("editor.tables.dimensionSize", { defaultValue: "{{name}} relative size", name }), value[sizing]?.[index] ?? 1, 0.1, 10, 0.1, size => onChange({ ...value, fitRows: sizing === "rowHeights" ? false : value.fitRows, fitColumns: sizing === "columnWidths" ? false : value.fitColumns, [sizing]: Array.from({ length: total }, (_, position) => position === index ? Math.round(size * 10) / 10 : value[sizing]?.[position] ?? 1) })); })}{total > 5 && <View className="flex-row flex-wrap" style={{ gap: 8 }}>{button(t("editor.tables.previousSizes", { defaultValue: "Previous sizes" }), () => setOffset(first - 5), false, first === 0)}{button(t("editor.tables.nextSizes", { defaultValue: "Next sizes" }), () => setOffset(first + 5), false, first + 5 >= total)}</View>}</View>}
    </GraphicSettingsSection>
    <GraphicSettingsSection title={t("editor.tables.orderSection", { defaultValue: "Sorting and orientation" })}>
    <View className="border-t border-white/10 pt-3" style={{ gap: 8 }}>{button(t("editor.tables.transpose", { defaultValue: "Transpose rows and columns" }), () => operation(true), false, !dimensions.rows)}<Text className="text-xs text-white/65">{t("editor.tables.sortColumn", { defaultValue: "Sort column" })}</Text><ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>{Array.from({ length: dimensions.columns }, (_, index) => button(String.fromCharCode(65 + index), () => setSortColumn(index), Math.min(sortColumn, Math.max(0, dimensions.columns - 1)) === index))}</ScrollView><View className="flex-row flex-wrap" style={{ gap: 8 }}>{button(t("editor.tables.ascending", { defaultValue: "Sort A–Z / 0–9" }), () => operation(false), false, !dimensions.rows)}{button(t("editor.tables.descending", { defaultValue: "Sort Z–A / 9–0" }), () => operation(false, true), false, !dimensions.rows)}</View></View>
    </GraphicSettingsSection>
    <TableSummaryControls value={value} source={source} onChange={onChange} onSource={onSource} />
    <GraphicSettingsSection title={t("editor.tables.structureSection", { defaultValue: "Row and column operations" })}>
    <TableStructureControls focusedCell={focusedCell} value={value} source={source} onChange={onChange} onSource={onSource} />
    </GraphicSettingsSection>
    <GraphicSettingsSection title={t("editor.tables.cellSection", { defaultValue: "Cell appearance" })}>
    <TableCellControls source={source} merges={value.merges} focusedCell={focusedCell} value={value.cellStyles} rows={dimensions.rows} columns={dimensions.columns} onChange={cellStyles => onChange({ ...value, cellStyles })} />
    </GraphicSettingsSection>
    <GraphicSettingsSection title={t("editor.tables.mergeSection", { defaultValue: "Merged cells" })}>
    <TableMergeControls value={value.merges} rows={dimensions.rows} columns={dimensions.columns} onChange={merges => onChange({ ...value, merges })} />
    </GraphicSettingsSection>
    {error && <Text accessibilityRole="alert" className="text-xs text-red-300">{error}</Text>}
  </View>;
}
