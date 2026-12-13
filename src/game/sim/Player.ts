import { isRolling, type BallState } from "./Ball";
import { BALL, BOARDS, DRIBBLE, GOAL, KICK, PITCH, PLAYER } from "./constants";
import type { PlayerIntent } from "./intent";
import { angleDelta, clamp, groundDistance, vec3, type Vec3 } from "./vec";

export type PlayerEvent =
  /** Soltou o botão: começa o movimento do chute (a animação toca agora). */
  | { type: "kickStart"; power: number }
  /** O pé pegou na bola. */
  | { type: "kickContact"; power: number; speed: number };

export interface PlayerState {
  /** Posição no chão (y é sempre 0 nos pés). */
  position: Vec3;
  velocity: Vec3;
  /** Para onde o boneco olha, em radianos: 0 = +z, π/2 = +x. */
  facing: number;
  /** Força acumulada enquanto segura o chute (0 a 1), ou null se não está carregando. */
  charge: number | null;
  /** Tempo desde que soltou o chute (null = não está chutando). */
  kickTime: number | null;
  kickPower: number;
  /** Tempo restante sem poder dominar a bola (logo depois de chutar). */
  controlCooldown: number;
  /** A bola está colada no pé (conduzindo). */
  hasBall: boolean;
  wasKickHeld: boolean;
}

export function createPlayer(x = 0, z = 0, facing = Math.PI / 2): PlayerState {
  return {
    position: vec3(x, 0, z),
    velocity: vec3(),
    facing,
    charge: null,
    kickTime: null,
    kickPower: 0,
    controlCooldown: 0,
    hasBall: false,
    wasKickHeld: false,
  };
}

/** Onde fica o pé que conduz a bola: um pouco à frente, na direção em que olha. */
export function footPoint(player: PlayerState): Vec3 {
  return vec3(
    player.position.x + Math.sin(player.facing) * PLAYER.footReach,
    BALL.radius,
    player.position.z + Math.cos(player.facing) * PLAYER.footReach,
  );
}

export function stepPlayer(
  player: PlayerState,
  intent: PlayerIntent,
  ball: BallState,
  h: number,
  events: PlayerEvent[],
): void {
  updateKickButton(player, intent, h, events);
  move(player, intent, h);
  if (player.kickTime !== null) updateKick(player, intent, ball, h, events);
  player.controlCooldown = Math.max(0, player.controlCooldown - h);
  dribble(player, ball, h);
  if (!player.hasBall && !ball.held) bumpBall(player, ball);
}

/** Segurar enche a barra; soltar começa o chute com a força acumulada. */
function updateKickButton(player: PlayerState, intent: PlayerIntent, h: number, events: PlayerEvent[]): void {
  const pressed = intent.kick && !player.wasKickHeld;
  const released = !intent.kick && player.wasKickHeld;
  player.wasKickHeld = intent.kick;

  if (pressed && player.kickTime === null) player.charge = 0;
  if (player.charge !== null && intent.kick) {
    player.charge = Math.min(1, player.charge + h / KICK.chargeTime);
  }
  if (released && player.charge !== null) {
    player.kickPower = player.charge;
    player.charge = null;
    player.kickTime = 0;
    events.push({ type: "kickStart", power: player.kickPower });
  }
}

function move(player: PlayerState, intent: PlayerIntent, h: number): void {
  const amount = Math.min(1, Math.hypot(intent.move.x, intent.move.z));
  let topSpeed = player.hasBall ? PLAYER.dribbleSpeed : PLAYER.maxSpeed;
  if (player.kickTime !== null) topSpeed *= 0.3; // quase para para chutar
  else if (player.charge !== null) topSpeed *= 0.85;

  const scale = amount > 0 ? (topSpeed * amount) / Math.hypot(intent.move.x, intent.move.z) : 0;
  const dvx = intent.move.x * scale - player.velocity.x;
  const dvz = intent.move.z * scale - player.velocity.z;
  const dv = Math.hypot(dvx, dvz);
  const maxDv = PLAYER.acceleration * h;
  const k = dv > maxDv ? maxDv / dv : 1;
  player.velocity.x += dvx * k;
  player.velocity.z += dvz * k;

  const p = player.position;
  p.x = clamp(p.x + player.velocity.x * h, -BOARDS.x + PLAYER.radius, BOARDS.x - PLAYER.radius);
  p.z = clamp(p.z + player.velocity.z * h, -BOARDS.z + PLAYER.radius, BOARDS.z - PLAYER.radius);
  keepOutOfGoals(p);

  if (amount > 0.1) {
    const target = Math.atan2(intent.move.x, intent.move.z);
    const turn = angleDelta(player.facing, target);
    const maxTurn = (player.hasBall ? PLAYER.dribbleTurnRate : PLAYER.turnRate) * h;
    player.facing += clamp(turn, -maxTurn, maxTurn);
  }
}

