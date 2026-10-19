import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AgencyPrimaryButton,
  AgencyStackHeader,
  AgencyStackShell,
  AgencySurface,
} from "./AgencyChrome";
import {
  FormField,
  FormSection,
  InvoiceLineItemsEditor,
  type InvoiceLineForm,
} from "./FinanceForm";
import { useAgencyId } from "../../hooks/useAgencyId";
import { AGENCY_BILLING, backOr } from "../../lib/navigation";
import { spacing, colors, typography, radius } from "../../theme";
import {
  addDays,
  billableQuotesForInvoice,
  coerceFloatField,
  fetchInvoiceById,
  fetchInvoicesFull,
  fetchQuoteById,
  fetchQuotesFull,
  invoiceLineTotal,
  invoiceTotals,
  isoDate,
  nextInvoiceNumber,
  quoteToInvoiceLines,
  saveInvoice,
  type InvoiceLineItem,
  type Quote,
} from "../../lib/agency/quotesInvoices";

export function InvoiceFormScreen({
  invoiceId,
  fromQuoteId,
}: {
  invoiceId?: string;
  fromQuoteId?: string;
}) {
  const insets = useSafeAreaInsets();
  const { agencyId } = useAgencyId();
  const [loading, setLoading] = useState(Boolean(invoiceId || fromQuoteId));
  const [saving, setSaving] = useState(false);
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [quoteId, setQuoteId] = useState<string | null>(fromQuoteId ?? null);
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientReference, setClientReference] = useState("");
  const [clientAddress, setClientAddress] = useState("");
  const [issueDate, setIssueDate] = useState(isoDate(new Date()));
  const [dueDate, setDueDate] = useState(isoDate(addDays(new Date(), 14)));
  const [notes, setNotes] = useState("");
  const [lineItems, setLineItems] = useState<InvoiceLineForm[]>([
    { id: "1", description: "Security services", date: isoDate(new Date()), staffName: "", hours: 8, rate: 15 },
  ]);
  const [importableQuotes, setImportableQuotes] = useState<Quote[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [venueRequested, setVenueRequested] = useState(false);

  const applyQuote = useCallback((quote: Quote) => {
    setQuoteId(quote.id);
    setClientName(quote.clientName);
    setClientEmail(quote.clientEmail);
    setClientReference(quote.clientReference);
    setClientAddress(quote.clientAddress);
    setNotes(quote.notes);
    if (quote.eventDate) setIssueDate(quote.eventDate);
    const lines = quoteToInvoiceLines(quote);
    setLineItems(
      lines.map((item) => ({
        id: item.id,
        description: item.description,
        date: item.date,
        staffName: item.staffName,
        hours: item.hours,
        rate: item.rate,
      })),
    );
    setPickerOpen(false);
  }, []);

  useEffect(() => {
    if (!agencyId) return;
    (async () => {
      try {
        const [quotes, invoices] = await Promise.all([fetchQuotesFull(), fetchInvoicesFull()]);
        setImportableQuotes(billableQuotesForInvoice(quotes, invoices));

        if (invoiceId) {
          const invoice = await fetchInvoiceById(invoiceId);
          if (!invoice) {
            Alert.alert("Not found", "This invoice could not be loaded.");
            backOr(AGENCY_BILLING);
            return;
          }
          setInvoiceNumber(invoice.invoiceNumber);
          setQuoteId(invoice.quoteId);
          setClientName(invoice.clientName);
          setClientEmail(invoice.clientEmail);
          setClientReference(invoice.clientReference);
          setClientAddress(invoice.clientAddress);
          setIssueDate(invoice.issueDate || isoDate(new Date()));
          setDueDate(invoice.dueDate || isoDate(addDays(new Date(), 14)));
          setNotes(invoice.notes ?? "");
          setVenueRequested(Boolean(invoice.requestedByVenue));
          setLineItems(
            invoice.lineItems.length > 0
              ? invoice.lineItems.map((item) => ({
                  id: item.id,
                  description: item.description,
                  date: item.date,
                  staffName: item.staffName,
                  hours: item.hours,
                  rate: item.rate,
                }))
              : [{ id: "1", description: "", date: isoDate(new Date()), staffName: "", hours: 8, rate: 15 }],
          );
        } else {
          setInvoiceNumber(nextInvoiceNumber(invoices));
          if (fromQuoteId) {
            const quote = await fetchQuoteById(fromQuoteId);
            if (quote) applyQuote(quote);
          }
        }
      } catch (e) {
        Alert.alert("Couldn't load", e instanceof Error ? e.message : "Please try again.");
      } finally {
        setLoading(false);
      }
    })();
  }, [agencyId, invoiceId, fromQuoteId, applyQuote]);

  const save = useCallback(async () => {
    if (!agencyId) return;
    if (!clientName.trim()) {
      Alert.alert("Client required", "Enter the client or venue name.");
      return;
    }

    const normalizedLines: InvoiceLineItem[] = lineItems.map((item, index) => ({
      id: item.id || String(index + 1),
      description: item.description.trim(),
      date: item.date.trim(),
      staffName: item.staffName.trim(),
      hours: coerceFloatField(item.hours, 1),
      rate: coerceFloatField(item.rate, 15),
    }));

    const totals = invoiceTotals(normalizedLines, 20);

    setSaving(true);
    try {
      await saveInvoice(agencyId, {
        id: invoiceId,
        invoiceNumber,
        quoteId,
        clientName: clientName.trim(),
        clientEmail: clientEmail.trim(),
        clientReference: clientReference.trim(),
        clientAddress: clientAddress.trim(),
        lineItems: normalizedLines,
        subtotal: totals.subtotal,
        vatRate: totals.vatRate,
        vat: totals.vat,
        total: totals.total,
        status: "draft",
        source: quoteId ? "quote" : "manual",
        issueDate,
        dueDate,
        notes: notes.trim(),
      });
      Alert.alert("Saved", `${invoiceNumber} saved as a draft.`, [
        { text: "OK", onPress: () => router.replace(AGENCY_BILLING) },
      ]);
    } catch (e) {
      Alert.alert("Couldn't save", e instanceof Error ? e.message : "Please try again.");
    } finally {
      setSaving(false);
    }
  }, [
    agencyId,
    invoiceId,
    invoiceNumber,
    quoteId,
    clientName,
    clientEmail,
    clientReference,
    clientAddress,
    lineItems,
    issueDate,
    dueDate,
    notes,
  ]);

  if (loading) {
    return (
      <AgencyStackShell>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      </AgencyStackShell>
    );
  }

  return (
    <AgencyStackShell>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <AgencyStackHeader
          backLabel="Billing"
          onBack={() => backOr(AGENCY_BILLING)}
          eyebrow={invoiceId ? "Edit invoice" : "New invoice"}
          title={invoiceNumber || "Invoice"}
          subtitle="VAT at 20%. Saved as a draft you can mark sent or paid from the list."
        />

        <ScrollView
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 100 }}
          keyboardShouldPersistTaps="handled"
        >
          {venueRequested ? (
            <AgencySurface accent style={styles.banner}>
              <Text style={styles.bannerText}>Venue requested this invoice — check lines and save.</Text>
            </AgencySurface>
          ) : null}

          {!invoiceId && importableQuotes.length > 0 ? (
            <View style={styles.importBlock}>
              <TouchableOpacity style={styles.importBtn} onPress={() => setPickerOpen((o) => !o)}>
                <Text style={styles.importBtnText}>
                  {quoteId ? "Change quote import" : "Import from quote"} ▾
                </Text>
              </TouchableOpacity>
              {pickerOpen ? (
                <View style={styles.importList}>
                  {importableQuotes.map((q) => (
                    <TouchableOpacity key={q.id} style={styles.importRow} onPress={() => applyQuote(q)}>
                      <Text style={styles.importTitle}>{q.quoteNumber} · {q.clientName}</Text>
                      {q.eventName ? <Text style={styles.importSub}>{q.eventName}</Text> : null}
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          <FormSection title="Client">
            <FormField label="Client name *" value={clientName} onChangeText={setClientName} placeholder="Venue or company" />
            <FormField label="Email" value={clientEmail} onChangeText={setClientEmail} placeholder="accounts@venue.com" keyboardType="email-address" />
            <FormField label="Reference / PO" value={clientReference} onChangeText={setClientReference} placeholder="Optional" />
            <FormField label="Address" value={clientAddress} onChangeText={setClientAddress} placeholder="Billing address" multiline />
          </FormSection>

          <FormSection title="Dates">
            <FormField label="Issue date" value={issueDate} onChangeText={setIssueDate} placeholder="YYYY-MM-DD" />
            <FormField label="Due date" value={dueDate} onChangeText={setDueDate} placeholder="YYYY-MM-DD" />
          </FormSection>

          <FormSection title="Line items">
            <InvoiceLineItemsEditor items={lineItems} onChange={setLineItems} lineTotal={invoiceLineTotal} />
          </FormSection>

          <FormSection title="Notes">
            <FormField label="Notes" value={notes} onChangeText={setNotes} placeholder="Payment instructions, bank details, etc." multiline />
          </FormSection>
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
          <AgencyPrimaryButton label={saving ? "Saving…" : "Save draft"} onPress={() => !saving && save()} />
        </View>
      </KeyboardAvoidingView>
    </AgencyStackShell>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  banner: { marginBottom: spacing.md },
  bannerText: { ...typography.bodySmall, color: colors.textSecondary },
  importBlock: { marginBottom: spacing.lg },
  importBtn: {
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderActive,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
  },
  importBtnText: { ...typography.label, color: colors.accent, fontWeight: "700" },
  importList: {
    marginTop: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.surfaceElevated,
    overflow: "hidden",
  },
  importRow: {
    padding: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderMuted,
  },
  importTitle: { ...typography.body, color: colors.text, fontWeight: "600" },
  importSub: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.glassBorder,
    backgroundColor: "rgba(8,10,15,0.92)",
  },
});
