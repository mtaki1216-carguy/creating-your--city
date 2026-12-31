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

const NEIGHBORS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

export class World {
  readonly terrain: Uint8Array;
  readonly zones: Uint8Array;
  /** 区画の発展度 0〜3(敷地の導入時に建物ごとへ移す) */
  readonly level: Uint8Array;
  /** 各マスを占有する施設のID。0 はなし。 */
  readonly buildingAt: Int32Array;
  readonly buildings = new Map<number, Building>();
  roads = new RoadNetwork();
  /** 地上の道路が各マスを覆う範囲(roads.ts の mask 形式)。refreshRoads() で更新する。 */
  roadMask: Uint16Array;

  money = 20000;
  population = 0;
  /** 経過日数。0 は 1年1月1日。 */
  day = 0;
  /** 直近の月次収支 */
  lastIncome = 0;
  lastExpense = 0;
  nextBuildingId = 1;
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
    this.level = new Uint8Array(w * h);
    this.buildingAt = new Int32Array(w * h);
    this.roadMask = new Uint16Array(w * h);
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
    this.dirty = true;
  }

  /** そのマスが地上の道路に覆われる割合(0〜1) */
  roadCover(x: number, y: number): number {
    return coverOf(this.roadMask[this.idx(x, y)]);
  }

  /** 道路に面しているか: 自分か4方向の隣のマスが、少しでも道路に覆われている */
  hasRoadAccess(x: number, y: number): boolean {
    if (this.roadMask[this.idx(x, y)] !== 0) return true;
    return NEIGHBORS.some(
      ([dx, dy]) => this.inBounds(x + dx, y + dy) && this.roadMask[this.idx(x + dx, y + dy)] !== 0,
    );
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
