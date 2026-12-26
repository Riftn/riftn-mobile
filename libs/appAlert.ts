import { Alert, Platform, type AlertButton, type AlertOptions } from "react-native";

export type AppAlert = { title: string; message?: string; buttons: AlertButton[]; options?: AlertOptions };

/**
 * Android draws a system question as a plain white box with capitals, whatever
 * the app's theme. While the app's own pop-up is mounted (AppAlertHost), every
 * Alert.alert there opens that instead. iPhone keeps its system one, which
 * already follows light and dark.
 */
export function hostAppAlerts(show: (alert: AppAlert) => void): () => void {
  if (Platform.OS !== "android") return () => undefined;
  const system = Alert.alert;
  Alert.alert = (title, message, buttons, options) =>
    show({ title: title || "", message: message || undefined, buttons: buttons?.length ? buttons : [{}], options });
  return () => { Alert.alert = system; };
}
