import { calm } from '../lib/touch';
import { createPainter, type Painter } from './painter';
import { ALL, around, baseOf, between, centreOf, FROM_THE_EDGE, growth, isShown, matrix, multiply, normal, place, starAt, VIEWS, type Filter, type Quat, type Space, type Star, type View } from './space';

/** Fifteen seconds for all the years. */
const PLAY_TIME = 15_000;
const [FARTHEST, NEAREST] = [0.6, 14];

export interface Listener {
  onSelect: (star: Star | null) => void;
  /** The moment up to which the stars are there */
  onTime: (until: number) => void;
  onPlay: (playing: boolean) => void;
  /** The person has moved it: the hint may go */
  onTouch: () => void;
}

/** A name beside the disc, and the line from the chosen star to its card. */
export interface Marks {
  labels: { element: HTMLElement; x: number; y: number; year: boolean }[];
  line: SVGLineElement;
  circle: SVGCircleElement;
  /** Where the card begins */
  cardTop: () => number;
}

interface Flight {
  from: Pick<View, 'x' | 'y' | 'zoom' | 'turn'>;
  to: Partial<Pick<View, 'x' | 'y' | 'zoom' | 'turn'>>;
  start: number;
  time: number;
}

/**
 * The galaxy on its canvas: one finger turns it in all directions and lets it glide on, two fingers zoom,
 * move and roll it, a tap picks a star, two taps zoom. It draws only while something moves.
 */
export class Galaxy {
  private view: View = { width: 1, height: 1, top: 0, bottom: 0, x: 0, y: 0, zoom: 1, turn: VIEWS[0] };
  private filter: Filter = ALL;
  private until: number;
  private selected: Star | null = null;
  private playing = false;
  /** Turns by itself until somebody touches it */
  private drifting = true;
  private glide = { x: 0, y: 0 };
  private flight: Flight | null = null;
  private painter: Painter | null;
  private frame = 0;
  private last = 0;
  private readonly off = new AbortController();
  private readonly canvas: HTMLCanvasElement;
  private readonly space: Space;
  private readonly listener: Listener;
  private readonly marks: Marks;

