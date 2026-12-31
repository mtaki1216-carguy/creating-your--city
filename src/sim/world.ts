export const Zone = {
  Empty: 0,
  Road: 1,
  Residential: 2,
  Commercial: 3,
  Industrial: 4,
} as const;
export type Zone = (typeof Zone)[keyof typeof Zone];

export class World {
  readonly zones: Uint8Array;
  readonly level: Uint8Array; // 建物の発展度 0〜3
  money = 20000;
  population = 0;
  /** 描画側が再描画すべきかを知るためのフラグ */
  dirty = true;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.zones = new Uint8Array(w * h);
    this.level = new Uint8Array(w * h);
  }

  idx(x: number, y: number) {
    return y * this.w + x;
  }

  inBounds(x: number, y: number) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  get(x: number, y: number): Zone {
    return this.zones[this.idx(x, y)] as Zone;
  }

  /** 道路に隣接しているか(4方向) */
  hasRoadAccess(x: number, y: number) {
    const n = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    return n.some(
      ([dx, dy]) =>
        this.inBounds(x + dx, y + dy) && this.get(x + dx, y + dy) === Zone.Road,
    );
  }
}
