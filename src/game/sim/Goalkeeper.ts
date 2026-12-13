import type { BallState, Side } from "./Ball";
import { BALL, GOAL, KEEPER, PITCH } from "./constants";
import { angleDelta, clamp, vec3, type Vec3 } from "./vec";

/** `who` diz qual goleiro (na partida há dois). */
export type KeeperEvent =
  /** `dir` é a direção no campo (+1 = para +z). */
  | { type: "keeperDive"; dir: 1 | -1; who?: string }
  | { type: "keeperCatch"; speed: number; who?: string }
  | { type: "keeperParry"; speed: number; who?: string }
  | { type: "keeperThrow"; who?: string };

type Mode = "ready" | "diving" | "down" | "recovering";

export interface KeeperState {
  side: Side;
  position: Vec3;
  velocity: Vec3;
  facing: number;
  mode: Mode;
  modeTime: number;
  diveDir: 1 | -1;
  /** Ponte alta: tomba menos e as mãos vão mais alto (bola no ângulo). */
  diveHigh: boolean;
  /** Bola nas mãos e há quanto tempo. */
  hasBall: boolean;
  holdTime: number;
  /** Tempo ignorando a bola (logo depois de repor ou espalmar). */
  cooldown: number;
  /** Há quanto tempo percebeu um chute vindo (null = nenhum chute). */
  threatTime: number | null;
  /** Erro de leitura sorteado para o chute atual (em metros). */
  readError: number;
}

/**
 * O que a "cabeça" do goleiro decidiu: mesma ideia das intenções do jogador.
 * Vem da IA ou, nos pênaltis, de quem está jogando.
 */
export interface KeeperIntent {
  move: { x: number; z: number };
  dive: 0 | 1 | -1;
  /** Ponte alta (só vale junto com `dive`). */
  high?: boolean;
}

const SHOT_SPEED = 7;

/** Plano (x) onde o goleiro espera, um pouco à frente da linha. */
const homeX = (side: Side): number => side * (PITCH.halfLength - KEEPER.lineOffset);

export function createKeeper(side: Side): KeeperState {
  return {
    side,
    position: vec3(homeX(side), 0, 0),
    velocity: vec3(),
    facing: side === 1 ? -Math.PI / 2 : Math.PI / 2, // olhando para o campo
    mode: "ready",
    modeTime: 0,
    diveDir: 1,
    diveHigh: false,
    hasBall: false,
    holdTime: 0,
    cooldown: 0,
    threatTime: null,
    readError: 0,
  };
}

export function stepKeeper(
  keeper: KeeperState,
  ball: BallState,
  h: number,
  random: () => number,
  events: KeeperEvent[],
  /** Quem controla o goleiro; sem isso, é a IA. */
  control?: KeeperIntent,
): void {
  keeper.modeTime += h;
  keeper.cooldown = Math.max(0, keeper.cooldown - h);
  const idle: KeeperIntent = { move: { x: 0, z: 0 }, dive: 0 };
  const intent = keeper.hasBall ? idle : (control ?? decide(keeper, ball, h, random));

  if (keeper.mode === "ready") {
    if (intent.dive !== 0) startDive(keeper, intent.dive, events, intent.high ?? false);
    else walk(keeper, intent, ball, h);
  }
  if (keeper.mode !== "ready") updateDive(keeper, h);

  if (keeper.hasBall) holdBall(keeper, ball, h, events);
  else if (keeper.cooldown === 0 && ball.inGoal === 0) touchBall(keeper, ball, random, events);
}

// ------------------------------------------------------------------ decisão (IA)

/**
 * Lê o lance: se a bola vem em direção ao gol, prevê onde ela cruza a linha
 * do goleiro (com um erro sorteado) e, depois do tempo de reação, anda até
 * lá ou mergulha. Sem perigo, fica entre a bola e o meio do gol.
 */
