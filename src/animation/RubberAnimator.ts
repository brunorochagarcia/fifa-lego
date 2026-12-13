import type { FigureJoints } from "../character/BlockFigure";
import { Spring, type SpringConfig } from "./Spring";

export const ANIMATIONS = [
  "idle",
  "run",
  "kick",
  "celebrate",
  "keeperReady",
  "diveLeft",
  "diveRight",
  "holdBall",
  "slide",
  "fall",
] as const;
export type AnimationName = (typeof ANIMATIONS)[number];

export const ANIMATION_LABELS: Record<AnimationName, string> = {
  idle: "Parado",
  run: "Correndo",
  kick: "Chute",
  celebrate: "Comemorar",
  keeperReady: "Goleiro pronto",
  diveLeft: "Ponte (esquerda)",
  diveRight: "Ponte (direita)",
  holdBall: "Segurar a bola",
  slide: "Carrinho",
  fall: "Caindo",
};

/** Carrinho (deslizar + levantar) e queda (cair + ficar no chão + levantar), em segundos. */
export const SLIDE_DURATION = 1.0;
export const FALL_DURATION = 1.5;

/** Animações que tocam uma vez e voltam sozinhas para "parado" (duração em segundos). */
const ONE_SHOT: Partial<Record<AnimationName, number>> = {
  kick: 1.0,
  diveLeft: 1.6,
  diveRight: 1.6,
  slide: SLIDE_DURATION,
  fall: FALL_DURATION,
};

/** Pose-alvo em ângulos "humanos" (positivo = para frente / para cima). */
interface Pose {
  legA: number;
  legB: number;
  armA: number;
  armB: number;
  /** Abertura lateral dos braços (positivo = para fora). */
  armSpread: number;
  torsoLean: number;
  headPitch: number;
  bodyY: number;
  /** 1 = normal, <1 achatado, >1 esticado (volume preservado). */
  squash: number;
  /** Corpo inteiro tomba de lado, girando nos pés (positivo = para a esquerda dele). */
  bodyRoll: number;
  /** Corpo inteiro tomba para frente/trás, girando nos pés (positivo = de cara no chão). */
  bodyPitch: number;
}

export type AnimationChannel = keyof Pose;
type Channel = AnimationChannel;

/**
 * Molas por canal. Pernas duras (respondem rápido), braços e cabeça mais
 * moles (chegam atrasados = follow-through), squash quase sem freio (gelatina).
 */
const SPRINGS: Record<Channel, SpringConfig> = {
  legA: { stiffness: 420, damping: 26 },
  legB: { stiffness: 420, damping: 26 },
  armA: { stiffness: 160, damping: 10 },
  armB: { stiffness: 160, damping: 10 },
  armSpread: { stiffness: 140, damping: 9 },
  torsoLean: { stiffness: 200, damping: 14 },
  headPitch: { stiffness: 90, damping: 6 },
  bodyY: { stiffness: 500, damping: 30 },
  squash: { stiffness: 260, damping: 7 },
  bodyRoll: { stiffness: 180, damping: 16 },
  bodyPitch: { stiffness: 170, damping: 15 },
};

const KICK_DURATION = 1.0;
const CELEBRATE_PERIOD = 1.0;
const RUN_FREQUENCY = 9; // rad/s
const BASE_ARM_SPREAD = 0.1;
/** Passo fixo da simulação das molas: estável mesmo se o quadro demorar. */
const SUBSTEP = 1 / 120;
const MAX_FRAME_DT = 1 / 20;

export class RubberAnimator {
  private action: AnimationName = "idle";
  private time = 0;
  /** Velocidade da animação: 2 = o dobro (chute rápido do jogo, corrida acelerada). */
  private rate = 1;
  private readonly springs: Record<Channel, Spring>;

  constructor(private readonly joints: FigureJoints) {
    const rest = this.pose("idle", 0);
    this.springs = Object.fromEntries(
      (Object.keys(SPRINGS) as Channel[]).map((ch) => [ch, new Spring(rest[ch], SPRINGS[ch])]),
    ) as Record<Channel, Spring>;
  }

  get current(): AnimationName {
    return this.action;
  }

  /**
   * Dá um "tranco" nas molas (soma velocidade), sem mudar a animação: o corpo
   * balança e depois volta sozinho para a pose. Usado quando a bola acerta.
   */
  react(impulses: Partial<Record<AnimationChannel, number>>): void {
    for (const [channel, impulse] of Object.entries(impulses) as Array<[Channel, number]>) {
      this.springs[channel].velocity += impulse;
    }
  }

  play(action: AnimationName, rate = 1): void {
    this.action = action;
    this.time = 0;
    this.rate = rate;
  }

