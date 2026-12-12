import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { Scene } from "@babylonjs/core/scene";
import type { BodyPart, FigureCollider } from "../character/BlockFigure";

/** Números da física da bola, em unidades do boneco (ele mede ~2,3 de altura). */
export const BALL = {
  radius: 0.2,
  gravity: 12,
  /** Quanto da velocidade sobra no quique (1 = quica para sempre, 0 = gruda). */
  groundBounce: 0.6,
  bodyBounce: 0.55,
  /** Freio ao rolar no chão (por segundo). */
  rollingFriction: 1.5,
  airDrag: 0.05,
  /** Placa de blocos vai de -4 a 4 em x e z; fora dela a bola cai. */
  floorHalfSize: 4,
  maxBalls: 6,
} as const;

const SUBSTEP = 1 / 120;
/** Batidas mais fracas que isso são "encostar", não contam como acerto. */
const HIT_MIN_SPEED = 1.5;
const HIT_COOLDOWN = 0.15;

export interface BallHit {
  part: BodyPart;
  /** Velocidade da bola antes da batida (direção e força do golpe). */
  incoming: Vector3;
  /** Velocidade de aproximação ao longo da normal (força do impacto). */
  speed: number;
  /** A peça do boneco estava se movendo contra a bola (ex.: chute). */
  struckByFigure: boolean;
}

interface Ball {
  mesh: Mesh;
  position: Vector3;
  velocity: Vector3;
  cooldown: Map<BodyPart, number>;
}

/** Peça sólida com as matrizes deste quadro e do anterior (para saber a velocidade dela). */
interface ColliderFrame {
  source: FigureCollider;
  world: Matrix;
  inverse: Matrix;
  previous: Matrix;
  min: Vector3;
  max: Vector3;
}

/**
 * Física própria das bolas do laboratório: gravidade, quique e atrito na
 * placa, e colisão com as peças do boneco. Cada peça é tratada como a caixa
 * da sua malha, girando e esticando junto com a animação.
 */
export class BallWorld {
  private readonly balls: Ball[] = [];
  private readonly frames: ColliderFrame[];
  private readonly material: StandardMaterial;

  constructor(
    private readonly scene: Scene,
    private readonly shadows: ShadowGenerator,
    colliders: FigureCollider[],
  ) {
    this.frames = colliders.map((source) => {
      const box = source.mesh.getBoundingInfo().boundingBox;
      const world = source.mesh.computeWorldMatrix(true).clone();
      return {
        source,
        world,
        inverse: Matrix.Invert(world),
        previous: world.clone(),
        min: box.minimum.clone(),
        max: box.maximum.clone(),
      };
    });
    this.material = createBallMaterial(scene);
  }

  get count(): number {
    return this.balls.length;
  }

  isBall(mesh: { name: string }): boolean {
    return mesh.name.startsWith("ball-");
  }

  /**
   * Joga uma bola de `from` para cair em `target`: mira reta e compensa a
   * queda pela gravidade durante o tempo de voo.
   */
  throw(from: Vector3, target: Vector3, speed: number): void {
    const toTarget = target.subtract(from);
    const flightTime = toTarget.length() / speed;
    const velocity = toTarget.normalize().scale(speed);
    velocity.y += 0.5 * BALL.gravity * flightTime;
    this.spawn(from, velocity);
  }

  /** Coloca uma bola parada (ex.: na frente do pé para testar o chute). */
  place(position: Vector3): void {
    this.spawn(position, Vector3.Zero());
  }

  clear(): void {
    for (const ball of this.balls) ball.mesh.dispose();
    this.balls.length = 0;
  }

  /** Avança `dt` segundos e devolve as batidas no boneco. Chamar depois de animar o boneco. */
  update(dt: number): BallHit[] {
    this.captureColliders(dt);
    const hits: BallHit[] = [];
    let remaining = Math.min(dt, 1 / 20);
    while (remaining > 1e-6) {
      const h = Math.min(SUBSTEP, remaining);
      remaining -= h;
      for (const ball of this.balls) this.stepBall(ball, h, dt, hits);
    }
    this.removeLostBalls();
    for (const ball of this.balls) this.syncMesh(ball, dt);
    return hits;
  }

  // ---------------------------------------------------------------- simulação

  private spawn(position: Vector3, velocity: Vector3): void {
    if (this.balls.length >= BALL.maxBalls) this.balls.shift()?.mesh.dispose();
    const mesh = MeshBuilder.CreateSphere(`ball-${performance.now()}`, { diameter: BALL.radius * 2, segments: 16 }, this.scene);
    mesh.material = this.material;
    mesh.isPickable = false;
    mesh.position.copyFrom(position);
    this.shadows.addShadowCaster(mesh, false);
    this.balls.push({ mesh, position: position.clone(), velocity: velocity.clone(), cooldown: new Map() });
  }

  /** Guarda onde cada peça está agora e onde estava no quadro anterior. */
  private captureColliders(frameDt: number): void {
    for (const frame of this.frames) {
      frame.previous.copyFrom(frame.world);
      frame.world.copyFrom(frame.source.mesh.computeWorldMatrix(true));
      frame.world.invertToRef(frame.inverse);
      if (frameDt <= 0) frame.previous.copyFrom(frame.world);
    }
  }

