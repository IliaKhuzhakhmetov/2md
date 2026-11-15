import { test, expect, Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { pluginHtml, startCoverage, stopCoverage } from './coverage';
import { unzipSync, strFromU8 } from 'fflate';
const html = await pluginHtml();
test.beforeEach(async ({ page }) => startCoverage(page));
test.afterEach(async ({ page }, info) => stopCoverage(page, info));
const selection = {
  type: 'selection',
  selection: { valid: true, id: '1:1', name: 'Login form', type: 'FRAME', width: 390, height: 844 },
};
const markdown =
  '# Frame: Login form\n\n- type: Frame\n- width: 390px\n- height: 844px\n- display: flex\n- flex-direction: column\n- gap: 24px\n- padding: 32px 24px\n- background: #FFFFFF\n\n  ## Layer: Welcome back\n\n  - type: Text\n  - content: `"Welcome back"`\n  - font-family: Geist\n  - font-size: 24px\n  - font-weight: 600\n\n  ## Layer: Email address\n\n  - type: Frame\n  - width: fill\n  - height: 40px\n  - border-radius: 6px\n';
async function send(page: Page, pluginMessage: unknown) {
  await page.evaluate(
    (pluginMessage) =>
      window.dispatchEvent(new MessageEvent('message', { data: { pluginMessage }, source: null })),
    pluginMessage,
  );
}
async function boot(page: Page) {
  await page.setContent(html);
  await page.evaluate(() => {
    (window as any).outbound = [];
    window.addEventListener('message', (event) => {
      if (event.data?.pluginMessage?.type === 'export')
        (window as any).outbound.push(event.data.pluginMessage);
    });
  });
}
async function request(page: Page) {
  await page.waitForFunction(() => (window as any).outbound.length > 0);
  return page.evaluate(() => (window as any).outbound.shift());
}
async function result(page: Page, requestId?: number, text = markdown) {
  const id = requestId ?? (await request(page)).requestId;
  await send(page, {
    type: 'result',
    requestId: id,
    markdown: text,
    filename: 'Login form.md',
    nodeCount: 21,
    warningCount: 0,
    assets: [],
  });
}
async function ready(page: Page) {
  await boot(page);
  await send(page, selection);
  await result(page);
}

test('preview is always visible and selecting a frame automatically loads it', async ({ page }) => {
  await boot(page);
  await expect(page.locator('#instructions')).toBeHidden();
  await expect(page.locator('#output')).toBeVisible();
  await expect(page.locator('#copy')).toBeDisabled();
  await page.screenshot({ path: 'outputs/empty.png' });
  await send(page, selection);
  const req = await request(page);
  expect(req).toMatchObject({
    includeAssets: false,
    includeInstructions: false,
    useIndentation: true,
    sizeUnit: 'px',
  });
  await send(page, { type: 'progress', requestId: req.requestId, count: 20 });
  await expect(page.locator('#status')).toContainText('20');
  await result(page, req.requestId);
  await expect(page.locator('#output')).toHaveValue(markdown);
  await expect(page.locator('#copy')).toBeEnabled();
  await expect(page.locator('#name')).toHaveText('Login form');
});

test('both themes fit the plugin and narrow viewport; fonts are bundled locally', async ({
  page,
}) => {
  const network: string[] = [];
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) network.push(request.url());
  });
  await ready(page);
  for (const dark of [false, true]) {
    await page.evaluate(
      (dark) => document.documentElement.classList.toggle('figma-dark', dark),
      dark,
    );
    await page.evaluate(() => document.fonts.ready);
    expect(
      await page.evaluate(
        () =>
          document.fonts.check('14px "Geist Variable"') &&
          document.fonts.check('12px "Geist Mono Variable"'),
      ),
    ).toBe(true);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.documentElement.scrollHeight <= innerHeight,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `outputs/${dark ? 'dark' : 'light'}.png`,
      animations: 'disabled',
    });
  }
  await page.setViewportSize({ width: 360, height: 640 });
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        document.documentElement.scrollHeight <= innerHeight,
    ),
  ).toBe(true);
  await page.screenshot({ path: 'outputs/narrow.png' });
  expect(network).toEqual([]);
});

