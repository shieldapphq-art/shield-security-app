import { Tabs, Redirect } from "expo-router";
import { StyleSheet } from "react-native";
import { colors } from "../../theme";
import { PremiumTabBar } from "../../components/navigation/PremiumTabBar";
import { useAuthStore } from "../../stores";

export default function TabsLayout() {
  const { loaded, agencyId, venueId, profileRole } = useAuthStore();

  // Agencies / venues must never sit in the guard Explore shell — even if the
  // agency/venue row hasn't hydrated yet, profile.role is enough to bounce them.
  if (loaded && (agencyId || profileRole === "agency")) {
    return <Redirect href="/(agency)/home" />;
  }
  if (loaded && (venueId || profileRole === "venue")) {
    return <Redirect href="/(venue)/home" />;
  }

  return (
    <Tabs
      initialRouteName="explore"
      screenOptions={{
        headerShown: false,
        tabBarStyle: styles.tabBarHidden, // Hide default tab bar
        // Prevent white gaps above/below tab screens (status bar + home indicator).
        sceneStyle: { backgroundColor: colors.background },
      }}
      tabBar={(props) => <PremiumTabBar {...props} />}
    >
      <Tabs.Screen 
        name="explore" 
        options={{ 
          title: "Explore", 
        }} 
      />
      <Tabs.Screen 
        name="messages" 
        options={{ 
          title: "Messages", 
        }} 
      />
      <Tabs.Screen 
        name="payments" 
        options={{ 
          title: "Payments", 
        }} 
      />
      <Tabs.Screen 
        name="account" 
        options={{ 
          title: "Account", 
        }} 
      />
      <Tabs.Screen 
        name="settings" 
        options={{ 
          title: "Settings", 
        }} 
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBarHidden: {
    position: "absolute",
    backgroundColor: "transparent",
    borderTopWidth: 0,
    elevation: 0,
    height: 0,
  },
});
