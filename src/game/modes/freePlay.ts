import { Sandbox } from "../sim/Sandbox";
import { BroadcastCamera } from "../view/BroadcastCamera";
import type { GameMode, ModeContext } from "./mode";

/** Treino livre (M1): você, a bola e o goleiro da IA, com a câmera da TV. */
export function createFreePlay({ scene, hud, playerView, keeperView, lineup }: ModeContext): GameMode {
  const sandbox = new Sandbox();
  const broadcast = new BroadcastCamera(scene);
  playerView.setSpec(lineup.user.player);
  keeperView.setSpec(lineup.rival.keeper);
  broadcast.snapTo(sandbox.ball.position.x);
  hud.setHelp("Setas ou WASD: correr · Espaço: segure e solte para chutar");
  // Só no modo de desenvolvimento: deixa o console mexer na simulação (testar lances).
  if (import.meta.env.DEV) Object.assign(window, { fifaSandbox: sandbox });

  return {
    world: sandbox,
    camera: broadcast.camera,
    get groundForward() {
      return broadcast.groundForward;
    },
    focusPoint: broadcast.focusPoint,
    update: (dt, intent) => sandbox.update(dt, intent),
    present(events, dt) {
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
    },
  };
}
