import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { RubberAnimator } from "../../animation/RubberAnimator";
import { BlockFigure } from "../../character/BlockFigure";
import type { CharacterSpec } from "../../character/spec";
import { PLAYER } from "../sim/constants";
import type { KeeperState } from "../sim/Goalkeeper";
import type { GameEvent, Pose } from "../sim/world";
import { angleDelta, lerp } from "../sim/vec";
import { createMarker } from "./PlayerView";

const FIGURE_SCALE = PLAYER.height / 2.28;

/** O goleiro na tela: mesmo boneco de blocos, com as poses de goleiro. */
export class KeeperView {
  private readonly figure: BlockFigure;
  private readonly animator: RubberAnimator;
  private readonly marker: TransformNode;

  constructor(scene: Scene, shadows: ShadowGenerator) {
    this.figure = new BlockFigure(scene, shadows);
    this.figure.root.scaling.setAll(FIGURE_SCALE);
    this.animator = new RubberAnimator(this.figure.joints);
    this.animator.play("keeperReady");
    this.marker = createMarker(scene);
    this.marker.setEnabled(false);
  }

  setSpec(spec: CharacterSpec): void {
    this.figure.applySpec(spec);
  }

  /** Anel amarelo nos pés: aparece quando é você quem está no gol. */
  setMarkerVisible(visible: boolean): void {
    this.marker.setEnabled(visible);
  }

  handle(events: readonly GameEvent[], keeper: KeeperState, who?: string): void {
    for (const event of events) {
      if (event.type === "keeperDive" && event.who === who) {
        // A direita do boneco, no campo, é (cos f, −sen f): compara com o lado do mergulho.
        const towardHisRight = -Math.sin(keeper.facing) * event.dir > 0;
        this.animator.play(towardHisRight ? "diveRight" : "diveLeft");
      }
      if (event.type === "keeperThrow" && event.who === who) {
        this.animator.play("keeperReady");
        this.animator.react({ armA: 14, armB: 14, torsoLean: 3 }); // braços lançam a bola
      }
      if (event.type === "reset") this.animator.play("keeperReady");
    }
  }

  sync(keeper: KeeperState, before: Pose, alpha: number, dt: number): void {
    const x = lerp(before.position.x, keeper.position.x, alpha);
    const z = lerp(before.position.z, keeper.position.z, alpha);
    this.figure.root.position.set(x, 0, z);
    this.figure.root.rotation.y = before.facing + angleDelta(before.facing, keeper.facing) * alpha;
    this.marker.position.set(x, 0, z);
    this.marker.rotation.y = this.figure.root.rotation.y;

    const action = this.animator.current;
    const diving = action === "diveLeft" || action === "diveRight";
    if (!diving && keeper.mode === "ready") {
      const speed = Math.hypot(keeper.velocity.x, keeper.velocity.z);
      if (keeper.hasBall) {
        if (action !== "holdBall") this.animator.play("holdBall");
      } else if (speed > 1) {
        if (action !== "run") this.animator.play("run");
        this.animator.setRate(0.4 + speed / 8);
      } else if (action !== "keeperReady") {
        this.animator.play("keeperReady");
      }
    }
    this.animator.update(dt);
  }
}
