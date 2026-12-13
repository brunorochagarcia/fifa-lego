import { createBall, resetBall, stepBall, type BallEvent } from "./Ball";
import { DRIBBLE, GOAL, IMPACT, KEEPER, KICK, PITCH, PLAYER, SIM_STEP, SLIDE } from "./constants";
import { createKeeper, stepKeeper, type KeeperEvent, type KeeperState } from "./Goalkeeper";
import { IDLE_INTENT, type PassStyle, type PlayerIntent } from "./intent";
import { createPlayer, footPoint, stepPlayer, type PlayerEvent, type PlayerState } from "./Player";
import { DIFFICULTIES, type Difficulty } from "./difficulty";
import { createRandom } from "./random";
import { clamp, copy, type Vec3 } from "./vec";
import type { GameEvent, Pose } from "./world";

export type TeamId = "user" | "rival";

export type MatchEvent =
  | { type: "matchGoal"; team: TeamId; user: number; rival: number }
  | { type: "matchOver"; user: number; rival: number }
  | { type: "controlSwitch"; who: string };

export interface Footballer {
  id: string;
  team: TeamId;
  /** Posição na escalação (0 = o escolhido / primeiro do time). */
  index: number;
  state: PlayerState;
  before: Pose;
}

export interface MatchKeeper {
  id: string;
  team: TeamId;
  state: KeeperState;
  before: Pose;
}

/** Memória da IA de cada jogador (o que ela está fazendo com a bola). */
interface Brain {
  shotPower: number | null;
  aimZ: number;
  passCooldown: number;
  tackleCooldown: number;
}

export const GOALS_TO_WIN = 5;
const CELEBRATION_TIME = 3;
/**
 * Dividida (sem carrinho): o pé do adversário perto da bola por um tempo
 * toma a bola. Você toma mais rápido que a IA (a disputa é com uma criança);
 * quem está no sprint perde mais fácil (a bola vai mais solta).
 */
const STEAL = { radius: 0.8, sprintFactor: 0.7, lostCooldown: 0.6 };
/** A IA dá carrinho a esta distância de quem está com a bola, de vez em quando. */
const AI_TACKLE = { range: 2.2, cooldown: 4 };
const SWITCH_COOLDOWN = 0.6;

/** Para que lado cada time ataca: você para a direita da tela (+x). */
export const attackDir = (team: TeamId): 1 | -1 => (team === "user" ? 1 : -1);

/**
 * Partida 2 × 2 (M2): dois jogadores de linha por time e um goleiro da IA
 * em cada gol. Você controla um jogador do seu time por vez (troca no
 * passe ou indo atrás da bola); o colega e o time rival são da IA.
 */
export class Match {
  readonly ball = createBall();
  ballBefore: Vec3 = copy(this.ball.position);
  readonly players: Footballer[];
  readonly keepers: MatchKeeper[];
  readonly score = { user: 0, rival: 0 };
  phase: "play" | "goal" | "over" = "play";
  alpha = 0;
  /** Índice (em `players`) de quem você controla agora. */
  controlled = 0;
  /** Nível da IA (pode mudar no meio da partida). */
  difficulty: Difficulty = DIFFICULTIES.normal;

  private phaseTime = 0;
  private owner: Footballer | null = null;
  private contest = new Map<string, number>();
  private brains = new Map<string, Brain>();
  /** Quem acabou de receber um passe (corre para a bola) e quem acabou de passar (não volta para buscar). */
  private receiver: { id: string; time: number } | null = null;
  private passer: { id: string; time: number } | null = null;
  private switchTimer = 0;
  private lastScorer: TeamId = "user";
  private accumulator = 0;
  private readonly random: () => number;
  private pending: GameEvent[] = [];

