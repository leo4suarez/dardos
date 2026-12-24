// Cabin negrita en mayúsculas, con aire. Los nombres largos primero se juntan y se angostan
// (Cabin tiene eje de ancho, de 100 a 75) y recién después se achican.

type Ctx = CanvasRenderingContext2D;

export const FACE = '"Cabin Variable"';
const CAP = 0.7;
const WIDTHS = [
  ["normal", 0.075],
  ["normal", 0.045],
  ["semi-condensed", 0.035],
  ["condensed", 0.025],
] as const;

export const caps = (size: number, stretch = "normal", weight = 700) => `${weight} ${stretch} ${size}px ${FACE}`;

/** Deja puesta en `ctx` la letra más ancha que entra en `room`. `cap` es el alto de la mayúscula. */
export function fitCaps(ctx: Ctx, text: string, cap: number, room: number): number {
  let size = cap / CAP;
  let width = 0;
  for (const [stretch, spacing] of WIDTHS) {
    ctx.font = caps(size, stretch);
    ctx.letterSpacing = `${size * spacing}px`;
    width = ctx.measureText(text).width - size * spacing;
    if (width <= room) return width;
  }
  size *= room / width;
  ctx.font = caps(size, "condensed");
  ctx.letterSpacing = `${size * 0.025}px`;
  return room;
}

const BANNER = { face: "#c9281c", shade: "#8e1710", back: "#f0b82c", line: "#1a120e", letter: "#fffaf0" };

interface BannerOptions {
  band: number;
  room: number;
  radius: number;
  min: number;
}

/** El mismo listón, dibujado: para el anuncio del ganador. (x, y) es el centro. */
function drawBanner(ctx: Ctx, text: string, x: number, y: number, options: BannerOptions): void {
  const { band, room, radius } = options;
  const ink = BANNER;
  const upper = text.toLocaleUpperCase("es-AR");
  ctx.save();
  ctx.translate(x, y + radius);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const width = fitCaps(ctx, upper, band * 0.43, room);
  const spacing = parseFloat(ctx.letterSpacing);
  const end = Math.max(options.min, width + band * 0.62) / 2 / radius;
  const line = band * 0.035;
  const at = (angle: number, r: number): [number, number] => [Math.sin(angle) * r, -Math.cos(angle) * r];
  const [outer, inner] = [radius + band / 2, radius - band / 2];
  const step = (d: number) => d / radius;

  ctx.strokeStyle = ink.line;
  ctx.lineWidth = line;
  for (const s of [-1, 1]) {
    const drop = band * 0.36;
    const a = end - step(band * 0.5);
    const b = end + step(band * 0.62);
    // Punta de atrás, cortada en cola de golondrina
    ctx.fillStyle = ink.face;
    ctx.beginPath();
    ctx.moveTo(...at(s * a, outer - drop));
    ctx.lineTo(...at(s * b, outer - drop * 1.1));
    ctx.lineTo(...at(s * (b - step(band * 0.26)), radius - drop * 1.1));
    ctx.lineTo(...at(s * b, inner - drop * 1.1));
    ctx.lineTo(...at(s * a, inner - drop));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Reverso que asoma en el doblez
    ctx.fillStyle = ink.back;
    ctx.beginPath();
    ctx.moveTo(...at(s * end, inner));
    ctx.lineTo(...at(s * a, inner));
    ctx.lineTo(...at(s * a, inner - drop));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = ink.face;
  ctx.beginPath();
  ctx.arc(0, 0, outer, -Math.PI / 2 - end, -Math.PI / 2 + end);
  ctx.arc(0, 0, inner, -Math.PI / 2 + end, -Math.PI / 2 - end, true);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Rayitas de grabado que nacen en el doblez
  ctx.strokeStyle = ink.shade;
  ctx.lineWidth = band * 0.026;
  for (const s of [-1, 1])
    for (let i = 1; i < 9; i++) {
      const r = inner + (band * i) / 9;
      const long = band * (0.1 + 0.13 * Math.abs(Math.sin(i * 2.3)));
      ctx.beginPath();
      ctx.moveTo(...at(s * (end - step(band * 0.05)), r));
      ctx.lineTo(...at(s * (end - step(band * 0.05 + long)), r));
      ctx.stroke();
    }

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const letters = [...upper];
  const letterSpacing = ctx.letterSpacing;
  ctx.letterSpacing = "0px";
  // Dónde empieza cada letra, medido sobre el arco.
  const widths = letters.map((letter) => ctx.measureText(letter).width);
  const starts = [-width / 2];
  for (const w of widths) starts.push(starts[starts.length - 1] + w + spacing);

  ctx.fillStyle = ink.letter;
  letters.forEach((letter, i) => {
    ctx.save();
    ctx.rotate(step(starts[i] + widths[i] / 2));
    ctx.fillText(letter, 0, -radius + band * 0.215);
    ctx.restore();
  });
  ctx.letterSpacing = letterSpacing;
  ctx.restore();
}

export interface RibbonShape {
  /** Ancho total, con las puntas. */
  width: number;
  /** Alto de la tela. */
  band: number;
  /** Radio del arco, en anchos: más chico es más curvo. */
  arch: number;
}

/** Ajusta `canvas` para que el listón entre justo y lo dibuja. */
export function paintRibbon(canvas: HTMLCanvasElement, text: string, shape: RibbonShape): void {
  const { width, band } = shape;
  const radius = width * shape.arch;
  const [drop, line] = [band * 0.36, band * 0.04];
  const tip = Math.asin((width / 2 - line) / (radius + band / 2 - drop));
  const min = (tip - (band * 0.62) / radius) * 2 * radius;
  const room = min - band * 0.62;
  const height = Math.ceil(radius + band / 2 - (radius - band / 2 - drop * 1.1) * Math.cos(tip) + line * 2);
  const scale = Math.min(devicePixelRatio || 1, 3);
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  drawBanner(ctx, text, width / 2, band / 2 + line, { band, room, radius, min });
}
