import { World, Zone, BLOCKED_COVER, MAX_ZONE_DEPTH } from "./world";
import { removeLot, validateLots } from "./lots";
import { Terrain } from "./terrain";
import { ROAD_TYPES, rasterizeSegment, coverOf, type RoadTypeId } from "./roads";
import { COSTS, FACILITY_DEFS, ZONE_DEFS, type FacilityKind } from "./buildings";

export type Result = { ok: true; cost: number } | { ok: false; reason: string };

const fail = (reason: string): Result => ({ ok: false, reason });

export const MIN_ROAD_LENGTH = 2;

/** 道路の端点をマスの角か中心(0.5刻み)に合わせる */
export function snapPoint(x: number, y: number) {
  return { x: Math.round(x * 2) / 2, y: Math.round(y * 2) / 2 };
}

// ---------- 区画 ----------

export function setZone(world: World, x: number, y: number, zone: Exclude<Zone, 0>): Result {
  if (!world.isBuildable(x, y)) return fail("ここには区画を指定できません");
  if (!world.inZoneRange(x, y)) return fail(`区画は道路から${MAX_ZONE_DEPTH}マス以内に指定してください`);
  const i = world.idx(x, y);
  if (world.zones[i] === zone) return fail("すでに同じ区画です");
  const cost = ZONE_DEFS[zone].cost;
  if (world.money < cost) return fail("資金が足りません");
  world.money -= cost;
  // 別の区画の建物が建っていたら取り壊す
  if (world.lotAt[i] !== 0) removeLot(world, world.lotAt[i]);
  world.zones[i] = zone;
  world.dirty = true;
  return { ok: true, cost };
}

// ---------- 道路 ----------

/** 道路を引けるか調べ、費用を見積もる。world は変更しない。 */
export function checkRoad(
  world: World,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  type: RoadTypeId,
): Result {
  const def = ROAD_TYPES[type];
  const length = Math.hypot(bx - ax, by - ay);
  if (length < MIN_ROAD_LENGTH) return fail(`道路は${MIN_ROAD_LENGTH}マス以上の長さが必要です`);
  for (const [x, y] of [
    [ax, ay],
    [bx, by],
  ]) {
    if (x < 0 || y < 0 || x > world.w || y > world.h) return fail("マップの外には引けません");
  }

  const mask = new Uint16Array(world.w * world.h);
  rasterizeSegment(mask, world.w, world.h, ax, ay, bx, by, def.width);

  let cost = length * def.costPerTile;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] === 0) continue;
    if (world.buildingAt[i] !== 0 || world.lotAt[i] !== 0) return fail("建物があるため道路を引けません");
    const cover = coverOf(mask[i]);
    if (world.terrain[i] === Terrain.Water) cost += COSTS.bridgePerTile * cover;
    if (world.terrain[i] === Terrain.Forest) cost += COSTS.fellForest;
  }
  cost = Math.ceil(cost);
  if (world.money < cost) return fail("資金が足りません");
  return { ok: true, cost };
}

export function buildRoad(
  world: World,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  type: RoadTypeId,
): Result {
  const check = checkRoad(world, ax, ay, bx, by, type);
  if (!check.ok) return check;

  world.money -= check.cost;
  world.roads.addSegment(ax, ay, bx, by, type);
  world.refreshRoads();

  // 道路の下になった森は伐採し、半分以上覆われたマスの区画指定は外す
  for (let i = 0; i < world.roadMask.length; i++) {
    if (world.roadMask[i] === 0) continue;
    if (world.terrain[i] === Terrain.Forest) world.terrain[i] = Terrain.Land;
    if (coverOf(world.roadMask[i]) >= BLOCKED_COVER) world.zones[i] = Zone.None;
  }
  return check;
}

// ---------- 施設 ----------

export function checkFacility(
  world: World,
  kind: FacilityKind,
  x: number,
  y: number,
  w: number,
  h: number,
): Result {
  const def = FACILITY_DEFS[kind];
  if (w < 1 || h < 1) return fail("サイズが不正です");
  if (w > def.maxSize || h > def.maxSize) return fail(`${def.name}は最大${def.maxSize}×${def.maxSize}マスです`);
  for (let ty = y; ty < y + h; ty++) {
    for (let tx = x; tx < x + w; tx++) {
      if (!world.isBuildable(tx, ty)) return fail("建設できないマスが含まれています");
      if (world.lotAt[world.idx(tx, ty)] !== 0) return fail("建物があるため建設できません");
    }
  }
  const cost = def.costPerTile * w * h;
  if (world.money < cost) return fail("資金が足りません");
  return { ok: true, cost };
}

export function placeFacility(
  world: World,
  kind: FacilityKind,
  x: number,
  y: number,
  w: number,
  h: number,
): Result {
  const check = checkFacility(world, kind, x, y, w, h);
  if (!check.ok) return check;

  world.money -= check.cost;
  const id = world.nextBuildingId++;
  world.buildings.set(id, { id, kind, x, y, w, h });
  for (let ty = y; ty < y + h; ty++) {
    for (let tx = x; tx < x + w; tx++) {
      const i = world.idx(tx, ty);
      world.buildingAt[i] = id;
      world.zones[i] = Zone.None;
    }
  }
  world.dirty = true;
  return check;
}

// ---------- 伐採・撤去 ----------

export function fellForest(world: World, x: number, y: number): Result {
  if (!world.inBounds(x, y) || world.terrainAt(x, y) !== Terrain.Forest) return fail("森ではありません");
  if (world.money < COSTS.fellForest) return fail("資金が足りません");
  world.money -= COSTS.fellForest;
  world.terrain[world.idx(x, y)] = Terrain.Land;
  world.dirty = true;
  return { ok: true, cost: COSTS.fellForest };
}

/**
 * 指定位置のものを撤去する。施設 → 道路 → 区画(建物ごと) の順に、最初に見つかったものを消す。
 * fx, fy はマス内の正確な位置(道路の当たり判定に使う)。資金がマイナスでも実行できる。
 */
export function bulldoze(world: World, fx: number, fy: number): Result {
  const x = Math.floor(fx);
  const y = Math.floor(fy);
  if (!world.inBounds(x, y)) return fail("マップの外です");
  const i = world.idx(x, y);

  const buildingId = world.buildingAt[i];
  if (buildingId !== 0) {
    const b = world.buildings.get(buildingId)!;
    for (let ty = b.y; ty < b.y + b.h; ty++) {
      for (let tx = b.x; tx < b.x + b.w; tx++) world.buildingAt[world.idx(tx, ty)] = 0;
    }
    world.buildings.delete(buildingId);
    world.dirty = true;
    return { ok: true, cost: 0 };
  }

  const seg = world.roads.segmentAt(fx, fy);
  if (seg) {
    world.roads.removeSegment(seg.id);
    world.refreshRoads();
    // 道路に面さなくなった建物は取り壊される
    validateLots(world);
    return { ok: true, cost: 0 };
  }

  if (world.zones[i] !== Zone.None) {
    // 建物がある場合は、その敷地全体の区画指定を外す
    const lot = world.lots.get(world.lotAt[i]);
    if (lot) {
      removeLot(world, lot.id);
      for (let ty = lot.y; ty < lot.y + lot.h; ty++) {
        for (let tx = lot.x; tx < lot.x + lot.w; tx++) world.zones[world.idx(tx, ty)] = Zone.None;
      }
    }
    world.zones[i] = Zone.None;
    world.dirty = true;
    return { ok: true, cost: 0 };
  }
  return fail("撤去するものがありません");
}
