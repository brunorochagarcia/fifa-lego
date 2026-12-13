import { createBall, resetBall, stepBall, type BallEvent } from "./Ball";
import { BALL, GOAL, KICK, PITCH, PLAYER, SIM_STEP } from "./constants";
import { createKeeper, diveNow, stepKeeper, type KeeperEvent, type KeeperIntent } from "./Goalkeeper";
import type { PlayerIntent } from "./intent";
import { createPlayer } from "./Player";
import { createRandom } from "./random";
import { clamp, vec3 } from "./vec";
import { takeSnapshot, type GameEvent, type Snapshot, type World } from "./world";

/** "shoot" = você bate; "defend" = você é o goleiro e a IA bate. */
export type Turn = "shoot" | "defend";
export type ShotResult = "goal" | "saved" | "post" | "miss";
/** treino: você bate 5; disputa: 5 para cada lado, alternando, e morte súbita. */
export type PenaltyFormat = "treino" | "disputa";

export type PenaltyEvent =
  | { type: "penaltySetup"; turn: Turn; number: number }
  | { type: "penaltyResult"; turn: Turn; result: ShotResult }
  | { type: "shootoutOver"; user: number; rival: number };

export interface PenaltyKick {
  turn: Turn;
  result: ShotResult;
}

type Phase = "setup" | "aim" | "runup" | "flight" | "result" | "over";

/** Um chute decidido: alvo no plano da linha do gol (z para o lado, y para cima) e força (0 a 1). */
interface Shot {
  z: number;
  y: number;
  power: number;
}

export const SHOTS_PER_SIDE = 5;
export const PENALTY_SPOT_X = PITCH.halfLength - PITCH.penaltySpot;
const GOAL_LINE_X = PITCH.halfLength;

const SETUP_TIME = 1.2;
const RESULT_TIME = 2.3;
const FLIGHT_TIMEOUT = 3.5;
/** Corrida: começa atrás e de lado da bola, como um batedor de verdade. */
const RUNUP = { back: 2.3, side: -0.9, speed: 4.2 };
/** Mira: anda com o direcional e pode passar um pouco do gol (para errar de verdade). */
export const AIM = { speed: 2.6, maxZ: GOAL.halfWidth + 0.8, minY: 0.25, maxY: GOAL.height + 0.8, startY: 0.8 };
const SHOT = { minSpeed: 11, maxSpeed: 27, chargeTime: 1.0 };
/** Quanto mais força, menos precisão (em metros): o "isolou!" dos pênaltis. */
export const shotSpread = (power: number): number => 0.08 + 0.85 * power ** 3;
/** Goleiro na linha: pode se mexer só um pouco antes da cobrança. */
const KEEPER_LINE = { maxLateral: 1.2, speed: 0.6 };
/** Chance de o goleiro da IA "ler" o batedor e ir no canto certo. */
const READ_CHANCE = 0.1;
/** O goleiro às vezes sai um pouco atrasado (s): nem todo canto certo vira defesa. */
const MAX_DIVE_DELAY = 0.15;
/** Acima disso (m) o goleiro faz a ponte alta. */
const HIGH_SHOT = 1.15;

/**
 * Disputa de pênaltis. Usa a mesma bola, o mesmo goleiro e o mesmo relógio
 * de passos fixos do treino livre; o que muda é a "regra" em volta: uma
 * cobrança por vez, em etapas (arrumar → mirar → correr → chutar → julgar).
 */
export class PenaltyShootout implements World {
  readonly ball = createBall();
  readonly player = createPlayer(PENALTY_SPOT_X - RUNUP.back, RUNUP.side);
  readonly keeper = createKeeper(1);
  previous: Snapshot;
  alpha = 0;
  phase: Phase = "setup";
  turn: Turn = "shoot";
  readonly kicks: PenaltyKick[] = [];
  /** Para onde a mira aponta, no plano da linha do gol. */
  readonly aim = { z: 0, y: AIM.startY };

  private phaseTime = 0;
  private shot: Shot | null = null;
  private shooterDelay = 0;
  private kickClock: number | null = null;
  private touched = false;
  private hitPost = false;
  private goalSeen = false;
  private keeperCommitted = false;
  /** Canto escolhido pelo goleiro da IA, esperando a hora de mergulhar. */
  private plannedDive: { dir: 1 | -1; high: boolean; at: number } | null = null;
  private wasKickHeld = true; // botão já apertado ao abrir não conta como toque
  /** Quantas vezes você bateu em cada lado (-1, 0, 1): o goleiro da IA "aprende". */
  private habits = new Map<number, number>();
  private readonly random: () => number;
  private accumulator = 0;
  private pending: GameEvent[] = [];

