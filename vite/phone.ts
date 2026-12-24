// `npm run celular`: el anotador servido a la red de casa, para probarlo en el teléfono o instalarlo ahí.

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { Socket } from "node:net";
import { hostname, networkInterfaces } from "node:os";
import { resolve } from "node:path";
import type { Plugin } from "vite";

export const PHONE_PORT = 5362;

const DIR = resolve(import.meta.dirname, "../.celular");
const ROOT = { key: resolve(DIR, "raiz-clave.pem"), cert: resolve(DIR, "raiz.pem") };
const LEAF = { key: resolve(DIR, "clave.pem"), cert: resolve(DIR, "certificado.pem") };
const NAME = hostname().replace(/\.local$/, "");
/** Las direcciones de una red de casa. La raíz no puede firmar ninguna otra. */
const HOME = [["10.0.0.0", "255.0.0.0"], ["172.16.0.0", "255.240.0.0"], ["192.168.0.0", "255.255.0.0"], ["127.0.0.0", "255.0.0.0"]];
const number = (ip: string) => ip.split(".").reduce((n, part) => n * 256 + Number(part), 0);
const atHome = (ip: string) => HOME.some(([net, mask]) => ((number(ip) & number(mask)) >>> 0) === number(net));
const ssl = (...args: string[]) => execFileSync("openssl", args, { stdio: "ignore" });

/**
 * WebGPU sólo existe en páginas seguras, así que por la red de casa hace falta HTTPS. Esta computadora hace de
 * autoridad propia, la raíz, y con ella firma el certificado del servidor. El teléfono que instala la raíz y
 * confía en ella no avisa nada, y puede abrir el anotador agregado a la pantalla de inicio, que sin eso no
 * carga. La raíz sólo vale para direcciones de casa y nombres `.local`, y su clave no sale de `.celular/`.
 * El certificado del servidor dura un mes y se rehace solo; la raíz dura dos años.
 */
export function ownCertificate(): { key: Buffer; cert: Buffer } {
  mkdirSync(DIR, { recursive: true, mode: 0o700 });
  try {
    ssl("x509", "-in", ROOT.cert, "-noout", "-checkend", String(30 * 86400));
  } catch {
    ssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-sha256", "-days", "825", "-keyout", ROOT.key, "-out", ROOT.cert,
      "-subj", `/O=Anotador de dardos/CN=Anotador de dardos (${NAME})`,
      "-addext", "basicConstraints=critical,CA:TRUE,pathlen:0",
      "-addext", "keyUsage=critical,keyCertSign,cRLSign",
      "-addext", `nameConstraints=critical,${[...HOME.map(([net, mask]) => `permitted;IP:${net}/${mask}`), "permitted;DNS:local", "permitted;DNS:localhost"].join(",")}`);
    rmSync(LEAF.cert, { force: true });
  }
  const ips = Object.values(networkInterfaces()).flatMap((list) => list ?? []).filter((a) => a.family === "IPv4" && atHome(a.address)).map((a) => a.address);
  try {
    // Le tienen que quedar unos días, ser de esta raíz y tener todas las direcciones: la de la wifi puede cambiar.
    ssl("x509", "-in", LEAF.cert, "-noout", "-checkend", String(3 * 86400));
    ssl("verify", "-CAfile", ROOT.cert, LEAF.cert);
    const names = execFileSync("openssl", ["x509", "-in", LEAF.cert, "-noout", "-ext", "subjectAltName"], { encoding: "utf8" });
    if (ips.every((ip) => names.includes(`IP Address:${ip}`))) return { key: readFileSync(LEAF.key), cert: readFileSync(LEAF.cert) };
  } catch { /* No hay, o ya no sirve: se hace otro. */ }
  const ext = resolve(DIR, "pedido.cnf");
  writeFileSync(ext, [
    `subjectAltName=DNS:localhost,DNS:${NAME}.local,${ips.map((ip) => `IP:${ip}`).join(",")}`,
    "basicConstraints=critical,CA:FALSE",
    "keyUsage=critical,digitalSignature,keyEncipherment",
    "extendedKeyUsage=serverAuth",
    "subjectKeyIdentifier=hash",
    "authorityKeyIdentifier=keyid",
  ].join("\n"));
  ssl("req", "-new", "-newkey", "rsa:2048", "-nodes", "-keyout", LEAF.key, "-subj", "/CN=Anotador de dardos", "-out", resolve(DIR, "pedido.csr"));
  ssl("x509", "-req", "-in", resolve(DIR, "pedido.csr"), "-CA", ROOT.cert, "-CAkey", ROOT.key, "-set_serial", `0x${Date.now().toString(16)}`,
    "-days", "30", "-sha256", "-extfile", ext, "-out", LEAF.cert);
  return { key: readFileSync(LEAF.key), cert: readFileSync(LEAF.cert) };
}

/** La raíz, como la baja el teléfono para instalarla. */
const rootFile = () => execFileSync("openssl", ["x509", "-in", ROOT.cert, "-outform", "der"]);

