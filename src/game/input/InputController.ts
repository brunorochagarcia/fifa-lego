import type { PassStyle, PlayerIntent } from "../sim/intent";

/** Direcional na tela: x para a direita, y para cima, tamanho até 1. */
interface ScreenStick {
  x: number;
  y: number;
}

const JOYSTICK_RADIUS = 60; // px
const GAMEPAD_DEADZONE = 0.2;
/**
 * Teclado "estilo console no PC": a mão direita corre nas setas e a
 * esquerda faz tudo com a bola, sem sair do lugar:
 *   W enfiada · A cruzamento · S passe · D chute · Q carrinho · Shift/E correr.
 * Espaço também chuta (era o chute antigo, e é o que os pênaltis usam).
 */
const KICK_KEYS = new Set(["KeyD", "Space"]);
const PASS_KEYS: Record<string, PassStyle> = { KeyS: "rasteiro", KeyW: "enfiada", KeyA: "alto" };
const SPRINT_KEYS = new Set(["ShiftLeft", "ShiftRight", "KeyE"]);
const TACKLE_KEYS = new Set(["KeyQ"]);
/** Xbox: A passe, Y enfiada, X cruzamento, B chute (sem a bola, carrinho), LB carrinho, RB/RT correr. */
const PAD = { pass: 0, kick: 1, lofted: 2, through: 3, tackle: 4, sprint: [5, 7] } as const;
const DIRECTION_KEYS: Record<string, [number, number]> = {
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};
const GAME_KEYS = new Set([...Object.keys(DIRECTION_KEYS), ...KICK_KEYS, ...Object.keys(PASS_KEYS), ...TACKLE_KEYS]);

/**
 * Junta teclado, controle de videogame e toque (joystick + botão) numa
 * única intenção. "Para cima" na tela vira "para o fundo do campo" conforme
 * a câmera: quem joga pensa na tela, a simulação pensa no campo.
 */
export class InputController {
  private readonly keys = new Set<string>();
  private touchStick: ScreenStick = { x: 0, y: 0 };
  private touchKick = false;
  private touchPass = false;

  constructor(hud: HTMLElement) {
    window.addEventListener("keydown", (event) => {
      if (GAME_KEYS.has(event.code)) event.preventDefault();
      this.keys.add(event.code);
    });
    window.addEventListener("keyup", (event) => this.keys.delete(event.code));
    window.addEventListener("blur", () => this.keys.clear());
    this.createJoystick(hud);
    this.createKickButton(hud);
  }

  /** Lê tudo e devolve a intenção, já no chão do campo. */
  read(cameraForward: { x: number; z: number }): PlayerIntent {
    const stick = strongest([this.keyboardStick(), this.touchStick, this.gamepadStick()]);
    const kick = this.touchKick || [...KICK_KEYS].some((k) => this.keys.has(k)) || this.gamepadButton(PAD.kick);
    const sprint = [...SPRINT_KEYS].some((k) => this.keys.has(k)) || this.gamepadButton(...PAD.sprint);
    const pass = this.readPass();
    const tackle = [...TACKLE_KEYS].some((k) => this.keys.has(k)) || this.gamepadButton(PAD.tackle);

    // Frente da câmera achatada no chão; a direita é ela girada 90°.
    const length = Math.hypot(cameraForward.x, cameraForward.z) || 1;
    const fx = cameraForward.x / length;
    const fz = cameraForward.z / length;
    return {
      move: { x: stick.x * fz + stick.y * fx, z: -stick.x * fx + stick.y * fz },
      kick,
      pass,
      sprint,
      tackle,
    };
  }

  private readPass(): PassStyle | null {
    if (this.touchPass) return "rasteiro";
    for (const [code, style] of Object.entries(PASS_KEYS)) if (this.keys.has(code)) return style;
    if (this.gamepadButton(PAD.through)) return "enfiada";
    if (this.gamepadButton(PAD.lofted)) return "alto";
    if (this.gamepadButton(PAD.pass)) return "rasteiro";
    return null;
  }

  private keyboardStick(): ScreenStick {
    let x = 0;
    let y = 0;
    for (const [code, [dx, dy]] of Object.entries(DIRECTION_KEYS)) {
      if (this.keys.has(code)) {
        x += dx;
        y += dy;
      }
    }
    const length = Math.hypot(x, y);
    return length > 1 ? { x: x / length, y: y / length } : { x, y };
  }

