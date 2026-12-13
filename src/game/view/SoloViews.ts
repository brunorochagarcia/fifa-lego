import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import type { Scene } from "@babylonjs/core/scene";
import type { GameEvent, World } from "../sim/world";
import { BallView } from "./BallView";
import { KeeperView } from "./KeeperView";
import { PlayerView } from "./PlayerView";

/** As telas dos modos com um jogador e um goleiro (treino e pênaltis). */
export class SoloViews {
  readonly player: PlayerView;
  readonly keeper: KeeperView;
  readonly ball: BallView;

  constructor(scene: Scene, shadows: ShadowGenerator) {
    this.player = new PlayerView(scene, shadows);
    this.keeper = new KeeperView(scene, shadows);
    this.ball = new BallView(scene, shadows);
  }

  handle(events: readonly GameEvent[], world: World): void {
    this.player.handle(events);
    if (events.some((e) => e.type === "goal")) this.player.celebrate();
    this.keeper.handle(events, world.keeper);
  }

  sync(world: World, dt: number): void {
    const { previous, alpha } = world;
    this.player.sync(world.player, { position: previous.player, facing: previous.facing }, alpha, dt);
    this.keeper.sync(world.keeper, { position: previous.keeper, facing: previous.keeperFacing }, alpha, dt);
    this.ball.sync(world.ball, previous.ball, alpha);
  }
}
