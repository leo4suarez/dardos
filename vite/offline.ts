// La versión publicada abre sin conexión: un service worker con la lista de todo lo que hay en `dist`.

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { Plugin } from "vite";

const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));

/**
 * Al instalarse guarda todo. Después, la página y el manifiesto se piden primero a la red, para
 * que lo publicado llegue enseguida; lo demás lleva la huella en el nombre y sale de lo guardado. La versión
 * nueva del worker espera a que se cierre la vieja: una partida abierta nunca cambia de archivos a la mitad.
 */
export function offline(): Plugin {
  let publicDir = "";
  return {
    name: "sin-conexion",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle(_, bundle) {
      const mark = createHash("sha256");
      const own = publicDir && existsSync(publicDir) ? walk(publicDir).map((file) => relative(publicDir, file).split(sep).join("/")).filter((file) => !file.startsWith(".")) : [];
      for (const file of own) mark.update(file).update(readFileSync(join(publicDir, file)));
      for (const [file, out] of Object.entries(bundle)) mark.update(file).update(out.type === "chunk" ? out.code : out.source);
      const files = [...new Set(["./", ...Object.keys(bundle).filter((file) => file !== "index.html"), ...own])].sort();
      mark.update(worker("", files));
      this.emitFile({ type: "asset", fileName: "sw.js", source: worker(mark.digest("hex").slice(0, 12), files) });
    },
  };
}

const worker = (version: string, files: string[]) => `// Hecho por vite/offline.ts al compilar.
const CACHE = "dardos-${version}";
const FILES = ${JSON.stringify(files)};
const FRESH = /\\/(manifest\\.webmanifest)$/;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("dardos-") && key !== CACHE).map((key) => caches.delete(key)))));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  if (request.mode === "navigate") event.respondWith(network(request, "./"));
  else if (FRESH.test(url.pathname)) event.respondWith(network(request, request));
  else event.respondWith(stored(request));
});

async function network(request, key) {
  try {
    const response = await fetch(request);
    if (response.ok) await (await caches.open(CACHE)).put(key, response.clone());
    return response;
  } catch {
    return (await caches.match(key, { ignoreSearch: true, ignoreVary: true })) ?? Response.error();
  }
}

// Sin \`ignoreVary\` no encuentra los módulos: el servidor responde \`Vary: Origin\` y el navegador los pide con \`Origin\`.
async function stored(request) {
  const hit = await caches.match(request, { ignoreVary: true });
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await (await caches.open(CACHE)).put(request, response.clone());
  return response;
}
`;
