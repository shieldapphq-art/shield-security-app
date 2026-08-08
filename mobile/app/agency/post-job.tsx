import { router } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, typography, spacing } from "../../theme";
import { AGENCY_HOME, backOr } from "../../lib/navigation";
import { useAgencyId } from "../../hooks/useAgencyId";
import { postJobToBoard } from "../../lib/agency";
import { JobComposer, type JobComposerValues } from "../../components/agency/JobComposer";

export default function PostJob() {
  const insets = useSafeAreaInsets();
  const { agencyId } = useAgencyId();
  const [submitting, setSubmitting] = useState(false);

  const submit = useCallback(
    async (v: JobComposerValues) => {
      if (!agencyId) return;
      setSubmitting(true);
      try {
        await postJobToBoard(agencyId, {
          event_name: v.event_name,
          event_date: v.date,
          start_time: v.start_time,
          end_time: v.end_time,
          role: v.role,
          hourly_rate: v.hourly_rate,
          count: v.count,
          location_text: v.location_text,
          notes: v.notes,
        });
        Alert.alert("Job posted", "Your job is live on the board. Nearby guards have been notified.", [
          { text: "Done", onPress: () => router.replace("/(agency)/bookings") },
        ]);
      } catch (e) {
        Alert.alert("Couldn't post job", e instanceof Error ? e.message : "Please try again.");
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
        <Text style={styles.title}>Post a job</Text>
        <Text style={styles.subtitle}>Open to any nearby guard on the marketplace.</Text>
        <View style={{ height: spacing.lg }} />
        <JobComposer mode="board" submitLabel="Post job to board" submitting={submitting} onSubmit={submit} />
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