  /** Muda a velocidade sem reiniciar (ex.: passada da corrida acompanha a velocidade do jogador). */
  setRate(rate: number): void {
    this.rate = rate;
  }

  update(frameDt: number): void {
    let remaining = Math.min(frameDt, MAX_FRAME_DT);
    while (remaining > 1e-6) {
      const h = Math.min(SUBSTEP, remaining);
      remaining -= h;
      this.time += h * this.rate;

      const oneShot = ONE_SHOT[this.action];
      if (oneShot !== undefined && this.time >= oneShot) this.play("idle");

      const target = this.pose(this.action, this.time);
      for (const ch of Object.keys(this.springs) as Channel[]) {
        this.springs[ch].step(target[ch], h);
      }
    }
    this.apply();
  }

  private apply(): void {
    const s = (ch: Channel): number => this.springs[ch].value;
    const j = this.joints;

    j.legA.rotation.x = -s("legA");
    j.legB.rotation.x = -s("legB");
    j.armA.rotation.x = -s("armA");
    j.armB.rotation.x = -s("armB");
    j.armA.rotation.z = -s("armSpread");
    j.armB.rotation.z = s("armSpread");
    j.torso.rotation.x = s("torsoLean");
    j.head.rotation.x = s("headPitch");

    j.body.rotation.z = s("bodyRoll");
    j.body.rotation.x = s("bodyPitch");
    j.body.position.y = Math.max(0, s("bodyY"));
    const squash = Math.max(0.5, s("squash"));
    const side = 1 / Math.sqrt(squash);
    j.body.scaling.set(side, squash, side);
  }

  private pose(action: AnimationName, t: number): Pose {
    switch (action) {
      case "idle":
        return idlePose(t);
      case "run":
        return runPose(t);
      case "kick":
        return kickPose(t);
      case "celebrate":
        return celebratePose(t);
      case "keeperReady":
        return keeperReadyPose(t);
      case "diveLeft":
        return divePose(t, 1);
      case "diveRight":
        return divePose(t, -1);
      case "holdBall":
        return holdBallPose(t);
      case "slide":
        return slidePose(t);
      case "fall":
        return fallPose(t);
    }
  }
}

// ------------------------------------------------------------------ poses

function idlePose(t: number): Pose {
  const breath = Math.sin(t * 2);
  return {
    legA: 0,
    legB: 0,
    armA: 0.05 * breath,
    armB: 0.05 * breath,
    armSpread: BASE_ARM_SPREAD,
    torsoLean: 0,
    headPitch: 0.04 * Math.sin(t * 0.7),
    bodyY: 0,
    squash: 1 + 0.015 * breath,
    bodyRoll: 0,
    bodyPitch: 0,
  };
}

function runPose(t: number): Pose {
  const stride = Math.sin(t * RUN_FREQUENCY);
  const lift = Math.abs(Math.cos(t * RUN_FREQUENCY)); // 1 quando as pernas se cruzam
  return {
    legA: 0.75 * stride,
    legB: -0.75 * stride,
    armA: -0.9 * stride,
    armB: 0.9 * stride,
    armSpread: 0.2,
    torsoLean: 0.2,
    headPitch: -0.12,
    bodyY: 0.1 * lift,
    squash: 1 - 0.08 * (1 - lift),
    bodyRoll: 0,
    bodyPitch: 0,
  };
}

function kickPose(t: number): Pose {
  const u = t / KICK_DURATION;
  const pose = idlePose(t);
  pose.armSpread = 0.7;

  if (u < 0.35) {
    // Preparação: perna de chute vai para trás, corpo se encolhe.
    const k = u / 0.35;
    pose.legB = lerp(0, -1.1, k);
    pose.legA = 0.15 * k;
    pose.armA = 0.5 * k;
    pose.armB = -0.5 * k;
    pose.torsoLean = 0.15 * k;
    pose.squash = 1 - 0.1 * k;
  } else if (u < 0.5) {
    // Impacto: perna chicoteia para frente, corpo estica e joga para trás.
    const k = (u - 0.35) / 0.15;
    pose.legB = lerp(-1.1, 1.6, k);
    pose.armA = lerp(0.5, -0.6, k);
    pose.armB = lerp(-0.5, 0.6, k);
    pose.torsoLean = lerp(0.15, -0.3, k);
    pose.squash = 1.12;
    pose.bodyY = 0.05;
  } else {
    // Recuperação.
    const k = (u - 0.5) / 0.5;
    pose.legB = lerp(1.6, 0, k);
    pose.torsoLean = lerp(-0.3, 0, k);
    pose.armSpread = lerp(0.7, BASE_ARM_SPREAD, k);
  }
  return pose;
}

