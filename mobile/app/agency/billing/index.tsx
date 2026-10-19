import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, typography, spacing, radius } from "../../../theme";
import { AGENCY_SETTINGS, backOr } from "../../../lib/navigation";
import {
  AgencyEmptyState,
  AgencyPrimaryButton,
  AgencySegmentTabs,
  AgencyStackHeader,
  AgencyStackShell,
  AgencySurface,
} from "../../../components/agency/AgencyChrome";
import {
  fetchAgencyInvoices,
  fetchAgencyQuotes,
  formatDate,
  formatGBP,
  updateAgencyInvoiceStatus,
  updateAgencyQuoteStatus,
  type AgencyInvoice,
  type AgencyQuote,
} from "../../../lib/agency";

type Tab = "invoices" | "quotes";

const INVOICE_STATUS: Record<string, { label: string; color: string; bg: string }> = {
  draft: { label: "Draft", color: colors.textMuted, bg: colors.surfaceElevated },
  sent: { label: "Sent", color: colors.accent, bg: colors.accentSoft },
  paid: { label: "Paid", color: colors.success, bg: colors.successSoft },
  overdue: { label: "Overdue", color: colors.errorLight, bg: colors.errorSoft },
};

const QUOTE_STATUS: Record<string, { label: string; color: string; bg: string }> = {
  draft: { label: "Draft", color: colors.textMuted, bg: colors.surfaceElevated },
  sent: { label: "Sent", color: colors.accent, bg: colors.accentSoft },
  accepted: { label: "Accepted", color: colors.success, bg: colors.successSoft },
  rejected: { label: "Rejected", color: colors.errorLight, bg: colors.errorSoft },
  expired: { label: "Expired", color: colors.textMuted, bg: colors.surfaceElevated },
};

