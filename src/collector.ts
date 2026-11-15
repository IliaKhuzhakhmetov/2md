import type { Asset, Data, ExportOptions, Json, Layer, Snapshot } from './model';
import { PROPERTY_NAMES, TEXT_FIELDS } from './properties';

function imageType(bytes: Uint8Array): { mime: string; extension: string } {
  if (bytes[0] === 137 && bytes[1] === 80) return { mime: 'image/png', extension: 'png' };
  if (bytes[0] === 255 && bytes[1] === 216) return { mime: 'image/jpeg', extension: 'jpg' };
  if (bytes[0] === 71 && bytes[1] === 73) return { mime: 'image/gif', extension: 'gif' };
  if (bytes[0] === 82 && bytes[8] === 87) return { mime: 'image/webp', extension: 'webp' };
  return { mime: 'application/octet-stream', extension: 'bin' };
}
function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

class FrameCollector {
  private readonly snapshot: Snapshot;
  private readonly styleIds = new Set<string>();
  private readonly imageHashes = new Set<string>();
  private readonly variableObjects = new Map<string, Variable | null>();
  private readonly collectionIds = new Set<string>();
  private readonly warningSet = new Set<string>();

  constructor(
    root: SceneNode,
    private readonly api: PluginAPI,
    private readonly options: ExportOptions,
  ) {
    this.snapshot = {
      schemaVersion: 1,
      documentColorProfile: api.root.documentColorProfile || 'UNKNOWN',
      file: api.root.name,
      page: api.currentPage.name,
      rootId: root.id,
      nodes: [],
      styles: {},
      variables: {},
      collections: {},
      assets: [],
      warnings: [],
      includeAssets: options.includeAssets,
    };
  }

  async collect(root: SceneNode): Promise<Snapshot> {
    await this.walk(root);
    await this.readStyles();
    if (this.options.includeAssets) await this.readImages();
    this.check();
    return this.snapshot;
  }

  private warn(message: string): void {
    if (this.warningSet.has(message)) return;
    this.warningSet.add(message);
    this.snapshot.warnings.push(message);
  }

  private check(): void {
    if (this.options.isCancelled?.())
      throw new Error('Selection or document changed. Export again.');
  }

  private normalizePrimitive(value: unknown, path: string): Json {
    if (value === null || value === undefined) return null;
    if (typeof value === 'string' || typeof value === 'boolean') return value;
    if (typeof value === 'number') {
      if (Number.isFinite(value)) return value;
      this.warn(`${path}: non-finite number`);
      return String(value);
    }
    return null;
  }

  private normalize(value: unknown, path: string, seen = new Set<object>()): Json {
    if (value === this.api.mixed || typeof value === 'symbol') return 'MIXED';
    if (value === null || typeof value !== 'object') return this.normalizePrimitive(value, path);
    if (seen.has(value)) {
      this.warn(`${path}: circular reference`);
      return '[CIRCULAR]';
    }
    seen.add(value);
    let result: Json;
    if (Array.isArray(value))
      result = value.map((item, i) => this.normalize(item, `${path}[${i}]`, seen));
    else {
      result = this.normalizeObject(value, path, seen);
    }
    seen.delete(value);
    return result;
  }
  private pick(source: object, names: readonly string[], path: string): Data {
    const data: Data = {};
    for (const name of names) {
      try {
        if (name in source) {
          const value = (source as Record<string, unknown>)[name];
          if (value !== undefined && typeof value !== 'function')
            data[name] = this.normalize(value, `${path}.${name}`);
        }
      } catch (e) {
        this.warn(`${path}.${name}: ${errorText(e)}`);
      }
    }
    return data;
  }
  private scanReference(key: string, v: Json): void {
    if (/StyleId$/.test(key) && typeof v === 'string' && v && v !== 'MIXED') this.styleIds.add(v);
    if (key === 'imageHash' && typeof v === 'string') this.imageHashes.add(v);
    if (key === 'videoHash' && v)
      this.warn('Video bytes are not embedded; export the original video separately.');
  }

