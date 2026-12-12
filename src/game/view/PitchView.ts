import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { Scene } from "@babylonjs/core/scene";
import { BOARDS, GOAL, PITCH } from "../sim/constants";

/** Distância entre os pinos (studs) da placa de grama. */
const STUD_SPACING = 0.5;
const STRIPES = 10;
const LINE_WIDTH = 0.12;
const LINE_HEIGHT = 0.02;
const BOARD_HEIGHT = 0.6;
const BOARD_BRICK = 2;

/**
 * Campo de blocos: placa verde com listras de "grama cortada", linhas feitas
 * de peças brancas lisas, dois gols e uma mureta de tijolos coloridos.
 * Os pinos são uma textura (não peças 3D): com 50 × 30 m seriam milhares.
 */
export function createPitch(scene: Scene): void {
  createGrass(scene);
  createLines(scene);
  for (const side of [1, -1] as const) createGoal(scene, side);
  createBoards(scene);
}

/** Um pino desenhado em cinza: a cor da grama vem do material (cinza × verde). */
function createStudTexture(scene: Scene, width: number, depth: number): DynamicTexture {
  const size = 64;
  const texture = new DynamicTexture("stud-tex", { width: size, height: size }, scene, true);
  const ctx = texture.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = "#d9d9d9";
  ctx.fillRect(0, 0, size, size);
  const c = size / 2;
  // Sombra do pino (embaixo à direita), corpo e brilho (em cima à esquerda).
  circle(ctx, c + 3, c + 4, size * 0.3, "#a6a6a6");
  circle(ctx, c, c, size * 0.3, "#eeeeee");
  circle(ctx, c - 3, c - 3, size * 0.18, "#ffffff");
  texture.update();
  texture.wrapU = Texture.WRAP_ADDRESSMODE;
  texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.anisotropicFilteringLevel = 8;
  texture.uScale = width / STUD_SPACING;
  texture.vScale = depth / STUD_SPACING;
  return texture;
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function studMaterial(scene: Scene, name: string, color: string, width: number, depth: number): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  material.diffuseTexture = createStudTexture(scene, width, depth);
  material.diffuseColor = Color3.FromHexString(color);
  material.specularColor = new Color3(0.08, 0.08, 0.08);
  return material;
}

function createGrass(scene: Scene): void {
  const length = PITCH.halfLength * 2;
  const width = PITCH.halfWidth * 2;
  const stripe = length / STRIPES;
  const light = studMaterial(scene, "grass-light", "#3fae55", stripe, width);
  const dark = studMaterial(scene, "grass-dark", "#36994a", stripe, width);
  for (let i = 0; i < STRIPES; i++) {
    const ground = MeshBuilder.CreateGround(`grass-${i}`, { width: stripe, height: width }, scene);
    ground.position.x = -PITCH.halfLength + stripe * (i + 0.5);
    ground.material = i % 2 === 0 ? light : dark;
    ground.receiveShadows = true;
    ground.isPickable = false;
  }

  // Placa em volta do campo, até a mureta, um pouco mais escura.
  const outerWidth = BOARDS.x * 2 + 4;
  const outerDepth = BOARDS.z * 2 + 4;
  const outer = MeshBuilder.CreateGround("grass-outer", { width: outerWidth, height: outerDepth }, scene);
  outer.position.y = -0.005;
  outer.material = studMaterial(scene, "grass-outer", "#2c7f3c", outerWidth, outerDepth);
  outer.receiveShadows = true;
  outer.isPickable = false;
}

/** Linhas brancas: todas viram uma malha só (uma chamada de desenho). */
function createLines(scene: Scene): void {
  const pieces: Mesh[] = [];
  const strip = (x: number, z: number, lengthX: number, lengthZ: number): void => {
    const box = MeshBuilder.CreateBox("line", { width: lengthX, height: LINE_HEIGHT, depth: lengthZ }, scene);
    box.position.set(x, LINE_HEIGHT / 2, z);
    pieces.push(box);
  };
  const L = PITCH.halfLength;
  const W = PITCH.halfWidth;
  const w = LINE_WIDTH;

  strip(0, W, L * 2 + w, w); // laterais
  strip(0, -W, L * 2 + w, w);
  strip(0, 0, w, W * 2); // meio de campo
  for (const side of [1, -1]) {
    strip(side * L, 0, w, W * 2); // linha de fundo
    const box = (depth: number, halfWidth: number): void => {
      strip(side * (L - depth), 0, w, halfWidth * 2);
      strip(side * (L - depth / 2), halfWidth, depth, w);
      strip(side * (L - depth / 2), -halfWidth, depth, w);
    };
    box(PITCH.penaltyAreaDepth, PITCH.penaltyAreaHalfWidth);
    box(PITCH.goalAreaDepth, PITCH.goalAreaHalfWidth);
    const spot = MeshBuilder.CreateCylinder("spot", { diameter: 0.3, height: LINE_HEIGHT, tessellation: 16 }, scene);
    spot.position.set(side * (L - PITCH.penaltySpot), LINE_HEIGHT / 2, 0);
    pieces.push(spot);
  }

  const circleLine = MeshBuilder.CreateTorus(
    "center-circle",
    { diameter: PITCH.centerCircleRadius * 2, thickness: w, tessellation: 64 },
    scene,
  );
  circleLine.scaling.y = (LINE_HEIGHT / w) * 2;
  pieces.push(circleLine);
  const centerSpot = MeshBuilder.CreateCylinder("center-spot", { diameter: 0.3, height: LINE_HEIGHT, tessellation: 16 }, scene);
  centerSpot.position.y = LINE_HEIGHT / 2;
  pieces.push(centerSpot);

  const lines = Mesh.MergeMeshes(pieces, true, true);
  if (!lines) return;
  lines.name = "pitch-lines";
  const white = new StandardMaterial("line", scene);
  white.diffuseColor = new Color3(0.97, 0.97, 0.97);
  white.specularColor = new Color3(0.2, 0.2, 0.2);
  lines.material = white;
  lines.receiveShadows = true;
  lines.isPickable = false;
}

