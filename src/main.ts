import { collectFrame } from './collector';
import { renderMarkdown, safeFilename } from './markdown';
import type { Selection, ToPlugin, ToUI } from './model';

type ExportRequest = Extract<ToPlugin, { type: 'export' }>;
function validRenderOptions(message: ExportRequest): boolean {
  if (message.useIndentation !== undefined && typeof message.useIndentation !== 'boolean')
    return false;
  if (message.sizeUnit !== undefined && !['px', 'pt', 'rem'].includes(message.sizeUnit))
    return false;
  return validRemBase(message.remBase);
}
function validRemBase(value: unknown): boolean {
  return value === undefined || (typeof value === 'number' && Number.isFinite(value) && value > 0);
}
function readPluginMessage(raw: unknown): ToPlugin | null {
  if (!raw || typeof raw !== 'object' || !('type' in raw)) return null;
  const message = raw as ToPlugin;
  if (message.type === 'ready') return message;
  if (message.type !== 'export') return null;
  return validExportRequest(message) ? message : null;
}
function validExportRequest(message: ExportRequest): boolean {
  return (
    Number.isSafeInteger(message.requestId) &&
    typeof message.includeAssets === 'boolean' &&
    typeof message.includeInstructions === 'boolean' &&
    message.requestId > 0 &&
    validRenderOptions(message)
  );
}

class PluginController {
  constructor(
    private readonly api: PluginAPI,
    html: string,
  ) {
    api.skipInvisibleInstanceChildren = false;
    api.showUI(html, { width: 480, height: 720, themeColors: true, title: '2md' });
    this.page = api.currentPage;
    this.page.on('nodechange', this.changed);
    api.on('selectionchange', this.changed);
    api.on('stylechange', this.changed);
    api.on('currentpagechange', () => this.pageChanged());
    api.ui.onmessage = (raw) => this.onMessage(raw);
  }

  private revision = 0;
  private busy = false;
  private page: PageNode;

  private send(message: ToUI): void {
    this.api.ui.postMessage(message);
  }
  private publish(): void {
    this.send({ type: 'selection', selection: this.selection() });
  }
  private changed = (): void => {
    this.revision++;
    this.publish();
  };
  private pageChanged(): void {
    this.page.off('nodechange', this.changed);
    this.page = this.api.currentPage;
    this.page.on('nodechange', this.changed);
    this.changed();
  }

  private selection(): Selection {
    const selected = this.api.currentPage.selection;
    if (selected.length !== 1)
      return {
        valid: false,
        message: selected.length ? 'Select only one frame.' : 'Select a frame on the canvas.',
      };
    const node = selected[0];
    if (!['FRAME', 'COMPONENT', 'INSTANCE', 'COMPONENT_SET'].includes(node.type))
      return { valid: false, message: 'Select a frame, component or instance.' };
    return {
      valid: true,
      id: node.id,
      name: node.name,
      type: node.type,
      width: node.width,
      height: node.height,
    };
  }
  private async exportFrame(
    root: SceneNode,
    message: ExportRequest,
    startedAt: number,
  ): Promise<void> {
    const snapshot = await collectFrame(root, this.api, {
      includeAssets: message.includeAssets,
      isCancelled: () =>
        this.revision !== startedAt ||
        root.removed ||
        this.api.currentPage.selection[0]?.id !== root.id,
      onProgress: (count) => {
        if (count === 1 || count % 20 === 0)
          this.send({ type: 'progress', requestId: message.requestId, count });
      },
    });
    const markdown = renderMarkdown(snapshot, message);
    if (this.revision !== startedAt)
      throw new Error('The design or selection changed. Refresh the preview.');
    this.send({
      type: 'result',
      requestId: message.requestId,
      markdown,
      filename: safeFilename(root.name),
      nodeCount: snapshot.nodes.length,
      warningCount: snapshot.warnings.length,
      assets: snapshot.assets,
    });
  }

  private async onMessage(raw: unknown): Promise<void> {
    const message = readPluginMessage(raw);
    if (!message) return;
    if (message.type === 'ready') {
      this.publish();
      return;
    }
    if (this.busy) {
      this.send({
        type: 'error',
        requestId: message.requestId,
        message: 'An export is already running.',
      });
      return;
    }
    const selected = this.selection();
    if (!selected.valid) {
      this.send({ type: 'error', requestId: message.requestId, message: selected.message! });
      return;
    }
    const root = this.api.currentPage.selection[0];
    const startedAt = this.revision;
    this.busy = true;
    try {
      await this.exportFrame(root, message, startedAt);
    } catch (error) {
      this.send({
        type: 'error',
        requestId: message.requestId,
        message: error instanceof Error ? error.message : 'Could not export this frame.',
      });
    } finally {
      this.busy = false;
    }
  }
}
export function setupPlugin(api: PluginAPI, html: string): void {
  new PluginController(api, html);
}
if (typeof figma !== 'undefined') setupPlugin(figma, __html__);
