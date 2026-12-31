import { Application, Container, Graphics } from "pixi.js";
import { World, Zone, BLOCKED_COVER } from "../sim/world";
import { Terrain } from "../sim/terrain";
import { ROAD_TYPES } from "../sim/roads";
import { FACILITY_DEFS, ZONE_DEFS } from "../sim/buildings";
import { TILE_W, TILE_H, tileToScreen } from "./iso";

const HW = TILE_W / 2;
const HH = TILE_H / 2;

const COLOR = {
  land: 0x9cc97a,
  landAlt: 0xa4cf82,
  forest: 0x7fb467,
  water: 0x4f9fd6,
  road: 0x62676e,
  roadEdge: 0xe9e3d3,
  sidewalk: 0xddd6c4,
  trunk: 0x7a5230,
  leaf: 0x3f8f45,
  ok: 0x4caf50,
  ng: 0xe24b4a,
};

function shade(color: number, f: number) {
  const r = Math.min(255, Math.round(((color >> 16) & 0xff) * f));
  const g = Math.min(255, Math.round(((color >> 8) & 0xff) * f));
  const b = Math.min(255, Math.round((color & 0xff) * f));
  return (r << 16) | (g << 8) | b;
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

  // ---------- 地面と道路(平らなもの) ----------

  private drawGround(world: World) {
    const g = this.ground;
    g.clear();

    for (let ty = 0; ty < world.h; ty++) {
      for (let tx = 0; tx < world.w; tx++) {
        const i = world.idx(tx, ty);
        const terrain = world.terrain[i] as Terrain;
        let color = (tx + ty) % 2 === 0 ? COLOR.land : COLOR.landAlt;
        if (terrain === Terrain.Water) color = COLOR.water;
        else if (terrain === Terrain.Forest) color = COLOR.forest;
        // 道路に大きく覆われたマスは歩道として描く
        if (terrain !== Terrain.Water && world.roadCover(tx, ty) >= BLOCKED_COVER) color = COLOR.sidewalk;
        this.quad(g, tx, ty, tx + 1, ty + 1);
        g.fill(color);

        const zone = world.zones[i] as Zone;
        if (zone !== Zone.None) {
          this.quad(g, tx, ty, tx + 1, ty + 1);
          g.fill({ color: ZONE_DEFS[zone].color, alpha: 0.45 });
        }
      }
    }

    for (const seg of world.roads.segments.values()) {
      const e = world.roads.endpoints(seg);
      const width = ROAD_TYPES[seg.type].width;
      this.roadPoly(g, e.ax, e.ay, e.bx, e.by, width);
      g.fill(COLOR.roadEdge);
      this.roadPoly(g, e.ax, e.ay, e.bx, e.by, width - 0.16);
      g.fill(COLOR.road);
      const a = tileToScreen(e.ax, e.ay);
      const b = tileToScreen(e.bx, e.by);
      g.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: 1, color: 0xffffff, alpha: 0.7 });
    }
    // 交差点・曲がり角のつなぎ目を埋める
    for (const node of world.roads.nodes.values()) {
      let width = 0;
      for (const seg of world.roads.segments.values()) {
        if (seg.a === node.id || seg.b === node.id) width = Math.max(width, ROAD_TYPES[seg.type].width);
      }
      const p = tileToScreen(node.x, node.y);
      const r = (width - 0.16) / 2;
      g.ellipse(p.x, p.y, r * HW * 1.41, r * HH * 1.41).fill(COLOR.road);
    }
  }

  // ---------- 高さのあるもの(奥から手前へ) ----------

  private drawObjects(world: World) {
    const g = this.objects;
    g.clear();

    type Item = { depth: number; draw: () => void };
    const items: Item[] = [];

    for (let ty = 0; ty < world.h; ty++) {
      for (let tx = 0; tx < world.w; tx++) {
        const i = world.idx(tx, ty);
        if (world.terrain[i] === Terrain.Forest) {
          items.push({ depth: tx + ty + 1, draw: () => this.tree(g, tx + 0.5, ty + 0.5) });
          continue;
        }
        const zone = world.zones[i] as Zone;
        const level = world.level[i];
        if (zone !== Zone.None && level > 0) {
          const def = ZONE_DEFS[zone];
          items.push({
            depth: tx + ty + 1,
            draw: () => this.box(g, tx + 0.12, ty + 0.12, tx + 0.88, ty + 0.88, level * def.height, def.color),
          });
        }
      }
    }

    for (const b of world.buildings.values()) {
      const def = FACILITY_DEFS[b.kind];
      items.push({
        depth: b.x + b.w + b.y + b.h - 1,
        draw: () => this.box(g, b.x + 0.08, b.y + 0.08, b.x + b.w - 0.08, b.y + b.h - 0.08, def.height, def.color),
      });
    }

    items.sort((p, q) => p.depth - q.depth);
    for (const item of items) item.draw();
  }

  // ---------- プレビュー ----------

  setPreview(preview: Preview | null) {
    const g = this.overlay;
    g.clear();
    if (!preview) return;

    if (preview.kind === "tile") {
      this.quad(g, preview.x, preview.y, preview.x + 1, preview.y + 1);
      g.fill({ color: 0xffffff, alpha: 0.25 }).stroke({ width: 2, color: 0xffffff });
      return;
    }
    const color = preview.ok ? COLOR.ok : COLOR.ng;
    if (preview.kind === "rect") {
      this.quad(g, preview.x, preview.y, preview.x + preview.w, preview.y + preview.h);
    } else {
      this.roadPoly(g, preview.ax, preview.ay, preview.bx, preview.by, preview.width);
    }
    g.fill({ color, alpha: 0.4 }).stroke({ width: 2, color });
  }

  // ---------- 図形 ----------

  /** マス座標の矩形を、地面上のひし形として描く */
  private quad(g: Graphics, x0: number, y0: number, x1: number, y1: number, lift = 0) {
    const a = tileToScreen(x0, y0);
    const b = tileToScreen(x1, y0);
    const c = tileToScreen(x1, y1);
    const d = tileToScreen(x0, y1);
    g.poly([a.x, a.y - lift, b.x, b.y - lift, c.x, c.y - lift, d.x, d.y - lift]);
  }

  private roadPoly(g: Graphics, ax: number, ay: number, bx: number, by: number, width: number) {
    const len = Math.hypot(bx - ax, by - ay);
    if (len === 0) return;
    const nx = (-(by - ay) / len) * (width / 2);
    const ny = ((bx - ax) / len) * (width / 2);
    const p = [
      tileToScreen(ax + nx, ay + ny),
      tileToScreen(bx + nx, by + ny),
      tileToScreen(bx - nx, by - ny),
      tileToScreen(ax - nx, ay - ny),
    ];
    g.poly(p.flatMap((q) => [q.x, q.y]));
  }

  /** マス座標の矩形を底面とする箱 */
  private box(g: Graphics, x0: number, y0: number, x1: number, y1: number, height: number, color: number) {
    const b = tileToScreen(x1, y0);
    const c = tileToScreen(x1, y1);
    const d = tileToScreen(x0, y1);
    g.poly([d.x, d.y, c.x, c.y, c.x, c.y - height, d.x, d.y - height]).fill(shade(color, 0.78));
    g.poly([b.x, b.y, c.x, c.y, c.x, c.y - height, b.x, b.y - height]).fill(shade(color, 0.58));
    this.quad(g, x0, y0, x1, y1, height);
    g.fill(color);
  }

  private tree(g: Graphics, x: number, y: number) {
    const p = tileToScreen(x, y);
    g.rect(p.x - 1.5, p.y - 10, 3, 10).fill(COLOR.trunk);
    g.circle(p.x, p.y - 15, 8).fill(COLOR.leaf);
    g.circle(p.x - 2.5, p.y - 17.5, 3.5).fill(shade(COLOR.leaf, 1.35));
  }
}
