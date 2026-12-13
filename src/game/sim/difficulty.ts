/**
 * Dificuldade da partida: o que muda é só o time da IA (e o quanto é fácil
 * tomar a bola dela). A física é a mesma nos três níveis.
 */
export type DifficultyId = "muitoFacil" | "facil" | "normal" | "dificil";

export interface Difficulty {
  id: DifficultyId;
  label: string;
  /** Velocidade do time rival (1 = igual ao seu). */
  rivalPace: number;
  /** Tempo com o pé perto da bola para tomá-la: você e a IA. */
  userStealTime: number;
  rivalStealTime: number;
  /** Erro da mira da IA no chute (m) e de onde ela arrisca o chute (m do gol). */
  aimError: number;
  shotRange: number;
  /** Chance, a cada passo perto de quem conduz, de a IA dar carrinho. */
  tackleChance: number;
  /** Chance de o SEU carrinho desmontar o rival (fora isso, só desmonta batida muito forte). */
  slideShatterChance: number;
}

export const DIFFICULTIES: Record<DifficultyId, Difficulty> = {
  /** Para começar: o rival anda devagar, quase não chuta no gol e nunca dá carrinho. */
  muitoFacil: {
    id: "muitoFacil",
    label: "🧸 Muito fácil",
    rivalPace: 0.68,
    userStealTime: 0.15,
    rivalStealTime: 1.1,
    aimError: 4.5,
    shotRange: 10,
    tackleChance: 0,
    slideShatterChance: 1,
  },
  facil: {
    id: "facil",
    label: "😊 Fácil",
    rivalPace: 0.8,
    userStealTime: 0.22,
    rivalStealTime: 0.75,
    aimError: 3.4,
    shotRange: 12,
    tackleChance: 0.005,
    slideShatterChance: 0.9,
  },
  normal: {
    id: "normal",
    label: "😐 Normal",
    rivalPace: 0.88,
    userStealTime: 0.3,
    rivalStealTime: 0.55,
    aimError: 2.4,
    shotRange: 14,
    tackleChance: 0.012,
    slideShatterChance: 0,
  },
  dificil: {
    id: "dificil",
    label: "😤 Difícil",
    rivalPace: 0.97,
    userStealTime: 0.38,
    rivalStealTime: 0.4,
    aimError: 1.4,
    shotRange: 16,
    tackleChance: 0.02,
    slideShatterChance: 0,
  },
};
