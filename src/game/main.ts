import "../style.css";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { DEFAULT_CHARACTER } from "../character/spec";
import { createBackend } from "../roster/collections";
import { RosterService } from "../roster/RosterService";
import type { PlayerRecord } from "../roster/types";
import { createStage } from "../scene/createScene";
import { InputController } from "./input/InputController";
import { Sandbox } from "./sim/Sandbox";
import { BallView } from "./view/BallView";
import { BroadcastCamera } from "./view/BroadcastCamera";
import { FieldShadows } from "./view/FieldShadows";
import { createPitch } from "./view/PitchView";
import { PlayerView } from "./view/PlayerView";

const CHOSEN_PLAYER_KEY = "fifa-lego.campo.jogador";
const SHADOW_MAP_SIZE = 2048;

async function main(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>("#render-canvas");
  const hud = document.querySelector<HTMLElement>("#hud");
  if (!canvas || !hud) throw new Error("Estrutura da página incompleta.");

  const { engine, scene, sun, shadows } = createStage(canvas, SHADOW_MAP_SIZE);
  const fieldShadows = new FieldShadows(sun, shadows);

  createPitch(scene);
  const broadcast = new BroadcastCamera(scene);
  scene.activeCamera = broadcast.camera;

  const sandbox = new Sandbox();
  const playerView = new PlayerView(scene, shadows);
  const ballView = new BallView(scene, shadows);
  const input = new InputController(hud);
  broadcast.snapTo(sandbox.ball.position.x);

  const roster = new RosterService(await createBackend());
  await roster.load().catch(() => null);
  const players = roster.teams.flatMap((team) =>
    roster.slotsOf(team.id).flatMap((p) => (p ? [{ team: team.name, player: p }] : [])),
  );
  const savedId = localStorage.getItem(CHOSEN_PLAYER_KEY);
  const firstOutfield = players.find(({ player }) => player.slot !== 0) ?? players[0];
  const chosen = players.find(({ player }) => player.id === savedId) ?? firstOutfield;
  playerView.setSpec(chosen?.player.spec ?? DEFAULT_CHARACTER);

  const { banner, powerBar, powerFill } = createHud(hud, players, chosen?.player ?? null, (player) => {
    playerView.setSpec(player.spec);
    localStorage.setItem(CHOSEN_PLAYER_KEY, player.id);
  });

  engine.runRenderLoop(() => {
    const dt = engine.getDeltaTime() / 1000;
    const events = sandbox.update(dt, input.read(broadcast.groundForward));
    playerView.handle(events);
    for (const event of events) {
      if (event.type === "goal") banner.classList.add("is-visible");
      if (event.type === "reset") {
        banner.classList.remove("is-visible");
        broadcast.snapTo(sandbox.ball.position.x);
      }
    }

    playerView.sync(sandbox, dt);
    ballView.sync(sandbox);
    broadcast.update(dt, sandbox.ball.position, sandbox.ball.velocity, sandbox.player.position);
    fieldShadows.follow(broadcast.focusPoint, SHADOW_MAP_SIZE);

    // Barra de força em cima da cabeça do jogador enquanto segura o chute.
    const charge = sandbox.player.charge;
    powerBar.classList.toggle("is-visible", charge !== null);
    if (charge !== null) {
      const head = new Vector3(sandbox.player.position.x, 2.1, sandbox.player.position.z);
      const screen = Vector3.Project(
        head,
        Matrix.Identity(),
        scene.getTransformMatrix(),
        broadcast.camera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight()),
      );
      const toCss = canvas.clientWidth / engine.getRenderWidth();
      powerBar.style.transform = `translate(${screen.x * toCss}px, ${screen.y * toCss}px)`;
      powerFill.style.width = `${Math.round(charge * 100)}%`;
    }

    scene.render();
  });
  window.addEventListener("resize", () => engine.resize());
}

interface HudParts {
  banner: HTMLElement;
  powerBar: HTMLElement;
  powerFill: HTMLElement;
}

interface PlayerChoice {
  team: string;
  player: PlayerRecord;
}

function createHud(
  hud: HTMLElement,
  players: PlayerChoice[],
  current: PlayerRecord | null,
  onChoose: (player: PlayerRecord) => void,
): HudParts {
  const bar = el("div", "hud-top");
  const back = el("a", "hud-chip", "← Montador");
  back.href = "/";
  const select = document.createElement("select");
  select.className = "hud-chip hud-select";
  select.setAttribute("aria-label", "Jogador em campo");
  if (players.length === 0) select.append(new Option("Boneco padrão", ""));
  for (const { team, player } of players) {
    const option = new Option(`${team} · ${player.spec.number} ${player.spec.name}`, player.id);
    option.selected = player.id === current?.id;
    select.append(option);
  }
  select.addEventListener("change", () => {
    const choice = players.find(({ player }) => player.id === select.value);
    if (choice) onChoose(choice.player);
    select.blur(); // devolve o teclado para o jogo
  });
  const help = el("span", "hud-help", "Setas ou WASD: correr · Espaço: segure e solte para chutar");
  bar.append(back, select, help);

  const banner = el("div", "goal-banner", "GOOOL!");
  const powerBar = el("div", "power-bar");
  const powerFill = el("div", "power-fill");
  powerBar.append(powerFill);

  hud.append(bar, banner, powerBar);
  return { banner, powerBar, powerFill };
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

void main();
