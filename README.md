# 2md: Design to Markdown

A Figma plugin that exports layout, styles, and text to Markdown for coding agents. Runs locally without modifying your design or making network requests.

![2md converts a selected Figma login form into Markdown, with a preview and copy or download controls.](assets/cover/cover.png)

## Getting started

The built plugin is included in `dist/`. Node.js is not required to run it.

1. In Figma Desktop, choose **Plugins → Development → Import plugin from manifest…** and select `manifest.json`.
2. Select one frame, component, component set, or instance and run **2md: Design to Markdown**.
3. Review the preview, then click **Copy** or **Download**. Enable **Download with images** in Advanced settings to get a ZIP with image assets.

## Development

Requires Node.js 22+ and npm.

```sh
npm ci
npm run watch      # rebuild on changes
npm run check      # type checking, unit tests, and build
npm run test:ui    # UI tests
```

Install Chromium for UI tests: `npx playwright install chromium`.
Restart the plugin in Figma after making changes.

If you publish a fork, obtain your own plugin ID from Figma and update `manifest.json`.

[Export format](docs/export-format.md) · [Architecture](docs/design.md) · [Checks and publishing](docs/quality.md)

## License and support

[MIT](LICENSE) © 2026 Ilia Khuzhakhmetov. [Third-party notices](docs/third-party-notices.txt); dependency licenses are embedded in `dist/ui.html`.

[huzhah@gmail.com](mailto:huzhah@gmail.com) · [Telegram @huzhah](https://t.me/huzhah)
