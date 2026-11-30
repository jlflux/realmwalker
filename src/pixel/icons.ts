import type { Visual } from '../sim/types.ts';
import { visualKey } from '../sim/items.ts';
import { gearOnly } from './humanoid.ts';

const urls = new Map<string, string>();

/** Item icon generated from the same pixel layers the hero wears. */
export function iconURL(v: Visual): string {
  const key = visualKey(v);
  let u = urls.get(key);
  if (u) return u;
  const src = gearOnly(v);
  const size = 30;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size * 4;
  const c = cv.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  const s = Math.max(1, Math.floor(size / Math.max(src.width, src.height)));
  const w = src.width * s * 4;
  const h = src.height * s * 4;
  c.drawImage(src, (cv.width - w) / 2, (cv.height - h) / 2, w, h);
  u = cv.toDataURL();
  urls.set(key, u);
  return u;
}
