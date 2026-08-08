import { router } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, typography, spacing } from "../../theme";
import { AGENCY_HOME, backOr } from "../../lib/navigation";
import { useAgencyId } from "../../hooks/useAgencyId";
import { scheduleShift } from "../../lib/agency";
import { JobComposer, type JobComposerValues } from "../../components/agency/JobComposer";

export default function Scheduler() {
  const insets = useSafeAreaInsets();
  const { agencyId } = useAgencyId();
  const [submitting, setSubmitting] = useState(false);

  const submit = useCallback(
    async (v: JobComposerValues) => {
      if (!agencyId) return;
      setSubmitting(true);
      try {
        const res: any = await scheduleShift({
          event_name: v.event_name,
          date: v.date,
          start_time: v.start_time,
          end_time: v.end_time,
          role: v.role,
          hourly_rate: v.hourly_rate,
          count: v.count,
          location_text: v.location_text,
          notes: v.notes,
        });
        Alert.alert(
          "Shifts scheduled",
          "Roster shifts created. Assign your guards from the booking.",
          [
            {
              text: "Open booking",
              onPress: () =>
                res?.booking_id
                  ? router.replace(`/agency/booking/${res.booking_id}`)
                  : router.replace("/(agency)/bookings"),
            },
          ],
        );
      } catch (e) {
        Alert.alert("Couldn't schedule", e instanceof Error ? e.message : "Please try again.");
      } finally {
        setSubmitting(false);
      }
    },
    [agencyId],
  );

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: 48 }}
        keyboardShouldPersistTaps="handled"
      >
        <TouchableOpacity onPress={() => backOr(AGENCY_HOME)} style={styles.back}>
          <Text style={styles.link}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Schedule shifts</Text>
        <Text style={styles.subtitle}>Create roster shifts for your own guards.</Text>
        <View style={{ height: spacing.lg }} />
        <JobComposer mode="roster" submitLabel="Create roster shifts" submitting={submitting} onSubmit={submit} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  back: { paddingVertical: spacing.sm, alignSelf: "flex-start" },
  link: { ...typography.label, color: colors.accent },
  title: { ...typography.display, color: colors.text, marginTop: spacing.sm },
  subtitle: { ...typography.bodySmall, color: colors.textMuted, marginTop: 4 },
});
