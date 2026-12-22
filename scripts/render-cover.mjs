// Run: node --import tsx scripts/render-cover.mjs
// Uses the built plugin UI and its actual Markdown renderer with a local demo snapshot.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { renderMarkdown } from '../src/markdown.ts';

const root = new URL('../', import.meta.url);
const read = (path, encoding = 'utf8') => readFile(new URL(path, root), encoding);
const fonts = await Promise.all(
  ['geist', 'geist-mono'].map(async (family) => {
    const data = await read(
      `node_modules/@fontsource-variable/${family}/files/${family}-latin-wght-normal.woff2`,
      null,
    );
    const name = family === 'geist' ? 'Geist Variable' : 'Geist Mono Variable';
    return `@font-face{font-family:'${name}';font-style:normal;font-weight:100 900;src:url(data:font/woff2;base64,${data.toString('base64')}) format('woff2');}`;
  }),
);

const nodes = [];
function layer(name, type, parent, properties) {
  const id = `cover:${nodes.length + 1}`;
  const node = {
    id,
    name,
    type,
    parentId: parent?.id ?? null,
    depth: parent ? parent.depth + 1 : 0,
    children: [],
    properties,
    css: {},
    resolvedVariables: {},
  };
  nodes.push(node);
  parent?.children.push(id);
  return node;
}
const paint = (hex) => ({
  type: 'SOLID',
  color: {
    r: parseInt(hex.slice(1, 3), 16) / 255,
    g: parseInt(hex.slice(3, 5), 16) / 255,
    b: parseInt(hex.slice(5, 7), 16) / 255,
    hex,
  },
});
function text(name, parent, size, weight = 400, color = '#171717') {
  return layer(name, 'TEXT', parent, {
    characters: name,
    fontName: { family: 'Geist', style: weight === 600 ? 'SemiBold' : 'Regular' },
    fontSize: size,
    fontWeight: weight,
    fills: [paint(color)],
  });
}
const frame = layer('Login form', 'FRAME', null, {
  width: 480,
  height: 368,
  layoutMode: 'VERTICAL',
  paddingTop: 32,
  paddingRight: 32,
  paddingBottom: 32,
  paddingLeft: 32,
  fills: [paint('#FFFFFF')],
});
text('Welcome back', frame, 26, 600);
text('Sign in to your workspace.', frame, 14, 400, '#737373');
for (const [label, value] of [
  ['Email address', 'you@example.com'],
  ['Password', '••••••••'],
]) {
  const field = layer(label, 'FRAME', frame, { layoutMode: 'VERTICAL', itemSpacing: 8 });
  text(label, field, 12, 500);
  const input = layer('Input', 'FRAME', field, {
    width: 416,
    height: 40,
    cornerRadius: 6,
    strokes: [paint('#E5E5E5')],
    strokeWeight: 1,
  });
  text(value, input, 13, 400, '#999999');
}
const button = layer('Button', 'FRAME', frame, {
  width: 416,
  height: 40,
  cornerRadius: 6,
  fills: [paint('#171717')],
});
text('Continue', button, 13, 500, '#FFFFFF');
const markdown = renderMarkdown(
  {
    schemaVersion: 1,
    documentColorProfile: 'SRGB',
    file: '2md cover example',
    page: 'Cover',
    rootId: frame.id,
    nodes,
    styles: {},
    variables: {},
    collections: {},
    assets: [],
    warnings: [],
    includeAssets: false,
  },
  { useIndentation: true, sizeUnit: 'px' },
);
const ui = await read('dist/ui.html');
const { name } = JSON.parse(await read('manifest.json'));
const payload = JSON.stringify({ name, ui, markdown, nodeCount: nodes.length }).replace(
  /</g,
  '\\u003c',
);
const bootstrap = `
const demo = ${payload};
document.getElementById('plugin-name').textContent = demo.name;
const plugin = document.querySelector('iframe');
function send(pluginMessage) { plugin.contentWindow.postMessage({ pluginMessage }, '*'); }
window.addEventListener('message', ({ source, data }) => {
  if (source !== plugin.contentWindow) return;
  const message = data?.pluginMessage;
  if (message?.type === 'ready') send({ type: 'selection', selection: {
    valid: true, id: 'cover:1', name: 'Login form', type: 'FRAME', width: 480, height: 368
  }});
  if (message?.type === 'export') send({ type: 'result', requestId: message.requestId,
    markdown: demo.markdown, filename: 'Login form.md', nodeCount: demo.nodeCount, warningCount: 0, assets: []
  });
});
plugin.srcdoc = demo.ui;
`;
const icon = (await read('assets/icons/icon-128-transparent.png', null)).toString('base64');
const agents = await Promise.all(
  ['claude', 'codex', 'deepseek', 'cursor', 'gemini', 'githubcopilot', 'windsurf'].map((name) =>
    read(`assets/cover/agents/${name}.svg`),
  ),
);
const html = (await read('assets/cover/template.html'))
  .replace('/* COVER_FONTS */', () => fonts.join('\n'))
  .replace('<!-- COVER_ICON -->', () => `data:image/png;base64,${icon}`)
  .replace('<!-- COVER_AGENTS -->', () => agents.join('\n'))
  .replace('/* COVER_BOOTSTRAP */', () => bootstrap);
await mkdir(new URL('outputs/cover/', root), { recursive: true });
await writeFile(new URL('outputs/cover/preview.html', root), html);
await writeFile(new URL('outputs/cover/example.md', root), markdown);

const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setContent(html);
  const plugin = page.frameLocator('iframe');
  await plugin.locator('#copy:enabled').waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await document.querySelector('iframe').contentDocument.fonts.ready;
  });
  if ((await plugin.locator('#output').inputValue()) !== markdown)
    throw new Error('Plugin preview does not match the demo export.');
  if (errors.length) throw new Error(errors.join('\n'));
  await page.screenshot({ path: fileURLToPath(new URL('assets/cover/cover.png', root)) });
  console.log('Rendered assets/cover/cover.png (1920 × 1080) using the actual plugin UI.');
  console.log('Editable preview: outputs/cover/preview.html');
} finally {
  await browser.close();
}
