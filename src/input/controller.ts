import type { World } from "../sim/world";
import type { Renderer, Preview } from "../render/renderer";
import type { Camera } from "./camera";
import type { Tool } from "./tools";
import { screenToWorldTile } from "../render/iso";
import { ROAD_TYPES } from "../sim/roads";
import { FACILITY_DEFS } from "../sim/buildings";
import {
  bulldoze,
  buildRoad,
  checkFacility,
  checkRoad,
  fellForest,
  placeFacility,
  setZone,
  snapPoint,
  type Result,
} from "../sim/actions";

/** マウス操作をツールに応じた建設操作へ変換する */
export class Controller {
  tool: Tool;
  /** 失敗理由などを画面に出すためのコールバック */
  onMessage: (text: string) => void = () => {};

  private dragging = false;
  private panning = false;
  private lastX = 0;
  private lastY = 0;
  /** ドラッグ開始位置(マス座標、小数) */
  private startX = 0;
  private startY = 0;
  private lastPaintKey = "";

  constructor(
    private readonly world: World,
    private readonly renderer: Renderer,
    private readonly camera: Camera,
    initialTool: Tool,
  ) {
    this.tool = initialTool;
    const canvas = renderer.app.canvas;
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener("pointerdown", (e) => this.onDown(e));
    canvas.addEventListener("pointermove", (e) => this.onMove(e));
    canvas.addEventListener("pointerup", (e) => this.onUp(e));
    canvas.addEventListener("pointercancel", () => this.cancel());
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        camera.zoomAt(e.clientX - rect.left, e.clientY - rect.top, e.deltaY < 0 ? 1.1 : 1 / 1.1);
      },
      { passive: false },
    );
  }

  /** マウス位置をマス座標(小数)に変換する */
  private pos(e: PointerEvent) {
    const rect = this.renderer.app.canvas.getBoundingClientRect();
    const w = this.camera.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    return screenToWorldTile(w.x, w.y);
  }

  private report(result: Result) {
    if (!result.ok) this.onMessage(result.reason);
  }

  private onDown(e: PointerEvent) {
    this.renderer.app.canvas.setPointerCapture(e.pointerId);
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    if (e.button !== 0) {
      this.panning = true; // 右ボタン / 中ボタンでパン
      return;
    }
    const p = this.pos(e);
    this.dragging = true;
    this.startX = p.x;
    this.startY = p.y;
    this.lastPaintKey = "";
    this.paint(p.x, p.y);
    this.renderer.setPreview(this.preview(p.x, p.y));
  }

  private onMove(e: PointerEvent) {
    if (this.panning) {
      this.camera.pan(e.clientX - this.lastX, e.clientY - this.lastY);
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      return;
    }
    const p = this.pos(e);
    if (this.dragging) this.paint(p.x, p.y);
    this.renderer.setPreview(this.preview(p.x, p.y));
  }

  private onUp(e: PointerEvent) {
    if (this.panning) {
      this.panning = false;
      return;
    }
    if (!this.dragging) return;
    const p = this.pos(e);
    const tool = this.tool;
    // 施設の範囲はドラッグ中の状態から求めるので、dragging を戻す前に計算する
    const rect = this.facilityRect(p.x, p.y);
    this.dragging = false;

    if (tool.kind === "road") {
      const a = snapPoint(this.startX, this.startY);
      const b = snapPoint(p.x, p.y);
      if (a.x !== b.x || a.y !== b.y) this.report(buildRoad(this.world, a.x, a.y, b.x, b.y, tool.road));
    } else if (tool.kind === "facility") {
      this.report(placeFacility(this.world, tool.facility, rect.x, rect.y, rect.w, rect.h));
    }
    this.renderer.setPreview(this.preview(p.x, p.y));
  }

  private cancel() {
    this.dragging = false;
    this.panning = false;
    this.renderer.setPreview(null);
  }

  /** ドラッグ中に1マスずつ適用するツール(区画・伐採・撤去) */
  private paint(fx: number, fy: number) {
    const tool = this.tool;
    const x = Math.floor(fx);
    const y = Math.floor(fy);
    const key = `${x},${y}`;
    if (key === this.lastPaintKey) return;
    this.lastPaintKey = key;
    if (!this.world.inBounds(x, y)) return;

    // ドラッグで塗る操作は、失敗しても1マスごとに通知しない
    if (tool.kind === "zone") setZone(this.world, x, y, tool.zone);
    else if (tool.kind === "fell") fellForest(this.world, x, y);
    else if (tool.kind === "bulldoze") bulldoze(this.world, fx, fy);
  }

  /** 施設を置く範囲。サイズ可変の施設はドラッグした矩形(最大サイズまで)。 */
  private facilityRect(fx: number, fy: number) {
    const tool = this.tool;
    const x = Math.floor(fx);
    const y = Math.floor(fy);
    if (tool.kind !== "facility" || !this.dragging || !FACILITY_DEFS[tool.facility].resizable) {
      return { x, y, w: 1, h: 1 };
    }
    const max = FACILITY_DEFS[tool.facility].maxSize;
    const sx = Math.floor(this.startX);
    const sy = Math.floor(this.startY);
    const w = Math.min(max, Math.abs(x - sx) + 1);
    const h = Math.min(max, Math.abs(y - sy) + 1);
    return { x: x >= sx ? sx : sx - w + 1, y: y >= sy ? sy : sy - h + 1, w, h };
  }

  private preview(fx: number, fy: number): Preview | null {
    const tool = this.tool;
    const x = Math.floor(fx);
    const y = Math.floor(fy);

    if (tool.kind === "road") {
      const width = ROAD_TYPES[tool.road].width;
      const b = snapPoint(fx, fy);
      if (!this.dragging) {
        // 引き始める位置を小さく示す
        return { kind: "road", ax: b.x - 0.25, ay: b.y, bx: b.x + 0.25, by: b.y, width: 0.5, ok: true };
      }
      const a = snapPoint(this.startX, this.startY);
      if (a.x === b.x && a.y === b.y) return null;
      const ok = checkRoad(this.world, a.x, a.y, b.x, b.y, tool.road).ok;
      return { kind: "road", ax: a.x, ay: a.y, bx: b.x, by: b.y, width, ok };
    }

    if (tool.kind === "facility") {
      const r = this.facilityRect(fx, fy);
      const ok = checkFacility(this.world, tool.facility, r.x, r.y, r.w, r.h).ok;
      return { kind: "rect", ...r, ok };
    }

    return this.world.inBounds(x, y) ? { kind: "tile", x, y } : null;
  }
}
