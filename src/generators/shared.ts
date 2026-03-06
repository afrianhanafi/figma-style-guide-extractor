import { ExtractedTextStyle } from '../types';
import { deduplicateFonts, safeLoadFont } from '../utils/fontUtils';

// Layout constants
export const STYLE_GUIDE_WIDTH = 1440;
export const HEADER_PADDING_X = 80;
export const HEADER_PADDING_TOP = 56;
export const HEADER_PADDING_BOTTOM = 80;
export const SECTION_GAP = 160;
export const CONTENT_PADDING_X = 80;

export const TABLE_ROW_HEIGHT = 104;
export const COLOR_SWATCH_WIDTH = 320;
export const COLOR_SWATCH_HEIGHT = 86;

export const TITLE_FONT_SIZE = 80;
export const SECTION_TITLE_SIZE = 48;
export const SUBSECTION_TITLE_SIZE = 20;
export const TABLE_HEADER_FONT_SIZE = 14;
export const TABLE_BODY_FONT_SIZE = 16;

export const UI_FONT: FontName = { family: 'Inter', style: 'Regular' };
export const UI_FONT_SEMIBOLD: FontName = { family: 'Inter', style: 'Semi Bold' };

export const WHITE: RGB = { r: 1, g: 1, b: 1 };
export const BLACK: RGB = { r: 0, g: 0, b: 0 };
export const BADGE_BG: RGB = { r: 0.898, g: 0.898, b: 0.898 };

// Resolved UI fonts (updated after loading, in case Semi Bold isn't available)
let resolvedUIFont: FontName = UI_FONT;
let resolvedUISemibold: FontName = UI_FONT_SEMIBOLD;

export function getUIFont(): FontName {
  return resolvedUIFont;
}

export function getUISemibold(): FontName {
  return resolvedUISemibold;
}

export async function loadAllRequiredFonts(textStyles: ExtractedTextStyle[]): Promise<void> {
  // Load UI fonts, track what actually loaded
  try {
    await figma.loadFontAsync(UI_FONT);
    resolvedUIFont = UI_FONT;
  } catch {
    resolvedUIFont = { family: 'Inter', style: 'Regular' };
  }

  try {
    await figma.loadFontAsync(UI_FONT_SEMIBOLD);
    resolvedUISemibold = UI_FONT_SEMIBOLD;
  } catch {
    // Fallback: try without space
    try {
      const alt: FontName = { family: 'Inter', style: 'SemiBold' };
      await figma.loadFontAsync(alt);
      resolvedUISemibold = alt;
    } catch {
      resolvedUISemibold = resolvedUIFont;
    }
  }

  // Load extracted fonts
  const extractedFonts: FontName[] = textStyles.map(s => ({
    family: s.fontFamily,
    style: s.fontStyle,
  }));

  const unique = deduplicateFonts(extractedFonts);
  await Promise.all(unique.map(f => safeLoadFont(f)));
}

/**
 * Creates a vertical auto-layout frame that hugs its content.
 * Sets primaryAxisSizingMode to AUTO so height wraps children.
 */
export function createAutoFrame(name: string, width?: number): FrameNode {
  const frame = figma.createFrame();
  frame.name = name;
  frame.layoutMode = 'VERTICAL';
  frame.fills = [];

  if (width) {
    frame.resize(width, 1);
  }

  // MUST set sizing modes AFTER resize — resize() resets them to FIXED
  frame.primaryAxisSizingMode = 'AUTO';  // height hugs content
  frame.counterAxisSizingMode = 'FIXED'; // width stays fixed

  return frame;
}

/**
 * Creates a horizontal auto-layout frame that hugs its content height.
 */
export function createHAutoFrame(name: string, width?: number): FrameNode {
  const frame = figma.createFrame();
  frame.name = name;
  frame.layoutMode = 'HORIZONTAL';
  frame.fills = [];

  if (width) {
    frame.resize(width, 1);
  }

  // MUST set sizing modes AFTER resize
  frame.primaryAxisSizingMode = 'FIXED';  // width stays fixed
  frame.counterAxisSizingMode = 'AUTO';   // height hugs content

  return frame;
}

/**
 * Appends a child frame to an auto-layout parent.
 * Stretches the child to fill parent width and uses child's natural height.
 */
export function addChild(child: SceneNode, parent: FrameNode): void {
  parent.appendChild(child);

  // For frame children of vertical auto-layout, stretch to fill width
  if (parent.layoutMode === 'VERTICAL' && child.type === 'FRAME') {
    (child as FrameNode).layoutAlign = 'STRETCH';
  }
}

