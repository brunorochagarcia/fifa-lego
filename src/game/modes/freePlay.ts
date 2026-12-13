import type { CharacterSpec } from "../../character/spec";
import { el } from "../hud";
import { Sandbox } from "../sim/Sandbox";
import { BroadcastCamera } from "../view/BroadcastCamera";
import { SoloViews } from "../view/SoloViews";
import type { GameMode, ModeContext } from "./mode";

/** Treino livre (M1): você, a bola e o goleiro da IA, com a câmera da TV. */
export function createFreePlay({ scene, shadows, hud, lineup }: ModeContext): GameMode & { setPlayer(spec: CharacterSpec): void } {
  const sandbox = new Sandbox();
  const broadcast = new BroadcastCamera(scene);
  const views = new SoloViews(scene, shadows);
  views.player.setSpec(lineup.user.player);
  views.keeper.setSpec(lineup.rival.keeper);
  broadcast.snapTo(sandbox.ball.position.x);
  hud.setHelp("Setas: correr · D ou Espaço: segure e solte para chutar · Shift: correr mais");
  const score = createScore(hud.top);
  let shown = "";
  // Só no modo de desenvolvimento: deixa o console mexer na simulação (testar lances).
  if (import.meta.env.DEV) Object.assign(window, { fifaSandbox: sandbox });

  return {
    camera: broadcast.camera,
    usesPass: false,
    setPlayer: (spec) => views.player.setSpec(spec),
    charging: () => (sandbox.player.charge === null ? null : { position: sandbox.player.position, charge: sandbox.player.charge }),
    get groundForward() {
      return broadcast.groundForward;
    },
    focusPoint: broadcast.focusPoint,
    update: (dt, intent) => sandbox.update(dt, intent),
    present(events, dt) {
      views.handle(events, sandbox);
      views.sync(sandbox, dt);
      for (const event of events) {
        if (event.type === "goal") hud.showBanner("GOOOL!", null);
        if (event.type === "keeperCatch") hud.showBanner("DEFESA!", 1300);
        if (event.type === "keeperParry") hud.showBanner("ESPALMOU!", 1100);
        if (event.type === "reset") {
          hud.hideBanner();
          broadcast.snapTo(sandbox.ball.position.x);
        }
      }
      broadcast.update(dt, sandbox.ball.position, sandbox.ball.velocity, sandbox.player.position);
      const { goals, saves } = sandbox.stats;
      const text = `${goals}-${saves}`;
      if (text !== shown) {
        shown = text;
        score.goals.textContent = String(goals);
        score.saves.textContent = String(saves);
      }
    },
  };
}

/** Placar do treino: ⚽ Gols × Defesas 🧤 (você contra o goleiro). */
function createScore(top: HTMLElement): { goals: HTMLElement; saves: HTMLElement } {
  const board = el("div", "shootout-board match-score");
  const goals = el("strong", "match-number", "0");
  const saves = el("strong", "match-number", "0");
  const row = el("div", "shootout-row");
  row.append(el("span", "", "⚽ Gols"), goals, el("span", "", "×"), saves, el("span", "", "Defesas 🧤"));
  board.append(row);
  top.append(el("div", "hud-break"), board);
  return { goals, saves };
}