  private scan(value: Json, vars: Set<string>): void {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      value.forEach((v) => this.scan(v, vars));
      return;
    }
    if (value.type === 'VARIABLE_ALIAS' && typeof value.id === 'string') vars.add(value.id);
    for (const [key, v] of Object.entries(value)) {
      this.scanReference(key, v);
      this.scan(v, vars);
    }
  }
  private async readVariable(id: string): Promise<Variable | null> {
    if (this.variableObjects.has(id)) return this.variableObjects.get(id)!;
    this.variableObjects.set(id, null); // Break alias cycles before awaiting.
    try {
      const variable = await this.api.variables.getVariableByIdAsync(id);
      if (!variable) {
        this.warn(`Variable ${id} is unavailable.`);
        return null;
      }
      this.variableObjects.set(id, variable);
      const data = this.pick(
        variable,
        [
          'id',
          'key',
          'name',
          'description',
          'remote',
          'resolvedType',
          'variableCollectionId',
          'valuesByMode',
          'scopes',
          'codeSyntax',
          'hiddenFromPublishing',
        ],
        `Variable ${id}`,
      );
      this.snapshot.variables[id] = data;
      const collectionId = variable.variableCollectionId;
      await this.readCollection(collectionId);
      const aliases = new Set<string>();
      this.scan(data, aliases);
      for (const alias of aliases) {
        this.check();
        await this.readVariable(alias);
      }
      return variable;
    } catch (e) {
      this.warn(`Variable ${id}: ${errorText(e)}`);
      return null;
    }
  }
  private normalizeObject(value: object, path: string, seen: Set<object>): Data {
    const obj: Data = {};
    for (const key of Object.keys(value)) {
      try {
        const v = (value as Record<string, unknown>)[key];
        if (typeof v !== 'function' && v !== undefined)
          obj[key] = this.normalize(v, `${path}.${key}`, seen);
      } catch (e) {
        this.warn(`${path}.${key}: ${errorText(e)}`);
      }
    }
    this.addColorNotation(obj);
    return obj;
  }

  private addColorNotation(obj: Data): void {
    if (typeof obj.r === 'number' && typeof obj.g === 'number' && typeof obj.b === 'number') {
      const space = typeof obj.space === 'string' ? obj.space : this.snapshot.documentColorProfile;
      if (space === 'DISPLAY_P3')
        obj.cssColor = `color(display-p3 ${obj.r} ${obj.g} ${obj.b}${typeof obj.a === 'number' ? ` / ${obj.a}` : ''})`;
      else
        obj.hex =
          '#' +
          [obj.r, obj.g, obj.b]
            .map((c) =>
              Math.round(Math.max(0, Math.min(1, c)) * 255)
                .toString(16)
                .padStart(2, '0'),
            )
            .join('')
            .toUpperCase();
    }
  }

  private async readCollection(collectionId: string): Promise<void> {
    if (!this.collectionIds.has(collectionId)) {
      this.collectionIds.add(collectionId);
      try {
        const collection = await this.api.variables.getVariableCollectionByIdAsync(collectionId);
        if (collection)
          this.snapshot.collections[collectionId] = this.pick(
            collection,
            ['id', 'key', 'name', 'modes', 'defaultModeId', 'remote', 'hiddenFromPublishing'],
            `Collection ${collectionId}`,
          );
        else this.warn(`Collection ${collectionId} is unavailable.`);
      } catch (e) {
        this.warn(`Collection ${collectionId}: ${errorText(e)}`);
      }
    }
  }

  private readText(node: SceneNode, layer: Layer): void {
    if (node.type === 'TEXT' || node.type === 'TEXT_PATH') {
      try {
        layer.textRuns = node
          .getStyledTextSegments(TEXT_FIELDS)
          .map((run) => this.normalize(run, `${node.id}.textRuns`) as Data);
      } catch (e) {
        this.warn(`${node.id}: full text runs unavailable (${errorText(e)}). Trying core fields.`);
        try {
          layer.textRuns = node
            .getStyledTextSegments([
              'fontName',
              'fontSize',
              'fontWeight',
              'fills',
              'lineHeight',
              'letterSpacing',
              'textStyleId',
            ])
            .map((run) => this.normalize(run, `${node.id}.textRuns`) as Data);
        } catch (fallbackError) {
          this.warn(`${node.id}: text runs unavailable: ${errorText(fallbackError)}`);
        }
      }
      if (layer.properties.hasMissingFont)
        this.warn(`${node.id}: missing font in Figma; font metrics may be substituted.`);
    }
  }

  private async readComponent(node: SceneNode, layer: Layer): Promise<void> {
    if (node.type === 'INSTANCE') {
      try {
        const component = await node.getMainComponentAsync();
        if (component) {
          layer.mainComponent = this.pick(
            component,
            [
              'id',
              'key',
              'name',
              'remote',
              'description',
              'descriptionMarkdown',
              'documentationLinks',
              'componentPropertyDefinitions',
              'variantProperties',
            ],
            `${node.id}.mainComponent`,
          );
          if (component.parent?.type === 'COMPONENT_SET')
            layer.mainComponent.componentSet = this.pick(
              component.parent,
              ['id', 'key', 'name', 'componentPropertyDefinitions'],
              `${node.id}.componentSet`,
            );
        } else this.warn(`${node.id}: main component is unavailable.`);
      } catch (e) {
        this.warn(`${node.id}: main component unavailable: ${errorText(e)}`);
      }
    }
  }

  private async resolveVariables(node: SceneNode, layer: Layer): Promise<void> {
    const vars = new Set<string>();
    this.scan(layer.properties, vars);
    if (layer.textRuns) this.scan(layer.textRuns, vars);
    if (layer.mainComponent) this.scan(layer.mainComponent, vars);
    for (const id of vars) {
      this.check();
      const variable = await this.readVariable(id);
      if (variable) {
        try {
          layer.resolvedVariables[id] = this.normalize(
            variable.resolveForConsumer(node),
            `${node.id}.variable.${id}`,
          ) as Data;
        } catch (e) {
          this.warn(`${node.id}: cannot resolve variable ${id}: ${errorText(e)}`);
        }
      }
    }
  }

  private async readSVG(node: SceneNode): Promise<void> {
    if (
      this.options.includeAssets &&
      [
        'VECTOR',
        'BOOLEAN_OPERATION',
        'STAR',
        'ELLIPSE',
        'POLYGON',
        'LINE',
        'TEXT_PATH',
        'TRANSFORM_GROUP',
      ].includes(node.type)
    ) {
      try {
        const svg = await node.exportAsync({
          format: 'SVG_STRING',
          svgOutlineText: true,
          svgIdAttribute: true,
        });
        this.snapshot.assets.push({
          key: `node:${node.id}`,
          filename: `node-${node.id.replace(/[^a-zA-Z0-9_-]/g, '-')}.svg`,
          mime: 'image/svg+xml',
          encoding: 'utf8',
          data: svg,
        });
      } catch (e) {
        this.warn(`${node.id}: SVG unavailable: ${errorText(e)}`);
      }
    }
  }

  private async readLayer(node: SceneNode, parentId: string | null, depth: number): Promise<Layer> {
    if (node.removed) throw new Error('A layer was removed during export. Export again.');
    const layer: Layer = {
      id: node.id,
      name: node.name,
      type: node.type,
      parentId,
      depth,
      children: [],
      properties: this.pick(node, PROPERTY_NAMES, node.id),
      css: {},
      resolvedVariables: {},
    };
    this.snapshot.nodes.push(layer);
    this.readText(node, layer);
    try {
      if ('getCSSAsync' in node) layer.css = await node.getCSSAsync();
    } catch (e) {
      this.warn(`${node.id}: CSS unavailable: ${errorText(e)}`);
    }
    await this.readComponent(node, layer);
    await this.resolveVariables(node, layer);
    await this.readSVG(node);
    if (node.type === 'TRANSFORM_GROUP' && !this.options.includeAssets)
      this.warn(
        `${node.id}: TRANSFORM_GROUP rendering requires applying transformModifiers; source children alone are not the complete artwork.`,
      );
    // Some nodes have opaque rendering (e.g. embedded media). Always flag it.
    if (['WIDGET', 'EMBED', 'VIDEO', 'SLICE', 'LINK_UNFURL', 'MEDIA'].includes(node.type))
      this.warn(
        `${node.id}: ${node.type} may require an external source; captured exposed properties only.`,
      );
    return layer;
  }

  private async readImage(hash: string): Promise<void> {
    this.check();
    try {
      const image = this.api.getImageByHash(hash);
      if (!image) {
        this.warn(`Image ${hash} is unavailable.`);
        return;
      }
      const bytes = await image.getBytesAsync();
      const { mime, extension } = imageType(bytes);
      const asset: Asset = {
        key: `image:${hash}`,
        filename: `image-${hash.replace(/[^a-zA-Z0-9_-]/g, '-')}.${extension}`,
        mime,
        encoding: 'binary',
        data: bytes,
      };
      try {
        Object.assign(asset, await image.getSizeAsync());
      } catch (e) {
        this.warn(`Image ${hash}: dimensions unavailable: ${errorText(e)}`);
      }
      this.snapshot.assets.push(asset);
    } catch (e) {
      this.warn(`Image ${hash}: ${errorText(e)}`);
    }
  }

  private async walk(root: SceneNode): Promise<void> {
    const stack: { node: SceneNode; parentId: string | null; depth: number }[] = [
      { node: root, parentId: null, depth: 0 },
    ];
    while (stack.length) {
      this.check();
      const { node, parentId, depth } = stack.pop()!;
      const layer = await this.readLayer(node, parentId, depth);
      if ('children' in node) {
        const children = [...node.children];
        layer.children = children.map((child) => child.id);
        for (let i = children.length - 1; i >= 0; i--)
          stack.push({ node: children[i], parentId: node.id, depth: depth + 1 });
      }
      this.options.onProgress?.(this.snapshot.nodes.length);
      if (this.snapshot.nodes.length % 25 === 0)
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  private async readStyles(): Promise<void> {
    // Set iteration includes style references discovered while resolving another style.
    for (const id of this.styleIds) {
      this.check();
      try {
        const style = await this.api.getStyleByIdAsync(id);
        if (!style) {
          this.warn(`Style ${id} is unavailable.`);
          continue;
        }
        const data = this.pick(
          style,
          ['id', 'key', 'name', 'type', 'description', 'remote', 'paints', ...PROPERTY_NAMES],
          `Style ${id}`,
        );
        this.snapshot.styles[id] = data;
        const vars = new Set<string>();
        this.scan(data, vars);
        for (const variableId of vars) await this.readVariable(variableId);
      } catch (e) {
        this.warn(`Style ${id}: ${errorText(e)}`);
      }
    }
  }

  private async readImages(): Promise<void> {
    for (const hash of this.imageHashes) {
      await this.readImage(hash);
    }
  }
}

export async function collectFrame(
  root: SceneNode,
  api: PluginAPI,
  options: ExportOptions,
): Promise<Snapshot> {
  return new FrameCollector(root, api, options).collect(root);
}
