/**
 * @license
 * Copyright 2021 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {QuantizerCelebi} from '../quantize/quantizer_celebi.js';
import {Score, ScoreOptions} from '../score/score.js';

import {argbFromRgb} from './color_utils.js';

/**
 * Options for extracting ranked source colors from an image or pixel buffer.
 */
export interface ImageSourceColorOptions extends ScoreOptions {
  /**
   * Maximum width/height to downscale the image to before quantization.
   * Omit or set <= 0 to sample at native dimensions.
   */
  maxDimension?: number;
  /**
   * Maximum number of quantized clusters passed to QuantizerCelebi (default 128).
   */
  maxColors?: number;
  /**
   * When true, falls back to unfiltered scoring (`filter: false`) if the image
   * contains no sufficiently chromatic colors (e.g., pure grayscale images).
   */
  allowMonochromeFallback?: boolean;
}

/**
 * Get ranked source colors from an image (useful for multi-color 2026 CMF
 * schemes or palette pickers).
 *
 * @param image The image element
 * @param options Optional scoring, downscaling, and monochrome fallback options
 * @return Ranked source colors in ARGB format
 */
export async function sourceColorsFromImage(
    image: HTMLImageElement,
    options?: ImageSourceColorOptions): Promise<number[]> {
  const imageBytes = await new Promise<Uint8ClampedArray>((resolve, reject) => {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) {
      reject(new Error('Could not get canvas context'));
      return;
    }
    const loadCallback = () => {
      const sourceWidth = image.naturalWidth || image.width;
      const sourceHeight = image.naturalHeight || image.height;
      let rect = [0, 0, sourceWidth, sourceHeight];
      const area = image.dataset['area'];
      if (area && /^\d+(\s*,\s*\d+){3}$/.test(area)) {
        rect = area.split(/\s*,\s*/).map(s => {
          // tslint:disable-next-line:ban
          return parseInt(s, 10);
        });
      }
      const [sx, sy, sw, sh] = rect;
      const maxDim = options?.maxDimension;
      let targetWidth = Math.max(1, sw);
      let targetHeight = Math.max(1, sh);
      if (maxDim && maxDim > 0 && Math.max(sw, sh) > maxDim) {
        const scale = maxDim / Math.max(sw, sh);
        targetWidth = Math.max(1, Math.round(sw * scale));
        targetHeight = Math.max(1, Math.round(sh * scale));
      }
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      context.drawImage(image, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight);
      resolve(context.getImageData(0, 0, targetWidth, targetHeight).data);
    };
    const errorCallback = () => {
      reject(new Error('Image load failed'));
    };
    if (image.complete && (image.naturalWidth > 0 || image.width > 0)) {
      loadCallback();
    } else {
      image.onload = loadCallback;
      image.onerror = errorCallback;
    }
  });

  return sourceColorsFromImageBytes(imageBytes, options);
}

/**
 * Get ranked source colors from image bytes.
 *
 * @param imageBytes The RGBA image bytes
 * @param options Optional scoring and monochrome fallback options
 * @return Ranked source colors in ARGB format
 */
export function sourceColorsFromImageBytes(
    imageBytes: Uint8ClampedArray,
    options?: ImageSourceColorOptions): number[] {
  const pixels: number[] = [];
  for (let i = 0; i < imageBytes.length; i += 4) {
    const r = imageBytes[i];
    const g = imageBytes[i + 1];
    const b = imageBytes[i + 2];
    const a = imageBytes[i + 3];
    if (a < 255) {
      continue;
    }
    const argb = argbFromRgb(r, g, b);
    pixels.push(argb);
  }

  const maxColors = options?.maxColors ?? 128;
  const result = QuantizerCelebi.quantize(pixels, maxColors);
  const scoreOptions: ScoreOptions = {};
  if (options?.desired !== undefined) {
    scoreOptions.desired = options.desired;
  }
  if (options?.fallbackColorARGB !== undefined) {
    scoreOptions.fallbackColorARGB = options.fallbackColorARGB;
  }
  if (options?.filter !== undefined) {
    scoreOptions.filter = options.filter;
  }

  if (options?.allowMonochromeFallback && scoreOptions.filter !== false) {
    const sentinel = 0;
    const ranked = Score.score(
        result, {...scoreOptions, filter: true, fallbackColorARGB: sentinel});
    if (ranked.length > 0 && ranked[0] === sentinel) {
      return Score.score(result, {...scoreOptions, filter: false});
    }
    return ranked;
  }

  return Score.score(result, scoreOptions);
}

/**
 * Get the source color from an image.
 *
 * @param image The image element
 * @return Source color - the color most suitable for creating a UI theme
 */
export async function sourceColorFromImage(image: HTMLImageElement) {
  // Convert Image data to Pixel Array
  const imageBytes = await new Promise<Uint8ClampedArray>((resolve, reject) => {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) {
      reject(new Error('Could not get canvas context'));
      return;
    }
    const loadCallback = () => {
      canvas.width = image.width;
      canvas.height = image.height;
      context.drawImage(image, 0, 0);
      let rect = [0, 0, image.width, image.height];
      const area = image.dataset['area'];
      if (area && /^\d+(\s*,\s*\d+){3}$/.test(area)) {
        rect = area.split(/\s*,\s*/).map(s => {
          // tslint:disable-next-line:ban
          return parseInt(s, 10);
        });
      }
      const [sx, sy, sw, sh] = rect;
      resolve(context.getImageData(sx, sy, sw, sh).data);
    };
    const errorCallback = () => {
      reject(new Error('Image load failed'));
    };
    if (image.complete) {
      loadCallback();
    } else {
      image.onload = loadCallback;
      image.onerror = errorCallback;
    }
  });

  return sourceColorFromImageBytes(imageBytes);
}

/**
 * Get the source color from image bytes.
 *
 * @param imageBytes The image bytes
 * @return Source color - the color most suitable for creating a UI theme
 */
export function sourceColorFromImageBytes(imageBytes: Uint8ClampedArray) {
  // Convert Image data to Pixel Array
  const pixels: number[] = [];
  for (let i = 0; i < imageBytes.length; i += 4) {
    const r = imageBytes[i];
    const g = imageBytes[i + 1];
    const b = imageBytes[i + 2];
    const a = imageBytes[i + 3];
    if (a < 255) {
      continue;
    }
    const argb = argbFromRgb(r, g, b);
    pixels.push(argb);
  }

  // Convert Pixels to Material Colors
  const result = QuantizerCelebi.quantize(pixels, 128);
  const ranked = Score.score(result);
  const top = ranked[0];
  return top;
}
