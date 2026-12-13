/**
 * Números do jogo, em metros e segundos (1 unidade = 1 metro).
 * O campo fica deitado no eixo x (comprimento) e z (largura); y é a altura.
 */

export const PITCH = {
  /** Campo de society/7v7: 50 × 30 m. */
  halfLength: 25,
  halfWidth: 15,
  /** Distância das linhas até a mureta que segura a bola. */
  boardMarginX: 3,
  boardMarginZ: 2,
  centerCircleRadius: 5,
  penaltyAreaDepth: 8,
  penaltyAreaHalfWidth: 8,
  goalAreaDepth: 3,
  goalAreaHalfWidth: 4.5,
  penaltySpot: 7,
} as const;

/** Mureta em volta do campo (a bola quica nela). */
export const BOARDS = {
  x: PITCH.halfLength + PITCH.boardMarginX,
  z: PITCH.halfWidth + PITCH.boardMarginZ,
} as const;

export const GOAL = {
  /**
   * 6 × 2,4 m: maior que o de society (5 × 2 m) porque o goleiro de 1,70 m
   * parecia "tapar" o gol; fica na proporção do gol oficial (7,32 × 2,44 m).
   */
  halfWidth: 3,
  height: 2.4,
  depth: 1.5,
  /** Raio das traves e do travessão. */
  postRadius: 0.06,
} as const;

export const BALL = {
  /** Maior que a real (0,11 m) para ser fácil de ver, como nos jogos de console. */
  radius: 0.16,
  gravity: 9.81,
  /** Quanto da velocidade vertical sobra no quique na grama. */
  groundBounce: 0.55,
  postBounce: 0.6,
  boardBounce: 0.5,
  /** Resistência do ar, cresce com o quadrado da velocidade. */
  airDrag: 0.012,
  /** Freio ao rolar: uma parte proporcional à velocidade e outra fixa. */
  rollingFriction: 0.45,
  rollingDeceleration: 0.35,
} as const;

export const PLAYER = {
  /** Altura do boneco e raio do "cilindro" do corpo. */
  height: 1.7,
  radius: 0.32,
  maxSpeed: 6.5,
  dribbleSpeed: 5.6,
  /** Segurando "correr": quanto mais rápido (com bola, ela vai mais solta). */
  sprintBoost: 1.25,
  acceleration: 30,
  turnRate: 12,
  /** Com a bola no pé, vira um pouco mais devagar (para a bola acompanhar). */
  dribbleTurnRate: 8,
  /** Distância do centro do jogador até onde a bola fica ao conduzir. */
  footReach: 0.62,
} as const;

export const KICK = {
  /** Tempo segurando o botão para encher a barra de força. */
  chargeTime: 0.9,
  /** Do soltar o botão até o pé tocar a bola (bate com a animação). */
  windup: 0.12,
  duration: 0.4,
  minSpeed: 8,
  maxSpeed: 24,
  /** Até onde o pé alcança a bola no momento do chute. */
  reach: 1.0,
  /** Depois do chute, o jogador não "gruda" a bola de novo por este tempo. */
  controlCooldown: 0.35,
} as const;

export const DRIBBLE = {
  /** Bola mais longe que isso do pé não está sob controle. */
  controlRadius: 0.9,
  maxHeight: 0.45,
  /** Bola chegando mais rápido que isso (em relação ao jogador) quica no corpo. */
  maxRelativeSpeed: 7,
  /** Quem está esperando um passe domina bolas até esta velocidade. */
  receiveSpeed: 20,
  /** Força com que o pé "puxa" a bola para o lugar dela. */
  pull: 12,
  grip: 25,
} as const;

/** Carrinho: se joga deslizando no chão; só a parte do começo ("ativa") tira a bola. */
export const SLIDE = {
  speed: 8.5,
  /** Freio da grama no deslize (m/s²). */
  friction: 9,
  active: 0.5,
  duration: 0.95,
  /** Distância do corpo até o pé esticado, e o raio em que o pé pega a bola. */
  reach: 0.75,
  pokeRadius: 0.75,
  /** A bola sai do pé com esta velocidade (para a frente do carrinho). */
  pokeSpeed: 6.5,
  /** Depois de levantar, espera isto para poder dar outro. */
  cooldown: 0.8,
} as const;

/** Trombadas entre jogadores (velocidades de aproximação em m/s). */
export const IMPACT = {
  /** 0 = grudam, 1 = quicam como bolas de bilhar. */
  restitution: 0.35,
  /** Trombada a partir disto: quem está com a bola perde o domínio. */
  looseBall: 3,
  /** A partir disto: quem foi atingido cai. */
  fall: 6,
  /** Tempo caído no chão até levantar. */
  downTime: 1.35,
  /**
   * A partir disto o boneco DESMONTA (é de Lego!): dois correndo de frente
   * (6,5 + 6,5) ou carrinho em quem vem correndo. Andar/sprint em quem está
   * parado não chega lá. Fica mais tempo "no chão": as peças voltam sozinhas.
   */
  shatter: 11,
  shatterTime: 2.4,
} as const;

/** Passo fixo da simulação: 60 vezes por segundo, igual em qualquer aparelho. */
export const SIM_STEP = 1 / 60;

export const KEEPER = {
  /** Quanto o goleiro fica à frente da linha do gol. */
  lineOffset: 0.7,
  /** Até onde ele sai do gol (pequena área) e anda para os lados. */
  maxDepth: 3,
  maxLateral: 3.5,
  speed: 4,
  acceleration: 25,
  /** Tempo até perceber o chute (um goleiro perfeito defenderia tudo). */
  reactionTime: 0.4,
  /** Erro de leitura, em metros, num chute na força máxima. */
  readError: 1.1,
  /** Alcance dos braços em volta do corpo e altura máxima das mãos. */
  reach: 0.45,
  handHeight: 2.25,
  /** Ponte: tempo no ar, velocidade lateral e quanto fica deitado depois. */
  diveFlight: 0.45,
  diveSpeed: 3.8,
  diveDown: 0.7,
  diveRecover: 0.45,
  /** Comprimento do corpo deitado (dos pés até as mãos). */
  diveLength: 1.9,
  /** Bola mais rápida que isso não dá para segurar: é espalmada. */
  catchSpeed: 15,
  holdTime: 1.4,
  throwSpeed: 11,
  /** Depois de repor, ignora a bola por um tempo (para ela sair das mãos). */
  releaseCooldown: 0.8,
} as const;
