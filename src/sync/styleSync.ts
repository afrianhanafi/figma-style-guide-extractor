import { rgbToHex } from '../utils/colorUtils';

export interface SyncResult {
  textStylesApplied: number;
  paintFillsApplied: number;
  paintStrokesApplied: number;
  nodesScanned: number;
  localTextStyleCount: number;
  localPaintStyleCount: number;
  debug: string;
}

/**
 * Sync all layers in the given nodes to the defined local Figma styles.
 */
export async function syncStyles(
  nodes: SceneNode[],
  syncTypography: boolean,
  syncColors: boolean,
  onStatus?: (msg: string) => void
): Promise<SyncResult> {
  const result: SyncResult = {
    textStylesApplied: 0,
    paintFillsApplied: 0,
    paintStrokesApplied: 0,
    nodesScanned: 0,
    localTextStyleCount: 0,
    localPaintStyleCount: 0,
    debug: '',
  };

  const debugLines: string[] = [];

  // Collect all descendant nodes from selected frames
  const allNodes: SceneNode[] = [];
  for (const node of nodes) {
    if ('findAll' in node) {
      const descendants = (node as FrameNode).findAll(() => true);
      allNodes.push(...descendants);
    }
    allNodes.push(node);
  }

  result.nodesScanned = allNodes.length;

  if (syncTypography) {
    onStatus?.('Loading text styles...');
    const localTextStyles = await figma.getLocalTextStylesAsync();
    result.localTextStyleCount = localTextStyles.length;

    if (localTextStyles.length > 0) {
      onStatus?.(`Syncing typography (${localTextStyles.length} styles)...`);
      const { applied, debug } = await syncTextStyles(allNodes, localTextStyles);
      result.textStylesApplied = applied;
      debugLines.push(...debug);
    }
  }

  if (syncColors) {
    onStatus?.('Loading paint styles...');
    const localPaintStyles = await figma.getLocalPaintStylesAsync();
    result.localPaintStyleCount = localPaintStyles.length;

    if (localPaintStyles.length > 0) {
      onStatus?.(`Syncing colors (${localPaintStyles.length} styles)...`);
      const { fills, strokes, debug } = await syncPaintStyles(allNodes, localPaintStyles);
      result.paintFillsApplied = fills;
      result.paintStrokesApplied = strokes;
      debugLines.push(...debug);
    }
  }

  result.debug = debugLines.join('\n');
  return result;
}

// Normalize font size: round to avoid float precision issues
function normalizeSize(size: number): number {
  return Math.round(size * 10) / 10;
}

// ─── Text Style Matching ───

async function syncTextStyles(
  nodes: SceneNode[],
  localStyles: TextStyle[]
): Promise<{ applied: number; debug: string[] }> {
  const debug: string[] = [];

  // Build lookup: family|style|size → style ID
  const styleMap = new Map<string, string>();
  const sizeMap = new Map<string, string>(); // family|size fallback

  for (const ts of localStyles) {
    const normSize = normalizeSize(ts.fontSize);
    const key = `${ts.fontName.family}|${ts.fontName.style}|${normSize}`;
    if (!styleMap.has(key)) styleMap.set(key, ts.id);

    const sizeKey = `${ts.fontName.family}|${normSize}`;
    if (!sizeMap.has(sizeKey)) sizeMap.set(sizeKey, ts.id);
  }

  let applied = 0;
  let textNodeCount = 0;
  let skippedHasStyle = 0;
  let skippedMixed = 0;
  let noMatch = 0;
  let applyFailed = 0;

  for (const node of nodes) {
    if (node.type !== 'TEXT') continue;
    textNodeCount++;
    const textNode = node as TextNode;

    // Skip if already has a text style linked
    try {
      const sid = textNode.textStyleId;
      if (sid && typeof sid === 'string' && sid.length > 0) {
        skippedHasStyle++;
        continue;
      }
    } catch (e) { /* proceed */ }

    // Read font properties
    let fn: FontName | typeof figma.mixed;
    let fs: number | typeof figma.mixed;
    try {
      fn = textNode.fontName;
      fs = textNode.fontSize;
    } catch (e) {
      continue;
    }

    // Handle mixed-style text segments
    if (fn === figma.mixed || fs === figma.mixed) {
      skippedMixed++;
      const segApplied = await syncTextSegments(textNode, styleMap, sizeMap);
      applied += segApplied;
      continue;
    }

    const fontName = fn as FontName;
    const fontSize = fs as number;
    const normSize = normalizeSize(fontSize);
    const key = `${fontName.family}|${fontName.style}|${normSize}`;

    let matchedId = styleMap.get(key);
    if (!matchedId) {
      matchedId = sizeMap.get(`${fontName.family}|${normSize}`);
    }

    if (matchedId) {
      try {
        // Must load font + use ASYNC setter (required by documentAccess: dynamic-page)
        await figma.loadFontAsync(fontName);
        await textNode.setTextStyleIdAsync(matchedId);
        applied++;
      } catch (e) {
        applyFailed++;
      }
    } else {
      noMatch++;
    }
  }

  debug.push(`Text: ${textNodeCount} nodes, applied=${applied}, hasStyle=${skippedHasStyle}, noMatch=${noMatch}, failed=${applyFailed}`);
  return { applied, debug };
}

