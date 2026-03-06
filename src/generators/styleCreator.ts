import { ExtractedTextStyle, ExtractedColor } from '../types';
import { safeLoadFont } from '../utils/fontUtils';

/**
 * Creates reusable Figma Text Styles in the file.
 * Uses pre-computed style.computedStyleName from styleNaming.ts (single source of truth).
 * Uses async API (required by modern Figma plugin API).
 */
export async function createFigmaTextStyles(
  textStyles: ExtractedTextStyle[]
): Promise<number> {
  let created = 0;

  // Get existing styles once (async)
  const existingStyles = await figma.getLocalTextStylesAsync();
  const existingNames = new Set(existingStyles.map(s => s.name));

  for (const style of textStyles) {
    try {
      // Use pre-computed name from styleNaming.ts — same source as the style guide visual
      const name = style.computedStyleName ?? 'Body Text';

      if (existingNames.has(name)) continue;

      const font: FontName = { family: style.fontFamily, style: style.fontStyle };
      const loadedFont = await safeLoadFont(font);

      const textStyle = figma.createTextStyle();
      textStyle.name = name;
      textStyle.fontName = loadedFont;
      textStyle.fontSize = style.fontSize;

      if (style.lineHeight.unit !== 'AUTO') {
        textStyle.lineHeight = {
          value: style.lineHeight.value,
          unit: style.lineHeight.unit as 'PIXELS' | 'PERCENT',
        };
      }

      if (style.letterSpacing.value !== 0) {
        textStyle.letterSpacing = {
          value: style.letterSpacing.value,
          unit: style.letterSpacing.unit as 'PIXELS' | 'PERCENT',
        };
      }

      existingNames.add(name);
      created++;
    } catch (e) {
      console.error(`Failed to create text style: ${e}`);
    }
  }

  return created;
}

/**
 * Creates reusable Figma Paint Styles (color styles) in the file.
 * Uses async API (required by modern Figma plugin API).
 */
export async function createFigmaPaintStyles(
  colors: ExtractedColor[]
): Promise<number> {
  let created = 0;

  // Get existing styles once (async)
  const existingStyles = await figma.getLocalPaintStylesAsync();
  const existingNames = new Set(existingStyles.map(s => s.name));

  for (const color of colors) {
    try {
      // Use hue category + token name for grouping in panel (e.g., "Green / green-500")
      const category = color.category ?? 'Color';
      const token = color.tokenName ?? color.variableName ?? color.hex;
      const name = `${category} / ${token}`;

      if (existingNames.has(name)) continue;

      const paintStyle = figma.createPaintStyle();
      paintStyle.name = name;
      paintStyle.paints = [{
        type: 'SOLID',
        color: { r: color.r, g: color.g, b: color.b },
        opacity: color.a,
      }];

      existingNames.add(name);
      created++;
    } catch (e) {
      console.error(`Failed to create paint style: ${e}`);
    }
  }

  return created;
}

// All text style naming logic has been moved to src/utils/styleNaming.ts
// Both typographyGenerator and styleCreator now use pre-computed
// style.computedLabel and style.computedStyleName from a single source of truth.