/**
 * O jogador não entra no gol (nem pela boca, nem atravessando a rede): o
 * gol é uma caixa sólida para ele, e quem chega nela é empurrado para fora
 * pelo lado mais perto. Gol só de chute, ou com a bola rolando para dentro.
 */
function keepOutOfGoals(p: Vec3): void {
  const r = PLAYER.radius;
  const depth = Math.abs(p.x);
  const front = PITCH.halfLength - r;
  const back = PITCH.halfLength + GOAL.depth + r;
  const side = GOAL.halfWidth + r;
  if (depth <= front || depth >= back || Math.abs(p.z) >= side) return;
  const toFront = depth - front;
  const toBack = back - depth;
  const toSide = side - Math.abs(p.z);
  const shortest = Math.min(toFront, toBack, toSide);
  if (shortest === toFront) p.x = Math.sign(p.x) * front;
  else if (shortest === toBack) p.x = Math.sign(p.x) * back;
  else p.z = Math.sign(p.z || 1) * side;
}

function updateKick(player: PlayerState, intent: PlayerIntent, ball: BallState, h: number, events: PlayerEvent[]): void {
  const before = player.kickTime ?? 0;
  const now = before + h;
  player.kickTime = now >= KICK.duration ? null : now;
  if (before >= KICK.windup || now < KICK.windup) return;

  // Momento do toque: o chute vai para onde o direcional aponta (ou para a frente).
  const aim = Math.hypot(intent.move.x, intent.move.z) > 0.2 ? Math.atan2(intent.move.x, intent.move.z) : player.facing;
  player.facing = aim;
  const foot = footPoint(player);
  if (ball.held || groundDistance(foot, ball.position) > KICK.reach || ball.position.y > 0.9) return;

  const power = player.kickPower;
  const speed = KICK.minSpeed + (KICK.maxSpeed - KICK.minSpeed) * power;
  const lift = speed * (0.03 + 0.2 * power); // chute forte sobe mais
  ball.velocity = vec3(Math.sin(aim) * speed, lift, Math.cos(aim) * speed);
  ball.position.y = Math.max(ball.position.y, BALL.radius + 0.01);
  player.hasBall = false;
  player.controlCooldown = KICK.controlCooldown;
  events.push({ type: "kickContact", power, speed });
}

/**
 * Conduzir: com a bola perto do pé e rolando devagar, ela é "puxada" para
 * ficar logo à frente do jogador. Não é colar a bola: ela continua sendo
 * física, só que o pé corrige a velocidade dela a cada passo.
 */
function dribble(player: PlayerState, ball: BallState, h: number): void {
  const foot = footPoint(player);
  const relativeSpeed = Math.hypot(ball.velocity.x - player.velocity.x, ball.velocity.z - player.velocity.z);
  const canControl =
    player.controlCooldown === 0 &&
    !ball.held &&
    player.kickTime === null &&
    ball.inGoal === 0 &&
    ball.position.y < DRIBBLE.maxHeight &&
    groundDistance(foot, ball.position) < DRIBBLE.controlRadius &&
    relativeSpeed < DRIBBLE.maxRelativeSpeed;

  player.hasBall = canControl;
  if (!canControl) return;

  const targetX = player.velocity.x + (foot.x - ball.position.x) * DRIBBLE.pull;
  const targetZ = player.velocity.z + (foot.z - ball.position.z) * DRIBBLE.pull;
  const grip = 1 - Math.exp(-DRIBBLE.grip * h);
  ball.velocity.x += (targetX - ball.velocity.x) * grip;
  ball.velocity.z += (targetZ - ball.velocity.z) * grip;
  if (!isRolling(ball) && ball.velocity.y > 0) ball.velocity.y *= 0.5; // amortece no peito do pé
}

/** Sem domínio, a bola bate no corpo (um cilindro) e volta. */
function bumpBall(player: PlayerState, ball: BallState): void {
  const p = ball.position;
  if (p.y > PLAYER.height + BALL.radius) return;
  const dx = p.x - player.position.x;
  const dz = p.z - player.position.z;
  const distance = Math.hypot(dx, dz);
  const minDistance = PLAYER.radius + BALL.radius;
  if (distance >= minDistance || distance < 1e-6) return;

  const nx = dx / distance;
  const nz = dz / distance;
  p.x += nx * (minDistance - distance);
  p.z += nz * (minDistance - distance);
  const approach = (ball.velocity.x - player.velocity.x) * nx + (ball.velocity.z - player.velocity.z) * nz;
  if (approach < 0) {
    ball.velocity.x -= 1.4 * approach * nx;
    ball.velocity.z -= 1.4 * approach * nz;
  }
}
