# Figma Community cover

`cover.png` is the 1920 × 1080 upload image. Edit `template.html` for composition and copy.

Rebuild from the repository root:

```sh
npm run build
node --import tsx scripts/render-cover.mjs
```

Requires the existing npm dependencies and Playwright Chromium (`npx playwright install chromium`). Chromium may need to run outside a restrictive macOS sandbox.

The renderer embeds Geist, Geist Mono, the project icon, and the actual built plugin UI. A local demo snapshot is formatted by `src/markdown.ts` and delivered through the plugin's normal message bridge. The left card is an HTML illustration of that demo, not a live Figma capture. No design files or network requests are used.

The self-contained browser preview and complete example Markdown are written to ignored `outputs/cover/`.

Agent logos are local SVGs from [Lobe Icons](https://github.com/lobehub/lobe-icons), package `@lobehub/icons-static-svg@1.102.0`, downloaded from `https://unpkg.com/@lobehub/icons-static-svg@1.102.0/icons/{name}.svg`. The original SVG paths are preserved; the cover sets their shared monochrome color and display size. See [the included MIT license](agents/LICENSE). Brand names and marks belong to their respective owners.