test('copy uses the preview immediately and offers manual clipboard fallback', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    document.execCommand = () => false;
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async () => {
          throw Error('denied');
        },
      },
      configurable: true,
    });
  });
  await page.locator('#copy').click();
  await expect(page.locator('#status')).toContainText('Ctrl+C');
  await expect(page.locator('#output')).toBeFocused();
  expect(
    await page
      .locator('#output')
      .evaluate((el: HTMLTextAreaElement) => el.selectionEnd - el.selectionStart),
  ).toBe(markdown.length);
  await page.evaluate(() => {
    document.execCommand = () => true;
  });
  await page.locator('#copy').click();
  await expect(page.locator('#status')).toContainText('Copied');
  expect(await page.evaluate(() => (window as any).outbound)).toEqual([]);
});

test('plain Download saves exactly the preview without reading image bytes', async ({ page }) => {
  await ready(page);
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#download').click();
  const file = await downloadPromise;
  expect(file.suggestedFilename()).toBe('Login form.md');
  expect(await readFile((await file.path())!, 'utf8')).toBe(markdown);
  expect(await page.evaluate(() => (window as any).outbound)).toEqual([]);
});

test('images are collected only for ZIP download and copied Markdown remains payload-free', async ({
  page,
}) => {
  await ready(page);
  await page.locator('summary').click();
  await page.locator('label[for=assets]').click();
  expect(await page.evaluate(() => (window as any).outbound)).toEqual([]);
  await page.locator('#download').click();
  const req = await request(page);
  expect(req.includeAssets).toBe(true);
  const downloadPromise = page.waitForEvent('download');
  await page.evaluate(
    ({ requestId }) =>
      window.dispatchEvent(
        new MessageEvent('message', {
          data: {
            pluginMessage: {
              type: 'result',
              requestId,
              markdown: '# Frame\n[image](assets/image.png)',
              filename: 'Login form.md',
              nodeCount: 21,
              warningCount: 1,
              assets: [
                {
                  key: 'image:a',
                  filename: 'image.png',
                  mime: 'image/png',
                  encoding: 'binary',
                  data: new Uint8Array([137, 80, 78, 71]),
                },
              ],
            },
          },
        }),
      ),
    req,
  );
  const file = await downloadPromise;
  expect(file.suggestedFilename()).toBe('Login form.zip');
  const files = unzipSync(await readFile((await file.path())!));
  expect(strFromU8(files['Login form.md'])).toBe('# Frame\n[image](assets/image.png)');
  expect(Array.from(files['assets/image.png'])).toEqual([137, 80, 78, 71]);
  await expect(page.locator('#status')).toContainText('1 warning');
  await expect(page.locator('#output')).toHaveValue(markdown);
});

test('stale result triggers latest preview without displaying hostile names as HTML', async ({
  page,
}) => {
  await boot(page);
  await send(page, selection);
  const old = await request(page);
  await send(page, {
    type: 'selection',
    selection: { ...selection.selection, name: '<img src=x onerror=alert(1)>', id: '2:1' },
  });
  await result(page, old.requestId, 'STALE');
  await expect(page.locator('#output')).toHaveValue('');
  await result(page, undefined, '# Current');
  await expect(page.locator('#output')).toHaveValue('# Current');
  await expect(page.locator('#name')).toHaveText('<img src=x onerror=alert(1)>');
  await expect(page.locator('img')).toHaveCount(0);
});

test('rapid settings changes serialize exports and forward only the latest options', async ({
  page,
}) => {
  await boot(page);
  await send(page, selection);
  const old = await request(page);
  await page.locator('summary').click();
  await page.locator('#instructions').check();
  await page.locator('#indentation').uncheck();
  await page.getByRole('radio', { name: 'rem', exact: true }).check();
  await page.locator('#rem-base').fill('20');
  await result(page, old.requestId, 'STALE');
  const latest = await request(page);
  expect(latest).toMatchObject({
    includeInstructions: true,
    useIndentation: false,
    sizeUnit: 'rem',
    remBase: 20,
    includeAssets: false,
  });
  await result(page, latest.requestId);
  await expect(page.locator('#copy')).toBeEnabled();
  expect(await page.evaluate(() => (window as any).outbound)).toEqual([]);
});

test('errors allow retry and invalid selections clear the preview', async ({ page }) => {
  await boot(page);
  await send(page, selection);
  const req = await request(page);
  await send(page, { type: 'error', requestId: req.requestId, message: 'Cannot read layer' });
  await expect(page.locator('#status')).toHaveAttribute('data-error', 'true');
  await expect(page.locator('#copy')).toBeDisabled();
  await page.getByRole('button', { name: 'Refresh preview' }).click();
  await result(page);
  await expect(page.locator('#copy')).toBeEnabled();
  await send(page, {
    type: 'selection',
    selection: { valid: false, message: 'Select one frame.' },
  });
  await expect(page.locator('#output')).toHaveValue('');
  await expect(page.locator('#copy')).toBeDisabled();
});

