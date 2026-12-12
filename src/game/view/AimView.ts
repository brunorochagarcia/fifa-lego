import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { PITCH } from "../sim/constants";
import { shotSpread } from "../sim/Penalty";

/**
 * A mira do pênalti, desenhada em pé na boca do gol. O anel cresce enquanto
 * você enche a força: mostra o quanto o chute pode sair do alvo.
 */
export class AimView {
  private readonly root: TransformNode;
  private readonly ring: Mesh;

  constructor(scene: Scene) {
    const material = new StandardMaterial("aim", scene);
    material.emissiveColor = Color3.FromHexString("#f2b705");
    material.diffuseColor = Color3.Black();
    material.specularColor = Color3.Black();
    material.disableLighting = true;
    material.backFaceCulling = false;

    this.root = new TransformNode("aim", scene);
    // Toro e disco nascem deitados (no chão); girar em z os põe de pé, olhando para o campo.
    this.root.rotation.z = Math.PI / 2;
    this.ring = MeshBuilder.CreateTorus("aim-ring", { diameter: 1, thickness: 0.06, tessellation: 40 }, scene);
    const dot = MeshBuilder.CreateDisc("aim-dot", { radius: 0.07, tessellation: 20 }, scene);
    dot.rotation.x = Math.PI / 2;
    for (const mesh of [this.ring, dot]) {
      mesh.parent = this.root;
      mesh.material = material;
      mesh.isPickable = false;
    }
    this.root.setEnabled(false);
  }

  update(visible: boolean, aim: { z: number; y: number }, charge: number | null): void {
    this.root.setEnabled(visible);
    if (!visible) return;
    this.root.position.set(PITCH.halfLength - 0.05, aim.y, aim.z);
    const size = 0.35 + 2 * shotSpread(charge ?? 0);
    this.ring.scaling.set(size, 1, size);
  }
}
