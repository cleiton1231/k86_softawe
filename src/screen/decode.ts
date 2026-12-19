import {
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  maxScreenFrames,
} from "../protocol/screen";

export interface ScreenAnimation {
  width: number;
  height: number;
  delayMs: number;
  frames: Uint8ClampedArray[];
}

export type ScreenFit = "cover" | "contain";

export interface CoverCrop {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface ContainRect {
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

/**
 * Cover crop in source pixels for a 240x135 target. The image is scaled up or
 * down until it fills the panel, then centered and cropped.
 */
export function fitToScreen(
  source: { width: number; height: number },
  targetWidth = SCREEN_WIDTH,
  targetHeight = SCREEN_HEIGHT,
): CoverCrop {
  if (source.width <= 0 || source.height <= 0) {
    throw new Error("source image must have positive dimensions");
  }
  const scale = Math.max(targetWidth / source.width, targetHeight / source.height);
  const sw = targetWidth / scale;
  const sh = targetHeight / scale;
  return {
    sx: (source.width - sw) / 2,
    sy: (source.height - sh) / 2,
    sw,
    sh,
  };
}

/**
 * Contain fit: scale the whole source into the target and center it, leaving
 * black bars on the remaining area.
 */
export function fitContain(
  source: { width: number; height: number },
  targetWidth = SCREEN_WIDTH,
  targetHeight = SCREEN_HEIGHT,
): ContainRect {
  if (source.width <= 0 || source.height <= 0) {
    throw new Error("source image must have positive dimensions");
  }
  const scale = Math.min(targetWidth / source.width, targetHeight / source.height);
  const dw = source.width * scale;
  const dh = source.height * scale;
  return {
    dx: (targetWidth - dw) / 2,
    dy: (targetHeight - dh) / 2,
    dw,
    dh,
  };
}

/** The protocol's frame delay is one byte; stay in a usable animation range. */
export function clampDelayMs(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.min(255, Math.max(10, Math.round(value)));
}

export const MAX_SOURCE_DIMENSION = 8192;
export const MAX_SOURCE_PIXELS = 4096 * 4096;

/** The editor can load longer GIFs, then choose at most 106 frames to send. */
export const MAX_DECODABLE_FRAMES = 400;

export function assertFrameBudget(
  frameCount: number,
  limit = maxScreenFrames(),
): void {
  if (!Number.isInteger(frameCount) || frameCount < 1) {
    throw new Error("o arquivo não contém frames");
  }
  if (frameCount > limit) {
    throw new Error(
      `o arquivo tem ${frameCount} frames; o limite desta tela é ${limit}`,
    );
  }
}

export function assertDecodableFrames(
  frameCount: number,
  limit = MAX_DECODABLE_FRAMES,
): void {
  if (!Number.isInteger(frameCount) || frameCount < 1) {
    throw new Error("o arquivo não contém frames");
  }
  if (frameCount > limit) {
    throw new Error(
      `o GIF tem ${frameCount} frames; o editor suporta até ${limit} frames`,
    );
  }
}

export function assertSourceDimensions(width: number, height: number): void {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    width > MAX_SOURCE_DIMENSION ||
    height > MAX_SOURCE_DIMENSION ||
    width * height > MAX_SOURCE_PIXELS
  ) {
    throw new Error(`dimensões de imagem não suportadas: ${width}x${height}`);
  }
}

type FrameDrawer = (
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  fit: ScreenFit,
) => Uint8ClampedArray;

let frameDrawer: FrameDrawer | null = null;

function createFrameDrawer(): FrameDrawer {
  const canvas = document.createElement("canvas");
  canvas.width = SCREEN_WIDTH;
  canvas.height = SCREEN_HEIGHT;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("não foi possível preparar o canvas da tela");
  ctx.imageSmoothingEnabled = true;

  return (source, sourceWidth, sourceHeight, fit) => {
    ctx.clearRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
    if (fit === "contain") {
      const rect = fitContain({ width: sourceWidth, height: sourceHeight });
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
      ctx.drawImage(
        source,
        0,
        0,
        sourceWidth,
        sourceHeight,
        rect.dx,
        rect.dy,
        rect.dw,
        rect.dh,
      );
    } else {
      const crop = fitToScreen({ width: sourceWidth, height: sourceHeight });
      ctx.drawImage(
        source,
        crop.sx,
        crop.sy,
        crop.sw,
        crop.sh,
        0,
        0,
        SCREEN_WIDTH,
        SCREEN_HEIGHT,
      );
    }
    // getImageData already returns a detached copy; no extra wrapper needed.
    return ctx.getImageData(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT).data;
  };
}

function drawFrame(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  fit: ScreenFit,
): Uint8ClampedArray {
  frameDrawer ??= createFrameDrawer();
  return frameDrawer(source, sourceWidth, sourceHeight, fit);
}

async function decodeGif(file: File, fit: ScreenFit): Promise<ScreenAnimation> {
  if (typeof ImageDecoder === "undefined") {
    throw new Error("este navegador não suporta GIF animado; use Chrome ou Edge");
  }
  const decoder = new ImageDecoder({
    data: await file.arrayBuffer(),
    type: "image/gif",
  });
  try {
    await decoder.tracks.ready;
    const track = decoder.tracks.selectedTrack;
    if (!track || track.frameCount < 1) {
      throw new Error("o GIF não contém frames");
    }
    assertDecodableFrames(track.frameCount);
    const frames: Uint8ClampedArray[] = [];
    const durations: number[] = [];
    for (let i = 0; i < track.frameCount; i++) {
      const { image } = await decoder.decode({ frameIndex: i, completeFramesOnly: true });
      try {
        assertSourceDimensions(image.displayWidth, image.displayHeight);
        frames.push(
          drawFrame(image, image.displayWidth, image.displayHeight, fit),
        );
        if (image.duration && image.duration > 0) {
          durations.push(image.duration / 1000);
        }
      } finally {
        image.close();
      }
    }
    const average =
      durations.length > 0
        ? durations.reduce((sum, value) => sum + value, 0) / durations.length
        : 50;
    return {
      width: SCREEN_WIDTH,
      height: SCREEN_HEIGHT,
      delayMs: clampDelayMs(average),
      frames,
    };
  } finally {
    decoder.close();
  }
}

export async function decodeScreenFile(
  file: File,
  options: { fit?: ScreenFit } = {},
): Promise<ScreenAnimation> {
  const fit = options.fit ?? "cover";
  if (!file.type.startsWith("image/") && !/\.(gif|png|webp|jpe?g)$/i.test(file.name)) {
    throw new Error("selecione um arquivo de imagem (PNG, GIF, WebP ou JPEG)");
  }
  if (file.type === "image/gif" || /\.gif$/i.test(file.name)) {
    return decodeGif(file, fit);
  }
  const bitmap = await createImageBitmap(file);
  try {
    assertSourceDimensions(bitmap.width, bitmap.height);
    return {
      width: SCREEN_WIDTH,
      height: SCREEN_HEIGHT,
      delayMs: 0,
      frames: [drawFrame(bitmap, bitmap.width, bitmap.height, fit)],
    };
  } finally {
    bitmap.close();
  }
}