  private stepBall(ball: Ball, h: number, frameDt: number, hits: BallHit[]): void {
    for (const [part, time] of ball.cooldown) ball.cooldown.set(part, time - h);

    ball.velocity.y -= BALL.gravity * h;
    ball.velocity.scaleInPlace(1 - BALL.airDrag * h);
    ball.position.addInPlace(ball.velocity.scale(h));

    this.collideWithFloor(ball, h);
    for (const frame of this.frames) {
      if (frame.source.mesh.isEnabled()) this.collideWithPart(ball, frame, frameDt, hits);
    }
  }

  private collideWithFloor(ball: Ball, h: number): void {
    const p = ball.position;
    const onPlate = Math.abs(p.x) <= BALL.floorHalfSize && Math.abs(p.z) <= BALL.floorHalfSize;
    if (!onPlate || p.y > BALL.radius) return;

    p.y = BALL.radius;
    if (ball.velocity.y < 0) {
      ball.velocity.y = -ball.velocity.y * BALL.groundBounce;
      if (ball.velocity.y < 0.6) ball.velocity.y = 0; // para de quicar e passa a rolar
    }
    const friction = Math.max(0, 1 - BALL.rollingFriction * h);
    ball.velocity.x *= friction;
    ball.velocity.z *= friction;
  }

  /**
   * Bola (esfera) contra peça (caixa que gira e estica): leva o centro da bola
   * para o espaço da peça, acha o ponto mais próximo da caixa e volta para o
   * mundo. Se a distância for menor que o raio, empurra para fora e rebate,
   * descontando a velocidade da própria peça (é assim que o chute funciona).
   */
  private collideWithPart(ball: Ball, frame: ColliderFrame, frameDt: number, hits: BallHit[]): void {
    const local = Vector3.TransformCoordinates(ball.position, frame.inverse);
    const closestLocal = Vector3.Clamp(local, frame.min, frame.max);
    const closest = Vector3.TransformCoordinates(closestLocal, frame.world);

    const offset = ball.position.subtract(closest);
    const distance = offset.length();
    if (distance >= BALL.radius) return;

    let normal: Vector3;
    let penetration: number;
    if (distance > 1e-5) {
      normal = offset.scale(1 / distance);
      penetration = BALL.radius - distance;
    } else {
      // Centro da bola já dentro da peça: empurra para longe do centro dela.
      const center = Vector3.TransformCoordinates(frame.min.add(frame.max).scale(0.5), frame.world);
      const away = ball.position.subtract(center);
      normal = away.lengthSquared() > 1e-8 ? away.normalize() : Vector3.Up();
      penetration = BALL.radius;
    }
    ball.position.addInPlace(normal.scale(penetration));

    const surfaceVelocity =
      frameDt > 0
        ? closest.subtract(Vector3.TransformCoordinates(closestLocal, frame.previous)).scale(1 / frameDt)
        : Vector3.Zero();
    const relative = ball.velocity.subtract(surfaceVelocity);
    const approach = Vector3.Dot(relative, normal);
    if (approach >= 0) return; // já se afastando

    const incoming = ball.velocity.clone();
    ball.velocity.subtractInPlace(normal.scale((1 + BALL.bodyBounce) * approach));
    const tangent = relative.subtract(normal.scale(approach));
    ball.velocity.subtractInPlace(tangent.scale(0.1)); // um pouco de atrito no contato

    const part = frame.source.part;
    if (-approach >= HIT_MIN_SPEED && (ball.cooldown.get(part) ?? 0) <= 0) {
      ball.cooldown.set(part, HIT_COOLDOWN);
      const struckByFigure = Vector3.Dot(surfaceVelocity, normal) > 1;
      hits.push({ part, incoming, speed: -approach, struckByFigure });
    }
  }

  private removeLostBalls(): void {
    for (let i = this.balls.length - 1; i >= 0; i--) {
      if (this.balls[i].position.y < -6) {
        this.balls[i].mesh.dispose();
        this.balls.splice(i, 1);
      }
    }
  }

  /** Copia a posição para a malha e gira a bola conforme ela anda. */
  private syncMesh(ball: Ball, dt: number): void {
    ball.mesh.position.copyFrom(ball.position);
    ball.mesh.rotation.x += (ball.velocity.z * dt) / BALL.radius;
    ball.mesh.rotation.z -= (ball.velocity.x * dt) / BALL.radius;
  }
}

/** Bola branca com gomos pretos desenhados numa textura. */
function createBallMaterial(scene: Scene): StandardMaterial {
  const texture = new DynamicTexture("ball-tex", { width: 256, height: 128 }, scene, true);
  const ctx = texture.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = "#1b1b1b";
  for (const [x, y] of [[32, 64], [96, 24], [96, 104], [160, 64], [224, 24], [224, 104], [0, 0], [256, 128]]) {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.lineTo(x + Math.cos(a) * 18, y + Math.sin(a) * 14);
    }
    ctx.fill();
  }
  texture.update();

  const material = new StandardMaterial("ball", scene);
  material.diffuseTexture = texture;
  material.specularColor = new Color3(0.4, 0.4, 0.4);
  return material;
}
