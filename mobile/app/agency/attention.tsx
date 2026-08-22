import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { colors, typography, spacing } from "../../theme";
import { AGENCY_HOME, backOr } from "../../lib/navigation";
import { useAgencyId } from "../../hooks/useAgencyId";
import { AttentionInboxList } from "../../components/agency/AttentionInboxList";

export default function AttentionInboxScreen() {
  const insets = useSafeAreaInsets();
  const { userId } = useAgencyId();

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => backOr(AGENCY_HOME)} style={styles.back}>
          <Text style={styles.link}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Needs attention</Text>
        <Text style={styles.sub}>SOS alerts, cover sourcing, attendance, and other actions.</Text>
      </View>
      {userId ? (
        <View style={styles.listWrap}>
          <AttentionInboxList userId={userId} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: spacing.lg, marginBottom: spacing.md },
  back: { paddingVertical: spacing.sm, alignSelf: "flex-start" },
  link: { ...typography.label, color: colors.accent },
  title: { ...typography.display, color: colors.text },
  sub: { ...typography.bodySmall, color: colors.textMuted, marginTop: 4 },
  listWrap: { flex: 1, paddingHorizontal: spacing.lg },
});
