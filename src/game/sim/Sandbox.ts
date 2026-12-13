import { createBall, resetBall, stepBall, type BallEvent, type BallState, type Side } from "./Ball";
import { PLAYER, SIM_STEP } from "./constants";
import { createKeeper, stepKeeper, type KeeperEvent, type KeeperState } from "./Goalkeeper";
import { IDLE_INTENT, type PlayerIntent } from "./intent";
import { createRandom } from "./random";
import { createPlayer, stepPlayer, type PlayerEvent, type PlayerState } from "./Player";
import { takeSnapshot, type GameEvent, type Snapshot, type World } from "./world";

export type SandboxEvent = GameEvent;

const CELEBRATION_TIME = 3;
const KICKOFF_PLAYER_X = -2.5;
/** Acima disso (m/s), bola pega pelo goleiro conta como defesa. */
const SAVE_SPEED = 7;

/**
 * O mundo do M1: um jogador, um goleiro (IA, no gol da direita), uma bola
 * e um campo. Roda sempre em passos
 * fixos de 1/60 s (o "relógio do jogo"), não importa se a tela desenha a
 * 30, 60 ou 120 quadros por segundo.
 */
export class Sandbox implements World {
  readonly ball: BallState = createBall();
  readonly player: PlayerState = createPlayer(KICKOFF_PLAYER_X, 0);
  readonly keeper: KeeperState = createKeeper(1);
  private readonly random: () => number;
  previous: Snapshot = this.snapshot();
  /** Fração (0 a 1) do caminho entre o passo anterior e o atual. */
  alpha = 0;
  /** Gol que acabou de sair e o tempo restante da comemoração. */
  goal: { side: Side; timeLeft: number } | null = null;
  /** Placar do desafio contra o goleiro: gols nele × defesas dele. */
  readonly stats = { goals: 0, saves: 0 };

  private accumulator = 0;

  constructor(seed = Date.now()) {
    this.random = createRandom(seed);
  }

  update(frameDt: number, intent: PlayerIntent): SandboxEvent[] {
    const events: SandboxEvent[] = [];
    this.accumulator = Math.min(this.accumulator + frameDt, 0.25); // evita "espiral" após travadas
    while (this.accumulator >= SIM_STEP) {
      this.accumulator -= SIM_STEP;
      this.previous = this.snapshot();
      this.step(this.goal ? IDLE_INTENT : intent, events);
    }
    this.alpha = this.accumulator / SIM_STEP;
    return events;
  }

  private step(intent: PlayerIntent, events: SandboxEvent[]): void {
    const playerEvents: PlayerEvent[] = [];
    stepPlayer(this.player, intent, this.ball, SIM_STEP, playerEvents);
    const ballEvents: BallEvent[] = [];
    stepBall(this.ball, SIM_STEP, ballEvents);
    const keeperEvents: KeeperEvent[] = [];
    if (this.goal) {
      // Bola morta depois do gol: o goleiro não "defende" a bola que volta da rede.
      this.keeper.cooldown = Math.max(this.keeper.cooldown, SIM_STEP * 2);
      stepKeeper(this.keeper, this.ball, SIM_STEP, this.random, keeperEvents, { move: { x: 0, z: 0 }, dive: 0 });
    } else {
      stepKeeper(this.keeper, this.ball, SIM_STEP, this.random, keeperEvents);
    }
    for (const event of keeperEvents) {
      // Só conta defesa de chute (bola rápida), não pegar uma bola rolando.
      if ((event.type === "keeperCatch" || event.type === "keeperParry") && event.speed > SAVE_SPEED) this.stats.saves++;
    }
    this.separatePlayers();
    events.push(...playerEvents, ...keeperEvents);

    for (const event of ballEvents) {
      if (event.type !== "goal") events.push(event);
      else if (!this.goal) {
        this.goal = { side: event.side, timeLeft: CELEBRATION_TIME };
        if (event.side === this.keeper.side) this.stats.goals++;
        events.push(event);
      }
    }

    if (this.goal) {
      this.goal.timeLeft -= SIM_STEP;
      if (this.goal.timeLeft <= 0) {
        this.kickoff();
        events.push({ type: "reset" });
      }
    }
  }

  /** Bola no meio de campo e jogador logo atrás dela. */
  kickoff(): void {
    this.goal = null;
    resetBall(this.ball);
    Object.assign(this.player, createPlayer(KICKOFF_PLAYER_X, 0));
    Object.assign(this.keeper, createKeeper(this.keeper.side));
    this.previous = this.snapshot();
  }

  /** Jogador não atravessa o goleiro: quem anda é empurrado para fora. */
  private separatePlayers(): void {
    const p = this.player.position;
    const k = this.keeper.position;
    if (this.keeper.mode !== "ready") return; // deitado, a física dele é o alcance dos braços
    const dx = p.x - k.x;
    const dz = p.z - k.z;
    const distance = Math.hypot(dx, dz);
    const minDistance = PLAYER.radius * 2;
    if (distance >= minDistance || distance < 1e-6) return;
    p.x = k.x + (dx / distance) * minDistance;
    p.z = k.z + (dz / distance) * minDistance;
  }

  private snapshot(): Snapshot {
    return takeSnapshot(this);
  }
}
