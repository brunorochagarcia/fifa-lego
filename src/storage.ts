/**
 * localStorage "à prova de falhas". Alguns navegadores bloqueiam o acesso
 * (Safari com cookies bloqueados, janela anônima antiga, cota cheia): aí o
 * jogo usa a memória e funciona normalmente, só não lembra depois de fechar.
 */
export interface SimpleStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const memory = new Map<string, string>();

const memoryStorage: SimpleStorage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => void memory.set(key, value),
};

function pickStorage(): SimpleStorage {
  try {
    const probe = "fifa-lego.probe";
    window.localStorage.setItem(probe, "1");
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    console.warn("localStorage indisponível: os dados ficam só na memória desta aba.");
    return memoryStorage;
  }
}

export const storage: SimpleStorage = pickStorage();
