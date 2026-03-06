/**
 * Dynamically assigns type scale labels (H1-H6, Body Text, Caption, etc.)
 * based on the actual distribution of font sizes in the extracted styles.
 * Adapts to any project's sizing scheme instead of using fixed pixel thresholds.
 */
export function buildSizeTierMap(
  styles: { fontSize: number; isLink?: boolean }[]
): Map<number, string> {
  const map = new Map<number, string>();

  // Get distinct sizes from non-link styles, sorted ascending
  const nonLinkSizes = styles.filter(s => !s.isLink).map(s => s.fontSize);
  const ascending = [...new Set(nonLinkSizes)].sort((a, b) => a - b);

  if (ascending.length === 0) return map;
  if (ascending.length === 1) {
    map.set(ascending[0], 'Body Text');
    return map;
  }
  if (ascending.length === 2) {
    map.set(ascending[1], 'H1');
    map.set(ascending[0], 'Body Text');
    return map;
  }

  // Find the natural split between body text and headings.
  // Body text sizes are closely spaced (e.g., 12, 14, 16).
  // Headings have larger jumps (e.g., 24, 32, 48).
  // Walk from smallest to largest: detect where the step roughly doubles.
  let splitIndex = -1;
  let prevStep = ascending[1] - ascending[0];

  for (let i = 1; i < ascending.length - 1; i++) {
    const step = ascending[i + 1] - ascending[i];
    if (prevStep > 0 && step >= prevStep * 1.8) {
      splitIndex = i; // ascending[0..i] = body, ascending[i+1..] = headings
      break;
    }
    prevStep = step;
  }

  let headingDesc: number[];
  let bodyDesc: number[];

  if (splitIndex >= 0 && splitIndex < ascending.length - 2) {
    bodyDesc = ascending.slice(0, splitIndex + 1).reverse();
    headingDesc = ascending.slice(splitIndex + 1).reverse();
  } else {
    headingDesc = [];
    bodyDesc = [];
  }

  // Validate: at least 2 headings and 1 body size
  if (headingDesc.length < 2 || bodyDesc.length < 1) {
    const desc = [...ascending].reverse();
    // Wide range (e.g., 12-64px) → more sizes are headings
    // Narrow range (e.g., 14-24px) → split roughly evenly
    const wideRange = desc[0] / desc[desc.length - 1] > 2;
    const headingCount = wideRange
      ? Math.max(2, Math.min(6, desc.length - 1))
      : Math.max(2, Math.min(6, Math.ceil(desc.length * 0.5)));
    headingDesc = desc.slice(0, headingCount);
    bodyDesc = desc.slice(headingCount);
  }

  // Cap headings at 6
  if (headingDesc.length > 6) {
    bodyDesc = [...headingDesc.slice(6), ...bodyDesc];
    headingDesc = headingDesc.slice(0, 6);
  }

  // Assign H1-H6
  const headingLabels = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6'];
  for (let i = 0; i < headingDesc.length; i++) {
    map.set(headingDesc[i], headingLabels[i]);
  }

  // Assign body/caption labels (descending order = largest body first)
  const bodyLabels = ['Body Text Large', 'Body Text Medium', 'Body Text Small'];
  for (let i = 0; i < bodyDesc.length; i++) {
    if (i < bodyLabels.length) {
      map.set(bodyDesc[i], bodyLabels[i]);
    } else {
      map.set(bodyDesc[i], 'Caption');
    }
  }

  return map;
}
