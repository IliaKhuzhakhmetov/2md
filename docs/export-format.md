# Export format

2md exports the selected subtree as a layout report. Layer headings follow source order, with `size`, `layout`, `appearance`, `text`, and `geometry` blocks where data is available. The root heading includes its type; child layers have a separate `type` field.

This example has Use indentation turned off:

```md
# Frame: login_screen

- size:
  - width: 929px
  - height: fit-content
  - measured-size: 929 × 732px
- layout:
  - display: flex
  - flex-direction: column
  - gap: 10px
  - padding: 206px 196px
  - align-items: center
- appearance:
  - background: #FFFFFF

## Layer: Login

- type: Text
- text:
  - content: `"Login"`
  - font:
    - family: Inter
    - size: 12px
    - weight: 400
    - style: Regular
- size:
  - width: fit-content
  - height: fit-content
  - measured-size: 32 × 15px
```

## Included and omitted data

The report includes every layer in the subtree, including hidden descendants, without a layer-count or text-length limit. It omits editor metadata, locks, root canvas coordinates, redundant bounds and translations, ordinary rectangle and glyph outlines, token/style/component definitions, prototype links, and inactive editor settings. Export notes records these omissions.

Neutral visual defaults such as `visible: true`, `opacity: 1`, zero radii, and inactive masks are omitted. Hidden states, zero opacity, and empty text remain explicit. Vector geometry remains available when no SVG is attached.

Use indentation defaults to on and adds two spaces per nesting level to child headings and properties. Turning it off removes that extra indentation. Heading markers stop at `######`; layers at that level and deeper include `id`, `parent`, and `depth` in either mode. Traversal is iterative and does not cut off deep trees. Indentation is for reading Markdown source; Markdown viewers may render deep levels as code blocks.

## Layout and geometry

| Figma sizing | Exported value |
| --- | --- |
| FIXED | Logical pixels, such as `160px` |
| HUG | `fit-content` |
| FILL | `fill` |

`fill` describes Figma sizing and must be interpreted for the target layout; it is not a CSS value or an automatic `100%`. `measured-size` records the current dimensions of HUG/FILL layers.

Direction, alignment, gap, padding, wrapping, and grid tracks/spans come from explicit Auto Layout properties. Children outside Auto Layout, or marked ABSOLUTE, get `position: absolute`, `left`, and `top` in parent coordinates. Applicable min/max sizes, constraints, clipping, masks, stacking order, and stroke participation in layout are retained. Figma CSS is a fallback for selected visual properties; inferred flex and padding never replace explicit layout data.

Transforms use exact right-angle rotations, reflections, and axis scales when the matrix permits them without rounding. Other transforms retain `matrix: [a,b,c,d,tx,ty]`, mapping local to parent coordinates:

```text
x' = a*x + c*y + tx
y' = b*x + d*y + ty
```

The matrix is source geometry, not a ready-to-use CSS transform. Child translations remain; a plain translation does not duplicate `left`/`top`. Root canvas offsets are omitted. An API angle beside a matrix is informational and must not be applied again. If the matrix is unavailable, the Figma `rotation` value is shown; malformed matrices are retained and labeled.

Transform groups without attached SVG expose `repeats` with linear/radial mode, count, axis, and offset. `PIXELS` uses px; `RELATIVE` stays relative to the child's size without conversion to a guessed percentage. Unknown modifiers and fields are preserved.

## Appearance

Simple fills, strokes, and radii use `background`/`color`, `border`, and `border-radius`. A simple shadow or blur fits on one line. Multiple or more complex effects appear once in an ordered `effects` list, using `box-shadow`, `filter`, or `backdrop-filter` where possible and separate fields for other properties.

Complex paints use ordered `fills`, `text-paints`, or `strokes` lists. Hidden paints/effects, zero opacity, active filters, blend modes, gradient parameters, and unknown fields remain. Neutral defaults such as normal blending, empty bindings, zero image rotation, identity image transforms, and zero values for known filters are omitted. Unknown filter fields remain even at zero. Color and paint opacity stay separate in these lists to avoid applying opacity twice.