async function syncTextSegments(
  textNode: TextNode,
  styleMap: Map<string, string>,
  sizeMap: Map<string, string>
): Promise<number> {
  let applied = 0;
  try {
    const segments = textNode.getStyledTextSegments(['fontName', 'fontSize']);
    for (const seg of segments) {
      const normSize = normalizeSize(seg.fontSize);
      const key = `${seg.fontName.family}|${seg.fontName.style}|${normSize}`;
      let matchedId = styleMap.get(key);
      if (!matchedId) {
        matchedId = sizeMap.get(`${seg.fontName.family}|${normSize}`);
      }
      if (matchedId) {
        try {
          await figma.loadFontAsync(seg.fontName);
          await textNode.setRangeTextStyleIdAsync(seg.start, seg.end, matchedId);
          applied++;
        } catch (e) { /* skip segment */ }
      }
    }
  } catch (e) { /* skip node */ }
  return applied;
}

// ─── Paint Style Matching ───

async function syncPaintStyles(
  nodes: SceneNode[],
  localStyles: PaintStyle[]
): Promise<{ fills: number; strokes: number; debug: string[] }> {
  const debug: string[] = [];

  // Build lookup maps
  const exactMap = new Map<string, string>(); // hex|opacity → id
  const hexMap = new Map<string, string>();   // hex → id

  for (const ps of localStyles) {
    const paints = ps.paints;
    if (!paints || paints.length === 0) continue;

    for (const p of paints) {
      if (p.type !== 'SOLID') continue;
      if ('visible' in p && p.visible === false) continue;

      const solid = p as SolidPaint;
      const hex = rgbToHex(solid.color.r, solid.color.g, solid.color.b);
      const opPct = Math.round((solid.opacity ?? 1) * 100);
      const exactKey = `${hex}|${opPct}`;

      if (!exactMap.has(exactKey)) exactMap.set(exactKey, ps.id);
      if (!hexMap.has(hex)) hexMap.set(hex, ps.id);
      break;
    }
  }

  let fills = 0;
  let strokes = 0;
  let fillAttempts = 0;
  let fillSkippedHasStyle = 0;
  let fillNoMatch = 0;
  let fillApplyFailed = 0;

  for (const node of nodes) {
    // ─── Sync fills ───
    if ('fills' in node) {
      let hasFillStyle = false;
      try {
        if ('fillStyleId' in node) {
          const fid = (node as any).fillStyleId;
          hasFillStyle = !!(fid && typeof fid === 'string' && fid.length > 0);
        }
      } catch (e) { /* ignore */ }

      if (!hasFillStyle) {
        let nodeFills: readonly Paint[] | null = null;
        try {
          const f = (node as any).fills;
          if (f && f !== figma.mixed && Array.isArray(f)) {
            nodeFills = f;
          }
        } catch (e) { /* ignore */ }

        if (nodeFills) {
          let solidFill: SolidPaint | null = null;
          for (const p of nodeFills) {
            if (p.type === 'SOLID' && p.visible !== false) {
              solidFill = p as SolidPaint;
              break;
            }
          }

          if (solidFill) {
            fillAttempts++;
            const hex = rgbToHex(solidFill.color.r, solidFill.color.g, solidFill.color.b);
            const opPct = Math.round((solidFill.opacity ?? 1) * 100);
            const exactKey = `${hex}|${opPct}`;

            let matchedId = exactMap.get(exactKey);
            if (!matchedId) matchedId = hexMap.get(hex);

            if (matchedId) {
              try {
                // Use ASYNC setter (required by documentAccess: dynamic-page)
                await (node as any).setFillStyleIdAsync(matchedId);
                fills++;
              } catch (e) {
                fillApplyFailed++;
              }
            } else {
              fillNoMatch++;
            }
          }
        }
      } else {
        fillSkippedHasStyle++;
      }
    }

    // ─── Sync strokes ───
    if ('strokes' in node) {
      let hasStrokeStyle = false;
      try {
        if ('strokeStyleId' in node) {
          const sid = (node as any).strokeStyleId;
          hasStrokeStyle = !!(sid && typeof sid === 'string' && sid.length > 0);
        }
      } catch (e) { /* ignore */ }

      if (!hasStrokeStyle) {
        let nodeStrokes: readonly Paint[] | null = null;
        try {
          const s = (node as any).strokes;
          if (s && s !== figma.mixed && Array.isArray(s)) {
            nodeStrokes = s;
          }
        } catch (e) { /* ignore */ }

        if (nodeStrokes) {
          let solidStroke: SolidPaint | null = null;
          for (const p of nodeStrokes) {
            if (p.type === 'SOLID' && p.visible !== false) {
              solidStroke = p as SolidPaint;
              break;
            }
          }

          if (solidStroke) {
            const hex = rgbToHex(solidStroke.color.r, solidStroke.color.g, solidStroke.color.b);
            const opPct = Math.round((solidStroke.opacity ?? 1) * 100);
            const exactKey = `${hex}|${opPct}`;

            let matchedId = exactMap.get(exactKey);
            if (!matchedId) matchedId = hexMap.get(hex);

            if (matchedId) {
              try {
                await (node as any).setStrokeStyleIdAsync(matchedId);
                strokes++;
              } catch (e) { /* ignore */ }
            }
          }
        }
      }
    }
  }

  debug.push(`Fills: applied=${fills}, attempts=${fillAttempts}, hasStyle=${fillSkippedHasStyle}, noMatch=${fillNoMatch}, failed=${fillApplyFailed}`);
  return { fills, strokes, debug };
}
