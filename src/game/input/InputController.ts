import type { PlayerIntent } from "../sim/intent";

/** Direcional na tela: x para a direita, y para cima, tamanho até 1. */
interface ScreenStick {
  x: number;
  y: number;
}

const JOYSTICK_RADIUS = 60; // px
const GAMEPAD_DEADZONE = 0.2;
const KICK_KEYS = new Set(["Space", "KeyJ", "KeyK"]);
const DIRECTION_KEYS: Record<string, [number, number]> = {
  ArrowUp: [0, 1],
  KeyW: [0, 1],
  ArrowDown: [0, -1],
  KeyS: [0, -1],
  ArrowLeft: [-1, 0],
  KeyA: [-1, 0],
  ArrowRight: [1, 0],
  KeyD: [1, 0],
};

/**
 * Junta teclado, controle de videogame e toque (joystick + botão) numa
 * única intenção. "Para cima" na tela vira "para o fundo do campo" conforme
 * a câmera: quem joga pensa na tela, a simulação pensa no campo.
 */
export class InputController {
  private readonly keys = new Set<string>();
  private touchStick: ScreenStick = { x: 0, y: 0 };
  private touchKick = false;

  constructor(hud: HTMLElement) {
    window.addEventListener("keydown", (event) => {
      if (event.code in DIRECTION_KEYS || KICK_KEYS.has(event.code)) event.preventDefault();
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
    const kick = this.touchKick || [...KICK_KEYS].some((k) => this.keys.has(k)) || this.gamepadKick();

    // Frente da câmera achatada no chão; a direita é ela girada 90°.
    const length = Math.hypot(cameraForward.x, cameraForward.z) || 1;
    const fx = cameraForward.x / length;
    const fz = cameraForward.z / length;
    return {
      move: { x: stick.x * fz + stick.y * fx, z: -stick.x * fx + stick.y * fz },
      kick,
    };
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

  /** Botões A ou B do controle (no Xbox, os de passe e chute). */
  private gamepadKick(): boolean {
    const pad = firstGamepad();
    return Boolean(pad?.buttons[0]?.pressed || pad?.buttons[1]?.pressed);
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
