import { createContext, useContext } from "react";
import { Platform } from "react-native";

/** Whether the page around it reaches the bottom of the window, behind the phone's own buttons (Android). */
export const BehindButtonsContext = createContext(false);
export const useBehindButtons = () => useContext(BehindButtonsContext) && Platform.OS === "android";
