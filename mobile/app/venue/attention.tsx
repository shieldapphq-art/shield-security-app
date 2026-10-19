import { StyleSheet, View } from "react-native";
import { spacing } from "../../theme";
import { VENUE_HOME, backOr } from "../../lib/navigation";
import { useVenueId } from "../../hooks/useVenueId";
import { AttentionInboxList } from "../../components/agency/AttentionInboxList";
import { VenueStackHeader, VenueStackShell } from "../../components/venue/VenueChrome";

/**
 * Venue attention inbox — same notification rows as agency, venue destinations.
 * SOS / late / attendance land here so the door manager isn't hunting tabs.
 */
export default function VenueAttentionScreen() {
  const { userId } = useVenueId();

  return (
    <VenueStackShell>
      <VenueStackHeader
        backLabel="Back"
        onBack={() => backOr(VENUE_HOME)}
        eyebrow="Tonight"
        title="Needs attention"
        subtitle="SOS alerts, late arrivals, and attendance to confirm."
      />
      {userId ? (
        <View style={styles.listWrap}>
          <AttentionInboxList userId={userId} audience="venue" />
        </View>
      ) : null}
    </VenueStackShell>
  );
}

const styles = StyleSheet.create({
  listWrap: { flex: 1, paddingHorizontal: spacing.lg },
});