function createGoal(scene: Scene, side: 1 | -1): void {
  const x = side * PITCH.halfLength;
  const bar = GOAL.postRadius * 2;
  const pieces = [
    post(scene, x, -GOAL.halfWidth),
    post(scene, x, GOAL.halfWidth),
    (() => {
      const crossbar = MeshBuilder.CreateBox("crossbar", { width: bar, height: bar, depth: GOAL.halfWidth * 2 + bar }, scene);
      crossbar.position.set(x, GOAL.height, 0);
      return crossbar;
    })(),
  ];
  const frame = Mesh.MergeMeshes(pieces, true, true);
  if (frame) {
    frame.name = `goal-frame-${side}`;
    const white = new StandardMaterial(`goal-white-${side}`, scene);
    white.diffuseColor = new Color3(1, 1, 1);
    white.specularColor = new Color3(0.4, 0.4, 0.4);
    frame.material = white;
  }

  // Rede: planos com textura de grade transparente.
  const net = new StandardMaterial(`net-${side}`, scene);
  net.diffuseTexture = createNetTexture(scene);
  net.diffuseTexture.hasAlpha = true;
  net.useAlphaFromDiffuseTexture = true;
  net.backFaceCulling = false;
  net.specularColor = Color3.Black();
  net.emissiveColor = new Color3(0.35, 0.35, 0.35);

  const back = x + side * GOAL.depth;
  const middle = x + (side * GOAL.depth) / 2;
  const plane = (name: string, width: number, height: number, px: number, py: number, pz: number, ry: number, rx = 0): void => {
    const mesh = MeshBuilder.CreatePlane(name, { width, height }, scene);
    mesh.position.set(px, py, pz);
    mesh.rotation.set(rx, ry, 0);
    mesh.material = net;
    mesh.isPickable = false;
  };
  plane(`net-back-${side}`, GOAL.halfWidth * 2, GOAL.height, back, GOAL.height / 2, 0, Math.PI / 2);
  plane(`net-left-${side}`, GOAL.depth, GOAL.height, middle, GOAL.height / 2, -GOAL.halfWidth, 0);
  plane(`net-right-${side}`, GOAL.depth, GOAL.height, middle, GOAL.height / 2, GOAL.halfWidth, 0);
  plane(`net-top-${side}`, GOAL.depth, GOAL.halfWidth * 2, middle, GOAL.height, 0, 0, Math.PI / 2);
}

function post(scene: Scene, x: number, z: number): Mesh {
  const bar = GOAL.postRadius * 2;
  const mesh = MeshBuilder.CreateBox("post", { width: bar, height: GOAL.height + bar / 2, depth: bar }, scene);
  mesh.position.set(x, (GOAL.height + bar / 2) / 2, z);
  return mesh;
}

function createNetTexture(scene: Scene): DynamicTexture {
  const size = 128;
  const texture = new DynamicTexture("net-tex", { width: size, height: size }, scene, true);
  const ctx = texture.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = 3;
  const cells = 8;
  for (let i = 0; i <= cells; i++) {
    const t = (i / cells) * size;
    ctx.beginPath();
    ctx.moveTo(t, 0);
    ctx.lineTo(t, size);
    ctx.moveTo(0, t);
    ctx.lineTo(size, t);
    ctx.stroke();
  }
  texture.update();
  texture.uScale = 2;
  texture.vScale = 2;
  return texture;
}

/** Mureta de tijolos em três cores, como as placas de publicidade do estádio. */
function createBoards(scene: Scene): void {
  const colors = ["#d62828", "#f2b705", "#1d63c9"];
  const byColor: Mesh[][] = colors.map(() => []);
  let index = 0;
  const brick = (x: number, z: number, alongX: boolean): void => {
    const mesh = MeshBuilder.CreateBox(
      "brick",
      { width: alongX ? BOARD_BRICK : 0.3, height: BOARD_HEIGHT, depth: alongX ? 0.3 : BOARD_BRICK },
      scene,
    );
    mesh.position.set(x, BOARD_HEIGHT / 2, z);
    byColor[index++ % colors.length].push(mesh);
  };
  const edgeX = BOARDS.x + 0.15;
  const edgeZ = BOARDS.z + 0.15;
  for (let x = -BOARDS.x + BOARD_BRICK / 2; x < BOARDS.x; x += BOARD_BRICK) {
    brick(x, edgeZ, true);
    brick(x, -edgeZ, true);
  }
  for (let z = -BOARDS.z + BOARD_BRICK / 2; z < BOARDS.z; z += BOARD_BRICK) {
    brick(edgeX, z, false);
    brick(-edgeX, z, false);
  }
  byColor.forEach((meshes, i) => {
    const merged = Mesh.MergeMeshes(meshes, true, true);
    if (!merged) return;
    merged.name = `boards-${i}`;
    const material = new StandardMaterial(`board-${i}`, scene);
    material.diffuseColor = Color3.FromHexString(colors[i]);
    material.specularColor = new Color3(0.3, 0.3, 0.3);
    merged.material = material;
    merged.receiveShadows = true;
    merged.isPickable = false;
  });
}
