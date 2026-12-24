import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/cabin";
import "@fontsource-variable/jost";
import "@fontsource/caveat-brush";
import "@fontsource/gochi-hand";
import "@fontsource/graduate";
import "./style.css";
import { App } from "./app.ts";
import { Flat } from "./scene/flat.ts";
import { Stage } from "./scene/stage.ts";
import { loadSettings } from "./app/settings.ts";

const settings = loadSettings();
document.documentElement.dataset.bar = settings.room;
let canvas = document.querySelector<HTMLCanvasElement>("#escena")!;

/** La diana en 3D, o la de dos dimensiones donde el navegador no tiene WebGPU. */
async function scene(): Promise<Stage | Flat> {
  const options = { room: settings.room, light: settings.light[settings.room] };
  if (navigator.gpu && !new URLSearchParams(location.search).has("plana")) {
    try {
      return await Stage.create(canvas, options);
    } catch (error) {
      console.warn("Sin 3D: se usa la diana plana.", error);
      // Un canvas que ya fue de la placa no puede volver a ser de dos dimensiones.
      const other = canvas.cloneNode() as HTMLCanvasElement;
      canvas.replaceWith(other);
      canvas = other;
    }
  }
  document.documentElement.dataset.plana = "";
  return Flat.create(canvas, options);
}

const stage = await scene();
const app = new App(stage, settings);
await app.open();
requestAnimationFrame(() => (document.documentElement.dataset.ready = ""));

if (import.meta.env.DEV) Object.assign(window, { app, stage });
else if ("serviceWorker" in navigator) void navigator.serviceWorker.register("./sw.js").catch(() => {});
