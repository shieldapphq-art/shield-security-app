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
  QuoteLineItemsEditor,
  type QuoteLineForm,
} from "./FinanceForm";
import { useAgencyId } from "../../hooks/useAgencyId";
import { AGENCY_BILLING, backOr } from "../../lib/navigation";
import { spacing, colors, typography } from "../../theme";
import {
  addDays,
  coerceFloatField,
  coerceIntField,
  fetchQuoteById,
  fetchQuotesFull,
  isoDate,
  nextQuoteNumber,
  saveQuote,
  staffLineTotal,
  type QuoteLineItem,
} from "../../lib/agency/quotesInvoices";

export function QuoteFormScreen({ quoteId }: { quoteId?: string }) {
  const insets = useSafeAreaInsets();
  const { agencyId } = useAgencyId();
  const [loading, setLoading] = useState(Boolean(quoteId));
  const [saving, setSaving] = useState(false);
  const [quoteNumber, setQuoteNumber] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientReference, setClientReference] = useState("");
  const [clientAddress, setClientAddress] = useState("");
  const [eventName, setEventName] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [eventLocation, setEventLocation] = useState("");
  const [validUntil, setValidUntil] = useState(isoDate(addDays(new Date(), 30)));
  const [notes, setNotes] = useState("");
  const [lineItems, setLineItems] = useState<QuoteLineForm[]>([
    { id: "1", description: "Security staffing", quantity: 2, hours: 8, rate: 15 },
  ]);
  const [venueRequested, setVenueRequested] = useState(false);

  useEffect(() => {
    if (!agencyId) return;
    (async () => {
      try {
        if (quoteId) {
          const quote = await fetchQuoteById(quoteId);
          if (!quote) {
            Alert.alert("Not found", "This quote could not be loaded.");
            backOr(AGENCY_BILLING);
            return;
          }
          setQuoteNumber(quote.quoteNumber);
          setClientName(quote.clientName);
          setClientEmail(quote.clientEmail);
          setClientReference(quote.clientReference);
          setClientAddress(quote.clientAddress);
          setEventName(quote.eventName);
          setEventDate(quote.eventDate);
          setEventLocation(quote.eventLocation);
          setValidUntil(quote.validUntil || isoDate(addDays(new Date(), 30)));
          setNotes(quote.notes);
          setVenueRequested(Boolean(quote.requestedByVenue));
          setLineItems(
            quote.lineItems.length > 0
              ? quote.lineItems.map((item) => ({
                  id: item.id,
                  description: item.description,
                  quantity: item.quantity,
                  hours: item.hours,
                  rate: item.rate,
                }))
              : [{ id: "1", description: "", quantity: 1, hours: 8, rate: 15 }],
          );
        } else {
          const existing = await fetchQuotesFull();
          setQuoteNumber(nextQuoteNumber(existing));
        }
      } catch (e) {
        Alert.alert("Couldn't load", e instanceof Error ? e.message : "Please try again.");
      } finally {
        setLoading(false);
      }
    })();
  }, [agencyId, quoteId]);

  const save = useCallback(async () => {
    if (!agencyId) return;
    if (!clientName.trim()) {
      Alert.alert("Client required", "Enter the client or venue name.");
      return;
    }

    const normalizedLines: QuoteLineItem[] = lineItems.map((item, index) => ({
      id: item.id || String(index + 1),
      description: item.description.trim(),
      quantity: coerceIntField(item.quantity, 1),
      hours: coerceIntField(item.hours, 1),
      rate: coerceFloatField(item.rate, 15),
    }));

    setSaving(true);
    try {
      await saveQuote(agencyId, {
        id: quoteId,
        quoteNumber,
        clientName: clientName.trim(),
        clientEmail: clientEmail.trim(),
        clientReference: clientReference.trim(),
        clientAddress: clientAddress.trim(),
        eventName: eventName.trim(),
        eventDate,
        eventLocation: eventLocation.trim(),
        lineItems: normalizedLines,
        notes: notes.trim(),
        validUntil,
        status: "draft",
      });
      Alert.alert("Saved", `${quoteNumber} saved as a draft.`, [
        { text: "OK", onPress: () => router.replace(AGENCY_BILLING) },
      ]);
    } catch (e) {
      Alert.alert("Couldn't save", e instanceof Error ? e.message : "Please try again.");
    } finally {
      setSaving(false);
    }
  }, [
    agencyId,
    quoteId,
    quoteNumber,
    clientName,
    clientEmail,
    clientReference,
    clientAddress,
    eventName,
    eventDate,
    eventLocation,
    lineItems,
    notes,
    validUntil,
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
          eyebrow={quoteId ? "Edit quote" : "New quote"}
          title={quoteNumber || "Quote"}
          subtitle="Staff × hours × rate. Saved as a draft you can mark sent from the list."
        />

        <ScrollView
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 100 }}
          keyboardShouldPersistTaps="handled"
        >
          {venueRequested ? (
            <AgencySurface accent style={styles.banner}>
              <Text style={styles.bannerText}>Venue requested this quote — fill in line items and save.</Text>
            </AgencySurface>
          ) : null}

          <FormSection title="Client">
            <FormField label="Client name *" value={clientName} onChangeText={setClientName} placeholder="Venue or company" />
            <FormField label="Email" value={clientEmail} onChangeText={setClientEmail} placeholder="accounts@venue.com" keyboardType="email-address" />
            <FormField label="Reference / PO" value={clientReference} onChangeText={setClientReference} placeholder="Optional" />
            <FormField label="Address" value={clientAddress} onChangeText={setClientAddress} placeholder="Billing address" multiline />
          </FormSection>

          <FormSection title="Event">
            <FormField label="Event name" value={eventName} onChangeText={setEventName} placeholder="e.g. Summer festival" />
            <FormField label="Event date" value={eventDate} onChangeText={setEventDate} placeholder="YYYY-MM-DD" />
            <FormField label="Location" value={eventLocation} onChangeText={setEventLocation} placeholder="Site or address" />
            <FormField label="Valid until" value={validUntil} onChangeText={setValidUntil} placeholder="YYYY-MM-DD" />
          </FormSection>

          <FormSection title="Line items">
            <QuoteLineItemsEditor items={lineItems} onChange={setLineItems} lineTotal={staffLineTotal} />
          </FormSection>

          <FormSection title="Notes">
            <FormField label="Notes for client" value={notes} onChangeText={setNotes} placeholder="Payment terms, scope, etc." multiline />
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
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.glassBorder,
    backgroundColor: "rgba(8,10,15,0.92)",
  },
});
