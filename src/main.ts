import { World } from "./sim/world";
import { tick } from "./sim/tick";
import { Renderer } from "./render/renderer";
import { tileToScreen } from "./render/iso";
import { Camera } from "./input/camera";
import { Controller } from "./input/controller";
import { TOOLS } from "./input/tools";
import { Hud } from "./ui/hud";

const MAP_SIZE = 64;

async function main() {
  // URLに ?seed=数値 を付けると同じ地形を再現できる
  const seedParam = new URLSearchParams(location.search).get("seed");
  const seed = seedParam ? Number(seedParam) >>> 0 : (Math.random() * 2 ** 32) >>> 0;

  const world = new World(MAP_SIZE, MAP_SIZE, seed);
  const renderer = new Renderer();
  await renderer.init(document.getElementById("app")!);

  const camera = new Camera(renderer.worldLayer);
  const center = tileToScreen(MAP_SIZE / 2, MAP_SIZE / 2);
  camera.centerOn(center.x, center.y, window.innerWidth, window.innerHeight);

  const controller = new Controller(world, renderer, camera, TOOLS[0].tool);
  const hud = new Hud((tool) => (controller.tool = tool), TOOLS[0].id);
  controller.onMessage = (text) => hud.showMessage(text);

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space") {
      e.preventDefault();
      hud.setSpeed(hud.speedIndex === 0 ? 1 : 0);
    }
  });

  // 描画は毎フレーム、シミュレーションは固定間隔(1tick = 1日)
  let acc = 0;
  renderer.app.ticker.add((ticker) => {
    const tps = hud.ticksPerSecond;
    if (tps > 0) {
      const step = 1000 / tps;
      acc += Math.min(ticker.deltaMS, 1000); // タブ復帰時の暴走防止
      while (acc >= step) {
        tick(world);
        acc -= step;
      }
    } else {
      acc = 0;
    }

    if (world.dirty) {
      renderer.drawWorld(world);
      world.dirty = false;
    }
    hud.update(world);
  });

  // 動作確認用(開発者コンソールから world を触れるようにする)
  (window as unknown as { game: unknown }).game = { world, renderer, camera };
}

main();