test('keyboard controls, help and invalid rem base are accessible', async ({ page }) => {
  await ready(page);
  await page.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#instructions')).toBeVisible();
  await page.getByRole('button', { name: 'About image downloads' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tooltip')).toContainText('ZIP');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toBeHidden();
  await page.getByRole('radio', { name: 'rem', exact: true }).check();
  await result(page);
  await page.locator('#rem-base').fill('0');
  await expect(page.locator('#copy')).toBeDisabled();
  await expect(page.locator('#status')).toContainText('positive');
  await page.locator('#rem-base').fill('16');
  await result(page);
  await expect(page.locator('#copy')).toBeEnabled();
  await page.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#instructions')).toBeHidden();
  await expect(page.locator('#output')).toBeVisible();
});

test('malformed and foreign request results are ignored', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await boot(page);
  for (const msg of [
    { type: 'selection' },
    { type: 'selection', selection: { valid: true } },
    { type: 'result', requestId: 0 },
    'noise',
    null,
  ])
    await send(page, msg);
  await send(page, selection);
  const req = await request(page);
  await result(page, req.requestId + 10, 'FOREIGN');
  await expect(page.locator('#output')).toHaveValue('');
  await result(page, req.requestId);
  await expect(page.locator('#copy')).toBeEnabled();
  expect(errors).toEqual([]);
});

test('selection change during ZIP collection prevents stale download and refreshes preview', async ({
  page,
}) => {
  await ready(page);
  await page.locator('summary').click();
  const downloads: string[] = [];
  page.on('download', (file) => downloads.push(file.suggestedFilename()));
  await page.locator('label[for=assets]').click();
  await page.locator('#download').click();
  const old = await request(page);
  await send(page, {
    type: 'selection',
    selection: { ...selection.selection, id: '2:1', name: 'New frame' },
  });
  await result(page, old.requestId, 'STALE ZIP');
  const fresh = await request(page);
  expect(fresh.includeAssets).toBe(false);
  await result(page, fresh.requestId, '# New frame');
  await expect(page.locator('#output')).toHaveValue('# New frame');
  expect(downloads).toEqual([]);
});

test('queued preview recovers after an obsolete request fails', async ({ page }) => {
  await boot(page);
  await send(page, selection);
  const old = await request(page);
  await page.locator('summary').click();
  await page.locator('#instructions').check();
  await send(page, { type: 'error', requestId: old.requestId, message: 'Old read failed' });
  const latest = await request(page);
  expect(latest.includeInstructions).toBe(true);
  await result(page, latest.requestId);
  await expect(page.locator('#status')).toHaveText('');
  await expect(page.locator('#status')).toHaveAttribute('data-error', 'false');
});

test('theme toggle follows Figma and updates its accessible state', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => document.documentElement.classList.add('figma-dark'));
  await expect(page.locator('#theme-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#theme-toggle')).toHaveAttribute('title', 'Switch to light theme');
  await page.locator('#theme-toggle').click();
  await expect(page.locator('#theme-toggle')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#theme-toggle')).toHaveAttribute('title', 'Switch to dark theme');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('busy state and refresh availability track pending and completed previews', async ({
  page,
}) => {
  await boot(page);
  await send(page, { type: 'selection', selection: { valid: false } });
  await expect(page.locator('#output')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('#refresh')).toBeDisabled();
  await send(page, selection);
  await expect(page.locator('#output')).toHaveAttribute('aria-busy', 'true');
  const work = await request(page);
  await expect(page.locator('#status')).toHaveText('Reading layers and styles…');
  await expect(page.locator('#refresh')).toBeDisabled();
  await result(page, work.requestId);
  await expect(page.locator('#output')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('#refresh')).toBeEnabled();
  await send(page, { type: 'selection', selection: { valid: false } });
  await expect(page.locator('#output')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('#refresh')).toBeDisabled();
  await expect(page.locator('#status')).toHaveText('Select one frame to preview its Markdown.');
  await expect(page.locator('#dimensions')).toHaveText('Choose a frame or component in Figma.');
  await send(page, { type: 'selection', selection: { valid: false, message: 'Canvas empty' } });
  await expect(page.locator('#status')).toHaveText('Canvas empty');
  await expect(page.locator('#dimensions')).toHaveText('Canvas empty');
});

