# Style Guide Extractor

A Figma plugin that extracts typography and colors from your designs and generates a professional visual style guide — with optional AI-powered naming via Claude.

Select any frame or artboard, and the plugin will scan every text layer and color, organize them into a clean style guide layout, create reusable Figma Local Styles, and sync everything back to your layers. No more manually building and updating style guides.

---

## What It Does

- **Extracts** all text styles (fonts, sizes, weights, line heights, spacing) and colors (fills, strokes, variables) from any selected frame
- **Generates** a visual style guide with a typography table and color palette, laid out right next to your design
- **Creates** reusable Figma Local Styles (Text Styles + Paint Styles) so you can apply them across your file
- **Syncs** the created styles back to every matching layer in your selection automatically
- **Detects** duplicate or inconsistent styles and helps you clean them up before generating
- **Names** everything intelligently — or let Claude AI suggest even better names

---

## Key Features

### Typography Extraction
Scans all text layers in your selection and extracts font families, sizes, weights, line heights, and letter spacing. Groups styles by font family, ranks them by usage, and lays them out in a type scale table showing each style rendered in its actual font and size.

### Color Extraction
Extracts every solid fill and stroke color, groups them by hue (Red, Orange, Yellow, Green, Teal, Blue, Purple, Pink, Neutral), and assigns shade tokens from lightest to darkest (e.g., `green-50` through `green-900`). Also resolves Figma Variables if your colors are bound to them.

### AI-Powered Naming (Optional)
Connect a Claude API key and the plugin will send your extracted styles to Claude for smarter naming. Instead of generic labels like "Body Text Medium", AI can suggest contextual names and better color token organization. Works without AI too — you'll just get mechanical naming based on size tiers.

### Duplicate Detection & Resolution
When the plugin finds multiple text styles with the same font and size but slightly different parameters (like one with line-height 1.5 and another with 1.4), it flags them and shows you a side-by-side comparison. You can click each style to locate it in your design, then choose which to keep and which to remove. You can also add notes (like "Overline" or "Caption") to give the naming system more context. Your decisions are cached per artboard, so you won't have to resolve the same duplicates twice.

### Layer Ignore Prefix (`@i`)
Sometimes your designs include elements you don't want in the style guide — like illustrations with many small fonts, or decorative shapes with unique colors. Prefix any layer or group name with `@i` and the plugin will skip it entirely during extraction.

**Example:** If your homepage has an illustration group with its own typography, rename that group from "Illustration" to "@i Illustration". The plugin will ignore everything inside it, giving you a much cleaner output.

### Style Sync
After generating, the plugin automatically syncs the created Figma styles to all matching layers in your selection. You can also use the Sync tab independently to apply existing styles to other frames — select new frames, preview what will be synced, and confirm.

### Multi-Artboard Support
Select multiple frames at once and the plugin will extract from all of them, merging the results into a single unified style guide.

---

## How It Works

1. **Select** a frame or artboard in Figma
2. **Choose** what to extract — Typography, Colors, or both
3. **Click** "Extract Styles" — the plugin scans your selection and shows a summary (text style count, color count, fonts used, any duplicates detected)
4. **Review** any duplicate styles if detected — keep or remove, add notes for better naming
5. **Generate** — with or without AI enhancement, the plugin creates:
   - A visual style guide frame with typography table + color palette
   - Reusable Figma Local Text Styles and Paint Styles
6. **Auto-sync** — styles are immediately applied to all matching layers

---

## Tips from Real Usage

**Fix inconsistencies before generating.** The duplicate detection is there for a reason — when designing, it's easy to accidentally create subtle variations (like a body text with line-height 1.5 in one section and 1.4 in another). Taking a moment to resolve these makes your style guide and your design more consistent.

**Use the `@i` prefix for illustrations.** If your frame has embedded illustrations or decorative elements with lots of small fonts and unique colors, they'll pollute your style guide. Adding `@i` to those groups cleans up the output dramatically.

**Try without AI first.** The mechanical naming works well for most cases. Once you've seen the output, you can decide if AI naming adds enough value to justify the API credits.

---

## With AI vs Without AI

| | Without AI | With AI |
|---|---|---|
| **Typography naming** | Based on font size distribution (H1–H6, Body Text Large/Medium/Small, Caption) | Contextual names that understand your design hierarchy |
| **Color naming** | Grouped by hue with shade tokens (e.g., `green-500`) | Semantic categories (e.g., "Primary", "Surface", "Accent") with meaningful tokens |
| **Cost** | Free | Uses Claude API credits (minimal — one call per generation) |
| **Speed** | Instant | Adds 5–15 seconds for AI processing |

Your Claude API key is stored locally in Figma's `clientStorage` — it never leaves your machine except to make the API call directly to Anthropic.

---

## Getting Started

### Prerequisites
- Figma Desktop app

### Installation (Development)
1. Clone or download this repository
2. Install dependencies:
   ```bash
   npm install
   ```
3. Build the plugin:
   ```bash
   npm run build
   ```
4. In Figma Desktop, go to **Plugins → Development → Import plugin from manifest...**
5. Select the `manifest.json` file from this project

### Enable AI Features (Optional)
1. Get an API key from [console.anthropic.com](https://console.anthropic.com)
2. Open the plugin, expand "AI Settings", and paste your key
3. Toggle "Use AI for smart naming" on

---

## Development

```bash
npm run build    # Compile TypeScript + bundle with esbuild
npm run watch    # Watch mode for development
```

**Tech stack:** TypeScript, esbuild (IIFE bundle), Figma Plugin API

---

## Project Structure

```
src/
├── code.ts                    # Main plugin orchestration
├── ui.html                    # Plugin UI panel
├── types/
│   └── index.ts               # TypeScript type definitions
├── extractors/
│   ├── textExtractor.ts       # Text style extraction + dedup
│   ├── colorExtractor.ts      # Color extraction + categorization
│   └── variableResolver.ts    # Figma Variables resolution
├── generators/
│   ├── typographyGenerator.ts # Typography frame layout
│   ├── colorGenerator.ts      # Color palette frame layout
│   ├── styleCreator.ts        # Figma Local Style creation
│   └── shared.ts              # Shared layout constants + utilities
├── utils/
│   ├── styleNaming.ts         # Unified naming (single source of truth)
│   ├── sizeTiers.ts           # Dynamic font size tier algorithm
│   ├── aiMerger.ts            # Applies AI enhancements to extracted data
│   ├── colorUtils.ts          # RGB/Hex conversion
│   ├── dedup.ts               # Deduplication utilities
│   └── fontUtils.ts           # Font loading + fallbacks
└── sync/
    └── styleSync.ts           # Apply styles to design layers
```

---

## How the Naming System Works

The plugin uses a dynamic naming algorithm that adapts to each project's actual font size distribution — no hardcoded pixel thresholds.

1. **Collects** all distinct font sizes from your selection
2. **Analyzes** the gaps between sizes to find the natural split between headings and body text
3. **Assigns** heading labels (H1–H6) to the larger sizes, body labels (Body Text Large/Medium/Small) to the smaller ones, and Caption for anything below
4. **Recognizes** common layer name patterns — if a layer is named "h1", "body small", "overline", "caption", or "button label", the plugin uses that hint directly
5. **Disambiguates** when multiple styles share the same label by appending weight or font family
6. **Unifies** — both the visual style guide and the Figma Local Styles use the exact same name, computed once from a single source of truth

---

## License

MIT
