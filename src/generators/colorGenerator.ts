import { ExtractedData, ColorCategoryGroup, ExtractedColor } from '../types';
import { opacityToPercent } from '../utils/colorUtils';
import {
  STYLE_GUIDE_WIDTH,
  CONTENT_PADDING_X,
  COLOR_SWATCH_WIDTH,
  COLOR_SWATCH_HEIGHT,
  TABLE_BODY_FONT_SIZE,
  BLACK,
  WHITE,
  getUIFont,
  getUISemibold,
  createHeader,
  createSectionTitle,
  createBadge,
  createAutoFrame,
  createHAutoFrame,
  addChild,
} from './shared';

const CONTENT_WIDTH = STYLE_GUIDE_WIDTH - CONTENT_PADDING_X * 2;

export async function generateColorsFrame(data: ExtractedData): Promise<FrameNode> {
  const frame = createAutoFrame('Style Guide / Colors', STYLE_GUIDE_WIDTH);
  frame.itemSpacing = 120;
  frame.paddingBottom = 120;
  frame.fills = [{ type: 'SOLID', color: WHITE }];

  // Header
  await createHeader('Colors', frame);

  // Color category sections
  for (const category of data.colors) {
    await createColorCategorySection(category, frame);
  }

  return frame;
}

async function createColorCategorySection(
  category: ColorCategoryGroup,
  parent: FrameNode
): Promise<void> {
  const section = createAutoFrame(`Colors / ${category.category}`, CONTENT_WIDTH);
  section.itemSpacing = 56;
  section.paddingLeft = CONTENT_PADDING_X;
  section.paddingRight = CONTENT_PADDING_X;

  // Category title
  await createSectionTitle(category.category, section);

  // Table
  const table = createAutoFrame('Color Table', CONTENT_WIDTH);
  table.itemSpacing = 0;

  // Table header
  createColorTableHeader(table);

  // Color rows
  for (const color of category.colors) {
    await createColorRow(color, table);
  }

  addChild(table, section);
  addChild(section, parent);
}

function createColorTableHeader(parent: FrameNode): void {
  const colorColWidth = CONTENT_WIDTH - 880;
  const infoColWidth = Math.floor(880 / 3);
  const totalWidth = colorColWidth + infoColWidth * 3 + 16 * 3;

  const row = createHAutoFrame('Table Header', totalWidth);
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

  const headers = [
    { label: 'COLOR', width: colorColWidth },
    { label: 'TOKEN NAME', width: infoColWidth },
    { label: 'HEX CODE', width: infoColWidth },
    { label: 'OPACITY (%)', width: infoColWidth },
  ];

  for (const col of headers) {
    const text = figma.createText();
    text.fontName = getUISemibold();
    text.characters = col.label;
    text.fontSize = 14;
    text.fills = [{ type: 'SOLID', color: BLACK }];
    text.lineHeight = { value: 110, unit: 'PERCENT' };
    text.letterSpacing = { value: 8, unit: 'PERCENT' };
    text.textAutoResize = 'HEIGHT';
    text.resize(col.width, text.height);
    row.appendChild(text);
  }

  addChild(row, parent);
}

async function createColorRow(
  color: ExtractedColor,
  parent: FrameNode
): Promise<void> {
  const colorColWidth = CONTENT_WIDTH - 880;
  const infoColWidth = Math.floor(880 / 3);

  const row = createHAutoFrame(`Color / ${color.hex}`, CONTENT_WIDTH);
  row.counterAxisAlignItems = 'MAX'; // align to bottom
  row.itemSpacing = 16;
  row.paddingBottom = 16;
  row.paddingTop = 16;

  // Bottom border
  row.strokes = [{ type: 'SOLID', color: BLACK, opacity: 0.05 }];
  row.strokeWeight = 1;
  row.strokeAlign = 'INSIDE';
  row.strokeBottomWeight = 1;
  row.strokeTopWeight = 0;
  row.strokeLeftWeight = 0;
  row.strokeRightWeight = 0;

  // Color swatch in a container
  const swatchContainer = createAutoFrame('Swatch Container', colorColWidth);
  const swatch = figma.createRectangle();
  swatch.name = 'Color Swatch';
  swatch.resize(COLOR_SWATCH_WIDTH, COLOR_SWATCH_HEIGHT);
  swatch.cornerRadius = 4;
  swatch.fills = [{
    type: 'SOLID',
    color: { r: color.r, g: color.g, b: color.b },
    opacity: color.a,
  }];
  swatchContainer.appendChild(swatch);
  row.appendChild(swatchContainer);

  // Token name column — always show a token name (variable name or generated shade name)
  const tokenCol = createAutoFrame('Token Name', infoColWidth);
  const tokenLabel = color.tokenName ?? color.variableName ?? color.hex;
  await createBadge(tokenLabel, tokenCol);
  row.appendChild(tokenCol);

  // Hex code column
  const hexText = figma.createText();
  hexText.fontName = getUIFont();
  hexText.characters = color.hex;
  hexText.fontSize = TABLE_BODY_FONT_SIZE;
  hexText.fills = [{ type: 'SOLID', color: BLACK }];
  hexText.lineHeight = { value: 150, unit: 'PERCENT' };
  hexText.textAutoResize = 'HEIGHT';
  hexText.resize(infoColWidth, hexText.height);
  row.appendChild(hexText);

  // Opacity column
  const opacityText = figma.createText();
  opacityText.fontName = getUIFont();
  opacityText.characters = `${opacityToPercent(color.a)}`;
  opacityText.fontSize = TABLE_BODY_FONT_SIZE;
  opacityText.fills = [{ type: 'SOLID', color: BLACK }];
  opacityText.lineHeight = { value: 150, unit: 'PERCENT' };
  opacityText.textAutoResize = 'HEIGHT';
  opacityText.resize(infoColWidth, opacityText.height);
  row.appendChild(opacityText);

  addChild(row, parent);
}
