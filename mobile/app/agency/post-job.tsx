import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useAgencyId } from "../../hooks/useAgencyId";
import { AGENCY_HOME, backOr } from "../../lib/navigation";
import { AgencyPostJobWizard } from "../../components/agency/AgencyPostJobWizard";
import { AgencyStackShell } from "../../components/agency/AgencyChrome";

export default function PostJob() {
  const { agencyId } = useAgencyId();

  if (!agencyId) {
    return (
      <AgencyStackShell>
        <View style={styles.container} />
      </AgencyStackShell>
    );
  }

  return (
    <AgencyStackShell>
      <AgencyPostJobWizard
        agencyId={agencyId}
        onCancel={() => backOr(AGENCY_HOME)}
        onSuccess={(bookingId) => router.replace(`/agency/booking/${bookingId}`)}
      />
    </AgencyStackShell>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
