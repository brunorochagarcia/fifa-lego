import { defineConfig } from "vite";
import { dataApi } from "./server/dataApi";

export default defineConfig({
  plugins: [
    // Times e jogadores salvos como arquivos JSON em data/<colecao>/.
    dataApi("data"),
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
