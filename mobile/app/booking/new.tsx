import { useState, useRef, useEffect, useCallback, type ReactNode } from "react";
import {
  ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
  Alert, Platform, Animated, Dimensions, ActivityIndicator,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as Haptics from "expo-haptics";
import { colors, typography, spacing, radius } from "../../theme";
import { supabase } from "../../lib/supabase";
import { getProfileIdAndRole, getVenueId } from "../../lib/auth";
import { toCanonicalStaffRequirements, MIN_HOURLY_RATE_GBP } from "../../lib/pricing";
import { fetchApi } from "../../lib/api";
import { shiftHours, withClockTime } from "../../lib/bookingWizard";
import { useAuthStore } from "../../stores";
import { isAccountApproved } from "../../lib/accountReview";
import { AccountReviewGate } from "../../components/AccountReviewGate";
import { useVenueBookingSite } from "../../components/venue/VenueBookingSiteSection";
import { useVenueId } from "../../hooks/useVenueId";
import { isValidPolygon } from "../../lib/geo/polygon";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

const ROLES = [
  { id: "door_supervisor", label: "Door Supervisor", icon: "🚪", defaultRate: 18 },
  { id: "security_guard", label: "Security Guard", icon: "🛡️", defaultRate: 16 },
  { id: "cctv_operator", label: "CCTV Operator", icon: "📹", defaultRate: 17 },
];

const ATTIRE_NONE = "";
const ATTIRE_CUSTOM = "__custom__";

const ATTIRE_OPTIONS = [
  { id: "smart_black", label: "Smart black uniform", note: "Black shirt/trousers, polished footwear, SIA displayed." },
  { id: "formal_suit", label: "Formal suit", note: "Suit and tie or business formal presentation." },
  { id: "venue_uniform", label: "Venue branded uniform", note: "Use venue-issued branded kit." },
  { id: "hi_vis", label: "Hi-vis / stewarding", note: "High-visibility jacket/vest for crowd control areas." },
  { id: "tactical_ppe", label: "Tactical / PPE", note: "Boots, utility belt, and role-appropriate PPE." },
  { id: "smart_casual", label: "Smart casual", note: "Clean smart-casual attire per venue policy." },
];

function resolveAttireLabel(attireId: string, customAttire: string): string {
  if (attireId === ATTIRE_CUSTOM) return customAttire.trim();
  if (!attireId) return "";
  return ATTIRE_OPTIONS.find((a) => a.id === attireId)?.label || "";
}

type RoleSelection = { roleId: string; count: number | ""; rate: number | "" };
type PersonnelItem = {
  id: string; display_name: string; shield_score: number | null;
  total_shifts: number | null; hourly_rate: number | null; city: string | null;
};

const STEPS = [
  { id: 1, title: "Event" },
  { id: 2, title: "Staff" },
  { id: 3, title: "Assign" },
  { id: 4, title: "Review" },
];

const MAX_BOOKING_DAYS = 31;

function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function eachLocalDate(start: Date, end: Date): Date[] {
  const dates: Date[] = [];
  const cur = startOfDay(start);
  const last = startOfDay(end);
  if (last < cur) last.setTime(cur.getTime());
  while (cur <= last && dates.length < MAX_BOOKING_DAYS) {
    dates.push(new Date(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}

function formatDateRange(start: Date, end: Date): string {
  const dates = eachLocalDate(start, end);
  const fmt = (d: Date) =>
    d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  if (dates.length <= 1) {
    return start.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  }
  return `${fmt(dates[0])} – ${fmt(dates[dates.length - 1])} (${dates.length} days)`;
}

function buildRotaLines(dates: Date[], startTime: Date, endTime: Date, hoursPerDay: number) {
  if (!dates.length || hoursPerDay <= 0) return [];
  const fmtTime = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const slot = `${fmtTime(startTime)}–${fmtTime(endTime)}`;
  return dates.map((day) => ({
    key: toISODate(day),
    label: `${day.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} · ${slot} (${hoursPerDay.toFixed(1)} hrs)`,
  }));
}

// ─── Progress ───
function ProgressIndicator({ currentStep }: { currentStep: number }) {
  return (
    <View style={s.progressContainer}>
      <View style={s.progressBar}>
        {STEPS.map((step, i) => {
          const active = step.id <= currentStep;
          const done = step.id < currentStep;
          return (
            <View key={step.id} style={s.progressStep}>
              <View style={[s.progressDot, active && s.progressDotActive, done && s.progressDotComplete]}>
                {done ? <Text style={s.progressCheck}>✓</Text> : <Text style={[s.progressNum, active && s.progressNumActive]}>{step.id}</Text>}
              </View>
              {i < STEPS.length - 1 && <View style={[s.progressLine, done && s.progressLineComplete]} />}
            </View>
          );
        })}
      </View>
      <View style={s.progressLabels}>
        {STEPS.map((step) => (
          <Text key={step.id} style={[s.progressLabel, step.id === currentStep && s.progressLabelActive]}>{step.title}</Text>
        ))}
      </View>
    </View>
  );
}

// ─── Step 1: Event ───
function EventStep({
  eventName, setEventName, eventDate, setEventDate, eventEndDate, setEventEndDate, startTime, setStartTime, endTime, setEndTime,
  siteSection,
}: {
  eventName: string; setEventName: (s: string) => void;
  eventDate: Date; setEventDate: (d: Date) => void;
  eventEndDate: Date; setEventEndDate: (d: Date) => void;
  startTime: Date; setStartTime: (d: Date) => void;
  endTime: Date; setEndTime: (d: Date) => void;
  siteSection?: ReactNode;
}) {
  const [showDate, setShowDate] = useState(false);
  const [showEndDate, setShowEndDate] = useState(false);
  const [showStart, setShowStart] = useState(false);
  const [showEnd, setShowEnd] = useState(false);
  const fmtDate = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const fmtTime = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  let hours = shiftHours(startTime, endTime);
  const dayCount = eachLocalDate(eventDate, eventEndDate).length;
  const bookingDays = eachLocalDate(eventDate, eventEndDate);
  const rotaLines = buildRotaLines(bookingDays, startTime, endTime, hours);
  const totalHoursPerGuard = hours * dayCount;

  return (
    <View style={s.stepContent}>
      <Text style={s.stepTitle}>Event details</Text>
      <Text style={s.stepSub}>Set which days need cover, then the daily shift times</Text>

      <Text style={s.label}>Event Name</Text>
      <TextInput style={s.field} value={eventName} onChangeText={setEventName} placeholder="e.g. Friday Night, VIP Launch" placeholderTextColor={colors.textMuted} />

      <Text style={[s.label, { marginTop: spacing.md }]}>Which days need cover?</Text>
      <Text style={{ ...typography.caption, color: colors.textMuted, marginBottom: spacing.sm }}>
        First and last calendar day. Each day in between gets the same shift — not one long shift split across days.
      </Text>

      <TouchableOpacity style={s.dateCard} onPress={() => { setShowDate(true); setShowEndDate(false); setShowStart(false); setShowEnd(false); }}>
        <View style={s.dateIcon}><Text style={{ fontSize: 20 }}>📅</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={s.dateLbl}>First day</Text>
          <Text style={s.dateVal}>{fmtDate(eventDate)}</Text>
        </View>
        <Text style={{ fontSize: 20, color: colors.textMuted }}>›</Text>
      </TouchableOpacity>
      {showDate && (
        <DateTimePicker value={eventDate} mode="date" display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={(_e, d) => {
            if (Platform.OS !== "ios") setShowDate(false);
            if (d) {
              setEventDate(d);
              if (startOfDay(eventEndDate) < startOfDay(d)) setEventEndDate(d);
            }
          }}
          minimumDate={new Date()} themeVariant="dark" />
      )}

      <TouchableOpacity style={s.dateCard} onPress={() => { setShowEndDate(true); setShowDate(false); setShowStart(false); setShowEnd(false); }}>
        <View style={s.dateIcon}><Text style={{ fontSize: 20 }}>📅</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={s.dateLbl}>Last day</Text>
          <Text style={s.dateVal}>{fmtDate(eventEndDate)}</Text>
        </View>
        <Text style={{ fontSize: 20, color: colors.textMuted }}>›</Text>
      </TouchableOpacity>
      {showEndDate && (
        <DateTimePicker value={eventEndDate} mode="date" display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={(_e, d) => {
            if (Platform.OS !== "ios") setShowEndDate(false);
            if (d) {
              setEventEndDate(d);
              if (startOfDay(d) < startOfDay(eventDate)) setEventDate(d);
            }
          }}
          minimumDate={eventDate} themeVariant="dark" />
      )}
      {dayCount === 1 && (
        <Text style={{ ...typography.caption, color: colors.textMuted, marginBottom: spacing.md }}>
          One-day booking — use the same date for both, or extend the last day for multiple days.
        </Text>
      )}

      <Text style={[s.label, { marginTop: spacing.sm }]}>Daily shift times</Text>
      <Text style={{ ...typography.caption, color: colors.textMuted, marginBottom: spacing.sm }}>
        Same clock times every day — e.g. 13:00–18:00 is five hours on each day, not five hours total.
      </Text>

      <View style={s.timeRow}>
        <TouchableOpacity style={[s.timeCard, { flex: 1 }]} onPress={() => { setShowStart(true); setShowEnd(false); setShowDate(false); setShowEndDate(false); }}>
          <Text style={s.timeLbl}>From</Text>
          <Text style={s.timeVal}>{fmtTime(startTime)}</Text>
        </TouchableOpacity>
        <Text style={{ color: colors.textMuted, fontSize: 18, marginHorizontal: spacing.sm }}>→</Text>
        <TouchableOpacity style={[s.timeCard, { flex: 1 }]} onPress={() => { setShowEnd(true); setShowStart(false); setShowDate(false); setShowEndDate(false); }}>
          <Text style={s.timeLbl}>Until</Text>
          <Text style={s.timeVal}>{fmtTime(endTime)}</Text>
        </TouchableOpacity>
      </View>
      {showStart && (
        <DateTimePicker value={startTime} mode="time" display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={(_e, d) => { if (Platform.OS !== "ios") setShowStart(false); if (d) setStartTime(withClockTime(d)); }}
          themeVariant="dark" />
      )}
      {showEnd && (
        <DateTimePicker value={endTime} mode="time" display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={(_e, d) => { if (Platform.OS !== "ios") setShowEnd(false); if (d) setEndTime(withClockTime(d)); }}
          themeVariant="dark" />
      )}

      {hours > 0 && (
        <View style={s.durationCard}>
          <Text style={{ fontSize: 16, marginRight: spacing.sm }}>⏱️</Text>
          <Text style={{ ...typography.body, color: colors.textMuted, flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: "600" }}>{hours.toFixed(1)} hrs per shift</Text>
            {dayCount > 1 ? (
              <Text>
                {" "}· {dayCount} shifts ·{" "}
                <Text style={{ color: colors.accent, fontWeight: "600" }}>{totalHoursPerGuard.toFixed(1)} hrs total per guard</Text>
              </Text>
            ) : null}
          </Text>
        </View>
      )}

      {rotaLines.length > 0 && hours > 0 && (
        <View style={s.rotaCard}>
          <Text style={s.rotaTitle}>Rota preview</Text>
          <Text style={s.rotaSub}>
            {dayCount === 1 ? "One shift will be posted:" : `${dayCount} separate shifts (one per day):`}
          </Text>
          {rotaLines.map((line) => (
            <Text key={line.key} style={s.rotaLine}>• {line.label}</Text>
          ))}
          {dayCount > 1 && (
            <Text style={s.rotaHint}>
              Guards can claim each day separately, or one guard can take multiple days if available.
            </Text>
          )}
        </View>
      )}

      {siteSection}
    </View>
  );
}

// ─── Step 2: Staff Requirements (multi-role) ───
function StaffStep({
  roles,
  setRoles,
  attireRequirement,
  setAttireRequirement,
  customAttire,
  setCustomAttire,
  notes,
  setNotes,
}: {
  roles: RoleSelection[];
  setRoles: (r: RoleSelection[]) => void;
  attireRequirement: string;
  setAttireRequirement: (v: string) => void;
  customAttire: string;
  setCustomAttire: (v: string) => void;
  notes: string;
  setNotes: (v: string) => void;
}) {
  const qty = (n: number | "") => (n === "" ? 0 : Number(n) || 0);
  const resolvedAttire = resolveAttireLabel(attireRequirement, customAttire);

  const addType = (roleId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const def = ROLES.find((r) => r.id === roleId);
    setRoles([...roles, { roleId, count: 1, rate: def?.defaultRate ?? 16 }]);
  };

  const updateRole = (index: number, field: "count" | "rate", value: number | "") => {
    setRoles(roles.map((r, i) => (i === index ? { ...r, [field]: value } : r)));
  };

  const removeAt = (index: number) => {
    if (roles.length <= 1) return;
    setRoles(roles.filter((_, i) => i !== index));
  };

  const attireChips = [
    { id: ATTIRE_NONE, label: "No specific dress code" },
    ...ATTIRE_OPTIONS.map((opt) => ({ id: opt.id, label: opt.label })),
    { id: ATTIRE_CUSTOM, label: "Other — write your own" },
  ];

  return (
    <View style={s.stepContent}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={s.stepTitle}>Staff Requirements</Text>
        <Text style={{ ...typography.caption, color: colors.textMuted }}>
          {roles.reduce((sum, r) => sum + qty(r.count), 0)} staff total
        </Text>
      </View>
      <Text style={s.stepSub}>
        Pick the types you need — Door Supervisor, Security Guard, or CCTV — and how many of each.
        Minimum £{MIN_HOURLY_RATE_GBP}/hr.
      </Text>

      <Text style={s.label}>Add a type</Text>
      <View style={s.roleChipRow}>
        {ROLES.map((role) => (
          <TouchableOpacity
            key={role.id}
            style={s.roleChip}
            onPress={() => addType(role.id)}
            activeOpacity={0.7}
          >
            <Text style={s.roleChipText}>+ {role.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {roles.map((sel, index) => {
        const def = ROLES.find((r) => r.id === sel.roleId);
        const canRemove = roles.length > 1;
        return (
          <View key={`${sel.roleId}-${index}`} style={s.roleConfigCard}>
            <View style={s.roleConfigHeader}>
              <Text style={{ fontSize: 18, marginRight: 8 }}>{def?.icon}</Text>
              <Text style={s.roleConfigTitle}>{def?.label}</Text>
              {canRemove && (
                <TouchableOpacity onPress={() => removeAt(index)} hitSlop={12}>
                  <Text style={{ color: colors.error, fontSize: 14, fontWeight: "700" }}>✕</Text>
                </TouchableOpacity>
              )}
            </View>
            <View style={s.roleConfigRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.roleConfigLabel}>Quantity</Text>
                <View style={s.counterRow}>
                  <TouchableOpacity
                    style={s.counterBtn}
                    onPress={() => updateRole(index, "count", Math.max(1, qty(sel.count) - 1))}
                  >
                    <Text style={s.counterBtnText}>−</Text>
                  </TouchableOpacity>
                  <TextInput
                    style={s.counterInput}
                    value={sel.count === "" ? "" : String(sel.count)}
                    keyboardType="number-pad"
                    onChangeText={(t) => {
                      if (t === "") {
                        updateRole(index, "count", "");
                        return;
                      }
                      const n = parseInt(t, 10);
                      if (!Number.isNaN(n) && n >= 0) updateRole(index, "count", n);
                    }}
                    onBlur={() => {
                      if (qty(sel.count) < 1) updateRole(index, "count", 1);
                    }}
                  />
                  <TouchableOpacity
                    style={s.counterBtn}
                    onPress={() => updateRole(index, "count", qty(sel.count) + 1)}
                  >
                    <Text style={s.counterBtnText}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>
              <View style={{ width: 100 }}>
                <Text style={s.roleConfigLabel}>£/hr (min {MIN_HOURLY_RATE_GBP})</Text>
                <View style={s.rateWrap}>
                  <Text style={{ color: colors.accent, fontWeight: "700", marginRight: 2 }}>£</Text>
                  <TextInput
                    style={s.rateInput}
                    value={sel.rate === "" ? "" : String(sel.rate)}
                    onChangeText={(t) => {
                      if (t === "") {
                        updateRole(index, "rate", "");
                        return;
                      }
                      const n = parseInt(t, 10);
                      if (!Number.isNaN(n) && n >= 0) updateRole(index, "rate", n);
                    }}
                    onBlur={() => {
                      const r = qty(sel.rate);
                      if (r > 0 && r < MIN_HOURLY_RATE_GBP) {
                        updateRole(index, "rate", MIN_HOURLY_RATE_GBP);
                      }
                    }}
                    keyboardType="number-pad"
                  />
                  <Text style={{ ...typography.caption, color: colors.textMuted }}>/hr</Text>
                </View>
              </View>
            </View>
          </View>
        );
      })}

      <Text style={[s.label, { marginTop: spacing.lg }]}>Attire (optional)</Text>
      <Text style={{ ...typography.caption, color: colors.textMuted, marginBottom: spacing.sm }}>
        Pick a usual dress code, write your own, or skip if you don't mind.
      </Text>
      <View style={s.roleChipRow}>
        {attireChips.map((opt) => {
          const active = attireRequirement === opt.id;
          return (
            <TouchableOpacity
              key={opt.id || "none"}
              style={[s.roleChip, active && s.roleChipActive]}
              onPress={() => setAttireRequirement(opt.id)}
              activeOpacity={0.75}
            >
              <Text style={[s.roleChipText, active && s.roleChipTextActive]}>{opt.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {attireRequirement === ATTIRE_CUSTOM && (
        <TextInput
          style={s.field}
          value={customAttire}
          onChangeText={setCustomAttire}
          placeholder="e.g. Black polo, venue lanyard, no trainers"
          placeholderTextColor={colors.textMuted}
        />
      )}
      {resolvedAttire ? (
        <View style={s.attireNotice}>
          <Text style={s.attireNoticeTitle}>Guard notification preview</Text>
          <Text style={s.attireNoticeText}>Guards will be told "{resolvedAttire}".</Text>
        </View>
      ) : (
        <Text style={{ ...typography.caption, color: colors.textMuted, marginBottom: spacing.md }}>
          No dress code will be sent with the job alert.
        </Text>
      )}

      <Text style={[s.label, { marginTop: spacing.lg }]}>Brief Notes (optional)</Text>
      <TextInput
        style={[s.field, { minHeight: 70, textAlignVertical: "top" }]}
        value={notes}
        onChangeText={setNotes}
        placeholder="Any special requirements, areas to focus on..."
        placeholderTextColor={colors.textMuted}
        multiline
      />
    </View>
  );
}

// ─── Step 3: Assign ───
function AssignStep({
  postToBoard, setPostToBoard, selectSpecific, setSelectSpecific,
  selectedStaff, toggleStaff, personnel, loadingStaff,
}: {
  postToBoard: boolean; setPostToBoard: (b: boolean) => void;
  selectSpecific: boolean; setSelectSpecific: (b: boolean) => void;
  selectedStaff: string[]; toggleStaff: (id: string) => void;
  personnel: PersonnelItem[]; loadingStaff: boolean;
}) {
  return (
    <View style={s.stepContent}>
      <Text style={s.stepTitle}>How would you like to fill this job?</Text>
      <Text style={s.stepSub}>Choose how guards are assigned</Text>

      {/* Post to Job Board */}
          <TouchableOpacity
        style={[s.assignCard, postToBoard && s.assignCardActive]}
        onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setPostToBoard(!postToBoard); }}
        activeOpacity={0.8}
      >
        <Text style={s.assignEmoji}>🚀</Text>
        <View style={s.assignInfo}>
          <Text style={s.assignTitle}>Post to Job Board</Text>
          <Text style={s.assignDesc}>All security guards get notified instantly. First to claim gets the shift.</Text>
              </View>
        <View style={[s.assignCheck, postToBoard && s.assignCheckActive]}>
          {postToBoard && <Text style={s.assignCheckTick}>✓</Text>}
      </View>
      </TouchableOpacity>

      {/* Select Specific Staff */}
        <TouchableOpacity
        style={[s.assignCard, selectSpecific && s.assignCardActiveAlt]}
        onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setSelectSpecific(!selectSpecific); }}
        activeOpacity={0.8}
      >
        <Text style={s.assignEmoji}>👥</Text>
        <View style={s.assignInfo}>
          <Text style={s.assignTitle}>Select Specific Staff</Text>
          <Text style={s.assignDesc}>Handpick trusted guards from your network. They'll be notified directly.</Text>
        </View>
        <View style={[s.assignCheck, selectSpecific && s.assignCheckActiveAlt]}>
          {selectSpecific && <Text style={s.assignCheckTick}>✓</Text>}
        </View>
        </TouchableOpacity>

      {!postToBoard && !selectSpecific && (
        <Text style={{ ...typography.caption, color: colors.warning, textAlign: "center", marginTop: spacing.sm }}>
          Please select at least one assignment method
        </Text>
      )}

      {/* Job board info box */}
      {postToBoard && !selectSpecific && (
        <View style={s.infoBox}>
          <Text style={s.infoBoxTitle}>How Job Board Works</Text>
          <Text style={s.infoBoxLine}>1. All guards get notified instantly</Text>
          <Text style={s.infoBoxLine}>2. They see the job on their board</Text>
          <Text style={s.infoBoxLine}>3. First to tap "Claim" gets the shift</Text>
          <Text style={s.infoBoxLine}>4. Mission Control chat activates</Text>
      </View>
      )}

      {/* Personnel list */}
      {selectSpecific && (
        <View style={{ marginTop: spacing.lg }}>
          <Text style={{ ...typography.body, color: colors.text, fontWeight: "600", marginBottom: spacing.sm }}>
            Available Personnel{selectedStaff.length > 0 ? ` · ${selectedStaff.length} selected` : ""}
          </Text>
          {loadingStaff ? (
            <ActivityIndicator color={colors.accent} style={{ marginVertical: spacing.xl }} />
          ) : personnel.length === 0 ? (
            <Text style={{ ...typography.bodySmall, color: colors.textMuted, textAlign: "center", paddingVertical: spacing.xl }}>No personnel available right now.</Text>
          ) : (
            personnel.map((p) => {
              const sel = selectedStaff.includes(p.id);
              return (
                <TouchableOpacity key={p.id} style={[s.staffRow, sel && s.staffRowSel]} onPress={() => toggleStaff(p.id)} activeOpacity={0.75}>
                  <View style={[s.staffAvatar, sel && s.staffAvatarSel]}>
                    <Text style={{ color: "#fff", fontWeight: "700", fontSize: 14 }}>{sel ? "✓" : (p.display_name?.charAt(0) || "?")}</Text>
      </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ ...typography.body, color: colors.text, fontWeight: "600" }}>{p.display_name || "Guard"}</Text>
                    <Text style={{ ...typography.caption, color: colors.textMuted, marginTop: 2 }}>
                      Shield {p.shield_score ?? 0} · {p.total_shifts ?? 0} shifts{p.city ? ` · ${p.city}` : ""}
                    </Text>
                  </View>
                  <Text style={{ ...typography.body, color: colors.accent, fontWeight: "700" }}>£{p.hourly_rate ?? 16}/hr</Text>
                </TouchableOpacity>
              );
            })
          )}
        </View>
      )}
    </View>
  );
}

// ─── Step 4: Review ───
function ReviewStep({
  eventName, eventDate, eventEndDate, startTime, endTime, roles, notes, setNotes, attireLabel,
  postToBoard, selectSpecific, selectedStaffCount,
  checkInMethod, siteLabel,
}: {
  eventName: string; eventDate: Date; eventEndDate: Date; startTime: Date; endTime: Date;
  roles: RoleSelection[]; notes: string; setNotes: (s: string) => void; attireLabel: string;
  postToBoard: boolean; selectSpecific: boolean; selectedStaffCount: number;
  checkInMethod: "geofence" | "selfie" | null;
  siteLabel: string;
}) {
  let hours = shiftHours(startTime, endTime);
  const dayCount = eachLocalDate(eventDate, eventEndDate).length;
  const bookingDays = eachLocalDate(eventDate, eventEndDate);
  const rotaLines = buildRotaLines(bookingDays, startTime, endTime, hours);
  const totalHoursPerGuard = hours * dayCount;
  const n = (v: number | "") => (v === "" ? 0 : Number(v) || 0);
  const subtotal = roles.reduce((sum, r) => sum + n(r.count) * n(r.rate) * hours, 0) * dayCount;
  const fee = subtotal * 0.05;
  const total = subtotal + fee;
  const totalStaff = roles.reduce((sum, r) => sum + n(r.count), 0);
  const assignLabel = postToBoard && selectSpecific
    ? "Job Board + Specific Staff"
    : postToBoard ? "Job Board (all guards notified)" : `Specific Staff (${selectedStaffCount} selected)`;

  return (
    <View style={s.stepContent}>
      <Text style={s.stepTitle}>Review Your Booking</Text>
      <Text style={s.stepSub}>Check the details before confirming</Text>

      <View style={s.reviewCard}>
        <View style={s.reviewRow}>
          <Text style={s.reviewIcon}>📝</Text>
          <View style={{ flex: 1 }}>
            <Text style={s.reviewLbl}>Event</Text>
            <Text style={s.reviewVal}>{eventName || "—"}</Text>
          </View>
        </View>
        <View style={s.reviewDiv} />
        <View style={s.reviewRow}>
          <Text style={s.reviewIcon}>📍</Text>
          <View style={{ flex: 1 }}>
            <Text style={s.reviewLbl}>Location & check-in</Text>
            <Text style={s.reviewVal}>{siteLabel || "—"}</Text>
            <Text style={s.reviewSub}>
              {checkInMethod === "selfie" ? "Camera selfie" : "Geofence / GPS"}
            </Text>
          </View>
        </View>
        <View style={s.reviewDiv} />
        <View style={s.reviewRow}>
          <Text style={s.reviewIcon}>📅</Text>
          <View style={{ flex: 1 }}>
            <Text style={s.reviewLbl}>Cover & daily shift</Text>
            <Text style={s.reviewVal}>{formatDateRange(eventDate, eventEndDate)}</Text>
            <Text style={s.reviewSub}>
              {startTime.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} –{" "}
              {endTime.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} · {hours.toFixed(1)} hrs
              {dayCount > 1 ? " each day" : ""}
              {dayCount > 1 ? ` · ${dayCount} shifts · ${totalHoursPerGuard.toFixed(1)} hrs total per guard` : ""}
            </Text>
            {dayCount > 1 && rotaLines.map((line) => (
              <Text key={line.key} style={[s.reviewSub, { marginTop: 4 }]}>{line.label}</Text>
            ))}
          </View>
        </View>
        <View style={s.reviewDiv} />
        <View style={s.reviewRow}>
          <Text style={s.reviewIcon}>🛡️</Text>
          <View style={{ flex: 1 }}>
            <Text style={s.reviewLbl}>Job Board posting</Text>
            {roles.map((r, i) => {
              const def = ROLES.find((d) => d.id === r.roleId);
              return <Text key={`${r.roleId}-${i}`} style={s.reviewVal}>{n(r.count)}× {def?.label || "Security"} @ £{n(r.rate)}/hr</Text>;
            })}
          </View>
        </View>
        {attireLabel ? (
          <>
            <View style={s.reviewDiv} />
            <View style={s.reviewRow}>
              <Text style={s.reviewIcon}>👔</Text>
              <View style={{ flex: 1 }}>
                <Text style={s.reviewLbl}>Attire</Text>
                <Text style={s.reviewVal}>{attireLabel}</Text>
              </View>
            </View>
          </>
        ) : null}
        <View style={s.reviewDiv} />
        <View style={s.reviewRow}>
          <Text style={s.reviewIcon}>📋</Text>
          <View style={{ flex: 1 }}>
            <Text style={s.reviewLbl}>Assignment</Text>
            <Text style={s.reviewVal}>{assignLabel}</Text>
          </View>
        </View>
      </View>

      <Text style={s.label}>Additional Notes (optional)</Text>
      <TextInput style={[s.field, { minHeight: 70, textAlignVertical: "top" }]} value={notes} onChangeText={setNotes}
        placeholder="Any special requirements..." placeholderTextColor={colors.textMuted} multiline />

      <View style={s.priceCard}>
        <View style={s.priceRow}>
          <Text style={s.priceLbl}>{totalStaff} staff × {hours.toFixed(1)} hrs per shift{dayCount > 1 ? ` × ${dayCount} shifts` : ""}</Text>
          <Text style={s.priceVal}>£{subtotal.toFixed(2)}</Text>
        </View>
        <View style={s.priceRow}>
          <Text style={s.priceLbl}>Platform fee (5%)</Text>
          <Text style={s.priceVal}>£{fee.toFixed(2)}</Text>
        </View>
        <View style={{ height: 1, backgroundColor: "rgba(255,255,255,0.1)", marginVertical: spacing.sm }} />
        <View style={s.priceRow}>
          <Text style={{ ...typography.title, color: colors.text }}>On your next invoice</Text>
          <Text style={{ ...typography.title, color: colors.accent, fontSize: 20 }}>£{total.toFixed(2)}</Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", marginTop: spacing.md, backgroundColor: "rgba(45,212,191,0.08)", borderRadius: radius.md, padding: spacing.md }}>
        <Text style={{ fontSize: 16, marginRight: spacing.sm }}>ℹ️</Text>
        <Text style={{ ...typography.caption, color: colors.textMuted, flex: 1 }}>
          No card needed — this posts straight to the board. The amount is added to your next Shield invoice and collected by Direct Debit on your agreed terms.
        </Text>
      </View>
    </View>
  );
}

// ─── Confirmation ───
function ConfirmationStep() {
  const scale = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, tension: 100, friction: 8, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 400, useNativeDriver: true }),
    ]).start();
  }, []);
  return (
    <Animated.View style={[s.confirmContent, { opacity, transform: [{ scale }] }]}>
      <LinearGradient colors={["rgba(45,212,191,0.2)", "rgba(45,212,191,0.05)"]} style={s.confirmCircle}>
        <Text style={{ fontSize: 48 }}>🎉</Text>
      </LinearGradient>
      <Text style={s.confirmTitle}>Booking posted!</Text>
      <Text style={s.confirmText}>
        Your job is live. Guards can claim shifts now — this amount will appear on your next Shield invoice and be collected by Direct Debit.
      </Text>
      <View style={s.confirmInfo}>
        <Text style={{ fontSize: 16, marginRight: spacing.sm }}>✅</Text>
        <Text style={{ ...typography.caption, color: colors.accent }}>Posted instantly · billed later by Direct Debit</Text>
      </View>
    </Animated.View>
  );
}

// ─── Main Screen ───
export default function NewBookingScreen() {
  const insets = useSafeAreaInsets();
  const venueInfo = useAuthStore((s) => s.venueInfo);
  const { venueId } = useVenueId();
  const {
    siteSection,
    siteReady,
    resolveSiteForSubmit,
    checkInMethod,
    siteLabelSummary,
  } = useVenueBookingSite(venueId);
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const slideAnim = useRef(new Animated.Value(0)).current;

  const [eventName, setEventName] = useState("");
  const [eventDate, setEventDate] = useState(new Date());
  const [eventEndDate, setEventEndDate] = useState(new Date());
  const [startTime, setStartTime] = useState(() => withClockTime(new Date()));
  const [endTime, setEndTime] = useState(() => withClockTime(new Date(Date.now() + 6 * 3_600_000)));
  const [roles, setRoles] = useState<RoleSelection[]>([{ roleId: "door_supervisor", count: 2, rate: 18 }]);
  const [notes, setNotes] = useState("");
  const [attireRequirement, setAttireRequirement] = useState(ATTIRE_NONE);
  const [customAttire, setCustomAttire] = useState("");
  const [postToBoard, setPostToBoard] = useState(true);
  const [selectSpecific, setSelectSpecific] = useState(false);
  const [selectedStaff, setSelectedStaff] = useState<string[]>([]);
  const [personnel, setPersonnel] = useState<PersonnelItem[]>([]);
  const [loadingStaff, setLoadingStaff] = useState(false);

  const toggleStaff = useCallback((id: string) => {
    setSelectedStaff((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  }, []);

  useEffect(() => {
    if (!selectSpecific || !supabase) return;
    let c = false;
    (async () => {
      setLoadingStaff(true);
      const { data } = await supabase.from("personnel").select("id, display_name, shield_score, total_shifts, hourly_rate, city").eq("is_active", true).order("shield_score", { ascending: false });
      if (!c && data) setPersonnel(data as PersonnelItem[]);
      if (!c) setLoadingStaff(false);
    })();
    return () => { c = true; };
  }, [selectSpecific]);

  const animateStep = (dir: "next" | "back") => {
    Animated.sequence([
      Animated.timing(slideAnim, { toValue: dir === "next" ? -SCREEN_WIDTH : SCREEN_WIDTH, duration: 150, useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: 0, duration: 0, useNativeDriver: true }),
    ]).start();
  };
  const next = () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); animateStep("next"); setStep((x) => Math.min(x + 1, 5)); };
  const prev = () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); animateStep("back"); setStep((x) => Math.max(x - 1, 1)); };

  const canContinue = () => {
    if (step === 1) return eventName.trim().length > 0 && siteReady();
    if (step === 2) {
      const rolesOk =
        roles.length > 0 &&
        roles.every(
          (r) =>
            Number(r.count) >= 1 &&
            Number(r.rate) >= MIN_HOURLY_RATE_GBP,
        );
      const attireOk = attireRequirement !== ATTIRE_CUSTOM || customAttire.trim().length > 0;
      return rolesOk && attireOk;
    }
    if (step === 3) return postToBoard || (selectSpecific && selectedStaff.length > 0);
    if (step === 4) return checkInMethod === "geofence" || checkInMethod === "selfie";
    return true;
  };

  const handleSubmit = async () => {
    if (!supabase) { Alert.alert("Error", "Not connected"); return; }
    setLoading(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Please sign in");
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Session expired — please sign in again");
      const profile = await getProfileIdAndRole(supabase, user.id);
      if (!profile) throw new Error("Profile not found");
      const venueId = await getVenueId(supabase, profile.profileId);
      if (!venueId) throw new Error("Venue not found");

      const datesToBook = eachLocalDate(eventDate, eventEndDate).filter((day) => {
        const startAt = new Date(day);
        startAt.setHours(startTime.getHours(), startTime.getMinutes(), 0, 0);
        const endAt = new Date(day);
        endAt.setHours(endTime.getHours(), endTime.getMinutes(), 0, 0);
        if (endAt <= startAt) endAt.setDate(endAt.getDate() + 1);
        return endAt.getTime() > Date.now();
      });
      if (datesToBook.length === 0) {
        throw new Error("Shift must end in the future. Please choose a later time or date.");
      }
      const dayCount = datesToBook.length;
      const start = new Date(datesToBook[0]); start.setHours(startTime.getHours(), startTime.getMinutes(), 0, 0);
      const end = new Date(datesToBook[0]); end.setHours(endTime.getHours(), endTime.getMinutes(), 0, 0);
      let hours = shiftHours(startTime, endTime);
      const subtotalPounds = roles.reduce((sum, r) => sum + Number(r.count || 0) * Number(r.rate || 0) * hours, 0) * dayCount;
      const feePounds = subtotalPounds * 0.05;
      const grandTotalPounds = subtotalPounds + feePounds;
      const totalPence = Math.round(grandTotalPounds * 100);
      const attireLabel = resolveAttireLabel(attireRequirement, customAttire);
      const attireNote = attireLabel ? `Attire requirement: ${attireLabel}` : "";
      const bookingNotes = [notes?.trim(), attireNote].filter(Boolean).join("\n");

      if (totalPence < 100) throw new Error("Booking total must be at least £1.00");

      // Venue Direct Debit: post instantly. Do not block on the payment API —
      // unreachable hosts hang React Native fetch for ~60s. Account approval is
      // already enforced by AccountReviewGate before this screen is usable.
      const paymentIntentId: string | null = null;
      const paymentStatus: "unpaid" = "unpaid";
      void fetchApi("/api/stripe/booking-payment", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          amount_pence: totalPence,
          event_name: eventName || "Security Booking",
          venue_id: venueId,
        }),
      }).catch((err) => {
        console.warn("[Booking] billing sync skipped:", err);
      });

      // ── Create booking in DB ──
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      const canonicalStaffRequirements = toCanonicalStaffRequirements(
        roles.map((r) => ({
          role: r.roleId,
          count: Math.max(1, Number(r.count) || 1),
          rate: Number(r.rate) || 0,
        }))
      );

      // Attach site pin / saved location / geofence (same model as agency post-job).
      const siteSnap = await resolveSiteForSubmit();
      if (
        !Number.isFinite(siteSnap.site_latitude) ||
        !Number.isFinite(siteSnap.site_longitude)
      ) {
        throw new Error("Set a check-in location before posting.");
      }
      if (!checkInMethod) {
        throw new Error("Choose how guards should check in (geofence or selfie).");
      }

      const underMin = roles.some((r) => Number(r.rate) > 0 && Number(r.rate) < MIN_HOURLY_RATE_GBP);
      if (underMin) {
        throw new Error(`Hourly rate must be at least £${MIN_HOURLY_RATE_GBP}.`);
      }

      const { data: bookingRow, error } = await supabase.from("bookings").insert({
        venue_id: venueId,
        event_name: eventName || "Security Booking",
        event_date: toISODate(datesToBook[0]),
        start_time: startTime.toTimeString().slice(0, 5),
        end_time: endTime.toTimeString().slice(0, 5),
        status: "pending",
        brief_notes: bookingNotes,
        staff_requirements: canonicalStaffRequirements,
        estimated_total: Math.round(grandTotalPounds * 100) / 100,
        platform_fee: Math.round(feePounds * 100) / 100,
        auto_assign: postToBoard,
        payment_status: paymentStatus,
        stripe_payment_intent_id: paymentIntentId,
        venue_location_id: siteSnap.venue_location_id,
        site_latitude: siteSnap.site_latitude,
        site_longitude: siteSnap.site_longitude,
        site_label: siteSnap.site_label,
        site_address_text: siteSnap.site_address_text,
        site_geofence_polygon: isValidPolygon(siteSnap.site_geofence_polygon)
          ? siteSnap.site_geofence_polygon
          : null,
        check_in_method: checkInMethod,
      }).select("id").single();
      if (error) throw error;

      // Mirror geofence onto saved site when linked.
      if (
        bookingRow?.id &&
        siteSnap.venue_location_id &&
        isValidPolygon(siteSnap.site_geofence_polygon)
      ) {
        void supabase
          .from("venue_locations")
          .update({ geofence_polygon: siteSnap.site_geofence_polygon })
          .eq("id", siteSnap.venue_location_id);
      }

      // ── Create shifts (one set of slots per day) ──
      if (bookingRow?.id) {
        const roleSlots = canonicalStaffRequirements.flatMap((r) =>
          Array.from({ length: r.count }, () => ({ role: r.role, rate: r.rate_pence / 100 }))
        );

        const shiftsToInsert: any[] = [];
        let unassignedShiftCount = 0;

        for (const day of datesToBook) {
          const startAt = new Date(day);
          startAt.setHours(startTime.getHours(), startTime.getMinutes(), 0, 0);
          const endAt = new Date(day);
          endAt.setHours(endTime.getHours(), endTime.getMinutes(), 0, 0);
          if (endAt <= startAt) endAt.setDate(endAt.getDate() + 1);

          let assigned = 0;

          if (selectSpecific && selectedStaff.length > 0) {
            for (const personnelId of selectedStaff) {
              if (assigned >= roleSlots.length) break;
              const slot = roleSlots[assigned];
              shiftsToInsert.push({
                booking_id: bookingRow.id,
                personnel_id: personnelId,
                role: slot.role,
                hourly_rate: slot.rate,
                scheduled_start: startAt.toISOString(),
                scheduled_end: endAt.toISOString(),
                status: "pending",
              });
              assigned += 1;
            }
          }

          const shouldPostRemainder = postToBoard || assigned < roleSlots.length;
          if (shouldPostRemainder) {
            for (let i = assigned; i < roleSlots.length; i += 1) {
              const slot = roleSlots[i];
              shiftsToInsert.push({
                booking_id: bookingRow.id,
                personnel_id: null,
                role: slot.role,
                hourly_rate: slot.rate,
                scheduled_start: startAt.toISOString(),
                scheduled_end: endAt.toISOString(),
                status: "pending",
              });
              unassignedShiftCount += 1;
            }
          }
        }

        if (shiftsToInsert.length > 0) {
          const { error: shiftsErr } = await supabase.from("shifts").insert(shiftsToInsert);
          if (shiftsErr) throw shiftsErr;
        }

        // Show success immediately — guard notify is best-effort and must not block.
        setStep(5);
        setLoading(false);

        if (unassignedShiftCount > 0) {
          void (async () => {
            try {
              const controller = new AbortController();
              const timeout = setTimeout(() => controller.abort(), 8000);
              const res = await fetchApi("/api/shifts/notify-guards", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${session.access_token}`,
                },
                body: JSON.stringify({ booking_id: bookingRow.id }),
                signal: controller.signal,
              });
              clearTimeout(timeout);
              if (res.ok) {
                const data = await res.json();
                console.log("[Booking] notify-guards OK:", data?.guards_notified, "guards");
                return;
              }
            } catch (e) {
              console.warn("[Booking] notify-guards failed:", e);
            }

            try {
              const { data: verifiedRows } = await supabase
                .from("verifications")
                .select("owner_id")
                .eq("owner_type", "personnel")
                .eq("status", "verified")
                .limit(50);

              if (!verifiedRows?.length) return;
              const personnelIds = verifiedRows.map((r: any) => r.owner_id);
              const { data: guards } = await supabase
                .from("personnel")
                .select("id, user_id")
                .in("id", personnelIds)
                .eq("is_active", true)
                .limit(50);

              if (!guards?.length) return;

              const { data: openShifts } = await supabase
                .from("shifts")
                .select("id, hourly_rate")
                .eq("booking_id", bookingRow.id)
                .is("personnel_id", null)
                .limit(1);

              const firstShift = openShifts?.[0];
              if (!firstShift?.id) return;

              const expiresAt = new Date(Date.now() + 60_000).toISOString();
              const offerLabel = `${eventName || "Security Shift"} @ Venue`;
              const offerRows = guards.map((g: any) => ({
                shift_id: firstShift.id,
                personnel_id: g.id,
                status: "pending",
                hourly_rate: firstShift.hourly_rate,
                venue_name: offerLabel,
                shift_date: formatDateRange(eventDate, eventEndDate),
                start_time: startTime.toTimeString().slice(0, 5),
                end_time: endTime.toTimeString().slice(0, 5),
                expires_at: expiresAt,
              }));
              await supabase.from("shift_offers").upsert(offerRows, {
                onConflict: "shift_id,personnel_id",
                ignoreDuplicates: true,
              });

              const rows = guards
                .filter((p: any) => p.user_id)
                .map((p: any) => ({
                  user_id: p.user_id,
                  type: "shift",
                  title: "New shift available",
                  body: attireLabel
                    ? `${eventName || "Security Booking"} • Attire: ${attireLabel}`
                    : `${eventName || "Security Booking"}`,
                  data: { booking_id: bookingRow.id, attire_requirement: attireLabel || null },
                }));
              if (rows.length > 0) await supabase.from("notifications").insert(rows);
              console.log("[Booking] Direct offers created for", guards.length, "guards");
            } catch (directErr) {
              console.warn("[Booking] Direct offer creation failed:", directErr);
            }
          })();
        }
        return;
      }
      setStep(5);
    } catch (e: any) {
      Alert.alert("Error", e.message || "Failed to create booking");
    } finally { setLoading(false); }
  };

  const isConfirm = step === 5;

  if (venueInfo && !isAccountApproved(venueInfo.review_status)) {
    return (
      <AccountReviewGate
        status={venueInfo.review_status}
        notes={venueInfo.review_notes}
        roleLabel="Venue account"
        onOpenDocuments={() => router.push("/documents")}
      />
    );
  }

  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => { if (step === 1 || isConfirm) router.back(); else prev(); }} style={s.headerBtn}>
          <Text style={{ fontSize: 20, color: colors.text }}>{step === 1 || isConfirm ? "✕" : "←"}</Text>
        </TouchableOpacity>
        <Text style={{ ...typography.title, color: colors.text }}>Book Security</Text>
        <View style={s.headerBtn} />
      </View>

      {!isConfirm && <ProgressIndicator currentStep={step} />}

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 100 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <Animated.View style={{ transform: [{ translateX: slideAnim }] }}>
          {step === 1 && (
            <EventStep
              eventName={eventName}
              setEventName={setEventName}
              eventDate={eventDate}
              setEventDate={setEventDate}
              eventEndDate={eventEndDate}
              setEventEndDate={setEventEndDate}
              startTime={startTime}
              setStartTime={setStartTime}
              endTime={endTime}
              setEndTime={setEndTime}
              siteSection={siteSection}
            />
          )}
          {step === 2 && (
            <StaffStep
              roles={roles}
              setRoles={setRoles}
              attireRequirement={attireRequirement}
              setAttireRequirement={setAttireRequirement}
              customAttire={customAttire}
              setCustomAttire={setCustomAttire}
              notes={notes}
              setNotes={setNotes}
            />
          )}
          {step === 3 && <AssignStep postToBoard={postToBoard} setPostToBoard={setPostToBoard} selectSpecific={selectSpecific} setSelectSpecific={setSelectSpecific} selectedStaff={selectedStaff} toggleStaff={toggleStaff} personnel={personnel} loadingStaff={loadingStaff} />}
          {step === 4 && (
            <ReviewStep
              eventName={eventName}
              eventDate={eventDate}
              eventEndDate={eventEndDate}
              startTime={startTime}
              endTime={endTime}
              roles={roles}
              notes={notes}
              setNotes={setNotes}
              attireLabel={resolveAttireLabel(attireRequirement, customAttire)}
              postToBoard={postToBoard}
              selectSpecific={selectSpecific}
              selectedStaffCount={selectedStaff.length}
              checkInMethod={checkInMethod}
              siteLabel={siteLabelSummary}
            />
          )}
          {isConfirm && <ConfirmationStep />}
        </Animated.View>
      </ScrollView>

      {!isConfirm && (
        <View style={[s.footer, { paddingBottom: insets.bottom + spacing.md }]}>
          <TouchableOpacity
            style={[s.primaryBtn, (!canContinue() || loading) && { opacity: 0.5 }]}
            onPress={step === 4 ? handleSubmit : next}
            disabled={!canContinue() || loading}
            activeOpacity={0.9}
          >
            <LinearGradient colors={(!canContinue() || loading) ? ["#555", "#444"] : [colors.accent, "#1fa89e"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.primaryBtnInner}>
              <Text style={s.primaryBtnText}>{loading ? "Posting booking..." : step === 4 ? "Confirm booking" : step === 3 ? "Next: Review →" : step === 2 ? "Next: Assign Staff →" : "Next: Staff →"}</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      )}

      {isConfirm && (
        <View style={[s.footer, { paddingBottom: insets.bottom + spacing.md }]}>
          <TouchableOpacity style={s.primaryBtn} onPress={() => router.replace("/(venue)/bookings")} activeOpacity={0.9}>
            <LinearGradient colors={[colors.accent, "#1fa89e"]} style={s.primaryBtnInner}>
              <Text style={s.primaryBtnText}>View bookings</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.md, paddingVertical: spacing.md },
  headerBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },

  progressContainer: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  progressBar: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
  progressStep: { flexDirection: "row", alignItems: "center" },
  progressDot: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  progressDotActive: { borderColor: colors.accent },
  progressDotComplete: { backgroundColor: colors.accent, borderColor: colors.accent },
  progressNum: { fontSize: 12, fontWeight: "600", color: colors.textMuted },
  progressNumActive: { color: colors.accent },
  progressCheck: { color: colors.background, fontSize: 14, fontWeight: "700" },
  progressLine: { width: 40, height: 2, backgroundColor: colors.border, marginHorizontal: 4 },
  progressLineComplete: { backgroundColor: colors.accent },
  progressLabels: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing.sm, paddingHorizontal: spacing.xs },
  progressLabel: { ...typography.caption, color: colors.textMuted, fontSize: 10, flex: 1, textAlign: "center" },
  progressLabelActive: { color: colors.accent, fontWeight: "600" },

  stepContent: { paddingHorizontal: spacing.lg },
  stepTitle: { ...typography.title, color: colors.text, fontSize: 22, marginBottom: spacing.xs },
  stepSub: { ...typography.body, color: colors.textMuted, marginBottom: spacing.xl },
  label: { ...typography.body, color: colors.text, fontWeight: "600", marginBottom: spacing.sm, marginTop: spacing.md },
  field: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.md, ...typography.body, color: colors.text, marginBottom: spacing.md },

  dateCard: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.md },
  dateIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: "rgba(45,212,191,0.1)", alignItems: "center", justifyContent: "center", marginRight: spacing.md },
  dateLbl: { ...typography.caption, color: colors.textMuted },
  dateVal: { ...typography.body, color: colors.text, fontWeight: "600" },
  timeRow: { flexDirection: "row", alignItems: "center", marginBottom: spacing.md },
  timeCard: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, borderWidth: 1, borderColor: colors.border, alignItems: "center" },
  timeLbl: { ...typography.caption, color: colors.textMuted, marginBottom: 4 },
  timeVal: { ...typography.title, color: colors.text, fontSize: 20 },
  durationCard: { flexDirection: "row", alignItems: "center", backgroundColor: "rgba(45,212,191,0.1)", borderRadius: radius.md, padding: spacing.md, marginTop: spacing.sm },
  rotaCard: { backgroundColor: "rgba(167,139,250,0.08)", borderRadius: radius.lg, borderWidth: 1, borderColor: "rgba(167,139,250,0.25)", padding: spacing.md, marginTop: spacing.md },
  rotaTitle: { ...typography.body, color: colors.text, fontWeight: "700", marginBottom: spacing.xs },
  rotaSub: { ...typography.caption, color: colors.textMuted, marginBottom: spacing.sm },
  rotaLine: { ...typography.bodySmall, color: colors.textSecondary, marginBottom: spacing.xs },
  rotaHint: { ...typography.caption, color: colors.accent, marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: "rgba(167,139,250,0.2)" },

  roleChipRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginBottom: spacing.md },
  roleChip: { paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: radius.full, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.border },
  roleChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  roleChipText: { ...typography.bodySmall, color: colors.textMuted, fontWeight: "600" },
  roleChipTextActive: { color: "#000", fontWeight: "700" },

  roleConfigCard: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.md, marginBottom: spacing.sm },
  roleConfigHeader: { flexDirection: "row", alignItems: "center", marginBottom: spacing.sm },
  roleConfigTitle: { ...typography.body, color: colors.text, fontWeight: "600", flex: 1 },
  roleConfigRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  roleConfigLabel: { ...typography.caption, color: colors.textMuted, marginBottom: 6 },
  counterRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  counterBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  counterBtnText: { fontSize: 20, color: colors.accent },
  counterVal: { ...typography.title, color: colors.text, fontSize: 22, minWidth: 30, textAlign: "center" },
  counterInput: { ...typography.title, color: colors.text, fontSize: 22, minWidth: 40, textAlign: "center", paddingVertical: 0 },
  rateWrap: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surfaceElevated, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.sm, height: 36 },
  rateInput: { ...typography.body, color: colors.text, fontWeight: "600", minWidth: 30, textAlign: "center", padding: 0 },

  assignCard: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, borderWidth: 2, borderColor: colors.border, marginBottom: spacing.sm },
  assignCardActive: { borderColor: colors.accent, backgroundColor: "rgba(0,212,170,0.06)" },
  assignCardActiveAlt: { borderColor: colors.secondary, backgroundColor: "rgba(167,139,250,0.06)" },
  assignEmoji: { fontSize: 28, marginRight: spacing.md },
  assignInfo: { flex: 1, marginRight: spacing.sm },
  assignTitle: { ...typography.body, color: colors.text, fontWeight: "700" },
  assignDesc: { ...typography.caption, color: colors.textMuted, marginTop: 2, lineHeight: 18 },
  assignCheck: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  assignCheckActive: { borderColor: colors.accent, backgroundColor: colors.accent },
  assignCheckActiveAlt: { borderColor: colors.secondary, backgroundColor: colors.secondary },
  assignCheckTick: { color: "#000", fontSize: 14, fontWeight: "700" },

  infoBox: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.accent, padding: spacing.md, marginTop: spacing.sm },
  infoBoxTitle: { ...typography.body, color: colors.text, fontWeight: "700", marginBottom: spacing.sm },
  infoBoxLine: { ...typography.bodySmall, color: colors.textMuted, marginBottom: 4 },
  attireNotice: {
    backgroundColor: "rgba(59,130,246,0.12)",
    borderWidth: 1,
    borderColor: "rgba(96,165,250,0.35)",
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  attireNoticeTitle: { ...typography.bodySmall, color: "#93C5FD", fontWeight: "700", marginBottom: 4 },
  attireNoticeText: { ...typography.caption, color: colors.textSecondary },

  staffRow: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.xs },
  staffRowSel: { borderColor: colors.secondary, backgroundColor: "rgba(167,139,250,0.08)" },
  staffAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(45,212,191,0.15)", alignItems: "center", justifyContent: "center", marginRight: spacing.md },
  staffAvatarSel: { backgroundColor: colors.secondary },

  reviewCard: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.lg, overflow: "hidden" },
  reviewRow: { flexDirection: "row", alignItems: "flex-start", padding: spacing.md },
  reviewIcon: { fontSize: 20, marginRight: spacing.md, marginTop: 2 },
  reviewLbl: { ...typography.caption, color: colors.textMuted },
  reviewVal: { ...typography.body, color: colors.text, fontWeight: "600" },
  reviewSub: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  reviewDiv: { height: 1, backgroundColor: colors.border, marginHorizontal: spacing.md },

  priceCard: { backgroundColor: "rgba(45,212,191,0.05)", borderRadius: radius.lg, padding: spacing.md, borderWidth: 1, borderColor: "rgba(45,212,191,0.2)" },
  priceRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: spacing.xs },
  priceLbl: { ...typography.body, color: colors.textMuted },
  priceVal: { ...typography.body, color: colors.text },

  confirmContent: { alignItems: "center", paddingHorizontal: spacing.xl, paddingTop: spacing.xxl * 2 },
  confirmCircle: { width: 100, height: 100, borderRadius: 50, alignItems: "center", justifyContent: "center", marginBottom: spacing.xl },
  confirmTitle: { ...typography.display, color: colors.text, fontSize: 28, marginBottom: spacing.md, textAlign: "center" },
  confirmText: { ...typography.body, color: colors.textMuted, textAlign: "center", lineHeight: 24, marginBottom: spacing.xl },
  confirmInfo: { flexDirection: "row", alignItems: "center", backgroundColor: "rgba(45,212,191,0.1)", paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.full },

  footer: { padding: spacing.lg, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background },
  primaryBtn: { borderRadius: radius.lg, overflow: "hidden" },
  primaryBtnInner: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: spacing.md },
  primaryBtnText: { ...typography.body, color: colors.text, fontWeight: "600", fontSize: 16 },
});