  constructor(seed = Date.now()) {
    this.random = createRandom(seed);
    const make = (team: TeamId, index: number): Footballer => {
      const state = createPlayer();
      return { id: `${team}-${index}`, team, index, state, before: pose(state) };
    };
    this.players = [make("user", 0), make("user", 1), make("rival", 0), make("rival", 1)];
    for (const p of this.players) this.brains.set(p.id, { shotPower: null, aimZ: 0, passCooldown: 0, tackleCooldown: 0 });
    const keeper = (team: TeamId): MatchKeeper => {
      const state = createKeeper(attackDir(team) === 1 ? -1 : 1); // defende o gol de trás
      return { id: `${team}-gk`, team, state, before: pose(state) };
    };
    this.keepers = [keeper("user"), keeper("rival")];
    this.kickoff("user");
  }

  get human(): Footballer {
    return this.players[this.controlled];
  }

  restart(): void {
    this.score.user = 0;
    this.score.rival = 0;
    this.kickoff("user");
  }

  update(frameDt: number, intent: PlayerIntent): GameEvent[] {
    const events = this.pending;
    this.pending = [];
    this.accumulator = Math.min(this.accumulator + frameDt, 0.25);
    while (this.accumulator >= SIM_STEP) {
      this.accumulator -= SIM_STEP;
      this.ballBefore = copy(this.ball.position);
      for (const p of [...this.players, ...this.keepers]) p.before = pose(p.state);
      this.step(intent, events);
    }
    this.alpha = this.accumulator / SIM_STEP;
    return events;
  }

  // ---------------------------------------------------------------- passo

  private step(humanIntent: PlayerIntent, events: GameEvent[]): void {
    const h = SIM_STEP;
    this.phaseTime += h;
    this.tick(h);

    const live = this.phase === "play";
    this.resolvePossession(h);

    for (const p of this.players) {
      const intent = !live ? IDLE_INTENT : p === this.human ? this.humanIntent(humanIntent) : this.aiIntent(p);
      const playerEvents: PlayerEvent[] = [];
      stepPlayer(p.state, intent, this.ball, h, playerEvents);
      for (const event of playerEvents) {
        events.push({ ...event, who: p.id });
        if (event.type === "kickContact" && event.pass) this.afterPass(p, events);
        if (event.type === "slideBall") this.loseBall(this.owner, p);
      }
    }

    const ballEvents: BallEvent[] = [];
    stepBall(this.ball, h, ballEvents);

    for (const k of this.keepers) {
      const keeperEvents: KeeperEvent[] = [];
      if (live) stepKeeper(k.state, this.ball, h, this.random, keeperEvents);
      else {
        // Bola morta (gol ou fim): o goleiro não toca nela.
        k.state.cooldown = Math.max(k.state.cooldown, h * 2);
        stepKeeper(k.state, this.ball, h, this.random, keeperEvents, { move: { x: 0, z: 0 }, dive: 0 });
      }
      for (const event of keeperEvents) events.push({ ...event, who: k.id });
    }

    this.collideBodies(events);
    this.owner = this.players.find((p) => p.state.hasBall) ?? null;
    if (this.owner?.team === "user") this.setControl(this.owner, events);

    for (const event of ballEvents) {
      if (event.type !== "goal") events.push(event);
      else if (live) this.goal(event.side === 1 ? "user" : "rival", events);
    }
    if (live) this.autoSwitch(events);

    if (this.phase === "goal" && this.phaseTime >= CELEBRATION_TIME) {
      if (Math.max(this.score.user, this.score.rival) >= GOALS_TO_WIN) {
        this.phase = "over";
        this.phaseTime = 0;
        events.push({ type: "matchOver", ...this.score });
      } else {
        this.kickoff(this.lastScorer === "user" ? "rival" : "user");
        events.push(...this.pending.splice(0));
      }
    }
  }

  private tick(h: number): void {
    for (const brain of this.brains.values()) {
      brain.passCooldown = Math.max(0, brain.passCooldown - h);
      brain.tackleCooldown = Math.max(0, brain.tackleCooldown - h);
    }
    if (this.receiver && (this.receiver.time -= h) <= 0) this.receiver = null;
    if (this.passer && (this.passer.time -= h) <= 0) this.passer = null;
    this.switchTimer = Math.max(0, this.switchTimer - h);
  }