export async function createHeader(
  title: string,
  parent: FrameNode
): Promise<FrameNode> {
  const header = createAutoFrame('Header', STYLE_GUIDE_WIDTH);
  header.paddingLeft = HEADER_PADDING_X;
  header.paddingRight = HEADER_PADDING_X;
  header.paddingTop = HEADER_PADDING_TOP;
  header.paddingBottom = HEADER_PADDING_BOTTOM;
  header.itemSpacing = SECTION_GAP;
  header.fills = [{ type: 'SOLID', color: BLACK }];

  const titleText = figma.createText();
  titleText.fontName = getUIFont();
  titleText.characters = title;
  titleText.fontSize = TITLE_FONT_SIZE;
  titleText.fills = [{ type: 'SOLID', color: WHITE }];
  titleText.lineHeight = { value: 105, unit: 'PERCENT' };
  titleText.letterSpacing = { value: -2, unit: 'PERCENT' };
  header.appendChild(titleText);

  addChild(header, parent);
  return header;
}

export async function createSectionTitle(
  text: string,
  parent: FrameNode
): Promise<TextNode> {
  const title = figma.createText();
  title.fontName = getUIFont();
  title.characters = text;
  title.fontSize = SECTION_TITLE_SIZE;
  title.fills = [{ type: 'SOLID', color: BLACK }];
  title.lineHeight = { value: 110, unit: 'PERCENT' };
  title.letterSpacing = { value: -2, unit: 'PERCENT' };
  parent.appendChild(title);
  return title;
}

export function createTableHeaderRow(
  columns: { label: string; width: number }[],
  parent: FrameNode
): FrameNode {
  const contentWidth = columns.reduce((sum, c) => sum + c.width, 0) + (columns.length - 1) * 16;
  const row = createHAutoFrame('Table Header', contentWidth);
  row.itemSpacing = 16;
  row.paddingBottom = 16;

  // Bottom border
  row.strokes = [{ type: 'SOLID', color: BLACK }];
  row.strokeWeight = 1;
  row.strokeAlign = 'INSIDE';
  row.strokeBottomWeight = 1;
  row.strokeTopWeight = 0;
  row.strokeLeftWeight = 0;
  row.strokeRightWeight = 0;

  for (const col of columns) {
    const text = figma.createText();
    text.fontName = getUISemibold();
    text.characters = col.label.toUpperCase();
    text.fontSize = TABLE_HEADER_FONT_SIZE;
    text.fills = [{ type: 'SOLID', color: BLACK }];
    text.lineHeight = { value: 110, unit: 'PERCENT' };
    text.letterSpacing = { value: 8, unit: 'PERCENT' };
    text.textAutoResize = 'HEIGHT';
    text.resize(col.width, text.height);
    row.appendChild(text);
  }

  addChild(row, parent);
  return row;
}

export async function createBadge(
  tokenName: string,
  parent: FrameNode
): Promise<FrameNode> {
  const badge = figma.createFrame();
  badge.name = 'Badge / Token';
  badge.layoutMode = 'HORIZONTAL';
  badge.primaryAxisSizingMode = 'AUTO';
  badge.counterAxisSizingMode = 'AUTO';
  badge.paddingLeft = 8;
  badge.paddingRight = 8;
  badge.paddingTop = 2;
  badge.paddingBottom = 2;
  badge.cornerRadius = 8;
  badge.fills = [{ type: 'SOLID', color: BADGE_BG }];

  const text = figma.createText();
  text.fontName = getUIFont();
  text.characters = `--${tokenName.replace(/\//g, '-')}`;
  text.fontSize = TABLE_BODY_FONT_SIZE;
  text.fills = [{ type: 'SOLID', color: BLACK }];
  text.lineHeight = { value: 150, unit: 'PERCENT' };
  badge.appendChild(text);

  parent.appendChild(badge);
  return badge;
}

export function weightToName(weight: number): string {
  const map: Record<number, string> = {
    100: 'Thin',
    200: 'Extra Light',
    300: 'Light',
    400: 'Regular',
    500: 'Medium',
    600: 'SemiBold',
    700: 'Bold',
    800: 'Extra Bold',
    900: 'Black',
  };
  return map[weight] ?? `${weight}`;
}

export function pxToRem(px: number, base: number = 16): string {
  const rem = px / base;
  if (rem === Math.floor(rem)) return `${rem}rem`;
  return `${parseFloat(rem.toFixed(3))}rem`;
}

export function formatLineHeight(lh: { value: number; unit: string }): string {
  if (lh.unit === 'AUTO') return 'auto';
  if (lh.unit === 'PERCENT') {
    const ratio = lh.value / 100;
    return `${parseFloat(ratio.toFixed(2))}`;
  }
  return `${lh.value}px`;
}

export function formatLetterSpacing(ls: { value: number; unit: string }): string {
  if (ls.unit === 'PERCENT') {
    const val = Math.round(ls.value);
    return `${val}%`;
  }
  return `${ls.value}px`;
}
