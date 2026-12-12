import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { CharacterSpec, HairStyle, Legwear, SleeveLength } from "./spec";

/**
 * Articulações animáveis do boneco. Convenções (o boneco olha para +z):
 * - body: pivô nos pés; posição y = pulo, escala = squash & stretch
 * - legA/legB, armA/armB: rotation.x negativa = membro para frente
 * - torso: rotation.x positiva = inclinar para frente
 * - head: rotation.x positiva = olhar para baixo
 * - armA fica em -x, armB em +x; rotation.z abre/levanta os braços
 */
/** Partes do corpo que a bola pode atingir (cada uma reage de um jeito). */
export type BodyPart = "cabeça" | "tronco" | "quadril" | "braçoA" | "braçoB" | "pernaA" | "pernaB";

/** Uma peça sólida do boneco, para colisão: a forma é a caixa da malha. */
export interface FigureCollider {
  mesh: Mesh;
  part: BodyPart;
}

/** Detalhes finos demais para bater na bola (olhos, sorriso, estampa da camisa). */
const NON_SOLID_PREFIXES = ["eye", "smile", "jersey"];

export interface FigureJoints {
  body: TransformNode;
  legA: TransformNode;
  legB: TransformNode;
  torso: TransformNode;
  armA: TransformNode;
  armB: TransformNode;
  head: TransformNode;
}

interface FigureMaterials {
  skin: StandardMaterial;
  hair: StandardMaterial;
  shirtPrimary: StandardMaterial;
  shirtSecondary: StandardMaterial;
  shorts: StandardMaterial;
  socks: StandardMaterial;
  boots: StandardMaterial;
  hands: StandardMaterial;
  headband: StandardMaterial;
  dark: StandardMaterial;
}

const GLOVES_COLOR = "#f5f5f5";

/**
 * Onde a faixa fica em cada penteado: precisa abraçar o cabelo por fora.
 * Nos cachos ela sobe e engorda (o cabelo é volumoso); com boné, desce para
 * ficar por baixo da aba.
 */
const HEADBAND_FIT: Record<HairStyle, { diameter: number; y: number }> = {
  careca: { diameter: 0.55, y: 0.39 },
  curto: { diameter: 0.6, y: 0.39 },
  moicano: { diameter: 0.55, y: 0.39 },
  longo: { diameter: 0.6, y: 0.39 },
  comprido: { diameter: 0.64, y: 0.39 },
  cacheado: { diameter: 0.68, y: 0.47 },
  "cachos-longos": { diameter: 0.68, y: 0.47 },
  bone: { diameter: 0.55, y: 0.36 },
};
const TORSO_HEIGHT = 0.75;
const TORSO_BACK_TILT = Math.atan((0.225 - 0.155) / TORSO_HEIGHT);

export class BlockFigure {
  readonly root: TransformNode;
  readonly joints: FigureJoints;

  private readonly scene: Scene;
  private readonly materials: FigureMaterials;
  private readonly hairParts = new Map<HairStyle, Mesh[]>();
  private readonly sleeveParts = new Map<SleeveLength, Mesh[]>([
    ["curta", []],
    ["longa", []],
  ]);
  private readonly legParts = new Map<Legwear, Mesh[]>([
    ["calcao", []],
    ["calca", []],
  ]);
  private readonly headStud: Mesh;
  private readonly headband: Mesh;
  private readonly backTexture: DynamicTexture;
  private readonly frontTexture: DynamicTexture;

  constructor(scene: Scene, shadows: ShadowGenerator) {
    this.scene = scene;
    this.materials = this.createMaterials();
    this.root = new TransformNode("figure", scene);

    const body = this.node("body", this.root, 0, 0, 0);
    this.box("hips", body, { width: 0.82, height: 0.16, depth: 0.42 }, this.materials.shorts, 0, 0.95, 0);

    const legA = this.createLeg("legA", body, -0.2);
    const legB = this.createLeg("legB", body, 0.2);

    const torso = this.node("torso", body, 0, 1.03, 0);
    this.createTorsoShape(torso);
    const armA = this.createArm("armA", torso, -0.38);
    const armB = this.createArm("armB", torso, 0.38);

    const neck = MeshBuilder.CreateCylinder("neck", { diameter: 0.24, height: 0.06, tessellation: 16 }, scene);
    neck.parent = torso;
    neck.position.y = TORSO_HEIGHT + 0.03;
    neck.material = this.materials.skin;

    const head = this.node("head", torso, 0, TORSO_HEIGHT + 0.06, 0);
    this.headStud = this.createHead(head);
    this.createHairParts(head);
    this.headband = MeshBuilder.CreateCylinder("headband", { diameter: 1, height: 0.07, tessellation: 28 }, scene);
    this.headband.parent = head;
    this.headband.material = this.materials.headband;

    this.backTexture = this.createJerseyPlane("jerseyBack", torso, { width: 0.62, height: 0.6 }, 0.4, -0.2, 0);
    this.frontTexture = this.createJerseyPlane("jerseyFront", torso, { width: 0.4, height: 0.4 }, 0.5, 0.19, Math.PI);

    this.joints = { body, legA, legB, torso, armA, armB, head };

    for (const mesh of this.root.getChildMeshes()) {
      shadows.addShadowCaster(mesh, false);
    }
  }