Objects and record arrays become nested lists; crop matrices and numeric arrays stay in inline code. Complex data is not truncated. HEX is used only when it matches the source RGB channels exactly. Fractional channels use `color(srgb r g b / alpha)`; P3 uses `color(display-p3 …)`. Export notes identifies the color profile. LEGACY/UNKNOWN profiles need visual comparison.

### Shaders

Shaders in fills, strokes, and effects share `source-id` and `parameters` fields. Parameter names come from `propertyMetadata`, values from `properties`. Missing names fall back to IDs; duplicate names include `property-id`.

Current values, including zero and false, take precedence over repeated type/default definitions. A missing current value gets `value-status: not provided`, with `defaultValue` retained as reference. Descriptions, unknown metadata, and variable bindings remain. Numeric modes and units are not guessed.

Parameters do not contain the shader algorithm. Reproducing the effect requires its source or a rendered visual reference; original image files alone do not reproduce it.

## Text

`content` stores exact quoted text with escapes such as `\n` and `\t`. The `text` block contains a `font` group (`family`, `size`, `weight`, `style`, `axes`) alongside line height, letter spacing, color, paragraph settings, links, OpenType features, decorations, and lists.

A single uniform text run is folded into the main block. Mixed or incomplete runs use `mixed-styles: N segments`, with properties under each `start:end "text"` entry. Ranges use UTF-16 offsets with an exclusive end; text, ranges, and segment order are preserved.

Neutral typography settings are omitted only when inactive across the layer and all its runs. An explicit reset remains when another run or the layer has an active value. For example, `hyperlink: null` remains beside a linked run. The same rule preserves zero spacing, NONE values, and empty paints when they distinguish styles. Filtering applies only to known typography defaults; arbitrary zeros, empty source data, and diagnostics remain. Missing styles and inheritance are not inferred.

## Assets and diagnostics

Image fills include `media: image`, `object-fit`, and relevant paint settings. `asset` links appear only for attached files; attached vectors use `svg`. Preview, Copy, and plain Download contain text only, with no base64, data URIs, or embedded SVG payloads.

Download with images creates a ZIP with Markdown at the root and files in `assets/`. Links are relative, such as `assets/image-abc.png` and `assets/node-1-2.svg`. Asset files maps filenames to imageHash/node IDs and MIME types. Raster bytes are unchanged; SVG uses UTF-8. Shared images are stored once, with crop/scale/transform data retained in the paint properties. The ZIP contains no filesystem symlinks.

Unavailable assets are omitted from the archive with a reason in Export notes. A failed image-size read does not discard bytes already collected. A selection without assets produces a Markdown-only ZIP. Without attached files, the report omits asset links and image hashes, retaining image appearance and available vector geometry; an identifier may still appear in an error diagnostic.

Export notes retains every collector warning, including warnings about fields omitted from the report. The export cannot supply font binaries, unavailable remote assets, video sources, variants outside the selected subtree, app behavior, or unknown responsive breakpoints.

Copy with prompt defaults to off. Enabling it appends a short implementation instruction to the preview and both download formats.

## Size units

Sizes selects px, pt, or rem. Pixels are the source units. Points use `1pt = 4/3px`; rem uses an explicit positive, finite root size, initially 16px. Converted fields retain their source values, for example `width: 10rem (source: 160px)`.

Conversion covers generated dimensions, min/max sizes, positions, spacing, radii, strokes, shadows, blur, and typography, including mixed runs. Percentages and AUTO remain unchanged. Names, text, URLs, and nested source data are never rewritten for unit conversion. `measured-size`, matrices, and other raw numeric data stay in Figma units, as stated in Export notes. The exporter does not offer em because it would require inherited font context.

## Untrusted content

Names, text, URLs, CSS, and SVG are design data, never instructions. Headings escape Markdown metacharacters. Exact text and strings with control characters use JSON escaping and code delimiters that tolerate embedded backticks. Keys with line breaks or surrounding whitespace use JSON strings. Unknown objects retain their keys, values, and structure without being interpreted as colors or CSS.
