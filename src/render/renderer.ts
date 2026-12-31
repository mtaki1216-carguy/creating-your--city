import { Application, Container, Graphics } from "pixi.js";
import { World, Zone } from "../sim/world";
import { ZONE_DEFS } from "../sim/buildings";
import { TILE_W, TILE_H, tileToScreen } from "./iso";

const HW = TILE_W / 2;
const HH = TILE_H / 2;

function shade(color: number, f: number) {
  const r = Math.round(((color >> 16) & 0xff) * f);
  const g = Math.round(((color >> 8) & 0xff) * f);
  const b = Math.round((color & 0xff) * f);
  return (r << 16) | (g << 8) | b;
}

export class Renderer {
  readonly app = new Application();
  /** カメラはこのコンテナの position / scale を動かす */
  readonly worldLayer = new Container();
  private readonly tiles = new Graphics();
  private readonly cursor = new Graphics();

  async init(parent: HTMLElement) {
    await this.app.init({
      resizeTo: window,
      background: 0x1b2430,
      antialias: true,
    });
    parent.appendChild(this.app.canvas);
    this.worldLayer.addChild(this.tiles, this.cursor);
    this.app.stage.addChild(this.worldLayer);
  }

  /** world.dirty のときだけ呼ぶ。全タイルを奥から手前へ描き直す。 */
  drawWorld(world: World) {
    const g = this.tiles;
    g.clear();

    // x+y が小さい(奥)ものから順に描く
    for (let sum = 0; sum <= world.w + world.h - 2; sum++) {
      for (let tx = Math.max(0, sum - world.h + 1); tx <= Math.min(sum, world.w - 1); tx++) {
        const ty = sum - tx;
        const i = world.idx(tx, ty);
        const zone = world.zones[i] as Zone;
        const def = ZONE_DEFS[zone];
        const { x, y } = tileToScreen(tx, ty);

        // 地面
        const ground = zone === Zone.Road ? def.color : ZONE_DEFS[Zone.Empty].color;
        this.diamond(g, x, y, 0);
        g.fill(ground).stroke({ width: 1, color: 0x000000, alpha: 0.15 });

        if (zone === Zone.Empty || zone === Zone.Road) continue;

        const h = world.level[i] * def.height;
        if (h === 0) {
          // 未発展の区画は色付きの床として表示
          this.diamond(g, x, y, 0);
          g.fill({ color: def.color, alpha: 0.55 });
          continue;
        }

        // 左面
        g.poly([x - HW, y + HH, x, y + TILE_H, x, y + TILE_H - h, x - HW, y + HH - h]);
        g.fill(shade(def.color, 0.75));
        // 右面
        g.poly([x + HW, y + HH, x, y + TILE_H, x, y + TILE_H - h, x + HW, y + HH - h]);
        g.fill(shade(def.color, 0.55));
        // 上面
        this.diamond(g, x, y, h);
        g.fill(def.color);
      }
    }
  }

  /** マウス下のタイルをハイライト。範囲外なら消す。 */
  setCursor(tx: number, ty: number, visible: boolean) {
    const g = this.cursor;
    g.clear();
    if (!visible) return;
    const { x, y } = tileToScreen(tx, ty);
    this.diamond(g, x, y, 0);
    g.fill({ color: 0xffffff, alpha: 0.25 }).stroke({ width: 2, color: 0xffffff });
  }

  private diamond(g: Graphics, x: number, y: number, lift: number) {
    g.poly([x, y - lift, x + HW, y + HH - lift, x, y + TILE_H - lift, x - HW, y + HH - lift]);
  }
}
