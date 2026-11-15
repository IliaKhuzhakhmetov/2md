export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Data = Record<string, Json>;
export interface Layer {
  id: string;
  name: string;
  type: string;
  parentId: string | null;
  depth: number;
  children: string[];
  properties: Data;
  css: Record<string, string>;
  textRuns?: Data[];
  resolvedVariables: Record<string, Data>;
  mainComponent?: Data;
}
export type Asset = {
  key: string;
  filename: string;
  mime: string;
  width?: number;
  height?: number;
} & ({ encoding: 'binary'; data: Uint8Array } | { encoding: 'utf8'; data: string });
export interface RenderOptions {
  includeInstructions?: boolean;
  useIndentation?: boolean;
  sizeUnit?: 'px' | 'pt' | 'rem';
  remBase?: number;
}
export interface Snapshot {
  schemaVersion: 1;
  documentColorProfile: string;
  file: string;
  page: string;
  rootId: string;
  nodes: Layer[];
  styles: Record<string, Data>;
  variables: Record<string, Data>;
  collections: Record<string, Data>;
  assets: Asset[];
  warnings: string[];
  includeAssets: boolean;
}
export interface ExportOptions {
  includeAssets: boolean;
  isCancelled?: () => boolean;
  onProgress?: (count: number) => void;
}
export type Selection = {
  valid: boolean;
  id?: string;
  name?: string;
  type?: string;
  width?: number;
  height?: number;
  message?: string;
};
export type ToPlugin =
  | { type: 'ready' }
  | ({
      type: 'export';
      requestId: number;
      includeAssets: boolean;
      includeInstructions: boolean;
    } & RenderOptions);
export type ToUI =
  | { type: 'selection'; selection: Selection }
  | { type: 'progress'; requestId: number; count: number }
  | {
      type: 'result';
      requestId: number;
      markdown: string;
      filename: string;
      nodeCount: number;
      warningCount: number;
      assets: Asset[];
    }
  | { type: 'error'; requestId: number; message: string };
