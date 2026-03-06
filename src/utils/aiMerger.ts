import {
  ExtractedTextStyle,
  ExtractedColor,
  AIEnhancedTextStyle,
  AIEnhancedColorCategory,
} from '../types';

/**
 * Merge AI-suggested names/ordering into extracted text styles.
 * Matches by composite key: fontFamily + fontSize + fontWeight + fontStyle.
 * Unmatched items keep their original mechanical names.
 */
export function applyAITextEnhancements(
  original: ExtractedTextStyle[],
  aiStyles: AIEnhancedTextStyle[]
): ExtractedTextStyle[] {
  const aiMap = new Map<string, AIEnhancedTextStyle>();
  for (const ai of aiStyles) {
    const key = `${ai.fontFamily}|${ai.fontSize}|${ai.fontWeight}|${ai.fontStyle}`;
    aiMap.set(key, ai);
  }

  // Apply AI names
  const enhanced = original.map(style => {
    const key = `${style.fontFamily}|${style.fontSize}|${style.fontWeight}|${style.fontStyle}`;
    const aiMatch = aiMap.get(key);
    if (aiMatch) {
      return { ...style, textStyleName: aiMatch.styleName };
    }
    return style;
  });

  // Define group ordering
  const groupOrder: Record<string, number> = {
    'Display': 0,
    'Headings': 1,
    'Body': 2,
    'Links': 3,
    'Utility': 4,
  };

  // Re-sort based on AI ordering
  enhanced.sort((a, b) => {
    const keyA = `${a.fontFamily}|${a.fontSize}|${a.fontWeight}|${a.fontStyle}`;
    const keyB = `${b.fontFamily}|${b.fontSize}|${b.fontWeight}|${b.fontStyle}`;
    const aiA = aiMap.get(keyA);
    const aiB = aiMap.get(keyB);

    if (aiA && aiB) {
      // Sort by group first, then sortOrder within group
      const gA = groupOrder[aiA.group] ?? 99;
      const gB = groupOrder[aiB.group] ?? 99;
      if (gA !== gB) return gA - gB;
      return aiA.sortOrder - aiB.sortOrder;
    }
    // Items with AI data come before items without
    if (aiA && !aiB) return -1;
    if (!aiA && aiB) return 1;
    // Fallback: size descending
    return b.fontSize - a.fontSize;
  });

  return enhanced;
}

/**
 * Merge AI-suggested categories/token names into extracted colors.
 * Matches by hex code (case-insensitive).
 * Unmatched items keep their original hue-based categories.
 */
export function applyAIColorEnhancements(
  original: ExtractedColor[],
  aiCategories: AIEnhancedColorCategory[]
): ExtractedColor[] {
  // Build lookup map keyed by hex+opacity to handle same-hex-different-opacity colors
  const aiColorMap = new Map<string, {
    tokenName: string;
    category: string;
    sortOrder: number;
    categorySortOrder: number;
  }>();

  for (const cat of aiCategories) {
    for (const c of cat.colors) {
      const opacity = c.opacity ?? 100;
      const key = `${c.hex.toUpperCase()}|${opacity}`;
      aiColorMap.set(key, {
        tokenName: c.tokenName,
        category: cat.category,
        sortOrder: c.sortOrder,
        categorySortOrder: cat.sortOrder,
      });
    }
  }

  // Apply AI enhancements — match by hex+opacity
  const enhanced = original.map(color => {
    const opacity = Math.round(color.a * 100);
    const key = `${color.hex.toUpperCase()}|${opacity}`;
    const aiMatch = aiColorMap.get(key);
    if (aiMatch) {
      return {
        ...color,
        category: aiMatch.category,
        tokenName: aiMatch.tokenName,
      };
    }
    return color;
  });

  // Re-sort: category sortOrder, then color sortOrder within category
  enhanced.sort((a, b) => {
    const opA = Math.round(a.a * 100);
    const opB = Math.round(b.a * 100);
    const keyA = `${a.hex.toUpperCase()}|${opA}`;
    const keyB = `${b.hex.toUpperCase()}|${opB}`;
    const aiA = aiColorMap.get(keyA);
    const aiB = aiColorMap.get(keyB);
    if (aiA && aiB) {
      if (aiA.categorySortOrder !== aiB.categorySortOrder) {
        return aiA.categorySortOrder - aiB.categorySortOrder;
      }
      return aiA.sortOrder - aiB.sortOrder;
    }
    if (aiA && !aiB) return -1;
    if (!aiA && aiB) return 1;
    return 0;
  });

  return enhanced;
}
