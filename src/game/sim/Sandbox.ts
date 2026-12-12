import { createBall, resetBall, stepBall, type BallEvent, type BallState, type Side } from "./Ball";
import { SIM_STEP } from "./constants";
import { IDLE_INTENT, type PlayerIntent } from "./intent";
import { createPlayer, stepPlayer, type PlayerEvent, type PlayerState } from "./Player";
import { copy, type Vec3 } from "./vec";

export type SandboxEvent = BallEvent | PlayerEvent | { type: "reset" };

/** Fotografia das posições no passo anterior, para desenhar entre dois passos. */
export interface Snapshot {
  ball: Vec3;
  player: Vec3;
  facing: number;
}

const CELEBRATION_TIME = 3;
const KICKOFF_PLAYER_X = -2.5;

/**
 * O mundo do M1: um jogador, uma bola e um campo. Roda sempre em passos
 * fixos de 1/60 s (o "relógio do jogo"), não importa se a tela desenha a
 * 30, 60 ou 120 quadros por segundo.
 */
export class Sandbox {
  readonly ball: BallState = createBall();
  readonly player: PlayerState = createPlayer(KICKOFF_PLAYER_X, 0);
  previous: Snapshot = this.snapshot();
  /** Fração (0 a 1) do caminho entre o passo anterior e o atual. */
  alpha = 0;
  /** Gol que acabou de sair e o tempo restante da comemoração. */
  goal: { side: Side; timeLeft: number } | null = null;

  private accumulator = 0;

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
    events.push(...playerEvents);

    for (const event of ballEvents) {
      if (event.type !== "goal") events.push(event);
      else if (!this.goal) {
        this.goal = { side: event.side, timeLeft: CELEBRATION_TIME };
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
    const fresh = createPlayer(KICKOFF_PLAYER_X, 0);
    Object.assign(this.player, fresh);
    this.previous = this.snapshot();
  }

  private snapshot(): Snapshot {
    return { ball: copy(this.ball.position), player: copy(this.player.position), facing: this.player.facing };
  }
}
