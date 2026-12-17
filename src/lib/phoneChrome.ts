/** The bottom tab bar's full height in px, its top border included. The bottom safe area is added under it. */
export const TAB_BAR_HEIGHT = 56;

/** Just above the phone's tab bar: its height, the bottom safe area and an 8 px gap. */
export const ABOVE_TAB_BAR = `calc(${TAB_BAR_HEIGHT}px + env(safe-area-inset-bottom) + 8px)`;

/**
 * Set on <html> by the rest-timer pill, in px, while it floats above the tab
 * bar: its height plus an 8 px gap. Phone toasts add it, so they stack above
 * the pill and never cover it.
 */
export const PILL_LIFT_VAR = "--rest-pill-lift";

/**
 * `base` plus the pill's lift, for padding that keeps content clear of the
 * pill. The variable is unset while the pill is hidden, so it adds nothing.
 */
export const clearOfPill = (base: string) => `calc(${base} + var(${PILL_LIFT_VAR}, 0px))`;

/** Where the phone toast stack starts. */
export const TOAST_BOTTOM = clearOfPill(ABOVE_TAB_BAR);

/** What a phone view pads its bottom by: the tab bar, then the pill while it floats. */
export const MAIN_PAD_BOTTOM = clearOfPill(`${TAB_BAR_HEIGHT}px + env(safe-area-inset-bottom)`);

/** The pill's room at the bottom of a full-height sheet's scrolling body: the usual 1.25rem, then the pill. */
export const SHEET_BODY_PAD_BOTTOM = clearOfPill("1.25rem");

/**
 * Where the pill sits while a drawer sheet is up. A bottom sheet covers the
 * tab bar, so only the bottom safe area and a gap lie under the pill; the
 * sheet pads its bottom by the pill's lift to leave it room (see globals.css).
 */
export const ABOVE_SHEET_EDGE = "calc(env(safe-area-inset-bottom) + 8px)";

/** Where it starts instead while a sheet or the keyboard is up: under the top safe area. */
export const TOAST_TOP = "calc(env(safe-area-inset-top) + 8px)";
