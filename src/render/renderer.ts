import { Application, Container, Graphics } from "pixi.js";
import { World, Zone, type Lot } from "../sim/world";
import { isLargeLot } from "../sim/lots";
import { Terrain } from "../sim/terrain";
import { ROAD_TYPES } from "../sim/roads";
import type { Building } from "../sim/buildings";
import { TILE_W, TILE_H, tileToScreen } from "./iso";

const HW = TILE_W / 2;
const HH = TILE_H / 2;

const COLOR = {
  grassA: 0x8fc070,
  grassB: 0xa3cf85,
  forestFloor: 0x76a95d,
  water: 0x4b97cf,
  waterLight: 0x8cc4ea,
  asphalt: 0x565b62,
  sidewalk: 0xd9d3c3,
  lane: 0xf4f1e6,
  trunk: 0x6f4a2b,
  leafDark: 0x2f7a3c,
  leaf: 0x43964a,
  leafLight: 0x6cb866,
  glass: 0x9fd0ea,
  glassDark: 0x5f93b5,
  door: 0x6b4428,
  ok: 0x4caf50,
  ng: 0xe24b4a,
};

const WALLS = [0xf2e6cc, 0xe9dcc0, 0xf5efe2, 0xe3d2b4, 0xd9c7ae];
const ROOFS = [0xb5503a, 0x8f4a36, 0x55708c, 0x6a5d52, 0x7c8a5a];
const APARTMENT_WALLS = [0xd8cdb8, 0xc9b39a, 0xb9bcc0, 0xc98f6c];
const SHOP_ACCENTS = [0xd9534f, 0x2f9e8f, 0xe3a23a, 0x5b6fd6];
const OFFICE_WALLS = [0xc9d3dc, 0xb8c4cf, 0xd6d0c4];
const FACTORY_WALLS = [0xb7b1a3, 0xa9a59c, 0xc2b79f];

/** 色を明るく・暗くする */
function shade(color: number, f: number) {
  const r = Math.min(255, Math.round(((color >> 16) & 0xff) * f));
  const g = Math.min(255, Math.round(((color >> 8) & 0xff) * f));
  const b = Math.min(255, Math.round((color & 0xff) * f));
  return (r << 16) | (g << 8) | b;
}

