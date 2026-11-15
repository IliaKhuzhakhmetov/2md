import type { Asset, ToUI } from './model';
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const count = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const dimension = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;
function assetData(value: Record<string, unknown>): boolean {
  return (
    (value.encoding === 'utf8' && typeof value.data === 'string') ||
    (value.encoding === 'binary' && value.data instanceof Uint8Array)
  );
}
function asset(value: unknown): value is Asset {
  return record(value) && assetIdentity(value) && assetDimensions(value) && assetData(value);
}
function assetIdentity(value: Record<string, unknown>): boolean {
  return (
    typeof value.key === 'string' &&
    typeof value.filename === 'string' &&
    typeof value.mime === 'string'
  );
}
function assetDimensions(value: Record<string, unknown>): boolean {
  return (
    (value.width === undefined || dimension(value.width)) &&
    (value.height === undefined || dimension(value.height))
  );
}
function selectionDetails(value: Record<string, unknown>): boolean {
  return (
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.type === 'string' &&
    dimension(value.width) &&
    dimension(value.height)
  );
}
function selectionMessage(message: Record<string, unknown>): boolean {
  const selection = message.selection;
  if (!record(selection) || typeof selection.valid !== 'boolean') return false;
  if (selection.message !== undefined && typeof selection.message !== 'string') return false;
  return !selection.valid || selectionDetails(selection);
}
function resultMessage(message: Record<string, unknown>): boolean {
  return (
    typeof message.markdown === 'string' &&
    typeof message.filename === 'string' &&
    count(message.nodeCount) &&
    count(message.warningCount) &&
    Array.isArray(message.assets) &&
    message.assets.every(asset)
  );
}

// Figma's UI contract supplies data.pluginMessage. It does not guarantee a
// parent Window in MessageEvent.source (desktop host delivery can differ).
// Validate the envelope and payload rather than relying on Window identity.
export function readHostMessage(data: unknown): ToUI | null {
  if (!record(data) || !record(data.pluginMessage)) return null;
  const message = data.pluginMessage;
  if (message.type === 'selection') return selectionMessage(message) ? (message as ToUI) : null;
  return readExportResponse(message);
}

function readExportResponse(message: Record<string, unknown>): ToUI | null {
  if (!count(message.requestId) || message.requestId === 0) return null;
  if (message.type === 'progress' && count(message.count)) return message as ToUI;
  if (message.type === 'error' && typeof message.message === 'string') return message as ToUI;
  if (message.type === 'result' && resultMessage(message)) return message as ToUI;
  return null;
}
