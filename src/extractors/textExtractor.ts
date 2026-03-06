import { ExtractedTextStyle, FontFamilyGroup } from '../types';
import { deduplicateTextStyles } from '../utils/dedup';

/** Check if a node or any of its ancestors has a name starting with "@i" */
function hasIgnorePrefix(node: SceneNode): boolean {
  let current: BaseNode | null = node;
  while (current && 'name' in current) {
    if (current.name.startsWith('@i')) return true;
    current = current.parent;
  }
  return false;
}

// 0 = non-links (sorted by size desc gives: headings → body → caption)
// 1 = links (at the end)
function getTextCategory(style: ExtractedTextStyle): number {
  const nameLower = (style.textStyleName ?? '').toLowerCase();
  if (style.isLink || nameLower.includes('link') || nameLower.includes('anchor')) return 1;
  return 0;
}

export async function extractTextStyles(
  node: SceneNode
): Promise<{ styles: ExtractedTextStyle[]; familyUsage: Map<string, number> }> {
  const allTextNodes = (node as FrameNode).findAllWithCriteria({ types: ['TEXT'] });
  // Filter out nodes whose name (or any ancestor's name) starts with "@i"
  const textNodes = allTextNodes.filter(n => !hasIgnorePrefix(n));
  const rawStyles: ExtractedTextStyle[] = [];

  for (const textNode of textNodes) {
    const segments = textNode.getStyledTextSegments([
      'fontName',
      'fontSize',
      'fontWeight',
      'lineHeight',
      'letterSpacing',
      'textStyleId',
      'textDecoration',
      'hyperlink',
    ]);

    for (const seg of segments) {
      let textStyleName: string | undefined;
      if (seg.textStyleId) {
        try {
          const style = await figma.getStyleByIdAsync(seg.textStyleId);
          if (style) textStyleName = style.name;
        } catch {}
      }

      const lh = seg.lineHeight as LineHeight;
      const ls = seg.letterSpacing as LetterSpacing;

      // Detect link text (has hyperlink or underline decoration)
      const isLink = !!(seg.hyperlink) || seg.textDecoration === 'UNDERLINE';

      rawStyles.push({
        fontFamily: seg.fontName.family,
        fontStyle: seg.fontName.style,
        fontSize: seg.fontSize,
        fontWeight: seg.fontWeight,
        lineHeight: {
          value: lh.unit === 'AUTO' ? 0 : lh.value,
          unit: lh.unit,
        },
        letterSpacing: {
          value: ls.value,
          unit: ls.unit,
        },
        textStyleName,
        nodeName: textNode.name,
        nodeId: textNode.id,
        isLink,
      });
    }
  }

  // Count font family usage BEFORE dedup (raw occurrences = real usage)
  const familyUsage = new Map<string, number>();
  for (const style of rawStyles) {
    familyUsage.set(style.fontFamily, (familyUsage.get(style.fontFamily) ?? 0) + 1);
  }

  const deduplicated = deduplicateTextStyles(rawStyles);

  // Sort: headings → body → links, then size desc, then weight desc
  deduplicated.sort((a, b) => {
    const catA = getTextCategory(a);
    const catB = getTextCategory(b);
    if (catA !== catB) return catA - catB;
    if (a.fontSize !== b.fontSize) return b.fontSize - a.fontSize;
    return b.fontWeight - a.fontWeight;
  });

  return { styles: deduplicated, familyUsage };
}

export function groupByFontFamily(
  styles: ExtractedTextStyle[],
  familyUsage?: Map<string, number>
): FontFamilyGroup[] {
  const familyMap = new Map<string, ExtractedTextStyle[]>();

  for (const style of styles) {
    const existing = familyMap.get(style.fontFamily) ?? [];
    existing.push(style);
    familyMap.set(style.fontFamily, existing);
  }

  const groups: FontFamilyGroup[] = [];
  for (const [family, familyStyles] of familyMap) {
    const usageCount = familyUsage?.get(family) ?? familyStyles.length;
    // Track the largest font size used within this family
    const maxFontSize = Math.max(...familyStyles.map(s => s.fontSize));
    groups.push({ family, label: '', usageCount, maxFontSize, styles: familyStyles });
  }

  // Sort by max font size (font used at bigger sizes = Primary)
  groups.sort((a, b) => b.maxFontSize - a.maxFontSize);

  // Label by rank: Primary font, Secondary font, then just the family name
  const rankLabels = ['Primary font', 'Secondary font'];
  for (let i = 0; i < groups.length; i++) {
    groups[i].label = rankLabels[i] ?? groups[i].family;
  }

  return groups;
}
