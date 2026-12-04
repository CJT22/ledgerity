/**
 * The one curve every line and area chart in the app uses, so they all look alike.
 *
 * Monotone smooths between points without overshooting: the line never goes above or below
 * the real values on either side of it. Peaks, low points and amounts in tooltips stay exact;
 * only the path between two dates is eased instead of drawn as a step.
 */
export const CHART_CURVE = 'monotone' as const;
