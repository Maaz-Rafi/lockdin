/**
 * The pen. Every part of a board item that can be "written" carries data-ink. This walks those parts in
 * reading order and uncovers them so that the last one finishes exactly when the voice does.
 */
type Part = { el: HTMLElement | SVGElement; kind: string; from: number; to: number; last: number; strokes?: SVGGeometryElement[] };

const SHAPES = 'path,circle,rect,line,polyline,polygon,ellipse';
const clamp = (n: number) => Math.min(1, Math.max(0, n));

export class Ink {
  private parts: Part[] = [];
  private total = 0;

  constructor(root: Element) {
    root.querySelectorAll<HTMLElement | SVGElement>('[data-ink]').forEach((el) => {
      const size = Number(el.getAttribute('data-n')) || 6;
      const part: Part = { el, kind: el.getAttribute('data-ink') ?? 'w', from: this.total, to: this.total + size, last: -1 };
      if (part.kind === 'd') {
        part.strokes = [...el.querySelectorAll<SVGGeometryElement>(SHAPES)];
        for (const stroke of part.strokes) stroke.setAttribute('pathLength', '1');
      }
      this.parts.push(part);
      this.total += size;
    });
  }

  get empty() {
    return !this.parts.length;
  }

  /** Uncovers the item up to `progress` (0 to 1) and returns where the pen tip is on the screen. */
  write(progress: number): { x: number; y: number } | null {
    const at = clamp(progress) * this.total;
    let tip: Part | null = null;
    for (const part of this.parts) {
      const local = clamp((at - part.from) / (part.to - part.from));
      if (local !== part.last) {
        part.last = local;
        paint(part, local);
      }
      if (local > 0 && local < 1) tip = part;
    }
    return tip ? tipOf(tip) : null;
  }
}

function paint(part: Part, local: number) {
  const style = part.el.style;
  if (part.kind === 'd') {
    const strokes = part.strokes ?? [];
    style.opacity = local > 0 ? '1' : '0';
    strokes.forEach((stroke, i) => {
      stroke.style.strokeDasharray = local < 1 ? '1' : 'none';
      stroke.style.strokeDashoffset = String(1 - clamp(local * strokes.length - i));
    });
  } else if (part.kind === 'h') style.transform = `scaleX(${local})`;
  else if (part.kind === 'f') {
    style.opacity = String(local);
    style.transform = `scale(${0.94 + local * 0.06})`;
  } else style.clipPath = local >= 1 ? 'none' : `inset(-30% ${(1 - local) * 104 - 2}% -30% -6%)`;
}

function tipOf(part: Part) {
  if (part.kind === 'd' && part.strokes?.length) {
    const spot = part.last * part.strokes.length;
    const stroke = part.strokes[Math.min(part.strokes.length - 1, Math.floor(spot))];
    try {
      const point = stroke.getPointAtLength(stroke.getTotalLength() * (spot % 1));
      const matrix = stroke.getScreenCTM();
      if (matrix) return { x: point.x * matrix.a + point.y * matrix.c + matrix.e, y: point.x * matrix.b + point.y * matrix.d + matrix.f };
    } catch {
      // Some browsers cannot measure every shape. The box below is close enough.
    }
  }
  const box = part.el.getBoundingClientRect();
  if (part.kind === 'f') return { x: box.left + box.width * part.last, y: box.top + box.height * (0.5 + 0.4 * Math.sin(part.last * 26)) };
  const wobble = part.kind === 'w' ? Math.sin(part.last * 9) * box.height * 0.12 : 0;
  return { x: box.left + box.width * part.last, y: box.top + box.height * 0.68 + wobble };
}
