import type { BallEvent, BallState } from "./Ball";
import type { KeeperEvent, KeeperState } from "./Goalkeeper";
import type { MatchEvent } from "./Match";
import type { PenaltyEvent } from "./Penalty";
import type { PlayerEvent, PlayerState } from "./Player";
import { copy, type Vec3 } from "./vec";

/** Tudo o que pode acontecer num passo, em qualquer modo de jogo. */
export type GameEvent = BallEvent | PlayerEvent | KeeperEvent | PenaltyEvent | MatchEvent | { type: "reset" };

/** Onde estava e para onde olhava (no passo anterior), para desenhar entre dois passos. */
export interface Pose {
  position: Vec3;
  facing: number;
}

/** Fotografia das posições no passo anterior, para desenhar entre dois passos. */
export interface Snapshot {
  ball: Vec3;
  player: Vec3;
  facing: number;
  keeper: Vec3;
  keeperFacing: number;
}

/**
 * O que a tela precisa ler de um modo de jogo (treino livre, pênaltis...):
 * a bola, o jogador, o goleiro e a fotografia para interpolar.
 */
export interface World {
  readonly ball: BallState;
  readonly player: PlayerState;
  readonly keeper: KeeperState;
  readonly previous: Snapshot;
  /** Fração (0 a 1) do caminho entre o passo anterior e o atual. */
  readonly alpha: number;
}

export function takeSnapshot(world: Pick<World, "ball" | "player" | "keeper">): Snapshot {
  return {
    ball: copy(world.ball.position),
    player: copy(world.player.position),
    facing: world.player.facing,
    keeper: copy(world.keeper.position),
    keeperFacing: world.keeper.facing,
  };
}
