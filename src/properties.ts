// Explicit API fields: Figma nodes are host objects, not serializable plain objects.
// Keep exact Figma names and values so new adapters need not reverse-engineer prose.
export const PROPERTY_GROUPS = {
  Geometry: `x y width height rotation relativeTransform absoluteTransform absoluteBoundingBox absoluteRenderBounds minWidth maxWidth minHeight maxHeight constrainProportions targetAspectRatio locked visible`,
  Layout: `layoutMode layoutWrap layoutSizingHorizontal layoutSizingVertical primaryAxisSizingMode counterAxisSizingMode primaryAxisAlignItems counterAxisAlignItems counterAxisAlignContent paddingTop paddingRight paddingBottom paddingLeft itemSpacing counterAxisSpacing layoutAlign layoutGrow layoutPositioning constraints strokesIncludedInLayout itemReverseZIndex clipsContent overflowDirection numberOfFixedChildren layoutGrids gridStyleId guides gridRowCount gridColumnCount gridRowGap gridColumnGap gridRowSizes gridColumnSizes gridAutoTracks gridItemsPositioning gridRowSpan gridColumnSpan gridRowAnchorIndex gridColumnAnchorIndex gridChildHorizontalAlign gridChildVerticalAlign`,
  Appearance: `fills fillStyleId strokes strokeStyleId strokeWeight strokeTopWeight strokeRightWeight strokeBottomWeight strokeLeftWeight strokeAlign strokeCap strokeJoin strokeMiterLimit dashPattern strokeGeometry fillGeometry complexStrokeProperties variableWidthStrokeProperties opacity blendMode effects effectStyleId cornerRadius topLeftRadius topRightRadius bottomRightRadius bottomLeftRadius cornerSmoothing isMask maskType outlineStroke`,
  Typography: `characters fontName fontSize fontWeight fontStyle textStyleId textAlignHorizontal textAlignVertical textAutoResize textTruncation maxLines paragraphIndent paragraphSpacing listSpacing hangingPunctuation hangingList autoRename lineHeight letterSpacing textCase textDecoration textDecorationStyle textDecorationOffset textDecorationThickness textDecorationColor textDecorationSkipInk openTypeFeatures leadingTrim hyperlink hasMissingFont textWrapStyle`,
  Components: `key remote description descriptionMarkdown documentationLinks componentProperties componentPropertyDefinitions componentPropertyReferences variantProperties overrides exposedInstances isExposedInstance detachedInfo`,
  Variables: `boundVariables explicitVariableModes resolvedVariableModes`,
  Vector: `vectorPaths vectorNetwork handleMirroring booleanOperation arcData pointCount innerRadius start end transformModifiers`,
  Behavior: `reactions exportSettings annotations devStatus overlayPositionType overlayBackground overlayBackgroundInteraction playbackSettings`,
} as const;
export const PROPERTY_NAMES = [
  ...new Set(Object.values(PROPERTY_GROUPS).join(' ').split(/\s+/)),
].filter((name) => name !== 'outlineStroke' && name !== 'exposedInstances');
export const TEXT_FIELDS = [
  'fontSize',
  'fontName',
  'fontWeight',
  'fontStyle',
  'textDecoration',
  'textDecorationStyle',
  'textDecorationOffset',
  'textDecorationThickness',
  'textDecorationColor',
  'textDecorationSkipInk',
  'textCase',
  'lineHeight',
  'letterSpacing',
  'fills',
  'textStyleId',
  'fillStyleId',
  'listOptions',
  'listSpacing',
  'indentation',
  'paragraphIndent',
  'paragraphSpacing',
  'textWrapStyle',
  'hyperlink',
  'openTypeFeatures',
  'boundVariables',
  'textStyleOverrides',
] satisfies (keyof Omit<StyledTextSegment, 'characters' | 'start' | 'end'>)[];
