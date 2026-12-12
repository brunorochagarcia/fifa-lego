import "../style.css";
import { markReady, start } from "../boot";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { createBackend } from "../roster/collections";
import { RosterService } from "../roster/RosterService";
import type { PlayerRecord } from "../roster/types";
import { createStage } from "../scene/createScene";
import { storage } from "../storage";
import { Hud, readMode, type PlayerChoice } from "./hud";
import { InputController } from "./input/InputController";
import { buildLineup } from "./lineup";
import { createFreePlay } from "./modes/freePlay";
import type { GameMode } from "./modes/mode";
import { createPenalties } from "./modes/penalties";
import { BallView } from "./view/BallView";
import { FieldShadows } from "./view/FieldShadows";
import { KeeperView } from "./view/KeeperView";
import { createPitch } from "./view/PitchView";
import { PlayerView } from "./view/PlayerView";

const CHOSEN_PLAYER_KEY = "fifa-lego.campo.jogador";
const SHADOW_MAP_SIZE = 2048;

async function main(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>("#render-canvas");
  const hudRoot = document.querySelector<HTMLElement>("#hud");
  if (!canvas || !hudRoot) throw new Error("Estrutura da página incompleta.");

  const { engine, scene, sun, shadows } = createStage(canvas, SHADOW_MAP_SIZE);
  const fieldShadows = new FieldShadows(sun, shadows);
  createPitch(scene);

  const playerView = new PlayerView(scene, shadows);
  const keeperView = new KeeperView(scene, shadows);
  const ballView = new BallView(scene, shadows);
  const input = new InputController(hudRoot);

  const roster = new RosterService(await createBackend());
  await roster.load().catch(() => null);
  const players: PlayerChoice[] = roster.teams.flatMap((team) =>
    roster.slotsOf(team.id).flatMap((p) => (p ? [{ team: team.name, player: p }] : [])),
  );
  const savedId = storage.getItem(CHOSEN_PLAYER_KEY);
  const firstOutfield = players.find(({ player }) => player.slot !== 0) ?? players[0];
  const chosen = players.find(({ player }) => player.id === savedId)?.player ?? firstOutfield?.player ?? null;

  const modeId = readMode();
  const hud = new Hud(hudRoot, modeId, players, chosen, (player: PlayerRecord) => {
    try {
      storage.setItem(CHOSEN_PLAYER_KEY, player.id);
    } catch {
      // lembrar a escolha é só conveniência
    }
    // No treino só troca o boneco; nos pênaltis os times mudam, então recomeça.
    if (modeId === "treino") playerView.setSpec(player.spec);
    else window.location.reload();
  });

  const context = { scene, hud, playerView, keeperView, lineup: buildLineup(roster, chosen) };
  const mode: GameMode = modeId === "treino" ? createFreePlay(context) : createPenalties(context, modeId === "penaltis" ? "treino" : "disputa");
  scene.activeCamera = mode.camera;

  scene.executeWhenReady(markReady);
  engine.runRenderLoop(() => {
    const dt = engine.getDeltaTime() / 1000;
    const world = mode.world;
    const events = mode.update(dt, input.read(mode.groundForward));
    playerView.handle(events);
    keeperView.handle(events, world);
    mode.present(events, dt, engine.getAspectRatio(mode.camera));

    playerView.sync(world, dt);
    keeperView.sync(world, dt);
    ballView.sync(world);
    fieldShadows.follow(mode.focusPoint, SHADOW_MAP_SIZE);

    // Barra de força em cima da cabeça do jogador enquanto segura o chute.
    const charge = world.player.charge;
    hud.powerBar.classList.toggle("is-visible", charge !== null);
    if (charge !== null) {
      const head = new Vector3(world.player.position.x, 2.1, world.player.position.z);
      const screen = Vector3.Project(
        head,
        Matrix.Identity(),
        scene.getTransformMatrix(),
        mode.camera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight()),
      );
      const toCss = canvas.clientWidth / engine.getRenderWidth();
      hud.powerBar.style.transform = `translate(${screen.x * toCss}px, ${screen.y * toCss}px)`;
      hud.powerFill.style.width = `${Math.round(charge * 100)}%`;
    }

    scene.render();
  });
  window.addEventListener("resize", () => engine.resize());
}

start(main);
