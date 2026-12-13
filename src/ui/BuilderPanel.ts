import { ANIMATIONS, ANIMATION_LABELS, type AnimationName } from "../animation/RubberAnimator";
import {
  HAIR_STYLES,
  HAIR_STYLE_LABELS,
  LEGWEAR,
  LEGWEAR_LABELS,
  NAME_MAX_LENGTH,
  NUMBER_MAX,
  NUMBER_MIN,
  PALETTES,
  SLEEVE_LABELS,
  SLEEVE_LENGTHS,
  clampNumber,
  sanitizeName,
  type CharacterSpec,
} from "../character/spec";
import { GOALKEEPER_SLOT, TEAM_NAME_MAX_LENGTH, type PlayerRecord, type TeamRecord } from "../roster/types";

export interface BuilderPanelEvents {
  onChange(spec: CharacterSpec): void;
  onAnimate(animation: AnimationName): void;
  onRandom(): CharacterSpec;
  onSelectTeam(teamId: string): void;
  onCreateTeam(): void;
  onRenameTeam(name: string): void;
  onDeleteTeam(): void;
  onSelectSlot(slot: number): void;
  /** Salva o boneco na vaga selecionada (cria ou atualiza o jogador dela). */
  onSave(spec: CharacterSpec): void;
  /** Salva uma cópia do boneco na primeira vaga livre do time. */
  onSaveToFreeSlot(spec: CharacterSpec): void;
  /** Tira o jogador da vaga selecionada. */
  onClearSlot(): void;
}

/**
 * Painel de montagem em HTML (fora do canvas): alvos de toque grandes,
 * rolagem nativa e campos de texto do sistema funcionam melhor no iPad.
 */
export class BuilderPanel {
  private spec: CharacterSpec;
  private readonly refreshers: Array<() => void> = [];
  private readonly status: HTMLElement;
  private readonly animationButtons = new Map<AnimationName, HTMLButtonElement>();
  private readonly rosterList: HTMLElement;
  private readonly dirtyBadge: HTMLElement;
  private readonly teamSelect: HTMLSelectElement;
  private readonly teamName: HTMLInputElement;

  constructor(
    private readonly root: HTMLElement,
    initial: CharacterSpec,
    private readonly events: BuilderPanelEvents,
  ) {
    this.spec = structuredClone(initial);
    root.replaceChildren();

    root.append(el("h1", "panel-title", "Monte seu time"));
    const fieldLink = el("a", "lab-link", "⚽ Jogar no campo");
    fieldLink.href = "./campo.html?modo=partida";
    const penaltyLink = el("a", "lab-link", "🥅 Pênaltis");
    penaltyLink.href = "./campo.html?modo=disputa";
    const labLink = el("a", "lab-link", "🧪 Laboratório da bola");
    labLink.href = "./lab.html";
    const links = el("div", "panel-links");
    links.append(fieldLink, penaltyLink, labLink);
    root.append(links);

    const team = this.section("Time");
    this.teamSelect = document.createElement("select");
    this.teamSelect.className = "text-input";
    this.teamSelect.setAttribute("aria-label", "Time em edição");
    this.teamSelect.addEventListener("change", () => this.events.onSelectTeam(this.teamSelect.value));
    this.teamName = document.createElement("input");
    this.teamName.type = "text";
    this.teamName.maxLength = TEAM_NAME_MAX_LENGTH;
    this.teamName.className = "text-input keep-case";
    this.teamName.setAttribute("aria-label", "Nome do time");
    this.teamName.addEventListener("change", () => this.events.onRenameTeam(this.teamName.value));
    const teamActions = el("div", "panel-actions");
    teamActions.append(
      button("➕ Novo time", "action", () => this.events.onCreateTeam()),
      button("🗑️ Excluir time", "action danger", () => this.events.onDeleteTeam()),
    );
    team.append(labelledField("Editando", this.teamSelect), labelledField("Nome do time", this.teamName), teamActions);

    const roster = this.section("Elenco (7 vagas)");
    this.rosterList = el("div", "roster-list");
    this.dirtyBadge = el("p", "dirty-badge", "● Alterações não salvas");
    this.dirtyBadge.hidden = true;
    roster.append(this.rosterList, this.dirtyBadge);
    const actions = el("div", "panel-actions");
    actions.append(
      button("💾 Salvar", "action", () => this.events.onSave(structuredClone(this.spec))),
      button("➕ Salvar em vaga livre", "action", () => this.events.onSaveToFreeSlot(structuredClone(this.spec))),
      button("🎲 Aleatório", "action", () => this.replaceSpec(this.events.onRandom())),
      button("🗑️ Liberar vaga", "action danger", () => this.events.onClearSlot()),
    );
    roster.append(actions);
    this.status = el("p", "panel-status", "");
    this.status.setAttribute("role", "status");
    roster.append(this.status);

    const identity = this.section("Camisa");
    identity.append(this.nameAndNumber());
    identity.append(this.swatches("Cor principal", PALETTES.kit, (s) => s.shirt.primary, (s, c) => (s.shirt.primary = c)));
    identity.append(this.swatches("Cor das mangas", PALETTES.kit, (s) => s.shirt.secondary, (s, c) => (s.shirt.secondary = c)));
    identity.append(
      this.chips("Mangas", SLEEVE_LENGTHS, SLEEVE_LABELS, (s) => s.shirt.sleeves, (s, v) => (s.shirt.sleeves = v)),
    );

    const look = this.section("Visual");
    look.append(this.swatches("Pele", PALETTES.skin, (s) => s.skinColor, (s, c) => (s.skinColor = c)));
    look.append(this.chips("Cabelo", HAIR_STYLES, HAIR_STYLE_LABELS, (s) => s.hair.style, (s, v) => (s.hair.style = v)));
    look.append(this.swatches("Cor do cabelo", PALETTES.hair, (s) => s.hair.color, (s, c) => (s.hair.color = c)));

    const kit = this.section("Uniforme");
    kit.append(this.chips("Pernas", LEGWEAR, LEGWEAR_LABELS, (s) => s.legwear, (s, v) => (s.legwear = v)));
    kit.append(this.swatches("Cor do calção / calça", PALETTES.kit, (s) => s.shortsColor, (s, c) => (s.shortsColor = c)));
    kit.append(this.swatches("Meião", PALETTES.kit, (s) => s.socksColor, (s, c) => (s.socksColor = c)));
    kit.append(this.swatches("Chuteira", PALETTES.kit, (s) => s.bootsColor, (s, c) => (s.bootsColor = c)));
    kit.append(this.glovesToggle());

    const extras = this.section("Acessórios");
    extras.append(this.headbandToggle());
    extras.append(
      this.swatches("Cor da faixa", PALETTES.kit, (s) => s.headband.color, (s, c) => {
        s.headband.color = c;
        s.headband.enabled = true; // escolher a cor já coloca a faixa
      }),
    );

    const moves = this.section("Animações");
    moves.append(this.animationRow());

    this.refreshAll();
  }

