// Lo que se grita en un bar: nombres para algunas manos, y cómo se cantan los puntos.

import { label } from "./board.ts";
import type { State, Turn } from "./game.ts";

/** El apodo de una mano, si tiene. */
export function nickname(turn: Turn): string | null {
  const darts = turn.darts.map(label);
  const same = turn.darts.length === 3 && turn.darts.every((d) => d.number === turn.darts[0].number && d.number > 0);
  if (turn.bust) return null;
  if (darts.length === 3 && darts.every((d) => d === "T20")) return "¡Ciento ochenta!";
  if (same && turn.darts[0].number === 25) return "Tres al centro";
  if (same && new Set(turn.darts.map((d) => d.mult)).size === 3) return `Shanghái del ${turn.darts[0].number}`;
  if (same && turn.darts.every((d) => d.mult === 3)) return "Cama de triples";
  if (turn.scored === 26 && [...darts].sort().join() === ["1", "20", "5"].sort().join()) return "El desayuno: 20, 5 y 1";
  if (turn.darts.length === 3 && turn.darts.every((d) => !d.number)) return "Tres a la pared";
  return null;
}

export function caller(): { say: (text: string) => void; stop: () => void } {
  const synth = window.speechSynthesis as SpeechSynthesis | undefined;
  const pick = () => {
    const all = synth?.getVoices().filter((v) => v.lang.toLowerCase().startsWith("es")) ?? [];
    return all.find((v) => /es[-_]AR/i.test(v.lang)) ?? all.find((v) => /es[-_](MX|US|419)/i.test(v.lang)) ?? all[0] ?? null;
  };
  return {
    say(text) {
      if (!synth) return;
      synth.cancel();
      const words = new SpeechSynthesisUtterance(text);
      words.voice = pick();
      words.lang = words.voice?.lang ?? "es-AR";
      words.rate = 1.02;
      synth.speak(words);
    },
    stop: () => synth?.cancel(),
  };
}

/** Lo que se canta al cerrarse una mano. */
export function called(state: State, names: readonly string[], x01: boolean): string {
  const { turn } = state;
  if (turn.won) return `¡Ganó ${names[turn.player]}!`;
  if (turn.bust) return "Se pasó.";
  const nick = nickname(turn);
  const head = nick?.startsWith("¡") ? nick : `${turn.scored}.`;
  return x01 && turn.after <= 170 ? `${head} ${names[turn.player]}, te quedan ${turn.after}.` : head;
}