test('preview byte size and warning grammar remain exact', async ({ page }) => {
  await boot(page);
  await send(page, selection);
  const work = await request(page);
  await send(page, {
    type: 'result',
    requestId: work.requestId,
    markdown: '#'.repeat(1280),
    filename: 'a.md',
    nodeCount: 7,
    warningCount: 1,
    assets: [],
  });
  await expect(page.locator('#metrics')).toHaveText('7 layers · 1.3 KB');
  await expect(page.locator('#status')).toHaveText('1 warning — see export notes.');
  await expect(page.locator('#status')).toHaveAttribute('data-error', 'false');
});

test('fractional rem bases are accepted and px requests retain the default base', async ({
  page,
}) => {
  await ready(page);
  await page.locator('summary').click();
  await page.getByRole('radio', { name: 'rem', exact: true }).check();
  await page.locator('#rem-base').fill('0.5');
  let work = await request(page);
  expect(work.remBase).toBe(0.5);
  await result(page, work.requestId);
  await page.locator('#rem-base').fill('0');
  await expect(page.locator('#status')).toHaveAttribute('data-error', 'true');
  await expect(page.locator('#output')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('#refresh')).toBeDisabled();
  await page.locator('#rem-base').fill('19');
  work = await request(page);
  await result(page, work.requestId);
  await page.getByRole('radio', { name: 'px', exact: true }).check();
  work = await request(page);
  expect(work.remBase).toBe(16);
  await result(page, work.requestId);
});

test('clipboard fallback locks export actions and restores selection after success', async ({
  page,
}) => {
  await ready(page);
  await page.evaluate(() => {
    document.execCommand = () => {
      throw new Error('legacy clipboard unavailable');
    };
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText(text: string) {
          (window as any).copiedText = text;
          return new Promise<void>((resolve) => {
            (window as any).finishCopy = resolve;
          });
        },
      },
    });
    const output = document.querySelector<HTMLTextAreaElement>('#output')!;
    output.setSelectionRange(2, 5);
  });
  await page.locator('#copy').click();
  await expect(page.locator('#copy')).toBeDisabled();
  await expect(page.locator('#download')).toBeDisabled();
  expect(await page.evaluate(() => (window as any).copiedText)).toBe(markdown);
  await page.evaluate(() => (window as any).finishCopy());
  await expect(page.locator('#status')).toHaveText('Copied to clipboard.');
  await expect(page.locator('#copy')).toBeEnabled();
  expect(
    await page
      .locator('#output')
      .evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd]),
  ).toEqual([2, 5]);
});

test('ZIP errors are visible and a single-asset download uses singular grammar', async ({
  page,
}) => {
  await ready(page);
  await page.locator('summary').click();
  await page.locator('label[for=assets]').click();
  await page.locator('#download').click();
  let work = await request(page);
  await expect(page.locator('#status')).toHaveText('Collecting images and SVG…');
  await expect(page.locator('#copy')).toBeDisabled();
  await expect(page.locator('#download')).toBeDisabled();
  await send(page, {
    type: 'result',
    requestId: work.requestId,
    markdown,
    filename: 'a.md',
    nodeCount: 1,
    warningCount: 0,
    assets: [
      {
        key: 'a',
        filename: '../unsafe.svg',
        mime: 'image/svg+xml',
        encoding: 'utf8',
        data: '<svg/>',
      },
    ],
  });
  await expect(page.locator('#status')).toHaveText('Could not create ZIP: Unsafe asset filename.');
  await expect(page.locator('#status')).toHaveAttribute('data-error', 'true');
  await page.locator('#download').click();
  work = await request(page);
  const downloaded = page.waitForEvent('download');
  await send(page, {
    type: 'result',
    requestId: work.requestId,
    markdown,
    filename: 'a.md',
    nodeCount: 1,
    warningCount: 0,
    assets: [
      { key: 'a', filename: 'safe.svg', mime: 'image/svg+xml', encoding: 'utf8', data: '<svg/>' },
    ],
  });
  await downloaded;
  await expect(page.locator('#status')).toHaveText('ZIP sent to downloads · 1 asset.');
  await expect(page.locator('#status')).toHaveAttribute('data-error', 'false');
});
