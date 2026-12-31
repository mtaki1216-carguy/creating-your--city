import { World, Zone } from "./world";
import { ZONE_DEFS } from "./buildings";

const MAX_LEVEL = 3;
const POP_PER_LEVEL = 8;
const TAX_PER_CAPITA = 0.5;

/** シミュレーションを1ステップ進める。描画には一切依存しない。 */
export function tick(world: World) {
  let population = 0;
  let upkeep = 0;

  for (let y = 0; y < world.h; y++) {
    for (let x = 0; x < world.w; x++) {
      const i = world.idx(x, y);
      const zone = world.zones[i] as Zone;
      if (zone === Zone.Empty) continue;

      upkeep += ZONE_DEFS[zone].upkeep;
      if (zone === Zone.Road) continue;

      // 道路に接していれば少しずつ発展、接していなければ衰退
      const connected = world.hasRoadAccess(x, y);
      if (connected && world.level[i] < MAX_LEVEL && Math.random() < 0.1) {
        world.level[i]++;
        world.dirty = true;
      } else if (!connected && world.level[i] > 0 && Math.random() < 0.1) {
        world.level[i]--;
        world.dirty = true;
      }

      if (zone === Zone.Residential) {
        population += world.level[i] * POP_PER_LEVEL;
      }
    }
  }

  world.population = population;
  world.money += population * TAX_PER_CAPITA - upkeep;
}
