export interface ExtractedTextStyle {
  fontFamily: string;
  fontStyle: string;
  fontSize: number;
  fontWeight: number;
  lineHeight: LineHeightValue;
  letterSpacing: LetterSpacingValue;
  textStyleName?: string;
  nodeName?: string;
  nodeId?: string;
  isLink?: boolean;
  notes?: string;
  /** Flat display label — e.g., "Body Text Small" (set by computeAllStyleNames) */
  computedLabel?: string;
  /** Grouped Figma style name — e.g., "Body Text / Body Text Small" (set by computeAllStyleNames) */
  computedStyleName?: string;
}

export interface LineHeightValue {
  value: number;
  unit: 'PIXELS' | 'PERCENT' | 'AUTO';
}

export interface LetterSpacingValue {
  value: number;
  unit: 'PIXELS' | 'PERCENT';
}

export interface ExtractedColor {
  r: number;
  g: number;
  b: number;
  a: number;
  hex: string;
  variableName?: string;
  variableCollectionName?: string;
  category?: string;
  tokenName?: string;
  source: 'fill' | 'stroke';
}

export interface FontFamilyGroup {
  family: string;
  label: string;
  usageCount: number;
  maxFontSize: number;
  styles: ExtractedTextStyle[];
}

export interface ColorCategoryGroup {
  category: string;
  colors: ExtractedColor[];
}

export interface ExtractedData {
  textStyles: ExtractedTextStyle[];
  fontFamilies: FontFamilyGroup[];
  colors: ColorCategoryGroup[];
}

// ─── AI Integration Types ───

/** Serializable payload sent from code.ts → ui.html for AI processing */
export interface RawExtractionPayload {
  textStyles: ExtractedTextStyle[];
  colors: ExtractedColor[];
}

/** What Claude returns for a text style */
export interface AIEnhancedTextStyle {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  fontStyle: string;
  styleName: string;       // e.g., "Hero Title", "Section Header"
  group: string;           // e.g., "Display", "Headings", "Body", "Links", "Utility"
  sortOrder: number;
}

/** What Claude returns for a color */
export interface AIEnhancedColor {
  hex: string;
  opacity: number;         // e.g., 100 for full, 5 for 5% opacity
  tokenName: string;       // e.g., "teal-500", "teal-50"
  sortOrder: number;
}

/** What Claude returns for a color category */
export interface AIEnhancedColorCategory {
  category: string;        // e.g., "Primary", "Neutral", "Surface"
  sortOrder: number;
  colors: AIEnhancedColor[];
}

/** Full AI response */
export interface AIEnhancedData {
  textStyles: AIEnhancedTextStyle[];
  colorCategories: AIEnhancedColorCategory[];
}
