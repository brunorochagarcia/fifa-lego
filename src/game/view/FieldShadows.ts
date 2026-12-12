import type { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";

/** Lado do quadrado (em metros) em volta do centro da tela que recebe sombra. */
const FRUSTUM_SIZE = 36;
/** Distância do "sol" até o centro, e a faixa de profundidade da sombra. */
const SUN_DISTANCE = 40;
const DEPTH_MIN = 1;
const DEPTH_MAX = 80;

/**
 * Sombras do campo. Em vez de deixar o Babylon medir a caixa da sombra a cada
 * quadro em volta de quem projeta sombra (o boneco e a bola), usamos uma caixa
 * de tamanho fixo que acompanha o centro da câmera.
 *
 * Por quê: a medida automática usava só o boneco para decidir até que
 * profundidade a sombra vale. A grama logo atrás dos pés ficava fora dessa
 * faixa e a sombra sumia; como o boneco pula e mexe as pernas ao correr, a
 * faixa mudava a cada quadro e a sombra piscava.
 */
export class FieldShadows {
  constructor(
    private readonly sun: DirectionalLight,
    shadows: ShadowGenerator,
  ) {
    sun.autoCalcShadowZBounds = false;
    sun.autoUpdateExtends = false;
    sun.shadowFrustumSize = FRUSTUM_SIZE;
    sun.shadowMinZ = DEPTH_MIN;
    sun.shadowMaxZ = DEPTH_MAX;

    // PCF: compara a profundidade em vários pontos vizinhos (borda suave) e
    // não "desbota" perto do pé, como acontecia com o filtro exponencial (ESM).
    shadows.useBlurExponentialShadowMap = false;
    shadows.usePercentageCloserFiltering = true;
    shadows.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
    shadows.bias = 0.002;
    shadows.normalBias = 0.01;
  }

  /** Leva o sol junto com a câmera, andando em "degraus" do tamanho de um pixel da sombra. */
  follow(center: Vector3, mapSize: number): void {
    const texel = FRUSTUM_SIZE / mapSize;
    const x = Math.round(center.x / texel) * texel;
    const z = Math.round(center.z / texel) * texel;
    const d = this.sun.direction.normalizeToNew();
    this.sun.position.set(x - d.x * SUN_DISTANCE, -d.y * SUN_DISTANCE, z - d.z * SUN_DISTANCE);
  }
}
