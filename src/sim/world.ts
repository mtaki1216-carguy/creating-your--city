import { Rng } from "./rng";
import { Terrain, generateTerrain } from "./terrain";
import { RoadNetwork, coverOf } from "./roads";
import type { Building } from "./buildings";

export const Zone = {
  None: 0,
  Residential: 1,
  Commercial: 2,
  Industrial: 3,
} as const;
export type Zone = (typeof Zone)[keyof typeof Zone];

/** このマス以上道路に覆われていると、建物を置けない */
export const BLOCKED_COVER = 0.5;
/** 区画指定できるのは、道路からこのマス数まで */
export const MAX_ZONE_DEPTH = 4;
const FAR = 255;

export const NEIGHBORS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/**
 * 敷地。区画の建物は敷地単位で建つ(1つの敷地に1軒)。
 * x, y は左上のマス、w, h は占有するマス数。必ず道路に面している。
 */
export interface Lot {
  id: number;
  zone: Exclude<Zone, 0>;
  x: number;
  y: number;
  w: number;
  h: number;
  /** 発展度 1〜3 */
  level: number;
}

export class World {
  readonly terrain: Uint8Array;
  readonly zones: Uint8Array;
  /** 各マスを占有する敷地のID。0 はなし。 */
  readonly lotAt: Int32Array;
  readonly lots = new Map<number, Lot>();
  /** 各マスを占有する施設のID。0 はなし。 */
  readonly buildingAt: Int32Array;
  readonly buildings = new Map<number, Building>();
  roads = new RoadNetwork();
  /** 地上の道路が各マスを覆う範囲(roads.ts の mask 形式)。refreshRoads() で更新する。 */
  roadMask: Uint16Array;
  /** 道路に覆われたマスからの距離(マス数)。遠いマスは 255。 */
  roadDist: Uint8Array;

  money = 20000;
  population = 0;
  /** 経過日数。0 は 1年1月1日。 */
  day = 0;
  /** 直近の月次収支 */
  lastIncome = 0;
  lastExpense = 0;
  nextBuildingId = 1;
  nextLotId = 1;
  rng: Rng;
  /** 描画側が再描画すべきかを知るためのフラグ */
  dirty = true;

  constructor(
    readonly w: number,
    readonly h: number,
    readonly seed: number,
    terrain?: Uint8Array,
  ) {
    this.terrain = terrain ?? generateTerrain(w, h, seed);
    this.zones = new Uint8Array(w * h);
    this.lotAt = new Int32Array(w * h);
    this.buildingAt = new Int32Array(w * h);
    this.roadMask = new Uint16Array(w * h);
    this.roadDist = new Uint8Array(w * h).fill(FAR);
    // 地形生成とは別系列の乱数にする
    this.rng = new Rng(seed ^ 0x9e3779b9);
  }

  idx(x: number, y: number) {
    return y * this.w + x;
  }

  inBounds(x: number, y: number) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  terrainAt(x: number, y: number): Terrain {
    return this.terrain[this.idx(x, y)] as Terrain;
  }

  zoneAt(x: number, y: number): Zone {
    return this.zones[this.idx(x, y)] as Zone;
  }

  /** 道路を追加・撤去した後に呼ぶ */
  refreshRoads() {
    this.roadMask = this.roads.rasterize(this.w, this.h);

    // 道路に覆われたマスを起点に、幅優先で距離を広げる
    const dist = this.roadDist.fill(FAR);
    let frontier: number[] = [];
    for (let i = 0; i < dist.length; i++) {
      if (this.roadMask[i] !== 0) {
        dist[i] = 0;
        frontier.push(i);
      }
    }
    for (let d = 1; d <= MAX_ZONE_DEPTH && frontier.length; d++) {
      const next: number[] = [];
      for (const i of frontier) {
        const x = i % this.w;
        const y = (i - x) / this.w;
        for (const [dx, dy] of NEIGHBORS) {
          if (!this.inBounds(x + dx, y + dy)) continue;
          const j = this.idx(x + dx, y + dy);
          if (dist[j] === FAR) {
            dist[j] = d;
            next.push(j);
          }
        }
      }
      frontier = next;
    }
    this.dirty = true;
  }

  /** そのマスが地上の道路に覆われる割合(0〜1) */
  roadCover(x: number, y: number): number {
    return coverOf(this.roadMask[this.idx(x, y)]);
  }

  /** 道路に面しているか: 自分か4方向の隣のマスが、少しでも道路に覆われている */
  hasRoadAccess(x: number, y: number): boolean {
    return this.roadDist[this.idx(x, y)] <= 1;
  }

  /** 区画指定できる範囲か(道路から MAX_ZONE_DEPTH マス以内) */
  inZoneRange(x: number, y: number): boolean {
    return this.roadDist[this.idx(x, y)] <= MAX_ZONE_DEPTH;
  }

  /** 区画や施設を置けるマスか(地形・道路・既存の施設を確認) */
  isBuildable(x: number, y: number): boolean {
    if (!this.inBounds(x, y)) return false;
    const i = this.idx(x, y);
    return (
      this.terrain[i] === Terrain.Land && this.buildingAt[i] === 0 && this.roadCover(x, y) < BLOCKED_COVER
    );
  }
}
