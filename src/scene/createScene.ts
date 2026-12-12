import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import "@babylonjs/core/Meshes/instancedMesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Scene } from "@babylonjs/core/scene";

export interface StageContext {
  engine: Engine;
  scene: Scene;
  camera: ArcRotateCamera;
  shadows: ShadowGenerator;
}

const BASEPLATE_SIZE = 8;
const STUD_SPACING = 0.4;

export interface Stage {
  engine: Engine;
  scene: Scene;
  sun: DirectionalLight;
  shadows: ShadowGenerator;
}

/** Motor, cena, céu e luzes (sol com sombra), comuns a todas as telas. */
export function createStage(canvas: HTMLCanvasElement, shadowMapSize = 1024): Stage {
  const engine = new Engine(canvas, true, { stencil: true }, true);
  // Telas retina (iPad) a 3x pesam muito: limita a resolução a 2x.
  engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 2));

  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.55, 0.78, 0.98, 1);

  const hemi = new HemisphericLight("ambient", new Vector3(0, 1, 0), scene);
  hemi.intensity = 0.65;
  hemi.groundColor = new Color3(0.35, 0.4, 0.35);

  const sun = new DirectionalLight("sun", new Vector3(-0.45, -1, -0.55), scene);
  sun.position = new Vector3(4, 8, 5);
  sun.intensity = 0.9;

  const shadows = new ShadowGenerator(shadowMapSize, sun);
  shadows.useBlurExponentialShadowMap = true;
  shadows.blurKernel = 16;

  return { engine, scene, sun, shadows };
}

/** Cena de vitrine: placa de blocos verde, luz com sombra e câmera orbital. */
export function createScene(canvas: HTMLCanvasElement): StageContext {
  const { engine, scene, shadows } = createStage(canvas);

  const camera = new ArcRotateCamera("camera", Math.PI / 2, 1.2, 5.5, new Vector3(0, 1, 0), scene);
  camera.lowerRadiusLimit = 3;
  camera.upperRadiusLimit = 9;
  camera.lowerBetaLimit = 0.3;
  camera.upperBetaLimit = Math.PI / 2 - 0.05;
  camera.panningSensibility = 0; // sem arrastar o alvo: só girar e aproximar
  camera.wheelDeltaPercentage = 0.01;
  camera.pinchDeltaPercentage = 0.005;
  camera.attachControl(canvas, true);

  createBaseplate(scene);

  return { engine, scene, camera, shadows };
}

function createBaseplate(scene: Scene): void {
  const plastic = new StandardMaterial("baseplate", scene);
  plastic.diffuseColor = Color3.FromHexString("#2e9e4a");
  plastic.specularColor = new Color3(0.15, 0.15, 0.15);

  const plate = MeshBuilder.CreateBox(
    "baseplate",
    { width: BASEPLATE_SIZE, depth: BASEPLATE_SIZE, height: 0.1 },
    scene,
  );
  plate.position.y = -0.05;
  plate.material = plastic;
  plate.receiveShadows = true;

  const stud = MeshBuilder.CreateCylinder("stud", { diameter: 0.24, height: 0.05, tessellation: 12 }, scene);
  stud.material = plastic;
  stud.position.y = 0.025;
  stud.receiveShadows = true;

  const count = Math.floor(BASEPLATE_SIZE / STUD_SPACING);
  const offset = ((count - 1) * STUD_SPACING) / 2;
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < count; j++) {
      if (i === 0 && j === 0) {
        stud.position.x = -offset;
        stud.position.z = -offset;
        continue;
      }
      const copy = stud.createInstance(`stud-${i}-${j}`);
      copy.position.set(i * STUD_SPACING - offset, 0.025, j * STUD_SPACING - offset);
    }
  }
}
