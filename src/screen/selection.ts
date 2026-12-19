/**
 * Pure helpers for choosing which source frames go to the K86 screen.
 * The display budget is 106 frames; longer GIFs are sampled evenly.
 */

export function autoSelectFrames(total: number, limit: number): number[] {
  if (!Number.isInteger(total) || total < 1) return [];
  if (!Number.isInteger(limit) || limit < 1) return [];
  if (total <= limit) {
    return Array.from({ length: total }, (_, index) => index);
  }
  if (limit === 1) return [0];

  const selected = new Set<number>();
  for (let i = 0; i < limit; i++) {
    selected.add(Math.round((i * (total - 1)) / (limit - 1)));
  }
  return [...selected].sort((a, b) => a - b);
}

export function selectionDelayMs(
  originalDelayMs: number,
  totalFrames: number,
  selectedCount: number,
): number {
  if (
    !Number.isFinite(originalDelayMs) ||
    totalFrames <= 0 ||
    selectedCount <= 0
  ) {
    return originalDelayMs;
  }
  const scaled = originalDelayMs * (totalFrames / selectedCount);
  return Math.min(255, Math.max(10, Math.round(scaled)));
}

export function toggleFrame(
  selected: number[],
  index: number,
  total: number,
  limit: number,
): number[] {
  if (!Number.isInteger(index) || index < 0 || index >= total) return selected;

  const next = new Set(selected);
  if (next.has(index)) {
    if (next.size <= 1) return selected;
    next.delete(index);
  } else {
    if (next.size >= limit) return selected;
    next.add(index);
  }
  return [...next].sort((a, b) => a - b);
}
