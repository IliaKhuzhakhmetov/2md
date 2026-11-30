import type { RenderOptions, ToPlugin, ToUI } from './model';
import { readHostMessage } from './bridge';
import { createArchive } from './archive';

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const copy = byId<HTMLButtonElement>('copy'),
  download = byId<HTMLButtonElement>('download');
const refresh = byId<HTMLButtonElement>('refresh'),
  status = byId('status');
const assets = byId<HTMLInputElement>('assets'),
  instructions = byId<HTMLInputElement>('instructions');
const indentation = byId<HTMLInputElement>('indentation'),
  remBase = byId<HTMLInputElement>('rem-base');
const output = byId<HTMLTextAreaElement>('output');
const themeToggle = byId<HTMLButtonElement>('theme-toggle');
const root = document.documentElement;
const isDarkTheme = () => getComputedStyle(root).colorScheme === 'dark';
function updateThemeToggle() {
  const dark = isDarkTheme();
  themeToggle.setAttribute('aria-pressed', String(dark));
  themeToggle.title = dark ? 'Switch to light theme' : 'Switch to dark theme';
}
themeToggle.addEventListener('click', () => {
  root.dataset.theme = isDarkTheme() ? 'light' : 'dark';
  updateThemeToggle();
});
// Follow Figma until manually overridden for this plugin session.
new MutationObserver(updateThemeToggle).observe(root, {
  attributes: true,
  attributeFilter: ['class'],
});
updateThemeToggle();
type Result = Extract<ToUI, { type: 'result' }>;
let valid = false,
  requestId = 0,
  revision = 0,
  copying = false;
let active: { id: number; revision: number; kind: 'preview' | 'download' } | null = null;
let preview: Result | null = null;
let pending = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const send = (message: ToPlugin) => parent.postMessage({ pluginMessage: message }, '*');
const sizeUnit = () =>
  document.querySelector<HTMLInputElement>('input[name=unit]:checked')!
    .value as RenderOptions['sizeUnit'];
const optionsValid = () =>
  sizeUnit() !== 'rem' || (Number.isFinite(remBase.valueAsNumber) && remBase.valueAsNumber > 0);
function say(text: string, error = false) {
  status.textContent = text;
  status.dataset.error = String(error);
}
function exportActionsDisabled(): boolean {
  return !valid || !preview || !!active || pending || copying || !optionsValid();
}
function buttons() {
  copy.disabled = download.disabled = exportActionsDisabled();
  refresh.disabled = !valid || !!active || !optionsValid();
  output.setAttribute('aria-busy', String(!!active || pending));
  byId('download-label').textContent = assets.checked ? 'Download ZIP' : 'Download';
}
function begin(kind: 'preview' | 'download') {
  if (!valid || active || !optionsValid()) return;
  clearTimeout(timer);
  pending = false;
  active = { id: ++requestId, revision, kind };
  buttons();
  say(kind === 'preview' ? 'Reading layers and styles…' : 'Collecting images and SVG…');
  send({
    type: 'export',
    requestId,
    includeAssets: kind === 'download',
    includeInstructions: instructions.checked,
    useIndentation: indentation.checked,
    sizeUnit: sizeUnit(),
    remBase: optionsValid() && sizeUnit() === 'rem' ? remBase.valueAsNumber : 16,
  });
}
function schedule(delay = 180) {
  clearTimeout(timer);
  pending = valid && optionsValid();
  if (pending && !active) timer = setTimeout(() => begin('preview'), delay);
  buttons();
}
function invalidate() {
  revision++;
  preview = null;
  output.value = '';
  byId('metrics').textContent = '';
  output.placeholder = valid
    ? 'Updating Markdown preview…'
    : 'Your Markdown will appear here.\nSelect a frame or component to start.';
  schedule();
  if (!optionsValid()) say('Enter a positive root font size in px.', true);
  else if (valid) say('Updating preview…');
}
function details(message: Result): string {
  const size = new Blob([message.markdown]).size;
  return `${message.nodeCount} layers · ${(size / 1024).toFixed(1)} KB`;
}
function warnings(message: Result): string {
  return message.warningCount
    ? ` ${message.warningCount} warning${message.warningCount === 1 ? '' : 's'} — see export notes.`
    : '';
}
async function copyText(text: string): Promise<boolean> {
  // Keep this synchronous path within the click gesture for Figma's iframe.
  const start = output.selectionStart,
    end = output.selectionEnd,
    scroll = output.scrollTop;
  output.focus();
  output.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    /* Clipboard API fallback. */
  }
  if (!copied) {
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      /* Keep text selected for manual copy. */
    }
  }
  if (copied) {
    output.setSelectionRange(start, end);
    output.scrollTop = scroll;
  }
  return copied;
}
function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function copyPreview() {
  if (copy.disabled || !preview) return;
  const current = preview,
    started = revision;
  copying = true;
  buttons();
  const copied = await copyText(current.markdown);
  copying = false;
  buttons();
  if (started !== revision) return;
  say(
    copied
      ? `Copied to clipboard.${warnings(current)}`
      : 'Clipboard unavailable. Press ⌘C / Ctrl+C in the preview, or download the file.',
    !copied,
  );
  if (copied) copy.focus();
}
copy.addEventListener('click', copyPreview);
function downloadPreview() {
  if (download.disabled || !preview) return;
  if (assets.checked) {
    begin('download');
    return;
  }
  try {
    save(new Blob([preview.markdown], { type: 'text/markdown;charset=utf-8' }), preview.filename);
    say(`Markdown sent to downloads.${warnings(preview)}`);
  } catch {
    say('Download failed. Try again or copy the preview.', true);
  }
}
download.addEventListener('click', downloadPreview);
refresh.addEventListener('click', invalidate);
for (const option of [instructions, indentation]) option.addEventListener('change', invalidate);
for (const radio of document.querySelectorAll<HTMLInputElement>('input[name=unit]'))
  radio.addEventListener('change', () => {
    byId('rem-setting').hidden = sizeUnit() !== 'rem';
    invalidate();
  });
