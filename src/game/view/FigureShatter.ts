import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { FigureJoints } from "../../character/BlockFigure";

/** Peças voam e quicam até aqui; depois voltam sozinhas para o lugar. */
const FLY_TIME = 1.55;
const GATHER_TIME = 0.6;
const GRAVITY = 9.81;
const BOUNCE = 0.35;
/** Quanto da velocidade no chão sobra a cada quique (a grama segura a peça). */
const GROUND_GRIP = 0.6;

interface Piece {
  node: TransformNode;
  parent: TransformNode;
  restPosition: Vector3;
  velocity: Vector3;
  spin: Vector3;
  from?: { position: Vector3; rotation: Vector3; scaling: Vector3 };
}

/**
 * O boneco de Lego desmontando numa trombada forte: cabeça, braços, pernas,
 * tronco e quadril se soltam e voam com física simples (gravidade, quique,
 * giro), ficam no chão um instante e voltam voando para o lugar.
 *
 * Funciona trocando o "pai" de cada junta: solta (pai = nenhum, posição no
 * mundo) e depois devolve ao pai original, mantendo onde ela está no mundo,
 * e só então desliza para a posição de descanso.
 */
export class FigureShatter {
  private readonly pieces: Piece[];
  private time = -1;

  constructor(joints: FigureJoints, root: TransformNode) {
    const j = joints;
    // Ordem para soltar: filhos antes dos pais (para devolver, o contrário).
    const order: Array<[TransformNode, TransformNode]> = [
      [j.head, j.torso],
      [j.armA, j.torso],
      [j.armB, j.torso],
      [j.torso, j.body],
      [j.legA, j.body],
      [j.legB, j.body],
      [j.body, root],
    ];
    this.pieces = order.map(([node, parent]) => ({
      node,
      parent,
      restPosition: node.position.clone(),
      velocity: Vector3.Zero(),
      spin: Vector3.Zero(),
    }));
  }

  get active(): boolean {
    return this.time >= 0;
  }

  /** `push`: para onde a batida empurrou (no chão); `strength`: velocidade da batida. */
  start(push: { x: number; z: number }, strength: number): void {
    if (this.active) return;
    this.time = 0;
    const speed = 1.2 + strength * 0.25;
    for (const piece of this.pieces) {
      piece.node.setParent(null);
      piece.from = undefined;
      const spread = (): number => (Math.random() - 0.5) * 3;
      piece.velocity.set(
        push.x * speed * (0.6 + Math.random() * 0.7) + spread(),
        2 + Math.random() * 3.5,
        push.z * speed * (0.6 + Math.random() * 0.7) + spread(),
      );
      const twist = (): number => (Math.random() - 0.5) * 16;
      piece.spin.set(twist(), twist(), twist());
    }
  }

  /** Avança a animação; devolve false quando o boneco já está montado de novo. */
  update(dt: number): boolean {
    if (!this.active) return false;
    this.time += dt;
    if (this.time < FLY_TIME) {
      for (const piece of this.pieces) fly(piece, dt);
      return true;
    }
    const k = smoothstep(Math.min(1, (this.time - FLY_TIME) / GATHER_TIME));
    for (const piece of [...this.pieces].reverse()) gather(piece, k);
    if (k >= 1) this.time = -1;
    return this.active;
  }

  /** Volta tudo para o lugar na hora (ex.: saída de bola no meio da queda). */
  cancel(): void {
    if (!this.active) return;
    for (const piece of [...this.pieces].reverse()) gather(piece, 1);
    this.time = -1;
  }
}

function fly(piece: Piece, dt: number): void {
  const { node, velocity, spin } = piece;
  velocity.y -= GRAVITY * dt;
  node.position.addInPlace(velocity.scale(dt));
  node.rotation.addInPlace(spin.scale(dt));

  // O ponto mais baixo da peça não atravessa o chão.
  node.computeWorldMatrix(true);
  const lowest = node.getHierarchyBoundingVectors(true, (mesh) => mesh.isEnabled()).min.y;
  if (lowest < 0) {
    node.position.y -= lowest;
    if (velocity.y < 0) velocity.y = -velocity.y * BOUNCE;
    velocity.x *= GROUND_GRIP;
    velocity.z *= GROUND_GRIP;
    spin.scaleInPlace(GROUND_GRIP);
  }
}

function gather(piece: Piece, k: number): void {
  const { node } = piece;
  if (!piece.from) {
    // Devolve ao pai sem sair do lugar no mundo; daqui desliza para o descanso.
    node.setParent(piece.parent);
    node.rotation.set(wrap(node.rotation.x), wrap(node.rotation.y), wrap(node.rotation.z));
    piece.from = { position: node.position.clone(), rotation: node.rotation.clone(), scaling: node.scaling.clone() };
  }
  const { from } = piece;
  Vector3.LerpToRef(from.position, piece.restPosition, k, node.position);
  Vector3.LerpToRef(from.rotation, Vector3.ZeroReadOnly, k, node.rotation);
  Vector3.LerpToRef(from.scaling, Vector3.OneReadOnly, k, node.scaling);
}

function wrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}
