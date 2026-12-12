import { defineConfig } from "vite";
import { dataApi } from "./server/dataApi";

export default defineConfig({
  plugins: [
    // Times e jogadores salvos como arquivos JSON em data/<colecao>/.
    dataApi("data"),
  ],
  // Caminhos relativos: o site funciona em qualquer endereço (ex.: GitHub Pages em /fifa-lego/).
  base: "./",
  build: {
    // Navegadores um pouco mais antigos também (ex.: Safari 14/15 em Macs e iPads antigos).
    target: ["es2020", "chrome87", "edge88", "firefox78", "safari14"],
    // Três páginas: o montador (index), o laboratório da bola e o campo.
    rolldownOptions: {
      input: { main: "index.html", lab: "lab.html", campo: "campo.html" },
    },
  },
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
