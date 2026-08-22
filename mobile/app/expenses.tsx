import { useState, useEffect, useMemo, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  Alert,
  RefreshControl,
  ActivityIndicator,
  Platform,
  Linking,
} from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";
import { colors, typography, spacing, radius } from "../theme";
import { supabase } from "../lib/supabase";
import { readPickedFile } from "../lib/uploadFile";
import { getProfileIdAndRole } from "../lib/auth";
import { safeHaptic } from "../lib/haptics";
import { SlideInView } from "../components/ui/AnimatedComponents";
import { GuestGate } from "../components/auth/GuestGate";

/** HMRC approved mileage allowance for cars/vans: 45p per mile (first 10k). */
const HMRC_MILEAGE_PENCE = 45;

/** Rough basic-rate figure used only to show an indicative "tax saved" number. */
const BASIC_RATE = 0.2;

interface Expense {
  id: string;
  category: string;
  description: string;
  amount: number; // pence
  miles: number | null;
  expense_date: string;
  receipt_url: string | null;
  notes: string | null;
  created_at: string;
}

const CATEGORIES: { value: string; label: string; icon: string; hint?: string }[] = [
  { value: "mileage", label: "Mileage", icon: "🚗", hint: "Driving to shifts — claimed at 45p/mile" },
  { value: "travel", label: "Travel", icon: "🚌", hint: "Train, bus, fuel, taxis" },
  { value: "sia_licence", label: "SIA Licence", icon: "🛡️", hint: "Licence application & renewal" },
  { value: "training", label: "Training", icon: "🎓", hint: "Courses & CPD" },
  { value: "uniform", label: "Uniform / PPE", icon: "👕", hint: "Boots, hi-vis, gloves" },
  { value: "equipment", label: "Equipment", icon: "🔦", hint: "Torch, radio, first aid kit" },
  { value: "insurance", label: "Insurance", icon: "📋", hint: "Public liability cover" },
  { value: "phone", label: "Phone", icon: "📱", hint: "Business use of your phone" },
  { value: "parking", label: "Parking", icon: "🅿️", hint: "Parking & tolls" },
  { value: "meals", label: "Meals", icon: "🍔", hint: "Subsistence on away jobs" },
  { value: "accommodation", label: "Accommodation", icon: "🏨", hint: "Overnight stays for work" },
  { value: "other", label: "Other", icon: "📎", hint: "Anything else work-related" },
];

function categoryInfo(value: string) {
  return CATEGORIES.find((c) => c.value === value) ?? { value, label: value, icon: "📎" };
}

