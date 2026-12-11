import { defineConfig } from "vite";

export default defineConfig({
  server: {
    // Exposto na rede local para testar no iPad (http://<ip-do-notebook>:5173)
    host: true,
    port: 5173,
  },
});
