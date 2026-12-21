// Categorical colours in their fixed, validated order. Colour follows the
// entity's position in the data, never its rank after sorting or filtering.
export const SERIES_COLORS = Array.from({ length: 8 }, (_, i) => `var(--series-${i + 1})`);
export const MAX_SERIES = SERIES_COLORS.length;

export const seriesColor = (index: number) => SERIES_COLORS[index % MAX_SERIES]!;

/** A series that is context, not data: dashed and muted. */
export const GHOST_COLOR = "var(--muted-foreground)";
