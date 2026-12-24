import { defineConfig } from "vite";
import { wgslVitePlugin } from "vgpu/client";
import { offline } from "./vite/offline.ts";
import { PHONE_PORT, ownCertificate, phoneDoor } from "./vite/phone.ts";

export default defineConfig(({ mode, command }) => ({
  base: "./",
  // `npm run celular`: abierto a la red de casa, y sin recargarle la página a quien está jugando.
  ...(mode === "celular" && command === "serve"
    ? { cacheDir: "node_modules/.vite-celular", server: { port: PHONE_PORT, strictPort: true, host: "0.0.0.0", allowedHosts: [".local"], https: ownCertificate(), hmr: false, ws: false } }
    : { server: { port: 5360, strictPort: true, host: "127.0.0.1" } }),
  build: { target: "esnext" },
  plugins: [wgslVitePlugin(), phoneDoor(), offline()],
}));
