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
    // TODO(human): implementar a física da mola amortecida.
    // Hoje o valor pula direto para o alvo: o boneco anima, mas fica "rígido".
    // Use this.config.stiffness, this.config.damping, this.velocity e dt
    // para calcular a aceleração, atualizar a velocidade e depois o valor.
    void dt;
    void this.config;
    this.velocity = 0;
    this.value = target;
    return this.value;
  }

  reset(value: number): void {
    this.value = value;
    this.velocity = 0;
  }
}