export default function AgencyBillingScreen() {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>("invoices");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [invoices, setInvoices] = useState<AgencyInvoice[]>([]);
  const [quotes, setQuotes] = useState<AgencyQuote[]>([]);

  const load = useCallback(async () => {
    const [inv, q] = await Promise.all([fetchAgencyInvoices(), fetchAgencyQuotes()]);
    setInvoices(inv);
    setQuotes(q);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const markInvoiceSent = (inv: AgencyInvoice) => {
    Alert.alert("Mark as sent?", `${inv.invoiceNumber} will be marked sent to ${inv.clientName}.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Mark sent",
        onPress: async () => {
          setBusyId(inv.id);
          try {
            await updateAgencyInvoiceStatus(inv.id, "sent");
            await load();
          } catch (e) {
            Alert.alert("Couldn't update", e instanceof Error ? e.message : "Please try again.");
          } finally {
            setBusyId(null);
          }
        },
      },
    ]);
  };

  const markInvoicePaid = (inv: AgencyInvoice) => {
    Alert.alert("Mark as paid?", `${inv.invoiceNumber} — ${formatGBP(inv.total)}`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Mark paid",
        onPress: async () => {
          setBusyId(inv.id);
          try {
            await updateAgencyInvoiceStatus(inv.id, "paid");
            await load();
          } catch (e) {
            Alert.alert("Couldn't update", e instanceof Error ? e.message : "Please try again.");
          } finally {
            setBusyId(null);
          }
        },
      },
    ]);
  };

  const markQuoteSent = (q: AgencyQuote) => {
    Alert.alert("Mark quote sent?", `${q.quoteNumber} for ${q.clientName}`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Mark sent",
        onPress: async () => {
          setBusyId(q.id);
          try {
            await updateAgencyQuoteStatus(q.id, "sent");
            await load();
          } catch (e) {
            Alert.alert("Couldn't update", e instanceof Error ? e.message : "Please try again.");
          } finally {
            setBusyId(null);
          }
        },
      },
    ]);
  };

  return (
    <AgencyStackShell>
      <AgencyStackHeader
        backLabel="Settings"
        onBack={() => backOr(AGENCY_SETTINGS)}
        eyebrow="Finance"
        title="Quotes & invoices"
        subtitle="Create, edit, and track quotes and invoices from your phone."
        action={
          <AgencyPrimaryButton
            label={tab === "invoices" ? "+ Invoice" : "+ Quote"}
            onPress={() =>
              router.push(
                (tab === "invoices" ? "/agency/billing/invoice/new" : "/agency/billing/quote/new") as never,
              )
            }
            compact
          />
        }
      />

      <AgencySegmentTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "invoices", label: `Invoices (${invoices.length})` },
          { key: "quotes", label: `Quotes (${quotes.length})` },
        ]}
      />

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 48 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        >
          {tab === "invoices" &&
            (invoices.length === 0 ? (
              <AgencyEmptyState
                title="No invoices yet"
                body="Raise an invoice for a client in under a minute."
                actionLabel="Create invoice"
                onAction={() => router.push("/agency/billing/invoice/new" as never)}
              />
            ) : (
              invoices.map((inv) => {
                const st = INVOICE_STATUS[inv.status] ?? INVOICE_STATUS.draft;
                return (
                  <AgencySurface
                    key={inv.id}
                    style={styles.card}
                    onPress={() => router.push(`/agency/billing/invoice/${inv.id}` as never)}
                  >
                    <View style={styles.cardTop}>
                      <Text style={styles.cardTitle}>{inv.invoiceNumber}</Text>
                      <View style={[styles.badge, { backgroundColor: st.bg }]}>
                        <Text style={[styles.badgeText, { color: st.color }]}>{st.label}</Text>
                      </View>
                    </View>
                    <Text style={styles.cardMeta}>{inv.clientName}</Text>
                    <Text style={styles.cardAmount}>{formatGBP(inv.total)}</Text>
                    <Text style={styles.cardDates}>
                      Issued {formatDate(inv.issueDate)} · Due {formatDate(inv.dueDate)}
                    </Text>
                    {inv.requestedByVenue ? <Text style={styles.venueTag}>Venue requested</Text> : null}
                    <View style={styles.actions}>
                      {inv.status === "draft" ? (
                        <ActionBtn
                          label="Mark sent"
                          busy={busyId === inv.id}
                          onPress={() => markInvoiceSent(inv)}
                        />
                      ) : null}
                      {inv.status === "sent" || inv.status === "overdue" ? (
                        <ActionBtn
                          label="Mark paid"
                          busy={busyId === inv.id}
                          onPress={() => markInvoicePaid(inv)}
                          primary
                        />
                      ) : null}
                      {inv.bookingId ? (
                        <TouchableOpacity onPress={() => router.push(`/agency/booking/${inv.bookingId}`)}>
                          <Text style={styles.link}>Booking</Text>
                        </TouchableOpacity>
                      ) : null}
                      <Text style={styles.editHint}>Tap card to edit</Text>
                    </View>
                  </AgencySurface>
                );
              })
            ))}

          {tab === "quotes" &&
            (quotes.length === 0 ? (
              <AgencyEmptyState
                title="No quotes yet"
                body="Build a quote while you're on site with a client."
                actionLabel="Create quote"
                onAction={() => router.push("/agency/billing/quote/new" as never)}
              />
            ) : (
              quotes.map((q) => {
                const st = QUOTE_STATUS[q.status] ?? QUOTE_STATUS.draft;
                return (
                  <AgencySurface
                    key={q.id}
                    style={styles.card}
                    onPress={() => router.push(`/agency/billing/quote/${q.id}` as never)}
                  >
                    <View style={styles.cardTop}>
                      <Text style={styles.cardTitle}>{q.quoteNumber}</Text>
                      <View style={[styles.badge, { backgroundColor: st.bg }]}>
                        <Text style={[styles.badgeText, { color: st.color }]}>{st.label}</Text>
                      </View>
                    </View>
                    <Text style={styles.cardMeta}>{q.clientName}</Text>
                    {q.eventName ? <Text style={styles.cardSub}>{q.eventName}</Text> : null}
                    {q.lineTotal > 0 ? <Text style={styles.cardAmount}>{formatGBP(q.lineTotal)}</Text> : null}
                    {q.validUntil ? <Text style={styles.cardDates}>Valid until {formatDate(q.validUntil)}</Text> : null}
                    {q.requestedByVenue ? <Text style={styles.venueTag}>Venue requested</Text> : null}
                    <View style={styles.actions}>
                      {q.status === "draft" ? (
                        <ActionBtn label="Mark sent" busy={busyId === q.id} onPress={() => markQuoteSent(q)} />
                      ) : null}
                      {q.bookingId ? (
                        <TouchableOpacity onPress={() => router.push(`/agency/booking/${q.bookingId}`)}>
                          <Text style={styles.link}>Booking</Text>
                        </TouchableOpacity>
                      ) : null}
                      <Text style={styles.editHint}>Tap card to edit</Text>
                    </View>
                  </AgencySurface>
                );
              })
            ))}
        </ScrollView>
      )}
    </AgencyStackShell>
  );
}

function ActionBtn({
  label,
  onPress,
  busy,
  primary,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  primary?: boolean;
}) {
  if (primary) {
    return <AgencyPrimaryButton label={busy ? "…" : label} onPress={onPress} compact />;
  }
  return (
    <TouchableOpacity
      style={[styles.actionBtn, busy && { opacity: 0.5 }]}
      onPress={onPress}
      disabled={busy}
    >
      <Text style={styles.actionBtnText}>{busy ? "…" : label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80 },
  link: { ...typography.label, color: colors.accent },
  card: { marginBottom: spacing.sm },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  cardTitle: { ...typography.titleCard, color: colors.text, flex: 1 },
  cardMeta: { ...typography.body, color: colors.text, marginTop: 4, fontWeight: "600" },
  cardSub: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  cardAmount: { ...typography.title, color: colors.accent, marginTop: spacing.sm },
  cardDates: { ...typography.caption, color: colors.textMuted, marginTop: 4 },
  venueTag: { ...typography.caption, color: colors.warning, marginTop: spacing.xs, fontWeight: "600" },
  badge: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.full },
  badgeText: { ...typography.captionMuted, fontWeight: "700" },
  actions: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.sm, flexWrap: "wrap" },
  actionBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.surfaceElevated,
  },
  actionBtnText: { ...typography.caption, color: colors.textMuted, fontWeight: "700" },
  editHint: { ...typography.captionMuted, color: colors.textMuted, marginLeft: "auto" },
});
