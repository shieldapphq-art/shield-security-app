import React from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View, ViewStyle } from "react-native";
import { colors, typography, spacing, radius } from "../../theme";
import { formatGBP } from "../../lib/agency/format";
import type { NumericField } from "../../lib/agency/quotesInvoices";

export function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

export function FormField({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  multiline,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "email-address" | "decimal-pad" | "numeric";
  multiline?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, multiline && styles.inputMulti]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        keyboardType={keyboardType}
        multiline={multiline}
        textAlignVertical={multiline ? "top" : "center"}
      />
    </View>
  );
}

export function NumField({
  label,
  value,
  onChange,
  style,
}: {
  label: string;
  value: NumericField;
  onChange: (v: NumericField) => void;
  style?: ViewStyle;
}) {
  return (
    <View style={[styles.miniField, style]}>
      <Text style={styles.miniLabel}>{label}</Text>
      <TextInput
        style={styles.miniInput}
        value={value === "" ? "" : String(value)}
        onChangeText={(t) => onChange(t === "" ? "" : t)}
        keyboardType="decimal-pad"
        placeholderTextColor={colors.textMuted}
      />
    </View>
  );
}

type QuoteLineForm = {
  id: string;
  description: string;
  quantity: NumericField;
  hours: NumericField;
  rate: NumericField;
};

