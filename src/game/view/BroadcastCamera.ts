import { Camera } from "@babylonjs/core/Cameras/camera";
import { TargetCamera } from "@babylonjs/core/Cameras/targetCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { PITCH } from "../sim/constants";
import type { Vec3 } from "../sim/vec";

/** Câmera alta, na lateral do campo, como na TV. */
const HEIGHT = 16;
const DISTANCE = 30;
/** Abertura horizontal fixa: em pé ou deitada, a tela mostra a mesma largura de campo. */
const HORIZONTAL_FOV = 0.62;
/** Quanto a câmera olha à frente da bola, na direção em que ela anda (segundos). */
const LOOK_AHEAD = 0.35;
const FOLLOW_RATE = 3;
/** Até onde a câmera anda: perto do gol ela para, como a câmera da TV. */
const MAX_X = PITCH.halfLength - 6;

export class BroadcastCamera {
  readonly camera: TargetCamera;
  private readonly focus = new Vector3(0, 0, 0);

  constructor(scene: Scene) {
    // Fica do lado -z olhando para +z: assim a direita da tela é +x.
    this.camera = new TargetCamera("broadcast", new Vector3(0, HEIGHT, -DISTANCE), scene);
    this.camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
    this.camera.fov = HORIZONTAL_FOV;
    this.camera.minZ = 0.5;
    this.camera.maxZ = 200;
    this.place();
  }

  /** Ponto do chão no centro da tela. */
  get focusPoint(): Vector3 {
    return this.focus;
  }

  /** Direção para onde a câmera olha, achatada no chão (para traduzir o joystick). */
  get groundForward(): { x: number; z: number } {
    const forward = this.camera.getDirection(Vector3.Forward());
    return { x: forward.x, z: forward.z };
  }

  /** Segue a bola com suavidade, olhando um pouco para onde ela vai. */
  update(dt: number, ball: Vec3, ballVelocity: Vec3, player: Vec3): void {
    const targetX = clampAbs(ball.x * 0.75 + player.x * 0.25 + ballVelocity.x * LOOK_AHEAD, MAX_X);
    // Em profundidade segue menos (a TV quase não se mexe para os lados), mas o
    // bastante para a lateral de perto não sair da tela.
    const targetZ = (ball.z * 0.75 + player.z * 0.25) * 0.7;
    const k = 1 - Math.exp(-FOLLOW_RATE * dt);
    this.focus.x += (targetX - this.focus.x) * k;
    this.focus.z += (targetZ - this.focus.z) * k;
    this.place();
  }

  /** Coloca a câmera direto no ponto (no começo e depois de um gol). */
  snapTo(x: number): void {
    this.focus.set(clampAbs(x, MAX_X), 0, 0);
    this.place();
  }

  private place(): void {
    this.camera.position.set(this.focus.x, HEIGHT, this.focus.z - DISTANCE);
    this.camera.setTarget(new Vector3(this.focus.x, 0, this.focus.z));
  }
}

function clampAbs(value: number, limit: number): number {
  return Math.max(-limit, Math.min(limit, value));
}