  constructor(
    readonly format: PenaltyFormat,
    seed = Date.now(),
  ) {
    this.random = createRandom(seed);
    this.previous = takeSnapshot(this);
    this.restart();
  }

  get score(): { user: number; rival: number } {
    const goals = (turn: Turn): number => this.kicks.filter((k) => k.turn === turn && k.result === "goal").length;
    return { user: goals("shoot"), rival: goals("defend") };
  }

  /** Você está mirando (mostra a mira e a barra de força). */
  get aiming(): boolean {
    return this.phase === "aim" && this.turn === "shoot";
  }

  restart(): void {
    this.kicks.length = 0;
    this.habits = new Map([
      [-1, 0],
      [0, 0],
      [1, 0],
    ]);
    this.turn = "shoot";
    this.setup(this.pending);
  }

  update(frameDt: number, intent: PlayerIntent): GameEvent[] {
    const events = this.pending;
    this.pending = [];
    this.accumulator = Math.min(this.accumulator + frameDt, 0.25);
    while (this.accumulator >= SIM_STEP) {
      this.accumulator -= SIM_STEP;
      this.previous = takeSnapshot(this);
      this.step(intent, events);
    }
    this.alpha = this.accumulator / SIM_STEP;
    return events;
  }

  private step(intent: PlayerIntent, events: GameEvent[]): void {
    const h = SIM_STEP;
    this.phaseTime += h;
    const pressed = intent.kick && !this.wasKickHeld;
    const released = !intent.kick && this.wasKickHeld;
    this.wasKickHeld = intent.kick;

    if (this.phase === "setup" && this.phaseTime >= SETUP_TIME) this.enter("aim");
    else if (this.phase === "aim") {
      if (this.turn === "shoot") this.aimShot(intent, pressed, released, h);
      else if (this.phaseTime >= this.shooterDelay) this.enter("runup");
    }
    if (this.phase === "runup") this.runUp(h, events);
    else if (this.phase === "flight") this.diveIfTime(events);

    const keeperEvents: KeeperEvent[] = [];
    stepKeeper(this.keeper, this.ball, h, this.random, keeperEvents, this.keeperControl(intent, pressed));
    const ballEvents: BallEvent[] = [];
    stepBall(this.ball, h, ballEvents);

    // O gol avisa a cada passo enquanto a bola está na rede: só o primeiro conta.
    const fresh = [...keeperEvents, ...ballEvents].filter((e) => e.type !== "goal" || !this.goalSeen);
    if (fresh.some((e) => e.type === "goal")) this.goalSeen = true;
    events.push(...fresh);

    if (this.phase === "flight") this.watchFlight(fresh, events);
    else if (this.phase === "result" && this.phaseTime >= RESULT_TIME) this.next(events);
    else if (this.phase === "over" && pressed && this.phaseTime > 1.5) this.restart();
    if (this.pending.length > 0) events.push(...this.pending.splice(0));
  }

  // ---------------------------------------------------------------- etapas

  private enter(phase: Phase): void {
    this.phase = phase;
    this.phaseTime = 0;
  }

  /** Bola na marca, batedor atrás, goleiro na linha. */
  private setup(events: GameEvent[]): void {
    resetBall(this.ball, PENALTY_SPOT_X, 0);
    const start = { x: PENALTY_SPOT_X - RUNUP.back, z: RUNUP.side };
    Object.assign(this.player, createPlayer(start.x, start.z, Math.atan2(PENALTY_SPOT_X - start.x, -start.z)));
    Object.assign(this.keeper, createKeeper(1));
    this.aim.z = 0;
    this.aim.y = AIM.startY;
    this.shot = this.turn === "defend" ? this.planShot() : null;
    this.shooterDelay = 1.0 + this.random() * 1.6;
    this.kickClock = null;
    this.touched = false;
    this.hitPost = false;
    this.goalSeen = false;
    this.keeperCommitted = false;
    this.plannedDive = null;
    this.enter("setup");
    this.previous = takeSnapshot(this);
    const number = this.kicks.filter((k) => k.turn === this.turn).length + 1;
    events.push({ type: "reset" }, { type: "penaltySetup", turn: this.turn, number });
  }

