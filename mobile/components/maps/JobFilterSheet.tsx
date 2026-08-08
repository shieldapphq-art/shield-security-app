/**
 * Job filter for the live map — pick which bookings' guards to show.
 *
 * Multi-select: an empty selection means "all jobs", which keeps the common
 * case (watch everything) a single tap away. Each row carries live counts so
 * you can tell at a glance which job needs attention before opening it.
 */

import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, radius, spacing, typography } from "../../theme";

export type MapJobOption = {
  /** Booking id, or NO_BOOKING for shifts with no booking attached. */
  id: string;
  name: string;
  site: string | null;
  /** Guards from this job currently plotted on the map. */
  total: number;
  onSite: number;
  sos: number;
};

export const NO_BOOKING = "__no_booking__";

type Props = {
  visible: boolean;
  jobs: MapJobOption[];
  /** Selected booking ids. Empty means every job. */
  selected: string[];
  onChange: (next: string[]) => void;
  onClose: () => void;
};

export function JobFilterSheet({ visible, jobs, selected, onChange, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const allSelected = selected.length === 0;

  const toggle = (id: string) => {
    if (selected.includes(id)) {
      onChange(selected.filter((s) => s !== id));
    } else {
      onChange([...selected, id]);
    }
  };

  const totalGuards = jobs.reduce((sum, j) => sum + j.total, 0);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]}>
        <View style={styles.grabber} />
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Track by job</Text>
            <Text style={styles.subtitle}>
              {jobs.length === 0
                ? "No live jobs right now"
                : `${jobs.length} live ${jobs.length === 1 ? "job" : "jobs"} · ${totalGuards} on map`}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.doneBtn}>
            <Text style={styles.doneText}>Done</Text>
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.list} contentContainerStyle={{ paddingBottom: spacing.sm }}>
          <TouchableOpacity
            style={[styles.row, allSelected && styles.rowActive]}
            onPress={() => onChange([])}
            activeOpacity={0.8}
          >
            <View style={[styles.check, allSelected && styles.checkOn]}>
              {allSelected && <Text style={styles.checkMark}>✓</Text>}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowName}>All jobs</Text>
              <Text style={styles.rowMeta}>Everyone currently reporting GPS</Text>
            </View>
          </TouchableOpacity>

          {jobs.map((job) => {
            const on = selected.includes(job.id);
            return (
              <TouchableOpacity
                key={job.id}
                style={[styles.row, on && styles.rowActive]}
                onPress={() => toggle(job.id)}
                activeOpacity={0.8}
              >
                <View style={[styles.check, on && styles.checkOn]}>
                  {on && <Text style={styles.checkMark}>✓</Text>}
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.rowTitleLine}>
                    <Text style={styles.rowName} numberOfLines={1}>
                      {job.name}
                    </Text>
                    {job.sos > 0 && (
                      <View style={styles.sosPill}>
                        <Text style={styles.sosPillText}>SOS</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {job.site ? `${job.site} · ` : ""}
                    {job.total} on map
                    {job.onSite > 0 ? ` · ${job.onSite} on site` : ""}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {!allSelected && (
          <TouchableOpacity style={styles.clearBtn} onPress={() => onChange([])}>
            <Text style={styles.clearText}>Clear filter — show all jobs</Text>
          </TouchableOpacity>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: {
    backgroundColor: "#0f141c",
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderTopWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    maxHeight: "72%",
  },
  grabber: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.2)",
    marginBottom: spacing.sm,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingBottom: spacing.sm,
  },
  title: { ...typography.titleCard, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  doneBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: colors.accent,
  },
  doneText: { ...typography.caption, color: "#04110f", fontWeight: "800" },
  list: { flexGrow: 0 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "transparent",
  },
  rowActive: {
    backgroundColor: "rgba(0,212,170,0.08)",
    borderColor: "rgba(0,212,170,0.35)",
  },
  rowTitleLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  checkMark: { fontSize: 13, fontWeight: "900", color: "#04110f" },
  rowName: { ...typography.body, color: colors.text, fontWeight: "700", flexShrink: 1 },
  rowMeta: { ...typography.caption, color: colors.textMuted, marginTop: 1 },
  sosPill: {
    backgroundColor: "#7f1d1d",
    borderColor: "#ef4444",
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  sosPillText: { fontSize: 10, fontWeight: "800", color: "#fecaca" },
  clearBtn: { alignItems: "center", paddingVertical: spacing.sm },
  clearText: { ...typography.caption, color: colors.accent, fontWeight: "700" },
});
