import { Zone } from "./world";

export interface ZoneDef {
  name: string;
  cost: number;
  upkeep: number; // 1tickあたりの維持費
  color: number;
  height: number; // 発展度1あたりの見た目の高さ(px)
}

export const ZONE_DEFS: Record<Zone, ZoneDef> = {
  [Zone.Empty]: { name: "撤去", cost: 5, upkeep: 0, color: 0x4a7c3a, height: 0 },
  [Zone.Road]: { name: "道路", cost: 10, upkeep: 0.2, color: 0x5a5f66, height: 0 },
  [Zone.Residential]: { name: "住宅", cost: 50, upkeep: 0, color: 0x58b368, height: 10 },
  [Zone.Commercial]: { name: "商業", cost: 80, upkeep: 0, color: 0x3d8fd9, height: 14 },
  [Zone.Industrial]: { name: "工業", cost: 80, upkeep: 0, color: 0xe0a82e, height: 12 },
};
