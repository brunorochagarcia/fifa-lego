/**
 * Mola amortecida de uma dimensão: o "músculo" do efeito emborrachado.
 *
 * Em vez de pular direto para o alvo, o valor é puxado na direção dele
 * (rigidez) e freado pela própria velocidade (amortecimento). Com pouco
 * amortecimento ele passa do ponto e balança; com muito, chega devagar.
 */
export interface SpringConfig {
  /** Força que puxa para o alvo. Maior = mais rápido e "duro". */
  stiffness: number;
  /** Freio proporcional à velocidade. Menor = mais balanço. */
  damping: number;
}

export class Spring {
  value: number;
  velocity = 0;

  constructor(
    initial: number,
    private readonly config: SpringConfig,
  ) {
    this.value = initial;
  }

  /** Avança a mola `dt` segundos em direção a `target` e retorna o novo valor. */
  step(target: number, dt: number): number {
    const { stiffness, damping } = this.config;
    // O elástico puxa para o alvo; o freio segura a velocidade.
    const acceleration = stiffness * (target - this.value) - damping * this.velocity;
    // Euler semi-implícito: atualiza a velocidade primeiro e anda com a
    // velocidade nova. É bem mais estável que usar a velocidade antiga.
    this.velocity += acceleration * dt;
    this.value += this.velocity * dt;
    return this.value;
  }

  reset(value: number): void {
    this.value = value;
    this.velocity = 0;
  }
}
