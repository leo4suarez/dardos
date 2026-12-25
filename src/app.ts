// La partida y sus pantallas. Un solo panel va cambiando de contenido, y la cámara lo acompaña.

import { hitAt, parseShot, spot, type Hit } from "./app/board.ts";
import { checkout } from "./app/checkout.ts";
import { clockTarget, play, replaceDart, turnTo, undo, type Config, type GameData, type GameEvent, type Player, type State } from "./app/game.ts";
import { called, caller, nickname } from "./app/sayings.ts";
import { saveSettings, type Settings } from "./app/settings.ts";
import { LocalHistoryStore, currentGame, type GameRecord } from "./app/storage.ts";
import { Sounds } from "./audio/sounds.ts";
import type { Flat } from "./scene/flat.ts";
import { MAX_DARTS } from "./scene/darts.ts";
import type { Rect, ShotId, Stage } from "./scene/stage.ts";
import { Aim, markOf } from "./ui/aim.ts";
import { ambience } from "./ui/ambience.ts";
import { button, choice, h, icon } from "./ui/dom.ts";
import { ending } from "./ui/ending.ts";
import { history } from "./ui/history.ts";
import { allTurns } from "./app/stats.ts";
import { PlayView, early, queue } from "./ui/play.ts";
import { reception } from "./ui/reception.ts";
import { rules } from "./ui/rules.ts";
import { log, numbers, table } from "./ui/table.ts";

type ViewId = "recepcion" | "partida" | "final" | "reglas" | "historial" | "ambiente" | "camara";
type TabId = "anotar" | "tabla";

/** Cuánto espera antes de pasar de turno solo. */
const WAIT = 2.4;
const CALM = matchMedia("(prefers-reduced-motion: reduce)");

export class App {
  readonly #scene: Stage | Flat;
  readonly #settings: Settings;
  readonly #store = new LocalHistoryStore();
  readonly #aim: Aim;
  readonly #sounds: Sounds;
  readonly #voice = caller();

  #game: GameData | null = null;
  #state: State | null = null;
  #records: GameRecord[] = [];
  #view: ViewId = "recepcion";
  /** De dónde se vino a las reglas, al historial o al ambiente. */
  #back: ViewId = "recepcion";
  #tab: TabId = "anotar";
  #editing: number | null = null;
  #looking: number | null = null;
  #timer = 0;
  #waiting = false;
  #saved = true;
  /** Cada dardo tirado lleva un número propio: así el 3D sabe cuál es nuevo. */
  #throwId = 0;
  #samples: { key: string; x: number; y: number; color: number }[] = [];
  #typed = "";
  #closeView: (() => void) | null = null;

  // La página
  readonly #panel = h("aside", { class: "panel", "aria-label": "Anotador" });
  readonly #head = h("div", { class: "panel-head" });
  readonly #scroll = h("div", { class: "panel-scroll", tabindex: "-1" });
  readonly #foot = h("div", { class: "panel-foot" });
  readonly #bar = h("nav", { class: "bar", "aria-label": "Opciones" });
  readonly #zoom = h("div", { class: "zoom", role: "group", "aria-label": "Acercar la diana" });
  readonly #free = h("div", { class: "free", "aria-hidden": "true" });
  readonly #keys = h("div", { class: "typed", role: "status" });
  readonly #turn: PlayView;
  readonly #tabs: ReturnType<typeof choice<TabId>>;

