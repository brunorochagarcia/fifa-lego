/**
 * Vetor 3D simples, sem depender do Babylon: a simulação não sabe como é
 * desenhada, então pode rodar em testes, no servidor ou acelerada (IA × IA).
 */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const vec3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });

export const copy = (v: Vec3): Vec3 => ({ x: v.x, y: v.y, z: v.z });

export const length = (v: Vec3): number => Math.hypot(v.x, v.y, v.z);

/** Distância no chão (ignora a altura). */
export const groundDistance = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.z - b.z);

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Menor diferença entre dois ângulos, sempre entre -π e π. */
export function angleDelta(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
