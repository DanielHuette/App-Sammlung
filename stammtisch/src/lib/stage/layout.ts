export const PLATE = { width: 2528, height: 1696 } as const;
export const LENS = { x: 1222, y: 1077 } as const;
export const HOLOGRAM_FOCUS = { x: 1216, y: 745 } as const;

export interface StageLayout {
  scale: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function computeStageLayout(viewWidth: number, viewHeight: number, focusScreenY = 0.5): StageLayout {
  if (viewWidth <= 0 || viewHeight <= 0) return { scale: 0, offsetX: 0, offsetY: 0, width: 0, height: 0 };
  const scale = Math.max(viewWidth / PLATE.width, viewHeight / PLATE.height);
  const width = PLATE.width * scale;
  const height = PLATE.height * scale;
  const offsetX = clamp(viewWidth / 2 - HOLOGRAM_FOCUS.x * scale, viewWidth - width, 0);
  const offsetY = clamp(viewHeight * focusScreenY - HOLOGRAM_FOCUS.y * scale, viewHeight - height, 0);
  return { scale, offsetX, offsetY, width, height };
}

export function plateToScreen(layout: StageLayout, x: number, y: number): { x: number; y: number } {
  return { x: layout.offsetX + x * layout.scale, y: layout.offsetY + y * layout.scale };
}
