export function deduplicateFonts(fonts: FontName[]): FontName[] {
  const seen = new Set<string>();
  return fonts.filter(f => {
    const key = `${f.family}|${f.style}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function safeLoadFont(font: FontName): Promise<FontName> {
  try {
    await figma.loadFontAsync(font);
    return font;
  } catch {
    const fallback: FontName = { family: 'Inter', style: 'Regular' };
    await figma.loadFontAsync(fallback);
    return fallback;
  }
}
