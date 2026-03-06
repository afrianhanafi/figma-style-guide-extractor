import { ExtractedTextStyle, ExtractedColor, ExtractedData, AIEnhancedData } from './types';
import { extractTextStyles, groupByFontFamily } from './extractors/textExtractor';
import { extractColors, categorizeColors } from './extractors/colorExtractor';
import { loadAllRequiredFonts, STYLE_GUIDE_WIDTH } from './generators/shared';
import { generateTypographyFrame } from './generators/typographyGenerator';
import { generateColorsFrame } from './generators/colorGenerator';
import { createFigmaTextStyles, createFigmaPaintStyles } from './generators/styleCreator';
import { applyAITextEnhancements, applyAIColorEnhancements } from './utils/aiMerger';
import { computeAllStyleNames } from './utils/styleNaming';
import { syncStyles } from './sync/styleSync';

figma.skipInvisibleInstanceChildren = true;

figma.showUI(__html__, { width: 360, height: 480, themeColors: true });

// ─── Helpers ───

function sendStatus(message: string, step?: number, totalSteps?: number) {
  figma.ui.postMessage({ type: 'status', message, step, totalSteps });
}
function sendError(message: string) {
  figma.ui.postMessage({ type: 'error', message });
}

// ─── Selection Change Listener (5a) ───

function emitSelectionState() {
  const sel = figma.currentPage.selection;
  const validTypes = ['FRAME', 'COMPONENT', 'INSTANCE', 'SECTION', 'COMPONENT_SET'];
  const validNodes = sel.filter(n => validTypes.includes(n.type));
  figma.ui.postMessage({
    type: 'selection-changed',
    hasValidSelection: validNodes.length > 0,
    selectionName: validNodes.length > 0 ? validNodes[0].name : null,
    selectionCount: validNodes.length,
  });
}

figma.on('selectionchange', emitSelectionState);
// Emit initial state after UI loads
setTimeout(() => emitSelectionState(), 150);

// ─── Pending data between Phase A and Phase B ───

let pendingTextStyles: ExtractedTextStyle[] = [];
let pendingFamilyUsage: Map<string, number> = new Map();
let pendingColors: ExtractedColor[] = [];
let pendingSelectedNodes: SceneNode[] = [];
let pendingGenerateTypography = true;
let pendingGenerateColors = true;
let pendingDuplicates: DuplicateGroup[] = [];

// ─── Duplicate Detection ───

interface DuplicateStyleEntry {
  index: number;
  fontWeight: number;
  fontStyle: string;
  fontSize: number;
  lineHeight: { value: number; unit: string };
  letterSpacing: { value: number; unit: string };
  textStyleName: string | null;
  nodeName: string | null;
  nodeId: string | null;
}

interface DuplicateGroup {
  fontFamily: string;
  fontSize: number;
  styles: DuplicateStyleEntry[];
}

function findDuplicateGroups(styles: ExtractedTextStyle[]): DuplicateGroup[] {
  const sizeGroups = new Map<string, DuplicateStyleEntry[]>();

  for (let i = 0; i < styles.length; i++) {
    const s = styles[i];
    const key = `${s.fontFamily}|${s.fontSize}`;
    const group = sizeGroups.get(key) ?? [];
    group.push({
      index: i,
      fontWeight: s.fontWeight,
      fontStyle: s.fontStyle,
      fontSize: s.fontSize,
      lineHeight: s.lineHeight,
      letterSpacing: s.letterSpacing,
      textStyleName: s.textStyleName ?? null,
      nodeName: s.nodeName ?? null,
      nodeId: s.nodeId ?? null,
    });
    sizeGroups.set(key, group);
  }

  const duplicates: DuplicateGroup[] = [];
  for (const [key, entries] of sizeGroups) {
    if (entries.length > 1) {
      const [fontFamily, fontSizeStr] = key.split('|');
      duplicates.push({
        fontFamily,
        fontSize: parseFloat(fontSizeStr),
        styles: entries,
      });
    }
  }

  return duplicates;
}

/** Continue flow after duplicates are resolved (or if none found) */
function sendToAI() {
  sendStatus('Sending data to AI for smart naming...');
  figma.ui.postMessage({
    type: 'raw-data-for-ai',
    payload: {
      textStyles: pendingTextStyles,
      colors: pendingColors,
    },
  });
}

// ─── Message handler ───

