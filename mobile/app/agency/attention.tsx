import { StyleSheet, View } from "react-native";
import { spacing } from "../../theme";
import { AGENCY_HOME, backOr } from "../../lib/navigation";
import { useAgencyId } from "../../hooks/useAgencyId";
import { AttentionInboxList } from "../../components/agency/AttentionInboxList";
import { AgencyStackHeader, AgencyStackShell } from "../../components/agency/AgencyChrome";

export default function AttentionInboxScreen() {
  const { userId } = useAgencyId();

  return (
    <AgencyStackShell>
      <AgencyStackHeader
        backLabel="Back"
        onBack={() => backOr(AGENCY_HOME)}
        eyebrow="Operations"
        title="Needs attention"
        subtitle="SOS alerts, cover sourcing, attendance, and other actions."
      />
      {userId ? (
        <View style={styles.listWrap}>
          <AttentionInboxList userId={userId} />
        </View>
      ) : null}
    </AgencyStackShell>
  );
}

const styles = StyleSheet.create({
  listWrap: { flex: 1, paddingHorizontal: spacing.lg },
});
