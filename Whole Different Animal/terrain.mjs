const TILE = 960;
const GUTTER = 3;
const SUBSURFACE_WIDTH = 7200;
const CACHE_LIMIT = 44;
const ready = image => image.complete && image.naturalWidth;

export function createTerrain(width, height) {
  const images = new Map();
  const previews = new Map();
  let revision = 0;

  function load(path) {
    const image = new Image();
    image.addEventListener('load', () => revision++);
    image.src = './assets/maps/' + path + '.webp?v=' + (path.startsWith('surface/') ? 3 : 2);
    return image;
  }

  function tile(layer, level, x, y) {
    const path = layer + '/' + level + '-' + x + '-' + y;
    const cached = images.get(path);
    if (cached) {
      images.delete(path);
      images.set(path, cached);
      return cached;
    }
    const image = load(path);
    images.set(path, image);
    if (images.size > CACHE_LIMIT) images.delete(images.keys().next().value);
    return image;
  }

  function drawLevel(ctx, layer, level, divisor, view, opacity) {
    const [left, top, right, bottom] = view;
    const step = TILE * divisor;
    const firstX = Math.floor(left / step);
    const firstY = Math.floor(top / step);
    const lastX = Math.ceil(right / step) - 1;
    const lastY = Math.ceil(bottom / step) - 1;
    const visible = [];
    for (let y = firstY; y <= lastY; y++) {
      for (let x = firstX; x <= lastX; x++) {
        const image = tile(layer, level, x, y);
        visible.push({ image, x, y });
      }
    }
    if (visible.some(({ image }) => !ready(image))) return false;
    for (const { image, x, y } of visible) {
      const tileX = x * step - (x > 0 ? GUTTER * divisor : 0);
      const tileY = y * step - (y > 0 ? GUTTER * divisor : 0);
      // The shared gutter covers fractional device pixels at tile edges.
      ctx.globalAlpha = opacity;
      ctx.drawImage(image, tileX, tileY, image.naturalWidth * divisor, image.naturalHeight * divisor);
    }
    ctx.globalAlpha = 1;
    return true;
  }

  const widthFor = layer => layer === 'surface' || layer === 'sky' ? width : SUBSURFACE_WIDTH;

  function draw(ctx, layer, scale, view) {
    const usable = view[2] > view[0] && view[3] > view[1];
    // Once an opaque full level is ready, it covers the whole mapped viewport.
    if (usable && scale >= .66 && drawLevel(ctx, layer, 2, 1, view, 1)) return 'full';
    if (usable && scale >= .36 && scale < .54 && drawLevel(ctx, layer, 1, 2, view, 1)) return 'medium';
    if (!previews.has(layer)) previews.set(layer, load(layer + '/overview'));
    const overview = previews.get(layer);
    if (ready(overview)) ctx.drawImage(overview, 0, 0, widthFor(layer), height);
    if (!usable) return 'overview';
    // Keep an entire coarser level visible until the visible fine tiles are ready.
    const middle = scale >= .26 &&
      drawLevel(ctx, layer, 1, 2, view, Math.min(1, (scale - .26) / .10));
    const high = scale >= .54 &&
      drawLevel(ctx, layer, 2, 1, view, Math.min(1, (scale - .54) / .12));
    return high ? 'full' : middle ? 'medium' : 'overview';
  }

  return { draw, widthFor, revision:()=>revision };
}
