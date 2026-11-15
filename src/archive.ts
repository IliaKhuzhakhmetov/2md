import { strToU8, zipSync, type Zippable } from 'fflate';
import type { Asset } from './model';

function safePathPart(name: string): boolean {
  return !!name && name !== '.' && name !== '..' && !/[\x00-\x1f\x7f/\\:]/.test(name);
}

export function createArchive(markdown: string, filename: string, assets: Asset[]): Uint8Array {
  if (!safePathPart(filename)) throw new Error('Unsafe Markdown filename.');
  const files: Zippable = Object.create(null);
  files[filename] = strToU8(markdown);
  for (const asset of assets) {
    if (!safePathPart(asset.filename)) throw new Error('Unsafe asset filename.');
    const path = `assets/${asset.filename}`;
    if (path in files) throw new Error(`Duplicate asset filename: ${asset.filename}`);
    // Raster formats are already compressed. Store them without recompression.
    files[path] = [asset.encoding === 'utf8' ? strToU8(asset.data) : asset.data, { level: 0 }];
  }
  return zipSync(files, { level: 0 });
}
