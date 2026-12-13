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
 *   W enfiada · A cruzamento · S passe · D chute · Q carrinho · E correr.
 * Espaço também chuta (era o chute antigo, e é o que os pênaltis usam).
 */
const KICK_KEYS = new Set(["KeyD", "Space"]);
const PASS_KEYS: Record<string, PassStyle> = { KeyS: "rasteiro", KeyW: "enfiada", KeyA: "alto" };
const SPRINT_KEYS = new Set(["KeyE"]);
const TACKLE_KEYS = new Set(["KeyQ"]);
/** Xbox: A passe, Y enfiada, X cruzamento, B chute (sem a bola, carrinho), LB carrinho, RB/RT correr. */
const PAD = { pass: 0, kick: 1, lofted: 2, through: 3, tackle: 4, sprint: [5, 7] } as const;
const DIRECTION_KEYS: Record<string, [number, number]> = {
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};
/** Botões de ação na tela: cada um mostra a tecla e acende quando ela é apertada. */
type Action = "kick" | PassStyle | "tackle" | "sprint";
const ACTION_BUTTONS: Array<{ action: Exclude<Action, "kick">; icon: string; label: string; key: string }> = [
  { action: "rasteiro", icon: "👟", label: "Passe", key: "S" },
  { action: "enfiada", icon: "🎯", label: "Enfiada", key: "W" },
  { action: "alto", icon: "🌈", label: "Cruzar", key: "A" },
  { action: "tackle", icon: "🛷", label: "Carrinho", key: "Q" },
  { action: "sprint", icon: "⚡", label: "Correr", key: "E" },
];
const GAME_KEYS = new Set([
  ...Object.keys(DIRECTION_KEYS),
  ...KICK_KEYS,
  ...Object.keys(PASS_KEYS),
  ...TACKLE_KEYS,
  ...SPRINT_KEYS,
]);

/**
 * Junta teclado, controle de videogame e toque (joystick + botão) numa
 * única intenção. "Para cima" na tela vira "para o fundo do campo" conforme
 * a câmera: quem joga pensa na tela, a simulação pensa no campo.
 */
export class InputController {
  private readonly keys = new Set<string>();
  private touchStick: ScreenStick = { x: 0, y: 0 };
  private touchKick = false;
  private touchPass: PassStyle | null = null;
  private touchTackle = false;
  private touchSprint = false;
  private readonly buttons = new Map<Action, HTMLElement>();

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
    const sprint =
      this.touchSprint || [...SPRINT_KEYS].some((k) => this.keys.has(k)) || this.gamepadButton(...PAD.sprint);
    const pass = this.readPass();
    const tackle =
      this.touchTackle || [...TACKLE_KEYS].some((k) => this.keys.has(k)) || this.gamepadButton(PAD.tackle);
    this.light({ kick, sprint, tackle, rasteiro: pass === "rasteiro", enfiada: pass === "enfiada", alto: pass === "alto" });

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
    if (this.touchPass) return this.touchPass;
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

  /**
   * Botões de passe, enfiada, cruzamento, carrinho e correr na tela (só nos
   * modos com passe). Servem para o toque no iPad e, no PC, de "cola": cada
   * um mostra a tecla e acende quando ela é apertada.
   */
  addActionButtons(hud: HTMLElement): void {
    const pad = div("action-pad");
    hud.append(pad);
    // Botões na esquerda (como Q W E / A S D); o direcional do toque vai para a direita.
    hud.querySelector(".joystick-zone")?.classList.add("is-right");
    // O chute entra no painel, do mesmo tamanho dos outros.
    const kick = this.buttons.get("kick");
    if (kick) {
      kick.className = "action-button action-kick";
      kick.replaceChildren(...buttonFace("⚽", "Chute", "D"));
      pad.append(kick);
    }
    for (const { action, icon, label, key } of ACTION_BUTTONS) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `action-button action-${action}`;
      button.setAttribute("aria-label", `${label} (tecla ${key})`);
      button.append(...buttonFace(icon, label, key));
      pad.append(button);
      this.buttons.set(action, button);
      holdable(button, (down) => {
        if (action === "tackle") this.touchTackle = down;
        else if (action === "sprint") this.touchSprint = down;
        else this.touchPass = down ? action : this.touchPass === action ? null : this.touchPass;
      });
    }
  }

  /** Acende o botão de cada ação apertada (pelo toque, teclado ou controle). */
  private light(pressed: Record<Action, boolean>): void {
    for (const [action, button] of this.buttons) button.classList.toggle("is-pressed", pressed[action]);
  }

  /**
   * Joystick flutuante: aparece onde o dedo encosta na metade esquerda da
   * tela (na partida, na direita), então funciona para mãos de qualquer tamanho.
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
    this.buttons.set("kick", button);
    holdable(button, (down) => (this.touchKick = down));
  }
}

/** Botão de segurar: avisa quando o dedo (ou o mouse) aperta e solta. */
function holdable(button: HTMLElement, onChange: (down: boolean) => void): void {
  button.addEventListener("pointerdown", (event) => {
    button.setPointerCapture(event.pointerId);
    onChange(true);
  });
  const release = (): void => onChange(false);
  button.addEventListener("pointerup", release);
  button.addEventListener("pointercancel", release);
  button.addEventListener("contextmenu", (event) => event.preventDefault());
}

/** Ícone, nome e tecla de um botão de ação. */
function buttonFace(icon: string, label: string, key: string): HTMLElement[] {
  const iconNode = document.createElement("span");
  iconNode.className = "action-icon";
  iconNode.textContent = icon;
  const labelNode = document.createElement("span");
  labelNode.className = "action-label";
  labelNode.textContent = label;
  return [iconNode, labelNode, keyBadge(key)];
}

function keyBadge(key: string): HTMLElement {
  const badge = document.createElement("kbd");
  badge.className = "key-badge";
  badge.textContent = key;
  return badge;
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
