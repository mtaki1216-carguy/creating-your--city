import { World, Zone } from "./sim/world";
import { tick } from "./sim/tick";
import { ZONE_DEFS } from "./sim/buildings";
import { Renderer } from "./render/renderer";
import { screenToTile, tileToScreen } from "./render/iso";
import { Camera } from "./input/camera";
import { TOOL_KEYS, applyTool } from "./input/tools";

const MAP_SIZE = 32;
const TICK_MS = 500; // シミュレーションは1秒に2回

async function main() {
  const world = new World(MAP_SIZE, MAP_SIZE);
  const renderer = new Renderer();
  await renderer.init(document.getElementById("app")!);

  const camera = new Camera(renderer.worldLayer);
  const canvas = renderer.app.canvas;
  const hud = document.getElementById("hud")!;

  // マップ中央を画面中央に
  const center = tileToScreen(MAP_SIZE / 2, MAP_SIZE / 2);
  camera.centerOn(center.x, center.y, window.innerWidth, window.innerHeight);

  let tool: Zone = Zone.Road;
  let painting = false;
  let panning = false;
  let lastX = 0;
  let lastY = 0;

  const tileAt = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    const w = camera.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    return screenToTile(w.x, w.y);
  };

  // --- 入力 ---
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    lastX = e.clientX;
    lastY = e.clientY;
    if (e.button === 0) {
      painting = true;
      const { tx, ty } = tileAt(e);
      applyTool(world, tool, tx, ty);
    } else {
      panning = true; // 右ボタン / 中ボタンでパン
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    if (panning) {
      camera.pan(e.clientX - lastX, e.clientY - lastY);
      lastX = e.clientX;
      lastY = e.clientY;
    }
    const { tx, ty } = tileAt(e);
    renderer.setCursor(tx, ty, world.inBounds(tx, ty));
    if (painting) applyTool(world, tool, tx, ty);
  });

  const stop = () => {
    painting = false;
    panning = false;
  };
  canvas.addEventListener("pointerup", stop);
  canvas.addEventListener("pointercancel", stop);

  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      camera.zoomAt(e.clientX - rect.left, e.clientY - rect.top, e.deltaY < 0 ? 1.1 : 1 / 1.1);
    },
    { passive: false },
  );

  window.addEventListener("keydown", (e) => {
    const next = TOOL_KEYS[e.key];
    if (next !== undefined) tool = next;
  });

  // --- メインループ:描画は毎フレーム、シミュレーションは固定間隔 ---
  let acc = 0;
  renderer.app.ticker.add((ticker) => {
    acc += Math.min(ticker.deltaMS, 1000); // タブ復帰時の暴走防止
    while (acc >= TICK_MS) {
      tick(world);
      acc -= TICK_MS;
    }

    if (world.dirty) {
      renderer.drawWorld(world);
      world.dirty = false;
    }

    hud.textContent =
      `資金: ${Math.floor(world.money)}\n` +
      `人口: ${world.population}\n` +
      `ツール: ${ZONE_DEFS[tool].name}\n` +
      `[1]道路 [2]住宅 [3]商業 [4]工業 [0]撤去\n` +
      `左ドラッグ: 配置 / 右ドラッグ: 移動 / ホイール: ズーム`;
  });
}

main();
