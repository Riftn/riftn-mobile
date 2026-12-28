import { Platform, Share } from "react-native";
import * as FileSystem from "expo-file-system/legacy";

/** Hand a spreadsheet to the phone. False when the person backed out. */
export async function saveReport(name: string, csv: string): Promise<boolean> {
  const text = `\ufeff${csv}`;
  if (Platform.OS === "android") {
    // Android's share sheet only carries text, so the file goes in a folder they pick.
    const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
    if (!permission.granted) return false;
    const target = await FileSystem.StorageAccessFramework.createFileAsync(permission.directoryUri, name, "text/csv");
    await FileSystem.writeAsStringAsync(target, text);
    return true;
  }
  const file = `${FileSystem.cacheDirectory}${name}.csv`;
  await FileSystem.writeAsStringAsync(file, text);
  const shared = await Share.share({ url: file });
  return shared.action !== Share.dismissedAction;
}
