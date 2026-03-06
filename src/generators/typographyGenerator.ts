import { ExtractedData, FontFamilyGroup, ExtractedTextStyle } from '../types';
import {
  STYLE_GUIDE_WIDTH,
  CONTENT_PADDING_X,
  TABLE_BODY_FONT_SIZE,
  SUBSECTION_TITLE_SIZE,
  BLACK,
  WHITE,
  getUIFont,
  getUISemibold,
  createHeader,
  createSectionTitle,
  createTableHeaderRow,
  createAutoFrame,
  createHAutoFrame,
  addChild,
  weightToName,
  pxToRem,
  formatLineHeight,
  formatLetterSpacing,
} from './shared';
import { safeLoadFont } from '../utils/fontUtils';

const CONTENT_WIDTH = STYLE_GUIDE_WIDTH - CONTENT_PADDING_X * 2;

export async function generateTypographyFrame(data: ExtractedData): Promise<FrameNode> {
  const frame = createAutoFrame('Style Guide / Typography', STYLE_GUIDE_WIDTH);
  frame.fills = [{ type: 'SOLID', color: WHITE }];

  // Header
  await createHeader('Typography', frame);

  // Content wrapper
  const content = createAutoFrame('Content', CONTENT_WIDTH);
  content.paddingLeft = CONTENT_PADDING_X;
  content.paddingRight = CONTENT_PADDING_X;
  content.paddingTop = 80;
  content.paddingBottom = 80;
  content.itemSpacing = 160;
  addChild(content, frame);

  // Fonts showcase section
  if (data.fontFamilies.length > 0) {
    await createFontsSection(data.fontFamilies, content);
  }

  // Desktop type scale table
  if (data.textStyles.length > 0) {
    await createDesktopSection(data.textStyles, content);
  }

  return frame;
}

async function createFontsSection(
  fontFamilies: FontFamilyGroup[],
  parent: FrameNode
): Promise<void> {
  const section = createAutoFrame('Fonts', CONTENT_WIDTH);
  section.itemSpacing = 56;

  // Section title with border
  const titleRow = createHAutoFrame('Section Title', CONTENT_WIDTH);
  titleRow.paddingBottom = 24;
  titleRow.strokes = [{ type: 'SOLID', color: BLACK }];
  titleRow.strokeWeight = 1;
  titleRow.strokeAlign = 'INSIDE';
  titleRow.strokeBottomWeight = 1;
  titleRow.strokeTopWeight = 0;
  titleRow.strokeLeftWeight = 0;
  titleRow.strokeRightWeight = 0;

  const sectionTitle = figma.createText();
  sectionTitle.fontName = getUIFont();
  sectionTitle.characters = 'Fonts';
  sectionTitle.fontSize = 48;
  sectionTitle.fills = [{ type: 'SOLID', color: BLACK }];
  sectionTitle.lineHeight = { value: 110, unit: 'PERCENT' };
  sectionTitle.letterSpacing = { value: -2, unit: 'PERCENT' };
  titleRow.appendChild(sectionTitle);
  addChild(titleRow, section);

  // Font families row
  const familiesRow = createHAutoFrame('Font Families', CONTENT_WIDTH);
  familiesRow.itemSpacing = 40;

  for (const group of fontFamilies) {
    await createFontFamilyCard(group, familiesRow);
  }

  addChild(familiesRow, section);
  addChild(section, parent);
}

async function createFontFamilyCard(
  group: FontFamilyGroup,
  parent: FrameNode
): Promise<void> {
  const cardWidth = Math.floor((CONTENT_WIDTH - 40 * (Math.max(1, 1) - 1)) / 2);
  const card = createAutoFrame(`Font / ${group.family}`, cardWidth);
  card.itemSpacing = 16;

  // Label (e.g., "Headings")
  const label = figma.createText();
  label.fontName = getUISemibold();
  label.characters = group.label;
  label.fontSize = SUBSECTION_TITLE_SIZE;
  label.fills = [{ type: 'SOLID', color: BLACK }];
  label.lineHeight = { value: 120, unit: 'PERCENT' };
  label.letterSpacing = { value: -2, unit: 'PERCENT' };
  card.appendChild(label);

  // Large font name
  const firstStyle = group.styles[0];
  const fontForDisplay = await safeLoadFont({
    family: group.family,
    style: firstStyle?.fontStyle ?? 'Regular',
  });

  const fontName = figma.createText();
  fontName.fontName = fontForDisplay;
  fontName.characters = group.family;
  fontName.fontSize = 80;
  fontName.fills = [{ type: 'SOLID', color: BLACK }];
  fontName.lineHeight = { value: 100, unit: 'PERCENT' };
  card.appendChild(fontName);

  // Character samples
  const samples = createAutoFrame('Samples', cardWidth);

  const sampleFont = await safeLoadFont({
    family: group.family,
    style: 'Regular',
  });

  const sampleTexts = [
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    'abcdefghijklmnopqrstuvwxyz',
    '1234567890!@#$%^&*()',
  ];

  for (const sampleStr of sampleTexts) {
    const sample = figma.createText();
    sample.fontName = sampleFont;
    sample.characters = sampleStr;
    sample.fontSize = 20;
    sample.fills = [{ type: 'SOLID', color: BLACK }];
    sample.lineHeight = { value: 150, unit: 'PERCENT' };
    samples.appendChild(sample);
  }

  addChild(samples, card);
  parent.appendChild(card);
}

