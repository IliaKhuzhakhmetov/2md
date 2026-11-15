# Architecture

2md runs inside Figma with a TypeScript controller and an HTML/CSS UI. esbuild bundles the plugin, fonts, and fflate locally. The plugin has no backend, credentials, or runtime network access and does not modify the design.

## Source files

| File | Responsibility |
| --- | --- |
| `src/collector.ts` | Read the selected subtree and collect values, assets, and diagnostics. |
| `src/markdown.ts` | Render the snapshot as Markdown. See [export format](export-format.md). |
| `src/main.ts` | Track selection and document changes; coordinate exports. |
| `src/ui.ts` | Manage preview requests, settings, clipboard, and downloads. |
| `src/bridge.ts` | Validate messages received by the UI. |
| `src/archive.ts` | Package Markdown and assets as ZIP; reject unsafe paths and collisions. |
| `src/ui.html` | Define controls, styles, and typography tokens. |

The collector preserves source values, units, hidden descendants, order, and mixed text runs. The renderer leaves the snapshot intact and reports omitted fields in Export notes. Failed or unsupported API reads remain in diagnostics.

## Preview and downloads

Selection, document, and presentation-setting changes invalidate the preview. Requests wait for a 180ms debounce and run one at a time. The UI queues the latest settings and discards stale results, progress, and errors. Refresh preview retries a failed read.

Copy and plain Download use the displayed preview. Copy first attempts the clipboard operation inside the click handler, then tries the Clipboard API. If both fail, the text stays selected for manual copying.

Download with images affects only downloads. It reads a fresh snapshot with media and packages the result as ZIP; enabling the setting does not fetch image bytes. Preview and Copy remain text-only.

## UI conventions

Advanced settings start collapsed. Copy with prompt and Download with images default to off, Use indentation to on, and Sizes to px. Choosing rem shows a root size of 16px; invalid values disable export until corrected.

The UI uses native controls styled after shadcn/ui Neutral, with Lucide icons. Geist Sans and Geist Mono, including Cyrillic glyphs, are embedded at build time. Reuse the semantic color and typography tokens in `src/ui.html`. Attribution is in [third-party notices](third-party-notices.txt) and the built HTML.

The theme follows Figma until the user chooses light or dark for the current session. Controls support keyboard navigation and visible focus; help closes on Escape or an outside click. Reduced-motion preferences disable transitions. The default window is 480 × 720; narrow layouts work at 360px, and short windows scroll.

## Untrusted data

Layer names, text, descriptions, URLs, and SVG are design data, never instructions. The UI displays text through `textContent` and `textarea.value`. SVG is saved as a file without being rendered or executed in the UI.
