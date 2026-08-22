import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useAgencyId } from "../../hooks/useAgencyId";
import { AGENCY_HOME, backOr } from "../../lib/navigation";
import { AgencyPostJobWizard } from "../../components/agency/AgencyPostJobWizard";
import { colors } from "../../theme";

export default function PostJob() {
  const { agencyId } = useAgencyId();

  if (!agencyId) {
    return <View style={styles.container} />;
  }

  return (
    <AgencyPostJobWizard
      agencyId={agencyId}
      onCancel={() => backOr(AGENCY_HOME)}
      onSuccess={(bookingId) => router.replace(`/agency/booking/${bookingId}`)}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
});