  /** Troca o boneco exibido no painel sem disparar onChange. */
  setSpec(spec: CharacterSpec): void {
    this.spec = structuredClone(spec);
    this.refreshAll();
  }

  setTeams(teams: TeamRecord[], selectedId: string): void {
    this.teamSelect.replaceChildren(
      ...teams.map((team) => {
        const option = document.createElement("option");
        option.value = team.id;
        option.textContent = team.name;
        return option;
      }),
    );
    this.teamSelect.value = selectedId;
    if (document.activeElement !== this.teamName) {
      this.teamName.value = teams.find((t) => t.id === selectedId)?.name ?? "";
    }
  }

  /**
   * Desenha as vagas do time (null = vaga livre). `dirty` marca a vaga
   * selecionada com "•" e mostra o aviso de alterações não salvas.
   */
  setRoster(slots: Array<PlayerRecord | null>, selectedSlot: number, dirty: boolean): void {
    this.dirtyBadge.hidden = !dirty;
    const items = slots.map((player, slot) => {
      const mark = dirty && slot === selectedSlot ? "• " : "";
      const role = slot === GOALKEEPER_SLOT ? "🧤 " : "";
      const label = player
        ? `${mark}${role}${player.spec.number} · ${player.spec.name || "SEM NOME"}`
        : `${mark}${role}Vaga ${slot + 1} · livre`;
      const item = button(label, "chip roster-item", () => this.events.onSelectSlot(slot));
      item.classList.toggle("is-empty", player === null);
      if (player) item.style.setProperty("--kit", player.spec.shirt.primary);
      item.classList.toggle("is-selected", slot === selectedSlot);
      return item;
    });
    this.rosterList.replaceChildren(...items);
  }

  showStatus(message: string): void {
    this.status.textContent = message;
  }

  setActiveAnimation(animation: AnimationName): void {
    for (const [name, btn] of this.animationButtons) {
      btn.classList.toggle("is-active", name === animation);
    }
  }

  // ---------------------------------------------------------------- estado

  private update(mutate: (spec: CharacterSpec) => void): void {
    mutate(this.spec);
    this.refreshAll();
    this.events.onChange(structuredClone(this.spec));
  }

  private replaceSpec(spec: CharacterSpec): void {
    this.update((s) => Object.assign(s, structuredClone(spec)));
  }

  private refreshAll(): void {
    for (const refresh of this.refreshers) refresh();
  }

  // ---------------------------------------------------------------- blocos de UI

