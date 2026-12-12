import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";

/** Bola branca com gomos pretos desenhados numa textura. */
export function createBallMaterial(scene: Scene): StandardMaterial {
  const texture = new DynamicTexture("ball-tex", { width: 256, height: 128 }, scene, true);
  const ctx = texture.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = "#1b1b1b";
  for (const [x, y] of [[32, 64], [96, 24], [96, 104], [160, 64], [224, 24], [224, 104], [0, 0], [256, 128]]) {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.lineTo(x + Math.cos(a) * 18, y + Math.sin(a) * 14);
    }
    ctx.fill();
  }
  texture.update();

  const material = new StandardMaterial("ball", scene);
  material.diffuseTexture = texture;
  material.specularColor = new Color3(0.4, 0.4, 0.4);
  return material;
}