  private goal(team: TeamId, events: GameEvent[]): void {
    this.score[team]++;
    this.lastScorer = team;
    this.phase = "goal";
    this.phaseTime = 0;
    events.push({ type: "goal", side: attackDir(team) }, { type: "matchGoal", team, ...this.score });
  }

  /** Saída de bola: quem tomou o gol começa com ela no meio de campo. */
  private kickoff(team: TeamId): void {
    resetBall(this.ball);
    this.ballBefore = copy(this.ball.position);
    for (const p of this.players) {
      const d = attackDir(p.team);
      const kicking = p.team === team;
      const spot = kicking
        ? p.index === 0
          ? { x: -d * 0.9, z: 0 }
          : { x: -d * 8, z: 6 }
        : { x: -d * 9, z: p.index === 0 ? -3 : 4 };
      Object.assign(p.state, createPlayer(spot.x, spot.z, d > 0 ? Math.PI / 2 : -Math.PI / 2));
      p.before = pose(p.state);
    }
    for (const k of this.keepers) {
      Object.assign(k.state, createKeeper(k.state.side));
      k.before = pose(k.state);
    }
    this.owner = null;
    this.receiver = null;
    this.passer = null;
    this.contest.clear();
    this.controlled = 0;
    this.phase = "play";
    this.phaseTime = 0;
    this.pending.push({ type: "reset" }, { type: "controlSwitch", who: this.human.id });
  }

  // ---------------------------------------------------------------- posse de bola

  /**
   * Só um jogador conduz por vez. O adversário que fica com o pé perto da
   * bola por um instante toma a bola (o dono perde o domínio por um
   * tempo). Colega não toma bola do colega. Carrinho e trombada são à parte.
   */
  private resolvePossession(h: number): void {
    const ball = this.ball;
    const reach = (p: Footballer): number => flatDistance(footPoint(p.state), ball.position);
    const eligible = (p: Footballer): boolean =>
      p.state.controlCooldown === 0 &&
      p.state.slideTime === null &&
      p.state.downTime === 0 &&
      (p.state.kickTime === null || p.state.kickTime < KICK.windup) &&
      !ball.held &&
      ball.inGoal === 0 &&
      ball.position.y < DRIBBLE.maxHeight &&
      reach(p) < DRIBBLE.controlRadius;

    let owner = this.owner && eligible(this.owner) ? this.owner : null;
    if (owner) {
      for (const p of this.players) {
        if (p.team === owner.team || !eligible(p)) {
          this.contest.delete(p.id);
          continue;
        }
        const before = this.contest.get(p.id) ?? 0;
        const time = reach(p) < STEAL.radius ? before + h : Math.max(0, before - h);
        this.contest.set(p.id, time);
        const needed =
          (p.team === "user" ? this.difficulty.userStealTime : this.difficulty.rivalStealTime) *
          (owner.state.sprinting ? STEAL.sprintFactor : 1);
        if (time >= needed) {
          owner.state.controlCooldown = STEAL.lostCooldown;
          owner.state.hasBall = false;
          owner = p;
          this.contest.clear();
          break;
        }
      }
    } else {
      const candidates = this.players.filter(eligible).sort((a, b) => reach(a) - reach(b));
      owner = candidates[0] ?? null;
    }
    for (const p of this.players) {
      p.state.blocked = owner !== null && p !== owner;
      p.state.receiving = this.receiver?.id === p.id;
    }
    this.owner = owner;
  }

  // ---------------------------------------------------------------- você