function celebratePose(t: number): Pose {
  const u = (t % CELEBRATE_PERIOD) / CELEBRATE_PERIOD;
  const airborne = u >= 0.2 && u <= 0.8;
  const height = airborne ? 0.55 * (1 - ((u - 0.5) / 0.3) ** 2) : 0;
  const wave = 0.35 * Math.sin(t * 12);

  let squash = 1;
  if (u < 0.2) squash = 0.82; // antecipação
  else if (airborne) squash = 1.12; // esticado no ar
  else squash = 0.85; // aterrissagem

  return {
    legA: airborne ? 0.35 : 0,
    legB: airborne ? -0.2 : 0,
    armA: wave,
    armB: -wave,
    armSpread: 2.7,
    torsoLean: -0.1,
    headPitch: -0.3,
    bodyY: height,
    squash,
    bodyRoll: 0,
    bodyPitch: 0,
  };
}

// ------------------------------------------------------------------ goleiro

/** Goleiro esperando: agachadinho, braços abertos e à frente, quicando de leve. */
function keeperReadyPose(t: number): Pose {
  const bounce = Math.sin(t * 6);
  return {
    legA: 0.1,
    legB: 0.1,
    armA: 0.45,
    armB: 0.45,
    armSpread: 0.6,
    torsoLean: 0.2,
    headPitch: -0.15,
    bodyY: 0,
    squash: 0.93 + 0.02 * bounce,
    bodyRoll: 0,
    bodyPitch: 0,
  };
}

/**
 * Ponte: agacha, se joga de lado com os braços esticados acima da cabeça,
 * fica deitado um instante e levanta. `side` 1 = para a esquerda dele.
 */
function divePose(t: number, side: 1 | -1): Pose {
  const pose = keeperReadyPose(t);
  if (t < 0.12) {
    pose.squash = 0.82; // impulso
    return pose;
  }
  const flight = Math.min(1, (t - 0.12) / 0.38);
  const getUp = t < 1.1 ? 0 : Math.min(1, (t - 1.1) / 0.45);
  const lying = 1 - getUp;
  pose.bodyRoll = side * 1.45 * Math.min(1, flight * 1.3) * lying;
  pose.bodyY = t < 0.5 ? 0.35 * Math.sin(Math.PI * flight) : 0;
  pose.armA = lerp(0.45, 2.9, Math.min(1, flight * 2) * lying);
  pose.armB = pose.armA;
  pose.armSpread = lerp(0.6, 0.15, lying);
  pose.legA = 0.35 * side * lying;
  pose.legB = -0.35 * side * lying;
  pose.torsoLean = 0.05;
  pose.squash = t < 0.5 ? 1.08 : 1;
  return pose;
}

/** Carrinho: deita para trás com as pernas esticadas na frente, desliza e levanta. */
function slidePose(t: number): Pose {
  const pose = idlePose(t);
  const down = Math.min(1, t / 0.12);
  const getUp = t < 0.6 ? 0 : Math.min(1, (t - 0.6) / 0.35);
  const lying = down * (1 - getUp);
  pose.bodyPitch = -1.15 * lying;
  pose.legA = 1.35 * lying; // perna do carrinho, esticada no chão
  pose.legB = 0.6 * lying;
  pose.armA = -0.7 * lying;
  pose.armB = 0.4 * lying;
  pose.armSpread = 0.1 + 0.6 * lying;
  pose.headPitch = 0.5 * lying;
  return pose;
}

/** Trombou e caiu: cai de cara, fica um pouco no chão e levanta. */
function fallPose(t: number): Pose {
  const pose = idlePose(t);
  const down = Math.min(1, t / 0.25);
  const getUp = t < 1.05 ? 0 : Math.min(1, (t - 1.05) / 0.4);
  const lying = down * (1 - getUp);
  pose.bodyPitch = 1.4 * lying;
  pose.armA = 2.4 * lying; // braços na frente, para amortecer
  pose.armB = 2.2 * lying;
  pose.armSpread = 0.1 + 0.4 * lying;
  pose.legA = -0.3 * lying;
  pose.headPitch = -0.6 * lying;
  pose.squash = t < 0.3 ? 0.9 : 1;
  return pose;
}

/** Bola agarrada junto ao peito. */
function holdBallPose(t: number): Pose {
  return {
    ...idlePose(t),
    armA: 1.25,
    armB: 1.25,
    armSpread: 0.28,
    torsoLean: 0.12,
    headPitch: 0.15,
  };
}

function lerp(a: number, b: number, k: number): number {
  return a + (b - a) * k;
}
