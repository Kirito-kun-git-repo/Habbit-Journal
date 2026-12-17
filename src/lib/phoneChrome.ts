import { TAB_BAR_HEIGHT } from "@/components/ui/BottomTabBar";

/** Just above the phone's tab bar: its height, the bottom safe area and an 8 px gap. */
export const ABOVE_TAB_BAR = `calc(${TAB_BAR_HEIGHT}px + env(safe-area-inset-bottom) + 8px)`;

/**
 * Set on <html> by the rest-timer pill, in px, while it floats above the tab
 * bar: its height plus an 8 px gap. Phone toasts add it, so they stack above
 * the pill and never cover it.
 */
export const PILL_LIFT_VAR = "--rest-pill-lift";

/** Where the phone toast stack starts. */
export const TOAST_BOTTOM = `calc(${ABOVE_TAB_BAR} + var(${PILL_LIFT_VAR}, 0px))`;

/** Where it starts instead while a sheet or the keyboard is up: under the top safe area. */
export const TOAST_TOP = "calc(env(safe-area-inset-top) + 8px)";
