import { ExtractedColor, ColorCategoryGroup } from '../types';
import { rgbToHex } from '../utils/colorUtils';
import { deduplicateColors } from '../utils/dedup';
import { resolveVariableAlias } from './variableResolver';

/** Check if a node or any of its ancestors has a name starting with "@i" */
function hasIgnorePrefix(node: BaseNode): boolean {
  let current: BaseNode | null = node;
  while (current && 'name' in current) {
    if ((current as SceneNode).name.startsWith('@i')) return true;
    current = current.parent;
  }
  return false;
}

export async function extractColors(node: SceneNode): Promise<ExtractedColor[]> {
  const allNodes = (node as FrameNode).findAll(() => true);
  const rawColors: ExtractedColor[] = [];

  for (const child of allNodes) {
    // Skip nodes with "@i" prefix in their name or any ancestor
    if (hasIgnorePrefix(child)) continue;
    // Extract fills
    if ('fills' in child && Array.isArray(child.fills)) {
      const fills = child.fills as readonly Paint[];
      for (let i = 0; i < fills.length; i++) {
        const fill = fills[i];
        if (fill.type !== 'SOLID' || fill.visible === false) continue;

        const color = fill.color;
        const opacity = fill.opacity ?? 1;

        let variableName: string | undefined;
        let variableCollectionName: string | undefined;

        // Check for bound variables
        if ('boundVariables' in child && child.boundVariables) {
          const bv = child.boundVariables as Record<string, unknown>;
          const fillBindings = bv['fills'] as VariableAlias[] | undefined;
          if (fillBindings && fillBindings[i]) {
            const resolved = await resolveVariableAlias(fillBindings[i]);
            if (resolved) {
              variableName = resolved.name;
              variableCollectionName = resolved.collectionName;
            }
          }
        }

        rawColors.push({
          r: color.r,
          g: color.g,
          b: color.b,
          a: opacity,
          hex: rgbToHex(color.r, color.g, color.b),
          variableName,
          variableCollectionName,
          source: 'fill',
        });
      }
    }

    // Extract strokes
    if ('strokes' in child && Array.isArray(child.strokes)) {
      const strokes = child.strokes as readonly Paint[];
      for (let i = 0; i < strokes.length; i++) {
        const stroke = strokes[i];
        if (stroke.type !== 'SOLID' || stroke.visible === false) continue;

        const color = stroke.color;
        const opacity = stroke.opacity ?? 1;

        let variableName: string | undefined;
        let variableCollectionName: string | undefined;

        if ('boundVariables' in child && child.boundVariables) {
          const bv = child.boundVariables as Record<string, unknown>;
          const strokeBindings = bv['strokes'] as VariableAlias[] | undefined;
          if (strokeBindings && strokeBindings[i]) {
            const resolved = await resolveVariableAlias(strokeBindings[i]);
            if (resolved) {
              variableName = resolved.name;
              variableCollectionName = resolved.collectionName;
            }
          }
        }

        rawColors.push({
          r: color.r,
          g: color.g,
          b: color.b,
          a: opacity,
          hex: rgbToHex(color.r, color.g, color.b),
          variableName,
          variableCollectionName,
          source: 'stroke',
        });
      }
    }
  }

  return deduplicateColors(rawColors);
}