function decide(keeper: KeeperState, ball: BallState, h: number, random: () => number): KeeperIntent {
  const { side, position: k } = keeper;
  const b = ball.position;
  const v = ball.velocity;
  const towardGoal = side * v.x;
  const speed = Math.hypot(v.x, v.y, v.z);

  // Mais rápido que alguém conduzindo (5,6 m/s): é chute ou passe, não condução.
  const isShot = towardGoal > SHOT_SPEED && side * b.x < side * k.x && ball.inGoal === 0;
  if (!isShot) {
    keeper.threatTime = null;
    return position(keeper, ball);
  }
  if (keeper.threatTime === null) {
    keeper.threatTime = 0;
    keeper.readError = (random() * 2 - 1) * KEEPER.readError * Math.min(1, speed / 24);
  } else {
    keeper.threatTime += h;
  }
  if (keeper.threatTime < KEEPER.reactionTime) return { move: { x: 0, z: 0 }, dive: 0 };

  const time = (k.x - b.x) / v.x; // quando a bola chega no plano do goleiro
  const z = b.z + v.z * time + keeper.readError;
  const y = Math.max(BALL.radius, b.y + v.y * time - 0.5 * BALL.gravity * time * time);
  const onTarget = Math.abs(z) < GOAL.halfWidth + 0.6 && y < GOAL.height + 0.6;
  const dz = z - k.z;
  const walkReach = KEEPER.speed * time + KEEPER.reach;

  if (onTarget && Math.abs(dz) > walkReach && time < KEEPER.diveFlight + 0.3) {
    return { move: { x: 0, z: 0 }, dive: dz > 0 ? 1 : -1 };
  }
  return { move: { x: 0, z: clamp(dz / 0.3, -1, 1) }, dive: 0 };
}

/** Posicionamento sem perigo; bola solta e devagar na área pequena: vai buscar. */
function position(keeper: KeeperState, ball: BallState): KeeperIntent {
  const { side, position: k } = keeper;
  const b = ball.position;
  const ballSpeed = Math.hypot(ball.velocity.x, ball.velocity.z);
  const inMyArea =
    side * b.x > PITCH.halfLength - KEEPER.maxDepth - 1 && Math.abs(b.z) < KEEPER.maxLateral + 1 && b.y < 0.6;

  // Bola solta ou conduzida (até a velocidade de quem corre com ela): ele sai para pegar.
  const target =
    inMyArea && ballSpeed < SHOT_SPEED + 0.5 && keeper.cooldown === 0
      ? { x: b.x, z: b.z }
      : { x: homeX(side), z: clamp(b.z * 0.3, -2, 2) };
  const dx = target.x - k.x;
  const dz = target.z - k.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 0.1) return { move: { x: 0, z: 0 }, dive: 0 };
  const amount = Math.min(1, distance / 0.6);
  return { move: { x: (dx / distance) * amount, z: (dz / distance) * amount }, dive: 0 };
}

// ------------------------------------------------------------------ corpo (física)

function walk(keeper: KeeperState, intent: KeeperIntent, ball: BallState, h: number): void {
  const { side, position: p, velocity: v } = keeper;
  const dvx = intent.move.x * KEEPER.speed - v.x;
  const dvz = intent.move.z * KEEPER.speed - v.z;
  const dv = Math.hypot(dvx, dvz);
  const k = dv > KEEPER.acceleration * h ? (KEEPER.acceleration * h) / dv : 1;
  v.x += dvx * k;
  v.z += dvz * k;

  const lineSide = side * (PITCH.halfLength - 0.3);
  const areaSide = side * (PITCH.halfLength - KEEPER.maxDepth);
  p.x = clamp(p.x + v.x * h, Math.min(lineSide, areaSide), Math.max(lineSide, areaSide));
  p.z = clamp(p.z + v.z * h, -KEEPER.maxLateral, KEEPER.maxLateral);

  // Sempre de frente para a bola.
  const target = Math.atan2(ball.position.x - p.x, ball.position.z - p.z);
  keeper.facing += clamp(angleDelta(keeper.facing, target), -10 * h, 10 * h);
}

/** Mergulha já para um lado (o "chute" do goleiro no pênalti). Devolve o evento, se mergulhou. */
export function diveNow(keeper: KeeperState, dir: 1 | -1, high = false): KeeperEvent | null {
  if (keeper.mode !== "ready" || keeper.hasBall) return null;
  const events: KeeperEvent[] = [];
  startDive(keeper, dir, events, high);
  return events[0] ?? null;
}

function startDive(keeper: KeeperState, dir: 1 | -1, events: KeeperEvent[], high = false): void {
  keeper.mode = "diving";
  keeper.modeTime = 0;
  keeper.diveDir = dir;
  keeper.diveHigh = high;
  keeper.velocity = vec3(0, 0, dir * KEEPER.diveSpeed);
  keeper.facing = keeper.side === 1 ? -Math.PI / 2 : Math.PI / 2; // de frente para o campo
  events.push({ type: "keeperDive", dir });
}

function updateDive(keeper: KeeperState, h: number): void {
  const p = keeper.position;
  if (keeper.mode === "diving") {
    p.z = clamp(p.z + keeper.velocity.z * h, -KEEPER.maxLateral - 1, KEEPER.maxLateral + 1);
    if (keeper.modeTime >= KEEPER.diveFlight) setMode(keeper, "down");
  } else if (keeper.mode === "down" && keeper.modeTime >= KEEPER.diveDown) {
    setMode(keeper, "recovering");
  } else if (keeper.mode === "recovering" && keeper.modeTime >= KEEPER.diveRecover) {
    setMode(keeper, "ready");
  }
}