figma.ui.onmessage = async (msg: { type: string; [key: string]: unknown }) => {

  // ─── API Key persistence ───
  if (msg.type === 'load-api-key') {
    const key = await figma.clientStorage.getAsync('claude-api-key');
    figma.ui.postMessage({ type: 'api-key-loaded', key: key ?? null });
    return;
  }

  if (msg.type === 'save-api-key') {
    await figma.clientStorage.setAsync('claude-api-key', msg.key as string);
    return;
  }

  // ─── AI Toggle persistence (7c) ───
  if (msg.type === 'load-ai-toggle') {
    const pref = await figma.clientStorage.getAsync('ai-toggle-pref');
    figma.ui.postMessage({ type: 'ai-toggle-loaded', enabled: pref });
    return;
  }

  if (msg.type === 'save-ai-toggle') {
    await figma.clientStorage.setAsync('ai-toggle-pref', msg.enabled as boolean);
    return;
  }

  // ─── Focus node (from duplicate modal) ───
  if (msg.type === 'focus-node') {
    const nodeId = msg.nodeId as string;
    if (nodeId) {
      const node = await figma.getNodeByIdAsync(nodeId);
      if (node && node.type !== 'DOCUMENT' && node.type !== 'PAGE') {
        figma.currentPage.selection = [node as SceneNode];
        figma.viewport.scrollAndZoomIntoView([node as SceneNode]);
      }
    }
    return;
  }

  // ─── Style Sync ───
  if (msg.type === 'sync-styles') {
    const selection = figma.currentPage.selection;

    if (selection.length === 0) {
      sendError('Please select one or more frames or artboards to sync.');
      return;
    }

    const validTypes: string[] = ['FRAME', 'COMPONENT', 'INSTANCE', 'SECTION', 'COMPONENT_SET'];
    const validNodes = selection.filter(n => validTypes.includes(n.type));

    if (validNodes.length === 0) {
      sendError('Please select frames, components, or sections.');
      return;
    }

    const syncTypography = msg.syncTypography !== false;
    const syncColors = msg.syncColors !== false;

    if (!syncTypography && !syncColors) {
      sendError('Please select at least one option to sync.');
      return;
    }

    // Sync preview: count local styles for user confirmation (3e)
    const localTextStyles = syncTypography ? await figma.getLocalTextStylesAsync() : [];
    const localPaintStyles = syncColors ? await figma.getLocalPaintStylesAsync() : [];
    let totalNodes = 0;
    for (const node of validNodes) {
      if ('findAll' in node) {
        totalNodes += (node as FrameNode).findAll(() => true).length;
      }
      totalNodes++;
    }

    figma.ui.postMessage({
      type: 'sync-preview',
      textStyleCount: localTextStyles.length,
      paintStyleCount: localPaintStyles.length,
      nodeCount: totalNodes,
      frameCount: validNodes.length,
    });
    return;
  }

  // ─── Confirm sync after preview (3e) ───
  if (msg.type === 'confirm-sync') {
    const selection = figma.currentPage.selection;
    const validTypes: string[] = ['FRAME', 'COMPONENT', 'INSTANCE', 'SECTION', 'COMPONENT_SET'];
    const validNodes = selection.filter(n => validTypes.includes(n.type));

    const syncTypography = msg.syncTypography !== false;
    const syncColors = msg.syncColors !== false;

    try {
      sendStatus('Syncing styles...', 1, 1);
      const result = await syncStyles(
        validNodes,
        syncTypography,
        syncColors,
        (s) => sendStatus(s, 1, 1)
      );

      const total = result.textStylesApplied + result.paintFillsApplied + result.paintStrokesApplied;
      figma.ui.postMessage({
        type: 'done',
        mode: 'sync',
        summary: {
          nodesScanned: result.nodesScanned,
          textStylesApplied: result.textStylesApplied,
          fillsApplied: result.paintFillsApplied,
          strokesApplied: result.paintStrokesApplied,
          localTextStyleCount: result.localTextStyleCount,
          localPaintStyleCount: result.localPaintStyleCount,
          totalApplied: total,
        },
      });

      if (total > 0) {
        figma.notify(`Style Sync: ${total} styles applied`);
      } else {
        figma.notify('No styles were synced.', { timeout: 3000 });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      sendError(`Sync error: ${message}`);
    }
    return;
  }

  // ─── Phase A: Extract raw data ───
  if (msg.type === 'generate') {
    const selection = figma.currentPage.selection;

    if (selection.length === 0) {
      sendError('Please select a frame or artboard first.');
      return;
    }

    const validTypes: string[] = ['FRAME', 'COMPONENT', 'INSTANCE', 'SECTION', 'COMPONENT_SET'];
    const validNodes = selection.filter(n => validTypes.includes(n.type));

    if (validNodes.length === 0) {
      sendError('Please select a frame, component, or section.');
      return;
    }

    const generateTypography = msg.generateTypography !== false;
    const generateColors = msg.generateColors !== false;
    pendingGenerateTypography = generateTypography;
    pendingGenerateColors = generateColors;
    pendingSelectedNodes = validNodes;

    try {
      // Multi-artboard support (7b): extract from all selected nodes
      pendingTextStyles = [];
      pendingFamilyUsage = new Map();
      pendingColors = [];

      const extractSteps = (generateTypography ? 1 : 0) + (generateColors ? 1 : 0);
      let extractStep = 0;

      for (const node of validNodes) {
        if (generateTypography) {
          extractStep++;
          sendStatus(`Extracting text styles${validNodes.length > 1 ? ` (${node.name})` : ''}...`, extractStep, extractSteps);
          const result = await extractTextStyles(node);
          pendingTextStyles.push(...result.styles);
          for (const [family, count] of result.familyUsage) {
            pendingFamilyUsage.set(family, (pendingFamilyUsage.get(family) ?? 0) + count);
          }
        }

        if (generateColors) {
          extractStep++;
          sendStatus(`Extracting colors${validNodes.length > 1 ? ` (${node.name})` : ''}...`, extractStep, extractSteps);
          const nodeColors = await extractColors(node);
          pendingColors.push(...nodeColors);
        }
      }

      if (pendingTextStyles.length === 0 && pendingColors.length === 0) {
        sendError('No text styles or colors found in the selected frame.');
        return;
      }

      // Count nodes for large selection warning (5b)
      let nodeCount = 0;
      for (const node of validNodes) {
        if ('findAll' in node) {
          nodeCount += (node as FrameNode).findAll(() => true).length;
        }
      }

      // Check for duplicates
      pendingDuplicates = pendingTextStyles.length > 0 ? findDuplicateGroups(pendingTextStyles) : [];

      // Load cached duplicate decisions (3d)
      let cachedDecisions = null;
      if (pendingDuplicates.length > 0 && validNodes.length === 1) {
        cachedDecisions = await figma.clientStorage.getAsync(`dup-decisions-${validNodes[0].id}`);
      }

      // Send extraction summary to UI (3a)
      figma.ui.postMessage({
        type: 'extraction-summary',
        textStyleCount: pendingTextStyles.length,
        colorCount: pendingColors.length,
        duplicateGroupCount: pendingDuplicates.length,
        nodeCount,
        fontFamilies: [...new Set(pendingTextStyles.map(s => s.fontFamily))],
        selectionName: validNodes.length === 1 ? validNodes[0].name : `${validNodes.length} frames`,
        cachedDecisions,
      });
      // Wait for 'continue-generation' from UI

    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      sendError(`Error: ${message}`);
    }
    return;
  }

  // ─── Continue after extraction summary (3a) ───
  if (msg.type === 'continue-generation') {
    if (pendingSelectedNodes.length === 0) {
      sendError('No pending data. Please generate again.');
      return;
    }

    // Check duplicates → show modal or proceed to AI
    if (pendingDuplicates.length > 0) {
      sendStatus('Duplicate styles found — please review...');
      // Resize UI for modal (2b)
      figma.ui.resize(420, 560);
      figma.ui.postMessage({ type: 'duplicates-found', groups: pendingDuplicates });
      return;
    }

    sendToAI();
    return;
  }

  // ─── Duplicates resolved by user ───
  if (msg.type === 'duplicates-resolved') {
    // Resize back to normal (2b)
    figma.ui.resize(360, 480);

    const actions = msg.actions as { index: number; action: 'keep' | 'remove'; notes?: string }[];

    // Cache decisions for this artboard (3d)
    if (pendingSelectedNodes.length === 1) {
      await figma.clientStorage.setAsync(`dup-decisions-${pendingSelectedNodes[0].id}`, actions);
    }

    // Apply removals
    const removeIndices = new Set(actions.filter(a => a.action === 'remove').map(a => a.index));
    const notesMap = new Map<number, string>();
    for (const a of actions) {
      if (a.action === 'keep' && a.notes) {
        notesMap.set(a.index, a.notes);
      }
    }

    pendingTextStyles = pendingTextStyles
      .map((style, i) => {
        if (removeIndices.has(i)) return null;
        if (notesMap.has(i)) {
          return { ...style, notes: notesMap.get(i)! };
        }
        return style;
      })
      .filter((s): s is ExtractedTextStyle => s !== null);

    sendToAI();
    return;
  }

  // ─── Phase B: Process + Generate (after AI response or skip) ───
  if (msg.type === 'ai-enhanced-data' || msg.type === 'ai-skipped') {
    if (pendingSelectedNodes.length === 0) {
      sendError('No pending data. Please generate again.');
      return;
    }

    try {
      let textStyles = pendingTextStyles;
      let colors = pendingColors;
      let hasAIData = false;

      // Calculate total steps dynamically
      let totalSteps = 1; // processing
      if (textStyles.length > 0) totalSteps++; // load fonts
      totalSteps++; // create styles
      if (pendingGenerateTypography && textStyles.length > 0) totalSteps++; // gen typography
      if (pendingGenerateColors && colors.length > 0) totalSteps++; // gen colors
      totalSteps++; // sync
      let step = 0;

      if (msg.type === 'ai-enhanced-data') {
        const aiData = msg.payload as AIEnhancedData;
        step++;
        sendStatus('Applying AI enhancements...', step, totalSteps);
        if (textStyles.length > 0) {
          textStyles = applyAITextEnhancements(pendingTextStyles, aiData.textStyles);
        }
        if (colors.length > 0) {
          colors = applyAIColorEnhancements(pendingColors, aiData.colorCategories);
        }
        hasAIData = true;
        figma.notify('AI naming applied successfully', { timeout: 2000 });
      }

      // Pre-compute unified naming (single source of truth for both style guide + Figma styles)
      if (textStyles.length > 0) {
        computeAllStyleNames(textStyles);
      }

      // Step: Process and categorize
      step++;
      sendStatus('Processing styles...', step, totalSteps);
      const fontFamilies = pendingGenerateTypography ? groupByFontFamily(textStyles, pendingFamilyUsage) : [];
      const colorCategories = pendingGenerateColors ? categorizeColors(colors, hasAIData) : [];

      const data: ExtractedData = {
        textStyles,
        fontFamilies,
        colors: colorCategories,
      };

      // Step: Load fonts
      if (textStyles.length > 0) {
        step++;
        sendStatus('Loading fonts...', step, totalSteps);
        await loadAllRequiredFonts(textStyles);
      }

      // Step: Create reusable Figma styles
      step++;
      sendStatus('Creating Figma styles...', step, totalSteps);
      const textStylesCreated = pendingGenerateTypography ? await createFigmaTextStyles(textStyles) : 0;
      const paintStylesCreated = pendingGenerateColors ? await createFigmaPaintStyles(colors) : 0;

      // Step: Generate typography frame
      let typographyFrame: FrameNode | null = null;
      if (pendingGenerateTypography && textStyles.length > 0) {
        step++;
        sendStatus('Generating typography...', step, totalSteps);
        typographyFrame = await generateTypographyFrame(data);
      }

      // Step: Generate colors frame
      let colorsFrame: FrameNode | null = null;
      if (pendingGenerateColors && colorCategories.length > 0) {
        step++;
        sendStatus('Generating colors...', step, totalSteps);
        colorsFrame = await generateColorsFrame(data);
      }

      // Position frames
      const primaryNode = pendingSelectedNodes[0];
      const bounds = primaryNode.absoluteBoundingBox;
      const generatedFrames: FrameNode[] = [];

      if (bounds) {
        let nextX = bounds.x + bounds.width + 100;

        if (typographyFrame) {
          typographyFrame.x = nextX;
          typographyFrame.y = bounds.y;
          nextX += STYLE_GUIDE_WIDTH + 100;
          generatedFrames.push(typographyFrame);
        }

        if (colorsFrame) {
          colorsFrame.x = nextX;
          colorsFrame.y = bounds.y;
          generatedFrames.push(colorsFrame);
        }
      }

      if (generatedFrames.length > 0) {
        figma.currentPage.selection = generatedFrames;
        figma.viewport.scrollAndZoomIntoView(generatedFrames);
      }

      // Step: Auto-sync styles
      step++;
      sendStatus('Syncing styles to all layers...', step, totalSteps);
      const nodesToSync: SceneNode[] = [...pendingSelectedNodes];
      if (typographyFrame) nodesToSync.push(typographyFrame);
      if (colorsFrame) nodesToSync.push(colorsFrame);

      const syncResult = await syncStyles(
        nodesToSync,
        pendingGenerateTypography,
        pendingGenerateColors,
        (s) => sendStatus(s, step, totalSteps)
      );

      // Send structured done for completion card (4d)
      figma.ui.postMessage({
        type: 'done',
        mode: 'generate',
        summary: {
          textStyleCount: textStyles.length,
          colorCount: colors.length,
          fontFamilyCount: fontFamilies.length,
          textStylesCreated,
          paintStylesCreated,
          syncTextApplied: syncResult.textStylesApplied,
          syncFillsApplied: syncResult.paintFillsApplied,
          syncStrokesApplied: syncResult.paintStrokesApplied,
          hasAIData,
          nodesScanned: syncResult.nodesScanned,
        },
      });
      figma.notify('Style guide generated & styles synced!');

      // Clean up pending state
      pendingTextStyles = [];
      pendingFamilyUsage = new Map();
      pendingColors = [];
      pendingSelectedNodes = [];
      pendingGenerateTypography = true;
      pendingGenerateColors = true;
      pendingDuplicates = [];

    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      sendError(`Error: ${message}`);
    }
    return;
  }
};