function formatCurrency(pence: number): string {
  return `£${(pence / 100).toLocaleString("en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Local YYYY-MM-DD (avoids the UTC shift that toISOString can introduce). */
function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Parse a stored YYYY-MM-DD into a local-midnight Date. */
function parseISODate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  if (y && m && d) return new Date(y, m - 1, d);
  return new Date();
}

/** Start of the UK tax year (6 April) that the given date falls in. */
function taxYearStart(d: Date): Date {
  const start = new Date(d.getFullYear(), 3, 6); // April is month 3
  return d >= start ? start : new Date(d.getFullYear() - 1, 3, 6);
}

function taxYearLabel(d: Date): string {
  const start = taxYearStart(d);
  const endYear = start.getFullYear() + 1;
  return `${start.getFullYear()}/${String(endYear).slice(2)}`;
}

export default function ExpensesScreen() {
  return (
    <GuestGate feature="expenses" redirectAfter="/expenses">
      <ExpensesScreenContent />
    </GuestGate>
  );
}

function ExpensesScreenContent() {
  const insets = useSafeAreaInsets();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [authUid, setAuthUid] = useState<string | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [category, setCategory] = useState("mileage");
  const [description, setDescription] = useState("");
  const [amountPounds, setAmountPounds] = useState("");
  const [milesInput, setMilesInput] = useState("");
  const [expenseDate, setExpenseDate] = useState<Date>(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [notes, setNotes] = useState("");
  const [selectedFile, setSelectedFile] = useState<any>(null);
  const [existingReceiptUrl, setExistingReceiptUrl] = useState<string | null>(null);

  useEffect(() => {
    initializeAndLoad();
  }, []);

  const initializeAndLoad = async () => {
    if (!supabase) return;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setLoading(false);
      return;
    }
    setAuthUid(user.id);
    const result = await getProfileIdAndRole(supabase, user.id);
    if (result?.profileId) {
      setUserId(result.profileId);
      await loadExpenses(result.profileId);
    }
    setLoading(false);
  };

  const loadExpenses = async (uId: string) => {
    if (!supabase) return;
    const { data } = await supabase
      .from("guard_expenses")
      .select("*")
      .eq("user_id", uId)
      .order("expense_date", { ascending: false });
    if (data) setExpenses(data as Expense[]);
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    if (userId) await loadExpenses(userId);
    setRefreshing(false);
  }, [userId]);

  // --- Derived totals -------------------------------------------------------
  const now = new Date();
  const { taxYearTotal, monthTotal, byCategory } = useMemo(() => {
    const tyStart = taxYearStart(now);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    let ty = 0;
    let month = 0;
    const cats = new Map<string, number>();
    for (const e of expenses) {
      const d = new Date(e.expense_date);
      if (d >= tyStart) ty += e.amount;
      if (d >= monthStart) month += e.amount;
      cats.set(e.category, (cats.get(e.category) ?? 0) + e.amount);
    }
    const sorted = [...cats.entries()].sort((a, b) => b[1] - a[1]);
    return { taxYearTotal: ty, monthTotal: month, byCategory: sorted };
  }, [expenses]);

  // --- Mileage auto-calc ----------------------------------------------------
  const computedMileagePence = useMemo(() => {
    const miles = parseFloat(milesInput);
    if (!Number.isFinite(miles) || miles <= 0) return 0;
    return Math.round(miles * HMRC_MILEAGE_PENCE);
  }, [milesInput]);

  const isMileage = category === "mileage";

  const resetForm = () => {
    setEditingId(null);
    setCategory("mileage");
    setDescription("");
    setAmountPounds("");
    setMilesInput("");
    setExpenseDate(new Date());
    setShowDatePicker(false);
    setNotes("");
    setSelectedFile(null);
    setExistingReceiptUrl(null);
  };

  const openAdd = () => {
    safeHaptic("light");
    resetForm();
    setShowModal(true);
  };

  const openEdit = (e: Expense) => {
    safeHaptic("light");
    setEditingId(e.id);
    setCategory(e.category);
    setDescription(e.description);
    setAmountPounds((e.amount / 100).toFixed(2));
    setMilesInput(e.miles ? String(e.miles) : "");
    setExpenseDate(parseISODate(e.expense_date));
    setShowDatePicker(false);
    setNotes(e.notes ?? "");
    setSelectedFile(null);
    setExistingReceiptUrl(e.receipt_url);
    setShowModal(true);
  };

  const handlePickReceipt = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "image/*"],
        copyToCacheDirectory: true,
      });
      if (!result.canceled && result.assets?.[0]) {
        setSelectedFile(result.assets[0]);
        safeHaptic("success");
      }
    } catch (error) {
      console.error("Error picking receipt:", error);
    }
  };

  const amountToSave = (): number => {
    if (isMileage) return computedMileagePence;
    const pounds = parseFloat(amountPounds);
    if (!Number.isFinite(pounds) || pounds <= 0) return 0;
    return Math.round(pounds * 100);
  };

  const handleSave = async () => {
    if (!userId || !supabase) return;
    const amount = amountToSave();
    if (!description.trim()) {
      Alert.alert("Add a description", "Give the expense a short description.");
      return;
    }
    if (amount <= 0) {
      Alert.alert(
        "Add an amount",
        isMileage ? "Enter the miles you drove." : "Enter how much you spent.",
      );
      return;
    }

    setSaving(true);
    safeHaptic("medium");
    try {
      let receiptUrl = existingReceiptUrl;

      if (selectedFile) {
        // Store receipts in the private `receipts` bucket, foldered by auth uid
        // so storage RLS only lets the owner read them. We persist the object
        // path (not a public URL) and mint short-lived signed URLs to view.
        const fileExt = selectedFile.name.split(".").pop();
        const path = `${authUid ?? userId}/${Date.now()}.${fileExt}`;
        const { bytes } = await readPickedFile(selectedFile.uri);
        const { error: uploadError } = await supabase.storage
          .from("receipts")
          .upload(path, bytes, {
            contentType: selectedFile.mimeType || "application/octet-stream",
            upsert: true,
          });
        if (uploadError) {
          console.error("Receipt upload error:", uploadError);
        } else {
          receiptUrl = path;
        }
      }

      const payload = {
        user_id: userId,
        category,
        description: description.trim(),
        amount,
        miles: isMileage && milesInput ? parseFloat(milesInput) : null,
        expense_date: toISODate(expenseDate),
        receipt_url: receiptUrl,
        notes: notes.trim() || null,
      };

      if (editingId) {
        const { error } = await supabase
          .from("guard_expenses")
          .update(payload)
          .eq("id", editingId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("guard_expenses").insert(payload);
        if (error) throw error;
      }

      safeHaptic("success");
      setShowModal(false);
      resetForm();
      await loadExpenses(userId);
    } catch (error: any) {
      safeHaptic("error");
      Alert.alert("Error", error.message || "Failed to save expense");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (e: Expense) => {
    Alert.alert("Delete expense", `Delete "${e.description}"?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          if (!supabase) return;
          await supabase.from("guard_expenses").delete().eq("id", e.id);
          if (userId) await loadExpenses(userId);
        },
      },
    ]);
  };

  const handleViewReceipt = async (receipt: string) => {
    if (!supabase) return;
    // Legacy rows may hold a full URL; new rows hold a private object path.
    if (/^https?:\/\//.test(receipt)) {
      Linking.openURL(receipt);
      return;
    }
    const { data, error } = await supabase.storage
      .from("receipts")
      .createSignedUrl(receipt, 60);
    if (error || !data?.signedUrl) {
      Alert.alert("Couldn't open receipt", "Please try again.");
      return;
    }
    Linking.openURL(data.signedUrl);
  };

  const formatDate = (dateStr: string) =>
    new Date(dateStr).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });

  // --- Export ---------------------------------------------------------------
  const escapeCsv = (s: string) => `"${(s ?? "").replace(/"/g, '""')}"`;
  const escapeHtml = (s: string) =>
    (s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] as string);

  const handleExport = () => {
    if (expenses.length === 0) {
      Alert.alert("Nothing to export", "Add some expenses first.");
      return;
    }
    safeHaptic("light");
    Alert.alert("Export expenses", "Share a copy with yourself or your accountant.", [
      { text: "PDF summary", onPress: exportPdf },
      { text: "CSV (spreadsheet)", onPress: exportCsv },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  const exportCsv = async () => {
    try {
      setExporting(true);
      const rows = [...expenses].sort((a, b) => (a.expense_date < b.expense_date ? 1 : -1));
      const header = "Date,Category,Description,Miles,Amount (GBP),Notes";
      const lines = rows.map((e) =>
        [
          e.expense_date,
          categoryInfo(e.category).label,
          escapeCsv(e.description),
          e.miles ?? "",
          (e.amount / 100).toFixed(2),
          escapeCsv(e.notes ?? ""),
        ].join(","),
      );
      const total = rows.reduce((s, e) => s + e.amount, 0);
      lines.push(`,,,,${(total / 100).toFixed(2)},TOTAL`);
      const csv = [header, ...lines].join("\n");

      const file = new File(Paths.cache, `shield-expenses-${Date.now()}.csv`);
      try {
        if (file.exists) file.delete();
      } catch {}
      file.create();
      file.write(csv);

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: "text/csv",
          dialogTitle: "Export expenses",
          UTI: "public.comma-separated-values-text",
        });
      }
    } catch (e: any) {
      Alert.alert("Export failed", e.message ?? "Could not export.");
    } finally {
      setExporting(false);
    }
  };

  const exportPdf = async () => {
    try {
      setExporting(true);
      const rows = [...expenses].sort((a, b) => (a.expense_date < b.expense_date ? 1 : -1));
      const total = rows.reduce((s, e) => s + e.amount, 0);
      const rowsHtml = rows
        .map(
          (e) => `
        <tr>
          <td>${formatDate(e.expense_date)}</td>
          <td>${escapeHtml(categoryInfo(e.category).label)}</td>
          <td>${escapeHtml(e.description)}</td>
          <td class="r">${e.miles ? `${e.miles} mi` : ""}</td>
          <td class="r">${formatCurrency(e.amount)}</td>
        </tr>`,
        )
        .join("");
      const html = `
        <html><head><meta charset="utf-8" />
        <style>
          body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: #111; padding: 24px; }
          h1 { font-size: 20px; margin: 0 0 4px; }
          .sub { color: #666; font-size: 12px; margin-bottom: 20px; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th, td { text-align: left; padding: 8px 6px; border-bottom: 1px solid #eee; }
          th { color: #666; text-transform: uppercase; font-size: 10px; letter-spacing: 0.5px; }
          .r { text-align: right; }
          tfoot td { font-weight: 700; border-top: 2px solid #111; border-bottom: none; }
        </style></head>
        <body>
          <h1>Shield — Expense summary</h1>
          <div class="sub">Generated ${new Date().toLocaleDateString("en-GB")} · Tax year ${taxYearLabel(now)} · ${rows.length} item(s)</div>
          <table>
            <thead><tr><th>Date</th><th>Category</th><th>Description</th><th class="r">Miles</th><th class="r">Amount</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
            <tfoot><tr><td colspan="4" class="r">Total</td><td class="r">${formatCurrency(total)}</td></tr></tfoot>
          </table>
        </body></html>`;

      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: "application/pdf",
          dialogTitle: "Export expenses",
          UTI: "com.adobe.pdf",
        });
      }
    } catch (e: any) {
      Alert.alert("Export failed", e.message ?? "Could not export.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Expenses</Text>
        <TouchableOpacity style={styles.addBtn} onPress={openAdd}>
          <Text style={styles.addBtnText}>+ Add</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />
        }
      >
        {/* Summary */}
        <SlideInView delay={0}>
          <View style={styles.summaryCard}>
            <View style={styles.summaryTopRow}>
              <Text style={styles.summaryLabel}>Logged this tax year ({taxYearLabel(now)})</Text>
              <TouchableOpacity
                style={styles.exportBtn}
                onPress={handleExport}
                disabled={exporting}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                {exporting ? (
                  <ActivityIndicator size="small" color={colors.accent} />
                ) : (
                  <Text style={styles.exportBtnText}>⤓ Export</Text>
                )}
              </TouchableOpacity>
            </View>
            <Text style={styles.summaryTotal}>{formatCurrency(taxYearTotal)}</Text>
            <View style={styles.summaryRow}>
              <View style={styles.summaryItem}>
                <Text style={styles.summaryItemLabel}>This month</Text>
                <Text style={styles.summaryItemValue}>{formatCurrency(monthTotal)}</Text>
              </View>
              <View style={styles.summaryDivider} />
              <View style={styles.summaryItem}>
                <Text style={styles.summaryItemLabel}>Est. tax saved</Text>
                <Text style={[styles.summaryItemValue, { color: "#22c55e" }]}>
                  {formatCurrency(Math.round(taxYearTotal * BASIC_RATE))}
                </Text>
              </View>
            </View>
            <Text style={styles.summaryHint}>
              Expenses lower your taxable profit. Estimate shown at the 20% basic rate — not tax
              advice.
            </Text>
          </View>
        </SlideInView>

        {/* Category breakdown */}
        {byCategory.length > 0 && (
          <View style={styles.breakdownCard}>
            <Text style={styles.breakdownTitle}>By category</Text>
            {byCategory.map(([cat, total]) => {
              const info = categoryInfo(cat);
              const allTime = expenses.reduce((s, e) => s + e.amount, 0);
              const pct = allTime > 0 ? Math.round((total / allTime) * 100) : 0;
              return (
                <View key={cat} style={styles.breakdownRow}>
                  <Text style={styles.breakdownIcon}>{info.icon}</Text>
                  <Text style={styles.breakdownLabel}>{info.label}</Text>
                  <Text style={styles.breakdownPct}>{pct}%</Text>
                  <Text style={styles.breakdownAmount}>{formatCurrency(total)}</Text>
                </View>
              );
            })}
          </View>
        )}

        {/* List */}
        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={colors.accent} />
          </View>
        ) : expenses.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyIcon}>🧾</Text>
            <Text style={styles.emptyTitle}>No expenses yet</Text>
            <Text style={styles.emptyText}>
              Log travel, SIA licence, uniform and more. Every expense you track could cut your tax
              bill at year end.
            </Text>
            <TouchableOpacity style={styles.emptyBtn} onPress={openAdd}>
              <Text style={styles.emptyBtnText}>Add your first expense</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.list}>
            {expenses.map((e, index) => {
              const info = categoryInfo(e.category);
              return (
                <SlideInView key={e.id} delay={index * 40}>
                  <TouchableOpacity
                    style={styles.expenseCard}
                    onPress={() => openEdit(e)}
                    onLongPress={() => handleDelete(e)}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.expenseIcon}>{info.icon}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.expenseDesc} numberOfLines={1}>
                        {e.description}
                      </Text>
                      <Text style={styles.expenseMeta}>
                        {info.label} · {formatDate(e.expense_date)}
                        {e.miles ? ` · ${e.miles} mi` : ""}
                        {e.receipt_url ? " · 🧾" : ""}
                      </Text>
                    </View>
                    <Text style={styles.expenseAmount}>{formatCurrency(e.amount)}</Text>
                  </TouchableOpacity>
                </SlideInView>
              );
            })}
            <Text style={styles.listHint}>Tap to edit · long-press to delete</Text>
          </View>
        )}

        <View style={{ height: insets.bottom + 20 }} />
      </ScrollView>

      {/* Add / Edit modal */}
      <Modal visible={showModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { paddingBottom: insets.bottom + spacing.lg }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingId ? "Edit expense" : "Add expense"}</Text>
              <TouchableOpacity
                onPress={() => {
                  setShowModal(false);
                  resetForm();
                }}
              >
                <Text style={styles.modalClose}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
              {/* Category */}
              <Text style={styles.inputLabel}>Category</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
                {CATEGORIES.map((c) => (
                  <TouchableOpacity
                    key={c.value}
                    style={[styles.chip, category === c.value && styles.chipActive]}
                    onPress={() => {
                      safeHaptic("selection");
                      setCategory(c.value);
                    }}
                  >
                    <Text style={styles.chipIcon}>{c.icon}</Text>
                    <Text style={[styles.chipText, category === c.value && styles.chipTextActive]}>
                      {c.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              {!!categoryInfo(category).hint && (
                <Text style={styles.categoryHint}>{categoryInfo(category).hint}</Text>
              )}

              {/* Amount OR mileage */}
              {isMileage ? (
                <>
                  <Text style={styles.inputLabel}>Miles driven</Text>
                  <TextInput
                    style={styles.input}
                    value={milesInput}
                    onChangeText={setMilesInput}
                    placeholder="e.g. 24"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                  />
                  <Text style={styles.mileageCalc}>
                    {computedMileagePence > 0
                      ? `${formatCurrency(computedMileagePence)} at 45p/mile`
                      : "Claimed at HMRC's 45p per mile"}
                  </Text>
                </>
              ) : (
                <>
                  <Text style={styles.inputLabel}>Amount (£)</Text>
                  <TextInput
                    style={styles.input}
                    value={amountPounds}
                    onChangeText={setAmountPounds}
                    placeholder="e.g. 12.50"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                  />
                </>
              )}

              {/* Description */}
              <Text style={styles.inputLabel}>Description</Text>
              <TextInput
                style={styles.input}
                value={description}
                onChangeText={setDescription}
                placeholder={isMileage ? "e.g. Drive to O2 Arena shift" : "e.g. SIA licence renewal"}
                placeholderTextColor={colors.textMuted}
              />

                      {/* Date */}
                      <Text style={styles.inputLabel}>Date</Text>
                      <TouchableOpacity
                        style={styles.input}
                        onPress={() => {
                          safeHaptic("light");
                          setShowDatePicker((v) => !v);
                        }}
                      >
                        <Text style={styles.dateValue}>
                          {expenseDate.toLocaleDateString("en-GB", {
                            weekday: "short",
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </Text>
                      </TouchableOpacity>
                      {showDatePicker && (
                        <DateTimePicker
                          value={expenseDate}
                          mode="date"
                          display={Platform.OS === "ios" ? "inline" : "default"}
                          maximumDate={new Date()}
                          themeVariant="dark"
                          onChange={(_, d) => {
                            if (Platform.OS !== "ios") setShowDatePicker(false);
                            if (d) setExpenseDate(d);
                          }}
                        />
                      )}

              {/* Receipt */}
              <Text style={styles.inputLabel}>Receipt (optional)</Text>
              <TouchableOpacity style={styles.receiptBtn} onPress={handlePickReceipt}>
                <Text style={styles.receiptBtnText}>
                  {selectedFile
                    ? `📄 ${selectedFile.name}`
                    : existingReceiptUrl
                      ? "🧾 Receipt attached · tap to replace"
                      : "📎 Attach a photo or PDF"}
                </Text>
              </TouchableOpacity>
              {existingReceiptUrl && !selectedFile && (
                <TouchableOpacity onPress={() => handleViewReceipt(existingReceiptUrl)}>
                  <Text style={styles.viewReceiptText}>View receipt</Text>
                </TouchableOpacity>
              )}

              {/* Notes */}
              <Text style={styles.inputLabel}>Notes (optional)</Text>
              <TextInput
                style={[styles.input, styles.notesInput]}
                value={notes}
                onChangeText={setNotes}
                placeholder="Anything worth remembering"
                placeholderTextColor={colors.textMuted}
                multiline
              />
            </ScrollView>

            <TouchableOpacity
              style={[styles.submitBtn, saving && styles.submitBtnDisabled]}
              onPress={handleSave}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator size="small" color={colors.text} />
              ) : (
                <Text style={styles.submitBtnText}>
                  {editingId ? "Save changes" : "Add expense"}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backBtn: { padding: spacing.sm },
  backText: { ...typography.body, color: colors.accent },
  title: { ...typography.title, color: colors.text },
  addBtn: {
    backgroundColor: colors.accent,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  addBtnText: { ...typography.caption, color: colors.text, fontWeight: "600" },
  content: { flex: 1, padding: spacing.lg },

  summaryCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  summaryTopRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  summaryLabel: { ...typography.caption, color: colors.textMuted, flex: 1 },
  exportBtn: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.accent + "55",
    marginLeft: spacing.sm,
  },
  exportBtnText: { ...typography.caption, color: colors.accent, fontWeight: "700" },
  summaryTotal: {
    color: colors.text,
    fontSize: 34,
    lineHeight: 44,
    fontWeight: "700",
    letterSpacing: -0.5,
    marginTop: spacing.xs,
    marginBottom: spacing.md,
  },
  summaryRow: { flexDirection: "row", alignItems: "center" },
  summaryItem: { flex: 1 },
  summaryItemLabel: { ...typography.caption, color: colors.textMuted },
  summaryItemValue: { ...typography.body, color: colors.text, fontWeight: "700", marginTop: 2 },
  summaryDivider: { width: 1, height: 32, backgroundColor: colors.border, marginHorizontal: spacing.md },
  summaryHint: { ...typography.caption, color: colors.textMuted, marginTop: spacing.md, lineHeight: 18 },

  breakdownCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  breakdownTitle: { ...typography.caption, color: colors.textMuted, marginBottom: spacing.md, textTransform: "uppercase", letterSpacing: 0.5 },
  breakdownRow: { flexDirection: "row", alignItems: "center", marginBottom: spacing.sm, gap: spacing.sm },
  breakdownIcon: { fontSize: 18, width: 24 },
  breakdownLabel: { ...typography.body, color: colors.text, flex: 1 },
  breakdownPct: { ...typography.caption, color: colors.textMuted, width: 44, textAlign: "right" },
  breakdownAmount: { ...typography.body, color: colors.text, fontWeight: "600", width: 84, textAlign: "right" },

  loadingBox: { padding: spacing.xl, alignItems: "center" },
  emptyBox: {
    alignItems: "center",
    padding: spacing.xl,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyIcon: { fontSize: 48, marginBottom: spacing.md },
  emptyTitle: { ...typography.title, color: colors.text, marginBottom: spacing.sm },
  emptyText: { ...typography.body, color: colors.textMuted, textAlign: "center", marginBottom: spacing.lg, lineHeight: 20 },
  emptyBtn: { backgroundColor: colors.accent, paddingVertical: spacing.md, paddingHorizontal: spacing.xl, borderRadius: radius.md },
  emptyBtnText: { ...typography.body, color: colors.text, fontWeight: "600" },

  list: { gap: spacing.sm },
  expenseCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  expenseIcon: { fontSize: 24 },
  expenseDesc: { ...typography.body, color: colors.text, fontWeight: "600" },
  expenseMeta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  expenseAmount: { ...typography.body, color: colors.text, fontWeight: "700" },
  listHint: { ...typography.caption, color: colors.textMuted, textAlign: "center", marginTop: spacing.md, fontStyle: "italic" },

  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.85)", justifyContent: "flex-end" },
  modalContent: {
    backgroundColor: "#12151c",
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderTopWidth: 1,
    borderColor: colors.border,
    maxHeight: "92%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalTitle: { ...typography.title, color: colors.text },
  modalClose: { fontSize: 24, color: colors.textMuted },
  modalBody: { paddingHorizontal: spacing.lg },
  inputLabel: {
    ...typography.caption,
    color: colors.textMuted,
    marginBottom: spacing.sm,
    marginTop: spacing.md,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  chipScroll: { marginBottom: spacing.xs },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.full,
    marginRight: spacing.sm,
  },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipIcon: { fontSize: 14 },
  chipText: { ...typography.caption, color: colors.textMuted },
  chipTextActive: { color: colors.text, fontWeight: "600" },
  categoryHint: { ...typography.caption, color: colors.textMuted, marginTop: spacing.xs },
  input: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    ...typography.body,
    color: colors.text,
  },
  notesInput: { minHeight: 72, textAlignVertical: "top" },
  dateValue: { ...typography.body, color: colors.text },
  mileageCalc: { ...typography.caption, color: colors.accent, marginTop: spacing.sm, fontWeight: "600" },
  receiptBtn: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: "dashed",
    borderRadius: radius.md,
    padding: spacing.lg,
    alignItems: "center",
  },
  receiptBtnText: { ...typography.body, color: colors.textMuted },
  viewReceiptText: { ...typography.caption, color: colors.accent, fontWeight: "600", marginTop: spacing.sm },
  submitBtn: {
    backgroundColor: colors.accent,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    alignItems: "center",
  },
  submitBtnDisabled: { opacity: 0.5 },
  submitBtnText: { ...typography.body, color: colors.text, fontWeight: "600" },
});
