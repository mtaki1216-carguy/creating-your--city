import { World, Zone, NEIGHBORS, type Lot } from "./world";
import { coverOf } from "./roads";

/**
 * 敷地のルール(Cities: Skylines を参考)
 * - 建物は敷地単位で建つ。敷地は必ず道路に面する(道路側の列のマスがすべて道路に面している)
 * - 奥行き方向は道路から離れる向きに伸びる
 * - 間口2マス以上・奥行き2マス以上の敷地は「大型」。住宅なら集合住宅、商業ならオフィスになる
 */

/** [間口, 奥行き] */
type Size = readonly [number, number];

const LARGE: Record<Exclude<Zone, 0>, Size[]> = {
  [Zone.Residential]: [
    [3, 3],
    [3, 2],
    [2, 3],
    [2, 2],
  ],
  [Zone.Commercial]: [
    [3, 3],
    [2, 3],
    [2, 2],
  ],
  [Zone.Industrial]: [
    [3, 3],
    [3, 2],
    [2, 2],
  ],
};

const SMALL: Record<Exclude<Zone, 0>, Size[]> = {
  [Zone.Residential]: [
    [1, 2],
    [1, 1],
  ],
  [Zone.Commercial]: [
    [1, 2],
    [1, 1],
  ],
  [Zone.Industrial]: [
    [2, 1],
    [1, 1],
  ],
};

/** 大型の敷地を試す確率 */
const LARGE_CHANCE: Record<Exclude<Zone, 0>, number> = {
  [Zone.Residential]: 0.4,
  [Zone.Commercial]: 0.3,
  [Zone.Industrial]: 0.4,
};

export const MAX_LEVEL = 3;

/** 間口・奥行きとも2マス以上なら大型(集合住宅・オフィス) */
export function isLargeLot(lot: Lot): boolean {
  return lot.w >= 2 && lot.h >= 2;
}

/** 住宅の敷地の人口 */
export function lotPopulation(lot: Lot): number {
  if (lot.zone !== Zone.Residential) return 0;
  const perTile = isLargeLot(lot) ? 14 : 4;
  return lot.w * lot.h * perTile * lot.level;
}

/** 敷地に使える空きマスか */
function cellFree(world: World, x: number, y: number, zone: Zone): boolean {
  if (!world.isBuildable(x, y)) return false;
  const i = world.idx(x, y);
  return world.zones[i] === zone && world.lotAt[i] === 0;
}

/** 道路のある向き(4方向のうち、隣のマスが最も道路に覆われている向き) */
export function frontDirection(world: World, x: number, y: number): readonly [number, number] {
  let best: readonly [number, number] = NEIGHBORS[0];
  let bestCover = -1;
  for (const d of NEIGHBORS) {
    const nx = x + d[0];
    const ny = y + d[1];
    const cover = world.inBounds(nx, ny) ? coverOf(world.roadMask[world.idx(nx, ny)]) : 0;
    if (cover > bestCover) {
      bestCover = cover;
      best = d;
    }
  }
  return best;
}

/**
 * (x, y) を道路側の列に含む敷地を作れるか試す。作れたら敷地を返す。
 * 大きい候補から順に試し、入らなければ小さい敷地にする。
 */
export function trySpawnLot(world: World, x: number, y: number): Lot | undefined {
  const zone = world.zoneAt(x, y);
  if (zone === Zone.None) return undefined;
  if (!cellFree(world, x, y, zone) || !world.hasRoadAccess(x, y)) return undefined;

  const [dx, dy] = frontDirection(world, x, y);
  // 間口の向き(道路と平行)。奥行きは道路と反対向き。
  const px = Math.abs(dy);
  const py = Math.abs(dx);

  const sizes = world.rng.chance(LARGE_CHANCE[zone]) ? [...LARGE[zone], ...SMALL[zone]] : SMALL[zone];
  for (const [front, depth] of sizes) {
    // (x, y) が間口のどの位置に来るかをずらして試す
    for (let off = 0; off < front; off++) {
      let ok = true;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let k = 0; k < front && ok; k++) {
        for (let j = 0; j < depth; j++) {
          const cx = x + px * (k - off) - dx * j;
          const cy = y + py * (k - off) - dy * j;
          if (!cellFree(world, cx, cy, zone) || (j === 0 && !world.hasRoadAccess(cx, cy))) {
            ok = false;
            break;
          }
          minX = Math.min(minX, cx);
          minY = Math.min(minY, cy);
          maxX = Math.max(maxX, cx);
          maxY = Math.max(maxY, cy);
        }
      }
      if (!ok) continue;

      const lot: Lot = {
        id: world.nextLotId++,
        zone,
        x: minX,
        y: minY,
        w: maxX - minX + 1,
        h: maxY - minY + 1,
        level: 1,
      };
      world.lots.set(lot.id, lot);
      for (let cy = lot.y; cy < lot.y + lot.h; cy++) {
        for (let cx = lot.x; cx < lot.x + lot.w; cx++) world.lotAt[world.idx(cx, cy)] = lot.id;
      }
      world.dirty = true;
      return lot;
    }
  }
  return undefined;
}

export function removeLot(world: World, id: number) {
  const lot = world.lots.get(id);
  if (!lot) return;
  for (let cy = lot.y; cy < lot.y + lot.h; cy++) {
    for (let cx = lot.x; cx < lot.x + lot.w; cx++) world.lotAt[world.idx(cx, cy)] = 0;
  }
  world.lots.delete(id);
  world.dirty = true;
}

/** 敷地のどこかのマスが道路に面しているか */
export function lotHasRoadAccess(world: World, lot: Lot): boolean {
  for (let cy = lot.y; cy < lot.y + lot.h; cy++) {
    for (let cx = lot.x; cx < lot.x + lot.w; cx++) {
      if (world.hasRoadAccess(cx, cy)) return true;
    }
  }
  return false;
}

/**
 * 成り立たなくなった敷地の建物を取り壊す。
 * 道路や区画を変更した後に呼ぶ(道路に面さなくなった、区画が変わった、道路や施設に覆われた)。
 */
export function validateLots(world: World) {
  for (const lot of [...world.lots.values()]) {
    let valid = lotHasRoadAccess(world, lot);
    for (let cy = lot.y; cy < lot.y + lot.h && valid; cy++) {
      for (let cx = lot.x; cx < lot.x + lot.w; cx++) {
        if (!world.isBuildable(cx, cy) || world.zoneAt(cx, cy) !== lot.zone) {
          valid = false;
          break;
        }
      }
    }
    if (!valid) removeLot(world, lot.id);
  }
}
