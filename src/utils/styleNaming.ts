import { ExtractedTextStyle } from '../types';
import { buildSizeTierMap } from './sizeTiers';

/**
 * Single source of truth for all text style naming.
 *
 * Computes two names for each style:
 *   - computedLabel:     flat display name (e.g., "Body Text Small")
 *                        used in the style guide visual (typeset column)
 *   - computedStyleName: grouped Figma style name (e.g., "Body Text / Body Text Small")
 *                        used when creating local Figma Text Styles
 *
 * Both generators import these pre-computed names so they always match.
 */
export function computeAllStyleNames(styles: ExtractedTextStyle[]): void {
  const tierMap = buildSizeTierMap(styles);

  // ── Step 1: assign base labels ──
  const baseLabelGroups = new Map<string, ExtractedTextStyle[]>();
  for (const style of styles) {
    // If AI already assigned a textStyleName, use it directly as the label
    if (style.textStyleName) {
      style.computedLabel = style.textStyleName;
      continue;
    }
    const base = getBaseLabel(style, tierMap);
    style.computedLabel = base;
    const group = baseLabelGroups.get(base) ?? [];
    group.push(style);
    baseLabelGroups.set(base, group);
  }

  // ── Step 2: disambiguate duplicates (same label → append weight, then family) ──
  for (const [_base, group] of baseLabelGroups) {
    if (group.length <= 1) continue;

    // 2a: try weight disambiguation
    const weights = new Set(group.map(s => s.fontWeight));
    if (weights.size > 1) {
      for (const s of group) {
        if (s.fontWeight !== 400) {
          s.computedLabel = `${s.computedLabel} / ${weightToName(s.fontWeight)}`;
        }
      }
    }

    // 2b: still duplicated? → font family (only if ≥2 families exist)
    const families = new Set(group.map(s => s.fontFamily));
    if (families.size > 1) {
      appendLabelDisambiguator(group, s => s.fontFamily);
    }
  }

  // ── Step 3: compute grouped Figma style names ──
  for (const style of styles) {
    const label = style.computedLabel!;
    const groupName = deriveGroup(label);
    style.computedStyleName = `${groupName} / ${label}`;
  }
}

// ─── Helpers ────────────────────────────────────────────────────────

/**
 * Infer a type scale label from a name (layer name, text style name, or user notes).
 * Only matches pure typography scale keywords (h1, body, caption, etc.)
 * — NOT section/context names (hero, title, quote, etc.)
 */
function inferTypeScaleLabel(name: string): string | null {
  const lower = name.toLowerCase().trim();

  // Direct heading matches: "h1", "h2", etc.
  const headingMatch = lower.match(/^h(\d)$/);
  if (headingMatch) return `H${headingMatch[1]}`;

  // "heading 1", "heading2", etc.
  const headingNumMatch = lower.match(/^heading\s*(\d)$/);
  if (headingNumMatch) return `H${headingNumMatch[1]}`;

  const patternMap: [RegExp, string][] = [
    [/^display$/i, 'H1'],
    // Body variants with size modifiers
    [/^body\s*(text|copy)?\s*(x-?large|xlg|xl)$/i, 'Body Text XLarge'],
    [/^body\s*(text|copy)?\s*(large|lg)$/i, 'Body Text Large'],
    [/^body\s*(text|copy)?\s*(medium|md)$/i, 'Body Text Medium'],
    [/^body\s*(text|copy)?\s*(small|sm)$/i, 'Body Text Small'],
    [/^body\s*(text|copy)?\s*(x-?small|xsm|xs)$/i, 'Body Text XSmall'],
    [/^body(\s*(text|copy))?$/i, 'Body Text'],
    [/^paragraph$/i, 'Body Text'],
    // Caption with optional size
    [/^caption\s*(large|lg|medium|md|small|sm)?$/i, 'Caption'],
    // Overline with optional size
    [/^overline\s*(large|lg|medium|md|small|sm)?$/i, 'Overline'],
    // Label with optional size
    [/^label\s*(large|lg|medium|md|small|sm)?$/i, 'Label'],
    // Button with optional size
    [/^button\s*(text|label)?\s*(large|lg|medium|md|small|sm)?$/i, 'Button Label'],
    [/^link(\s*(text))?$/i, 'Link Text'],
    [/^footnote$/i, 'Footnote'],
  ];

  for (const [pattern, label] of patternMap) {
    if (pattern.test(lower)) return label;
  }

  return null;
}

function toTitleCase(str: string): string {
  return str
    .toLowerCase()
    .split(/\s+/)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function getBaseLabel(style: ExtractedTextStyle, tierMap?: Map<number, string>): string {
  // 0. User notes from duplicate modal — use directly
  if (style.notes) {
    const hint = inferTypeScaleLabel(style.notes);
    if (hint) return hint;
    return toTitleCase(style.notes);
  }

  // 1. Check text style name for type scale keywords
  if (style.textStyleName) {
    const hint = inferTypeScaleLabel(style.textStyleName);
    if (hint) return hint;
  }

  // 2. Check layer name for type scale keywords
  if (style.nodeName) {
    const hint = inferTypeScaleLabel(style.nodeName);
    if (hint) return hint;
  }

  // 3. Links
  if (style.isLink) return 'Link Text';

  // 4. Dynamic tier map (adapts to each project's size scale)
  if (tierMap) {
    return tierMap.get(style.fontSize) ?? 'Body Text';
  }

  return 'Body Text';
}

/** Derive a group folder from the label. */
function deriveGroup(label: string): string {
  if (/^H\d$/.test(label)) return 'Headings';
  if (label.includes('Link')) return 'Links';
  if (label.includes('Body')) return 'Body Text';
  return 'Others';
}

function weightToName(weight: number): string {
  const map: Record<number, string> = {
    100: 'Thin', 200: 'Extra Light', 300: 'Light', 400: 'Regular',
    500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'Extra Bold', 900: 'Black',
  };
  return map[weight] ?? `${weight}`;
}

/**
 * For styles in a group that still share the same computedLabel,
 * append a disambiguator value.
 */
function appendLabelDisambiguator(
  group: ExtractedTextStyle[],
  getValue: (s: ExtractedTextStyle) => string
): void {
  const counts = new Map<string, number>();
  for (const s of group) {
    const label = s.computedLabel!;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const dupes = new Set([...counts].filter(([, c]) => c > 1).map(([l]) => l));
  if (dupes.size > 0) {
    for (const s of group) {
      if (dupes.has(s.computedLabel!)) {
        s.computedLabel = `${s.computedLabel} / ${getValue(s)}`;
      }
    }
  }
}
