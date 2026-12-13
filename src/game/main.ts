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
import { createMatch } from "./modes/match";
import type { GameMode, ModeContext } from "./modes/mode";
import { createPenalties } from "./modes/penalties";
import { FieldShadows } from "./view/FieldShadows";
import { createPitch } from "./view/PitchView";

const CHOSEN_PLAYER_KEY = "fifa-lego.campo.jogador";
const SHADOW_MAP_SIZE = 2048;

async function main(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>("#render-canvas");
  const hudRoot = document.querySelector<HTMLElement>("#hud");
  if (!canvas || !hudRoot) throw new Error("Estrutura da página incompleta.");

  const { engine, scene, sun, shadows } = createStage(canvas, SHADOW_MAP_SIZE);
  const fieldShadows = new FieldShadows(sun, shadows);
  createPitch(scene);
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
  let freePlay: ReturnType<typeof createFreePlay> | null = null;
  const hud = new Hud(hudRoot, modeId, players, chosen, (player: PlayerRecord) => {
    try {
      storage.setItem(CHOSEN_PLAYER_KEY, player.id);
    } catch {
      // lembrar a escolha é só conveniência
    }
    // No treino só troca o boneco; nos outros modos os times mudam, então recomeça.
    if (freePlay) freePlay.setPlayer(player.spec);
    else window.location.reload();
  });

  const context: ModeContext = { scene, shadows, hud, lineup: buildLineup(roster, chosen) };
  let mode: GameMode;
  if (modeId === "treino") mode = freePlay = createFreePlay(context);
  else if (modeId === "partida") mode = createMatch(context);
  else mode = createPenalties(context, modeId === "penaltis" ? "treino" : "disputa");
  if (mode.usesPass) input.addActionButtons(hudRoot);
  scene.activeCamera = mode.camera;

  scene.executeWhenReady(markReady);
  engine.runRenderLoop(() => {
    const dt = engine.getDeltaTime() / 1000;
    const intent = input.read(mode.groundForward);
    // Sem passe neste modo: o botão de passe também chuta (como antes).
    if (!mode.usesPass) intent.kick ||= intent.pass !== null;
    const events = mode.update(dt, intent);
    mode.present(events, dt, engine.getAspectRatio(mode.camera));
    fieldShadows.follow(mode.focusPoint, SHADOW_MAP_SIZE);

    // Barra de força em cima da cabeça de quem está carregando o chute.
    const charging = mode.charging();
    hud.powerBar.classList.toggle("is-visible", charging !== null);
    if (charging) {
      const head = new Vector3(charging.position.x, 2.1, charging.position.z);
      const screen = Vector3.Project(
        head,
        Matrix.Identity(),
        scene.getTransformMatrix(),
        mode.camera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight()),
      );
      const toCss = canvas.clientWidth / engine.getRenderWidth();
      hud.powerBar.style.transform = `translate(${screen.x * toCss}px, ${screen.y * toCss}px)`;
      hud.powerFill.style.width = `${Math.round(charging.charge * 100)}%`;
    }

    scene.render();
  });
  window.addEventListener("resize", () => engine.resize());
}

start(main);
