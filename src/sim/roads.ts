/** 道路網。道路は連続座標(マス単位)上の線分で、ノードと線分のグラフとして持つ。 */

export type RoadTypeId =
  | "lane0"
  | "two1"
  | "two2"
  | "two3"
  | "two4"
  | "one1"
  | "one2"
  | "one3"
  | "one4";

export interface RoadTypeDef {
  name: string;
  /** 線分の向き(a→b)に進む車線数 */
  lanesForward: number;
  /** 逆向きの車線数。一方通行は0 */
  lanesBackward: number;
  /** 幅(マスの一辺を1とする) */
  width: number;
  costPerTile: number;
  /** 1か月あたり、長さ1マスあたりの維持費 */
  upkeepPerTile: number;
}

/** 幅は「1マス分に2車線まで」のルールで決まる */
export const ROAD_TYPES: Record<RoadTypeId, RoadTypeDef> = {
  lane0: { name: "細道", lanesForward: 0.5, lanesBackward: 0.5, width: 1, costPerTile: 6, upkeepPerTile: 0.5 },
  two1: { name: "片側1車線", lanesForward: 1, lanesBackward: 1, width: 1, costPerTile: 10, upkeepPerTile: 1 },
  two2: { name: "片側2車線", lanesForward: 2, lanesBackward: 2, width: 2, costPerTile: 22, upkeepPerTile: 2 },
  two3: { name: "片側3車線", lanesForward: 3, lanesBackward: 3, width: 3, costPerTile: 36, upkeepPerTile: 3 },
  two4: { name: "片側4車線", lanesForward: 4, lanesBackward: 4, width: 4, costPerTile: 52, upkeepPerTile: 4 },
  one1: { name: "一方通行1車線", lanesForward: 1, lanesBackward: 0, width: 1, costPerTile: 8, upkeepPerTile: 0.8 },
  one2: { name: "一方通行2車線", lanesForward: 2, lanesBackward: 0, width: 1, costPerTile: 12, upkeepPerTile: 1.2 },
  one3: { name: "一方通行3車線", lanesForward: 3, lanesBackward: 0, width: 2, costPerTile: 20, upkeepPerTile: 2 },
  one4: { name: "一方通行4車線", lanesForward: 4, lanesBackward: 0, width: 2, costPerTile: 26, upkeepPerTile: 2.4 },
};

/** 高さの層: -1 地下、0 地上、1 高架 */
export type RoadLayer = -1 | 0 | 1;

export interface RoadNode {
  id: number;
  x: number;
  y: number;
}

export interface RoadSegment {
  id: number;
  a: number; // 始点ノードID
  b: number; // 終点ノードID
  type: RoadTypeId;
  layer: RoadLayer;
}

export interface RoadData {
  nodes: RoadNode[];
  segments: RoadSegment[];
  nextId: number;
}

/** 1マスを SUB×SUB 点でサンプリングして、道路に覆われる割合を求める */
export const SUB = 4;
export const SUB_TOTAL = SUB * SUB;

function popcount16(v: number): number {
  let n = 0;
  while (v) {
    v &= v - 1;
    n++;
  }
  return n;
}

/** 点から線分までの距離と、最も近い位置(0〜1) */
export function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return { dist: Math.hypot(px - (ax + dx * t), py - (ay + dy * t)), t };
}

/**
 * 線分(幅つき)が覆うサンプル点を mask に書き込む。
 * mask は1マスにつき16ビット(4×4のサンプル点)。
 */
export function rasterizeSegment(
  mask: Uint16Array,
  w: number,
  h: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  width: number,
) {
  const half = width / 2;
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len === 0) return;
  const ux = dx / len;
  const uy = dy / len;

  const minX = Math.max(0, Math.floor(Math.min(ax, bx) - half));
  const maxX = Math.min(w - 1, Math.floor(Math.max(ax, bx) + half));
  const minY = Math.max(0, Math.floor(Math.min(ay, by) - half));
  const maxY = Math.min(h - 1, Math.floor(Math.max(ay, by) + half));

  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) {
      let bits = 0;
      for (let sy = 0; sy < SUB; sy++) {
        for (let sx = 0; sx < SUB; sx++) {
          const px = tx + (sx + 0.5) / SUB - ax;
          const py = ty + (sy + 0.5) / SUB - ay;
          const along = px * ux + py * uy;
          const across = Math.abs(py * ux - px * uy);
          if (along >= 0 && along <= len && across <= half) bits |= 1 << (sy * SUB + sx);
        }
      }
      if (bits) mask[ty * w + tx] |= bits;
    }
  }
}

