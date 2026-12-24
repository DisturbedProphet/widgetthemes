// Redraws a theme's scene ornament (the lines, rails and labels that tie its widgets together)
// around whatever layout the playground holds. A port of SceneOrnament from the app; colours and
// label images come from themes.json and assets/img/themes/<id>/sprites, written by --export-site.
window.Ornament = (() => {
  "use strict";

  // MARK: Geometry, on frames {x, y, w, h} in canvas points

  const maxX = (f) => f.x + f.w, maxY = (f) => f.y + f.h;
  const midX = (f) => f.x + f.w / 2, midY = (f) => f.y + f.h / 2;
  const center = (f) => ({ x: midX(f), y: midY(f) });
  const inset = (f, dx, dy) => ({ x: f.x + dx, y: f.y + dy, w: f.w - 2 * dx, h: f.h - 2 * dy });
  const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

  function union(frames) {
    const x = Math.min(...frames.map((f) => f.x)), y = Math.min(...frames.map((f) => f.y));
    return { x, y, w: Math.max(...frames.map(maxX)) - x, h: Math.max(...frames.map(maxY)) - y };
  }

  /** The clock if present, otherwise the (first) largest widget. */
  function hero(items) {
    const clock = items.find((i) => i.kind === "clock");
    if (clock) return clock;
    return items.reduce((best, i) => (i.w * i.h > best.w * best.h ? i : best));
  }

  /** Frames in reading order, snaking left-right then right-left, row by row. */
  function snake(items) {
    const rows = [];
    for (const f of [...items].sort((a, b) => midY(a) - midY(b))) {
      const row = rows[rows.length - 1];
      if (row && Math.abs(midY(row[0]) - midY(f)) < 110) row.push(f); else rows.push([f]);
    }
    return rows.flatMap((row, index) => {
      const ordered = [...row].sort((a, b) => midX(a) - midX(b));
      return index % 2 === 0 ? ordered : ordered.reverse();
    });
  }

  /** The control points of the Catmull-Rom curve through `points`, as cubic Béziers. */
  function segments(points) {
    const result = [];
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[Math.max(i - 1, 0)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(i + 2, points.length - 1)];
      result.push([p1, { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }, { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }, p2]);
    }
    return result;
  }

  function smooth(ctx, points) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (const [, c1, c2, p] of segments(points)) ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p.x, p.y);
  }

  function polyline(ctx, points) {
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  }

  /** Points `spacing` apart along the smooth curve through `points`, with the curve's angle there. */
  function samples(points, spacing) {
    if (points.length < 2) return [];
    const dense = [];
    for (const [p1, c1, c2, p2] of segments(points)) {
      for (let step = 0; step < 24; step++) {
        const t = step / 24, u = 1 - t;
        dense.push({ x: u * u * u * p1.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p2.x,
                     y: u * u * u * p1.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p2.y });
      }
    }
    dense.push(points[points.length - 1]);
    const result = [];
    let carried = 0;
    for (let i = 1; i < dense.length; i++) {
      const a = dense[i - 1], b = dense[i], length = dist(a, b);
      if (length <= 0) continue;
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      let offset = spacing - carried;
      while (offset <= length) {
        const t = offset / length;
        result.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle });
        offset += spacing;
      }
      carried = length - (offset - spacing);
    }
    return result;
  }

  /** Where a ray from `rect`'s centre towards `target` leaves the rect, pushed out by `gap`. */
  function edge(rect, target, gap) {
    const dx = target.x - midX(rect), dy = target.y - midY(rect);
    const d = Math.max(Math.hypot(dx, dy), 1), ux = dx / d, uy = dy / d;
    const reach = Math.min(Math.abs(rect.w / 2 / Math.max(Math.abs(ux), 0.001)), Math.abs(rect.h / 2 / Math.max(Math.abs(uy), 0.001)));
    return { x: midX(rect) + ux * (reach + gap), y: midY(rect) + uy * (reach + gap) };
  }

  /** The app's SeededRandom (SplitMix64) with Swift's ranged-number and Bool algorithms, so scatter matches exactly. */
  function seeded(seed) {
    const M = (1n << 64n) - 1n;
    let state = BigInt(seed) & M;
    const next = () => {
      state = (state + 0x9E3779B97F4A7C15n) & M;
      let z = state;
      z = ((z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n) & M;
      z = ((z ^ (z >> 27n)) * 0x94D049BB133111EBn) & M;
      return z ^ (z >> 31n);
    };
    const below = (bound) => {
      let m = next() * bound;
      if ((m & M) < bound) {
        const t = ((1n << 64n) - bound) % bound;
        while ((m & M) < t) m = next() * bound;
      }
      return m >> 64n;
    };
    const top = 1n << 53n;
    return {
      number(lo, hi) { const r = below(top + 1n); return r === top ? hi : (hi - lo) * (Number(r) * 2 ** -53) + lo; },
      bool() { return ((next() >> 17n) & 1n) === 0n; },
    };
  }

  // MARK: Painting

  const rgba = (c, alpha = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${(c[3] ?? 1) * alpha})`;
  const WHITE = [1, 1, 1, 1], BLACK = [0, 0, 0, 1];
  /** "#rrggbb" as [r, g, b, 1], or null. */
  const hexColor = (hex) => {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || "");
    return m ? [...m.slice(1).map((h) => parseInt(h, 16) / 255), 1] : null;
  };
  /** `c` taken `f` of the way to black, as NSColor's blended(withFraction:of: .black). */
  const darker = (c, f) => [c[0] * (1 - f), c[1] * (1 - f), c[2] * (1 - f), c[3] ?? 1];
  const canFilter = (() => { try { return typeof document.createElement("canvas").getContext("2d").filter === "string"; } catch { return false; } })();

  /** One painting pass: the canvas, its scale (device pixels per point) and the theme's colours and labels. */
  function painter(ctx, k, colors, sprites, images) {
    const p = {
      ctx, colors,
      /** Draws with SwiftUI's .blur(radius:) applied. */
      blurred(radius, color, draw) {
        ctx.save();
        if (canFilter) {
          ctx.filter = `blur(${radius * k * 0.5}px)`;
          draw();
        } else {
          // Without canvas filters, draw far off-canvas and let the shadow land in place.
          const far = 10000;
          ctx.shadowColor = color;
          ctx.shadowBlur = radius * k;
          ctx.shadowOffsetX = far * k;
          ctx.translate(-far, 0);
          draw();
        }
        ctx.restore();
      },
      /** Draws with SwiftUI's .shadow(color:radius:x:y:) applied (its radius is the blur's standard deviation). */
      shadowed(color, radius, draw, x = 0, y = 0) {
        ctx.save();
        ctx.shadowColor = color;
        ctx.shadowBlur = radius * 2 * k;
        ctx.shadowOffsetX = x * k;
        ctx.shadowOffsetY = y * k;
        draw();
        ctx.restore();
      },
      stroke(style, width, { cap = "butt", join = "miter", dash = [] } = {}) {
        ctx.strokeStyle = style;
        ctx.lineWidth = width;
        ctx.lineCap = cap;
        ctx.lineJoin = join;
        ctx.setLineDash(dash);
        ctx.stroke();
      },
      fill(style) { ctx.fillStyle = style; ctx.fill(); },
      rect(x, y, w, h, style) { ctx.fillStyle = style; ctx.fillRect(x, y, w, h); },
      line(a, b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); },
      ellipse(x, y, w, h) { ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); },
      roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); },
      dot(point, radius, color, glow = 0) {
        const draw = () => { p.ellipse(point.x - radius, point.y - radius, radius * 2, radius * 2); p.fill(color); };
        glow > 0 ? p.shadowed(color, glow, draw) : draw();
      },
      linear(from, to, colors, locations) {
        const gradient = ctx.createLinearGradient(from.x, from.y, to.x, to.y);
        colors.forEach((c, i) => gradient.addColorStop(Math.min(Math.max(locations ? locations[i] : colors.length > 1 ? i / (colors.length - 1) : 0, 0), 1), c));
        return gradient;
      },
      /** A label image, placed so its anchor point sits on (x, y). */
      sprite(name, x, y) {
        const info = sprites[name], image = images[name];
        if (info && image && image.complete && image.naturalWidth) ctx.drawImage(image, x - info.x, y - info.y, info.w, info.h);
      },
      /** Keeps further drawing off the widgets themselves (their panels are often translucent). */
      excludeWidgets(items, by, radius, circleInset) {
        ctx.beginPath();
        ctx.rect(-1e4, -1e4, 2e4, 2e4);
        for (const item of items) {
          const disc = circleInset?.(item);
          if (disc != null) {
            // A circle, also counter-clockwise.
            const f = inset(item, disc, disc);
            ctx.moveTo(f.x + f.w, f.y + f.h / 2);
            ctx.ellipse(f.x + f.w / 2, f.y + f.h / 2, f.w / 2, f.h / 2, 0, 0, -Math.PI * 2, true);
            ctx.closePath();
            continue;
          }
          const f = inset(item, by, by), r = Math.min(radius, f.w / 2, f.h / 2);
          // Counter-clockwise, so the non-zero rule cuts each widget out of the big rectangle.
          ctx.moveTo(f.x + r, f.y);
          ctx.arcTo(f.x, f.y, f.x, f.y + r, r);
          ctx.arcTo(f.x, maxY(f), f.x + r, maxY(f), r);
          ctx.arcTo(maxX(f), maxY(f), maxX(f), maxY(f) - r, r);
          ctx.arcTo(maxX(f), f.y, maxX(f) - r, f.y, r);
          ctx.closePath();
        }
        ctx.clip();
      },
    };
    return p;
  }

  // MARK: Themes

  const themes = {
    paper(p, items) {
      const b = union(items), ink = p.colors.ink;
      p.sprite("masthead", midX(b), b.y - 104);
      const dateline = b.y - 44;
      p.rect(b.x, dateline - 6, b.w, 2, rgba(ink));
      p.sprite("issue", b.x, dateline + 2);
      p.sprite("date", midX(b), dateline + 2);
      p.sprite("edition", maxX(b), dateline + 2);
      p.rect(b.x, dateline + 20, b.w, 0.75, rgba(ink));
      for (const f of items) {
        if (f.x <= b.x + 10) continue;
        p.line({ x: f.x - 10, y: f.y + 6 }, { x: f.x - 10, y: maxY(f) - 6 });
        p.stroke(rgba(ink, 0.35), 0.75);
      }
      p.rect(b.x, maxY(b) + 12, b.w, 0.75, rgba(ink));
    },

    neon(p, items) {
      const points = snake(items).map(center), cyan = p.colors.cyan;
      if (points.length > 1) {
        const round = { cap: "round", join: "round" };
        p.blurred(6, rgba(cyan, 0.5), () => { smooth(p.ctx, points); p.stroke(rgba(cyan, 0.5), 6, round); });
        smooth(p.ctx, points);
        p.stroke(rgba(cyan), 2, round);
        p.stroke(rgba(WHITE, 0.7), 0.8, round);
      }
      const clock = items.find((i) => i.kind === "clock");
      if (clock) p.sprite("sign", midX(clock), maxY(clock) + 2);
    },

    bauhaus(p, items) {
      const b = union(items), h = hero(items), c = p.colors;
      const radius = h.h * 0.72;
      p.ellipse(midX(h) - radius, midY(h) - radius, radius * 2, radius * 2);
      p.fill(rgba(c.yellow));
      const rows = [];
      for (const f of [...items].sort((a, z) => midY(a) - midY(z))) {
        const row = rows[rows.length - 1];
        if (row && Math.abs(midY(row[0]) - midY(f)) < 110) row.push(f); else rows.push([f]);
      }
      for (const row of rows) {
        if (row.length < 2) continue;
        const y = row.reduce((sum, f) => sum + midY(f), 0) / row.length;
        const left = Math.min(...row.map((f) => f.x)), right = Math.max(...row.map(maxX));
        p.rect(left - 24, y - 4, right - left + 48, 8, rgba(c.ink));
      }
      p.rect(midX(h) - 4, b.y - 20, 8, b.h + 40, rgba(c.ink));
      p.ellipse(maxX(b) - 80, maxY(b) - 80, 160, 160);
      p.fill(rgba(c.red));
      p.rect(b.x - 26, b.y - 26, 90, 90, rgba(c.blue));
      const ctx = p.ctx;
      ctx.beginPath();
      ctx.moveTo(maxX(b) + 20, b.y - 20);
      ctx.lineTo(maxX(b) + 20, b.y + 80);
      ctx.lineTo(maxX(b) - 80, b.y - 20);
      ctx.closePath();
      p.fill(rgba(c.ink));
    },

    grove(p, items) {
      const points = snake(items).map(center), c = p.colors, ctx = p.ctx;
      if (points.length < 2) return;
      smooth(ctx, points);
      p.stroke(rgba(c.sage, 0.65), 1.6, { cap: "round" });
      const leaf = (x, y, w, h) => {
        ctx.beginPath();
        ctx.moveTo(x, y + h / 2);
        ctx.quadraticCurveTo(x + w / 2, y - h * 0.3, x + w, y + h / 2);
        ctx.quadraticCurveTo(x + w / 2, y + h * 1.3, x, y + h / 2);
        ctx.closePath();
      };
      samples(points, 26).forEach((s, index) => {
        const side = index % 2 === 0 ? 1 : -1, length = index % 3 === 0 ? 20 : 15;
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.angle + side * 0.9);
        leaf(0, -length * 0.2, length, length * 0.4);
        p.fill(index % 4 === 0 ? rgba(c.sage, 0.85) : rgba([0.36, 0.55, 0.40], 0.85));
        ctx.restore();
      });
      for (let i = 0; i < points.length - 1; i += 2) {
        const mid = { x: (points[i].x + points[i + 1].x) / 2, y: (points[i].y + points[i + 1].y) / 2 };
        for (let petal = 0; petal < 5; petal++) {
          ctx.save();
          ctx.translate(mid.x, mid.y);
          ctx.rotate((petal * 72 * Math.PI) / 180);
          leaf(0, -3.5, 11, 7);
          p.fill(rgba(c.terracotta));
          ctx.restore();
        }
        p.dot(mid, 2.5, rgba(c.gold));
      }
    },

    aero(p, items) {
      const points = snake(items).map(center), ctx = p.ctx, round = { cap: "round", join: "round" };
      if (points.length > 1) p.blurred(10, rgba(WHITE, 0.28), () => { smooth(ctx, points); p.stroke(rgba(WHITE, 0.28), 46, round); });
      const random = seeded(42);
      for (const f of items) {
        for (let n = 0; n < 3; n++) {
          const r = random.number(5, 16);
          const x = random.bool() ? f.x - random.number(4, 26) : maxX(f) + random.number(4, 26);
          const y = random.number(f.y, maxY(f));
          const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
          gradient.addColorStop(0, rgba(WHITE, 0.05));
          gradient.addColorStop(1, rgba(WHITE, 0.28));
          p.ellipse(x - r, y - r, r * 2, r * 2);
          p.fill(gradient);
          p.stroke(rgba(WHITE, 0.75), 1);
          p.ellipse(x - r * 0.55, y - r * 0.65, r * 0.55, r * 0.35);
          p.fill(rgba(WHITE, 0.85));
        }
      }
    },

    classic(p, items) {
      const b = union(items);
      const bar = { x: b.x - 12, y: b.y - 44, w: b.w + 24, h: 22 };
      p.rect(bar.x, bar.y, bar.w, bar.h, "#fff");
      p.rect(bar.x, maxY(bar), bar.w, 1, "#000");
      p.sprite("menus", bar.x, midY(bar));
      p.sprite("time", maxX(bar) - 12, midY(bar));
      p.sprite("disk", maxX(b) + 46, b.y + 16);
      p.sprite("trash", maxX(b) + 46, maxY(b) - 40);
    },

    overdrive(p, items) {
      const h = hero(items), b = union(items), c = p.colors, ctx = p.ctx;
      for (const f of items) {
        if (f === h) continue;
        const corner = { x: midX(f), y: midY(h) };
        ctx.beginPath();
        ctx.moveTo(midX(h), midY(h));
        ctx.lineTo(corner.x, corner.y);
        ctx.lineTo(midX(f), midY(f));
        p.stroke(rgba(c.yellow, 0.32), 1.5);
        p.rect(corner.x - 3.5, corner.y - 3.5, 7, 7, rgba(c.yellow));
      }
      const band = { x: b.x, y: maxY(b) + 12, w: b.w, h: 10 };
      ctx.save();
      ctx.beginPath();
      ctx.rect(band.x, band.y, band.w, band.h);
      ctx.clip();
      p.rect(band.x, band.y, band.w, band.h, rgba(c.yellow));
      for (let x = band.x - band.h; x < maxX(band); x += 16) {
        ctx.beginPath();
        ctx.moveTo(x, maxY(band));
        ctx.lineTo(x + band.h, band.y);
        ctx.lineTo(x + band.h + 8, band.y);
        ctx.lineTo(x + 8, maxY(band));
        p.fill(rgba(c.black));
      }
      ctx.restore();
      p.sprite("status", b.x, b.y - 8);
      for (const m of [{ x: b.x - 14, y: b.y - 14 }, { x: maxX(b) + 14, y: b.y - 14 }, { x: b.x - 14, y: maxY(b) + 30 }, { x: maxX(b) + 14, y: maxY(b) + 30 }]) {
        p.line({ x: m.x - 8, y: m.y }, { x: m.x + 8, y: m.y });
        p.stroke(rgba(c.yellow), 1.5);
        p.line({ x: m.x, y: m.y - 8 }, { x: m.x, y: m.y + 8 });
        p.stroke(rgba(c.yellow), 1.5);
      }
    },

    hifi(p, items) {
      const frames = snake(items), ctx = p.ctx;
      const colors = [[0.75, 0.12, 0.10], [0.12, 0.12, 0.12], [0.92, 0.80, 0.40], [0.85, 0.85, 0.82]];
      for (let i = 0; i < frames.length - 1; i++) {
        const a = frames[i], z = frames[i + 1];
        const start = { x: midX(a) + (midX(z) > midX(a) ? a.w * 0.3 : -a.w * 0.3), y: maxY(a) - 12 };
        const end = { x: midX(z) + (midX(a) > midX(z) ? z.w * 0.3 : -z.w * 0.3), y: maxY(z) - 12 };
        const low = Math.max(start.y, end.y) + 34 + dist(start, end) * 0.12;
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.bezierCurveTo(start.x, low, end.x, low, end.x, end.y);
        p.stroke(rgba(BLACK, 0.55), 6.5, { cap: "round" });
        p.stroke(rgba(colors[i % colors.length]), 4.5, { cap: "round" });
        p.stroke(rgba(WHITE, 0.25), 1, { cap: "round" });
      }
      const b = union(items);
      p.sprite("plate", midX(b), maxY(b) + 14);
    },

    groove(p, items) {
      const points = snake(items).map(center), c = p.colors, round = { cap: "round", join: "round" };
      if (points.length < 2) return;
      smooth(p.ctx, points);
      p.stroke(rgba(c.rust), 34, round);
      p.stroke(rgba(c.orange), 23, round);
      p.stroke(rgba(c.mustard), 12, round);
      p.stroke(rgba(c.cream), 3, round);
    },

    chalk(p, items) {
      const frames = snake(items), c = p.colors, ctx = p.ctx;
      const wobble = (start, end, seed, amount) => {
        const random = seeded(Math.abs(seed) + 1);
        const steps = Math.max(Math.trunc(dist(start, end) / 14), 2);
        const nx = -(end.y - start.y), ny = end.x - start.x, length = Math.max(Math.hypot(nx, ny), 1);
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        for (let step = 1; step <= steps; step++) {
          const t = step / steps, jitter = step === steps ? 0 : random.number(-amount, amount);
          ctx.lineTo(start.x + (end.x - start.x) * t + (nx / length) * jitter, start.y + (end.y - start.y) * t + (ny / length) * jitter);
        }
      };
      for (let i = 0; i < frames.length - 1; i++) {
        const a = frames[i], z = frames[i + 1];
        const start = edge(a, center(z), 8), end = edge(z, center(a), 10);
        if (dist(start, end) <= 24) continue;
        const mid = { x: (start.x + end.x) / 2 - (end.y - start.y) * 0.18, y: (start.y + end.y) / 2 + (end.x - start.x) * 0.18 };
        const color = rgba([c.ink, c.yellow, c.pink, c.blue][i % 4], 0.8);
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.quadraticCurveTo(mid.x, mid.y, end.x, end.y);
        p.stroke(color, 2, { cap: "round" });
        const angle = Math.atan2(end.y - mid.y, end.x - mid.x);
        for (const side of [-1, 1]) {
          const wing = { x: end.x - Math.cos(angle + side * 0.5) * 11, y: end.y - Math.sin(angle + side * 0.5) * 11 };
          wobble(end, wing, i * 2 + side + 1, 0.5);
          p.stroke(color, 2, { cap: "round" });
        }
      }
      const b = union(items), h = hero(items);
      p.sprite("heading", b.x + 4, b.y - 6);
      [{ x: -24, y: -10 }, { x: h.w + 18, y: 24 }, { x: h.w + 8, y: h.h - 8 }].forEach((o, index) => p.sprite(`doodle${index}`, h.x + o.x, h.y + o.y));
    },

    quest(p, items) {
      for (const s of samples(snake(items).map(center), 15)) {
        p.rect(s.x - 4.5, s.y - 4.5, 9, 9, rgba(BLACK, 0.7));
        p.rect(s.x - 3, s.y - 3, 6, 6, rgba([1, 0.93, 0.75]));
      }
      const b = union(items), h = hero(items);
      p.sprite("banner", midX(b), b.y - 6);
      p.sprite("hand", h.x - 16, midY(h));
    },

    cockpit(p, items) {
      const panel = inset(union(items), -26, -20);
      const grey = (white, alpha = 1) => rgba([white, white, white], alpha);
      p.shadowed(rgba(BLACK, 0.6), 20, () => {
        p.roundRect(panel.x, panel.y, panel.w, panel.h, 22);
        p.fill(p.linear({ x: 0, y: panel.y }, { x: 0, y: maxY(panel) }, [grey(0.13), grey(0.07)]));
      }, 0, 10);
      p.roundRect(panel.x, panel.y, panel.w, panel.h, 22);
      p.stroke(grey(0.3), 1.5);
      p.roundRect(panel.x - 10, panel.y - 12, panel.w + 20, 22, 11);
      p.fill(p.linear({ x: 0, y: panel.y - 12 }, { x: 0, y: panel.y + 10 }, [grey(0.16), grey(0.04)]));
      for (const s of [{ x: panel.x + 12, y: panel.y + 18 }, { x: maxX(panel) - 12, y: panel.y + 18 },
                       { x: panel.x + 12, y: maxY(panel) - 12 }, { x: maxX(panel) - 12, y: maxY(panel) - 12 }]) {
        p.ellipse(s.x - 4, s.y - 4, 8, 8);
        p.fill(grey(0.45));
        p.line({ x: s.x - 3, y: s.y }, { x: s.x + 3, y: s.y });
        p.stroke("#000", 1);
      }
      p.sprite("placard", midX(panel), maxY(panel) - 4);
    },

    apollo(p, items) {
      [...items].sort((a, z) => a.y - z.y || a.x - z.x).forEach((f, index) => p.sprite(`plate${index % 14}`, midX(f), f.y));
    },

    abyss(p, items) {
      p.excludeWidgets(items, 4, 12);
      const frames = snake(items), c = p.colors, ctx = p.ctx;
      for (let i = 0; i < frames.length - 1; i++) {
        const start = center(frames[i]), end = center(frames[i + 1]), mx = (start.x + end.x) / 2;
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(mx, start.y);
        ctx.lineTo(mx, end.y);
        ctx.lineTo(end.x, end.y);
        p.stroke(rgba([0.25, 0.16, 0.06]), 11, { join: "round" });
        p.stroke(rgba(c.brass), 8, { join: "round" });
        p.stroke(rgba([1, 0.9, 0.65], 0.6), 2, { join: "round" });
        for (const joint of [{ x: mx, y: start.y }, { x: mx, y: end.y }]) {
          p.roundRect(joint.x - 9, joint.y - 9, 18, 18, 3);
          p.fill(rgba(c.brassDark));
          p.roundRect(joint.x - 7, joint.y - 7, 14, 14, 3);
          p.fill(rgba(c.brass));
        }
      }
    },

    atlas(p, items) {
      p.excludeWidgets(items, 4, 12);
      const points = snake(items).map(center), c = p.colors, ctx = p.ctx;
      if (points.length < 2) return;
      smooth(ctx, points);
      p.stroke(rgba(c.route, 0.9), 2.2, { cap: "round", dash: [7, 5] });
      samples(points, 140).forEach((s, index) => {
        if (index % 2) return;
        p.line(s, { x: s.x, y: s.y - 16 });
        p.stroke(rgba(c.ink), 1.2);
        ctx.beginPath();
        ctx.moveTo(s.x, s.y - 16);
        ctx.lineTo(s.x + 10, s.y - 12);
        ctx.lineTo(s.x, s.y - 8);
        ctx.closePath();
        p.fill(rgba(c.route));
      });
    },

    kyoto(p, items) {
      const b = union(items);
      p.sprite("seal", maxX(b) + 14, maxY(b) - 44);
      p.sprite("column", maxX(b) + 14, b.y);
    },

    cork(p, items) {
      const frames = snake(items), ctx = p.ctx;
      for (let i = 0; i < frames.length - 1; i++) {
        const a = { x: midX(frames[i]), y: frames[i].y + 10 }, z = { x: midX(frames[i + 1]), y: frames[i + 1].y + 10 };
        p.shadowed(rgba(BLACK, 0.4), 1.5, () => {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo((a.x + z.x) / 2, Math.max(a.y, z.y) + 24, z.x, z.y);
          p.stroke(rgba(p.colors.red), 1.6);
        }, 1, 2);
      }
    },

    polar(p, items) {
      p.excludeWidgets(items, 4, 12);
      const points = snake(items).map(center);
      if (points.length < 2) return;
      polyline(p.ctx, points);
      p.stroke(rgba(WHITE, 0.22), 0.8);
      for (const f of items) {
        for (const corner of [{ x: f.x + 2, y: f.y + 2 }, { x: maxX(f) - 2, y: maxY(f) - 2 }]) p.dot(corner, 1.8, "#fff", 5);
      }
      samples(points, 90).forEach((s, index) => index % 2 === 1 && p.dot(s, 1.4, rgba(p.accent || [0.6, 1, 0.85]), 4));
    },

    blueprint(p, items) {
      const b = union(items), y = b.y - 22, ctx = p.ctx;
      ctx.beginPath();
      for (const x of [b.x, maxX(b)]) { ctx.moveTo(x, b.y - 8); ctx.lineTo(x, y - 8); }
      ctx.moveTo(b.x, y); ctx.lineTo(maxX(b), y);
      for (const [x, d] of [[b.x, 1], [maxX(b), -1]]) { ctx.moveTo(x + d * 9, y - 4); ctx.lineTo(x, y); ctx.lineTo(x + d * 9, y + 4); }
      p.stroke("rgba(255, 255, 255, 0.62)", 1);
      p.sprite("dimension", midX(b), y - 4);
      p.sprite("title", maxX(b) - 300, maxY(b) + 16);
    },

    riso(p, items, theme) {
      const b = union(items), blend = theme === "risoDark" ? "screen" : "multiply";
      // Registration targets off two corners, printed in both inks a hair apart.
      for (const c of [{ x: b.x - 24, y: b.y - 18 }, { x: maxX(b) + 24, y: maxY(b) + 18 }]) {
        for (const [color, dx, dy] of [[rgba(p.colors.teal), 0, 0], [rgba(p.colors.pink), 2, 1.5]]) {
          const x = c.x + dx, y = c.y + dy, ctx = p.ctx;
          ctx.save();
          ctx.globalCompositeOperation = blend;
          ctx.beginPath();
          ctx.arc(x, y, 8, 0, Math.PI * 2);
          ctx.moveTo(x - 13, y); ctx.lineTo(x + 13, y); ctx.moveTo(x, y - 13); ctx.lineTo(x, y + 13);
          p.stroke(color, 1.2);
          ctx.restore();
        }
      }
      p.sprite("slug", b.x, maxY(b) + 12);
    },

    botanical(p, items) {
      const b = union(items);
      p.sprite("card", b.x, maxY(b) + 20);
      p.sprite("sprig", maxX(b) + 14, b.y);
    },

    brutalist(p, items, theme) {
      const b = union(items);
      p.sprite("headline", b.x - 4, b.y - 4);
      p.rect(b.x, maxY(b) + 16, b.w, 14, theme === "brutalistDark" ? "rgb(242, 242, 242)" : "#000");
    },

    eink(p, items, theme) {
      const b = union(items), y = maxY(b) + 22, now = new Date(), ink = theme === "einkDark" ? [224, 221, 213] : [27, 27, 27];
      const start = new Date(now.getFullYear(), 0, 0), days = new Date(now.getFullYear(), 1, 29).getDate() === 29 ? 366 : 365;
      p.rect(b.x, y, b.w, 1, `rgba(${ink.join(", ")}, 0.5)`);
      p.rect(b.x, y - 1, b.w * (Math.floor((now - start) / 86400000) / days), 3, `rgb(${ink.join(", ")})`);
      p.sprite("footer", b.x, y + 8);
    },

    stainedGlass(p, items) {
      // A pointed arch of stone and lead over the windows (SceneOrnament.gothicArch).
      const b = union(items), ctx = p.ctx;
      const left = b.x - 26, right = maxX(b) + 26, bottom = maxY(b) + 22;
      const spring = b.y + Math.min(b.h * 0.18, 60), apex = { x: midX(b), y: b.y - 70 }, rise = spring - apex.y, run = (right - left) * 0.16;
      const arch = () => {
        ctx.beginPath();
        ctx.moveTo(left, bottom); ctx.lineTo(left, spring);
        ctx.quadraticCurveTo(left, apex.y + rise * 0.35, left + run, apex.y + rise * 0.3);
        ctx.lineTo(apex.x, apex.y);
        ctx.lineTo(right - run, apex.y + rise * 0.3);
        ctx.quadraticCurveTo(right, apex.y + rise * 0.35, right, spring);
        ctx.lineTo(right, bottom);
      };
      for (const [color, width] of [["rgba(255, 191, 89, 0.25)", 14], ["rgb(82, 69, 56)", 8], ["rgb(27, 22, 18)", 3]]) { arch(); p.stroke(color, width); }
    },

    swiss(p, items) {
      const b = union(items);
      p.sprite("heading", b.x, b.y - 16);
      p.rect(b.x, b.y - 12, b.w, 3, "rgb(17, 17, 17)");
    },

    atomic(p, items) {
      const b = union(items);
      p.sprite("star", b.x - 30, b.y - 18);
      p.sprite("starSmall", maxX(b) + 34, maxY(b) + 14);
    },

    comic(p, items) {
      const b = union(items);
      p.sprite("narration", b.x, b.y - 44);
      p.sprite("burst", maxX(b) + 6, b.y - 10);
    },

    bricks(p, items) {
      // A green plate the bricks are built on.
      const b = union(items), plate = { x: b.x - 16, y: maxY(b) + 6, w: b.w + 32, h: 16 }, green = "rgb(0, 166, 80)";
      p.roundRect(plate.x, plate.y + 5, plate.w, plate.h, 4); p.fill("rgba(0, 0, 0, 0.12)");
      p.roundRect(plate.x, plate.y, plate.w, plate.h, 4); p.fill(green);
      p.rect(plate.x + 4, plate.y + plate.h - 4, plate.w - 8, 4, "rgba(0, 0, 0, 0.18)");
      for (let x = plate.x + 10; x + 18 < plate.x + plate.w; x += 28) { p.roundRect(x, plate.y - 5, 18, 7, 2.5); p.fill(green); }
    },

    scholar(p, items) {
      // A ribbon bookmark trailing from the papers, sealed in wax.
      const b = union(items), ctx = p.ctx, end = { x: maxX(b) + 10, y: maxY(b) + 46 };
      p.shadowed("rgba(0, 0, 0, 0.5)", 4, () => {
        ctx.beginPath();
        ctx.moveTo(maxX(b) - 40, maxY(b) - 10);
        ctx.bezierCurveTo(maxX(b) - 30, maxY(b) + 30, maxX(b) - 10, maxY(b) + 40, end.x, end.y);
        p.stroke(p.accent ? rgba(darker(p.accent, 0.3)) : "rgb(115, 26, 26)", 9);
      }, 0, 3);
      p.sprite("seal", end.x, end.y);
    },

    soft(p, items, theme) {
      // Stitched yarn cord lacing between the felt patches.
      const points = snake(items).map(center), ctx = p.ctx, c = p.colors;
      if (points.length < 2) return;
      const yarn = p.accent || c.yarn || c.accent || [0.55, 0.60, 0.92];
      const thread = c.thread || c.wool || [0.80, 0.36, 0.33];
      p.blurred(2, rgba(yarn, 0.25), () => { smooth(ctx, points); p.stroke(rgba(yarn, 0.7), 3, { cap: "round" }); });
      smooth(ctx, points);
      p.stroke(rgba(thread, 0.55), 1.4, { dash: [6, 6], cap: "round" });
      ctx.setLineDash([]);
    },

    // Pipes between related panes, the banner above them, the status bar and the log under them.
    crt(p, items) {
      const b = union(items), ctx = p.ctx, c = rgba(p.colors.phosphor), glass = rgba(p.colors.glass);
      const NAMES = { clock: "date", calendar: "cal", cpu: "load", memory: "free", disk: "df", battery: "pmset", network: "net", downloads: "wget", processes: "top", weather: "wttr", events: "at", nowPlaying: "mpv", photo: "feh", focus: "focus", reminders: "todo", countdown: "wait", sky: "sky", activity: "w", quote: "fortune", devices: "lsusb" };
      const PIPES = [["processes", "cpu", "sort -rn"], ["network", "downloads", "tee"], ["calendar", "events", "at"], ["cpu", "memory", "vmstat"], ["weather", "calendar", "cal"], ["downloads", "nowPlaying", "cat"], ["memory", "disk", "swap"], ["memory", "focus", "dnd"]];
      const font = (s) => `${s}px VT323, Menlo, Consolas, monospace`;
      ctx.textBaseline = "alphabetic";
      for (const [from, to, label] of PIPES) {
        const a = items.find((i) => i.kind === from), z = items.find((i) => i.kind === to);
        if (!a || !z) continue;
        const inset = 3;
        let points;
        if (maxX(a) + 12 < z.x || maxX(z) + 12 < a.x) {
          const forward = maxX(a) < z.x, s = { x: forward ? maxX(a) - inset : a.x + inset, y: midY(a) }, e = { x: forward ? z.x + inset : maxX(z) - inset, y: midY(z) }, mid = (s.x + e.x) / 2;
          points = [s, { x: mid, y: s.y }, { x: mid, y: e.y }, e];
        } else if (maxY(a) + 12 < z.y || maxY(z) + 12 < a.y) {
          const forward = maxY(a) < z.y, s = { x: midX(a), y: forward ? maxY(a) - inset : a.y + inset }, e = { x: midX(z), y: forward ? z.y + inset : maxY(z) - inset }, mid = (s.y + e.y) / 2;
          points = [s, { x: s.x, y: mid }, { x: e.x, y: mid }, e];
        } else continue;
        polyline(ctx, points);
        p.stroke(rgba(p.colors.phosphor, 0.75), 2, { dash: [7, 5] });
        ctx.setLineDash([]);
        const s = points[0], e = points[points.length - 1];
        p.rect(s.x - 4, s.y - 4, 8, 8, glass);
        ctx.strokeStyle = c; ctx.lineWidth = 1; ctx.strokeRect(s.x - 4, s.y - 4, 8, 8);
        p.rect(e.x - 5, e.y - 5, 10, 10, c);
        // The label sits on the longest run, and only where it clears every pane.
        let run = 0, longest = -1;
        points.slice(1).forEach((q, i) => { const l = dist(points[i], q); if (l > longest) { longest = l; run = i; } });
        const q0 = points[run], q1 = points[run + 1], vertical = q0.x === q1.x, text = `| ${label}`, width = text.length * 6.2, height = 15;
        const at = vertical ? { x: q0.x + 6, y: (q0.y + q1.y) / 2 } : { x: (q0.x + q1.x) / 2, y: q0.y - 3 };
        const area = vertical ? { x: at.x, y: at.y - height / 2, w: width, h: height } : { x: at.x - width / 2, y: at.y - height, w: width, h: height };
        if (!items.some((f) => f.x < maxX(area) && maxX(f) > area.x && f.y < maxY(area) && maxY(f) > area.y)) {
          ctx.font = font(15); ctx.fillStyle = c; ctx.textAlign = vertical ? "left" : "center";
          ctx.fillText(text, at.x, vertical ? at.y + 4 : at.y);
        }
      }
      p.sprite("banner", b.x + 2, b.y - 6);
      const bar = { x: b.x, y: maxY(b) + 10, w: b.w, h: 21 };
      p.shadowed(rgba(p.colors.phosphor, 0.6), 7, () => p.rect(bar.x, bar.y, bar.w, bar.h, c));
      ctx.font = font(17); ctx.textAlign = "left";
      p.rect(bar.x + 6, bar.y + 1, 62, bar.h - 2, glass);
      ctx.fillStyle = c; ctx.fillText("[0] tty1", bar.x + 11, bar.y + 15);
      ctx.fillStyle = glass;
      ctx.save(); ctx.beginPath(); ctx.rect(bar.x + 76, bar.y, bar.w - 82, bar.h); ctx.clip();
      ctx.fillText(items.map((f, i) => `${i + 1}:${NAMES[f.kind] || f.kind}`).join(" "), bar.x + 80, bar.y + 15);
      ctx.restore();
      ctx.font = font(16); ctx.fillStyle = rgba(p.colors.phosphor, 0.6);
      ["kernel: tty1 ready, phosphor warm", "widgetd: panes restored", "widgetd: listening"].forEach((line, i) => ctx.fillText(line, b.x, maxY(b) + 52 + i * 15));
    },

    pocketLCD(p, items) {
      const b = union(items);
      p.sprite("prompt", midX(b), maxY(b) + 16);
    },

    // The dark variants draw as their light ones do, in their own colours.
    einkDark: (p, items) => themes.eink(p, items, "einkDark"),
    brutalistDark: (p, items) => themes.brutalist(p, items, "brutalistDark"),
    risoDark: (p, items) => themes.riso(p, items, "risoDark"),
    softDark: (p, items) => themes.soft(p, items, "softDark"),

    mono(p, items) {
      const b = union(items), y = maxY(b) + 16;
      p.rect(b.x, y, b.w, 1, rgba(WHITE, 0.6));
      p.sprite("date", b.x, y + 8);
      p.ellipse(maxX(b) - 6, y + 9, 6, 6);
      p.fill(rgba(p.accent || [1, 0.26, 0.2]));
    },

    field(p, items, theme) {
      const orange = rgba(p.accent || (theme === "fieldDark" ? [1, 0.42, 0.12] : [1, 0.36, 0.08]));
      for (const f of items) {
        for (const c of [{ x: f.x, y: f.y }, { x: maxX(f), y: maxY(f) }]) {
          p.line({ x: c.x - 7, y: c.y }, { x: c.x + 7, y: c.y });
          p.stroke(orange, 1.2);
          p.line({ x: c.x, y: c.y - 7 }, { x: c.x, y: c.y + 7 });
          p.stroke(orange, 1.2);
        }
      }
    },

    // Night themes: light that links the panels.

    obsidian(p, items) {
      const points = snake(items).map(center), b = union(items), c = p.colors;
      const grad = c.gradient || [c.accent, c.accent2, c.accent3].filter(Boolean);
      if (points.length < 2 || grad.length < 2) return;
      const shading = p.linear({ x: b.x, y: b.y }, { x: maxX(b), y: maxY(b) }, grad.map((g) => rgba(g)));
      p.blurred(3, rgba(grad[1]), () => { smooth(p.ctx, points); p.stroke(shading, 2.5); });
      smooth(p.ctx, points);
      p.stroke(shading, 0.9);
      samples(points, 120).forEach((s, index) => index % 2 === 0 && p.dot(s, 2, "#fff", 6));
    },

    midnight(p, items) {
      const c = p.colors, ctx = p.ctx;
      const columns = [];
      for (const f of [...items].sort((a, z) => a.x - z.x)) {
        const column = columns[columns.length - 1];
        if (column && Math.abs(column[0].x - f.x) < 120) column.push(f); else columns.push([f]);
      }
      for (let index = 0; index < columns.length - 1; index++) {
        for (const source of columns[index]) {
          const target = columns[index + 1].reduce((best, f) => (Math.abs(f.y - source.y) < Math.abs(best.y - source.y) ? f : best));
          const start = { x: maxX(source) - 1, y: source.y + 19 }, end = { x: target.x + 1, y: target.y + 19 };
          const reach = Math.max((end.x - start.x) * 0.5, 30);
          const wire = () => {
            ctx.beginPath();
            ctx.moveTo(start.x, start.y);
            ctx.bezierCurveTo(start.x + reach, start.y, end.x - reach, end.y, end.x, end.y);
          };
          const shading = p.linear(start, end, [rgba(c.accent2), rgba(c.accent)]);
          p.blurred(4, rgba(c.accent2), () => { wire(); p.stroke(shading, 3.5); });
          wire();
          p.stroke(shading, 1.6, { cap: "round" });
        }
      }
    },

    pulse(p, items) {
      const circular = ["cpu", "memory", "disk", "battery", "downloads", "focus"];
      const rings = items.filter((i) => circular.includes(i.kind)).sort((a, z) => midX(a) - midX(z));
      if (rings.length < 2) return;
      const c = p.colors, ctx = p.ctx, first = rings[0], last = rings[rings.length - 1];
      const trace = () => {
        ctx.beginPath();
        ctx.moveTo(first.x - 70, midY(first));
        rings.forEach((ring, index) => {
          ctx.lineTo(midX(ring), midY(ring));
          const next = rings[index + 1];
          if (!next) return;
          const m = { x: (maxX(ring) + next.x) / 2, y: (midY(ring) + midY(next)) / 2 };
          for (const [dx, dy] of [[-12, 0], [-7, -6], [-3, 4], [1, -24], [6, 15], [11, 0]]) ctx.lineTo(m.x + dx, m.y + dy);
        });
        ctx.lineTo(maxX(last) + 70, midY(last));
      };
      // The trace takes each gauge's own ring colour as it passes through it.
      const ringColor = (kind) => (["memory", "battery"].includes(kind) ? c.accent2 : ["disk", "downloads"].includes(kind) ? c.accent3 : c.accent);
      const start = first.x - 70, span = Math.max(maxX(last) + 70 - start, 1);
      // The lead-outs fade in from nothing at either end, like a trace entering and leaving the screen.
      const firstColor = ringColor(first.kind), lastColor = ringColor(last.kind);
      const shading = p.linear({ x: start, y: 0 }, { x: start + span, y: 0 },
        [rgba(firstColor, 0), ...rings.map((ring) => rgba(ringColor(ring.kind))), rgba(lastColor, 0)],
        [0, ...rings.map((ring) => (midX(ring) - start) / span), 1]);
      p.blurred(4, rgba(c.accent2), () => { trace(); p.stroke(shading, 4); });
      trace();
      p.stroke(shading, 1.8, { cap: "round", join: "round" });
    },

    prism(p, items) {
      const b = inset(union(items), -80, -60), c = p.colors;
      const grad = c.gradient || [c.accent, c.accent2, c.accent3].filter(Boolean);
      if (grad.length < 2) return;
      const start = { x: b.x, y: b.y + b.h * 0.15 }, end = { x: maxX(b), y: maxY(b) - b.h * 0.1 };
      p.blurred(26, rgba(grad[1], 0.22), () => {
        p.line(start, end);
        p.stroke(p.linear(start, end, grad.map((g) => rgba(g, 0.22))), 90);
      });
      [-14, -5, 4, 13].forEach((offset, index) => {
        const color = grad[index];
        if (!color) return;
        p.shadowed(rgba(color), 4, () => {
          p.line({ x: start.x, y: start.y + offset }, { x: end.x, y: end.y + offset * 2.4 });
          p.stroke(rgba(color, 0.7), 1);
        });
      });
    },

    carbon(p, items) {
      const b = union(items), c = p.colors, ctx = p.ctx;
      const clock = items.find((i) => i.kind === "clock") || b;
      const cx = midX(clock), cy = midY(clock) + 30, radius = clock.w * 0.62;
      const from = 200, to = 340, rad = (d) => (d * Math.PI) / 180;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, rad(from), rad(to));
      p.stroke(rgba(WHITE, 0.25), 2);
      p.shadowed(rgba(c.accent), 5, () => {
        ctx.beginPath();
        ctx.arc(cx, cy, radius, rad(to - 25), rad(to));
        p.stroke(rgba(c.accent), 4);
      });
      for (let step = 0; step <= 28; step++) {
        const angle = rad(from + ((to - from) * step) / 28), major = step % 4 === 0;
        const inner = radius - (major ? 14 : 7);
        const hot = step / 28 > (to - 25 - from) / (to - from);
        p.line({ x: cx + Math.cos(angle) * inner, y: cy + Math.sin(angle) * inner }, { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius });
        p.stroke(hot ? rgba(c.accent) : rgba(WHITE, major ? 0.6 : 0.3), major ? 2 : 1);
      }
      const railY = Math.max(...items.map(maxY)) + 12;
      p.rect(b.x, railY, b.w - 60, 2.5, rgba(c.accent));
      p.rect(b.x, railY + 5, b.w - 90, 1, rgba(WHITE, 0.45));
      for (let i = 0; i < 3; i++) {
        const x = maxX(b) - 46 + i * 14;
        ctx.beginPath();
        ctx.moveTo(x, railY - 4);
        ctx.lineTo(x + 7, railY + 2);
        ctx.lineTo(x, railY + 8);
        p.stroke(rgba(c.accent, 1 - i * 0.25), 2.5);
      }
    },

    velvet(p, items) {
      const b = union(items), railY = b.y - 46, gold = p.accent || [0.92, 0.78, 0.5], dark = p.accent ? darker(p.accent, 0.42) : [0.55, 0.4, 0.2];
      p.rect(b.x - 30, railY - 3, b.w + 60, 6, p.linear({ x: 0, y: railY - 3 }, { x: 0, y: railY + 3 }, [rgba(gold, 0.95), rgba(dark)]));
      for (const f of items.filter((i) => i.y < b.y + 70)) {
        const hook = { x: midX(f), y: railY + 3 };
        p.line(hook, { x: f.x + f.w * 0.22, y: f.y + 6 });
        p.stroke(rgba(gold, 0.7), 0.8);
        p.line(hook, { x: maxX(f) - f.w * 0.22, y: f.y + 6 });
        p.stroke(rgba(gold, 0.7), 0.8);
        p.ellipse(hook.x - 4, hook.y - 2, 8, 8);
        p.fill(rgba(gold));
      }
    },

    // Stepping stones from stone to stone, with moss in the gaps between them.
    moss(p, items) {
      p.excludeWidgets(items, 12, 12);
      const frames = snake(items), ctx = p.ctx, moss = p.accent || [0.6, 0.76, 0.29];
      for (let i = 0; i < frames.length - 1; i++) {
        const a = center(frames[i]), b = center(frames[i + 1]), length = dist(a, b), count = Math.floor(length / 19);
        const random = seededUnit(i + 211), unit = random.unit;
        const nx = -(b.y - a.y) / Math.max(length, 1), ny = (b.x - a.x) / Math.max(length, 1);
        for (let k = 0; k <= Math.max(count, 1); k++) {
          const t = k / Math.max(count, 1), off = (unit() - 0.5) * 10;
          const c = { x: a.x + (b.x - a.x) * t + nx * off, y: a.y + (b.y - a.y) * t + ny * off };
          const w = 9 + unit() * 8, h = w * (0.6 + unit() * 0.25), r = { x: c.x - w / 2, y: c.y - h / 2, w, h };
          const stone = pebble(r, i * 50 + k, 2.4);
          ctx.save(); ctx.translate(1, 2); ctx.fillStyle = rgba(BLACK, 0.45); ctx.fill(stone); ctx.restore();
          const grey = 0.3 + unit() * 0.12;
          ctx.fillStyle = rgba([grey, grey, grey]); ctx.fill(stone);
          ctx.fillStyle = p.linear({ x: r.x, y: r.y }, { x: maxX(r), y: maxY(r) }, [rgba(WHITE, 0.25), rgba(BLACK, 0.35)]); ctx.fill(stone);
          if (unit() < 0.55) {
            for (let j = 0; j < 3; j++) {
              const rr = 2 + unit() * 3, q = { x: c.x + (unit() - 0.5) * w * 1.3, y: c.y + h * 0.4 + unit() * 3 };
              p.ellipse(q.x - rr, q.y - rr * 0.8, rr * 2, rr * 1.6);
              p.fill(rgba(moss, 0.85));
            }
          }
        }
      }
    },

    // A brushed line in the glaze's mark from piece to piece, loading, pressing and lifting.
    kiln(p, items, theme) {
      p.excludeWidgets(items, 8, 12);
      const frames = snake(items), mark = rgba(p.accent || (theme === "kilnDark" ? [0.88, 0.66, 0.32] : [0.64, 0.22, 0.12]), 0.55);
      for (let i = 0; i < frames.length - 1; i++) {
        const a = center(frames[i]), b = center(frames[i + 1]), bow = i % 2 === 0 ? 0.18 : -0.18;
        const control = { x: (a.x + b.x) / 2 - (b.y - a.y) * bow, y: (a.y + b.y) / 2 + (b.x - a.x) * bow };
        const at = (t) => ({ x: (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * control.x + t * t * b.x, y: (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * control.y + t * t * b.y });
        for (let k = 0; k < 60; k++) {
          const t0 = k / 60;
          p.line(at(t0), at((k + 1) / 60));
          p.stroke(mark, 0.8 + 3.2 * Math.sin(t0 * Math.PI) * (0.75 + 0.25 * Math.sin(t0 * 23)), { cap: "round" });
        }
      }
    },

    // Buses routed from chip to chip: three copper traces, the middle one lit, and a via on each.
    circuit(p, items) {
      p.excludeWidgets(items, 2, 12);
      const frames = snake(items), led = p.accent || [0.25, 0.95, 0.65], ctx = p.ctx;
      const copper = rgba([0.16, 0.55, 0.36]), gold = rgba([0.84, 0.69, 0.36]), round = { cap: "round", join: "round" };
      for (let i = 0; i < frames.length - 1; i++) {
        const a = frames[i], b = frames[i + 1], horizontal = Math.abs(midX(b) - midX(a)) > Math.abs(midY(b) - midY(a));
        for (let lane = -1; lane <= 1; lane++) {
          const o = lane * 9;
          let points;
          if (horizontal) {
            const start = { x: midX(b) > midX(a) ? maxX(a) - 4 : a.x + 4, y: midY(a) + o }, end = { x: midX(b) > midX(a) ? b.x + 4 : maxX(b) - 4, y: midY(b) + o };
            const mid = (start.x + end.x) / 2 + o * (end.y > start.y ? -1 : 1) * (end.x > start.x ? 1 : -1);
            const d = Math.min(Math.abs(end.y - start.y) / 2, 14) * (end.y > start.y ? 1 : -1), s = end.x > start.x ? 1 : -1;
            points = [start, { x: mid - Math.abs(d) * s, y: start.y }, { x: mid, y: start.y + d }, { x: mid, y: end.y - d }, { x: mid + Math.abs(d) * s, y: end.y }, end];
          } else {
            const start = { x: midX(a) + o, y: midY(b) > midY(a) ? maxY(a) - 4 : a.y + 4 }, end = { x: midX(b) + o, y: midY(b) > midY(a) ? b.y + 4 : maxY(b) - 4 };
            const mid = (start.y + end.y) / 2 + o * (end.x > start.x ? -1 : 1) * (end.y > start.y ? 1 : -1);
            const d = Math.min(Math.abs(end.x - start.x) / 2, 14) * (end.x > start.x ? 1 : -1), s = end.y > start.y ? 1 : -1;
            points = [start, { x: start.x, y: mid - Math.abs(d) * s }, { x: start.x + d, y: mid }, { x: end.x - d, y: mid }, { x: end.x, y: mid + Math.abs(d) * s }, end];
          }
          polyline(ctx, points);
          p.stroke(rgba(BLACK, 0.35), 5, round);
          p.stroke(copper, 3, round);
          if (lane === 0) p.shadowed(rgba(led), 4, () => p.stroke(rgba(led, 0.7), 1, round));
          const via = points[2];
          p.ellipse(via.x - 4, via.y - 4, 8, 8); p.fill(gold);
          p.ellipse(via.x - 1.6, via.y - 1.6, 3.2, 3.2); p.fill(rgba(BLACK, 0.85));
        }
      }
    },
  };
  themes.fieldDark = themes.field;
  themes.kilnDark = themes.kiln;

  /** The Mac app's SeededRandom (SplitMix64); `unit()` is `CGFloat(next() % 1000) / 1000`. */
  function seededUnit(seed) {
    const M = (1n << 64n) - 1n;
    let state = BigInt(seed) & M;
    return {
      unit() {
        state = (state + 0x9E3779B97F4A7C15n) & M;
        let z = state;
        z = ((z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n) & M;
        z = ((z ^ (z >> 27n)) * 0x94D049BB133111EBn) & M;
        return Number((z ^ (z >> 31n)) % 1000n) / 1000;
      },
    };
  }

  /** Moss's river stone in frame `r` (MossSkin.Pebble): a rounded oblong nudged by `seed`, as a Path2D. */
  function pebble(r, seed, squareness) {
    const random = seededUnit(seed + 5), count = 14, e = 2 / squareness, points = [];
    for (let k = 0; k < count; k++) {
      const a = (k / count) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), wobble = 1 - random.unit() * 0.045;
      points.push({ x: midX(r) + (r.w / 2) * wobble * (c < 0 ? -1 : 1) * Math.abs(c) ** e, y: midY(r) + (r.h / 2) * wobble * (s < 0 ? -1 : 1) * Math.abs(s) ** e });
    }
    const path = new Path2D();
    path.moveTo(points[0].x, points[0].y);
    for (let i = 0; i < count; i++) {
      const p0 = points[(i - 1 + count) % count], p1 = points[i], p2 = points[(i + 1) % count], p3 = points[(i + 2) % count];
      path.bezierCurveTo(p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6, p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6, p2.x, p2.y);
    }
    path.closePath();
    return path;
  }

  /** Midnight's dot grid, under its cards. */
  function dotGrid(p, items) {
    const area = inset(union(items), -48, -40), ctx = p.ctx;
    ctx.beginPath();
    for (let y = area.y; y <= maxY(area); y += 24) {
      for (let x = area.x; x <= maxX(area); x += 24) {
        ctx.moveTo(x + 0.9, y);
        ctx.arc(x, y, 0.9, 0, Math.PI * 2);
      }
    }
    p.fill(rgba([0.6, 0.7, 1], 0.13));
  }

  const night = ["obsidian", "midnight", "pulse", "prism", "carbon", "velvet"];
  // Themes whose ornament stays off translucent panels, and by how much: [inset, corner radius].
  const clipped = { neon: [4, 14], grove: [4, 14], aero: [4, 14], classic: [4, 14], overdrive: [4, 14], hifi: [4, 14],
                    groove: [4, 14], chalk: [4, 14], quest: [4, 14] };

  /**
   * Paints `theme`'s ornament for `items` ({kind, x, y, w, h} in canvas points) onto `ctx`,
   * which is already scaled to points; `k` is device pixels per point. `accent` ("#rrggbb") is the colour the
   * user picked for the theme, if any: every colour that is the theme's own accent follows it, as on the Mac.
   */
  function draw(ctx, k, theme, items, images, accent) {
    const spec = theme.ornament || {}, paint = themes[theme.id];
    if (!paint || !items.length) return;
    const picked = hexColor(accent), original = hexColor(theme.accent);
    const same = (c) => original && Array.isArray(c) && typeof c[0] === "number" && c.slice(0, 3).every((v, i) => Math.abs(v - original[i]) < 0.02);
    const changed = picked && !same(picked);
    const colors = changed ? Object.fromEntries(Object.entries(spec.colors || {}).map(([key, c]) => [key, same(c) ? [...picked.slice(0, 3), c[3] ?? 1] : c])) : spec.colors || {};
    const p = painter(ctx, k, colors, spec.sprites || {}, images);
    p.accent = changed ? picked : null;
    ctx.save();
    if (theme.id === "midnight") dotGrid(p, items);
    // Pulse's gauges are discs (inset 4 in their frames): cut them out as circles, so its trace stops at the rim.
    if (theme.id === "pulse") p.excludeWidgets(items, 5, 16, (item) => ["cpu", "memory", "disk", "battery", "downloads", "focus"].includes(item.kind) ? 4 : null);
    else if (night.includes(theme.id)) p.excludeWidgets(items, 5, 16);
    else if (clipped[theme.id]) p.excludeWidgets(items, ...clipped[theme.id]);
    paint(p, items, theme.id);
    ctx.restore();
  }

  /** Starts loading a theme's label images; `onload` runs as each arrives. */
  function load(theme, url, onload) {
    const images = {};
    for (const name of Object.keys(theme.ornament?.sprites || {})) {
      const image = new Image();
      image.onload = onload;
      image.src = url(name);
      images[name] = image;
    }
    return images;
  }

  return { draw, load };
})();
