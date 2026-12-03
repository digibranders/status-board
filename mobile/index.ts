// Defines the background alert task before anything else, so it exists when Android starts the app for a push
import notifee from "react-native-notify-kit";
import "./src/core/push/task";
import "expo-router/entry";

// The library logs an error for background events when no handler is set. Taps are handled by expo-notifications.
notifee.onBackgroundEvent(async () => undefined);
