import "../style.css";
import { markReady, start } from "../boot";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { DEFAULT_CHARACTER, type CharacterSpec } from "../character/spec";
import { createBackend } from "../roster/collections";
import { RosterService } from "../roster/RosterService";
import { GOALKEEPER_SLOT, type PlayerRecord } from "../roster/types";
import { createStage } from "../scene/createScene";
import { storage } from "../storage";
import { InputController } from "./input/InputController";
import { Sandbox } from "./sim/Sandbox";
import { BallView } from "./view/BallView";
import { BroadcastCamera } from "./view/BroadcastCamera";
import { FieldShadows } from "./view/FieldShadows";
import { createPitch } from "./view/PitchView";
import { KeeperView } from "./view/KeeperView";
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
  const keeperView = new KeeperView(scene, shadows);
  const ballView = new BallView(scene, shadows);
  const input = new InputController(hud);
  // Só no modo de desenvolvimento: deixa o console mexer na simulação (testar lances).
  if (import.meta.env.DEV) Object.assign(window, { fifaSandbox: sandbox });
  broadcast.snapTo(sandbox.ball.position.x);

  const roster = new RosterService(await createBackend());
  await roster.load().catch(() => null);
  const players = roster.teams.flatMap((team) =>
    roster.slotsOf(team.id).flatMap((p) => (p ? [{ team: team.name, player: p }] : [])),
  );
  const savedId = storage.getItem(CHOSEN_PLAYER_KEY);
  const firstOutfield = players.find(({ player }) => player.slot !== 0) ?? players[0];
  const chosen = players.find(({ player }) => player.id === savedId) ?? firstOutfield;
  playerView.setSpec(chosen?.player.spec ?? DEFAULT_CHARACTER);
  keeperView.setSpec(pickKeeper(players.map(({ player }) => player), chosen?.player ?? null));

  const { banner, powerBar, powerFill } = createHud(hud, players, chosen?.player ?? null, (player) => {
    playerView.setSpec(player.spec);
    try {
      storage.setItem(CHOSEN_PLAYER_KEY, player.id);
    } catch {
      // lembrar a escolha é só conveniência
    }
  });

  scene.executeWhenReady(markReady);
  engine.runRenderLoop(() => {
    const dt = engine.getDeltaTime() / 1000;
    const events = sandbox.update(dt, input.read(broadcast.groundForward));
    playerView.handle(events);
    keeperView.handle(events, sandbox);
    for (const event of events) {
      if (event.type === "goal") showBanner(banner, "GOOOL!", null);
      if (event.type === "keeperCatch") showBanner(banner, "DEFESA!", 1300);
      if (event.type === "keeperParry") showBanner(banner, "ESPALMOU!", 1100);
      if (event.type === "reset") {
        hideBanner(banner);
        broadcast.snapTo(sandbox.ball.position.x);
      }
    }

    playerView.sync(sandbox, dt);
    keeperView.sync(sandbox, dt);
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

let bannerTimer: number | undefined;

/** Faixa grande no meio da tela; com `ms`, some sozinha depois desse tempo. */
function showBanner(banner: HTMLElement, text: string, ms: number | null): void {
  window.clearTimeout(bannerTimer);
  banner.textContent = text;
  banner.classList.toggle("is-small", ms !== null);
  banner.classList.add("is-visible");
  if (ms !== null) bannerTimer = window.setTimeout(() => hideBanner(banner), ms);
}

function hideBanner(banner: HTMLElement): void {
  window.clearTimeout(bannerTimer);
  banner.classList.remove("is-visible");
}

/**
 * Quem vai para o gol: o goleiro (vaga 1) de outro time, para ser um
 * adversário; se não houver, o do mesmo time; se nem isso, um boneco padrão
 * vestido de goleiro.
 */
function pickKeeper(players: PlayerRecord[], striker: PlayerRecord | null): CharacterSpec {
  const keepers = players.filter((p) => p.slot === GOALKEEPER_SLOT);
  const rival = keepers.find((p) => p.teamId !== striker?.teamId) ?? keepers[0];
  if (rival) return rival.spec;
  const spec = structuredClone(DEFAULT_CHARACTER);
  spec.name = "GOLEIRO";
  spec.number = 1;
  spec.gloves = true;
  spec.legwear = "calca";
  spec.shirt = { primary: "#2b2b2b", secondary: "#f2b705", sleeves: "longa" };
  return spec;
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
  back.href = "./";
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

start(main);