async function createDesktopSection(
  textStyles: ExtractedTextStyle[],
  parent: FrameNode
): Promise<void> {
  const section = createAutoFrame('Desktop', CONTENT_WIDTH);
  section.itemSpacing = 56;

  // Section title
  await createSectionTitle('Desktop', section);

  // Table container
  const table = createAutoFrame('Type Scale Table', CONTENT_WIDTH);
  table.itemSpacing = 0;

  // Table header
  const typesetWidth = 360;
  const colWidth = Math.floor((CONTENT_WIDTH - typesetWidth - 16 * 4) / 4);

  createTableHeaderRow(
    [
      { label: 'Typeset', width: typesetWidth },
      { label: 'Font size', width: colWidth },
      { label: 'Line-height', width: colWidth },
      { label: 'Weight', width: colWidth },
      { label: 'Letter-spacing', width: colWidth },
    ],
    table
  );

  // Table rows — uses pre-computed computedLabel from styleNaming.ts
  for (const style of textStyles) {
    await createTypographyRow(style, typesetWidth, colWidth, table);
  }

  addChild(table, section);
  addChild(section, parent);
}

async function createTypographyRow(
  style: ExtractedTextStyle,
  typesetWidth: number,
  colWidth: number,
  parent: FrameNode
): Promise<void> {
  const displayLabel = style.computedLabel ?? 'Body Text';

  const row = createHAutoFrame(
    `Row / ${displayLabel}`,
    CONTENT_WIDTH
  );
  // Height hugs content — no fixed height, so large display text isn't clipped
  row.counterAxisAlignItems = 'MAX'; // align items to bottom
  row.itemSpacing = 16;
  row.paddingBottom = 24;
  row.paddingTop = 24;

  // Bottom border
  row.strokes = [{ type: 'SOLID', color: BLACK, opacity: 0.05 }];
  row.strokeWeight = 1;
  row.strokeAlign = 'INSIDE';
  row.strokeBottomWeight = 1;
  row.strokeTopWeight = 0;
  row.strokeLeftWeight = 0;
  row.strokeRightWeight = 0;

  // Typeset column - render in actual font at its real size
  const displayFont = await safeLoadFont({
    family: style.fontFamily,
    style: style.fontStyle,
  });
  const displaySize = style.fontSize;

  const typesetText = figma.createText();
  typesetText.fontName = displayFont;
  typesetText.characters = displayLabel;
  typesetText.fontSize = displaySize;
  typesetText.fills = [{ type: 'SOLID', color: BLACK }];
  typesetText.textAutoResize = 'HEIGHT';
  typesetText.resize(typesetWidth, typesetText.height);

  if (style.lineHeight.unit !== 'AUTO') {
    typesetText.lineHeight = {
      value: style.lineHeight.value,
      unit: style.lineHeight.unit as 'PIXELS' | 'PERCENT',
    };
  }
  if (style.letterSpacing.value !== 0) {
    typesetText.letterSpacing = {
      value: style.letterSpacing.value,
      unit: style.letterSpacing.unit as 'PIXELS' | 'PERCENT',
    };
  }

  row.appendChild(typesetText);

  // Info columns
  const infoTexts = [
    pxToRem(style.fontSize),
    formatLineHeight(style.lineHeight),
    weightToName(style.fontWeight),
    formatLetterSpacing(style.letterSpacing),
  ];

  for (const info of infoTexts) {
    const text = figma.createText();
    text.fontName = getUIFont();
    text.characters = info;
    text.fontSize = TABLE_BODY_FONT_SIZE;
    text.fills = [{ type: 'SOLID', color: BLACK }];
    text.lineHeight = { value: 150, unit: 'PERCENT' };
    text.textAutoResize = 'HEIGHT';
    text.resize(colWidth, text.height);
    row.appendChild(text);
  }

  addChild(row, parent);
}

// All naming logic has been moved to src/utils/styleNaming.ts
// Both typographyGenerator and styleCreator now use pre-computed
// style.computedLabel and style.computedStyleName from a single source of truth.
