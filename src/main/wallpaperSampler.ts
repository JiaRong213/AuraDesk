import { nativeImage } from 'electron';
import fs from 'node:fs';
import { createInitialWallpaperSample } from '../shared/defaults';
import type { WallpaperSample } from '../shared/types';
import { win32 } from './win32';

/**
 * Strictly READ-ONLY wallpaper sampler:
 * Reads the user's current Windows wallpaper path (never modifies it) to:
 * 1. Compute top-strip luminance for automatic dark/light text contrast in transparent TopBar mode.
 * 2. Produce a tiny softened bottom-strip backdrop data URL so the Light Liquid Glass Dock
 *    optically blends with the user's own wallpaper while allowing magnified icons to pop above the rim.
 */
export class WallpaperSamplerService {
  private lastPath = '';
  private lastMtime = 0;
  private cached: WallpaperSample = createInitialWallpaperSample();

  sample(): WallpaperSample {
    const wpPath = win32.getCurrentWallpaperPath();
    if (!wpPath || !fs.existsSync(wpPath)) {
      return this.cached;
    }

    let mtime = 0;
    try {
      mtime = fs.statSync(wpPath).mtimeMs;
    } catch {
      return this.cached;
    }

    if (wpPath === this.lastPath && mtime === this.lastMtime) {
      return this.cached;
    }

    try {
      const img = nativeImage.createFromPath(wpPath);
      if (img.isEmpty()) return this.cached;

      const size = img.getSize();
      if (size.width < 16 || size.height < 16) return this.cached;

      // 1. Sample top 5% strip luminance using downscaled bitmap (64x8)
      const topCrop = img.crop({
        x: 0,
        y: 0,
        width: size.width,
        height: Math.max(4, Math.round(size.height * 0.05)),
      });
      const topSmall = topCrop.resize({ width: 48, height: 6, quality: 'good' });
      const bmp = topSmall.toBitmap(); // BGRA
      let sumLum = 0;
      const pixels = Math.floor(bmp.length / 4);
      for (let i = 0; i < bmp.length; i += 4) {
        const b = bmp[i];
        const g = bmp[i + 1];
        const r = bmp[i + 2];
        sumLum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }
      const avgLum = pixels > 0 ? sumLum / pixels : 180;
      const topbarLuminance: 'light' | 'dark' = avgLum >= 140 ? 'light' : 'dark';
      const topbarBackdropDataUrl = topSmall.toDataURL();

      // 2. Sample bottom center Dock strip (downscaled soft optical color canvas)
      const dockCropW = Math.max(32, Math.round(size.width * 0.6));
      const dockCropH = Math.max(12, Math.round(size.height * 0.09));
      const dockCrop = img.crop({
        x: Math.round((size.width - dockCropW) / 2),
        y: Math.max(0, size.height - dockCropH),
        width: dockCropW,
        height: dockCropH,
      });
      // Downscaling to 72x14 gives fast natural optical blur when rendered with CSS blur
      const softThumb = dockCrop.resize({ width: 72, height: 14, quality: 'good' });
      const dockBackdropDataUrl = softThumb.toDataURL();

      this.lastPath = wpPath;
      this.lastMtime = mtime;
      this.cached = { topbarLuminance, topbarBackdropDataUrl, dockBackdropDataUrl };
      return this.cached;
    } catch {
      return this.cached;
    }
  }
}