  constructor(scene: Stage | Flat, settings: Settings) {
    this.#scene = scene;
    this.#settings = settings;
    this.#sounds = new Sounds(settings.sound);
    scene.reducedMotion = scene.darts.reduced = CALM.matches;
    CALM.addEventListener("change", () => (scene.reducedMotion = scene.darts.reduced = CALM.matches));

    this.#turn = new PlayView({
      next: () => this.#pass(),
      turnTo: (player) => this.#turnTo(player),
      undo: () => this.#undo(),
      out: () => this.#throw(spot(0, 0)),
      edit: (i) => this.#edit(i),
      drop: (i) => this.#correct(i, null),
      camera: () => void this.#show("camara"),
    });
    this.#tabs = choice<TabId>({
      name: "pestana", legend: "Vista", hideLegend: true, className: "tabs", value: "anotar",
      options: [{ value: "anotar", label: "Anotar" }, { value: "tabla", label: "Ver tabla" }],
      onPick: (tab) => this.#pickTab(tab),
    });
    this.#zoom.append(
      h("button", { type: "button", class: "bar-button", "aria-label": "Acercar", title: "Acercar (+)", on: { click: () => this.#zoomBy(1.6) } }, icon("plus")),
      h("button", { type: "button", class: "bar-button", "aria-label": "Alejar", title: "Alejar (−)", on: { click: () => this.#zoomBy(1 / 1.6) } }, icon("minus")),
      h("button", { type: "button", class: "bar-button whole", title: "Ver toda la diana (0)", on: { click: () => scene.resetZoom() } }, "Ver entera"),
    );
    this.#panel.append(this.#head, this.#scroll, this.#foot);
    document.body.append(this.#free, this.#bar, this.#zoom, this.#keys, this.#panel);
    scene.panel = this.#panel;
    scene.drawn = () => this.#zoom.classList.toggle("near", scene.zoom > 1.02);

    this.#aim = new Aim(scene);
    this.#aim.onHit = (hit) => this.#pick(hit);
    scene.darts.onHit = (x) => this.#sounds.play("hit", 0.9, x / 40);

    // Las rayas de la libreta acompañan a lo que está escrito.
    this.#scroll.addEventListener("scroll", () => {
      this.#panel.style.setProperty("--corrido", `${this.#scroll.scrollTop}`);
      this.#panel.classList.toggle("scrolled", this.#scroll.scrollTop > 2);
      scene.wake();
    }, { passive: true });
    new ResizeObserver(() => this.#frame()).observe(this.#free);
    addEventListener("resize", () => {
      this.#frame();
      this.#turn.settle();
    });
    addEventListener("keydown", (e) => this.#key(e));
  }

  async open(): Promise<void> {
    this.#records = await this.#store.list();
    const unfinished = currentGame.load();
    if (unfinished && play(unfinished).over) currentGame.clear();
    this.#wear();
    this.#show("recepcion");
    this.#frame(0);
  }

  // ---------------------------------------------------------------- pantallas

  #show(view: ViewId): void {
    this.#closeView?.();
    this.#closeView = null;
    clearTimeout(this.#timer);
    if (view === "reglas" || view === "historial" || view === "ambiente" || view === "camara") {
      if (["recepcion", "partida", "final"].includes(this.#view)) this.#back = this.#view;
    }
    this.#view = view;
    this.#editing = null;
    this.#looking = null;
    this.#typed = "";
    this.#keys.classList.remove("on");
    document.documentElement.dataset.vista = view;
    this.#head.replaceChildren();
    this.#foot.replaceChildren();
    this.#scroll.scrollTop = 0;
    this.#panel.style.setProperty("--corrido", "0");
    this.#scene.setHints([]);
    this.#aim.hide();
    const backTo = { recepcion: "Volver", partida: "Volver a la partida", final: "Volver al podio" }[this.#back as "recepcion"] ?? "Volver";
    const back = () => h("button", { type: "button", class: "quiet with-icon back", on: { click: () => this.#show(this.#back) } }, icon("back"), backTo);

    if (view === "recepcion") {
      const unfinished = currentGame.load();
      const known = [...new Set(this.#records.flatMap((r) => r.players.map((p) => p.name)))];
      const screen = reception({
        start: (players, config) => this.#start(players, config),
        resume: () => unfinished && this.#resume(unfinished),
        rules: () => this.#show("reglas"),
        history: () => this.#show("historial"),
        sample: (color) => this.#sample(color),
      }, unfinished?.events.length ? unfinished : null, known);
      this.#scroll.replaceChildren(screen.body);
      this.#foot.replaceChildren(screen.foot);
      this.#game = this.#state = null;
      this.#samples = [];
      screen.focus();
    } else if (view === "partida") {
      this.#head.replaceChildren(this.#tabs.el);
      this.#drawGame();
    } else if (view === "final" && this.#game && this.#state) {
      const screen = ending(this.#game, this.#state, this.#saved, {
        again: () => {
          const { players, config } = this.#game!;
          // En la revancha arranca el que salió segundo la vez pasada.
          this.#start([...players.slice(1), players[0]], config);
        },
        fresh: () => this.#show("recepcion"),
        playOn: () => this.#playOn(),
        undo: () => this.#undo(),
        history: () => this.#show("historial"),
      });
      this.#scroll.replaceChildren(screen.body);
      this.#foot.replaceChildren(screen.foot);
      void this.#scene.showPodium(this.#state.ranking.slice(0, 3).map((i) => this.#game!.players[i].name));
    } else if (view === "reglas") {
      this.#head.replaceChildren(back());
      this.#scroll.replaceChildren(rules((marks) => this.#scene.setHints(marks)).body);
    } else if (view === "ambiente") {
      this.#head.replaceChildren(back());
      this.#scroll.replaceChildren(ambience(this.#settings, {
        room: (id) => void this.#changeRoom(id),
        light: (patch) => {
          Object.assign(this.#settings.light[this.#settings.room], patch);
          this.#scene.setLight(patch);
          saveSettings(this.#settings);
        },
        set: (patch) => {
          Object.assign(this.#settings, patch);
          this.#sounds.on = this.#settings.sound;
          if (patch.voice) this.#voice.say("Ciento ochenta");
          saveSettings(this.#settings);
          this.#drawBar();
        },
      }).body);
    } else if (view === "historial") {
      this.#head.replaceChildren(back());
      this.#scroll.replaceChildren(history(this.#records, {
        remove: async (id) => {
          await this.#store.remove(id);
          this.#records = await this.#store.list();
          this.#wear();
        },
        look: (record, player) => this.#exhibit(record, player),
      }).body);
    } else if (view === "camara") {
      this.#head.replaceChildren(back());
      void this.#openCamera();
    }
    this.#aim.enabled = view === "partida" && !this.#state?.over;
    this.#drawBar();
    this.#pins();
    this.#frame();
    if (!CALM.matches) this.#scroll.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
  }

  #drawBar(): void {
    const { sound } = this.#settings;
    const open = (view: ViewId, label: string, name: "light" | "book") =>
      h("button", { type: "button", class: "bar-button", "aria-label": label, "aria-expanded": this.#view === view ? "true" : "false", on: { click: () => this.#show(this.#view === view ? this.#back : view) } }, icon(name), h("span", {}, label));
    this.#bar.replaceChildren(...[
      this.#view === "partida" && h("button", { type: "button", class: "bar-button", on: { click: () => this.#leave() } }, icon("back"), h("span", {}, "Salir")),
      open("ambiente", "Ambiente", "light"),
      this.#view !== "recepcion" && open("reglas", "Reglas", "book"),
      h("button", { type: "button", class: "bar-button", "aria-label": "Ruidos del bar", "aria-pressed": sound ? "true" : "false", on: { click: () => {
        this.#settings.sound = this.#sounds.on = !this.#settings.sound;
        saveSettings(this.#settings);
        this.#drawBar();
      } } }, icon("sound", true)),
    ].filter((n): n is HTMLButtonElement => Boolean(n)));
  }

  /** Dónde mira la cámara y qué espacio le queda. */
  #frame(response = 0.85): void {
    const { x, y, width, height } = this.#free.getBoundingClientRect();
    const free: Rect = { x, y, width, height };
    const looking = this.#looking !== null;
    const view = this.#view === "ambiente" ? this.#back : this.#view;
    const shot: ShotId = looking || view === "partida" || view === "reglas" ? "juego" : view === "final" ? "podio" : "lobby";
    this.#scene.frameShot(shot, free, response);
  }

  async #changeRoom(id: Settings["room"]): Promise<void> {
    this.#settings.room = id;
    saveSettings(this.#settings);
    this.#scene.setLight(this.#settings.light[id]);
    // La tinta cambia recién cuando la pared nueva está lista: si no, por un rato no se lee.
    await this.#scene.setRoom(id);
    document.documentElement.dataset.bar = id;
    if (this.#back === "final" && this.#game && this.#state) await this.#scene.showPodium(this.#state.ranking.slice(0, 3).map((i) => this.#game!.players[i].name));
    this.#scene.wake();
  }

  // ---------------------------------------------------------------- partida

  #start(players: Player[], config: Config): void {
    this.#game = { id: crypto.randomUUID?.() ?? `${Date.now()}`, startedAt: new Date().toISOString(), players, config, events: [] };
    this.#samples = [];
    this.#begin();
  }

  #resume(data: GameData): void {
    this.#game = data;
    this.#begin();
  }

  #begin(): void {
    this.#state = play(this.#game!);
    this.#tab = "anotar";
    this.#tabs.set("anotar");
    document.documentElement.dataset.tab = "anotar";
    currentGame.save(this.#game!);
    void navigator.storage?.persist?.().catch(() => false);
    this.#show("partida");
  }

  #leave(): void {
    if (!this.#game?.events.length) {
      currentGame.clear();
      return this.#show("recepcion");
    }
    const close = () => this.#show("partida");
    clearTimeout(this.#timer);
    this.#aim.enabled = false;
    this.#head.replaceChildren();
    const stay = button("Seguir jugando", "primary", close);
    this.#foot.replaceChildren();
    this.#scroll.replaceChildren(h("div", { class: "view leaving" },
      h("h1", {}, "¿Se cortó la partida?"),
      h("p", { class: "about" }, "La podés retomar después desde la recepción, tal como está."),
      stay,
      button("Dejarla para después", "secondary", () => this.#show("recepcion")),
      button("Terminarla acá y guardarla", "secondary", () => void this.#store.save({ ...this.#game!, endedAt: new Date().toISOString(), podium: [] }).then(async () => {
        currentGame.clear();
        this.#records = await this.#store.list();
        this.#show("historial");
        this.#back = "recepcion";
      })),
      button("Borrarla", "quiet danger", () => {
        currentGame.clear();
        this.#show("recepcion");
      }),
    ));
    stay.focus();
  }

  /** Todo cambio pasa por acá: se guarda, se vuelve a contar y se dibuja. */
  #commit(events: GameEvent[]): void {
    const before = this.#state;
    this.#game = { ...this.#game!, events };
    const state = (this.#state = play(this.#game));
    this.#editing = null;
    this.#looking = null;
    if (state.over && !before?.over) return void this.#finish();
    if (!state.over) currentGame.save(this.#game);
    if (this.#view !== "partida" && this.#view !== "camara") return this.#show("partida");
    const closedNow = state.turn.closed && !(before?.turn.closed && before.turns.length === state.turns.length && before.turn.darts.length === state.turn.darts.length);
    if (closedNow) this.#announce(state);
    if (this.#view === "camara") return this.#pins();
    this.#waiting = state.turn.closed && this.#settings.auto && this.#game.players.length > 1;
    this.#drawGame();
    this.#pins();
  }

  #announce(state: State): void {
    const { turn } = state;
    if (turn.bust) this.#sounds.play("bust", 0.8);
    else if (turn.scored >= 100 || nickname(turn)?.startsWith("Shang")) this.#sounds.play("big", 0.8);
    if (this.#settings.voice) this.#voice.say(called(state, this.#game!.players.map((p) => p.name), this.#game!.config.mode === "x01"));
  }

  /** Lo que se toca en la diana. */
  #pick(hit: Hit): void {
    if (this.#view !== "partida" || !this.#state) return;
    if (this.#editing !== null) this.#correct(this.#editing, hit);
    else this.#throw(hit);
  }

  #throw(hit: Hit): void {
    const [game, state] = [this.#game, this.#state];
    if (!game || !state || state.over) return;
    const events = [...game.events];
    // Con la mano cerrada, un dardo nuevo ya es del que sigue.
    if (state.turn.closed) events.push({ t: "next" });
    if (hit.number === 25 && hit.mult === 2) setTimeout(() => this.#sounds.play("bell", 0.55), 170);
    if (!hit.number && Math.hypot(hit.x, hit.y) < 18.4) this.#sounds.play("wire", 0.5, hit.x / 40);
    this.#throwId++;
    this.#commit([...events, { t: "dart", hit }]);
  }

  #next(): void {
    const [game, state] = [this.#game, this.#state];
    if (!game || !state || state.over) return;
    this.#sounds.play("pull", 0.7);
    this.#commit([...game.events, { t: "next" }]);
  }

  /** Lo que hace el botón grande. */
  #pass(): void {
    if (this.#state && early(this.#state)) this.#turnTo(this.#state.due);
    else this.#next();
  }

  /** Tira otro, le toque o no. Lo que quedó a medias lo espera a quien estaba. */
  #turnTo(player: number): void {
    const [game, state] = [this.#game, this.#state];
    if (!game || !state?.free[player] || player === state.turn.player) return;
    this.#sounds.play("pull", 0.7);
    this.#commit(turnTo(game, player));
  }

  #undo(): void {
    if (!this.#game?.events.length) return;
    const was = this.#state?.over;
    if (was) {
      void this.#store.remove(this.#game.id).then(async () => {
        this.#records = await this.#store.list();
        this.#wear();
      });
      this.#view = "partida";
      this.#game = { ...this.#game, events: undo(this.#game) };
      this.#state = play(this.#game);
      currentGame.save(this.#game);
      return this.#show("partida");
    }
    this.#sounds.play("pull", 0.8);
    this.#commit(undo(this.#game));
    // Recién deshecho no se pasa solo: quien deshace está mirando.
    this.#waiting = false;
    clearTimeout(this.#timer);
    if (this.#view === "partida") this.#drawGame();
  }

  #edit(index: number | null): void {
    this.#editing = index;
    this.#waiting = false;
    clearTimeout(this.#timer);
    this.#scene.darts.glow(index === null ? null : this.#keyOf(index));
    this.#drawGame();
    this.#scene.wake();
  }

  #correct(index: number, hit: Hit | null): void {
    if (!this.#game) return;
    this.#sounds.play("pull", 0.8);
    this.#commit(replaceDart(this.#game, index, hit));
  }

  #playOn(): void {
    if (!this.#game) return;
    void this.#store.remove(this.#game.id);
    this.#game = { ...this.#game, events: [...this.#game.events, { t: "seguir" }] };
    this.#state = play(this.#game);
    currentGame.save(this.#game);
    this.#show("partida");
  }

  async #finish(): Promise<void> {
    const [game, state] = [this.#game!, this.#state!];
    this.#aim.enabled = false;
    this.#pins();
    if (this.#view === "partida") this.#drawGame();
    this.#sounds.play("win", 0.9);
    if (this.#settings.voice) this.#voice.say(called(state, game.players.map((p) => p.name), false));
    const record: GameRecord = { ...game, endedAt: new Date().toISOString(), podium: state.ranking.map((i) => game.players[i].name) };
    this.#saved = await this.#store.save(record).then(() => true, () => false);
    if (this.#saved) currentGame.clear();
    this.#records = await this.#store.list();
    // Un momento para ver clavarse el último dardo, y a los premios.
    setTimeout(() => {
      if (this.#game?.id !== game.id || !this.#state?.over) return;
      this.#show("final");
    }, CALM.matches ? 300 : 1100);
  }

  #pickTab(tab: TabId): void {
    this.#tab = tab;
    document.documentElement.dataset.tab = tab;
    this.#looking = null;
    this.#drawGame();
    this.#pins();
    this.#frame(0.5);
  }

  #drawGame(): void {
    const [game, state] = [this.#game, this.#state];
    if (!game || !state) return;
    clearTimeout(this.#timer);
    const waiting = this.#waiting && state.turn.closed && !state.over && this.#editing === null;
    this.#turn.draw(game, state, this.#editing, waiting ? WAIT : null);
    if (waiting) this.#timer = window.setTimeout(() => this.#view === "partida" && this.#next(), WAIT * 1000);
    const score = table(game, state, { looking: this.#looking, look: (i) => {
      this.#looking = this.#looking === i ? null : i;
      clearTimeout(this.#timer);
      this.#waiting = false;
      this.#drawGame();
      this.#pins();
    } });
    const more = [log(game, state), numbers(game)].filter((n): n is HTMLElement => n !== null);
    const sheet = h("section", { class: "sheet", "aria-label": "Tabla" },
      h("p", { class: "sheet-title" }, `Cómo viene ${game.config.mode === "x01" ? `el ${game.config.start}` : { cricket: "el cricket", reloj: "la vuelta al reloj", puntaje: "la suma" }[game.config.mode]}${game.config.legs > 1 ? `, a ${game.config.legs} piernas` : ""}`),
      score,
      this.#looking !== null && h("p", { class: "note" }, `En la diana están los dardos de ${game.players[this.#looking].name}. `, button("Volver al turno", "quiet inline", () => {
        this.#looking = null;
        this.#drawGame();
        this.#pins();
      })),
      ...more,
    );
    const keep = this.#scroll.scrollTop;
    const focus = document.activeElement;
    this.#scroll.replaceChildren(h("div", { class: "view game" }, this.#turn.el, sheet));
    if (focus instanceof HTMLElement && focus.isConnected) focus.focus({ preventScroll: true });
    this.#scroll.scrollTop = keep;
    this.#turn.settle();
    this.#suggest();
  }

  /** Prende en la diana a qué conviene tirar. */
  #suggest(): void {
    const [game, state] = [this.#game, this.#state];
    if (!game || !state || !this.#settings.hints || state.over || state.turn.closed || this.#editing !== null || this.#looking !== null) return this.#scene.setHints([]);
    const seat = state.seats[state.turn.player];
    if (game.config.mode === "reloj") {
      const target = clockTarget(seat);
      if (target === null) return this.#scene.setHints([]);
      const { sector } = markOf(spot(target, 1));
      return this.#scene.setHints(target === 25 ? [{ sector: -1, ring: 1 }, { sector: -1, ring: 0 }] : [{ sector, ring: 7 }, { sector, ring: 5 }, { sector, ring: 3 }]);
    }
    const path = game.config.mode === "x01" && seat.open ? checkout(seat.score, 3 - state.turn.darts.length, game.config.out) : null;
    this.#scene.setHints((path ?? []).map(({ number, mult }) => {
      const mark = markOf(spot(number, mult));
      return mult === 1 && number !== 25 ? { ...mark, ring: 7 } : mark;
    }));
  }

  // ---------------------------------------------------------------- los dardos clavados

  /** La mano `turno` y el dardo `i` siempre dan la misma llave: corregir uno no hace volar a los otros. */
  #keyOf(i: number): string {
    const { turn } = this.#state!;
    const d = turn.darts[i];
    return `${this.#game!.id}/${turn.leg}/${turn.player}/${turn.round}/${i}/${d.x.toFixed(2)},${d.y.toFixed(2)}`;
  }

  #pins(): void {
    const { darts } = this.#scene;
    if (this.#view === "recepcion") darts.show(this.#samples);
    else if (this.#game && this.#state && ["partida", "camara", "final", "ambiente", "reglas"].includes(this.#view)) {
      if (this.#looking !== null) {
        const [i, { color }] = [this.#looking, this.#game.players[this.#looking]];
        const all = allTurns(this.#state).filter((t) => t.player === i).flatMap((t) => t.darts);
        darts.show(all.slice(-MAX_DARTS).map((d, k) => ({ key: `ver/${i}/${k}`, x: d.x, y: d.y, color })), all.length > 6);
      } else {
        const { turn } = this.#state;
        darts.show(turn.darts.map((d, i) => ({ key: this.#keyOf(i), x: d.x, y: d.y, color: this.#game!.players[turn.player].color })));
      }
    } else darts.show([]);
    darts.glow(this.#editing === null || !this.#state?.turn.darts[this.#editing] ? null : this.#keyOf(this.#editing));
    this.#scene.wake();
  }

  #exhibit(record: GameRecord | null, player: number): void {
    this.#looking = record ? player : null;
    const hits = record ? allTurns(play(record)).filter((t) => t.player === player).flatMap((t) => t.darts) : [];
    this.#scene.darts.show(hits.slice(-MAX_DARTS).map((d, k) => ({ key: `${record!.id}/${player}/${k}`, x: d.x, y: d.y, color: record!.players[player].color })), true);
    this.#frame();
    this.#scene.wake();
  }

  /** Al sumar a alguien, tira un dardo con su pluma. */
  #sample(color: number): void {
    const a = Math.random() * Math.PI * 2;
    const r = 2 + Math.random() * 11;
    this.#samples = [...this.#samples.filter((s) => s.color !== color), { key: `muestra/${++this.#throwId}`, x: Math.cos(a) * r, y: Math.sin(a) * r, color }].slice(-8);
    this.#pins();
  }

  /** Los agujeros que fueron dejando las partidas. */
  #wear(): void {
    this.#scene.setWear(this.#records.slice(0, 12).reverse().flatMap((r) => r.events).flatMap((e) => (e.t === "dart" && Math.hypot(e.hit.x, e.hit.y) < 22 ? [e.hit] : [])));
  }

  // ---------------------------------------------------------------- cámara

  async #openCamera(): Promise<void> {
    const { CameraView } = await import("./ui/camera.ts");
    if (this.#view !== "camara" || !this.#game || !this.#state) return;
    // Con la mano cerrada, lo que venga ya es del que sigue.
    if (this.#state.turn.closed) this.#next();
    const view = new CameraView({
      free: this.#free,
      hands: { get: () => this.#settings.hands, set: (on) => { this.#settings.hands = on; saveSettings(this.#settings); } },
      heard: (hit) => {
        this.#sounds.play("hit", 0.9, hit.x / 40);
        if (hit.number === 25 && hit.mult === 2) this.#sounds.play("bell", 0.55);
      },
      score: (hits, stay) => {
        // Si la mano se cierra antes (se pasó, o ganó), lo que quedaba no cuenta.
        for (const [i, hit] of hits.entries()) if (i === 0 || (!this.#state!.over && !this.#state!.turn.closed)) this.#throw(hit);
        if (this.#state!.over) return;
        if (stay) this.#next();
        else this.#show("partida");
      },
      queue: (picked) => queue(this.#game!, this.#state!, (i) => { this.#turnTo(i); picked(); }),
      status: () => {
        const { config, players } = this.#game!;
        const { turn, seats } = this.#state!;
        const seat = seats[turn.player];
        const target = clockTarget(seat);
        const score = { x01: `Le quedan ${seat.score}`, cricket: `Lleva ${seat.score} puntos`, reloj: `Va por el ${target === 25 ? "centro" : target}`, puntaje: `Lleva ${seat.score}` }[config.mode];
        return { name: players[turn.player].name, color: players[turn.player].color, left: turn.closed ? 3 : 3 - turn.darts.length, score };
      },
    });
    this.#scroll.replaceChildren(view.body);
    this.#foot.replaceChildren(view.foot);
    this.#closeView = () => view.close();
    view.open();
  }

  // ---------------------------------------------------------------- teclado

  #zoomBy(factor: number): void {
    const { x, y, width, height } = this.#free.getBoundingClientRect();
    this.#scene.zoomAt(factor, x + width / 2, y + height / 2, true);
  }

  #key(e: KeyboardEvent): void {
    const target = e.target as HTMLElement;
    if (e.metaKey || e.altKey || (e.ctrlKey && e.key !== "z")) return;
    if (target.matches("input:not([type=radio], [type=checkbox], [type=range]), textarea, select")) return;
    if (e.key === "Escape") {
      if (this.#typed) this.#type("");
      else if (this.#editing !== null) this.#edit(null);
      else if (this.#scene.zoom > 1.02) this.#scene.resetZoom();
      else if (["reglas", "historial", "ambiente", "camara"].includes(this.#view)) this.#show(this.#back);
      return;
    }
    if (this.#view !== "partida" || !this.#state || this.#state.over || !this.#aim.enabled) return;
    const key = e.key.toUpperCase();
    if (/^[0-9]$/.test(key) || (/^[DT]$/.test(key) && !this.#typed)) return this.#type(this.#typed + key);
    if (e.key === "Backspace") return this.#typed ? this.#type(this.#typed.slice(0, -1)) : this.#undo();
    if (key === "Z") return this.#undo();
    if (key === "B") return this.#pick(spot(25, 2));
    if (key === "F") return this.#pick(spot(0, 0));
    if (key === "C") return this.#show("camara");
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      if (target.matches("input")) return;
      e.preventDefault();
      const { free, turn } = this.#state;
      const step = e.key === "ArrowLeft" ? free.length - 1 : 1;
      let to = turn.player;
      do to = (to + step) % free.length;
      while (!free[to] && to !== turn.player);
      return this.#turnTo(to);
    }
    if (key === "+" || key === "=") return this.#zoomBy(1.6);
    if (key === "-") return this.#zoomBy(1 / 1.6);
    if (e.key !== "Enter" && e.key !== " ") return;
    if (this.#typed) {
      e.preventDefault();
      const hit = parseShot(this.#typed);
      if (!hit) return this.#type(this.#typed, true);
      this.#type("");
      // Un poco corrido del medio, para que tres iguales no caigan en el mismo agujero.
      const [dx, dy] = [(Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.7];
      const moved = hitAt(hit.x + dx, hit.y + dy);
      return this.#pick(moved.number === hit.number && moved.mult === hit.mult ? moved : hit);
    }
    // Un botón enfocado se aprieta solo con estas teclas; el de quien está tirando no hace nada.
    if (target.closest("button, a, summary, label") && !target.closest(".queue [aria-pressed=true]")) return;
    e.preventDefault();
    this.#pass();
  }

  #type(text: string, wrong = false): void {
    this.#typed = text.slice(0, 3);
    this.#keys.classList.toggle("on", Boolean(this.#typed));
    this.#keys.classList.toggle("wrong", wrong);
    if (this.#typed) this.#keys.replaceChildren(h("b", {}, this.#typed), h("span", {}, wrong ? "No existe" : "Enter para anotar"));
  }
}
