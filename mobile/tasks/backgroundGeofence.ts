import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { GeofencingEventType } from "expo-location";
import { BACKGROUND_GEOFENCE_TASK } from "../constants/locationTask";
import {
  processLocationUpdate,
  resumeTrackingAfterWake,
} from "../services/location";

if (!TaskManager.isTaskDefined(BACKGROUND_GEOFENCE_TASK)) {
  TaskManager.defineTask(BACKGROUND_GEOFENCE_TASK, async ({ data, error }) => {
    if (error) {
      console.warn("[Background Geofence] Task error:", error);
      return;
    }
    if (!data) return;

    const { eventType, region } = data as {
      eventType: GeofencingEventType;
      region: Location.LocationRegion;
    };

    const label =
      eventType === GeofencingEventType.Enter
        ? "enter"
        : eventType === GeofencingEventType.Exit
          ? "exit"
          : "unknown";
    console.log(
      `[Background Geofence] ${label} region=${region?.identifier ?? "?"} — resuming tracking`,
    );

    try {
      await resumeTrackingAfterWake();
      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      await processLocationUpdate(current);
    } catch (err) {
      console.warn("[Background Geofence] Resume failed:", err);
    }
  });
}