const STYLE = `body{margin:0;min-height:100svh;display:grid;align-content:center;gap:22px;padding:max(28px,env(safe-area-inset-top)) 24px max(28px,env(safe-area-inset-bottom));background:#1b120c;color:#f3ead9;font:18px/1.5 system-ui;-webkit-text-size-adjust:100%}
h1{margin:0;font-size:28px;line-height:1.1}h2{margin:8px 0 0;font-size:20px}p,ol{margin:0}ol{padding-left:24px;display:grid;gap:10px}b{font-weight:650}
a.boton{display:block;padding:17px;border-radius:12px;background:#e8b949;color:#1b120c;font-weight:700;text-align:center;text-decoration:none}a.boton:active{transform:scale(0.97)}
a.boton.claro{background:none;box-shadow:inset 0 0 0 2px #e8b949;color:#e8b949}[hidden]{display:none}small{opacity:.72;font-size:15px;line-height:1.4}`;

/** Lo que ve el teléfono al llegar: cómo entrar, y cómo dejarlo instalado como una app. */
const welcome = (secure: string) => `<!doctype html><html lang="es-AR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Anotador de dardos</title><style>${STYLE}</style>
<h1>El celular llegó bien</h1>
<h2>Como app, sin la barra del navegador</h2>
<p>El iPhone tiene que confiar en esta computadora. Se hace una sola vez.</p>
<ol>
<li><a class="boton claro" href="/instalar/raiz.cer">Bajar el certificado</a>Safari pregunta si permitís bajar un perfil de configuración: <b>Permitir</b>.</li>
<li>Abrí <b>Configuración</b>: arriba de todo aparece <b>Perfil descargado</b>. Tocalo e instalalo.</li>
<li><b>Configuración → General → Información</b>, abajo de todo <b>Confianza de certificados</b>: activá «Anotador de dardos».</li>
<li>Entrá al anotador y, en Safari, <b>Compartir → Agregar a inicio</b>. Queda el ícono de la diana.</li>
</ol>
<a class="boton" href="${secure}">Entrar al anotador</a>
<small>Si todavía no hiciste los pasos de arriba, Safari avisa que la conexión no es privada: Mostrar detalles, «visitar este sitio web» y confirmar. Tiene que ser Safari, otros navegadores no dejan pasar.</small>
<small>El certificado sólo sirve para direcciones de la red de casa y su clave no sale de esta computadora. Se borra desde Configuración → General → VPN y gestión de dispositivos.</small>
<small>En Android: bajá el certificado, instalalo en Ajustes → Seguridad → Más ajustes → Instalar certificado de CA, y en Chrome, menú → Instalar app.</small>
<small id="gpu"></small>
<script>const v=/Version\\/(\\d+)/.exec(navigator.userAgent);if(/iPhone|iPad/.test(navigator.userAgent)&&v&&+v[1]<26)document.getElementById("gpu").textContent="Este iPhone tiene iOS "+v[1]+": la diana en 3D necesita iOS 26 o más nuevo."</script></html>`;

/** Contesta la página de bienvenida o la raíz; si no es ninguna, no hace nada. */
function door(req: IncomingMessage, res: ServerResponse, secure: string, always: boolean): boolean {
  const path = req.url?.split("?")[0];
  if (path === "/instalar/raiz.cer") {
    // Con este tipo y sin pedir que se guarde, Safari lo ofrece como perfil para instalar.
    res.writeHead(200, { "content-type": "application/x-x509-ca-cert", "cache-control": "no-store" });
    res.end(rootFile());
    return true;
  }
  if (!always && path !== "/instalar") return false;
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(welcome(secure));
  return true;
}

/**
 * Quien escribe la dirección sin `https://` llega sin cifrar al mismo puerto. El primer byte dice cómo
 * viene: 22 es TLS y sigue su camino; lo demás recibe la página de bienvenida, que también está en
 * `/instalar`. Anota quién llega y qué le pasa.
 */
export function phoneDoor(): Plugin {
  return {
    name: "puerta-del-celular",
    apply: (_, { mode, command }) => mode === "celular" && command === "serve",
    configureServer({ httpServer, config, middlewares }) {
      if (!httpServer) return;
      const told = new Set<string>();
      const tell = (from: string | undefined, what: string) => {
        const line = `${from?.replace("::ffff:", "")} ${what}`;
        if (!told.has(line)) config.logger.info(`celular: ${line}`, { timestamp: true });
        told.add(line);
      };
      const plain = createServer((req, res) => {
        tell(req.socket.remoteAddress, `entró sin https, ${req.headers["user-agent"]}`);
        res.setHeader("connection", "close");
        door(req, res, `https://${req.headers.host}/`, true);
      });
      middlewares.use((req, res, next) => {
        if (req.url === "/" || req.url?.startsWith("/?")) tell(req.socket.remoteAddress, `abrió el anotador, ${req.headers["user-agent"]}`);
        if (!door(req, res, `https://${req.headers.host}/`, false)) next();
      });
      httpServer.on("tlsClientError", (error: Error, socket: Socket) => tell(socket.remoteAddress, `no pasó el certificado: ${error.message}`));
      const secure = httpServer.listeners("connection") as ((socket: Socket) => void)[];
      httpServer.removeAllListeners("connection");
      httpServer.on("connection", (socket: Socket) => {
        const from = socket.remoteAddress;
        tell(from, "llegó");
        socket.on("error", (error) => {
          tell(from, `se cortó: ${error.message}`);
          socket.destroy();
        });
        socket.once("data", (first: Buffer) => {
          socket.pause();
          socket.unshift(first);
          if (first[0] === 22) for (const listener of secure) listener.call(httpServer, socket);
          else plain.emit("connection", socket);
          process.nextTick(() => socket.resume());
        });
      });
    },
  };
}
