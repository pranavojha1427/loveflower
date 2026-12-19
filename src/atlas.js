import * as THREE from 'three';
import { LOVE_PHRASES } from './phrases.js';

const FONT_STACK = [
  '"Noto Sans"',
  '"Noto Sans Arabic"',
  '"Noto Sans Devanagari"',
  '"Noto Sans Tamil"',
  '"Noto Sans Bengali"',
  '"Noto Sans Malayalam"',
  '"Noto Sans Telugu"',
  '"Noto Sans Kannada"',
  '"Noto Sans Gujarati"',
  '"Noto Sans Gurmukhi"',
  '"Noto Sans Oriya"',
  '"Noto Sans Sinhala"',
  '"Noto Sans Thai"',
  '"Noto Sans Myanmar"',
  '"Noto Sans Khmer"',
  '"Noto Sans Lao"',
  '"Noto Sans Georgian"',
  '"Noto Sans Armenian"',
  '"Noto Sans Ethiopic"',
  '"Noto Sans Hebrew"',
  '"Noto Sans JP"',
  '"Noto Sans KR"',
  '"Noto Sans SC"',
  '"Noto Sans TC"',
  '"Segoe UI"',
  '"Nirmala UI"',
  '"Leelawadee UI"',
  '"Ebrima"',
  '"Myanmar Text"',
  '"Sylfaen"',
  '"Malgun Gothic"',
  '"Yu Gothic"',
  '"Microsoft YaHei"',
  '"Hiragino Sans"',
  '"Apple SD Gothic Neo"',
  'sans-serif',
].join(', ');

/**
 * Checks whether the canvas region for a drawn phrase contains visible ink
 * (guards against missing local font glyphs rendering blank).
 */
function hasVisiblePixels(ctx, x, y, w, h) {
  const data = ctx.getImageData(x, y, w, h).data;
  for (let i = 3; i < data.length; i += 16) {
    if (data[i] > 20) return true;
  }
  return false;
}

/**
 * Packs all 117 phrases into a high-resolution sprite atlas and records
 * tight UV bounds + aspect ratio for every entry.
 */
export function buildPhraseAtlas(maxTextureSize = 4096) {
  const atlasSize = Math.min(4096, maxTextureSize);
  const cols = 8;
  const rows = 16;
  const cellW = Math.floor(atlasSize / cols);
  const cellH = Math.floor(atlasSize / rows);
  const pad = Math.max(10, Math.floor(cellH * 0.08));

  const canvas = document.createElement('canvas');
  canvas.width = atlasSize;
  canvas.height = atlasSize;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, atlasSize, atlasSize);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';

  const entries = [];
  const baseFontPx = Math.floor(cellH * 0.44);
  const maxDrawW = cellW - pad * 2;

  for (let i = 0; i < LOVE_PHRASES.length; i++) {
    const phrase = LOVE_PHRASES[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cellX = col * cellW;
    const cellY = row * cellH;
    const centerX = cellX + cellW * 0.5;
    const centerY = cellY + cellH * 0.5;

    let fontPx = baseFontPx;
    ctx.font = `500 ${fontPx}px ${FONT_STACK}`;
    let metrics = ctx.measureText(phrase);

    if (metrics.width > maxDrawW) {
      fontPx = Math.max(14, Math.floor((fontPx * maxDrawW) / metrics.width));
      ctx.font = `500 ${fontPx}px ${FONT_STACK}`;
      metrics = ctx.measureText(phrase);
    }

    ctx.fillText(phrase, centerX, centerY);

    // Fallback to a universally supported phrase if the host lacks a glyph font
    if (!hasVisiblePixels(ctx, cellX, cellY, cellW, cellH)) {
      ctx.clearRect(cellX, cellY, cellW, cellH);
      const fallback = LOVE_PHRASES[i % 10];
      fontPx = baseFontPx;
      ctx.font = `500 ${fontPx}px ${FONT_STACK}`;
      metrics = ctx.measureText(fallback);
      if (metrics.width > maxDrawW) {
        fontPx = Math.max(14, Math.floor((fontPx * maxDrawW) / metrics.width));
        ctx.font = `500 ${fontPx}px ${FONT_STACK}`;
        metrics = ctx.measureText(fallback);
      }
      ctx.fillText(fallback, centerX, centerY);
    }

    const ascent = metrics.actualBoundingBoxAscent || fontPx * 0.78;
    const descent = metrics.actualBoundingBoxDescent || fontPx * 0.28;
    const inkW = Math.min(cellW - 4, Math.max(24, metrics.width + pad * 0.6));
    const inkH = Math.min(cellH - 4, Math.max(18, ascent + descent + pad * 0.5));

    const x0 = centerX - inkW * 0.5;
    const y0 = centerY - inkH * 0.5;
    const y1 = centerY + inkH * 0.5;

    entries.push({
      phrase,
      u0: x0 / atlasSize,
      v0: 1.0 - y1 / atlasSize,
      uW: inkW / atlasSize,
      vH: (y1 - y0) / atlasSize,
      aspect: inkW / inkH,
    });
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.flipY = true;
  texture.needsUpdate = true;

  return { texture, entries, atlasSize };
}