remBase.addEventListener('input', invalidate);
assets.addEventListener('change', () => {
  // Do not fetch media just because the toggle changed. Cancel an obsolete ZIP.
  if (active?.kind === 'download') invalidate();
  buttons();
});

// Click/keyboard tooltips remain open for reading, and dismiss on Escape/outside click.
function closeHelp() {
  for (const button of document.querySelectorAll<HTMLButtonElement>('.info')) {
    button.setAttribute('aria-expanded', 'false');
    byId(button.getAttribute('aria-controls')!).hidden = true;
  }
}
for (const button of document.querySelectorAll<HTMLButtonElement>('.info')) {
  button.addEventListener('click', () => {
    const open = button.getAttribute('aria-expanded') !== 'true';
    closeHelp();
    button.setAttribute('aria-expanded', String(open));
    byId(button.getAttribute('aria-controls')!).hidden = !open;
  });
}
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeHelp();
});
document.addEventListener('click', (event) => {
  if (!(event.target as Element).closest('.info, .tooltip')) closeHelp();
});

function showSelection(message: Extract<ToUI, { type: 'selection' }>): void {
  valid = message.selection.valid;
  byId('name').textContent = valid ? message.selection.name! : 'No frame selected';
  byId('name').title = valid ? message.selection.name! : '';
  byId('dimensions').textContent = valid
    ? `${message.selection.width} × ${message.selection.height} · ${message.selection.type}`
    : message.selection.message || 'Choose a frame or component in Figma.';
  invalidate();
  if (!valid) say(message.selection.message || 'Select one frame to preview its Markdown.');
}
function showResult(message: Result, kind: 'preview' | 'download'): void {
  if (kind === 'preview') {
    preview = message;
    output.value = message.markdown;
    byId('metrics').textContent = details(message);
    say(warnings(message).trim());
  } else {
    try {
      say('Preparing ZIP…');
      const bytes = createArchive(message.markdown, message.filename, message.assets);
      save(
        new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }),
        message.filename.replace(/\.md$/i, '') + '.zip',
      );
      say(
        `ZIP sent to downloads · ${message.assets.length} asset${message.assets.length === 1 ? '' : 's'}.${warnings(message)}`,
      );
    } catch (error) {
      say(`Could not create ZIP: ${error instanceof Error ? error.message : 'Try again.'}`, true);
    }
  }
}

function handleHostMessage(event: MessageEvent) {
  const message = readHostMessage(event.data);
  if (!message) return;
  if (message.type === 'selection') {
    showSelection(message);
    return;
  }
  if (!active || message.requestId !== active.id) return;
  if (message.type === 'progress') {
    if (active.revision === revision)
      say(
        `${active.kind === 'preview' ? 'Reading layers' : 'Collecting assets'} · ${message.count} layers…`,
      );
    return;
  }
  const finished = active;
  active = null;
  if (finished.revision !== revision) {
    schedule(0);
    return;
  }
  if (message.type === 'error') {
    buttons();
    say(message.message, true);
    if (!preview)
      output.placeholder = 'Preview could not be generated.\nUse Refresh preview to try again.';
    return;
  }
  showResult(message, finished.kind);
  buttons();
}
window.addEventListener('message', handleHostMessage);
send({ type: 'ready' });