  /** Seu comando, mais o alvo do passe (o colega) calculado aqui. */
  private humanIntent(intent: PlayerIntent): PlayerIntent {
    const me = this.human;
    const mate = this.players.find((p) => p.team === me.team && p !== me);
    let move = intent.move;
    // Sem a bola, com o adversário conduzindo: o botão de chute vira carrinho.
    const defending = this.owner !== null && this.owner.team !== me.team;
    const tackle = Boolean(intent.tackle) || (defending && intent.kick && me.state.charge === null);
    const kick = defending && me.state.charge === null ? false : intent.kick;
    // Recebendo um passe sem mexer no direcional: corre sozinho para a bola.
    if (this.receiver?.id === me.id && Math.hypot(move.x, move.z) < 0.2 && !me.state.hasBall) {
      move = this.moveTo(me, intercept(this.ball.position, this.ball.velocity, 0.3), 1);
    }
    return { ...intent, move, kick, tackle, passTarget: mate && intent.pass ? this.passTarget(mate, intent.pass) : null };
  }

  private passTarget(mate: Footballer, style: PassStyle): { x: number; z: number } {
    const m = mate.state;
    if (style === "enfiada") {
      // No espaço à frente dele, em direção ao gol adversário.
      const d = attackDir(mate.team);
      const goal = { x: d * PITCH.halfLength, z: 0 };
      const dx = goal.x - m.position.x;
      const dz = goal.z - m.position.z;
      const length = Math.hypot(dx, dz) || 1;
      const lead = Math.min(6, length - 3);
      return { x: m.position.x + (dx / length) * lead, z: m.position.z + (dz / length) * lead };
    }
    const lead = style === "alto" ? 0.6 : 0.3;
    return { x: m.position.x + m.velocity.x * lead, z: m.position.z + m.velocity.z * lead };
  }

  private afterPass(passer: Footballer, events: GameEvent[]): void {
    const mate = this.players.find((p) => p.team === passer.team && p !== passer);
    if (!mate) return;
    this.receiver = { id: mate.id, time: 2.2 };
    // Quem recebe não devolve na hora (sem "pingue-pongue" de passes).
    this.brains.get(mate.id)!.passCooldown = 1.5;
    this.passer = { id: passer.id, time: 1.2 };
    if (passer.team === "user") this.setControl(mate, events);
  }

  private setControl(p: Footballer, events: GameEvent[]): void {
    const index = this.players.indexOf(p);
    if (index === this.controlled || p.team !== "user") return;
    this.controlled = index;
    this.switchTimer = SWITCH_COOLDOWN;
    events.push({ type: "controlSwitch", who: p.id });
  }

  /** Sem a bola com o seu time: você passa a controlar quem está mais perto dela. */
  private autoSwitch(events: GameEvent[]): void {
    if (this.switchTimer > 0 || this.owner?.team === "user" || this.receiver) return;
    const me = this.human;
    const mate = this.players.find((p) => p.team === "user" && p !== me);
    if (!mate) return;
    const target = intercept(this.ball.position, this.ball.velocity, 0.4);
    if (flatDistance(mate.state.position, target) + 2 < flatDistance(me.state.position, target)) {
      this.setControl(mate, events);
    }
  }

  // ---------------------------------------------------------------- IA