function mix(a: number, b: number, t: number) {
  const ch = (s: number) => Math.round(((a >> s) & 0xff) * (1 - t) + ((b >> s) & 0xff) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** マス座標から決まる疑似乱数(0〜1)。同じマスはいつも同じ見た目になる。 */
function hash(x: number, y: number, k = 0) {
  let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const pick = <T>(list: T[], x: number, y: number, k: number) => list[Math.floor(hash(x, y, k) * list.length)];

/** マス座標と高さ(px)を画面座標へ */
function P(x: number, y: number, z = 0): [number, number] {
  const p = tileToScreen(x, y);
  return [p.x, p.y - z];
}

/** 建設前のプレビュー表示 */
export type Preview =
  | { kind: "tile"; x: number; y: number }
  | { kind: "rect"; x: number; y: number; w: number; h: number; ok: boolean }
  | { kind: "road"; ax: number; ay: number; bx: number; by: number; width: number; ok: boolean };

export class Renderer {
  readonly app = new Application();
  /** カメラはこのコンテナの position / scale を動かす */
  readonly worldLayer = new Container();
  private readonly ground = new Graphics();
  private readonly objects = new Graphics();
  private readonly overlay = new Graphics();
  /** 描画中の Graphics(図形の関数から参照する) */
  private g = this.ground;

  async init(parent: HTMLElement) {
    await this.app.init({ resizeTo: window, background: 0x1b2430, antialias: true });
    parent.appendChild(this.app.canvas);
    this.worldLayer.addChild(this.ground, this.objects, this.overlay);
    this.app.stage.addChild(this.worldLayer);
  }

  /** world.dirty のときだけ呼ぶ */
  drawWorld(world: World) {
    this.drawGround(world);
    this.drawObjects(world);
  }

  // ====================================================================
  // 地面と道路(平らなもの)
  // ====================================================================

  private drawGround(world: World) {
    const g = (this.g = this.ground);
    g.clear();

    for (let ty = 0; ty < world.h; ty++) {
      for (let tx = 0; tx < world.w; tx++) {
        const i = world.idx(tx, ty);
        const terrain = world.terrain[i] as Terrain;
        let color = mix(COLOR.grassA, COLOR.grassB, hash(tx, ty, 1));
        if (terrain === Terrain.Water) color = mix(COLOR.water, shade(COLOR.water, 0.93), hash(tx, ty, 2));
        else if (terrain === Terrain.Forest) color = mix(COLOR.forestFloor, shade(COLOR.forestFloor, 0.92), hash(tx, ty, 3));
        this.quad(tx, ty, tx + 1, ty + 1);
        g.fill(color);

        if (terrain === Terrain.Water) {
          // さざ波
          for (let k = 0; k < 2; k++) {
            const wx = tx + 0.2 + hash(tx, ty, 10 + k) * 0.5;
            const wy = ty + 0.2 + hash(tx, ty, 20 + k) * 0.6;
            const a = P(wx, wy);
            const b = P(wx + 0.22, wy - 0.22);
            g.moveTo(a[0], a[1]).lineTo(b[0], b[1]).stroke({ width: 1, color: COLOR.waterLight, alpha: 0.45 });
          }
        }

        const zone = world.zones[i] as Zone;
        if (zone !== Zone.None) {
          const tint = zone === Zone.Residential ? 0x58b368 : zone === Zone.Commercial ? 0x3d8fd9 : 0xe0a82e;
          this.quad(tx + 0.04, ty + 0.04, tx + 0.96, ty + 0.96);
          g.fill({ color: tint, alpha: world.lotAt[i] !== 0 ? 0.2 : 0.4 });
        }
      }
    }

    // 道路: 歩道 → 車道 → 車線 の順に重ねる
    const segs = [...world.roads.segments.values()];
    for (const seg of segs) {
      const e = world.roads.endpoints(seg);
      this.roadPoly(e.ax, e.ay, e.bx, e.by, ROAD_TYPES[seg.type].width);
      g.fill(COLOR.sidewalk);
    }
    for (const node of world.roads.nodes.values()) this.nodeDisc(world, node.id, 0, COLOR.sidewalk);
    for (const seg of segs) {
      const e = world.roads.endpoints(seg);
      this.roadPoly(e.ax, e.ay, e.bx, e.by, ROAD_TYPES[seg.type].width - 0.3);
      g.fill(COLOR.asphalt);
    }
    for (const node of world.roads.nodes.values()) this.nodeDisc(world, node.id, 0.3, COLOR.asphalt);
    for (const seg of segs) {
      const e = world.roads.endpoints(seg);
      this.dashedLine(e.ax, e.ay, e.bx, e.by, 0.35, 0.3, COLOR.lane);
    }
  }

  /** 交差点・曲がり角・行き止まりのつなぎ目を丸く埋める */
  private nodeDisc(world: World, nodeId: number, inset: number, color: number) {
    const node = world.roads.nodes.get(nodeId)!;
    let width = 0;
    for (const seg of world.roads.segments.values()) {
      if (seg.a === nodeId || seg.b === nodeId) width = Math.max(width, ROAD_TYPES[seg.type].width);
    }
    const r = (width - inset) / 2;
    const p = P(node.x, node.y);
    // 地面上の円は、画面では横長の楕円になる
    this.g.ellipse(p[0], p[1], r * HW * Math.SQRT2, r * HH * Math.SQRT2).fill(color);
  }

  private dashedLine(ax: number, ay: number, bx: number, by: number, dash: number, gap: number, color: number) {
    const len = Math.hypot(bx - ax, by - ay);
    const ux = (bx - ax) / len;
    const uy = (by - ay) / len;
    for (let t = gap; t + dash < len; t += dash + gap) {
      const a = P(ax + ux * t, ay + uy * t);
      const b = P(ax + ux * (t + dash), ay + uy * (t + dash));
      this.g.moveTo(a[0], a[1]).lineTo(b[0], b[1]).stroke({ width: 1.4, color, alpha: 0.9 });
    }
  }

  // ====================================================================
  // 高さのあるもの(奥から手前へ)
  // ====================================================================

  private drawObjects(world: World) {
    const g = (this.g = this.objects);
    g.clear();

    const items: { depth: number; draw: () => void }[] = [];

    for (let ty = 0; ty < world.h; ty++) {
      for (let tx = 0; tx < world.w; tx++) {
        const i = world.idx(tx, ty);
        if (world.terrain[i] === Terrain.Forest) {
          items.push({ depth: tx + ty + 1, draw: () => this.forestTile(tx, ty) });
        }
      }
    }

    for (const lot of world.lots.values()) {
      items.push({
        depth: lot.x + lot.w + lot.y + lot.h - 1,
        draw: () => {
          if (lot.zone === Zone.Residential) this.residential(lot);
          else if (lot.zone === Zone.Commercial) this.commercial(lot);
          else this.industrial(lot);
        },
      });
    }

    for (const b of world.buildings.values()) {
      items.push({ depth: b.x + b.w + b.y + b.h - 1, draw: () => this.facility(b) });
    }

    items.sort((p, q) => p.depth - q.depth);
    for (const item of items) item.draw();
  }

  // ---------- 住宅 ----------

  private residential(lot: Lot) {
    const { x, y, level } = lot;
    if (!isLargeLot(lot)) {
      // 戸建て: 敷地は1〜2マス。残りは庭
      const wall = pick(WALLS, x, y, 1);
      const roof = pick(ROOFS, x, y, 2);
      const [x0, y0, x1, y1] = [x + 0.2, y + 0.2, x + lot.w - 0.2, y + lot.h - 0.2];
      const wallH = level === 1 ? 9 : 16;
      this.shadow(x0, y0, x1, y1, wallH + 6);
      this.walls(x0, y0, x1, y1, 0, wallH, wall);
      this.door(x1, y0 + (y1 - y0) * 0.35, 0.16, 6.5);
      const rows = level === 1 ? 1 : 2;
      this.windowsY(x0, x1, y1, 2.5, wallH - 2, Math.round((x1 - x0) * 3), rows, COLOR.glass);
      if (level > 1) this.windowsX(x1, y0, y1, 9.5, wallH - 2, Math.round((y1 - y0) * 3), 1, COLOR.glassDark);
      this.hipRoof(x0, y0, x1, y1, wallH, level === 3 ? 9 : 7, roof);
      return;
    }
    // 集合住宅: 間口・奥行きとも2マス以上の敷地にだけ建つ
    const wall = pick(APARTMENT_WALLS, x, y, 3);
    const [x0, y0, x1, y1] = [x + 0.22, y + 0.22, x + lot.w - 0.22, y + lot.h - 0.22];
    const h = 22 + level * 14;
    this.shadow(x0, y0, x1, y1, h);
    this.walls(x0, y0, x1, y1, 0, h, wall);
    const rows = Math.round(h / 7.5);
    this.windowsY(x0, x1, y1, 3, h - 2.5, Math.round((x1 - x0) * 3), rows, COLOR.glass);
    this.windowsX(x1, y0, y1, 3, h - 2.5, Math.round((y1 - y0) * 3), rows, COLOR.glassDark);
    this.door(x1, (y0 + y1) / 2, 0.3, 7);
    this.flatRoof(x0, y0, x1, y1, h, shade(wall, 0.82));
    this.rooftopUnit(x0 + 0.25, y0 + 0.25, h);
  }

  // ---------- 商業 ----------

  private commercial(lot: Lot) {
    const { x, y, level } = lot;
    const accent = pick(SHOP_ACCENTS, x, y, 1);
    if (!isLargeLot(lot)) {
      // 店舗: 大きなガラス面と色付きのひさし。発展すると2階建てになる
      const [x0, y0, x1, y1] = [x + 0.14, y + 0.14, x + lot.w - 0.14, y + lot.h - 0.14];
      const h = level === 1 ? 13 : 21;
      this.shadow(x0, y0, x1, y1, h);
      this.walls(x0, y0, x1, y1, 0, h, 0xece6d8);
      const colsY = Math.round((x1 - x0) * 2.8);
      const colsX = Math.round((y1 - y0) * 2.8);
      this.windowsY(x0, x1, y1, 1.5, 8, colsY, 1, COLOR.glass);
      this.windowsX(x1, y0, y1, 1.5, 8, colsX, 1, COLOR.glassDark);
      this.bandY(x0, x1, y1, 8.5, 11, accent);
      this.bandX(x1, y0, y1, 8.5, 11, shade(accent, 0.75));
      if (level > 1) {
        this.windowsY(x0, x1, y1, 12.5, 19, colsY + 1, 1, COLOR.glass);
        this.windowsX(x1, y0, y1, 12.5, 19, colsX + 1, 1, COLOR.glassDark);
      }
      this.flatRoof(x0, y0, x1, y1, h, 0xbfb8a8);
      return;
    }
    // オフィス: 大型の敷地にだけ建つ。発展するとガラス張りの高層になる
    const tower = level === 3;
    const wall = tower ? 0x7fa9c9 : pick(OFFICE_WALLS, x, y, 2);
    const h = 18 + level * 16 + (tower ? Math.floor(hash(x, y, 3) * 3) * 8 : 0);
    const [x0, y0, x1, y1] = [x + 0.2, y + 0.2, x + lot.w - 0.2, y + lot.h - 0.2];
    this.shadow(x0, y0, x1, y1, h);
    this.walls(x0, y0, x1, y1, 0, h, wall);
    const rows = Math.round(h / 7) - 1;
    const glass = tower ? 0xbfe2f5 : COLOR.glass;
    this.windowsY(x0, x1, y1, 7, h - 2, Math.round((x1 - x0) * 3.2), rows, glass);
    this.windowsX(x1, y0, y1, 7, h - 2, Math.round((y1 - y0) * 3.2), rows, shade(glass, 0.7));
    this.windowsY(x0, x1, y1, 1, 5.5, Math.round((x1 - x0) * 2), 1, COLOR.glass);
    this.bandY(x0, x1, y1, 5.5, 7, accent);
    this.bandX(x1, y0, y1, 5.5, 7, shade(accent, 0.75));
    this.flatRoof(x0, y0, x1, y1, h, shade(wall, 0.8));
    this.rooftopUnit(x0 + 0.25, y0 + 0.25, h);
  }

  // ---------- 工業 ----------

  private industrial(lot: Lot) {
    const { x, y, level } = lot;
    const wall = pick(FACTORY_WALLS, x, y, 1);
    const h = 9 + level * 2;
    const [x0, y0, x1, y1] = [x + 0.12, y + 0.12, x + lot.w - 0.12, y + lot.h - 0.12];
    this.shadow(x0, y0, x1, y1, h + (level > 1 ? 10 : 0));
    this.walls(x0, y0, x1, y1, 0, h, wall);
    // シャッターと高窓
    this.rectX(x1, y0 + 0.12, y0 + 0.44, 0, h * 0.7, 0x7d8388);
    this.windowsY(x0, x1, y1, h * 0.55, h * 0.85, Math.round((x1 - x0) * 5), 1, COLOR.glassDark);
    this.top(x0, y0, x1, y1, h, shade(wall, 0.72));
    // 屋根の棟を1マスごとに
    for (let k = 0; k < lot.h; k++) {
      const ry = y + k + 0.4;
      this.walls(x0 + 0.08, ry, x1 - 0.08, ry + 0.2, h, h + 2.5, shade(wall, 0.9));
      this.top(x0 + 0.08, ry, x1 - 0.08, ry + 0.2, h + 2.5, shade(wall, 0.8));
    }
    const chimneys = level - 1 + (isLargeLot(lot) ? 1 : 0);
    for (let k = 0; k < chimneys; k++) this.chimney(x0 + 0.12 + k * 0.28, y1 - 0.3, 0.14, h, 18 + k * 5);
    if (level >= 3) {
      this.walls(x1 - 0.3, y1 - 0.3, x1 - 0.06, y1 - 0.06, h, h + 6, 0xc9cdd1);
      this.top(x1 - 0.3, y1 - 0.3, x1 - 0.06, y1 - 0.06, h + 6, 0xdfe3e6);
    }
  }

  // ---------- 施設 ----------

  private facility(b: Building) {
    const [x0, y0, x1, y1] = [b.x, b.y, b.x + b.w, b.y + b.h];
    switch (b.kind) {
      case "powerCoal": {
        this.pad(x0, y0, x1, y1, 0x8f8a80);
        const h = 16;
        const [bx0, by0, bx1, by1] = [x0 + 0.12, y0 + 0.12, x1 - 0.12, y1 - 0.12];
        this.shadow(bx0, by0, bx1, by1, 30);
        this.walls(bx0, by0, bx1, by1, 0, h, 0x9c8f84);
        this.windowsY(bx0, bx1, by1, h * 0.5, h * 0.85, Math.max(2, b.w * 3), 1, COLOR.glassDark);
        this.windowsX(bx1, by0, by1, h * 0.5, h * 0.85, Math.max(2, b.h * 3), 1, shade(COLOR.glassDark, 0.8));
        this.top(bx0, by0, bx1, by1, h, 0x6f665e);
        // 面積に応じて煙突を増やす
        const count = Math.max(1, Math.min(6, Math.round((b.w * b.h) / 4)));
        for (let k = 0; k < count; k++) {
          const cx = bx0 + ((k + 0.5) / count) * (bx1 - bx0) - 0.11;
          this.chimney(cx, by0 + (by1 - by0) * 0.35, 0.22, h, 34, true);
        }
        break;
      }
      case "powerWind": {
        this.pad(x0, y0, x1, y1, 0xa9c98d);
        // 2マスおきに風車を立てる
        for (let ty = y0; ty < y1; ty += 2) {
          for (let tx = x0; tx < x1; tx += 2) {
            this.turbine(Math.min(tx + 1, x1 - 0.5), Math.min(ty + 1, y1 - 0.5), hash(tx, ty, 5));
          }
        }
        break;
      }
      case "waterTower": {
        this.pad(x0, y0, x1, y1, 0xb9b3a4);
        this.shadow(x0 + 0.25, y0 + 0.25, x1 - 0.25, y1 - 0.25, 40);
        for (const [lx, ly] of [
          [x0 + 0.3, y0 + 0.3],
          [x1 - 0.3, y0 + 0.3],
          [x0 + 0.3, y1 - 0.3],
          [x1 - 0.3, y1 - 0.3],
        ]) {
          const a = P(lx, ly);
          const c = P(lx, ly, 24);
          this.g.moveTo(a[0], a[1]).lineTo(c[0], c[1]).stroke({ width: 2, color: 0x7b8792 });
        }
        this.walls(x0 + 0.22, y0 + 0.22, x1 - 0.22, y1 - 0.22, 22, 36, 0x8fb6cf);
        this.hipRoof(x0 + 0.22, y0 + 0.22, x1 - 0.22, y1 - 0.22, 36, 5, 0x6f93ab);
        break;
      }
      case "park": {
        this.pad(x0, y0, x1, y1, 0x7dbb62);
        // 小道と植木
        this.quad(x0 + 0.42, y0 + 0.05, x0 + 0.58, y1 - 0.05);
        this.g.fill(0xe2d6b5);
        this.tree(x0 + 0.22, y0 + 0.25, 0.8);
        this.tree(x0 + 0.78, y0 + 0.4, 0.9);
        this.tree(x0 + 0.25, y0 + 0.78, 0.85);
        break;
      }
      case "police": {
        const h = 18;
        const [bx0, by0, bx1, by1] = [x0 + 0.1, y0 + 0.1, x1 - 0.1, y1 - 0.1];
        this.shadow(bx0, by0, bx1, by1, h);
        this.walls(bx0, by0, bx1, by1, 0, h, 0xdfe5ec);
        this.windowsY(bx0, bx1, by1, 2.5, 13, 3, 2, COLOR.glass);
        this.windowsX(bx1, by0, by1, 8, 13, 3, 1, COLOR.glassDark);
        this.door(bx1, (by0 + by1) / 2, 0.2, 7);
        this.bandY(bx0, bx1, by1, 14.5, h, 0x2f55a4);
        this.bandX(bx1, by0, by1, 14.5, h, 0x24437f);
        this.flatRoof(bx0, by0, bx1, by1, h, 0xaab3bd);
        break;
      }
      case "fire": {
        const h = 15;
        const [bx0, by0, bx1, by1] = [x0 + 0.1, y0 + 0.1, x1 - 0.1, y1 - 0.1];
        this.shadow(bx0, by0, bx1, by1, 24);
        this.walls(bx0, by0, bx1, by1, 0, h, 0xc4513f);
        // 車庫のシャッター2枚
        this.rectX(bx1, by0 + 0.08, by0 + 0.36, 0, 10, 0xe6e6e2);
        this.rectX(bx1, by0 + 0.44, by0 + 0.72, 0, 10, 0xe6e6e2);
        this.windowsY(bx0, bx1, by1, 3, 12, 3, 1, COLOR.glass);
        this.flatRoof(bx0, by0, bx1, by1, h, 0x8f8a84);
        // 望楼
        this.walls(bx0 + 0.05, by0 + 0.05, bx0 + 0.3, by0 + 0.3, h, h + 12, 0xb5473a);
        this.top(bx0 + 0.05, by0 + 0.05, bx0 + 0.3, by0 + 0.3, h + 12, 0xe6e6e2);
        break;
      }
    }
  }

  // ====================================================================
  // 部品
  // ====================================================================

  /** マス座標の矩形を、高さ z の水平な面として描く(fill は呼び出し側) */
  private quad(x0: number, y0: number, x1: number, y1: number, z = 0) {
    this.g.poly([...P(x0, y0, z), ...P(x1, y0, z), ...P(x1, y1, z), ...P(x0, y1, z)]);
  }

  private top(x0: number, y0: number, x1: number, y1: number, z: number, color: number) {
    this.quad(x0, y0, x1, y1, z);
    this.g.fill(color);
  }

  /** 手前に見える2面の壁 */
  private walls(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, color: number) {
    this.g.poly([...P(x0, y1, z0), ...P(x1, y1, z0), ...P(x1, y1, z1), ...P(x0, y1, z1)]).fill(color);
    this.g.poly([...P(x1, y0, z0), ...P(x1, y1, z0), ...P(x1, y1, z1), ...P(x1, y0, z1)]).fill(shade(color, 0.74));
  }

  /** 縁のある平らな屋根 */
  private flatRoof(x0: number, y0: number, x1: number, y1: number, z: number, color: number) {
    this.top(x0, y0, x1, y1, z, shade(color, 1.18));
    this.top(x0 + 0.06, y0 + 0.06, x1 - 0.06, y1 - 0.06, z, color);
  }

  /** 四方に傾斜する屋根。細長い建物では、長い辺に沿って棟ができる。 */
  private hipRoof(x0: number, y0: number, x1: number, y1: number, z: number, rise: number, color: number) {
    const e = 0.05;
    const [a, b, c, d] = [x0 - e, y0 - e, x1 + e, y1 + e];
    const sx = c - a;
    const sy = d - b;
    const cx = (a + c) / 2;
    const cy = (b + d) / 2;
    // 棟の両端(正方形なら同じ点になる)
    const r1 = sx >= sy ? P(a + sy / 2, cy, z + rise) : P(cx, b + sx / 2, z + rise);
    const r2 = sx >= sy ? P(c - sy / 2, cy, z + rise) : P(cx, d - sx / 2, z + rise);
    const g = this.g;
    const light = shade(color, 1.15);
    const dark = shade(color, 0.76);
    if (sx >= sy) {
      g.poly([...P(a, b, z), ...P(c, b, z), ...r2, ...r1]).fill(light);
      g.poly([...P(a, b, z), ...P(a, d, z), ...r1]).fill(light);
      g.poly([...P(a, d, z), ...P(c, d, z), ...r2, ...r1]).fill(color);
      g.poly([...P(c, b, z), ...P(c, d, z), ...r2]).fill(dark);
    } else {
      g.poly([...P(a, b, z), ...P(c, b, z), ...r1]).fill(light);
      g.poly([...P(a, b, z), ...P(a, d, z), ...r2, ...r1]).fill(light);
      g.poly([...P(a, d, z), ...P(c, d, z), ...r2]).fill(color);
      g.poly([...P(c, b, z), ...P(c, d, z), ...r2, ...r1]).fill(dark);
    }
  }

  /** 屋上の設備 */
  private rooftopUnit(x: number, y: number, z: number) {
    this.walls(x, y, x + 0.3, y + 0.3, z, z + 4, 0x9aa0a6);
    this.top(x, y, x + 0.3, y + 0.3, z + 4, 0xb4bac0);
  }

  /** y が一定の面(左手前)に窓を並べる */
  private windowsY(x0: number, x1: number, y: number, z0: number, z1: number, cols: number, rows: number, color: number) {
    const cw = (x1 - x0) / cols;
    const rh = (z1 - z0) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const wx0 = x0 + cw * (c + 0.2);
        const wx1 = x0 + cw * (c + 0.8);
        const wz0 = z0 + rh * (r + 0.2);
        const wz1 = z0 + rh * (r + 0.8);
        this.g.poly([...P(wx0, y, wz0), ...P(wx1, y, wz0), ...P(wx1, y, wz1), ...P(wx0, y, wz1)]).fill(color);
      }
    }
  }

  /** x が一定の面(右手前)に窓を並べる */
  private windowsX(x: number, y0: number, y1: number, z0: number, z1: number, cols: number, rows: number, color: number) {
    const cw = (y1 - y0) / cols;
    const rh = (z1 - z0) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        this.rectX(x, y0 + cw * (c + 0.2), y0 + cw * (c + 0.8), z0 + rh * (r + 0.2), z0 + rh * (r + 0.8), color);
      }
    }
  }

  private rectX(x: number, y0: number, y1: number, z0: number, z1: number, color: number) {
    this.g.poly([...P(x, y0, z0), ...P(x, y1, z0), ...P(x, y1, z1), ...P(x, y0, z1)]).fill(color);
  }

  private bandY(x0: number, x1: number, y: number, z0: number, z1: number, color: number) {
    this.g.poly([...P(x0, y, z0), ...P(x1, y, z0), ...P(x1, y, z1), ...P(x0, y, z1)]).fill(color);
  }

  private bandX(x: number, y0: number, y1: number, z0: number, z1: number, color: number) {
    this.rectX(x, y0, y1, z0, z1, color);
  }

  private door(x: number, yMid: number, width: number, height: number) {
    this.rectX(x, yMid - width / 2, yMid + width / 2, 0, height, COLOR.door);
  }

  private chimney(x: number, y: number, size: number, z0: number, height: number, striped = false) {
    const z1 = z0 + height;
    this.walls(x, y, x + size, y + size, z0, z1, 0xb9b2a8);
    if (striped) {
      this.walls(x, y, x + size, y + size, z1 - 9, z1 - 5, 0xc7483c);
    }
    this.top(x, y, x + size, y + size, z1, 0x4a4541);
  }

  /** 地面に落ちる影(右奥から光が当たる想定で、手前左へ伸びる) */
  private shadow(x0: number, _y0: number, x1: number, y1: number, height: number) {
    const s = height / 60;
    this.g.poly([...P(x0, y1), ...P(x1, y1), ...P(x1 - s * 0.2, y1 + s), ...P(x0 - s * 0.2, y1 + s)]);
    this.g.fill({ color: 0x000000, alpha: 0.16 });
  }

  /** 施設の敷地 */
  private pad(x0: number, y0: number, x1: number, y1: number, color: number) {
    this.quad(x0 + 0.03, y0 + 0.03, x1 - 0.03, y1 - 0.03);
    this.g.fill(color);
  }

  private forestTile(tx: number, ty: number) {
    // 1マスに1〜2本。位置と大きさを少しずつ変える
    const n = hash(tx, ty, 6) < 0.45 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const ox = 0.3 + hash(tx, ty, 30 + k) * 0.4 + (n === 2 ? (k ? 0.18 : -0.18) : 0);
      const oy = 0.3 + hash(tx, ty, 40 + k) * 0.4 + (n === 2 ? (k ? 0.15 : -0.15) : 0);
      this.tree(tx + ox, ty + oy, 0.8 + hash(tx, ty, 50 + k) * 0.5);
    }
  }

  private tree(x: number, y: number, scale: number) {
    const g = this.g;
    const [px, py] = P(x, y);
    const r = 7.5 * scale;
    g.ellipse(px - r * 0.3, py + 1, r * 0.95, r * 0.42).fill({ color: 0x000000, alpha: 0.16 });
    g.rect(px - 1.2, py - 8 * scale, 2.4, 8 * scale).fill(COLOR.trunk);
    g.circle(px, py - 12 * scale, r).fill(COLOR.leafDark);
    g.circle(px - r * 0.2, py - 13.5 * scale, r * 0.78).fill(COLOR.leaf);
    g.circle(px - r * 0.38, py - 15.5 * scale, r * 0.4).fill(COLOR.leafLight);
  }

  private turbine(x: number, y: number, phase: number) {
    const g = this.g;
    const base = P(x, y);
    const hub = P(x, y, 44);
    g.ellipse(base[0] - 4, base[1] + 1, 7, 3).fill({ color: 0x000000, alpha: 0.16 });
    g.poly([base[0] - 1.8, base[1], base[0] + 1.8, base[1], hub[0] + 1, hub[1], hub[0] - 1, hub[1]]).fill(0xeef1f4);
    for (let k = 0; k < 3; k++) {
      const a = phase * Math.PI * 2 + (k * Math.PI * 2) / 3;
      g.moveTo(hub[0], hub[1])
        .lineTo(hub[0] + Math.cos(a) * 17, hub[1] + Math.sin(a) * 17)
        .stroke({ width: 2.2, color: 0xffffff });
    }
    g.circle(hub[0], hub[1], 2.2).fill(0xc9d1d9);
  }

  // ====================================================================
  // プレビュー
  // ====================================================================

  setPreview(preview: Preview | null) {
    const g = (this.g = this.overlay);
    g.clear();
    if (!preview) return;

    if (preview.kind === "tile") {
      this.quad(preview.x, preview.y, preview.x + 1, preview.y + 1);
      g.fill({ color: 0xffffff, alpha: 0.25 }).stroke({ width: 2, color: 0xffffff });
      return;
    }
    const color = preview.ok ? COLOR.ok : COLOR.ng;
    if (preview.kind === "rect") {
      this.quad(preview.x, preview.y, preview.x + preview.w, preview.y + preview.h);
    } else {
      this.roadPoly(preview.ax, preview.ay, preview.bx, preview.by, preview.width);
    }
    g.fill({ color, alpha: 0.4 }).stroke({ width: 2, color });
  }

  private roadPoly(ax: number, ay: number, bx: number, by: number, width: number) {
    const len = Math.hypot(bx - ax, by - ay);
    if (len === 0) return;
    const nx = (-(by - ay) / len) * (width / 2);
    const ny = ((bx - ax) / len) * (width / 2);
    this.g.poly([...P(ax + nx, ay + ny), ...P(bx + nx, by + ny), ...P(bx - nx, by - ny), ...P(ax - nx, ay - ny)]);
  }
}
