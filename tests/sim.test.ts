import { describe, expect, it } from "vitest";
import { Rng } from "../src/sim/rng";
import { dateOf, isMonthStart } from "../src/sim/calendar";
import { Terrain, generateTerrain } from "../src/sim/terrain";
import { RoadNetwork, coverOf, rasterizeSegment } from "../src/sim/roads";
import { World, Zone } from "../src/sim/world";
import { bulldoze, buildRoad, checkRoad, fellForest, placeFacility, setZone } from "../src/sim/actions";
import { tick } from "../src/sim/tick";
import { isLargeLot, lotHasRoadAccess, trySpawnLot } from "../src/sim/lots";

/** 地形の影響を受けないよう、全面が平地のワールドを作る */
function flatWorld(size = 16) {
  return new World(size, size, 1, new Uint8Array(size * size));
}

describe("Rng", () => {
  it("同じシードなら同じ列になる", () => {
    const a = new Rng(42);
    const b = new Rng(42);
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });

  it("state を引き継ぐと続きから再現できる", () => {
    const a = new Rng(7);
    for (let i = 0; i < 10; i++) a.next();
    const b = new Rng(0);
    b.state = a.state;
    expect(b.next()).toBe(a.next());
  });

  it("0以上1未満を返す", () => {
    const r = new Rng(1);
    for (let i = 0; i < 1000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe("calendar", () => {
  it("0日目は1年1月1日", () => {
    expect(dateOf(0)).toEqual({ year: 1, month: 1, day: 1 });
  });
  it("30日で翌月、360日で翌年", () => {
    expect(dateOf(29)).toEqual({ year: 1, month: 1, day: 30 });
    expect(dateOf(30)).toEqual({ year: 1, month: 2, day: 1 });
    expect(dateOf(360)).toEqual({ year: 2, month: 1, day: 1 });
  });
  it("月初の判定", () => {
    expect(isMonthStart(30)).toBe(true);
    expect(isMonthStart(31)).toBe(false);
  });
});

describe("terrain", () => {
  it("同じシードなら同じ地形", () => {
    expect(generateTerrain(64, 64, 123)).toEqual(generateTerrain(64, 64, 123));
  });
  it("シードが違えば違う地形", () => {
    expect(generateTerrain(64, 64, 1)).not.toEqual(generateTerrain(64, 64, 2));
  });
  it("川が上端から下端まで続き、平地が十分に残る", () => {
    const w = 64;
    const t = generateTerrain(w, w, 99);
    for (let y = 0; y < w; y++) {
      expect(t.subarray(y * w, (y + 1) * w).includes(Terrain.Water)).toBe(true);
    }
    const land = t.filter((v) => v === Terrain.Land).length;
    expect(land / t.length).toBeGreaterThan(0.4);
  });
});

describe("roads", () => {
  it("縦横の道路は通るマスを完全に覆う", () => {
    const mask = new Uint16Array(8 * 8);
    rasterizeSegment(mask, 8, 8, 1, 3.5, 6, 3.5, 1);
    expect(coverOf(mask[3 * 8 + 2])).toBe(1);
    expect(coverOf(mask[2 * 8 + 2])).toBe(0);
    expect(coverOf(mask[3 * 8 + 0])).toBe(0);
  });

  it("斜めの道路は部分的に覆われたマスを作る", () => {
    const mask = new Uint16Array(10 * 10);
    rasterizeSegment(mask, 10, 10, 2, 7, 8, 3, 1);
    const covers = [...mask].map(coverOf);
    expect(covers.some((c) => c > 0 && c < 0.5)).toBe(true);
    expect(covers.some((c) => c >= 0.5)).toBe(true);
    // 覆われた面積の合計は、道路の面積(長さ×幅)にほぼ等しい
    const area = covers.reduce((s, c) => s + c, 0);
    expect(area).toBeGreaterThan(Math.hypot(6, 4) * 0.9);
    expect(area).toBeLessThan(Math.hypot(6, 4) * 1.1);
  });

  it("同じ座標の端点は同じノードになる", () => {
    const net = new RoadNetwork();
    net.addSegment(0, 0, 4, 0, "two1");
    net.addSegment(4, 0, 4, 5, "two1");
    expect(net.nodes.size).toBe(3);
    expect(net.segments.size).toBe(2);
  });

  it("線分を消すと、使われなくなったノードも消える", () => {
    const net = new RoadNetwork();
    const a = net.addSegment(0, 0, 4, 0, "two1");
    net.addSegment(4, 0, 4, 5, "two1");
    net.removeSegment(a.id);
    expect(net.nodes.size).toBe(2);
  });

  it("保存用データから復元できる", () => {
    const net = new RoadNetwork();
    net.addSegment(0, 0, 4, 3, "one2");
    const copy = RoadNetwork.fromData(JSON.parse(JSON.stringify(net.toData())));
    expect(copy.toData()).toEqual(net.toData());
    // 復元後に追加してもIDが重複しない
    const added = copy.addSegment(4, 3, 8, 3, "two1");
    expect(net.segments.has(added.id)).toBe(false);
  });
});

describe("actions", () => {
  it("道路を引くと費用が引かれ、沿道が道路に面する", () => {
    const world = flatWorld();
    const before = world.money;
    const r = buildRoad(world, 2, 5.5, 12, 5.5, "two1");
    expect(r.ok).toBe(true);
    expect(world.money).toBe(before - 100);
    expect(world.hasRoadAccess(5, 4)).toBe(true);
    expect(world.hasRoadAccess(5, 2)).toBe(false);
    expect(world.isBuildable(5, 5)).toBe(false);
    expect(world.isBuildable(5, 4)).toBe(true);
  });

  it("短すぎる道路・資金不足の道路は引けない", () => {
    const world = flatWorld();
    expect(checkRoad(world, 2, 2, 3, 2, "two1").ok).toBe(false);
    world.money = 5;
    expect(checkRoad(world, 2, 2, 12, 2, "two1").ok).toBe(false);
  });

  it("施設の上には道路を引けない", () => {
    const world = flatWorld();
    expect(placeFacility(world, "park", 6, 5, 1, 1).ok).toBe(true);
    expect(buildRoad(world, 2, 5.5, 12, 5.5, "two1").ok).toBe(false);
    expect(world.roads.segments.size).toBe(0);
  });

  it("道路の下の森は伐採され、川の上は橋として割高になる", () => {
    const terrain = new Uint8Array(16 * 16);
    terrain[5 * 16 + 6] = Terrain.Forest;
    const forest = new World(16, 16, 1, terrain);
    buildRoad(forest, 2, 5.5, 12, 5.5, "two1");
    expect(forest.terrainAt(6, 5)).toBe(Terrain.Land);

    const water = new Uint8Array(16 * 16);
    water[5 * 16 + 6] = Terrain.Water;
    const river = new World(16, 16, 1, water);
    const plain = checkRoad(flatWorld(), 2, 5.5, 12, 5.5, "two1");
    const bridge = checkRoad(river, 2, 5.5, 12, 5.5, "two1");
    expect(plain.ok && bridge.ok && bridge.cost > plain.cost).toBe(true);
  });

  it("区画は道路から4マス以内にだけ指定できる", () => {
    const world = flatWorld();
    // 道路がないうちは指定できない
    expect(setZone(world, 5, 4, Zone.Residential).ok).toBe(false);
    buildRoad(world, 2, 5.5, 12, 5.5, "two1");
    expect(setZone(world, 5, 4, Zone.Residential).ok).toBe(true);
    expect(setZone(world, 5, 1, Zone.Residential).ok).toBe(true); // 4マス目
    expect(setZone(world, 5, 0, Zone.Residential).ok).toBe(false); // 5マス目
    // 道路に覆われたマスには指定できない
    expect(setZone(world, 5, 5, Zone.Residential).ok).toBe(false);
  });

  it("新しい道路に半分以上覆われたマスは区画指定が外れる", () => {
    const world = flatWorld();
    buildRoad(world, 2, 5.5, 12, 5.5, "two1");
    setZone(world, 5, 3, Zone.Residential);
    setZone(world, 5, 4, Zone.Residential);
    buildRoad(world, 2, 3.5, 12, 3.5, "two1");
    expect(world.zoneAt(5, 3)).toBe(Zone.None);
    expect(world.zoneAt(5, 4)).toBe(Zone.Residential);
  });

  it("発電所は最大10×10。範囲のマスをすべて占有する", () => {
    const world = flatWorld(32);
    world.money = 1e9;
    expect(placeFacility(world, "powerCoal", 1, 1, 11, 3).ok).toBe(false);
    expect(placeFacility(world, "powerCoal", 1, 1, 10, 10).ok).toBe(true);
    expect(world.buildingAt[world.idx(10, 10)]).not.toBe(0);
    expect(world.buildingAt[world.idx(11, 10)]).toBe(0);
    // 重ねては建てられない
    expect(placeFacility(world, "park", 5, 5, 1, 1).ok).toBe(false);
    // サイズ固定の施設は1×1のみ
    expect(placeFacility(world, "park", 20, 20, 2, 2).ok).toBe(false);
  });

  it("撤去は施設を丸ごと消す。資金がマイナスでも実行できる", () => {
    const world = flatWorld(32);
    world.money = 1e9;
    placeFacility(world, "powerCoal", 1, 1, 4, 3);
    world.money = -500;
    expect(bulldoze(world, 3.5, 2.5).ok).toBe(true);
    expect(world.buildings.size).toBe(0);
    expect(world.buildingAt.every((v) => v === 0)).toBe(true);
  });

  it("撤去は道路の線分も消せる", () => {
    const world = flatWorld();
    buildRoad(world, 2, 5.5, 12, 5.5, "two1");
    expect(bulldoze(world, 7.2, 5.4).ok).toBe(true);
    expect(world.roads.segments.size).toBe(0);
    expect(world.hasRoadAccess(5, 4)).toBe(false);
  });

  it("伐採は森だけに使える", () => {
    const terrain = new Uint8Array(16 * 16);
    terrain[0] = Terrain.Forest;
    const world = new World(16, 16, 1, terrain);
    expect(fellForest(world, 0, 0).ok).toBe(true);
    expect(fellForest(world, 0, 0).ok).toBe(false);
  });
});

/** 横向きの道路と、その上側4マス分の住宅区画を用意する */
function zonedWorld(zone: Exclude<Zone, 0> = Zone.Residential) {
  const world = flatWorld(24);
  world.money = 1e9;
  buildRoad(world, 1, 10.5, 23, 10.5, "two1");
  for (let y = 6; y <= 9; y++) for (let x = 2; x < 22; x++) setZone(world, x, y, zone);
  return world;
}

describe("lots", () => {
  it("道路に面していないマスからは敷地を作れない", () => {
    const world = zonedWorld();
    expect(trySpawnLot(world, 5, 7)).toBeUndefined();
    expect(trySpawnLot(world, 5, 9)).toBeDefined();
  });

  it("すべての建物が道路に面し、敷地は重ならない", () => {
    const world = zonedWorld();
    for (let i = 0; i < 400; i++) tick(world);
    expect(world.lots.size).toBeGreaterThan(5);
    const seen = new Set<number>();
    for (const lot of world.lots.values()) {
      expect(lotHasRoadAccess(world, lot)).toBe(true);
      // この配置では道路は下側にあるので、敷地の最下段が道路に接する
      expect(lot.y + lot.h - 1).toBe(9);
      for (let y = lot.y; y < lot.y + lot.h; y++) {
        for (let x = lot.x; x < lot.x + lot.w; x++) {
          const i = world.idx(x, y);
          expect(seen.has(i)).toBe(false);
          seen.add(i);
          expect(world.lotAt[i]).toBe(lot.id);
          expect(world.zoneAt(x, y)).toBe(lot.zone);
        }
      }
    }
  });

  it("集合住宅(大型の敷地)は戸建てより広く、人口も多い", () => {
    const world = zonedWorld();
    for (let i = 0; i < 400; i++) tick(world);
    const lots = [...world.lots.values()];
    const large = lots.filter(isLargeLot);
    const small = lots.filter((l) => !isLargeLot(l));
    expect(large.length).toBeGreaterThan(0);
    expect(small.length).toBeGreaterThan(0);
    for (const l of large) expect(l.w * l.h).toBeGreaterThanOrEqual(4);
    for (const l of small) expect(l.w * l.h).toBeLessThanOrEqual(2);
  });

  it("道路を撤去すると、面していた建物は取り壊される", () => {
    const world = zonedWorld();
    for (let i = 0; i < 200; i++) tick(world);
    expect(world.lots.size).toBeGreaterThan(0);
    bulldoze(world, 10, 10.5);
    expect(world.lots.size).toBe(0);
    expect(world.lotAt.every((v) => v === 0)).toBe(true);
  });

  it("建物のある場所には道路も施設も置けない。撤去すると敷地ごと区画が外れる", () => {
    const world = zonedWorld();
    const lot = trySpawnLot(world, 5, 9)!;
    expect(buildRoad(world, 5.5, 2, 5.5, 9.5, "two1").ok).toBe(false);
    expect(placeFacility(world, "park", lot.x, lot.y, 1, 1).ok).toBe(false);
    expect(bulldoze(world, lot.x + 0.5, lot.y + 0.5).ok).toBe(true);
    expect(world.lots.size).toBe(0);
    expect(world.zoneAt(lot.x, lot.y)).toBe(Zone.None);
  });

  it("区画を塗り替えると、元の建物は取り壊される", () => {
    const world = zonedWorld();
    const lot = trySpawnLot(world, 5, 9)!;
    expect(setZone(world, lot.x, lot.y, Zone.Commercial).ok).toBe(true);
    expect(world.lots.has(lot.id)).toBe(false);
  });
});

describe("tick", () => {
  it("道路に面した住宅が建って人口が増え、月初に税収が入る", () => {
    const world = flatWorld();
    buildRoad(world, 2, 5.5, 12, 5.5, "two1");
    for (let x = 3; x < 11; x++) setZone(world, x, 4, Zone.Residential);
    const money = world.money;
    for (let i = 0; i < 240; i++) tick(world);
    expect(world.day).toBe(240);
    expect(world.lots.size).toBeGreaterThan(0);
    expect(world.population).toBeGreaterThan(0);
    expect(world.lastIncome).toBeGreaterThan(0);
    expect(world.lastExpense).toBeGreaterThan(0);
    expect(world.money).not.toBe(money);
  });

  it("同じシードと同じ操作なら同じ結果になる", () => {
    const run = () => {
      const world = new World(32, 32, 555);
      buildRoad(world, 2, 5.5, 20, 9.5, "two1");
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) setZone(world, x, y, Zone.Residential);
      for (let i = 0; i < 200; i++) tick(world);
      return { money: world.money, pop: world.population, lots: [...world.lots.values()] };
    };
    const a = run();
    expect(a.lots.length).toBeGreaterThan(0);
    expect(run()).toEqual(a);
  });
});