/** mask の値から、そのマスが道路に覆われる割合(0〜1)を返す */
export function coverOf(maskValue: number): number {
  return popcount16(maskValue) / SUB_TOTAL;
}

export class RoadNetwork {
  readonly nodes = new Map<number, RoadNode>();
  readonly segments = new Map<number, RoadSegment>();
  private nextId = 1;

  findNodeAt(x: number, y: number): RoadNode | undefined {
    for (const n of this.nodes.values()) {
      if (Math.abs(n.x - x) < 1e-6 && Math.abs(n.y - y) < 1e-6) return n;
    }
    return undefined;
  }

  private nodeAt(x: number, y: number): RoadNode {
    const found = this.findNodeAt(x, y);
    if (found) return found;
    const node = { id: this.nextId++, x, y };
    this.nodes.set(node.id, node);
    return node;
  }

  /** 線分を追加する。端点が既存ノードと同じ座標なら、そのノードにつながる。 */
  addSegment(ax: number, ay: number, bx: number, by: number, type: RoadTypeId, layer: RoadLayer = 0) {
    const a = this.nodeAt(ax, ay);
    const b = this.nodeAt(bx, by);
    const seg: RoadSegment = { id: this.nextId++, a: a.id, b: b.id, type, layer };
    this.segments.set(seg.id, seg);
    return seg;
  }

  removeSegment(id: number) {
    const seg = this.segments.get(id);
    if (!seg) return;
    this.segments.delete(id);
    // どの線分にもつながらなくなったノードを消す
    for (const nodeId of [seg.a, seg.b]) {
      let used = false;
      for (const s of this.segments.values()) {
        if (s.a === nodeId || s.b === nodeId) {
          used = true;
          break;
        }
      }
      if (!used) this.nodes.delete(nodeId);
    }
  }

  endpoints(seg: RoadSegment) {
    const a = this.nodes.get(seg.a)!;
    const b = this.nodes.get(seg.b)!;
    return { ax: a.x, ay: a.y, bx: b.x, by: b.y };
  }

  length(seg: RoadSegment): number {
    const e = this.endpoints(seg);
    return Math.hypot(e.bx - e.ax, e.by - e.ay);
  }

  /** 点に最も近い線分(道路の幅の内側にあるものだけ) */
  segmentAt(x: number, y: number): RoadSegment | undefined {
    let best: RoadSegment | undefined;
    let bestDist = Infinity;
    for (const seg of this.segments.values()) {
      const e = this.endpoints(seg);
      const { dist } = distToSegment(x, y, e.ax, e.ay, e.bx, e.by);
      if (dist <= ROAD_TYPES[seg.type].width / 2 && dist < bestDist) {
        best = seg;
        bestDist = dist;
      }
    }
    return best;
  }

  /** 地上の道路が各マスを覆う範囲を計算する */
  rasterize(w: number, h: number): Uint16Array {
    const mask = new Uint16Array(w * h);
    for (const seg of this.segments.values()) {
      if (seg.layer !== 0) continue;
      const e = this.endpoints(seg);
      rasterizeSegment(mask, w, h, e.ax, e.ay, e.bx, e.by, ROAD_TYPES[seg.type].width);
    }
    return mask;
  }

  toData(): RoadData {
    return {
      nodes: [...this.nodes.values()].map((n) => ({ ...n })),
      segments: [...this.segments.values()].map((s) => ({ ...s })),
      nextId: this.nextId,
    };
  }

  static fromData(data: RoadData): RoadNetwork {
    const net = new RoadNetwork();
    for (const n of data.nodes) net.nodes.set(n.id, { ...n });
    for (const s of data.segments) net.segments.set(s.id, { ...s });
    net.nextId = data.nextId;
    return net;
  }
}
