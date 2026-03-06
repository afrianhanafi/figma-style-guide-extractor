import { ExtractedTextStyle, ExtractedColor } from '../types';

/** Known patterns that indicate a designer intentionally named the layer */
function isDescriptiveNodeName(name: string): boolean {
  const lower = name.toLowerCase().trim();
  const patterns = [
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'heading', 'title', 'subtitle',
    'body', 'paragraph', 'caption', 'overline', 'label', 'button', 'link',
    'nav', 'hero', 'display', 'quote', 'blockquote', 'footnote', 'badge',
  ];
  return patterns.some(p => lower.includes(p));
}

export function deduplicateTextStyles(styles: ExtractedTextStyle[]): ExtractedTextStyle[] {
  const seen = new Map<string, ExtractedTextStyle>();
  for (const style of styles) {
    const key = `${style.fontFamily}|${style.fontStyle}|${style.fontSize}|${style.fontWeight}|${style.lineHeight.value}|${style.lineHeight.unit}|${style.letterSpacing.value}|${style.letterSpacing.unit}`;
    const existing = seen.get(key);
    if (!existing) {
      seen.set(key, style);
    } else if (style.nodeName && isDescriptiveNodeName(style.nodeName) && (!existing.nodeName || !isDescriptiveNodeName(existing.nodeName))) {
      // Prefer entries with descriptive layer names (preserves their nodeId too)
      seen.set(key, style);
    }
  }
  return Array.from(seen.values());
}

export function deduplicateColors(colors: ExtractedColor[]): ExtractedColor[] {
  const seen = new Map<string, ExtractedColor>();
  for (const color of colors) {
    const key = `${color.hex}|${Math.round(color.a * 100)}`;
    const existing = seen.get(key);
    if (!existing || (color.variableName && !existing.variableName)) {
      seen.set(key, color);
    }
  }
  return Array.from(seen.values());
}