  private aiIntent(p: Footballer): PlayerIntent {
    // O time da IA corre um pouco menos (para a disputa ser justa com uma criança).
    const pace = p.team === "rival" ? this.difficulty.rivalPace : 1;
    if (this.owner === p || p.state.charge !== null || p.state.kickTime !== null) return this.carrier(p, pace);

    const ball = this.ball.position;
    const d = attackDir(p.team);
    const teamHasBall = this.owner?.team === p.team;
    if (this.receiver?.id === p.id) {
      return this.idle(this.moveTo(p, intercept(ball, this.ball.velocity, 0.3), pace));
    }
    if (teamHasBall && this.owner) {
      // Apoio: à frente de quem está com a bola, do outro lado do campo.
      const o = this.owner.state.position;
      const target = { x: clamp(o.x + d * 7, -PITCH.halfLength + 4, PITCH.halfLength - 4), z: o.z > 0 ? -5 : 5 };
      return this.idle(this.moveTo(p, target, pace * 0.85));
    }

    // Sem a bola: o mais perto vai nela; o outro fica entre a bola e o gol.
    const target = intercept(ball, this.ball.velocity, 0.35);
    const mates = this.players.filter((q) => q.team === p.team && this.passer?.id !== q.id);
    const chaser = mates.reduce<Footballer | null>(
      (best, q) => (!best || flatDistance(q.state.position, target) < flatDistance(best.state.position, target) ? q : best),
      null,
    );
    if (chaser === p) {
      const far = flatDistance(p.state.position, target) > 8;
      return { ...this.idle(this.moveTo(p, target, pace)), sprint: far, tackle: this.wantsTackle(p) };
    }
    const ownGoalX = -d * PITCH.halfLength;
    const cover = { x: ownGoalX + (ball.x - ownGoalX) * 0.45, z: ball.z * 0.5 };
    return this.idle(this.moveTo(p, cover, pace * 0.9));
  }

  /** IA com a bola: conduz para o gol, passa se apertarem, chuta de perto. */
  private carrier(p: Footballer, pace: number): PlayerIntent {
    const brain = this.brains.get(p.id)!;
    const me = p.state;
    const d = attackDir(p.team);
    const goalX = d * PITCH.halfLength;

    // Já está chutando: segura até a força planejada, solta mirando no canto.
    if (me.charge !== null || me.kickTime !== null) {
      const aim = this.toward(me.position, { x: goalX, z: brain.aimZ });
      const holding = me.charge !== null && me.charge < (brain.shotPower ?? 0.5);
      return { ...IDLE_INTENT, move: aim, kick: holding };
    }

    const distance = Math.hypot(goalX - me.position.x, me.position.z);
    // O seu colega (IA) joga sempre no normal; a dificuldade muda só o rival.
    const level = p.team === "rival" ? this.difficulty : DIFFICULTIES.normal;
    if (distance < level.shotRange && Math.abs(me.position.z) < 9) {
      // Mira no canto longe do goleiro, mas a IA erra a mira (às vezes no meio, às vezes fora).
      const keeper = this.keepers.find((k) => k.team !== p.team)!.state;
      const corner = GOAL.halfWidth * (0.35 + 0.55 * this.random());
      brain.aimZ = (keeper.position.z > 0 ? -corner : corner) + (this.random() - 0.5) * level.aimError;
      brain.shotPower = clamp((distance - 4) / 14, 0.35, 0.85);
      return { ...IDLE_INTENT, move: this.toward(me.position, { x: goalX, z: brain.aimZ }), kick: true };
    }

    const mate = this.players.find((q) => q.team === p.team && q !== p)!;
    const opponents = this.players.filter((q) => q.team !== p.team);
    const pressure = opponents.find((q) => {
      const dx = q.state.position.x - me.position.x;
      return flatDistance(q.state.position, me.position) < 2.4 && dx * d > -0.5;
    });
    const mateOpen = opponents.every((q) => flatDistance(q.state.position, mate.state.position) > 2.5);
    if (brain.passCooldown === 0 && mateOpen && (pressure || this.random() < 0.0015)) {
      brain.passCooldown = 3;
      const ahead = (mate.state.position.x - me.position.x) * d > 3;
      const style: PassStyle = ahead && this.random() < 0.5 ? "enfiada" : "rasteiro";
      return { ...IDLE_INTENT, pass: style, passTarget: this.passTarget(mate, style) };
    }

    // Conduz para o gol, desviando de quem está na frente.
    const move = this.toward(me.position, { x: goalX, z: me.position.z * 0.6 });
    if (pressure) {
      const away = Math.sign(me.position.z - pressure.state.position.z) || 1;
      move.z += away * 0.8;
      const length = Math.hypot(move.x, move.z);
      move.x /= length;
      move.z /= length;
    }
    return { ...IDLE_INTENT, move: { x: move.x * pace, z: move.z * pace } };
  }