export function QuoteLineItemsEditor({
  items,
  onChange,
  lineTotal,
}: {
  items: QuoteLineForm[];
  onChange: (items: QuoteLineForm[]) => void;
  lineTotal: (item: QuoteLineForm) => number;
}) {
  const update = (index: number, patch: Partial<QuoteLineForm>) => {
    onChange(items.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const remove = (index: number) => {
    if (items.length <= 1) return;
    onChange(items.filter((_, i) => i !== index));
  };

  const add = () => {
    onChange([
      ...items,
      { id: String(Date.now()), description: "", quantity: 1, hours: 8, rate: 15 },
    ]);
  };

  const total = items.reduce((sum, item) => sum + lineTotal(item), 0);

  return (
    <View>
      {items.map((item, index) => (
        <View key={item.id} style={styles.lineCard}>
          <View style={styles.lineHeader}>
            <Text style={styles.lineTitle}>Line {index + 1}</Text>
            {items.length > 1 ? (
              <TouchableOpacity onPress={() => remove(index)}>
                <Text style={styles.remove}>Remove</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          <TextInput
            style={styles.input}
            value={item.description}
            onChangeText={(t) => update(index, { description: t })}
            placeholder="Description e.g. Door supervisors"
            placeholderTextColor={colors.textMuted}
          />
          <View style={styles.miniRow}>
            <NumField label="Staff" value={item.quantity} onChange={(v) => update(index, { quantity: v })} style={{ flex: 1 }} />
            <NumField label="Hours" value={item.hours} onChange={(v) => update(index, { hours: v })} style={{ flex: 1 }} />
            <NumField label="£/hr" value={item.rate} onChange={(v) => update(index, { rate: v })} style={{ flex: 1 }} />
          </View>
          <Text style={styles.lineAmount}>{formatGBP(lineTotal(item))}</Text>
        </View>
      ))}
      <TouchableOpacity style={styles.addLine} onPress={add}>
        <Text style={styles.addLineText}>+ Add line item</Text>
      </TouchableOpacity>
      <View style={styles.totalRow}>
        <Text style={styles.totalLabel}>Quote total</Text>
        <Text style={styles.totalValue}>{formatGBP(total)}</Text>
      </View>
    </View>
  );
}

type InvoiceLineForm = {
  id: string;
  description: string;
  date: string;
  staffName: string;
  hours: NumericField;
  rate: NumericField;
};

export function InvoiceLineItemsEditor({
  items,
  onChange,
  lineTotal,
}: {
  items: InvoiceLineForm[];
  onChange: (items: InvoiceLineForm[]) => void;
  lineTotal: (item: InvoiceLineForm) => number;
}) {
  const update = (index: number, patch: Partial<InvoiceLineForm>) => {
    onChange(items.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const remove = (index: number) => {
    if (items.length <= 1) return;
    onChange(items.filter((_, i) => i !== index));
  };

  const add = () => {
    onChange([
      ...items,
      { id: String(Date.now()), description: "", date: "", staffName: "", hours: 8, rate: 15 },
    ]);
  };

  const subtotal = items.reduce((sum, item) => sum + lineTotal(item), 0);
  const vat = subtotal * 0.2;
  const total = subtotal + vat;

  return (
    <View>
      {items.map((item, index) => (
        <View key={item.id} style={styles.lineCard}>
          <View style={styles.lineHeader}>
            <Text style={styles.lineTitle}>Line {index + 1}</Text>
            {items.length > 1 ? (
              <TouchableOpacity onPress={() => remove(index)}>
                <Text style={styles.remove}>Remove</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          <TextInput
            style={styles.input}
            value={item.description}
            onChangeText={(t) => update(index, { description: t })}
            placeholder="Description"
            placeholderTextColor={colors.textMuted}
          />
          <View style={styles.miniRow}>
            <View style={[styles.miniField, { flex: 1 }]}>
              <Text style={styles.miniLabel}>Date</Text>
              <TextInput
                style={styles.miniInput}
                value={item.date}
                onChangeText={(t) => update(index, { date: t })}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.textMuted}
              />
            </View>
            <View style={[styles.miniField, { flex: 1.2 }]}>
              <Text style={styles.miniLabel}>Staff</Text>
              <TextInput
                style={styles.miniInput}
                value={item.staffName}
                onChangeText={(t) => update(index, { staffName: t })}
                placeholder="Name"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          </View>
          <View style={styles.miniRow}>
            <NumField label="Hours" value={item.hours} onChange={(v) => update(index, { hours: v })} style={{ flex: 1 }} />
            <NumField label="£/hr" value={item.rate} onChange={(v) => update(index, { rate: v })} style={{ flex: 1 }} />
          </View>
          <Text style={styles.lineAmount}>{formatGBP(lineTotal(item))}</Text>
        </View>
      ))}
      <TouchableOpacity style={styles.addLine} onPress={add}>
        <Text style={styles.addLineText}>+ Add line item</Text>
      </TouchableOpacity>
      <View style={styles.totalBox}>
        <View style={styles.totalLine}>
          <Text style={styles.totalLabel}>Subtotal</Text>
          <Text style={styles.totalMuted}>{formatGBP(subtotal)}</Text>
        </View>
        <View style={styles.totalLine}>
          <Text style={styles.totalLabel}>VAT (20%)</Text>
          <Text style={styles.totalMuted}>{formatGBP(vat)}</Text>
        </View>
        <View style={[styles.totalLine, { marginTop: spacing.xs }]}>
          <Text style={styles.totalLabel}>Total</Text>
          <Text style={styles.totalValue}>{formatGBP(total)}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: spacing.lg },
  sectionTitle: {
    ...typography.captionMuted,
    color: colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: spacing.sm,
  },
  field: { marginBottom: spacing.md },
  label: { ...typography.label, color: colors.textSecondary, marginBottom: spacing.xs },
  input: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    color: colors.text,
    ...typography.body,
  },
  inputMulti: { minHeight: 88, textAlignVertical: "top" },
  lineCard: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  lineHeader: { flexDirection: "row", justifyContent: "space-between", marginBottom: spacing.sm },
  lineTitle: { ...typography.label, color: colors.text, fontWeight: "700" },
  remove: { ...typography.caption, color: colors.errorLight, fontWeight: "600" },
  miniRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
  miniField: { marginBottom: 0 },
  miniLabel: { ...typography.captionMuted, color: colors.textMuted, marginBottom: 4 },
  miniInput: {
    backgroundColor: colors.backgroundAlt,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderMuted,
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
    color: colors.text,
    textAlign: "center",
    ...typography.bodySmall,
  },
  lineAmount: { ...typography.label, color: colors.accent, marginTop: spacing.sm, textAlign: "right" },
  addLine: {
    paddingVertical: spacing.md,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderRadius: radius.lg,
    borderStyle: "dashed",
    marginBottom: spacing.md,
  },
  addLineText: { ...typography.label, color: colors.accent, fontWeight: "600" },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: spacing.md,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.lg,
  },
  totalBox: {
    padding: spacing.md,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.lg,
    gap: spacing.xs,
  },
  totalLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  totalLabel: { ...typography.body, color: colors.text, fontWeight: "600" },
  totalMuted: { ...typography.body, color: colors.textSecondary },
  totalValue: { ...typography.title, color: colors.accent },
});

export type { QuoteLineForm, InvoiceLineForm };
