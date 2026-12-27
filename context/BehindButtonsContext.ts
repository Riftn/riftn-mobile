import { createContext, useContext } from "react";

/** Whether the page around it reaches the bottom of the window, behind the phone's own buttons or home line. */
export const BehindButtonsContext = createContext(false);
export const useBehindButtons = () => useContext(BehindButtonsContext);
