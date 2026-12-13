import { isRolling, type BallState } from "./Ball";
import { BALL, BOARDS, DRIBBLE, GOAL, KICK, PITCH, PLAYER } from "./constants";
import type { PassStyle, PlayerIntent } from "./intent";
import { angleDelta, clamp, groundDistance, vec3, type Vec3 } from "./vec";

/** `who` diz qual jogador foi (na partida há vários; no treino, fica vazio). */
export type PlayerEvent =
  /** Soltou o botão: começa o movimento do chute (a animação toca agora). */
  | { type: "kickStart"; power: number; who?: string }
  /** O pé pegou na bola. */
  | { type: "kickContact"; power: number; speed: number; pass?: boolean; who?: string };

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
  wasPassHeld: boolean;
  /** Passe em andamento: o ponto para onde a bola vai no toque, e o tipo de passe. */
  passTarget: { x: number; z: number; style: PassStyle } | null;
  /** Outro jogador está com a bola: este não pode dominá-la (só disputar). */
  blocked: boolean;
  /** Correndo no sprint (a bola vai mais à frente do pé). */
  sprinting: boolean;
  /** Esperando um passe: consegue dominar bola mais forte (o "primeiro toque"). */
  receiving: boolean;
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
    wasPassHeld: false,
    passTarget: null,
    blocked: false,
    sprinting: false,
    receiving: false,
  };
}

/** Onde fica o pé que conduz a bola: um pouco à frente, na direção em que olha. */
export function footPoint(player: PlayerState): Vec3 {
  const reach = PLAYER.footReach * (player.sprinting && player.hasBall ? 1.4 : 1);
  return vec3(
    player.position.x + Math.sin(player.facing) * reach,
    BALL.radius,
    player.position.z + Math.cos(player.facing) * reach,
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
  updatePassButton(player, intent, events);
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

/** Passe: um toque, sai na hora, rasteiro, no ponto que o modo de jogo escolheu. */
function updatePassButton(player: PlayerState, intent: PlayerIntent, events: PlayerEvent[]): void {
  const pressed = intent.pass !== null && !player.wasPassHeld;
  player.wasPassHeld = intent.pass !== null;
  if (!pressed || !intent.pass || !intent.passTarget || player.kickTime !== null || player.charge !== null) return;
  player.passTarget = { ...intent.passTarget, style: intent.pass };
  player.kickPower = 0;
  player.kickTime = 0;
  events.push({ type: "kickStart", power: 0 });
}

function move(player: PlayerState, intent: PlayerIntent, h: number): void {
  const amount = Math.min(1, Math.hypot(intent.move.x, intent.move.z));
  let topSpeed = player.hasBall ? PLAYER.dribbleSpeed : PLAYER.maxSpeed;
  player.sprinting = intent.sprint && Math.hypot(intent.move.x, intent.move.z) > 0.3;
  if (player.sprinting) topSpeed *= PLAYER.sprintBoost;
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

  // Momento do toque: o chute vai para onde o direcional aponta (ou para a frente);
  // o passe, para o colega.
  const pass = player.passTarget;
  player.passTarget = null;
  const aim = pass
    ? Math.atan2(pass.x - ball.position.x, pass.z - ball.position.z)
    : Math.hypot(intent.move.x, intent.move.z) > 0.2
      ? Math.atan2(intent.move.x, intent.move.z)
      : player.facing;
  // O alcance é medido antes de virar o corpo: chutar/passar de lado também pega a bola.
  const foot = footPoint(player);
  player.facing = aim;
  if (ball.held || groundDistance(foot, ball.position) > KICK.reach || ball.position.y > 0.9) return;

  if (pass) {
    const distance = Math.hypot(pass.x - ball.position.x, pass.z - ball.position.z);
    let speed: number;
    if (pass.style === "alto") {
      // Por cima: velocidade no chão pela distância e subida para cair no ponto.
      speed = clamp(7 + distance * 0.35, 9, 17);
      const time = distance / speed;
      ball.velocity = vec3(Math.sin(aim) * speed, 0.5 * BALL.gravity * time * 1.08, Math.cos(aim) * speed);
    } else {
      // Rasteiro, mais forte quanto mais longe (a grama freia a bola no caminho).
      speed = clamp(3 + distance * 0.9, 6, 15);
      ball.velocity = vec3(Math.sin(aim) * speed, 0.6, Math.cos(aim) * speed);
    }
    ball.position.y = Math.max(ball.position.y, BALL.radius + 0.01);
    player.hasBall = false;
    player.controlCooldown = KICK.controlCooldown;
    events.push({ type: "kickContact", power: 0, speed, pass: true });
    return;
  }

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
    !player.blocked &&
    player.controlCooldown === 0 &&
    !ball.held &&
    // Até o pé tocar (windup), a bola continua no pé; senão ela escapa antes do chute.
    (player.kickTime === null || player.kickTime < KICK.windup) &&
    ball.inGoal === 0 &&
    ball.position.y < DRIBBLE.maxHeight &&
    groundDistance(foot, ball.position) < DRIBBLE.controlRadius &&
    relativeSpeed < (player.receiving ? DRIBBLE.receiveSpeed : DRIBBLE.maxRelativeSpeed);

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
