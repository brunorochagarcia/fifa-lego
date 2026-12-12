import type { TargetCamera } from "@babylonjs/core/Cameras/targetCamera";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import type { Hud } from "../hud";
import type { Lineup } from "../lineup";
import type { PlayerIntent } from "../sim/intent";
import type { GameEvent, World } from "../sim/world";
import type { KeeperView } from "../view/KeeperView";
import type { PlayerView } from "../view/PlayerView";

/** Um modo de jogo: uma simulação, uma câmera e o que ele mostra na tela. */
export interface GameMode {
  readonly world: World;
  readonly camera: TargetCamera;
  /** Direção "para cima" da tela, no chão do campo (para traduzir o direcional). */
  readonly groundForward: { x: number; z: number };
  /** Ponto do chão que a câmera está olhando (as sombras acompanham). */
  readonly focusPoint: Vector3;
  update(dt: number, intent: PlayerIntent): GameEvent[];
  /** Depois de cada quadro: câmera, faixas e placar. */
  present(events: readonly GameEvent[], dt: number, aspect: number): void;
}

export interface ModeContext {
  scene: Scene;
  hud: Hud;
  playerView: PlayerView;
  keeperView: KeeperView;
  lineup: Lineup;
}
