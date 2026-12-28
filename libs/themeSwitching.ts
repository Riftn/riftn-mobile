/** Whether the loading screen of a theme switch is up (components/ThemeCurtain). */
let switching = false;
export const isSwitchingTheme = () => switching;
export const setSwitchingTheme = (on: boolean) => { switching = on; };
