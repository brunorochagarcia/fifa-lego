import { BALL, BOARDS, GOAL, PITCH } from "./constants";
import { clamp, length, vec3, type Vec3 } from "./vec";

export type Side = 1 | -1;

export type BallEvent =
  | { type: "goal"; side: Side }
  | { type: "post"; speed: number }
  | { type: "bounce"; speed: number };

export interface BallState {
  position: Vec3;
  velocity: Vec3;
  /** Em qual gol a bola entrou (0 = em nenhum). */
  inGoal: 0 | Side;
  /** Nas mãos do goleiro: a física da bola para e ninguém mais toca nela. */
  held: boolean;
}

export function createBall(): BallState {
  return { position: vec3(0, BALL.radius, 0), velocity: vec3(), inGoal: 0, held: false };
}

export function resetBall(ball: BallState, x = 0, z = 0): void {
  ball.position = vec3(x, BALL.radius, z);
  ball.velocity = vec3();
  ball.inGoal = 0;
  ball.held = false;
}

export function isRolling(ball: BallState): boolean {
  return ball.position.y <= BALL.radius + 1e-3 && ball.velocity.y === 0;
}

/** Avança a bola um passo: gravidade, ar, grama, traves, rede e mureta. */
export function stepBall(ball: BallState, h: number, events: BallEvent[]): void {
  if (ball.held) return;
  const { position: p, velocity: v } = ball;
  const previousX = p.x;

  v.y -= BALL.gravity * h;
  const drag = Math.max(0, 1 - BALL.airDrag * length(v) * h);
  v.x *= drag;
  v.y *= drag;
  v.z *= drag;

  p.x += v.x * h;
  p.y += v.y * h;
  p.z += v.z * h;

  collideWithGround(ball, h, events);
  for (const side of [1, -1] as const) collideWithGoal(ball, side, previousX, events);
  collideWithBoards(ball);
}

function collideWithGround(ball: BallState, h: number, events: BallEvent[]): void {
  const { position: p, velocity: v } = ball;
  if (p.y < BALL.radius) {
    p.y = BALL.radius;
    if (v.y < 0) {
      const impact = -v.y;
      v.y = impact * BALL.groundBounce;
      if (v.y < 0.8) v.y = 0; // quique pequeno demais: passa a rolar
      if (impact > 2) events.push({ type: "bounce", speed: impact });
    }
  }
  if (isRolling(ball)) {
    const speed = Math.hypot(v.x, v.z);
    if (speed < 1e-3) {
      v.x = 0;
      v.z = 0;
      return;
    }
    const slowed = Math.max(0, speed * (1 - BALL.rollingFriction * h) - BALL.rollingDeceleration * h);
    v.x *= slowed / speed;
    v.z *= slowed / speed;
  }
}

/**
 * Um gol é uma "caixa" atrás da linha, aberta na frente (a boca do gol).
 * Entrando pela boca, a rede segura a bola por dentro; vindo por fora, a
 * caixa é sólida. As traves e o travessão são cilindros que rebatem a bola.
 */
