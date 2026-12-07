export interface StageProgressResult {
  activeIndex: number;
  stageProgress: number;
}

export interface FeatureBarTransformInput {
  rowIndex: number;
  rowCount: number;
  rowTop: number;
  rowHeight: number;
  listHeight: number;
  dividerHeight: number;
  stageProgress: number;
  isDesktop: boolean;
  prefersReducedMotion: boolean;
}

export interface FeatureBarTransformResult {
  startPx: number;
  spanPx: number;
  windowScaleY: number;
  fillScaleY: number;
}

export function getFeatureBarTransform({
  rowIndex,
  rowCount,
  rowTop,
  rowHeight,
  listHeight,
  dividerHeight,
  stageProgress,
  isDesktop,
  prefersReducedMotion,
}: FeatureBarTransformInput): FeatureBarTransformResult {
  if (listHeight <= 0 || rowCount <= 0 || rowHeight <= 0) {
    return {
      startPx: 0,
      spanPx: 0,
      windowScaleY: 0,
      fillScaleY: 0,
    };
  }

  const clampedIndex = Math.max(0, Math.min(rowCount - 1, rowIndex));
  const isFirst = clampedIndex === 0;
  const isLast = clampedIndex === rowCount - 1;

  const startPx = isFirst ? 0 : Math.max(0, rowTop + dividerHeight);
  const endPx = isLast
    ? listHeight
    : Math.min(listHeight, rowTop + rowHeight);
  const spanPx = Math.max(0, endPx - startPx);
  const windowScaleY = spanPx / listHeight;

  const fillScaleY =
    !isDesktop || prefersReducedMotion
      ? 1
      : Number.isNaN(stageProgress)
        ? 0
        : Math.max(0, Math.min(1, stageProgress));

  return {
    startPx,
    spanPx,
    windowScaleY,
    fillScaleY,
  };
}

export function getStageFromProgress(
  progress: number,
  stageCount: number
): StageProgressResult {
  if (stageCount <= 0 || Number.isNaN(progress)) {
    return { activeIndex: 0, stageProgress: 0 };
  }

  const clampedProgress = Math.max(0, Math.min(1, progress));
  if (clampedProgress >= 1) {
    return { activeIndex: stageCount - 1, stageProgress: 1 };
  }

  const scaled = clampedProgress * stageCount;
  const activeIndex = Math.min(stageCount - 1, Math.floor(scaled));
  const stageProgress = scaled - activeIndex;

  return { activeIndex, stageProgress };
}

export function getTrackScrollProgress(
  trackTop: number,
  trackHeight: number,
  stickyHeight: number,
  stickyTopOffset = 0
): number {
  const scrollableDistance = trackHeight - stickyHeight;
  if (scrollableDistance <= 0) {
    return 0;
  }

  const scrolled = stickyTopOffset - trackTop;
  return Math.max(0, Math.min(1, scrolled / scrollableDistance));
}

export function getTargetScrollYForStage(
  trackDocumentTop: number,
  trackHeight: number,
  stickyHeight: number,
  stageIndex: number,
  stageCount: number,
  stickyTopOffset = 0
): number {
  if (stageCount <= 0) {
    return Math.max(0, trackDocumentTop - stickyTopOffset);
  }

  const clampedIndex = Math.max(0, Math.min(stageCount - 1, stageIndex));
  const scrollableDistance = Math.max(0, trackHeight - stickyHeight);
  const fraction =
    clampedIndex === 0 ? 0 : (clampedIndex + 0.05) / stageCount;

  return Math.max(
    0,
    trackDocumentTop - stickyTopOffset + scrollableDistance * fraction
  );
}
