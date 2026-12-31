import { World, Zone, BLOCKED_COVER } from "./world";
import { isMonthStart } from "./calendar";
import { ROAD_TYPES } from "./roads";
import { FACILITY_DEFS } from "./buildings";

const MAX_LEVEL = 3;
const POP_PER_LEVEL = 8;
/** 1か月あたり、人口1人あたりの税収(税率の導入までの仮の値) */
const TAX_PER_CAPITA = 3;
const GROW_CHANCE = 0.1;

/** 月初の精算。収入と支出を計算して資金に反映する。 */
function settleMonth(world: World) {
  let expense = 0;
  for (const seg of world.roads.segments.values()) {
    expense += world.roads.length(seg) * ROAD_TYPES[seg.type].upkeepPerTile;
  }
  for (const b of world.buildings.values()) {
    expense += FACILITY_DEFS[b.kind].upkeepPerTile * b.w * b.h;
  }
  const income = world.population * TAX_PER_CAPITA;
  world.lastIncome = Math.round(income);
  world.lastExpense = Math.round(expense);
  world.money += world.lastIncome - world.lastExpense;
}

/** シミュレーションを1日進める。描画には一切依存しない。 */
export function tick(world: World) {
  world.day++;

  let population = 0;
  for (let y = 0; y < world.h; y++) {
    for (let x = 0; x < world.w; x++) {
      const i = world.idx(x, y);
      const zone = world.zones[i] as Zone;
      if (zone === Zone.None) continue;

      // 道路に面していれば少しずつ発展、面していなければ衰退
      const usable = world.roadCover(x, y) < BLOCKED_COVER;
      const connected = usable && world.hasRoadAccess(x, y);
      if (connected && world.level[i] < MAX_LEVEL && world.rng.chance(GROW_CHANCE)) {
        world.level[i]++;
        world.dirty = true;
      } else if (!connected && world.level[i] > 0 && world.rng.chance(GROW_CHANCE)) {
        world.level[i]--;
        world.dirty = true;
      }

      if (zone === Zone.Residential) population += world.level[i] * POP_PER_LEVEL;
    }
  }
  world.population = population;

  if (isMonthStart(world.day)) settleMonth(world);
}
