import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { Scene } from "@babylonjs/core/scene";
import { createBallMaterial } from "../../scene/ballMaterial";
import { BALL } from "../sim/constants";
import type { Sandbox } from "../sim/Sandbox";
import { lerp } from "../sim/vec";

/** A bola na tela: segue a simulação e gira conforme anda (rolar de verdade). */
export class BallView {
  private readonly mesh: Mesh;
  private readonly last = new Vector3();

  constructor(scene: Scene, shadows: ShadowGenerator) {
    this.mesh = MeshBuilder.CreateSphere("ball", { diameter: BALL.radius * 2, segments: 16 }, scene);
    this.mesh.material = createBallMaterial(scene);
    this.mesh.rotationQuaternion = Quaternion.Identity();
    this.mesh.isPickable = false;
    shadows.addShadowCaster(this.mesh, false);
  }

  sync(sandbox: Sandbox): void {
    const { previous, alpha, ball } = sandbox;
    const position = new Vector3(
      lerp(previous.ball.x, ball.position.x, alpha),
      lerp(previous.ball.y, ball.position.y, alpha),
      lerp(previous.ball.z, ball.position.z, alpha),
    );

    // Rolar: gira em torno do eixo deitado, perpendicular ao movimento.
    const dx = position.x - this.last.x;
    const dz = position.z - this.last.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 1e-4 && distance < 2) {
      const axis = new Vector3(dz / distance, 0, -dx / distance);
      const spin = Quaternion.RotationAxis(axis, distance / BALL.radius);
      this.mesh.rotationQuaternion = spin.multiply(this.mesh.rotationQuaternion ?? Quaternion.Identity());
    }
    this.last.copyFrom(position);
    this.mesh.position.copyFrom(position);
  }
}