  /** Direcional mexe a mira; segurar o chute enche a força; soltar começa a corrida. */
  private aimShot(intent: PlayerIntent, pressed: boolean, released: boolean, h: number): void {
    // Com a câmera atrás do batedor, "para frente" no campo (+x) é "para cima" na tela.
    this.aim.z = clamp(this.aim.z + intent.move.z * AIM.speed * h, -AIM.maxZ, AIM.maxZ);
    this.aim.y = clamp(this.aim.y + intent.move.x * AIM.speed * h, AIM.minY, AIM.maxY);
    const p = this.player;
    if (pressed) p.charge = 0;
    if (p.charge !== null && intent.kick) p.charge = Math.min(1, p.charge + h / SHOT.chargeTime);
    if (released && p.charge !== null) {
      this.shot = { z: this.aim.z, y: this.aim.y, power: p.charge };
      p.charge = null;
      this.enter("runup");
    }
  }

  /** Corre até ficar ao lado da bola, faz o movimento do chute e bate. */
  private runUp(h: number, events: GameEvent[]): void {
    const shot = this.shot;
    if (!shot) return;
    const p = this.player;
    const b = this.ball.position;
    const angle = Math.atan2(GOAL_LINE_X - b.x, shot.z - b.z);

    if (this.kickClock === null) {
      // Pé de apoio: atrás da bola e um pouco à direita do batedor (o lado de
      // onde ele veio), deixando a bola à vista da câmera.
      const back = PLAYER.footReach * 0.75;
      const side = 0.45;
      const plant = {
        x: b.x - Math.sin(angle) * back + Math.cos(angle) * side,
        z: b.z - Math.cos(angle) * back - Math.sin(angle) * side,
      };
      const dx = plant.x - p.position.x;
      const dz = plant.z - p.position.z;
      const distance = Math.hypot(dx, dz);
      const step = RUNUP.speed * h;
      if (distance > step) {
        p.velocity = vec3((dx / distance) * RUNUP.speed, 0, (dz / distance) * RUNUP.speed);
        p.position.x += (dx / distance) * step;
        p.position.z += (dz / distance) * step;
        p.facing = Math.atan2(dx, dz);
        return;
      }
      p.position.x = plant.x;
      p.position.z = plant.z;
      p.velocity = vec3();
      p.facing = angle;
      this.kickClock = 0;
      events.push({ type: "kickStart", power: shot.power });
      return;
    }

    this.kickClock += h;
    if (this.kickClock < KICK.windup) return;
    const speed = this.strike(shot);
    events.push({ type: "kickContact", power: shot.power, speed });
    this.enter("flight");
    if (this.turn === "shoot") this.keeperGuess(shot, events);
  }

  /** Calcula a velocidade da bola para passar pelo alvo (com o erro da força). */
  private strike(shot: Shot): number {
    const b = this.ball.position;
    const spread = shotSpread(shot.power);
    const z = shot.z + this.gauss() * spread;
    // Erro para cima é mais comum que para baixo: chute forte "sobe".
    const y = Math.max(BALL.radius, shot.y + (this.gauss() * 0.5 + Math.abs(this.gauss()) * 0.7) * spread);
    const dx = GOAL_LINE_X - b.x;
    const dz = z - b.z;
    const distance = Math.hypot(dx, dz);
    const speed = SHOT.minSpeed + (SHOT.maxSpeed - SHOT.minSpeed) * shot.power;
    // Tempo até a linha, já contando o freio do ar; depois, quanto subir para chegar na altura certa.
    const time = Math.expm1(BALL.airDrag * distance) / (BALL.airDrag * speed);
    const vy = (y - b.y + 0.5 * BALL.gravity * time * time) / time;
    this.ball.velocity = vec3((dx / distance) * speed, vy, (dz / distance) * speed);
    return speed;
  }

  /**
   * Goleiro da IA no pênalti não reage (não daria tempo): na hora do chute
   * ele escolhe um canto. Às vezes "lê" o batedor; senão, aposta, lembrando
   * para onde você costuma bater.
   */
  private keeperGuess(shot: Shot, events: GameEvent[]): void {
    const actual = zoneOf(shot.z);
    let zone: -1 | 0 | 1 = actual;
    if (this.random() >= READ_CHANCE) {
      const zones = [-1, 0, 1] as const;
      const weights = zones.map((z) => (z === 0 ? 0.6 : 1) + 0.4 * (this.habits.get(z) ?? 0));
      let pick = this.random() * weights.reduce((a, b) => a + b, 0);
      zone = zones.find((_, i) => (pick -= weights[i]) < 0) ?? 0;
    }
    this.habits.set(actual, (this.habits.get(actual) ?? 0) + 1);
    if (zone === 0) return; // fica no meio
    // A altura ele vê na hora (a bola subindo): bola alta, ponte alta.
    this.plannedDive = { dir: zone, high: shot.y > HIGH_SHOT, at: this.random() * MAX_DIVE_DELAY };
    this.diveIfTime(events);
  }

