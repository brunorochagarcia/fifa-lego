import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { Scene } from "@babylonjs/core/scene";
import { RubberAnimator } from "../../animation/RubberAnimator";
import { BlockFigure } from "../../character/BlockFigure";
import type { CharacterSpec } from "../../character/spec";
import { PLAYER } from "../sim/constants";
import type { PlayerState } from "../sim/Player";
import type { GameEvent, Pose } from "../sim/world";
import { angleDelta, lerp } from "../sim/vec";
import { FigureShatter } from "./FigureShatter";

/** O boneco foi desenhado com ~2,3 de altura; no campo ele tem 1,7 m. */
const FIGURE_SCALE = PLAYER.height / 2.28;
/** O chute do jogo é bem mais rápido que a prévia do montador. */
const KICK_ANIMATION_RATE = 2.5;
const RUN_THRESHOLD = 0.6;

/**
 * O jogador como aparece na tela: o boneco de blocos, as molas de borracha
 * e o anel amarelo nos pés (quem você está controlando). Só lê a simulação.
 */
export class PlayerView {
  private readonly figure: BlockFigure;
  private readonly animator: RubberAnimator;
  private readonly marker: TransformNode;
  private readonly shatter: FigureShatter;

  constructor(scene: Scene, shadows: ShadowGenerator) {
    this.figure = new BlockFigure(scene, shadows);
    this.figure.root.scaling.setAll(FIGURE_SCALE);
    this.animator = new RubberAnimator(this.figure.joints);
    this.marker = createMarker(scene);
    this.shatter = new FigureShatter(this.figure.joints, this.figure.root);
  }

  setSpec(spec: CharacterSpec): void {
    this.figure.applySpec(spec);
  }

  /** Anel amarelo = "é você". Nos pênaltis, quando você defende, ele vai para o goleiro. */
  setMarkerVisible(visible: boolean): void {
    this.marker.setEnabled(visible);
  }

  /** `who`: na partida, só reage aos eventos deste jogador. */
  handle(events: readonly GameEvent[], who?: string): void {
    for (const event of events) {
      if (event.type === "reset") {
        this.shatter.cancel();
        this.animator.play("idle");
      }
      // No treino os eventos não têm `who` (só há um jogador): aí vale qualquer um.
      if (("who" in event ? event.who : undefined) !== who) continue;
      if (event.type === "kickStart") this.animator.play("kick", KICK_ANIMATION_RATE);
      if (event.type === "slideStart") this.animator.play("slide");
      if (event.type === "bump") {
        if (event.shatter && event.push) this.shatter.start(event.push, event.strength);
        else if (event.fall) this.animator.play("fall");
        else {
          // Tranco: o corpo balança nas molas e volta sozinho.
          const k = Math.min(1, event.strength / 6);
          this.animator.react({ torsoLean: -5 * k, headPitch: -6 * k, armSpread: 6 * k, squash: -3 * k });
        }
      }
    }
  }

  celebrate(): void {
    this.animator.play("celebrate");
  }

  /** Posição entre o passo anterior e o atual (alpha), para não "tremer" em telas de 120 Hz. */
  sync(player: PlayerState, before: Pose, alpha: number, dt: number): void {
    const x = lerp(before.position.x, player.position.x, alpha);
    const z = lerp(before.position.z, player.position.z, alpha);
    const facing = before.facing + angleDelta(before.facing, player.facing) * alpha;

    this.figure.root.position.set(x, 0, z);
    this.figure.root.rotation.y = facing;
    this.marker.position.set(x, 0, z);
    this.marker.rotation.y = facing;

    // Desmontado: as peças se mexem sozinhas; as molas esperam o boneco remontar.
    if (this.shatter.active) {
      if (!this.shatter.update(dt)) this.animator.play("idle");
      return;
    }

    const action = this.animator.current;
    if (action !== "kick" && action !== "celebrate" && action !== "slide" && action !== "fall") {
      const speed = Math.hypot(player.velocity.x, player.velocity.z);
      if (speed > RUN_THRESHOLD) {
        if (action !== "run") this.animator.play("run");
        this.animator.setRate(0.45 + (0.75 * speed) / PLAYER.maxSpeed);
      } else if (action === "run") {
        this.animator.play("idle");
      }
    }
    this.animator.update(dt);
  }
}

/** Anel amarelo com uma setinha apontando para onde o jogador olha. */
export function createMarker(scene: Scene): TransformNode {
  const material = new StandardMaterial("marker", scene);
  material.diffuseColor = Color3.FromHexString("#f2b705");
  material.emissiveColor = Color3.FromHexString("#f2b705").scale(0.6);
  material.specularColor = Color3.Black();

  const root = new TransformNode("marker", scene);
  const ring = MeshBuilder.CreateTorus("marker-ring", { diameter: 1.0, thickness: 0.07, tessellation: 40 }, scene);
  ring.scaling.y = 0.3;
  ring.position.y = 0.03;
  ring.parent = root;
  ring.material = material;
  ring.isPickable = false;

  const arrow = MeshBuilder.CreateCylinder("marker-arrow", { diameterTop: 0, diameterBottom: 0.22, height: 0.25, tessellation: 3 }, scene);
  arrow.rotation.x = Math.PI / 2; // deitada, apontando para +z
  arrow.position.set(0, 0.03, 0.68);
  arrow.scaling.y = 1;
  arrow.parent = root;
  arrow.material = material;
  arrow.isPickable = false;
  return root;
}