function collideWithGoal(ball: BallState, side: Side, previousX: number, events: BallEvent[]): void {
  const { position: p, velocity: v } = ball;
  const r = BALL.radius;
  const line = PITCH.halfLength;
  const depth = side * p.x; // quanto a bola avançou na direção deste gol
  const inMouth = Math.abs(p.z) < GOAL.halfWidth && p.y < GOAL.height;

  // Atravessou a linha pela boca do gol: agora está dentro da rede.
  if (ball.inGoal === 0 && side * previousX <= line && depth > line && inMouth) {
    ball.inGoal = side;
  }
  if (ball.inGoal === side && depth <= line) ball.inGoal = 0; // voltou para o campo

  const frame = [
    { a: vec3(side * line, 0, -GOAL.halfWidth), b: vec3(side * line, GOAL.height, -GOAL.halfWidth) },
    { a: vec3(side * line, 0, GOAL.halfWidth), b: vec3(side * line, GOAL.height, GOAL.halfWidth) },
    { a: vec3(side * line, GOAL.height, -GOAL.halfWidth), b: vec3(side * line, GOAL.height, GOAL.halfWidth) },
  ];
  for (const { a, b } of frame) {
    const speed = collideWithBar(ball, a, b);
    if (speed > 1.5) events.push({ type: "post", speed });
  }

  if (ball.inGoal === side) {
    // Rede por dentro: segura e amortece (a rede "come" a velocidade).
    const back = line + GOAL.depth - r;
    if (depth > back) {
      p.x = side * back;
      if (side * v.x > 0) absorb(v, "x");
    }
    if (Math.abs(p.z) > GOAL.halfWidth - r) {
      p.z = Math.sign(p.z) * (GOAL.halfWidth - r);
      absorb(v, "z");
    }
    if (p.y > GOAL.height - r) {
      p.y = GOAL.height - r;
      if (v.y > 0) absorb(v, "y");
    }
    if (depth > line + r && !events.some((e) => e.type === "goal")) {
      events.push({ type: "goal", side });
    }
    return;
  }

  // Por fora: a caixa da rede é sólida (menos a boca, que é aberta).
  const closest = vec3(
    side * clamp(depth, line, line + GOAL.depth),
    clamp(p.y, 0, GOAL.height),
    clamp(p.z, -GOAL.halfWidth, GOAL.halfWidth),
  );
  const facingMouth = depth < line && inMouth;
  if (facingMouth) return;
  const dx = p.x - closest.x;
  const dy = p.y - closest.y;
  const dz = p.z - closest.z;
  const distance = Math.hypot(dx, dy, dz);
  if (distance >= r || distance < 1e-6) return;
  const n = vec3(dx / distance, dy / distance, dz / distance);
  p.x += n.x * (r - distance);
  p.y += n.y * (r - distance);
  p.z += n.z * (r - distance);
  const approach = v.x * n.x + v.y * n.y + v.z * n.z;
  if (approach < 0) {
    const k = (1 + 0.2) * approach;
    v.x -= k * n.x;
    v.y -= k * n.y;
    v.z -= k * n.z;
  }
}

function absorb(v: Vec3, axis: "x" | "y" | "z"): void {
  v[axis] *= -0.15;
  for (const other of ["x", "y", "z"] as const) if (other !== axis) v[other] *= 0.7;
}

/** Bola contra uma barra (cilindro fino de a até b). Devolve a força da batida. */
function collideWithBar(ball: BallState, a: Vec3, b: Vec3): number {
  const { position: p, velocity: v } = ball;
  const ab = vec3(b.x - a.x, b.y - a.y, b.z - a.z);
  const t = clamp(((p.x - a.x) * ab.x + (p.y - a.y) * ab.y + (p.z - a.z) * ab.z) / (ab.x ** 2 + ab.y ** 2 + ab.z ** 2), 0, 1);
  const dx = p.x - (a.x + ab.x * t);
  const dy = p.y - (a.y + ab.y * t);
  const dz = p.z - (a.z + ab.z * t);
  const distance = Math.hypot(dx, dy, dz);
  const minDistance = BALL.radius + GOAL.postRadius;
  if (distance >= minDistance || distance < 1e-6) return 0;

  const n = vec3(dx / distance, dy / distance, dz / distance);
  p.x += n.x * (minDistance - distance);
  p.y += n.y * (minDistance - distance);
  p.z += n.z * (minDistance - distance);
  const approach = v.x * n.x + v.y * n.y + v.z * n.z;
  if (approach >= 0) return 0;
  const k = (1 + BALL.postBounce) * approach;
  v.x -= k * n.x;
  v.y -= k * n.y;
  v.z -= k * n.z;
  return -approach;
}

/** Mureta invisível em volta do campo: a bola nunca sai, sempre volta. */
function collideWithBoards(ball: BallState): void {
  const { position: p, velocity: v } = ball;
  const r = BALL.radius;
  if (Math.abs(p.x) > BOARDS.x - r) {
    p.x = Math.sign(p.x) * (BOARDS.x - r);
    if (Math.sign(v.x) === Math.sign(p.x)) v.x *= -BALL.boardBounce;
  }
  if (Math.abs(p.z) > BOARDS.z - r) {
    p.z = Math.sign(p.z) * (BOARDS.z - r);
    if (Math.sign(v.z) === Math.sign(p.z)) v.z *= -BALL.boardBounce;
  }
}
