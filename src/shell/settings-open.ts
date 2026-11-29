/**
 * UI-3 (D-381): the settings dialog lives in App, but it is opened from the profile menu, the #account page
 * and (during a game) the header gear. One window event keeps those callers free of App's state.
 */
export const OPEN_SETTINGS_EVENT = "yachtlab-open-settings";
export const openSettings = () => window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT));
