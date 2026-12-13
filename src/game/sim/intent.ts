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
  /** Botão de passe apertado e qual (o toque sai na hora); null = nenhum. */
  pass: PassStyle | null;
  /** Para onde vai o passe (ponto no chão); quem decide é o modo de jogo, que sabe onde estão os colegas. */
  passTarget?: { x: number; z: number } | null;
  /** Correr (sprint): mais rápido, mas a bola vai mais solta no pé. */
  sprint: boolean;
  /** Carrinho (sem a bola): se joga no chão deslizando para tirar a bola. */
  tackle?: boolean;
}

/**
 * rasteiro: no pé do colega; enfiada: rasteiro no espaço à frente dele
 * (ele corre para buscar); alto: cruzamento/lançamento por cima.
 */
export type PassStyle = "rasteiro" | "enfiada" | "alto";

export const IDLE_INTENT: PlayerIntent = { move: { x: 0, z: 0 }, kick: false, pass: null, sprint: false };