  applySpec(spec: CharacterSpec): void {
    const m = this.materials;
    m.skin.diffuseColor = Color3.FromHexString(spec.skinColor);
    m.hair.diffuseColor = Color3.FromHexString(spec.hair.color);
    m.shirtPrimary.diffuseColor = Color3.FromHexString(spec.shirt.primary);
    m.shirtSecondary.diffuseColor = Color3.FromHexString(spec.shirt.secondary);
    m.shorts.diffuseColor = Color3.FromHexString(spec.shortsColor);
    m.socks.diffuseColor = Color3.FromHexString(spec.socksColor);
    m.boots.diffuseColor = Color3.FromHexString(spec.bootsColor);
    m.hands.diffuseColor = Color3.FromHexString(spec.gloves ? GLOVES_COLOR : spec.skinColor);

    for (const [style, parts] of this.hairParts) {
      for (const part of parts) part.setEnabled(style === spec.hair.style);
    }
    this.headStud.setEnabled(spec.hair.style === "careca");

    const fit = HEADBAND_FIT[spec.hair.style];
    this.headband.setEnabled(spec.headband.enabled);
    this.headband.scaling.set(fit.diameter, 1, fit.diameter);
    this.headband.position.y = fit.y;
    m.headband.diffuseColor = Color3.FromHexString(spec.headband.color);

    for (const [legwear, parts] of this.legParts) {
      for (const part of parts) part.setEnabled(legwear === spec.legwear);
    }

    for (const [length, parts] of this.sleeveParts) {
      for (const part of parts) part.setEnabled(length === spec.shirt.sleeves);
    }

    this.drawJersey(spec);
  }

  /**
   * Peças sólidas com a parte do corpo de cada uma. Inclui todas as variantes
   * (cabelos, mangas, calça); quem usa deve ignorar as desligadas (isEnabled).
   */
  colliders(): FigureCollider[] {
    const j = this.joints;
    // Ordem importa: a cabeça e os membros estão dentro do tronco/corpo.
    const parts: Array<[TransformNode, BodyPart]> = [
      [j.head, "cabeça"],
      [j.armA, "braçoA"],
      [j.armB, "braçoB"],
      [j.legA, "pernaA"],
      [j.legB, "pernaB"],
      [j.torso, "tronco"],
      [j.body, "quadril"],
    ];
    const colliders: FigureCollider[] = [];
    for (const mesh of this.root.getChildMeshes(false)) {
      if (!(mesh instanceof Mesh) || NON_SOLID_PREFIXES.some((prefix) => mesh.name.startsWith(prefix))) continue;
      const part = parts.find(([joint]) => mesh.isDescendantOf(joint))?.[1];
      if (part) colliders.push({ mesh, part });
    }
    return colliders;
  }

  dispose(): void {
    this.root.dispose(false, true);
    this.backTexture.dispose();
    this.frontTexture.dispose();
  }

  // ---------------------------------------------------------------- partes