export function categorizeColors(
  colors: ExtractedColor[],
  preserveExistingCategories: boolean = false
): ColorCategoryGroup[] {
  const categoryMap = new Map<string, ExtractedColor[]>();

  for (const color of colors) {
    let category: string;

    if (preserveExistingCategories && color.category) {
      // AI already assigned categories — use them
      category = color.category;
    } else {
      // Heuristic: detect hue, then check variable name
      category = getHueCategory(color);
      if (color.variableName) {
        const varCategory = inferCategoryFromVarName(color.variableName);
        if (varCategory) category = varCategory;
      }
      color.category = category;
    }

    const existing = categoryMap.get(category) ?? [];
    existing.push(color);
    categoryMap.set(category, existing);
  }

  const groups: ColorCategoryGroup[] = [];
  for (const [category, catColors] of categoryMap) {
    if (!preserveExistingCategories) {
      // Sort within group: darkest first (highest shade number = lowest effective lightness)
      // Factor in opacity: low opacity on white bg = lighter effective color
      catColors.sort((a, b) => {
        const lA = getEffectiveLightness(a);
        const lB = getEffectiveLightness(b);
        return lA - lB; // darkest first (lowest lightness first)
      });

      // Assign shade token names for colors without variable names
      assignShadeNames(category, catColors);
    }
    // When preserveExistingCategories, AI already set tokenNames + ordering

    groups.push({ category, colors: catColors });
  }

  if (!preserveExistingCategories) {
    // Sort groups by hue wheel order, neutrals/grays last
    const hueOrder = ['Red', 'Orange', 'Yellow', 'Green', 'Teal', 'Cyan', 'Blue', 'Purple', 'Pink', 'Neutral', 'Black & White'];
    groups.sort((a, b) => {
      const aIdx = hueOrder.indexOf(a.category);
      const bIdx = hueOrder.indexOf(b.category);
      if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
      if (aIdx !== -1) return -1;
      if (bIdx !== -1) return 1;
      return a.category.localeCompare(b.category);
    });
  }
  // When preserveExistingCategories, the colors are already ordered by AI sort values

  return groups;
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;

  if (max === min) return { h: 0, s: 0, l };

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;

  return { h: h * 360, s, l };
}

function getHueCategory(color: ExtractedColor): string {
  const { h, s, l } = rgbToHsl(color.r, color.g, color.b);

  // Near black or white
  if (l < 0.05 || l > 0.95) return 'Black & White';
  // Grays (very low saturation)
  if (s < 0.1) return 'Neutral';

  // Map hue to color name
  if (h < 15 || h >= 345) return 'Red';
  if (h < 40) return 'Orange';
  if (h < 65) return 'Yellow';
  if (h < 160) return 'Green';
  if (h < 185) return 'Teal';
  if (h < 200) return 'Cyan';
  if (h < 260) return 'Blue';
  if (h < 300) return 'Purple';
  return 'Pink';
}

/**
 * Computes effective lightness factoring in opacity.
 * A color at low opacity over a white background appears lighter.
 * effectiveL = alpha * colorL + (1 - alpha) * 1.0  (blend with white)
 */
function getEffectiveLightness(color: ExtractedColor): number {
  const { l } = rgbToHsl(color.r, color.g, color.b);
  return color.a * l + (1 - color.a) * 1.0;
}

/**
 * Assigns shade token names (e.g., green-500, green-300) based on effective lightness.
 * Opacity is factored in — low opacity = lighter effective shade.
 * Standard shade scale: 50 (lightest) → 900 (darkest), 500 = base vivid.
 */
function assignShadeNames(category: string, colors: ExtractedColor[]): void {
  const prefix = category.toLowerCase().replace(/\s+&\s+/g, '-').replace(/\s+/g, '-');
  const shadeSteps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];

  // Sort a copy by effective lightness descending (lightest = 50, darkest = 900)
  const byLightness = [...colors].sort((a, b) => {
    return getEffectiveLightness(b) - getEffectiveLightness(a); // lightest first
  });

  const shadeMap = new Map<ExtractedColor, number>();
  for (let i = 0; i < byLightness.length; i++) {
    // Map index to shade step
    const stepIndex = colors.length === 1
      ? 4 // single color → 500
      : Math.round((i / (byLightness.length - 1)) * (shadeSteps.length - 1));
    shadeMap.set(byLightness[i], shadeSteps[stepIndex]);
  }

  // Assign token names — always use shade-based names for consistency
  // (variableName doesn't differentiate opacity variants of the same color)
  for (const color of colors) {
    const shade = shadeMap.get(color) ?? 500;
    color.tokenName = `${prefix}-${shade}`;
  }
}

function inferCategoryFromVarName(name: string): string | null {
  const lower = name.toLowerCase();
  const colorNames: [string, string][] = [
    ['red', 'Red'], ['orange', 'Orange'], ['yellow', 'Yellow'],
    ['green', 'Green'], ['teal', 'Teal'], ['cyan', 'Cyan'],
    ['blue', 'Blue'], ['purple', 'Purple'], ['violet', 'Purple'],
    ['pink', 'Pink'], ['magenta', 'Pink'], ['gray', 'Neutral'],
    ['grey', 'Neutral'], ['neutral', 'Neutral'],
  ];
  for (const [keyword, category] of colorNames) {
    if (lower.includes(keyword)) return category;
  }
  return null;
}