  constructor(canvas: HTMLCanvasElement, space: Space, marks: Marks, listener: Listener) {
    this.canvas = canvas;
    this.space = space;
    this.marks = marks;
    this.listener = listener;
    this.until = space.end;
    this.painter = createPainter(canvas, space);
    if (!this.painter) return;
    const { signal } = this.off;
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.painter = null;
    }, { signal });
    canvas.addEventListener('webglcontextrestored', () => {
      this.painter = createPainter(canvas, space);
      this.draw();
    }, { signal });
    this.listen(signal);
  }

  /** False: this device cannot draw it; the page then shows the list. */
  get works() {
    return this.painter !== null;
  }

  dispose() {
    this.off.abort();
    cancelAnimationFrame(this.frame);
    this.painter?.dispose();
    this.painter = null;
  }

  /** `top` and `bottom`: what the page puts over the canvas. */
  resize(width: number, height: number, top: number, bottom: number) {
    Object.assign(this.view, { width, height, top, bottom });
    const density = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(width * density);
    this.canvas.height = Math.round(height * density);
    this.draw();
  }

  /** Rises from its edge to the first view. */
  arrive() {
    if (calm()) return this.draw();
    Object.assign(this.view, { zoom: 2.1, turn: FROM_THE_EDGE });
    this.fly({ zoom: 1, turn: VIEWS[0] }, 1700);
  }

  show(view: number) {
    this.drifting = true;
    this.fly({ x: 0, y: 0, zoom: 1, turn: VIEWS[view] }, 1100);
  }

  setFilter(filter: Filter) {
    this.filter = filter;
    this.draw();
  }

  setTime(until: number) {
    this.stop();
    this.until = until;
    this.draw();
  }

  play() {
    if (this.playing) return this.stop();
    if (this.until >= this.space.end) this.until = this.space.start;
    this.playing = true;
    this.listener.onPlay(true);
    this.last = performance.now();
    this.draw();
  }

  private stop() {
    if (!this.playing) return;
    this.playing = false;
    this.listener.onPlay(false);
  }

  /** `move`: brings it to the middle, near enough to see. */
  select(star: Star | null, move = false) {
    this.selected = star;
    if (star) this.drifting = false;
    if (star && move) {
      const zoom = Math.max(this.view.zoom, 2.4);
      const centred = { ...this.view, x: 0, y: 0, zoom };
      const spot = place(centred, star);
      const [x, y] = centreOf(centred);
      this.fly({ x: x - spot.x, y: y - spot.y, zoom }, 600);
    } else this.draw();
  }

  private fly(to: Flight['to'], time: number) {
    this.glide = { x: 0, y: 0 };
    if (calm()) Object.assign(this.view, to);
    else {
      const { x, y, zoom, turn } = this.view;
      this.flight = { from: { x, y, zoom, turn }, to, start: performance.now(), time };
      this.last = performance.now();
    }
    this.draw();
  }

  /* ---------- Drawing ---------- */

  private draw() {
    if (!this.frame && this.painter) this.frame = requestAnimationFrame(this.paint);
  }

  private readonly paint = (now: number) => {
    this.frame = 0;
    if (!this.painter) return;
    const passed = Math.min(50, Math.max(0, now - this.last));
    this.last = now;
    const { view, glide } = this;
    const drifting = this.drifting && !calm();
    if (drifting) view.turn = normal(multiply(view.turn, around(0, 0, 1, passed * 0.00005)));
    const gliding = !this.held && Math.hypot(glide.x, glide.y) > 0.012;
    if (gliding) {
      this.turn(glide.x * passed, glide.y * passed);
      const slower = Math.exp(-passed / 420);
      this.glide = { x: glide.x * slower, y: glide.y * slower };
    }
    if (this.playing) {
      this.until = Math.min(this.space.end, this.until + (passed * (this.space.end - this.space.start)) / PLAY_TIME);
      this.listener.onTime(this.until);
      if (this.until >= this.space.end) this.stop();
    }
    if (this.flight) {
      const { from, to, start, time } = this.flight;
      const gone = Math.max(0, Math.min(1, (now - start) / time));
      const share = 1 - (1 - gone) ** 4;
      for (const key of ['x', 'y', 'zoom'] as const) view[key] = from[key] + ((to[key] ?? from[key]) - from[key]) * share;
      if (to.turn) view.turn = between(from.turn, to.turn, share);
      if (gone === 1) this.flight = null;
    }
    this.painter.paint({ view, filter: this.filter, until: this.until, time: calm() ? 0 : now / 1000, playing: this.playing });
    this.mark();
    if (drifting || this.playing || this.flight || gliding) this.draw();
  };

  /** The months at the rim from afar, the years along January from nearby, the ring around the chosen star. */
  private mark() {
    const { view, selected, marks } = this;
    const facing = Math.abs(matrix(view.turn)[8]);
    for (const { element, x, y, year } of marks.labels) {
      const spot = place(view, { x, y, z: 0 });
      const visible = year ? view.zoom > 1.7 && facing > 0.3 : view.zoom < 1.7 && facing > 0.16;
      element.style.opacity = visible ? String(Math.min(1, 0.72 + (spot.near - 0.8) * 0.7)) : '0';
      if (!visible) continue;
      const left = year ? spot.x : Math.max(36, Math.min(view.width - 36, spot.x));
      element.style.transform = `translate(${left.toFixed(1)}px, ${spot.y.toFixed(1)}px) translate(-50%, -50%)`;
    }
    const { line, circle, cardTop } = marks;
    const shown = selected ? '' : 'none';
    line.style.display = shown;
    circle.style.display = shown;
    if (!selected) return;
    const { x, y, near } = place(view, selected);
    const radius = selected.size * growth(view) * near * 1.4 + 9;
    for (const [element, values] of [[circle, { cx: x, cy: y, r: radius }], [line, { x1: x, y1: y + radius, x2: x, y2: Math.max(y + radius, cardTop()) }]] as const) {
      for (const [name, value] of Object.entries(values)) element.setAttribute(name, value.toFixed(1));
    }
  }

  /* ---------- Fingers, mouse and keys ---------- */

  private held = false;

  private turn(dx: number, dy: number) {
    const each = 1 / (baseOf(this.view) * Math.min(1.8, this.view.zoom ** 0.6));
    this.rotate(multiply(around(0, 1, 0, dx * each), around(1, 0, 0, -dy * each)));
  }

  private rotate(by: Quat) {
    this.view.turn = normal(multiply(by, this.view.turn));
  }

  private zoomAt(x: number, y: number, to: number) {
    const { view } = this;
    const zoom = Math.max(FARTHEST, Math.min(NEAREST, to));
    const [middleX, middleY] = centreOf(view);
    const grown = zoom / view.zoom;
    view.x += (x - middleX) * (1 - grown);
    view.y += (y - middleY) * (1 - grown);
    view.zoom = zoom;
  }

  private touched() {
    this.drifting = false;
    this.flight = null;
    this.listener.onTouch();
  }

  private listen(signal: AbortSignal) {
    const { canvas, view } = this;
    const fingers = new Map<number, readonly [number, number]>();
    let moved = 0;
    let two = false;
    let at = 0;
    let tapped = 0;
    let tap = 0;
    const spot = (event: MouseEvent) => {
      const box = canvas.getBoundingClientRect();
      return [event.clientX - box.x, event.clientY - box.y] as const;
    };
    signal.addEventListener('abort', () => window.clearTimeout(tap));

    canvas.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
      fingers.set(event.pointerId, spot(event));
      [two, at] = [fingers.size > 1, event.timeStamp];
      if (!two) moved = 0;
      this.held = true;
      this.glide = { x: 0, y: 0 };
      this.flight = null;
    }, { signal });

    canvas.addEventListener('pointermove', (event) => {
      const before = fingers.get(event.pointerId);
      if (!before) return;
      const now = spot(event);
      const [dx, dy] = [now[0] - before[0], now[1] - before[1]];
      if (fingers.size === 1) {
        moved += Math.hypot(dx, dy);
        if (moved > 6) {
          this.touched();
          if (event.shiftKey) {
            view.x += dx;
            view.y += dy;
          } else {
            this.turn(dx, dy);
            const time = Math.max(4, event.timeStamp - at);
            this.glide = { x: this.glide.x * 0.6 + (dx / time) * 0.4, y: this.glide.y * 0.6 + (dy / time) * 0.4 };
          }
        }
      } else if (fingers.size === 2) {
        this.touched();
        const [, other] = [...fingers].find(([id]) => id !== event.pointerId)!;
        const [a, b] = [[before[0] - other[0], before[1] - other[1]], [now[0] - other[0], now[1] - other[1]]];
        view.x += dx / 2;
        view.y += dy / 2;
        this.zoomAt((now[0] + other[0]) / 2, (now[1] + other[1]) / 2, (view.zoom * Math.hypot(b[0], b[1])) / (Math.hypot(a[0], a[1]) || 1));
        const angle = Math.atan2(b[1], b[0]) - Math.atan2(a[1], a[0]);
        this.rotate(around(0, 0, 1, Math.atan2(Math.sin(angle), Math.cos(angle))));
      }
      at = event.timeStamp;
      fingers.set(event.pointerId, now);
      this.draw();
    }, { signal });

    const release = (event: PointerEvent) => {
      if (!fingers.delete(event.pointerId)) return;
      if (fingers.size > 0) {
        this.glide = { x: 0, y: 0 };
        return;
      }
      this.held = false;
      if (event.timeStamp - at > 70 || calm() || two) this.glide = { x: 0, y: 0 };
      this.last = performance.now();
      this.draw();
      if (two || moved > 6 || event.type === 'pointercancel') return;
      const [x, y] = spot(event);
      this.listener.onTouch();
      if (event.timeStamp - tapped < 300) {
        window.clearTimeout(tap);
        tapped = 0;
        this.drifting = false;
        const from = { ...view };
        this.zoomAt(x, y, view.zoom > 6 ? 1 : view.zoom * 2.2);
        const to = { x: view.x, y: view.y, zoom: view.zoom };
        Object.assign(view, from);
        return this.fly(to, 500);
      }
      tapped = event.timeStamp;
      tap = window.setTimeout(() => this.listener.onSelect(starAt(this.space.stars, view, this.filter, this.until, x, y)), 240);
    };
    canvas.addEventListener('pointerup', release, { signal });
    canvas.addEventListener('pointercancel', release, { signal });

    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.touched();
      this.zoomAt(...spot(event), view.zoom * Math.exp(-event.deltaY * 0.0016));
      this.draw();
    }, { passive: false, signal });

    canvas.addEventListener('keydown', (event) => {
      const way = ({ ArrowLeft: [-30, 0], ArrowRight: [30, 0], ArrowUp: [0, -30], ArrowDown: [0, 30] } as Record<string, [number, number]>)[event.key];
      const zoom = ({ '+': 1.3, '-': 1 / 1.3 } as Record<string, number>)[event.key];
      if (event.key === 'Enter') {
        const newest = this.space.stars.findLast((star) => isShown(star, this.filter, this.until));
        if (newest) this.listener.onSelect(newest);
      } else if (!way && !zoom) return;
      event.preventDefault();
      this.touched();
      if (way) this.turn(...way);
      if (zoom) this.zoomAt(...centreOf(view), view.zoom * zoom);
      this.draw();
    }, { signal });
  }
}