  private gamepadStick(): ScreenStick {
    const pad = firstGamepad();
    if (!pad) return { x: 0, y: 0 };
    const x = pad.axes[0] ?? 0;
    const y = -(pad.axes[1] ?? 0); // no controle, para baixo é positivo
    const length = Math.hypot(x, y);
    if (length < GAMEPAD_DEADZONE) return { x: 0, y: 0 };
    const scaled = Math.min(1, (length - GAMEPAD_DEADZONE) / (1 - GAMEPAD_DEADZONE));
    return { x: (x / length) * scaled, y: (y / length) * scaled };
  }

  private gamepadButton(...indices: number[]): boolean {
    const pad = firstGamepad();
    return indices.some((i) => Boolean(pad?.buttons[i]?.pressed));
  }

  /** Botão de passe na tela (só nos modos que têm passe). */
  addPassButton(hud: HTMLElement): void {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "kick-button pass-button";
    button.textContent = "👟";
    button.setAttribute("aria-label", "Passar para o colega");
    hud.append(button);
    button.addEventListener("pointerdown", (event) => {
      button.setPointerCapture(event.pointerId);
      this.touchPass = true;
      button.classList.add("is-pressed");
    });
    const release = (): void => {
      this.touchPass = false;
      button.classList.remove("is-pressed");
    };
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  /**
   * Joystick flutuante: aparece onde o dedo encosta na metade esquerda da
   * tela, então funciona para mãos de qualquer tamanho.
   */
  private createJoystick(hud: HTMLElement): void {
    const zone = div("joystick-zone");
    const base = div("joystick-base");
    const knob = div("joystick-knob");
    base.append(knob);
    zone.append(base);
    hud.append(zone);

    let pointerId: number | null = null;
    let originX = 0;
    let originY = 0;

    zone.addEventListener("pointerdown", (event) => {
      if (pointerId !== null) return;
      pointerId = event.pointerId;
      zone.setPointerCapture(event.pointerId);
      const rect = zone.getBoundingClientRect();
      originX = event.clientX;
      originY = event.clientY;
      base.style.left = `${originX - rect.left}px`;
      base.style.top = `${originY - rect.top}px`;
      base.classList.add("is-active");
    });
    zone.addEventListener("pointermove", (event) => {
      if (event.pointerId !== pointerId) return;
      let dx = event.clientX - originX;
      let dy = event.clientY - originY;
      const distance = Math.hypot(dx, dy);
      if (distance > JOYSTICK_RADIUS) {
        dx *= JOYSTICK_RADIUS / distance;
        dy *= JOYSTICK_RADIUS / distance;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.touchStick = { x: dx / JOYSTICK_RADIUS, y: -dy / JOYSTICK_RADIUS };
    });
    const release = (event: PointerEvent): void => {
      if (event.pointerId !== pointerId) return;
      pointerId = null;
      knob.style.transform = "";
      base.classList.remove("is-active");
      this.touchStick = { x: 0, y: 0 };
    };
    zone.addEventListener("pointerup", release);
    zone.addEventListener("pointercancel", release);
  }

  private createKickButton(hud: HTMLElement): void {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "kick-button";
    button.textContent = "⚽";
    button.setAttribute("aria-label", "Chutar (segure para mais força)");
    hud.append(button);

    button.addEventListener("pointerdown", (event) => {
      button.setPointerCapture(event.pointerId);
      this.touchKick = true;
      button.classList.add("is-pressed");
    });
    const release = (): void => {
      this.touchKick = false;
      button.classList.remove("is-pressed");
    };
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("contextmenu", (event) => event.preventDefault());
  }
}

function strongest(sticks: ScreenStick[]): ScreenStick {
  return sticks.reduce((best, s) => (Math.hypot(s.x, s.y) > Math.hypot(best.x, best.y) ? s : best));
}

function firstGamepad(): Gamepad | null {
  if (!navigator.getGamepads) return null;
  return navigator.getGamepads().find((pad): pad is Gamepad => pad !== null && pad.connected) ?? null;
}

function div(className: string): HTMLDivElement {
  const node = document.createElement("div");
  node.className = className;
  return node;
}
