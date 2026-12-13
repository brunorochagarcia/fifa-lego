import type { TargetCamera } from "@babylonjs/core/Cameras/targetCamera";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import type { Hud } from "../hud";
import type { Lineup } from "../lineup";
import type { PlayerIntent } from "../sim/intent";
import type { Vec3 } from "../sim/vec";
import type { GameEvent } from "../sim/world";

/** Um modo de jogo: uma simulação, uma câmera e o que ele mostra na tela. */
export interface GameMode {
  readonly camera: TargetCamera;
  /** O modo tem passe (senão, o botão de passe também chuta). */
  readonly usesPass: boolean;
  /** Direção "para cima" da tela, no chão do campo (para traduzir o direcional). */
  readonly groundForward: { x: number; z: number };
  /** Ponto do chão que a câmera está olhando (as sombras acompanham). */
  readonly focusPoint: Vector3;
  update(dt: number, intent: PlayerIntent): GameEvent[];
  /** Depois de cada quadro: bonecos, câmera, faixas e placar. */
  present(events: readonly GameEvent[], dt: number, aspect: number): void;
  /** Quem está enchendo a força do chute agora (para a barra em cima da cabeça). */
  charging(): { position: Vec3; charge: number } | null;
}

export interface ModeContext {
  scene: Scene;
  shadows: ShadowGenerator;
  hud: Hud;
  lineup: Lineup;
}