  private section(title: string): HTMLElement {
    const section = el("section", "panel-section");
    section.append(el("h2", "section-title", title));
    this.root.append(section);
    return section;
  }

  private nameAndNumber(): HTMLElement {
    const row = el("div", "field-row");

    const name = document.createElement("input");
    name.type = "text";
    name.maxLength = NAME_MAX_LENGTH;
    name.autocapitalize = "characters";
    name.spellcheck = false;
    name.className = "text-input";
    name.setAttribute("aria-label", "Nome na camisa");
    name.addEventListener("input", () => this.update((s) => (s.name = sanitizeName(name.value))));

    const number = document.createElement("input");
    number.type = "number";
    number.inputMode = "numeric";
    number.min = String(NUMBER_MIN);
    number.max = String(NUMBER_MAX);
    number.className = "text-input number-input";
    number.setAttribute("aria-label", "Número da camisa");
    number.addEventListener("change", () => this.update((s) => (s.number = clampNumber(Number(number.value)))));

    this.refreshers.push(() => {
      if (document.activeElement !== name) name.value = this.spec.name;
      if (document.activeElement !== number) number.value = String(this.spec.number);
    });

    row.append(labelled("Nome", name), labelled("Nº", number));
    return row;
  }

  private swatches(
    label: string,
    colors: readonly string[],
    get: (s: CharacterSpec) => string,
    set: (s: CharacterSpec, color: string) => void,
  ): HTMLElement {
    const group = el("div", "option-group");
    group.append(el("span", "option-label", label));
    const row = el("div", "swatch-row");
    row.setAttribute("role", "radiogroup");
    row.setAttribute("aria-label", label);

    const buttons = colors.map((color) => {
      const btn = button("", "swatch", () => this.update((s) => set(s, color)));
      btn.style.setProperty("--swatch", color);
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-label", `${label} ${color}`);
      return btn;
    });
    row.append(...buttons);
    group.append(row);

    this.refreshers.push(() => {
      const current = get(this.spec).toLowerCase();
      buttons.forEach((btn, i) => {
        const selected = colors[i].toLowerCase() === current;
        btn.classList.toggle("is-selected", selected);
        btn.setAttribute("aria-checked", String(selected));
      });
    });
    return group;
  }

  /** Grupo de opções de texto, uma selecionada por vez. */
  private chips<T extends string>(
    label: string,
    values: readonly T[],
    labels: Record<T, string>,
    get: (s: CharacterSpec) => T,
    set: (s: CharacterSpec, value: T) => void,
  ): HTMLElement {
    const group = el("div", "option-group");
    group.append(el("span", "option-label", label));
    const row = el("div", "chip-row");
    const buttons = values.map((value) => button(labels[value], "chip", () => this.update((s) => set(s, value))));
    row.append(...buttons);
    group.append(row);
    this.refreshers.push(() =>
      buttons.forEach((btn, i) => btn.classList.toggle("is-selected", values[i] === get(this.spec))),
    );
    return group;
  }

  private glovesToggle(): HTMLElement {
    const btn = button("🧤 Luvas de goleiro", "chip toggle", () => this.update((s) => (s.gloves = !s.gloves)));
    this.refreshers.push(() => {
      btn.classList.toggle("is-selected", this.spec.gloves);
      btn.setAttribute("aria-pressed", String(this.spec.gloves));
    });
    return btn;
  }

  private headbandToggle(): HTMLElement {
    const btn = button("🎽 Faixa de cabelo", "chip toggle", () =>
      this.update((s) => (s.headband.enabled = !s.headband.enabled)),
    );
    this.refreshers.push(() => {
      btn.classList.toggle("is-selected", this.spec.headband.enabled);
      btn.setAttribute("aria-pressed", String(this.spec.headband.enabled));
    });
    return btn;
  }

  private animationRow(): HTMLElement {
    const row = el("div", "chip-row");
    for (const name of ANIMATIONS) {
      const btn = button(ANIMATION_LABELS[name], "chip", () => this.events.onAnimate(name));
      this.animationButtons.set(name, btn);
      row.append(btn);
    }
    return row;
  }
}

// ------------------------------------------------------------------ DOM helpers

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(text: string, className: string, onClick: () => void): HTMLButtonElement {
  const btn = el("button", className, text);
  btn.type = "button";
  btn.addEventListener("click", onClick);
  return btn;
}

function labelledField(text: string, input: HTMLInputElement | HTMLSelectElement): HTMLLabelElement {
  const label = labelled(text, input);
  label.classList.add("stacked");
  return label;
}

function labelled(text: string, input: HTMLInputElement | HTMLSelectElement): HTMLLabelElement {
  const label = el("label", "field");
  label.append(el("span", "option-label", text), input);
  return label;
}
