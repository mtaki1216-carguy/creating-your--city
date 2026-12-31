import { World, Zone } from "../sim/world";
import { ZONE_DEFS } from "../sim/buildings";

/** 数字キーとツールの対応 */
export const TOOL_KEYS: Record<string, Zone> = {
  "1": Zone.Road,
  "2": Zone.Residential,
  "3": Zone.Commercial,
  "4": Zone.Industrial,
  "0": Zone.Empty,
};

/** タイルにツールを適用する。変更があれば true。 */
export function applyTool(world: World, tool: Zone, tx: number, ty: number) {
  if (!world.inBounds(tx, ty)) return false;
  const i = world.idx(tx, ty);
  if (world.zones[i] === tool) return false;

  const cost = ZONE_DEFS[tool].cost;
  if (world.money < cost) return false;

  world.money -= cost;
  world.zones[i] = tool;
  world.level[i] = 0;
  world.dirty = true;
  return true;
}