  /** Carrinho da IA: perto de quem está com a bola, de frente para ela, às vezes. */
  private wantsTackle(p: Footballer): boolean {
    const owner = this.owner;
    const brain = this.brains.get(p.id)!;
    if (!owner || owner.team === p.team || brain.tackleCooldown > 0) return false;
    const me = p.state;
    const dx = this.ball.position.x - me.position.x;
    const dz = this.ball.position.z - me.position.z;
    const distance = Math.hypot(dx, dz);
    const facingBall = (Math.sin(me.facing) * dx + Math.cos(me.facing) * dz) / (distance || 1) > 0.8;
    if (distance > AI_TACKLE.range || distance < 0.9 || !facingBall || this.random() > (p.team === "rival" ? this.difficulty : DIFFICULTIES.normal).tackleChance) return false;
    brain.tackleCooldown = AI_TACKLE.cooldown;
    return true;
  }

  /** Quem estava com a bola perde o domínio (carrinho ou trombada). */
  private loseBall(owner: Footballer | null, by: Footballer): void {
    if (!owner || owner === by) return;
    owner.state.hasBall = false;
    owner.state.controlCooldown = Math.max(owner.state.controlCooldown, STEAL.lostCooldown);
    this.contest.clear();
  }

  private idle(move: { x: number; z: number }): PlayerIntent {
    return { ...IDLE_INTENT, move };
  }

