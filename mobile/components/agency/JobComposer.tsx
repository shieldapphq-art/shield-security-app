import DateTimePicker from "@react-native-community/datetimepicker";
import { useEffect, useState } from "react";
import {
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { colors, typography, spacing, radius } from "../../theme";
import { SECURITY_ROLES } from "../../lib/roles";
import { supabase } from "../../lib/supabase";

export type JobComposerValues = {
  event_name: string;
  role: string;
  date: string; // yyyy-mm-dd
  start_time: string; // HH:mm
  end_time: string; // HH:mm
  hourly_rate: number;
  count: number;
  location_text: string;
  site_label?: string;
  site_latitude?: number | null;
  site_longitude?: number | null;
  notes: string;
};

type SavedSite = {
  id: string;
  label: string;
  address_line1: string | null;
  city: string | null;
  postcode: string | null;
  latitude: number;
  longitude: number;
};

function pad(n: number): string {
  return String(n).padStart(2, "0");
}
function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function toTimeStr(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function labelDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

/**
 * Shared job/shift composer for the agency mobile flows. The board-post and
 * roster-scheduler screens use the same fields; only the submit label, helper
 * copy and handler differ.
 */
export function JobComposer({
  mode,
  submitLabel,
  submitting,
  agencyId,
  onSubmit,
}: {
  mode: "board" | "roster";
  submitLabel: string;
  submitting: boolean;
  agencyId?: string | null;
  onSubmit: (values: JobComposerValues) => void;
}) {
  const now = new Date();
  const defaultStart = new Date(now.getTime() + 60 * 60 * 1000);
  const defaultEnd = new Date(now.getTime() + 5 * 60 * 60 * 1000);

  const [eventName, setEventName] = useState("");
  const [role, setRole] = useState<string>(SECURITY_ROLES[0].id);
  const [date, setDate] = useState<Date>(now);
  const [start, setStart] = useState<Date>(defaultStart);
  const [end, setEnd] = useState<Date>(defaultEnd);
  const [rate, setRate] = useState("");
  const [count, setCount] = useState(1);
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [savedSites, setSavedSites] = useState<SavedSite[]>([]);
  const [siteSource, setSiteSource] = useState<"saved" | "new">("new");
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);

  const [picker, setPicker] = useState<null | "date" | "start" | "end">(null);

  useEffect(() => {
    if (!agencyId || !supabase) return;
    let cancelled = false;
    (async () => {
      const { data, error: loadErr } = await supabase
        .from("venue_locations")
        .select("id, label, address_line1, city, postcode, latitude, longitude")
        .eq("agency_id", agencyId)
        .order("label");
      if (cancelled || loadErr || !data) return;
      setSavedSites(data as SavedSite[]);
      if (data.length > 0) {
        setSiteSource("saved");
        setSelectedSiteId(data[0].id);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [agencyId]);

  const submit = () => {
    setError(null);
    const rateNum = parseFloat(rate);
    if (!eventName.trim()) return setError("Give this job a name.");
    if (!role.trim()) return setError("Choose a role.");
    if (!Number.isFinite(rateNum) || rateNum <= 0) return setError("Enter a valid hourly rate.");
    const saved = siteSource === "saved" ? savedSites.find((s) => s.id === selectedSiteId) : null;
    const locationText = saved
      ? [saved.address_line1, saved.city, saved.postcode].filter(Boolean).join(", ") || saved.label
      : location.trim();
    onSubmit({
      event_name: eventName.trim(),
      role: role.trim(),
      date: toDateStr(date),
      start_time: toTimeStr(start),
      end_time: toTimeStr(end),
      hourly_rate: rateNum,
      count,
      location_text: locationText,
      site_label: saved?.label || location.trim() || undefined,
      site_latitude: saved?.latitude ?? null,
      site_longitude: saved?.longitude ?? null,
      notes: notes.trim(),
    });
  };

  return (
    <View>
      <Field label="Job name">
        <TextInput
          style={styles.input}
          value={eventName}
          onChangeText={setEventName}
          placeholder="e.g. Saturday night door cover"
          placeholderTextColor={colors.textMuted}
        />
      </Field>

      <Field label="Role">
        <View style={styles.chips}>
          {SECURITY_ROLES.map((r) => (
            <TouchableOpacity
              key={r.id}
              style={[styles.chip, role === r.id && styles.chipActive]}
              onPress={() => setRole(r.id)}
            >
              <Text style={[styles.chipText, role === r.id && styles.chipTextActive]}>
                {r.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </Field>

      <Field label="Date">
        <TouchableOpacity style={styles.input} onPress={() => setPicker(picker === "date" ? null : "date")}>
          <Text style={styles.inputValue}>{labelDate(date)}</Text>
        </TouchableOpacity>
        {picker === "date" && (
          <DateTimePicker
            value={date}
            mode="date"
            display={Platform.OS === "ios" ? "inline" : "default"}
            minimumDate={new Date()}
            themeVariant="dark"
            onChange={(_, d) => {
              if (Platform.OS !== "ios") setPicker(null);
              if (d) setDate(d);
            }}
          />
        )}
      </Field>

      <View style={styles.timeRow}>
        <View style={{ flex: 1 }}>
          <Field label="Start">
            <TouchableOpacity style={styles.input} onPress={() => setPicker(picker === "start" ? null : "start")}>
              <Text style={styles.inputValue}>{toTimeStr(start)}</Text>
            </TouchableOpacity>
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="End">
            <TouchableOpacity style={styles.input} onPress={() => setPicker(picker === "end" ? null : "end")}>
              <Text style={styles.inputValue}>{toTimeStr(end)}</Text>
            </TouchableOpacity>
          </Field>
        </View>
      </View>
      {picker === "start" && (
        <DateTimePicker
          value={start}
          mode="time"
          display={Platform.OS === "ios" ? "spinner" : "default"}
          themeVariant="dark"
          onChange={(_, d) => {
            if (Platform.OS !== "ios") setPicker(null);
            if (d) setStart(d);
          }}
        />
      )}
      {picker === "end" && (
        <DateTimePicker
          value={end}
          mode="time"
          display={Platform.OS === "ios" ? "spinner" : "default"}
          themeVariant="dark"
          onChange={(_, d) => {
            if (Platform.OS !== "ios") setPicker(null);
            if (d) setEnd(d);
          }}
        />
      )}

      <View style={styles.timeRow}>
        <View style={{ flex: 1 }}>
          <Field label="Hourly rate (£)">
            <TextInput
              style={styles.input}
              value={rate}
              onChangeText={setRate}
              placeholder="18.50"
              placeholderTextColor={colors.textMuted}
              keyboardType="decimal-pad"
            />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Guards">
            <View style={styles.stepper}>
              <TouchableOpacity style={styles.stepBtn} onPress={() => setCount((c) => Math.max(1, c - 1))}>
                <Text style={styles.stepBtnText}>−</Text>
              </TouchableOpacity>
              <Text style={styles.stepValue}>{count}</Text>
              <TouchableOpacity style={styles.stepBtn} onPress={() => setCount((c) => Math.min(50, c + 1))}>
                <Text style={styles.stepBtnText}>+</Text>
              </TouchableOpacity>
            </View>
          </Field>
        </View>
      </View>

      <Field label="Where is this shift?">
        {savedSites.length > 0 && (
          <View style={styles.chips}>
            <TouchableOpacity
              style={[styles.chip, siteSource === "saved" && styles.chipActive]}
              onPress={() => setSiteSource("saved")}
            >
              <Text style={[styles.chipText, siteSource === "saved" && styles.chipTextActive]}>
                Saved site
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.chip, siteSource === "new" && styles.chipActive]}
              onPress={() => setSiteSource("new")}
            >
              <Text style={[styles.chipText, siteSource === "new" && styles.chipTextActive]}>
                New place
              </Text>
            </TouchableOpacity>
          </View>
        )}
        {siteSource === "saved" && savedSites.length > 0 ? (
          <View style={[styles.chips, { marginTop: spacing.sm }]}>
            {savedSites.map((s) => (
              <TouchableOpacity
                key={s.id}
                style={[styles.chip, selectedSiteId === s.id && styles.chipActive]}
                onPress={() => setSelectedSiteId(s.id)}
              >
                <Text style={[styles.chipText, selectedSiteId === s.id && styles.chipTextActive]}>
                  {s.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : (
          <TextInput
            style={[styles.input, savedSites.length > 0 && { marginTop: spacing.sm }]}
            value={location}
            onChangeText={setLocation}
            placeholder="Site address or venue name"
            placeholderTextColor={colors.textMuted}
          />
        )}
      </Field>

      <Field label="Brief notes (optional)">
        <TextInput
          style={[styles.input, styles.multiline]}
          value={notes}
          onChangeText={setNotes}
          placeholder="Attire, access, reporting instructions…"
          placeholderTextColor={colors.textMuted}
          multiline
        />
      </Field>

      <View style={styles.infoNote}>
        <Text style={styles.infoText}>
          {mode === "board"
            ? "No upfront payment — this posts to the marketplace for nearby guards to claim. You settle pay through your own payroll."
            : "Roster shifts are assigned to your own guards. Pay is handled through your agency payroll, not the platform."}
        </Text>
      </View>

      {error && (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      <TouchableOpacity
        style={[styles.submit, submitting && { opacity: 0.6 }]}
        activeOpacity={0.85}
        onPress={submit}
        disabled={submitting}
      >
        <Text style={styles.submitText}>{submitting ? "Posting…" : submitLabel}</Text>
      </TouchableOpacity>
    </View>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: spacing.lg },
  label: { ...typography.label, color: colors.textSecondary, marginBottom: spacing.xs },
  input: {
    paddingVertical: 14,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glass,
    color: colors.text,
    ...typography.body,
  },
  inputValue: { ...typography.body, color: colors.text },
  multiline: { minHeight: 90, textAlignVertical: "top" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.accentSoft, borderColor: colors.borderActive },
  chipText: { ...typography.label, color: colors.textMuted },
  chipTextActive: { color: colors.accent },
  timeRow: { flexDirection: "row", gap: spacing.md },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glass,
    paddingHorizontal: spacing.sm,
    height: 50,
  },
  stepBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  stepBtnText: { ...typography.title, color: colors.accent },
  stepValue: { ...typography.titleCard, color: colors.text },
  infoNote: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderActive,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  infoText: { ...typography.caption, color: colors.accentLight },
  errorBox: {
    backgroundColor: colors.errorSoft,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.error,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  errorText: { ...typography.bodySmall, color: colors.errorLight },
  submit: { backgroundColor: colors.accent, paddingVertical: 16, borderRadius: radius.md, alignItems: "center" },
  submitText: { ...typography.body, color: colors.textInverse, fontWeight: "700" },
});
