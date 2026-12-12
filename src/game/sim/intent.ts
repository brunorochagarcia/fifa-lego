/**
 * Intenção: o que um jogador QUER fazer neste instante. Teclado, joystick,
 * controle de videogame e (no futuro) a IA produzem a mesma coisa; a
 * simulação só lê intenções, nunca teclas ou toques.
 */
export interface PlayerIntent {
  /** Direção no chão do campo (x, z), com tamanho de 0 (parado) a 1 (correndo no máximo). */
  move: { x: number; z: number };
  /** Botão de chute apertado. Segurar enche a força; soltar chuta. */
  kick: boolean;
}

export const IDLE_INTENT: PlayerIntent = { move: { x: 0, z: 0 }, kick: false };
