import { World, Zone } from "./world";
import { isMonthStart } from "./calendar";
import { ROAD_TYPES } from "./roads";
import { FACILITY_DEFS } from "./buildings";
import { MAX_LEVEL, lotPopulation, trySpawnLot } from "./lots";

/** 1か月あたり、人口1人あたりの税収(税率の導入までの仮の値) */
const TAX_PER_CAPITA = 3;
/** 1日に、空いている区画のうち何マスで建設を試すか(マップ全体に対する割合) */
const SPAWN_ATTEMPTS_PER_TILE = 1 / 40;
const GROW_CHANCE = 0.03;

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

  // 新しい建物: ランダムに選んだマスが、道路に面した空きの区画なら敷地を切り出す
  const attempts = Math.ceil(world.w * world.h * SPAWN_ATTEMPTS_PER_TILE);
  for (let n = 0; n < attempts; n++) {
    const x = world.rng.int(world.w);
    const y = world.rng.int(world.h);
    if (world.zoneAt(x, y) !== Zone.None) trySpawnLot(world, x, y);
  }

  // 既存の建物の発展
  let population = 0;
  for (const lot of world.lots.values()) {
    if (lot.level < MAX_LEVEL && world.rng.chance(GROW_CHANCE)) {
      lot.level++;
      world.dirty = true;
    }
    population += lotPopulation(lot);
  }
  world.population = population;

  if (isMonthStart(world.day)) settleMonth(world);
}
