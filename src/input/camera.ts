import type { Container } from "pixi.js";

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 3;

/** worldLayer の position / scale を操作するだけの薄いカメラ */
export class Camera {
  constructor(private readonly layer: Container) {}

  get zoom() {
    return this.layer.scale.x;
  }

  centerOn(worldX: number, worldY: number, viewW: number, viewH: number) {
    this.layer.position.set(viewW / 2 - worldX * this.zoom, viewH / 2 - worldY * this.zoom);
  }

  pan(dx: number, dy: number) {
    this.layer.position.x += dx;
    this.layer.position.y += dy;
  }

  /** 画面上の点 (sx, sy) を固定したままズームする */
  zoomAt(sx: number, sy: number, factor: number) {
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, this.zoom * factor));
    const world = this.screenToWorld(sx, sy);
    this.layer.scale.set(next);
    this.layer.position.set(sx - world.x * next, sy - world.y * next);
  }

  /** 画面座標 → ワールド座標(この結果を screenToTile に渡す) */
  screenToWorld(sx: number, sy: number) {
    return {
      x: (sx - this.layer.position.x) / this.zoom,
      y: (sy - this.layer.position.y) / this.zoom,
    };
  }
}