function setMode(keeper: KeeperState, mode: Mode): void {
  keeper.mode = mode;
  keeper.modeTime = 0;
  keeper.velocity = vec3();
}

/**
 * O corpo como um "bastão" grosso dos pés até as mãos. Em pé, ele fica
 * vertical (braços para cima); na ponte, tomba para o lado do mergulho,
 * do mesmo jeito que a animação.
 */
export function keeperReach(keeper: KeeperState): { from: Vec3; to: Vec3 } {
  const p = keeper.position;
  const maxTilt = keeper.diveHigh ? 1.1 : 1.45;
  let tilt = 0;
  if (keeper.mode === "diving") tilt = Math.min(1, (keeper.modeTime / KEEPER.diveFlight) * 1.3) * maxTilt;
  if (keeper.mode === "down") tilt = 1.45;
  const length = KEEPER.handHeight - KEEPER.reach;
  const jump = keeper.diveHigh ? 0.42 : 0.35;
  const lift = keeper.mode === "diving" ? jump * Math.sin((Math.PI * keeper.modeTime) / KEEPER.diveFlight) : 0;
  return {
    from: vec3(p.x, 0.25 + lift, p.z),
    to: vec3(p.x, 0.25 + lift + Math.cos(tilt) * length, p.z + keeper.diveDir * Math.sin(tilt) * length),
  };
}

/** Bola encostou no corpo: segura se não vier forte demais; senão, espalma. */
function touchBall(keeper: KeeperState, ball: BallState, random: () => number, events: KeeperEvent[]): void {
  if (keeper.mode === "recovering") return;
  const { from, to } = keeperReach(keeper);
  const b = ball.position;
  const ab = vec3(to.x - from.x, to.y - from.y, to.z - from.z);
  const t = clamp(((b.x - from.x) * ab.x + (b.y - from.y) * ab.y + (b.z - from.z) * ab.z) / (ab.x ** 2 + ab.y ** 2 + ab.z ** 2), 0, 1);
  const closest = vec3(from.x + ab.x * t, from.y + ab.y * t, from.z + ab.z * t);
  const offset = vec3(b.x - closest.x, b.y - closest.y, b.z - closest.z);
  const distance = Math.hypot(offset.x, offset.y, offset.z);
  if (distance > KEEPER.reach + BALL.radius) return;

  const v = ball.velocity;
  const speed = Math.hypot(v.x, v.y, v.z);
  // Quanto mais forte, menor a chance de segurar; deitado no chão, segura menos.
  const grip = keeper.mode === "ready" ? 1 : 0.75;
  if (speed < KEEPER.catchSpeed * grip * (0.6 + 0.4 * random())) {
    keeper.hasBall = true;
    keeper.holdTime = 0;
    ball.held = true;
    keeper.threatTime = null;
    events.push({ type: "keeperCatch", speed });
    return;
  }

  // Espalmar: a bola volta para o campo, perde força e sobe um pouco.
  const n = distance > 1e-6 ? vec3(offset.x / distance, offset.y / distance, offset.z / distance) : vec3(-keeper.side, 0, 0);
  const out = speed * 0.4;
  ball.velocity = vec3(
    -keeper.side * Math.max(Math.abs(n.x) * out, 3),
    Math.max(2.5, n.y * out),
    n.z * out + keeper.diveDir * (random() - 0.3) * 3,
  );
  keeper.cooldown = 0.35;
  keeper.threatTime = null;
  events.push({ type: "keeperParry", speed });
}

function holdBall(keeper: KeeperState, ball: BallState, h: number, events: KeeperEvent[]): void {
  const { to } = keeperReach(keeper);
  const p = keeper.position;
  // Nas mãos: na ponte, na ponta dos braços; em pé, junto ao peito.
  const hands =
    keeper.mode === "ready"
      ? vec3(p.x + Math.sin(keeper.facing) * 0.35, 1.05, p.z + Math.cos(keeper.facing) * 0.35)
      : to;
  ball.position = hands;
  ball.velocity = vec3();
  ball.inGoal = 0;

  if (keeper.mode !== "ready") return;
  keeper.holdTime += h;
  if (keeper.holdTime < KEEPER.holdTime) return;

  // Reposição: lança a bola com a mão para o campo.
  const dir = -keeper.side;
  ball.velocity = vec3(dir * KEEPER.throwSpeed, 2.5, -p.z * 0.4);
  ball.position = vec3(p.x + dir * 0.5, 1.2, p.z);
  keeper.hasBall = false;
  ball.held = false;
  keeper.cooldown = KEEPER.releaseCooldown;
  events.push({ type: "keeperThrow" });
}
