export const TILE_W = 64;
export const TILE_H = 32;

/** タイル座標 → ワールド座標(ひし形の上の頂点) */
export function tileToScreen(tx: number, ty: number) {
  return {
    x: (tx - ty) * (TILE_W / 2),
    y: (tx + ty) * (TILE_H / 2),
  };
}

/** ワールド座標 → タイル座標(カメラ変換を戻した後の座標を渡す) */
export function screenToTile(sx: number, sy: number) {
  const a = sx / (TILE_W / 2);
  const b = sy / (TILE_H / 2);
  return {
    tx: Math.floor((a + b) / 2),
    ty: Math.floor((b - a) / 2),
  };
}

/** ワールド座標 → マス座標(小数のまま。道路など連続座標で扱うもの用) */
export function screenToWorldTile(sx: number, sy: number) {
  const a = sx / (TILE_W / 2);
  const b = sy / (TILE_H / 2);
  return { x: (a + b) / 2, y: (b - a) / 2 };
}
