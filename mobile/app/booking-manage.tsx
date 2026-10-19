import { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  RefreshControl,
  Alert,
  ActivityIndicator,
  Image,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { colors, typography, spacing, radius } from "../theme";
import { supabase } from "../lib/supabase";
import { getProfileIdAndRole, getVenueId } from "../lib/auth";
import { safeHaptic } from "../lib/haptics";
import { SlideInView } from "../components/ui/AnimatedComponents";
import { getPricingBreakdown } from "../lib/pricing";
import { fetchApi } from "../lib/api";
import { roleLabel } from "../lib/roles";

interface Booking {
  id: string;
  venue_id?: string;
  event_name?: string;
  event_date?: string;
  shift_date: string;
  start_time: string;
  end_time: string;
  status: string;
  notes: string;
  brief_notes?: string;
  estimated_total?: number | null;
  payment_status?: string | null;
  site_latitude?: number | null;
  site_longitude?: number | null;
  check_in_method?: "geofence" | "selfie" | null;
  staff_requirements?: unknown;
}

type ShiftCheckIn = {
  id: string;
  status: string;
  role: string | null;
  actual_start: string | null;
  check_in_selfie_path: string | null;
  check_in_selfie_review_status: "pending" | "confirmed" | "rejected" | null;
  guardName: string | null;
  selfieUrl?: string | null;
};

/** Human label for booking.status — attendance is confirmed on shifts, not here. */
function bookingStatusLabel(status: string): string {
  switch ((status || "").toLowerCase()) {
    case "pending":
      return "Open";
    case "confirmed":
    case "in_progress":
      return "Live";
    case "completed":
      return "Ended";
    case "cancelled":
      return "Cancelled";
    default:
      return status ? status.charAt(0).toUpperCase() + status.slice(1) : "Open";
  }
}

function formatStaffRates(booking: Booking): string {
  const breakdown = getPricingBreakdown({
    start_time: booking.start_time,
    end_time: booking.end_time,
    staff_requirements: booking.staff_requirements,
    estimated_total: booking.estimated_total,
  });
  if (breakdown.roles.length === 0) {
    if (booking.estimated_total != null && Number(booking.estimated_total) > 0) {
      return `Est. £${Number(booking.estimated_total).toFixed(2)} total`;
    }
    return "—";
  }
  if (breakdown.roles.length === 1) {
    const r = breakdown.roles[0];
    return `£${r.rateGBP.toFixed(0)}/hr · ${r.label}`;
  }
  const rates = breakdown.roles.map((r) => r.rateGBP);
  const min = Math.min(...rates);
  const max = Math.max(...rates);
  if (min === max) return `£${min.toFixed(0)}/hr`;
  return `£${min.toFixed(0)}–£${max.toFixed(0)}/hr`;
}

function formatRoleLines(booking: Booking): string[] {
  const breakdown = getPricingBreakdown({
    start_time: booking.start_time,
    end_time: booking.end_time,
    staff_requirements: booking.staff_requirements,
  });
  return breakdown.roles.map(
    (r) => `${r.count}× ${r.label} @ £${r.rateGBP.toFixed(0)}/hr`,
  );
}

interface Readiness {
  totalShifts: number;
  filledShifts: number;
  paidUpfront: boolean;
  siteReady: boolean;
}

function ReadinessRow({
  done,
  info,
  label,
  detail,
  actionLabel,
  onAction,
  last,
}: {
  done: boolean;
  info?: boolean;
  label: string;
  detail: string;
  actionLabel?: string;
  onAction?: () => void;
  last?: boolean;
}) {
  const tone = done ? colors.success : info ? colors.textMuted : colors.warningLight;
  const mark = done ? "✓" : info ? "•" : "!";
  return (
    <View style={[readinessStyles.row, last && { borderBottomWidth: 0 }]}>
      <View style={[readinessStyles.badge, { backgroundColor: tone + "22" }]}>
        <Text style={[readinessStyles.badgeText, { color: tone }]}>{mark}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <View style={readinessStyles.labelRow}>
          <Text style={readinessStyles.label}>{label}</Text>
          {actionLabel && onAction ? (
            <TouchableOpacity onPress={onAction} hitSlop={8}>
              <Text style={readinessStyles.action}>{actionLabel} →</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <Text style={readinessStyles.detail}>{detail}</Text>
      </View>
    </View>
  );
}

const readinessStyles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  badge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  badgeText: { fontSize: 13, fontWeight: "800" },
  labelRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  label: { ...typography.body, color: colors.text, fontWeight: "600", flexShrink: 1 },
  action: { ...typography.caption, color: colors.accent, fontWeight: "700" },
  detail: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
});

export default function BookingManageScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const bookingId = params.id as string;
  
  const [booking, setBooking] = useState<Booking | null>(null);
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [checkIns, setCheckIns] = useState<ShiftCheckIn[]>([]);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [role, setRole] = useState<string>("");
  const [canEdit, setCanEdit] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  
  // Edit form — date/time/notes/check-in only (staff rates live on shifts)
  const [editForm, setEditForm] = useState({
    shift_date: "",
    start_time: "",
    end_time: "",
    notes: "",
    check_in_method: "geofence" as "geofence" | "selfie",
  });

  useEffect(() => {
    loadBooking();
  }, [bookingId]);

  const loadBooking = async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const result = await getProfileIdAndRole(supabase, user.id);
        setRole(result?.role || "");
        if (result?.role === "venue" && result.profileId) {
          const myVenueId = await getVenueId(supabase, result.profileId);
          if (myVenueId) {
            const { data: ownerRow } = await supabase
              .from("bookings")
              .select("id, venue_id")
              .eq("id", bookingId)
              .single();
            setCanEdit(!!ownerRow && ownerRow.venue_id === myVenueId);
          } else {
            setCanEdit(false);
          }
        } else {
          setCanEdit(false);
        }
      }

      if (bookingId) {
        const { data } = await supabase
          .from("bookings")
          .select("*")
          .eq("id", bookingId)
          .single();

        if (data) {
          setBooking(data);
          setEditForm({
            shift_date: data.event_date || data.shift_date || "",
            start_time: data.start_time || "",
            end_time: data.end_time || "",
            notes: data.brief_notes || data.notes || "",
            check_in_method:
              data.check_in_method === "selfie" ? "selfie" : "geofence",
          });

          // Readiness + check-in selfies for this booking.
          const { data: shiftRows } = await supabase
            .from("shifts")
            .select(
              "id, personnel_id, status, role, actual_start, check_in_selfie_path, check_in_selfie_review_status, personnel:personnel_id(display_name)",
            )
            .eq("booking_id", bookingId);
          const shifts = (shiftRows ?? []) as unknown as {
            id: string;
            personnel_id: string | null;
            status: string;
            role: string | null;
            actual_start: string | null;
            check_in_selfie_path: string | null;
            check_in_selfie_review_status:
              | "pending"
              | "confirmed"
              | "rejected"
              | null;
            personnel: { display_name: string | null } | null;
          }[];
          const filled = shifts.filter(
            (s) =>
              s.personnel_id &&
              ["accepted", "checked_in", "checked_out"].includes(
                (s.status || "").toLowerCase(),
              ),
          ).length;
          const pay = (data.payment_status || "unpaid").toLowerCase();
          setReadiness({
            totalShifts: shifts.length,
            filledShifts: filled,
            paidUpfront: pay === "paid" || pay === "authorized",
            siteReady: data.site_latitude != null && data.site_longitude != null,
          });

          const withSelfie = shifts.filter((s) => !!s.check_in_selfie_path);
          if (withSelfie.length === 0) {
            setCheckIns([]);
          } else {
          let token: string | null = null;
          if (withSelfie.length > 0) {
            const { data: sess } = await supabase.auth.getSession();
            token = sess.session?.access_token ?? null;
          }
          const checkInRows: ShiftCheckIn[] = await Promise.all(
            withSelfie.map(async (s) => {
              let selfieUrl: string | null = null;
              if (token) {
                try {
                  const res = await fetchApi(
                    `/api/shifts/checkin-selfie/review?shift_id=${encodeURIComponent(s.id)}`,
                    { headers: { Authorization: `Bearer ${token}` } },
                  );
                  if (res.ok) {
                    const body = await res.json();
                    selfieUrl = (body?.url as string) || null;
                  }
                } catch {
                  /* ignore signed URL failure */
                }
              }
              return {
                id: s.id,
                status: s.status,
                role: s.role,
                actual_start: s.actual_start,
                check_in_selfie_path: s.check_in_selfie_path,
                check_in_selfie_review_status: s.check_in_selfie_review_status,
                guardName: s.personnel?.display_name ?? null,
                selfieUrl,
              };
            }),
          );
          setCheckIns(checkInRows);
          }
        }
      }
    } catch (error) {
      console.error("Error loading booking:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!booking || !supabase || !canEdit) return;
    
    setSaving(true);
    try {
      const { error } = await supabase
        .from("bookings")
        .update({
          event_date: editForm.shift_date,
          start_time: editForm.start_time,
          end_time: editForm.end_time,
          brief_notes: editForm.notes,
          check_in_method: editForm.check_in_method,
        })
        .eq("id", booking.id);

      if (error) throw error;

      safeHaptic("success");
      setIsEditing(false);
      loadBooking();
      Alert.alert("Success", "Booking updated successfully!");
    } catch (error) {
      console.error("Error saving booking:", error);
      safeHaptic("error");
      Alert.alert("Error", "Failed to update booking");
    } finally {
      setSaving(false);
    }
  };

  const handleCancelBooking = async () => {
    if (!booking || !canEdit) return;

    Alert.alert(
      "Cancel booking?",
      "This cancels the job and notifies any assigned guards. You can’t undo this.",
      [
        { text: "Keep booking", style: "cancel" },
        {
          text: "Cancel booking",
          style: "destructive",
          onPress: async () => {
            if (!supabase) return;
            try {
              const { error } = await supabase
                .from("bookings")
                .update({ status: "cancelled" })
                .eq("id", booking.id);

              if (error) throw error;

              // Best-effort: cancel open shifts so they drop off guard boards.
              await supabase
                .from("shifts")
                .update({ status: "cancelled" })
                .eq("booking_id", booking.id)
                .in("status", ["pending", "accepted", "offered"]);

              safeHaptic("success");
              loadBooking();
              Alert.alert("Cancelled", "This booking has been cancelled.");
            } catch (error) {
              console.error("Error cancelling booking:", error);
              safeHaptic("error");
              Alert.alert("Error", "Failed to cancel booking");
            }
          },
        },
      ],
    );
  };

  const handleSelfieReview = async (
    shiftId: string,
    decision: "confirm" | "reject",
  ) => {
    if (!supabase || !canEdit) return;
    if (decision === "reject") {
      const ok = await new Promise<boolean>((resolve) => {
        Alert.alert(
          "Reject selfie?",
          "The guard will be unchecked in and must take a new photo.",
          [
            { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
            { text: "Reject", style: "destructive", onPress: () => resolve(true) },
          ],
        );
      });
      if (!ok) return;
    }
    setReviewingId(shiftId);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) {
        Alert.alert("Error", "Please log in again");
        return;
      }
      const res = await fetchApi("/api/shifts/checkin-selfie/review", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ shift_id: shiftId, decision }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        Alert.alert("Error", body.error || "Could not update review");
        return;
      }
      safeHaptic("success");
      await loadBooking();
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Review failed");
    } finally {
      setReviewingId(null);
    }
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return "N/A";
    return new Date(dateStr).toLocaleDateString("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  };

  const formatTime = (timeStr: string) => {
    if (!timeStr) return "N/A";
    return timeStr.slice(0, 5);
  };

  const formatCheckInAt = (iso: string | null) => {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getStatusColor = (status: string) => {
    switch ((status || "").toLowerCase()) {
      case "confirmed":
      case "in_progress":
        return "#10B981";
      case "pending":
        return "#F59E0B";
      case "cancelled":
        return "#EF4444";
      case "completed":
        return "#3B82F6";
      default:
        return colors.textMuted;
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.centered, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!booking) {
    return (
      <View style={[styles.container, styles.centered, { paddingTop: insets.top }]}>
        <Text style={styles.errorText}>Booking not found</Text>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backButtonText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const canCancel = !["cancelled", "completed"].includes(
    (booking.status || "").toLowerCase(),
  );
  const guardsNeeded = readiness?.totalShifts ?? 0;
  const guardsFilled = readiness?.filledShifts ?? 0;
  const rateLines = formatRoleLines(booking);
  const rateSummary = formatStaffRates(booking);
  const estimatedTotal =
    booking.estimated_total != null && Number(booking.estimated_total) > 0
      ? `£${Number(booking.estimated_total).toFixed(2)}`
      : null;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Booking Details</Text>
        {!isEditing && booking.status === "pending" && canEdit && (
          <TouchableOpacity onPress={() => setIsEditing(true)} style={styles.editBtn}>
            <Text style={styles.editText}>Edit</Text>
          </TouchableOpacity>
        )}
        {isEditing && (
          <TouchableOpacity onPress={() => setIsEditing(false)} style={styles.editBtn}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {/* Status Badge */}
        <SlideInView delay={0}>
          <View style={styles.statusContainer}>
            <View style={[styles.statusBadge, { backgroundColor: getStatusColor(booking.status) + "20" }]}>
              <View style={[styles.statusDot, { backgroundColor: getStatusColor(booking.status) }]} />
              <Text style={[styles.statusText, { color: getStatusColor(booking.status) }]}>
                {bookingStatusLabel(booking.status)}
              </Text>
            </View>
          </View>
        </SlideInView>

        {/* Booking Details Card */}
        <SlideInView delay={100}>
          <View style={styles.card}>
            {isEditing ? (
              // Edit Mode
              <>
                <View style={styles.field}>
                  <Text style={styles.label}>Date</Text>
                  <TextInput
                    style={styles.input}
                    value={editForm.shift_date}
                    onChangeText={(text) => setEditForm((prev) => ({ ...prev, shift_date: text }))}
                    placeholder="2024-12-31"
                    placeholderTextColor={colors.textMuted}
                  />
                </View>

                <View style={styles.row}>
                  <View style={[styles.field, { flex: 1 }]}>
                    <Text style={styles.label}>Start Time</Text>
                    <TextInput
                      style={styles.input}
                      value={editForm.start_time}
                      onChangeText={(text) => setEditForm((prev) => ({ ...prev, start_time: text }))}
                      placeholder="21:00"
                      placeholderTextColor={colors.textMuted}
                    />
                  </View>
                  <View style={[styles.field, { flex: 1 }]}>
                    <Text style={styles.label}>End Time</Text>
                    <TextInput
                      style={styles.input}
                      value={editForm.end_time}
                      onChangeText={(text) => setEditForm((prev) => ({ ...prev, end_time: text }))}
                      placeholder="03:00"
                      placeholderTextColor={colors.textMuted}
                    />
                  </View>
                </View>

                <View style={styles.field}>
                  <Text style={styles.label}>How should guards check in?</Text>
                  <View style={styles.methodRow}>
                    <TouchableOpacity
                      style={[
                        styles.methodCard,
                        editForm.check_in_method === "geofence" && styles.methodCardActive,
                      ]}
                      onPress={() =>
                        setEditForm((prev) => ({ ...prev, check_in_method: "geofence" }))
                      }
                    >
                      <Text style={styles.methodTitle}>Geofence / GPS</Text>
                      <Text style={styles.methodCaption}>Check in at the site pin</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.methodCard,
                        editForm.check_in_method === "selfie" && styles.methodCardActive,
                      ]}
                      onPress={() =>
                        setEditForm((prev) => ({ ...prev, check_in_method: "selfie" }))
                      }
                    >
                      <Text style={styles.methodTitle}>Camera selfie</Text>
                      <Text style={styles.methodCaption}>You confirm the photo</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.field}>
                  <Text style={styles.label}>Notes</Text>
                  <TextInput
                    style={[styles.input, styles.textArea]}
                    value={editForm.notes}
                    onChangeText={(text) => setEditForm((prev) => ({ ...prev, notes: text }))}
                    placeholder="Any special requirements..."
                    placeholderTextColor={colors.textMuted}
                    multiline
                    numberOfLines={3}
                    textAlignVertical="top"
                  />
                </View>

                <TouchableOpacity
                  style={styles.saveButton}
                  onPress={handleSave}
                  disabled={saving}
                >
                  {saving ? (
                    <ActivityIndicator size="small" color={colors.text} />
                  ) : (
                    <Text style={styles.saveButtonText}>Save Changes</Text>
                  )}
                </TouchableOpacity>
              </>
            ) : (
              // View Mode
              <>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>📅 Date</Text>
                  <Text style={styles.detailValue}>{formatDate(booking.event_date || booking.shift_date)}</Text>
                </View>

                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>⏰ Time</Text>
                  <Text style={styles.detailValue}>
                    {formatTime(booking.start_time)} - {formatTime(booking.end_time)}
                  </Text>
                </View>

                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>👥 Staff</Text>
                  <Text style={styles.detailValue}>
                    {guardsNeeded === 0
                      ? "None yet"
                      : `${guardsFilled} of ${guardsNeeded} filled`}
                  </Text>
                </View>

                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>💷 Rate</Text>
                  <View style={{ flex: 1, alignItems: "flex-end" }}>
                    {rateLines.length > 0 ? (
                      rateLines.map((line) => (
                        <Text key={line} style={styles.detailValue}>
                          {line}
                        </Text>
                      ))
                    ) : (
                      <Text style={styles.detailValue}>{rateSummary}</Text>
                    )}
                    {estimatedTotal ? (
                      <Text style={[styles.detailValue, { color: colors.textMuted, fontWeight: "500", marginTop: 2 }]}>
                        Est. total {estimatedTotal}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>📍 Check-in</Text>
                  <Text style={styles.detailValue}>
                    {(booking.check_in_method || "geofence") === "selfie"
                      ? "Camera selfie"
                      : "Geofence / GPS"}
                  </Text>
                </View>

                {(booking.notes || booking.brief_notes) && (
                  <View style={styles.notesContainer}>
                    <Text style={styles.notesLabel}>📝 Notes</Text>
                    <Text style={styles.notesText}>{booking.notes || booking.brief_notes}</Text>
                  </View>
                )}
              </>
            )}
          </View>
        </SlideInView>

        {/* Check-in selfies — photo + time sent */}
        {!isEditing && checkIns.length > 0 && (
          <SlideInView delay={120}>
            <View style={styles.card}>
              <Text style={styles.actionsTitle}>Check-in selfies</Text>
              {checkIns.map((ci) => {
                const when = formatCheckInAt(ci.actual_start);
                const review = ci.check_in_selfie_review_status;
                const reviewLabel =
                  review === "confirmed"
                    ? "Confirmed"
                    : review === "rejected"
                      ? "Rejected"
                      : review === "pending"
                        ? "Awaiting your review"
                        : null;
                return (
                  <View key={ci.id} style={styles.checkInCard}>
                    <View style={styles.checkInHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.checkInName}>
                          {ci.guardName || "Guard"}
                        </Text>
                        <Text style={styles.checkInMeta}>
                          {roleLabel(ci.role)}
                          {when ? ` · Checked in ${when}` : " · Selfie received"}
                        </Text>
                        {reviewLabel ? (
                          <Text
                            style={[
                              styles.checkInReview,
                              review === "confirmed" && { color: colors.success },
                              review === "rejected" && { color: colors.errorLight },
                              review === "pending" && { color: colors.warningLight },
                            ]}
                          >
                            {reviewLabel}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                    {ci.selfieUrl ? (
                      <Image
                        source={{ uri: ci.selfieUrl }}
                        style={styles.checkInImage}
                      />
                    ) : (
                      <Text style={styles.checkInMeta}>Loading photo…</Text>
                    )}
                    {canEdit && review === "pending" ? (
                      <View style={styles.checkInActions}>
                        <TouchableOpacity
                          style={[styles.checkInBtn, styles.checkInConfirm]}
                          disabled={reviewingId === ci.id}
                          onPress={() => handleSelfieReview(ci.id, "confirm")}
                        >
                          {reviewingId === ci.id ? (
                            <ActivityIndicator size="small" color={colors.textInverse} />
                          ) : (
                            <Text style={styles.checkInBtnText}>Confirm</Text>
                          )}
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.checkInBtn, styles.checkInReject]}
                          disabled={reviewingId === ci.id}
                          onPress={() => handleSelfieReview(ci.id, "reject")}
                        >
                          <Text
                            style={[styles.checkInBtnText, { color: colors.errorLight }]}
                          >
                            Reject
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </SlideInView>
        )}

        {/* Readiness checklist */}
        {!isEditing && readiness && booking.status !== "cancelled" && (
          <SlideInView delay={150}>
            <View style={styles.card}>
              <Text style={styles.actionsTitle}>Booking readiness</Text>
              <ReadinessRow
                done={readiness.paidUpfront}
                info={!readiness.paidUpfront}
                label={readiness.paidUpfront ? "Payment secured" : "Billed on weekly invoice"}
                detail={
                  readiness.paidUpfront
                    ? "Card authorised or paid."
                    : "No card charge now — collected via Direct Debit."
                }
              />
              <ReadinessRow
                done={readiness.totalShifts > 0 && readiness.filledShifts >= readiness.totalShifts}
                label={
                  readiness.totalShifts === 0
                    ? "Add staff to this booking"
                    : `Staff booked (${readiness.filledShifts}/${readiness.totalShifts})`
                }
                detail={
                  readiness.totalShifts === 0
                    ? "No roles on this booking yet."
                    : readiness.filledShifts >= readiness.totalShifts
                      ? "Every role is covered."
                      : `${readiness.totalShifts - readiness.filledShifts} still to fill.`
                }
                actionLabel={
                  readiness.totalShifts > 0 && readiness.filledShifts >= readiness.totalShifts
                    ? undefined
                    : "Find staff"
                }
                onAction={() => router.push("/venue/find-staff")}
              />
              <ReadinessRow
                done={readiness.siteReady}
                label={readiness.siteReady ? "Check-in location set" : "Set the check-in location"}
                detail={
                  readiness.siteReady
                    ? "Map pin ready for guard check-ins."
                    : "Guards need a map pin to check in on arrival."
                }
                last
              />
            </View>
          </SlideInView>
        )}

        {/* Action Buttons — attendance is confirmed on Live (selfie / hours), not here */}
        {!isEditing && canEdit && canCancel && (
          <SlideInView delay={200}>
            <View style={styles.actionsCard}>
              <Text style={styles.actionsTitle}>Actions</Text>
              <TouchableOpacity
                style={[styles.actionButton, styles.cancelButton]}
                onPress={handleCancelBooking}
              >
                <Text style={styles.actionButtonText}>✕ Cancel Booking</Text>
              </TouchableOpacity>
            </View>
          </SlideInView>
        )}
        {!isEditing && !canEdit && (
          <SlideInView delay={200}>
            <View style={styles.actionsCard}>
              <Text style={styles.actionsTitle}>Read-only</Text>
              <Text style={styles.notesText}>
                Only the venue that created this booking can cancel it.
              </Text>
            </View>
          </SlideInView>
        )}

        <View style={{ height: spacing.xl * 2 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centered: {
    justifyContent: "center",
    alignItems: "center",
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
  backBtn: {
    padding: spacing.sm,
  },
  backText: {
    ...typography.body,
    color: colors.accent,
  },
  title: {
    ...typography.title,
    color: colors.text,
  },
  editBtn: {
    padding: spacing.sm,
  },
  editText: {
    ...typography.body,
    color: colors.accent,
    fontWeight: "600",
  },
  cancelText: {
    ...typography.body,
    color: colors.textMuted,
  },
  content: {
    flex: 1,
    padding: spacing.lg,
  },
  errorText: {
    ...typography.body,
    color: colors.textMuted,
    marginBottom: spacing.lg,
  },
  backButton: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.accent,
    borderRadius: radius.md,
  },
  backButtonText: {
    ...typography.body,
    color: colors.text,
    fontWeight: "600",
  },
  statusContainer: {
    alignItems: "center",
    marginBottom: spacing.lg,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    gap: spacing.sm,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    ...typography.body,
    fontWeight: "600",
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
  },
  field: {
    marginBottom: spacing.md,
  },
  label: {
    ...typography.caption,
    color: colors.textMuted,
    marginBottom: spacing.xs,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  input: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    ...typography.body,
    color: colors.text,
  },
  textArea: {
    minHeight: 80,
    textAlignVertical: "top",
  },
  row: {
    flexDirection: "row",
    gap: spacing.md,
  },
  saveButton: {
    backgroundColor: colors.accent,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    alignItems: "center",
    marginTop: spacing.md,
  },
  saveButtonText: {
    ...typography.body,
    color: colors.text,
    fontWeight: "600",
  },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  detailLabel: {
    ...typography.body,
    color: colors.textMuted,
  },
  detailValue: {
    ...typography.body,
    color: colors.text,
    fontWeight: "600",
  },
  notesContainer: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
  },
  notesLabel: {
    ...typography.caption,
    color: colors.textMuted,
    marginBottom: spacing.xs,
  },
  notesText: {
    ...typography.body,
    color: colors.textSecondary,
    lineHeight: 22,
  },
  checkInCard: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  checkInHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: spacing.sm,
  },
  checkInName: {
    ...typography.titleCard,
    color: colors.text,
  },
  checkInMeta: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
  checkInReview: {
    ...typography.caption,
    fontWeight: "700",
    marginTop: 4,
  },
  checkInImage: {
    width: "100%",
    height: 220,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceElevated,
  },
  checkInActions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  checkInBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    minHeight: 40,
  },
  checkInConfirm: { backgroundColor: colors.success },
  checkInReject: {
    backgroundColor: colors.errorSoft,
    borderWidth: 1,
    borderColor: colors.error,
  },
  checkInBtnText: {
    ...typography.label,
    color: colors.textInverse,
    fontWeight: "700",
  },
  methodRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  methodCard: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.surfaceElevated ?? colors.surface,
  },
  methodCardActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  methodTitle: {
    ...typography.label,
    color: colors.text,
    fontWeight: "700",
  },
  methodCaption: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 4,
  },
  actionsCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionsTitle: {
    ...typography.title,
    color: colors.text,
    fontSize: 16,
    marginBottom: spacing.md,
  },
  actionButton: {
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    alignItems: "center",
    marginBottom: spacing.sm,
  },
  confirmButton: {
    backgroundColor: "#10B981",
  },
  cancelButton: {
    backgroundColor: "#EF4444",
  },
  completeButton: {
    backgroundColor: "#3B82F6",
  },
  deleteButton: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "#EF4444",
    marginTop: spacing.md,
  },
  actionButtonText: {
    ...typography.body,
    color: colors.text,
    fontWeight: "600",
  },
  deleteButtonText: {
    ...typography.body,
    color: "#EF4444",
    fontWeight: "600",
  },
});
