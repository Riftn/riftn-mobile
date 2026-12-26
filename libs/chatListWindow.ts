import { Platform } from "react-native";

// Leave a runway on both sides of variable-height messages, with smaller,
// more frequent Android batches so a single mount pass occupies less JS time.
export const chatListWindow = Platform.OS === "android"
  ? { windowSize: 9, maxToRenderPerBatch: 5, updateCellsBatchingPeriod: 24 }
  : { windowSize: 15, maxToRenderPerBatch: 10 };

export const communityListWindow = Platform.OS === "android"
  ? chatListWindow
  : { maxToRenderPerBatch: 20 };
