import { Camera } from "@babylonjs/core/Cameras/camera";
import { TargetCamera } from "@babylonjs/core/Cameras/targetCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { GOAL, PITCH } from "../sim/constants";
import { PENALTY_SPOT_X } from "../sim/Penalty";

/**
 * Câmera de pênalti: atrás do batedor, um pouco alta e de lado (para o
 * corpo dele não esconder a bola), vendo o gol de frente.
 */
const EYE = new Vector3(PENALTY_SPOT_X - 9.5, 4.2, 2);
const LOOK_AT = new Vector3(PITCH.halfLength - 4, 0.5, 0);
/** O que precisa caber na tela: altura (graus para cima/baixo) e largura em volta do gol. */
const MIN_VERTICAL_FOV = 0.6;
const HALF_WIDTH_AT_GOAL = GOAL.halfWidth + 1.2;

export class PenaltyCamera {
  readonly camera: TargetCamera;
  readonly focusPoint = new Vector3(PENALTY_SPOT_X + 2, 0, 0);

  constructor(scene: Scene) {
    this.camera = new TargetCamera("penalty", EYE.clone(), scene);
    this.camera.fovMode = Camera.FOVMODE_VERTICAL_FIXED;
    this.camera.minZ = 0.5;
    this.camera.maxZ = 200;
    this.camera.setTarget(LOOK_AT);
  }

  /**
   * Para o direcional, "para cima" na tela é sempre "em direção ao gol",
   * mesmo com a câmera um pouco de lado: assim a mira não entorta.
   */
  get groundForward(): { x: number; z: number } {
    return { x: 1, z: 0 };
  }

  /** Abre a lente o bastante para o gol inteiro caber, em pé ou deitado. */
  update(aspect: number): void {
    const distance = PITCH.halfLength - EYE.x;
    const horizontalHalf = Math.atan(HALF_WIDTH_AT_GOAL / distance);
    const needed = 2 * Math.atan(Math.tan(horizontalHalf) / Math.max(aspect, 0.1));
    this.camera.fov = Math.max(MIN_VERTICAL_FOV, needed);
  }
}
