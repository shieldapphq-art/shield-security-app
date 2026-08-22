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
import { colors, typography, spacing, radius } from "../../theme";
import { AGENCY_SETTINGS, backOr } from "../../lib/navigation";
import {
  fetchAgencyInvoices,
  fetchAgencyQuotes,
  formatDate,
  formatGBP,
  updateAgencyInvoiceStatus,
  updateAgencyQuoteStatus,
  type AgencyInvoice,
  type AgencyQuote,
} from "../../lib/agency";

type Tab = "invoices" | "quotes";

const INVOICE_STATUS: Record<string, { label: string; color: string; bg: string }> = {
  draft: { label: "Draft", color: colors.textMuted, bg: colors.surface },
  sent: { label: "Sent", color: colors.accent, bg: colors.accentSoft },
  paid: { label: "Paid", color: colors.success, bg: colors.successSoft },
  overdue: { label: "Overdue", color: colors.errorLight, bg: colors.errorSoft },
};

const QUOTE_STATUS: Record<string, { label: string; color: string; bg: string }> = {
  draft: { label: "Draft", color: colors.textMuted, bg: colors.surface },
  sent: { label: "Sent", color: colors.accent, bg: colors.accentSoft },
  accepted: { label: "Accepted", color: colors.success, bg: colors.successSoft },
  rejected: { label: "Rejected", color: colors.errorLight, bg: colors.errorSoft },
  expired: { label: "Expired", color: colors.textMuted, bg: colors.surface },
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
    <View style={styles.container}>
      <View style={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.lg }}>
        <TouchableOpacity onPress={() => backOr(AGENCY_SETTINGS)} style={styles.back}>
          <Text style={styles.link}>← Settings</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Quotes & invoices</Text>
        <Text style={styles.sub}>View status and mark documents sent or paid. Create and export on web.</Text>
      </View>

      <View style={styles.tabs}>
        {(
          [
            ["invoices", `Invoices (${invoices.length})`],
            ["quotes", `Quotes (${quotes.length})`],
          ] as const
        ).map(([id, label]) => (
          <TouchableOpacity key={id} style={[styles.tab, tab === id && styles.tabActive]} onPress={() => setTab(id)}>
            <Text style={[styles.tabText, tab === id && styles.tabTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: 48 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        >
          {tab === "invoices" &&
            (invoices.length === 0 ? (
              <Empty text="No invoices yet. Create them from the web agency dashboard." />
            ) : (
              invoices.map((inv) => {
                const st = INVOICE_STATUS[inv.status] ?? INVOICE_STATUS.draft;
                return (
                  <View key={inv.id} style={styles.card}>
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
                        <ActionBtn label="Mark sent" busy={busyId === inv.id} onPress={() => markInvoiceSent(inv)} />
                      ) : null}
                      {inv.status === "sent" || inv.status === "overdue" ? (
                        <ActionBtn label="Mark paid" busy={busyId === inv.id} onPress={() => markInvoicePaid(inv)} primary />
                      ) : null}
                      {inv.bookingId ? (
                        <TouchableOpacity onPress={() => router.push(`/agency/booking/${inv.bookingId}`)}>
                          <Text style={styles.link}>Booking</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                );
              })
            ))}

          {tab === "quotes" &&
            (quotes.length === 0 ? (
              <Empty text="No quotes yet. Build quotes on the web agency dashboard." />
            ) : (
              quotes.map((q) => {
                const st = QUOTE_STATUS[q.status] ?? QUOTE_STATUS.draft;
                return (
                  <View key={q.id} style={styles.card}>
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
                    </View>
                  </View>
                );
              })
            ))}
        </ScrollView>
      )}
    </View>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <View style={styles.emptyCard}>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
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
  return (
    <TouchableOpacity
      style={[styles.actionBtn, primary && styles.actionBtnPrimary, busy && { opacity: 0.5 }]}
      onPress={onPress}
      disabled={busy}
    >
      <Text style={[styles.actionBtnText, primary && styles.actionBtnTextPrimary]}>{busy ? "…" : label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  back: { paddingVertical: spacing.sm, alignSelf: "flex-start" },
  link: { ...typography.label, color: colors.accent },
  title: { ...typography.display, color: colors.text, marginTop: spacing.sm },
  sub: { ...typography.bodySmall, color: colors.textMuted, marginTop: 4 },
  tabs: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, marginTop: spacing.md },
  tab: { paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: radius.full, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  tabActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  tabText: { ...typography.caption, color: colors.textMuted, fontWeight: "600" },
  tabTextActive: { color: colors.textInverse },
  emptyCard: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.xl },
  emptyText: { ...typography.bodySmall, color: colors.textMuted, textAlign: "center" },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.md, marginBottom: spacing.sm },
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
  actionBtn: { paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border },
  actionBtnPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
  actionBtnText: { ...typography.caption, color: colors.textMuted, fontWeight: "700" },
  actionBtnTextPrimary: { color: colors.textInverse },
});
