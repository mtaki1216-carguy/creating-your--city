import { Rng } from "./rng";

export const Terrain = {
  Land: 0,
  Forest: 1,
  Water: 2,
} as const;
export type Terrain = (typeof Terrain)[keyof typeof Terrain];

const smooth = (t: number) => t * t * (3 - 2 * t);

/** 格子点の乱数を補間した、なだらかなノイズ(0〜1) */
function valueNoise(w: number, h: number, cell: number, rng: Rng): Float32Array {
  const gw = Math.ceil(w / cell) + 2;
  const gh = Math.ceil(h / cell) + 2;
  const lattice = new Float32Array(gw * gh);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng.next();

  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const gx = Math.floor(x / cell);
      const gy = Math.floor(y / cell);
      const fx = smooth((x % cell) / cell);
      const fy = smooth((y % cell) / cell);
      const a = lattice[gy * gw + gx];
      const b = lattice[gy * gw + gx + 1];
      const c = lattice[(gy + 1) * gw + gx];
      const d = lattice[(gy + 1) * gw + gx + 1];
      out[y * w + x] = a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
    }
  }
  return out;
}

/** シードから地形を生成する。同じシードなら必ず同じ地形になる。 */
export function generateTerrain(w: number, h: number, seed: number): Uint8Array {
  const rng = new Rng(seed);
  const terrain = new Uint8Array(w * h);

  // 森: 大きなうねりと細かいうねりを重ねる
  const coarse = valueNoise(w, h, 12, rng);
  const fine = valueNoise(w, h, 5, rng);
  for (let i = 0; i < terrain.length; i++) {
    if (coarse[i] * 0.7 + fine[i] * 0.3 > 0.6) terrain[i] = Terrain.Forest;
  }

  // 川: 上端から下端へ蛇行しながら流れる
  let x = w * (0.25 + rng.next() * 0.5);
  let drift = 0;
  for (let y = 0; y < h; y++) {
    drift = Math.max(-1, Math.min(1, drift + (rng.next() - 0.5) * 0.6));
    x = Math.max(3, Math.min(w - 4, x + drift));
    const half = 1 + (rng.chance(0.3) ? 1 : 0);
    for (let dx = -half; dx <= half; dx++) {
      const tx = Math.round(x) + dx;
      if (tx >= 0 && tx < w) terrain[y * w + tx] = Terrain.Water;
    }
  }

  return terrain;
}
