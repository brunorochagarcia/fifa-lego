import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import type { Scene } from "@babylonjs/core/scene";
import { RubberAnimator } from "../../animation/RubberAnimator";
import { BlockFigure } from "../../character/BlockFigure";
import type { CharacterSpec } from "../../character/spec";
import { PLAYER } from "../sim/constants";
import type { Sandbox, SandboxEvent } from "../sim/Sandbox";
import { angleDelta, lerp } from "../sim/vec";

const FIGURE_SCALE = PLAYER.height / 2.28;

/** O goleiro na tela: mesmo boneco de blocos, com as poses de goleiro. */
export class KeeperView {
  private readonly figure: BlockFigure;
  private readonly animator: RubberAnimator;

  constructor(scene: Scene, shadows: ShadowGenerator) {
    this.figure = new BlockFigure(scene, shadows);
    this.figure.root.scaling.setAll(FIGURE_SCALE);
    this.animator = new RubberAnimator(this.figure.joints);
    this.animator.play("keeperReady");
  }

  setSpec(spec: CharacterSpec): void {
    this.figure.applySpec(spec);
  }

  handle(events: SandboxEvent[], sandbox: Sandbox): void {
    for (const event of events) {
      if (event.type === "keeperDive") {
        // A direita do boneco, no campo, é (cos f, −sen f): compara com o lado do mergulho.
        const towardHisRight = -Math.sin(sandbox.keeper.facing) * event.dir > 0;
        this.animator.play(towardHisRight ? "diveRight" : "diveLeft");
      }
      if (event.type === "keeperThrow") {
        this.animator.play("keeperReady");
        this.animator.react({ armA: 14, armB: 14, torsoLean: 3 }); // braços lançam a bola
      }
      if (event.type === "reset") this.animator.play("keeperReady");
    }
  }

  sync(sandbox: Sandbox, dt: number): void {
    const { keeper, previous, alpha } = sandbox;
    const x = lerp(previous.keeper.x, keeper.position.x, alpha);
    const z = lerp(previous.keeper.z, keeper.position.z, alpha);
    this.figure.root.position.set(x, 0, z);
    this.figure.root.rotation.y = previous.keeperFacing + angleDelta(previous.keeperFacing, keeper.facing) * alpha;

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