  private createLeg(name: string, parent: TransformNode, x: number): TransformNode {
    const hip = this.node(name, parent, x, 0.9, 0);
    const m = this.materials;
    // Calção, de cima para baixo: calção, joelho, meião (com punho).
    this.legParts.get("calcao")?.push(
      this.box(`${name}-shorts`, hip, { width: 0.39, height: 0.24, depth: 0.42 }, m.shorts, 0, -0.12, 0),
      this.box(`${name}-knee`, hip, { width: 0.33, height: 0.22, depth: 0.36 }, m.skin, 0, -0.33, 0),
      this.box(`${name}-sock`, hip, { width: 0.35, height: 0.36, depth: 0.38 }, m.socks, 0, -0.62, 0),
      this.box(`${name}-sock-cuff`, hip, { width: 0.37, height: 0.06, depth: 0.4 }, m.socks, 0, -0.46, 0),
    );
    // Calça de goleiro: até a chuteira, com um pouco do meião aparecendo no tornozelo.
    this.legParts.get("calca")?.push(
      this.box(`${name}-pants`, hip, { width: 0.39, height: 0.7, depth: 0.42 }, m.shorts, 0, -0.35, 0),
      this.box(`${name}-ankle-sock`, hip, { width: 0.35, height: 0.1, depth: 0.38 }, m.socks, 0, -0.75, 0),
    );
    this.box(`${name}-boot`, hip, { width: 0.38, height: 0.1, depth: 0.48 }, this.materials.boots, 0, -0.85, 0.04);
    return hip;
  }

  /** Tronco em forma de pirâmide truncada achatada, como o de um boneco de blocos. */
  private createTorsoShape(torso: TransformNode): void {
    const shape = MeshBuilder.CreateCylinder(
      "torso-shape",
      { diameterBottom: 0.9 * Math.SQRT2, diameterTop: 0.62 * Math.SQRT2, height: TORSO_HEIGHT, tessellation: 4 },
      this.scene,
    );
    shape.rotation.y = Math.PI / 4;
    shape.bakeCurrentTransformIntoVertices();
    shape.scaling.z = 0.5;
    shape.bakeCurrentTransformIntoVertices();
    shape.convertToFlatShadedMesh();
    shape.parent = torso;
    shape.position.y = TORSO_HEIGHT / 2;
    shape.material = this.materials.shirtPrimary;
  }

  private createArm(name: string, torso: TransformNode, x: number): TransformNode {
    const shoulder = this.node(name, torso, x, 0.62, 0);
    const m = this.materials;
    const cylinder = (part: string, diameter: number, height: number, y: number, material: StandardMaterial): Mesh => {
      const mesh = MeshBuilder.CreateCylinder(`${name}-${part}`, { diameter, height, tessellation: 16 }, this.scene);
      mesh.parent = shoulder;
      mesh.position.y = y;
      mesh.material = material;
      return mesh;
    };

    this.sleeveParts.get("longa")?.push(cylinder("sleeve-long", 0.2, 0.52, -0.22, m.shirtSecondary));
    this.sleeveParts.get("curta")?.push(
      cylinder("sleeve-short", 0.23, 0.22, -0.07, m.shirtSecondary),
      cylinder("forearm", 0.18, 0.32, -0.32, m.skin),
    );

    const hand = MeshBuilder.CreateCylinder(`${name}-hand`, { diameter: 0.17, height: 0.12, tessellation: 16 }, this.scene);
    hand.parent = shoulder;
    hand.position.set(0, -0.52, 0.03);
    hand.rotation.x = Math.PI / 2;
    hand.material = this.materials.hands;
    return shoulder;
  }

  /** Cabeça cilíndrica com pino no topo, olhos e sorriso. Retorna o pino. */
  private createHead(head: TransformNode): Mesh {
    const skull = MeshBuilder.CreateCylinder("head-shape", { diameter: 0.52, height: 0.44, tessellation: 24 }, this.scene);
    skull.parent = head;
    skull.position.y = 0.23;
    skull.material = this.materials.skin;

    const stud = MeshBuilder.CreateCylinder("head-stud", { diameter: 0.3, height: 0.1, tessellation: 20 }, this.scene);
    stud.parent = head;
    stud.position.y = 0.5;
    stud.material = this.materials.skin;

    for (const x of [-0.1, 0.1]) {
      const eye = MeshBuilder.CreateSphere("eye", { diameter: 0.075, segments: 8 }, this.scene);
      eye.parent = head;
      eye.position.set(x, 0.28, 0.245);
      eye.material = this.materials.dark;
    }

    const smilePath: Vector3[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 5 - 1;
      const x = 0.09 * t;
      smilePath.push(new Vector3(x, 0.15 + 0.035 * t * t, Math.sqrt(0.26 * 0.26 - x * x) + 0.003));
    }
    const smile = MeshBuilder.CreateTube("smile", { path: smilePath, radius: 0.012, tessellation: 6, cap: Mesh.CAP_ALL }, this.scene);
    smile.parent = head;
    smile.material = this.materials.dark;

    return stud;
  }