  private diveIfTime(events: GameEvent[]): void {
    const plan = this.plannedDive;
    if (!plan || this.phase !== "flight" || this.phaseTime < plan.at) return;
    this.plannedDive = null;
    const event = diveNow(this.keeper, plan.dir, plan.high);
    if (event) events.push(event);
  }

  /** Você no gol: anda um pouco na linha e pula para o lado do direcional ao apertar o chute. */
  private keeperControl(intent: PlayerIntent, pressed: boolean): KeeperIntent | undefined {
    if (this.turn === "shoot") return undefined; // goleiro da IA
    const live = this.phase === "aim" || this.phase === "runup" || this.phase === "flight";
    let z = live ? intent.move.z * KEEPER_LINE.speed : 0;
    const kz = this.keeper.position.z;
    if ((kz > KEEPER_LINE.maxLateral && z > 0) || (kz < -KEEPER_LINE.maxLateral && z < 0)) z = 0;
    let dive: 0 | 1 | -1 = 0;
    if (live && pressed && !this.keeperCommitted && Math.abs(intent.move.z) > 0.3) {
      dive = intent.move.z > 0 ? 1 : -1;
      this.keeperCommitted = true;
    }
    // Direcional também para cima (em direção ao campo, na tela): ponte alta.
    return { move: { x: 0, z }, dive, high: intent.move.x > 0.35 };
  }

  /** Batedor da IA: escolhe canto, altura e força (às vezes no meio). */
  private planShot(): Shot {
    const side = this.random() < 0.5 ? -1 : 1;
    const middle = this.random() < 0.2;
    return {
      z: middle ? (this.random() - 0.5) * 0.8 : side * GOAL.halfWidth * (0.4 + this.random() * 0.45),
      y: 0.3 + this.random() * GOAL.height * 0.6,
      power: 0.3 + this.random() * 0.45,
    };
  }

  /** Acompanha a bola até dar para dizer: gol, defesa, trave ou fora. */
  private watchFlight(stepEvents: GameEvent[], events: GameEvent[]): void {
    for (const event of stepEvents) {
      if (event.type === "goal") return this.finish("goal", events);
      if (event.type === "keeperCatch") return this.finish("saved", events);
      if (event.type === "keeperParry") this.touched = true;
      if (event.type === "post") this.hitPost = true;
    }
    const { position: p, velocity: v } = this.ball;
    const passedLine = p.x > GOAL_LINE_X + BALL.radius && this.ball.inGoal === 0;
    const cameBack = (this.touched || this.hitPost) && v.x < 0;
    const stopped = Math.hypot(v.x, v.y, v.z) < 0.5;
    if (passedLine || cameBack || stopped || this.phaseTime > FLIGHT_TIMEOUT) {
      this.finish(this.touched ? "saved" : this.hitPost ? "post" : "miss", events);
    }
  }

  private finish(result: ShotResult, events: GameEvent[]): void {
    this.kicks.push({ turn: this.turn, result });
    events.push({ type: "penaltyResult", turn: this.turn, result });
    this.enter("result");
  }

  private next(events: GameEvent[]): void {
    if (this.decided()) {
      this.enter("over");
      events.push({ type: "shootoutOver", ...this.score });
      return;
    }
    if (this.format === "disputa") this.turn = this.turn === "shoot" ? "defend" : "shoot";
    this.setup(events);
  }

  /**
   * Acabou? No treino, depois de 5. Na disputa, quando um lado não alcança
   * mais o outro, nem com todas as cobranças que faltam (cada lado tem 5;
   * empatou, segue uma a uma até alguém errar).
   */
  private decided(): boolean {
    const taken = (turn: Turn): number => this.kicks.filter((k) => k.turn === turn).length;
    if (this.format === "treino") return taken("shoot") >= SHOTS_PER_SIDE;
    const { user, rival } = this.score;
    const rounds = Math.max(SHOTS_PER_SIDE, taken("shoot"), taken("defend"));
    return user + (rounds - taken("shoot")) < rival || rival + (rounds - taken("defend")) < user;
  }

  /** Sorteio com forma de sino (mais perto de 0), desvio ~1. */
  private gauss(): number {
    return (this.random() + this.random() + this.random() - 1.5) * 2;
  }
}

function zoneOf(z: number): -1 | 0 | 1 {
  if (z > 0.7) return 1;
  if (z < -0.7) return -1;
  return 0;
}
