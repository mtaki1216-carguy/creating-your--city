import { Zone } from "./world";

export interface ZoneDef {
  name: string;
  /** 1マスを区画指定する費用 */
  cost: number;
  color: number;
  /** 発展度1あたりの見た目の高さ(px) */
  height: number;
}

export const ZONE_DEFS: Record<Exclude<Zone, 0>, ZoneDef> = {
  [Zone.Residential]: { name: "住宅", cost: 20, color: 0x58b368, height: 9 },
  [Zone.Commercial]: { name: "商業", cost: 30, color: 0x3d8fd9, height: 13 },
  [Zone.Industrial]: { name: "工業", cost: 30, color: 0xe0a82e, height: 11 },
};

export type FacilityKind = "powerCoal" | "powerWind" | "waterTower" | "park" | "police" | "fire";

export interface FacilityDef {
  name: string;
  /** 1マスあたりの建設費 */
  costPerTile: number;
  /** 1か月あたり、1マスあたりの維持費 */
  upkeepPerTile: number;
  /** ドラッグでサイズを決められるか */
  resizable: boolean;
  /** 一辺の最大マス数 */
  maxSize: number;
  color: number;
  /** 見た目の高さ(px) */
  height: number;
}

export const FACILITY_DEFS: Record<FacilityKind, FacilityDef> = {
  powerCoal: { name: "火力発電所", costPerTile: 300, upkeepPerTile: 12, resizable: true, maxSize: 10, color: 0x8a6d5a, height: 22 },
  powerWind: { name: "風力発電所", costPerTile: 500, upkeepPerTile: 8, resizable: true, maxSize: 10, color: 0xdfe7ee, height: 30 },
  waterTower: { name: "給水塔", costPerTile: 400, upkeepPerTile: 10, resizable: false, maxSize: 1, color: 0x6fb7d9, height: 26 },
  park: { name: "公園", costPerTile: 100, upkeepPerTile: 2, resizable: false, maxSize: 1, color: 0x3f9d57, height: 3 },
  police: { name: "警察署", costPerTile: 600, upkeepPerTile: 20, resizable: false, maxSize: 1, color: 0x3b5b9a, height: 18 },
  fire: { name: "消防署", costPerTile: 600, upkeepPerTile: 20, resizable: false, maxSize: 1, color: 0xc0463c, height: 18 },
};

/** 複数マスを占有できる建物。x, y は左上のマス、w, h は占有するマス数。 */
export interface Building {
  id: number;
  kind: FacilityKind;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 費用の定数 */
export const COSTS = {
  fellForest: 8,
  bridgePerTile: 40,
  demolish: 0,
};