  private createHairParts(head: TransformNode): void {
    const hair = this.materials.hair;
    const cap = (name: string): Mesh => {
      const mesh = MeshBuilder.CreateSphere(name, { diameter: 0.58, segments: 16 }, this.scene);
      mesh.parent = head;
      mesh.position.y = 0.4;
      mesh.scaling.y = 0.5;
      mesh.material = hair;
      return mesh;
    };

    this.hairParts.set("careca", []);
    this.hairParts.set("curto", [cap("hair-short")]);
    this.hairParts.set("moicano", [
      this.box("hair-mohawk", head, { width: 0.1, height: 0.22, depth: 0.52 }, hair, 0, 0.52, 0),
    ]);
    this.hairParts.set("longo", [
      cap("hair-long-cap"),
      this.box("hair-long-back", head, { width: 0.56, height: 0.42, depth: 0.14 }, hair, 0, 0.22, -0.2),
    ]);
    // Liso até os ombros: painel atrás e mechas dos lados do rosto.
    this.hairParts.set("comprido", [
      cap("hair-straight-cap"),
      this.box("hair-straight-back", head, { width: 0.58, height: 0.64, depth: 0.14 }, hair, 0, 0.11, -0.23),
      this.box("hair-straight-left", head, { width: 0.08, height: 0.46, depth: 0.32 }, hair, -0.27, 0.17, -0.04),
      this.box("hair-straight-right", head, { width: 0.08, height: 0.46, depth: 0.32 }, hair, 0.27, 0.17, -0.04),
    ]);
    this.hairParts.set("cacheado", [cap("hair-curly-cap"), this.curls("hair-curly", head, curlDome())]);
    this.hairParts.set("cachos-longos", [
      cap("hair-curly-long-cap"),
      this.curls("hair-curly-long", head, [...curlDome(), ...curlCascade()]),
    ]);

    const crown = MeshBuilder.CreateCylinder("cap-crown", { diameter: 0.56, height: 0.14, tessellation: 24 }, this.scene);
    crown.parent = head;
    crown.position.y = 0.46;
    crown.material = hair;
    this.hairParts.set("bone", [
      crown,
      this.box("cap-brim", head, { width: 0.42, height: 0.03, depth: 0.24 }, hair, 0, 0.4, 0.33),
    ]);
  }

  /** Junta várias esferas (cachos) em uma malha só: 1 desenho por boneco, não dezenas. */
  private curls(name: string, head: TransformNode, curls: Curl[]): Mesh {
    const spheres = curls.map(({ position, diameter }, i) => {
      const sphere = MeshBuilder.CreateSphere(`${name}-${i}`, { diameter, segments: 6 }, this.scene);
      sphere.position.copyFrom(position);
      return sphere;
    });
    const merged = Mesh.MergeMeshes(spheres, true);
    if (!merged) throw new Error(`Falha ao montar ${name}.`);
    merged.name = name;
    merged.parent = head;
    merged.material = this.materials.hair;
    return merged;
  }

  /** Plano com textura dinâmica para nome/número. rotationY = PI vira o plano para frente. */
  private createJerseyPlane(
    name: string,
    torso: TransformNode,
    size: { width: number; height: number },
    y: number,
    z: number,
    rotationY: number,
  ): DynamicTexture {
    const texture = new DynamicTexture(`${name}-tex`, { width: 256, height: 256 }, this.scene, true);
    texture.hasAlpha = true;

    const material = new StandardMaterial(`${name}-mat`, this.scene);
    material.diffuseTexture = texture;
    material.useAlphaFromDiffuseTexture = true;
    material.specularColor = new Color3(0.2, 0.2, 0.2);

    const plane = MeshBuilder.CreatePlane(name, size, this.scene);
    plane.parent = torso;
    plane.position.set(0, y, z);
    plane.rotation.set(TORSO_BACK_TILT, rotationY, 0);
    plane.material = material;
    return texture;
  }

