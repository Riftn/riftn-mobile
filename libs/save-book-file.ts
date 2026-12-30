import * as FileSystem from "expo-file-system/legacy";
import { saveMessageFile } from "./saveMessageMedia";

/** Hand the author their book as a file. False when they backed out. */
export async function saveBookFile(file: { name: string; data: string }): Promise<boolean> {
  const uri = `${FileSystem.cacheDirectory}${file.name}`;
  await FileSystem.writeAsStringAsync(uri, file.data, { encoding: FileSystem.EncodingType.Base64 });
  return saveMessageFile(uri, file.name, "application/epub+zip");
}
