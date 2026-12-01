/*
 * CSS3/SVG named colors used by the legacy `subjectColors` config option
 * (kept for backwards compatibility with the old ICS COLOR property), mapped
 * to hex so they can be used as a Google Calendar label `backgroundColor`.
 * Only the names actually in use are listed here - pass a "#rrggbb" value
 * directly in subjectColors to use any other color, it is returned as-is.
 */
const CSS3_NAMED_COLORS: Record<string, string> = {
  red: "#ff0000",
  green: "#008000",
  blue: "#0000ff",
  yellow: "#ffff00",
  orange: "#ffa500",
  purple: "#800080",
  pink: "#ffc0cb",
  brown: "#a52a2a",
  gray: "#808080",
  grey: "#808080",
  teal: "#008080",
  coral: "#ff7f50",
  darkblue: "#00008b",
  black: "#000000",
  white: "#ffffff",
  cyan: "#00ffff",
  magenta: "#ff00ff",
  lime: "#00ff00",
  navy: "#000080",
  olive: "#808000",
  maroon: "#800000",
  gold: "#ffd700",
  indigo: "#4b0082",
  violet: "#ee82ee",
  turquoise: "#40e0d0",
  salmon: "#fa8072",
  khaki: "#f0e68c",
  crimson: "#dc143c",
  chocolate: "#d2691e",
  darkgreen: "#006400",
  darkred: "#8b0000",
  lightblue: "#add8e6",
  lightgreen: "#90ee90",
};

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

/*
 * Resolves a `subjectColors` config value (either a CSS3 color name or an
 * already-valid "#rrggbb" hex string) to a hex string Google Calendar Labels
 * accept. Returns undefined if the value can't be resolved, logging a
 * warning so misconfigurations are visible instead of silently ignored.
 */
export function resolveColorHex(value: string): string | undefined {
  const trimmed = value.trim();
  if (HEX_COLOR_RE.test(trimmed)) return trimmed.toLowerCase();

  const named = CSS3_NAMED_COLORS[trimmed.toLowerCase()];
  if (named) return named;

  console.warn(
    `[google] Unknown color "${value}" in subjectColors - use a "#rrggbb" hex value or one of: ${Object.keys(
      CSS3_NAMED_COLORS,
    ).join(", ")}`,
  );
  return undefined;
}