  private drawJersey(spec: CharacterSpec): void {
    const ink = contrastInk(spec.shirt.primary);
    const outline = ink === "#ffffff" ? "#00000088" : "#ffffff88";
    const number = String(spec.number);

    const back = this.backTexture.getContext() as CanvasRenderingContext2D;
    back.clearRect(0, 0, 256, 256);
    back.textAlign = "center";
    back.textBaseline = "middle";
    back.fillStyle = ink;
    back.strokeStyle = outline;
    back.lineWidth = 4;
    back.font = "bold 34px 'Arial Black', Arial, sans-serif";
    back.fillText(spec.name, 128, 34, 236);
    back.font = "bold 160px 'Arial Black', Arial, sans-serif";
    back.strokeText(number, 128, 150, 236);
    back.fillText(number, 128, 150, 236);
    this.backTexture.update();

    const front = this.frontTexture.getContext() as CanvasRenderingContext2D;
    front.clearRect(0, 0, 256, 256);
    front.textAlign = "center";
    front.textBaseline = "middle";
    front.fillStyle = ink;
    front.font = "bold 110px 'Arial Black', Arial, sans-serif";
    front.fillText(number, 128, 128, 220);
    this.frontTexture.update();
  }

  // ---------------------------------------------------------------- utilitários

  private createMaterials(): FigureMaterials {
    const plastic = (name: string): StandardMaterial => {
      const material = new StandardMaterial(name, this.scene);
      material.specularColor = new Color3(0.35, 0.35, 0.35);
      material.specularPower = 48;
      return material;
    };
    const dark = plastic("dark");
    dark.diffuseColor = Color3.FromHexString("#1b1b1b");
    return {
      skin: plastic("skin"),
      hair: plastic("hair"),
      shirtPrimary: plastic("shirtPrimary"),
      shirtSecondary: plastic("shirtSecondary"),
      shorts: plastic("shorts"),
      socks: plastic("socks"),
      boots: plastic("boots"),
      hands: plastic("hands"),
      headband: plastic("headband"),
      dark,
    };
  }

  private node(name: string, parent: TransformNode, x: number, y: number, z: number): TransformNode {
    const node = new TransformNode(name, this.scene);
    node.parent = parent;
    node.position.set(x, y, z);
    return node;
  }

  private box(
    name: string,
    parent: TransformNode,
    size: { width: number; height: number; depth: number },
    material: StandardMaterial,
    x: number,
    y: number,
    z: number,
  ): Mesh {
    const mesh = MeshBuilder.CreateBox(name, size, this.scene);
    mesh.parent = parent;
    mesh.position.set(x, y, z);
    mesh.material = material;
    return mesh;
  }
}

interface Curl {
  position: Vector3;
  diameter: number;
}

/** Variação de tamanho repetível (sem Math.random): o mesmo cabelo sempre igual. */
function curlSize(i: number, base: number): number {
  return base + 0.04 * ((i * 0.618034) % 1);
}

/** Cachos em cúpula sobre a cabeça, com um recorte livre para o rosto. */
function curlDome(): Curl[] {
  const center = new Vector3(0, 0.34, -0.02);
  const radius = 0.29;
  const count = 80;
  const curls: Curl[] = [];
  for (let i = 0; i < count; i++) {
    // Pontos espalhados por igual numa esfera (espiral de Fibonacci).
    const y = 1 - (2 * (i + 0.5)) / count;
    const ring = Math.sqrt(1 - y * y);
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    const dir = new Vector3(Math.sin(angle) * ring, y, Math.cos(angle) * ring);
    const position = center.add(dir.scale(radius));
    const isFace = dir.z > 0.35 && position.y < 0.44;
    if (position.y < 0.2 || isFace) continue;
    curls.push({ position, diameter: curlSize(i, 0.14) });
  }
  return curls;
}

/** Cachos caindo pelas costas e pelos lados até os ombros. */
function curlCascade(): Curl[] {
  const curls: Curl[] = [];
  let i = 0;
  for (let row = 0; row < 5; row++) {
    const y = 0.25 - row * 0.09;
    const offset = row % 2 === 0 ? 0 : 0.5;
    // 0° = frente (+z), 180° = costas; deixa a frente livre para o rosto.
    for (let step = 0; step < 11; step++) {
      const degrees = 75 + (step + offset) * 21;
      if (degrees > 285) continue;
      const a = (degrees * Math.PI) / 180;
      const r = 0.28 + 0.01 * row;
      curls.push({ position: new Vector3(Math.sin(a) * r, y, Math.cos(a) * r), diameter: curlSize(i++, 0.15) });
    }
  }
  return curls;
}

/** Escolhe tinta branca ou preta conforme a luminância da camisa. */
function contrastInk(hex: string): string {
  const c = Color3.FromHexString(hex);
  const luminance = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return luminance > 0.55 ? "#1b1b1b" : "#ffffff";
}