  private moveTo(p: Footballer, target: { x: number; z: number }, speed: number): { x: number; z: number } {
    const dx = target.x - p.state.position.x;
    const dz = target.z - p.state.position.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.4) return { x: 0, z: 0 };
    const amount = Math.min(1, distance / 1.5) * speed;
    return { x: (dx / distance) * amount, z: (dz / distance) * amount };
  }

  private toward(from: Vec3, to: { x: number; z: number }): { x: number; z: number } {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const length = Math.hypot(dx, dz) || 1;
    return { x: dx / length, z: dz / length };
  }

  // ---------------------------------------------------------------- corpos

  /**
   * Trombadas: dois corpos que se encostam trocam velocidade (como bolas de
   * bilhar amortecidas) e são separados. Quanto mais rápido se aproximavam,
   * maior o tranco: quem conduz perde a bola e, forte o bastante (ou no
   * carrinho), quem foi atingido cai. Colegas só se empurram.
   */
  private collideBodies(events: GameEvent[]): void {
    const minDistance = PLAYER.radius * 2;
    for (let i = 0; i < this.players.length; i++) {
      for (let j = i + 1; j < this.players.length; j++) {
        const A = this.players[i];
        const B = this.players[j];
        const a = A.state;
        const b = B.state;
        const dx = b.position.x - a.position.x;
        const dz = b.position.z - a.position.z;
        const distance = Math.hypot(dx, dz);
        if (distance >= minDistance || distance < 1e-6) continue;
        const nx = dx / distance;
        const nz = dz / distance;
        // Quanto cada um vinha "para cima" do outro, antes do choque.
        const aInto = a.velocity.x * nx + a.velocity.z * nz;
        const bInto = -(b.velocity.x * nx + b.velocity.z * nz);
        const approach = aInto + bInto;
        if (approach > 0) {
          const impulse = (approach * (1 + IMPACT.restitution)) / 2;
          a.velocity.x -= impulse * nx;
          a.velocity.z -= impulse * nz;
          b.velocity.x += impulse * nx;
          b.velocity.z += impulse * nz;
          if (A.team !== B.team) this.impact(A, B, aInto, bInto, approach, { x: nx, z: nz }, events);
        }
      }
    }
    this.separateBodies();
  }

  private impact(
    A: Footballer,
    B: Footballer,
    aInto: number,
    bInto: number,
    approach: number,
    n: { x: number; z: number },
    events: GameEvent[],
  ): void {
    const sliding = (p: Footballer): boolean => p.state.slideTime !== null && p.state.slideTime < SLIDE.active;
    let victim: Footballer | null = null;
    if (sliding(A) && !sliding(B)) victim = B;
    else if (sliding(B) && !sliding(A)) victim = A;
    else if (approach >= IMPACT.fall) victim = aInto < bInto ? A : B; // cai quem vinha mais devagar
    const hitter = victim === A ? B : A;

    if (victim && victim.state.downTime === 0) {
      // B é empurrado no sentido de n; A, no contrário.
      const pushOf = (p: Footballer) => (p === B ? n : { x: -n.x, z: -n.z });
      // No Fácil, o seu carrinho quase sempre desmonta o rival (é o momento mais divertido).
      const luckySlide =
        sliding(hitter) && hitter.team === "user" && this.random() < this.difficulty.slideShatterChance;
      const shatter = approach >= IMPACT.shatter || luckySlide;
      // De frente, os dois correndo: os dois desmontam.
      const headOn = shatter && !sliding(hitter) && aInto > 4 && bInto > 4;
      this.knockDown(victim, hitter, approach, shatter, pushOf(victim), events);
      if (headOn) this.knockDown(hitter, victim, approach, true, pushOf(hitter), events);
      else events.push({ type: "bump", strength: approach, fall: false, who: hitter.id });
      return;
    }
    if (approach < 1.5) return;
    if (approach >= IMPACT.looseBall) {
      if (A.state.hasBall) this.loseBall(A, B);
      if (B.state.hasBall) this.loseBall(B, A);
    }
    events.push({ type: "bump", strength: approach, fall: false, who: A.id });
    events.push({ type: "bump", strength: approach, fall: false, who: B.id });
  }

  /** Derrubado (ou desmontado): perde a bola e fica um tempo no chão. */
  private knockDown(
    p: Footballer,
    by: Footballer,
    strength: number,
    shatter: boolean,
    push: { x: number; z: number },
    events: GameEvent[],
  ): void {
    if (p.state.downTime > 0) return;
    this.loseBall(p, by);
    p.state.downTime = shatter ? IMPACT.shatterTime : IMPACT.downTime;
    p.state.slideTime = null;
    p.state.velocity.x *= shatter ? 0.2 : 0.6;
    p.state.velocity.z *= shatter ? 0.2 : 0.6;
    events.push({ type: "bump", strength, fall: true, shatter, push, who: p.id });
  }

  /** Ninguém atravessa ninguém: empurra os dois para fora (goleiro deitado não conta). */
  private separateBodies(): void {
    const bodies = [
      ...this.players.map((p) => p.state.position),
      ...this.keepers.filter((k) => k.state.mode === "ready").map((k) => k.state.position),
    ];
    const minDistance = PLAYER.radius * 2;
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i];
        const b = bodies[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const distance = Math.hypot(dx, dz);
        if (distance >= minDistance || distance < 1e-6) continue;
        const push = (minDistance - distance) / 2;
        a.x -= (dx / distance) * push;
        a.z -= (dz / distance) * push;
        b.x += (dx / distance) * push;
        b.z += (dz / distance) * push;
      }
    }
    // O goleiro não sai da área por causa de um empurrão.
    for (const k of this.keepers) {
      const p = k.state.position;
      const line = k.state.side * (PITCH.halfLength - 0.3);
      const area = k.state.side * (PITCH.halfLength - KEEPER.maxDepth);
      p.x = clamp(p.x, Math.min(line, area), Math.max(line, area));
    }
  }
}

function pose(state: { position: Vec3; facing: number }): Pose {
  return { position: copy(state.position), facing: state.facing };
}

/** Onde a bola vai estar daqui a pouco (para correr até lá, não atrás dela). */
function intercept(position: Vec3, velocity: Vec3, seconds: number): { x: number; z: number } {
  return { x: position.x + velocity.x * seconds, z: position.z + velocity.z * seconds };
}

/** Distância no chão entre dois pontos (só x e z). */
function flatDistance(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
