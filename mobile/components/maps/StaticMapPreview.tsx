/**
 * Non-interactive Mapbox snapshot with a single pin — used inside cards
 * (shift location, shared-location messages) where the map is a picture,
 * not a control. Parents handle taps on their own wrapper.
 */

import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Mapbox, { MAP_STYLE } from "../../lib/mapbox";
import { colors } from "../../theme";

type Props = {
  lat: number;
  lng: number;
  zoomLevel?: number;
  style?: StyleProp<ViewStyle>;
  pinColor?: string;
};

export function StaticMapPreview({ lat, lng, zoomLevel = 15, style, pinColor }: Props) {
  return (
    <Mapbox.MapView
      style={style}
      styleURL={MAP_STYLE}
      scrollEnabled={false}
      zoomEnabled={false}
      rotateEnabled={false}
      pitchEnabled={false}
      scaleBarEnabled={false}
      compassEnabled={false}
    >
      <Mapbox.Camera defaultSettings={{ centerCoordinate: [lng, lat], zoomLevel }} />
      <Mapbox.MarkerView coordinate={[lng, lat]} anchor={{ x: 0.5, y: 0.5 }} allowOverlap>
        <View style={styles.halo}>
          <View style={[styles.pin, { backgroundColor: pinColor ?? colors.accent }]} />
        </View>
      </Mapbox.MarkerView>
    </Mapbox.MapView>
  );
}

const styles = StyleSheet.create({
  halo: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(0,212,170,0.25)",
    alignItems: "center",
    justifyContent: "center",
  },
  pin: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: "#fff",
  },
});
