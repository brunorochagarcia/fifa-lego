import { defineConfig } from "vite";
import { playersApi } from "./server/playersApi";

export default defineConfig({
  plugins: [
    // Elenco salvo como arquivos JSON nesta pasta do projeto.
    playersApi("data/players"),
  ],
  server: {
    // Exposto na rede local para testar no iPad (http://<ip-do-notebook>:5173)
    host: true,
    port: 5173,
    watch: {
      // Salvar um jogador não deve recarregar a página.
      ignored: ["**/data/**"],
    },
  },
});
