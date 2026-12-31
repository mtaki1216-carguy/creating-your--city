import type { World } from "../sim/world";
import { formatDate } from "../sim/calendar";
import { TOOLS, type Tool } from "../input/tools";

export const SPEEDS = [
  { label: "停止", ticksPerSecond: 0 },
  { label: "通常", ticksPerSecond: 2 },
  { label: "高速", ticksPerSecond: 8 },
];

/** 画面上部のステータスと、下部のツールバーを管理する */
export class Hud {
  private readonly status = document.getElementById("status")!;
  private readonly message = document.getElementById("message")!;
  private readonly toolbar = document.getElementById("toolbar")!;
  private readonly speedBar = document.getElementById("speed")!;
  private messageTimer = 0;
  speedIndex = 1;

  constructor(onTool: (tool: Tool) => void, initialToolId: string) {
    let group = "";
    for (const entry of TOOLS) {
      if (entry.group !== group) {
        group = entry.group;
        const label = document.createElement("span");
        label.className = "group";
        label.textContent = group;
        this.toolbar.appendChild(label);
      }
      const button = document.createElement("button");
      button.textContent = entry.label;
      button.dataset.id = entry.id;
      button.addEventListener("click", () => {
        this.selectTool(entry.id);
        onTool(entry.tool);
      });
      this.toolbar.appendChild(button);
    }
    this.selectTool(initialToolId);

    SPEEDS.forEach((speed, i) => {
      const button = document.createElement("button");
      button.textContent = speed.label;
      button.addEventListener("click", () => this.setSpeed(i));
      this.speedBar.appendChild(button);
    });
    this.setSpeed(this.speedIndex);
  }

  private selectTool(id: string) {
    for (const el of this.toolbar.querySelectorAll("button")) {
      el.classList.toggle("active", el.dataset.id === id);
    }
  }

  setSpeed(index: number) {
    this.speedIndex = index;
    this.speedBar.querySelectorAll("button").forEach((el, i) => el.classList.toggle("active", i === index));
  }

  get ticksPerSecond() {
    return SPEEDS[this.speedIndex].ticksPerSecond;
  }

  showMessage(text: string) {
    this.message.textContent = text;
    window.clearTimeout(this.messageTimer);
    this.messageTimer = window.setTimeout(() => (this.message.textContent = ""), 2500);
  }

  update(world: World) {
    const balance = world.lastIncome - world.lastExpense;
    const sign = balance >= 0 ? "+" : "";
    this.status.textContent =
      `${formatDate(world.day)}   資金 ${Math.floor(world.money).toLocaleString()}` +
      `   月次収支 ${sign}${balance.toLocaleString()}   人口 ${world.population.toLocaleString()}`;
  }
}
