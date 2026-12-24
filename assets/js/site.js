// WidgetThemes site: builds the hero desktop, theme gallery, widget wall and feature demos from
// assets/data/themes.json, which the app writes with --export-site.
(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const el = (tag, props = {}, children = []) => {
    const node = Object.assign(document.createElement(tag), props);
    for (const child of children) node.append(child);
    return node;
  };
  const { img, autoVariant, desktopSystem, themePicker, systemDark, reduceMotion, dissolve } = Playground;

  // MARK: Movement (the same two curves as site.css)

  const FADE = "cubic-bezier(0.4, 0, 0.3, 1)", SETTLE = "cubic-bezier(0.22, 0.8, 0.24, 1)";

  /** Runs a change that alters an element's height, and takes the page below there smoothly. */
  function glideHeight(node, change) {
    const from = node.offsetHeight;
    change();
    if (reduceMotion) return;
    for (const old of node.getAnimations()) if (old.id === "height") old.cancel();
    // Only as far as the window shows: what's further down can't be seen to move.
    const room = Math.max(0, innerHeight - node.getBoundingClientRect().top + 60);
    const a = Math.min(from, room), b = Math.min(node.offsetHeight, room);
    if (Math.abs(a - b) < 2) return;
    const glide = node.animate([{ height: `${a}px`, overflowY: "clip" }, { height: `${b}px`, overflowY: "clip" }], { duration: 560, easing: SETTLE });
    glide.id = "height";
  }

  /** Fades words out, changes them, and fades them in. */
  const rewrites = new WeakMap();
  async function rewrite(node, change) {
    if (reduceMotion) { change(); return; }
    const mine = {};
    rewrites.set(node, mine);
    await node.animate([{ opacity: getComputedStyle(node).opacity }, { opacity: 0 }], { duration: 170, easing: FADE, fill: "forwards" }).finished.catch(() => {});
    if (rewrites.get(node) !== mine) return;
    change();
    for (const animation of node.getAnimations()) animation.cancel();
    node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: FADE });
  }

  /** A picture that isn't here yet fades in when it arrives instead of popping in. */
  function develop(image) {
    if (reduceMotion || image.complete) return image;
    image.style.opacity = "0";
    const done = () => { image.style.opacity = ""; image.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 480, easing: FADE }); };
    image.addEventListener("load", done, { once: true });
    image.addEventListener("error", () => { image.style.opacity = ""; }, { once: true });
    return image;
  }

  installSection();
  sectionsMenu();
  barClock();

  /** The menu bar tells the time, as a desktop's does. */
  function barClock() {
    const clock = $("#bar-clock"), now = new Date();
    clock.dateTime = now.toISOString();
    clock.textContent = now.toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
    setTimeout(barClock, 60_050 - (now.getSeconds() * 1000 + now.getMilliseconds()));
  }

  fetch("assets/data/themes.json", { cache: "no-cache" })
    .then((response) => response.json())
    .then(start)
    .catch((error) => console.error("Couldn't load theme data", error));

  function start(data) {
    const catalog = Playground.catalog(data);
    const { byId, widgetInfo, families, lights } = catalog;
    const paired = Object.values(families).filter((f) => f.dark);

    for (const node of $$("[data-theme-count]")) node.textContent = lights.length;
    for (const node of $$("[data-pair-count]")) node.textContent = paired.length;
    $("#paired-families").textContent = paired.map((f) => f.title).join(", ");
    if (data.version) $("#version").textContent = data.version;

    const open = (family, mode = "auto", { instant = false } = {}) => {
      playground.load(families[family].light, mode);
      history.replaceState(null, "", LayoutShare.query({ theme: family, mode }) + "#playground");
      $("#pg-theme").focus({ preventScroll: true });
      $("#playground").scrollIntoView(instant ? { behavior: "instant" } : undefined);
    };
    hero(data, byId, lights, families, open);
    gallery(lights, families, data.categories || []);
    // The site wears whatever theme is on the desk being arranged.
    let desk = null;
    const playground = Playground.create(data, catalog, {
      start: "hifi", // the theme the hero opens on
      onChange: () => {
        const family = playground && byId[playground.current().skin].family;
        if (family && family !== desk) { desk = family; wearSite(families[family], byId); }
      },
    });
    desk = byId[playground.current().skin].family;
    widgetWall(byId, lights, families, widgetInfo);
    accentDemo(data.accentDemo);
    compareSlider(paired);
    lightbox(byId, families, open);
    for (const link of $$(".theme-index a")) {
      const family = families[link.getAttribute("href").split("/")[1]];
      if (!family) continue;
      const { accent, ground } = Dress.of(family.id, byId[family.light].accent);
      link.style.setProperty("--wear", accent);
      link.style.setProperty("--wear-ink", ground);
    }
    alignToAddress();
  }

  /** Dresses the header, hero, prices and footer in a theme's tones. */
  function wearSite(family, byId) {
    // Only what wears the tones is touched, so the browser has little to redraw as they glide.
    for (const node of $$(".hero, .licence, .footer")) Dress.wear(node, family.id, byId[family.light].accent, img(family.dark || family.light, "wallpaper.webp"));
    matchHeader();
  }
  /** The header wears whatever part of the page is passing beneath it. */
  function matchHeader(part = null) {
    matchHeader.beneath = part || matchHeader.beneath || $(".hero");
    const worn = matchHeader.beneath.style;
    for (const name of ["--ground", "--ground-ink", "--accent"]) $(".nav").style.setProperty(name, worn.getPropertyValue(name));
    $('meta[name="theme-color"]').content = worn.getPropertyValue("--ground");
  }
  const parts = $$(".hero, .wears, .footer"), touching = new Set();
  const passing = new IntersectionObserver((seen) => {
    for (const part of seen) touching[part.isIntersecting ? "add" : "delete"](part.target);
    // Where two parts meet behind the header, the one coming in is what's showing.
    const now = parts.findLast((part) => touching.has(part));
    if (now) matchHeader(now);
  }, { rootMargin: "-2% 0px -97% 0px" });
  for (const part of parts) passing.observe(part);

  function sectionsMenu() {
    const menu = $(".mobile-sections");
    for (const link of $$("a", menu)) link.addEventListener("click", () => { menu.open = false; });
    document.addEventListener("pointerdown", (event) => { if (!menu.contains(event.target)) menu.open = false; });
    menu.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && menu.open) { menu.open = false; $("summary", menu).focus(); }
    });
  }

  // The browser jumps to the address's section before the gallery above it is built, so that
  // jump lands short. Go there properly now, and again if late fonts move things, unless the
  // visitor has already started scrolling or is returning to a place the browser remembers.
  function alignToAddress() {
    const target = document.getElementById(location.hash.slice(1));
    const arrival = performance.getEntriesByType("navigation")[0]?.type;
    if (!target || arrival === "reload" || arrival === "back_forward") return;
    let moved = false;
    const stop = () => { moved = true; };
    for (const type of ["wheel", "touchmove", "keydown", "mousedown"]) window.addEventListener(type, stop, { once: true, passive: true });
    const align = () => { if (!moved) target.scrollIntoView({ behavior: "instant" }); };
    align();
    document.fonts?.ready.then(align);
    if (document.readyState !== "complete") window.addEventListener("load", align, { once: true });
  }

  // Every theme by the brightness of its (dark, where it has one) wallpaper. Themes this list
  // doesn't know yet go at the end.
  const NIGHT_TO_DAY = [
    "paper", "eclipse", "darkroom", "crt", "stillwater", "pulse", "velvet", "obsidian", "stainedGlass", "atelier",
    "maison", "alloy", "orbit", "midnight", "monsoon", "kiln", "grove", "bento", "abyss", "moonstone", "lantern", "patchbay",
    "dune", "halo", "field", "carbon", "eink", "scholar", "marble", "basalt", "lumen", "neon", "apollo", "moss",
    "tone", "haze", "soft", "brutalist", "prism", "circuit", "botanical", "overdrive", "glass", "blueprint", "polar", "chalk",
    "riso", "hifi", "cyanotype", "groove", "classic", "cork", "pocketLCD", "quest", "cockpit", "aero",
    "bricks", "kyoto", "comic", "atlas", "bauhaus", "swiss", "atomic", "saltFlat",
  ];
  // The page is dark, so a theme with both looks shows its dark one.
  const shownIn = (family) => family.dark || family.light;
  const lookOf = (family) => (family.dark ? "dark" : "auto");

  // MARK: Hero: a real desktop that changes theme

  // Every theme, along the strip under the desktop: a mixed handful first, then the rest. Both runs
  // go from the darkest wallpapers to the brightest, so the show never flashes from one to the next.
  const OPENING = ["hifi", "stillwater", "kiln", "crt", "marble", "obsidian", "overdrive", "cork", "kyoto", "aero"];
  const RAIL = [...OPENING, ...NIGHT_TO_DAY.filter((id) => !OPENING.includes(id))];

  function hero(data, byId, lights, families, open) {
    const section = $("#hero"), stage = $("#hero-stage"), rail = $("#hero-rail"), dock = $("#hero-dock"), play = $("#hero-play");
    const caption = [$("#hero-theme"), $("#hero-tagline")];
    const order = [...RAIL.filter((id) => families[id]), ...lights.map((t) => t.family).filter((id) => !RAIL.includes(id))];
    const DWELL = 7000, pad = data.pad || 0;
    let desk = null;
    let current = null, run = 0, timer = 0, remaining = DWELL, began = 0;
    // The show plays until the visitor picks a theme, moves a widget, runs along the strip or
    // presses pause. It holds while the pointer or focus is on it, and while it's off screen.
    let playing = !reduceMotion, visible = true, over = false;

    const variant = (family) => byId[shownIn(families[family])];
    const look = (family) => lookOf(families[family]);

    /** A theme's widgets as they sit on its desktop: a layer of its own, with what's needed to rearrange it. */
    function build(theme) {
      const node = el("div", { className: "hero-canvas" });
      node.setAttribute("role", "img");
      node.setAttribute("aria-label", `The ${theme.familyTitle} theme on a desktop`);
      const still = el("img", { className: "hero-ornament", src: img(theme.id, "ornament.webp"), alt: "" });
      node.append(still);
      const made = { theme, node, still, live: null, items: [], scale: 1, x: 0, y: 0 };
      for (const frame of theme.layout) {
        const p = pad * (frame.w / theme.sizes[frame.kind].w);
        const widget = el("div", { className: "hw" }, [el("img", { src: img(theme.id, `widgets/${frame.kind}.webp`), alt: "", draggable: false })]);
        widget.style.cssText = `left:${frame.x - p}px;top:${frame.y - p}px;width:${frame.w + 2 * p}px;height:${frame.h + 2 * p}px;--p:${p}px`;
        const item = { ...frame, node: widget, p };
        made.items.push(item);
        hold(item, made);
        node.append(widget);
      }
      // The label pictures the decoration uses, ready before anything is picked up.
      made.sprites = Ornament.load(theme, (name) => img(theme.id, `sprites/${name}.webp`), () => { if (made.live) decorate(made); });
      return made;
    }

    /** Fits the theme's layout to the stage with air around it. Phones see it larger, cropped at the sides. */
    function fit(made) {
      const frames = made.theme.layout;
      const left = Math.min(...frames.map((f) => f.x)), top = Math.min(...frames.map((f) => f.y));
      const right = Math.max(...frames.map((f) => f.x + f.w)), bottom = Math.max(...frames.map((f) => f.y + f.h));
      const width = stage.clientWidth, height = stage.clientHeight;
      const byHeight = height / (bottom - top + 170), byWidth = width / (right - left + 160);
      made.scale = Math.min(byHeight, width < 700 ? byWidth * 1.4 : byWidth, 1.15);
      made.x = width / 2 - ((left + right) / 2) * made.scale;
      made.y = height / 2 - ((top + bottom) / 2) * made.scale;
      made.node.style.transform = `translate(${made.x}px, ${made.y}px) scale(${made.scale})`;
      if (made.live) decorate(made);
    }

    /** Draws the cables, traces and labels around where the widgets are now, as the playground does. */
    function decorate(made) {
      const ratio = window.devicePixelRatio || 1, { scale, x, y } = made;
      const first = !made.live;
      if (first) made.live = el("canvas", { className: "hero-ornament" });
      const live = made.live, pen = live.getContext("2d");
      const width = Math.round(stage.clientWidth * ratio), height = Math.round(stage.clientHeight * ratio);
      if (live.width !== width || live.height !== height) Object.assign(live, { width, height });
      // It covers the whole stage, so cables reach widgets dragged beyond the theme's own desktop.
      live.style.cssText = `left:${-x / scale}px;top:${-y / scale}px;width:${stage.clientWidth / scale}px;height:${stage.clientHeight / scale}px`;
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.clearRect(0, 0, width, height);
      pen.setTransform(scale * ratio, 0, 0, scale * ratio, x * ratio, y * ratio);
      Ornament.draw(pen, scale * ratio, made.theme, made.items, made.sprites, null);
      // The app's own picture steps aside only once the drawing is there to replace it.
      if (first) { made.still.after(live); made.still.hidden = true; }
    }

    /** Lets a mouse pick a widget up and put it down anywhere, with the decoration following. */
    function hold(item, made) {
      const widget = item.node;
      widget.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || event.pointerType === "touch") return;
        event.preventDefault();
        const from = { x: item.x, y: item.y };
        let at = event, frame = 0;
        widget.classList.add("held");
        for (const other of made.items) other.node.style.zIndex = other === item ? "2" : "1";
        // The widget and what's tied to it are drawn together, once a frame.
        const draw = () => {
          frame = 0;
          item.x = from.x + (at.clientX - event.clientX) / made.scale;
          item.y = from.y + (at.clientY - event.clientY) / made.scale;
          widget.style.left = `${item.x - item.p}px`;
          widget.style.top = `${item.y - item.p}px`;
          decorate(made);
        };
        const move = (e) => {
          at = e;
          setPlaying(false);
          if (!frame) frame = requestAnimationFrame(draw);
        };
        const drop = () => {
          if (frame) { cancelAnimationFrame(frame); draw(); }
          widget.classList.remove("held");
          for (const [type, handler] of [["pointermove", move], ["pointerup", drop], ["pointercancel", drop]]) window.removeEventListener(type, handler);
        };
        for (const [type, handler] of [["pointermove", move], ["pointerup", drop], ["pointercancel", drop]]) window.addEventListener(type, handler);
      });
    }

    const loaded = (images) => Promise.race([
      Promise.all(images.map((image) => image.decode().catch(() => {}))),
      new Promise((resolve) => setTimeout(resolve, 4000)),
    ]);

    /** Names the theme: the old words fade out and the new ones fade in, in the space both share. */
    async function name(theme, mine, first) {
      const write = () => {
        caption[0].textContent = theme.familyTitle;
        caption[1].textContent = theme.tagline;
        $("#hero-try").href = `${LayoutShare.query({ theme: theme.family, mode: look(theme.family) })}#playground`;
        $("#hero-page").href = `themes/${theme.family}/`;
      };
      if (first || reduceMotion) { write(); return; }
      await Promise.all(caption.map((node) => node.animate([{ opacity: getComputedStyle(node).opacity }, { opacity: 0 }], { duration: 260, easing: FADE, fill: "forwards" }).finished.catch(() => {})));
      if (mine !== run) return;
      write();
      for (const node of caption) {
        for (const animation of node.getAnimations()) animation.cancel();
        node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 620, easing: FADE });
      }
    }

    async function show(family, first = false) {
      const mine = ++run, theme = variant(family);
      clearTimeout(timer);
      current = family;
      mark(family, first);
      const next = build(theme);
      const paper = first ? null : el("img", { src: img(theme.id, "wallpaper.webp"), alt: "", decoding: "sync" });
      // Everything arrives together once its pictures are ready; until then the last theme stays put.
      await loaded([...(paper ? [paper] : []), ...$$("img", next.node)]);
      if (mine !== run) return;
      name(theme, mine, first);
      if (visible) wearSite(families[family], byId);

      const old = desk;
      desk = next;
      fit(next);
      $("#hero-canvas").removeAttribute("id");
      next.node.id = "hero-canvas";
      stage.append(next.node);
      const retire = () => { for (const node of $$(".hero-canvas", stage)) if (node === old?.node || !node.childElementCount) node.remove(); };
      if (first || reduceMotion) retire();
      else old.node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 460, easing: FADE, fill: "forwards" }).finished.then(retire, retire);
      if (paper) {
        const wall = el("div", { className: "hero-wall" }, [paper]);
        section.insertBefore(wall, stage);
        // Only what's behind this one has finished; a newer one may already be on its way in.
        const covered = () => { while (wall.previousElementSibling?.classList.contains("hero-wall")) wall.previousElementSibling.remove(); };
        if (reduceMotion) covered();
        else {
          wall.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1200, easing: FADE }).finished.then(covered, covered);
          paper.animate([{ transform: "scale(1.04)" }, { transform: "none" }], { duration: 2000, easing: SETTLE });
        }
      }
      enter(next, first ? 80 : 320);
      remaining = DWELL;
      schedule();
      // Have the next one ready before its turn.
      if (playing) prepare(order[(order.indexOf(family) + 1) % order.length]);
    }

    /** The widgets surface one after another, each rising the last few points into place. */
    function enter(made, delay) {
      if (reduceMotion) return;
      made.still.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, delay: delay + 260, easing: FADE, fill: "backwards" });
      made.items.forEach((item, i) => item.node.animate(
        [{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }],
        { duration: 820, delay: delay + i * 30, easing: SETTLE, fill: "backwards" }));
    }

    const prepared = new Set();
    function prepare(family) {
      if (!family || prepared.has(family)) return;
      prepared.add(family);
      const theme = variant(family);
      for (const file of ["wallpaper.webp", "ornament.webp", ...theme.layout.map((f) => `widgets/${f.kind}.webp`)]) new Image().src = img(theme.id, file);
    }

    const holding = () => over || !visible || document.hidden;
    function schedule() {
      clearTimeout(timer);
      section.classList.toggle("playing", playing);
      if (!playing || holding()) return;
      began = performance.now();
      timer = setTimeout(() => show(order[(order.indexOf(current) + 1) % order.length]), remaining);
    }
    /** Something that holds the show changed; the time already spent on this theme counts. */
    function update(change) {
      const was = holding();
      change();
      if (playing && !was && holding()) remaining = Math.max(1200, remaining - (performance.now() - began));
      if (was !== holding()) schedule();
    }
    function setPlaying(value) {
      if (value === playing) return;
      playing = value;
      remaining = DWELL;
      play.setAttribute("aria-label", playing ? "Pause the theme show" : "Play the theme show");
      schedule();
    }

    // MARK: The strip of themes

    const tile = (family) => $(`[data-theme="${family}"]`, dock);
    const back = $("#hero-back"), on = $("#hero-on");

    /** Marks the chosen theme and brings it to the middle of the strip. */
    function mark(family, first) {
      for (const button of dock.children) {
        const chosen = button.dataset.theme === family;
        button.setAttribute("aria-pressed", String(chosen));
        button.tabIndex = chosen ? 0 : -1;
      }
      centre(tile(family), first);
    }
    function centre(button, instant = false) {
      dock.scrollTo({ left: button.offsetLeft - dock.offsetLeft - dock.clientWidth / 2 + button.offsetWidth / 2, behavior: instant || reduceMotion ? "instant" : "smooth" });
    }
    /** Fades the strip's edges, and rests its arrows, according to what's beyond them. */
    function edges() {
      const left = dock.scrollLeft > 4, right = dock.scrollLeft < dock.scrollWidth - dock.clientWidth - 4;
      dock.classList.toggle("more-left", left);
      dock.classList.toggle("more-right", right);
      back.setAttribute("aria-disabled", String(!left));
      on.setAttribute("aria-disabled", String(!right));
    }
    for (const family of order) {
      const theme = byId[families[family].light];
      const button = el("button", { type: "button", title: theme.familyTitle, tabIndex: -1 }, [el("img", { src: img(theme.id, "chip.webp"), alt: "", loading: "lazy", width: 288, height: 121, draggable: false })]);
      button.dataset.theme = family;
      button.setAttribute("aria-label", theme.familyTitle);
      button.setAttribute("aria-pressed", "false");
      button.addEventListener("click", () => { setPlaying(false); if (family !== current) show(family); });
      button.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse") prepare(family); });
      dock.append(button);
    }
    for (const [button, by] of [[back, -1], [on, 1]]) {
      button.addEventListener("click", () => {
        setPlaying(false);
        dock.scrollBy({ left: by * dock.clientWidth * 0.8, behavior: reduceMotion ? "instant" : "smooth" });
      });
    }
    // One Tab stop; the arrow keys run along it and Return chooses.
    dock.addEventListener("keydown", (event) => {
      const at = [...dock.children].indexOf(document.activeElement), last = dock.children.length - 1;
      const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: last, PageUp: at - 6, PageDown: at + 6 }[event.key];
      if (at < 0 || to === undefined) return;
      event.preventDefault();
      setPlaying(false);
      const next = dock.children[Math.max(0, Math.min(last, to))];
      for (const button of dock.children) button.tabIndex = button === next ? 0 : -1;
      next.focus({ preventScroll: true });
      centre(next);
    });
    // Running along the strip by hand stops the show, so it isn't pulled out from under anyone.
    dock.addEventListener("wheel", (event) => { if (Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.shiftKey) setPlaying(false); }, { passive: true });
    dock.addEventListener("touchmove", () => setPlaying(false), { passive: true });
    dock.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.pointerType !== "mouse") return;
      const start = dock.scrollLeft, from = event.clientX;
      let lastX = from, lastTime = event.timeStamp, speed = 0, dragging = false;
      const move = (e) => {
        if (!dragging && Math.abs(e.clientX - from) < 6) return;
        if (!dragging) { dragging = true; setPlaying(false); dock.classList.add("dragging"); }
        dock.scrollTo({ left: start - (e.clientX - from), behavior: "instant" });
        speed = 0.7 * speed + 0.3 * ((e.clientX - lastX) / Math.max(1, e.timeStamp - lastTime));
        lastX = e.clientX; lastTime = e.timeStamp;
      };
      const drop = (e) => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", drop);
        window.removeEventListener("pointercancel", drop);
        if (!dragging) return;
        dock.classList.remove("dragging");
        // It runs on a little, as something with weight would, and the release isn't a choice.
        if (!reduceMotion && e.timeStamp - lastTime < 80 && Math.abs(speed) > 0.2) dock.scrollBy({ left: -speed * 260, behavior: "smooth" });
        const ignore = (click) => { click.stopPropagation(); click.preventDefault(); };
        dock.addEventListener("click", ignore, { capture: true, once: true });
        setTimeout(() => dock.removeEventListener("click", ignore, true), 0);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", drop);
      window.addEventListener("pointercancel", drop);
    });
    dock.addEventListener("scroll", edges, { passive: true });
    new ResizeObserver(() => { edges(); if (current) centre(tile(current), true); }).observe(dock);

    play.setAttribute("aria-label", playing ? "Pause the theme show" : "Play the theme show");
    play.addEventListener("click", () => setPlaying(!playing));
    $("#hero-try").addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      setPlaying(false);
      open(current, look(current));
    });
    for (const area of [stage, rail]) {
      area.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse") update(() => { over = true; }); });
      area.addEventListener("pointerleave", () => update(() => { over = false; }));
      area.addEventListener("focusin", (event) => { if (event.target.matches(":focus-visible") && event.target !== play) update(() => { over = true; }); });
      area.addEventListener("focusout", () => update(() => { over = false; }));
    }
    document.addEventListener("visibilitychange", schedule);
    new IntersectionObserver(([entry]) => update(() => {
      const again = !visible && entry.isIntersecting;
      visible = entry.isIntersecting;
      if (again) wearSite(families[current], byId);
    }), { threshold: 0.15 }).observe(section);
    new ResizeObserver(() => { if (desk) fit(desk); }).observe(stage);
    show(order[0], true);
  }

  // MARK: Theme gallery with filters

  const localThemes = {
    get(key) {
      try {
        const value = JSON.parse(localStorage.getItem("wt." + key) || "[]");
        return Array.isArray(value) ? value.filter((v) => typeof v === "string" && v.length < 50).slice(0, 40) : [];
      } catch { return []; }
    },
    set(key, value) { try { localStorage.setItem("wt." + key, JSON.stringify(value.slice(0, 40))); } catch { /* Storage may be disabled. */ } },
  };

  const STAR = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2l2.4 5.1 5.6.7-4.1 3.9 1 5.5L10 14.5l-4.9 2.7 1-5.5L2 7.8l5.6-.7z"/></svg>';

  function gallery(lights, families, categories = []) {
    // Hung from night to day.
    const place = (theme) => (NIGHT_TO_DAY.includes(theme.family) ? NIGHT_TO_DAY.indexOf(theme.family) : NIGHT_TO_DAY.length);
    lights = [...lights].sort((a, b) => place(a) - place(b));
    const categoryNames = Object.fromEntries(categories.map((c) => [c.id, c.title]));
    const grid = $("#theme-grid"), search = $("#theme-search"), more = $("#theme-show-all"), results = $("#theme-results");
    const mobile = matchMedia("(max-width: 600px)");
    const filters = $$("[data-filter]");
    let filter = "all", expanded = false;

    const inFilter = (theme, name) => {
      if (name === "favourites") return localThemes.get("favourites").includes(theme.family);
      if (name === "recent") return localThemes.get("recent").includes(theme.family);
      const cats = theme.categories || [theme.group];
      return name === "all" || cats.includes(name) || (name === "light" && (theme.light || Boolean(families[theme.family].dark)));
    };

    // Each theme's place in the gallery is made once and kept, so filtering moves it rather than
    // making it again.
    const entries = new Map();
    function entry(theme) {
      if (entries.has(theme.family)) return entries.get(theme.family);
      const family = families[theme.family], shown = shownIn(family);
      const clock = el("img", { alt: "", loading: "lazy", width: 720, height: 450 });
      clock.src = img(shown, "widgets/clock.webp");
      const shot = el("div", { className: "shot" }, [develop(clock)]);
      hang(shot, img(shown, "wallpaper-small.webp"));
      const card = el("button", { className: "theme-card", type: "button" }, [
        shot,
        el("div", { className: "meta" }, [
          el("div", { className: "title" }, [theme.familyTitle, ...(family.dark ? [el("span", { className: "modes", textContent: "Light and dark" })] : [])]),
          el("div", { className: "tagline", textContent: theme.tagline }),
        ]),
      ]);
      card.dataset.theme = family.id;
      card.style.setProperty("--wear", Dress.of(family.id, theme.accent).accent);
      card.setAttribute("aria-label", `${theme.familyTitle}: ${theme.tagline}. Sample data preview`);
      // The whole desktop loads the first time a pointer comes by, and shows once it's here.
      card.addEventListener("pointerenter", async (event) => {
        if (event.pointerType !== "mouse" || $(".peek", shot)) return;
        const peek = el("img", { className: "peek", src: img(shown, "preset-small.webp"), alt: "" });
        shot.append(peek);
        await peek.decode().then(() => peek.classList.add("ready"), () => peek.remove());
      });

      const favourite = el("button", { className: "favourite", type: "button", innerHTML: STAR });
      favourite.setAttribute("aria-label", `Favourite ${family.title}`);
      favourite.dataset.favourite = family.id;
      favourite.addEventListener("click", () => {
        const ids = localThemes.get("favourites");
        localThemes.set("favourites", ids.includes(family.id) ? ids.filter((id) => id !== family.id) : [...ids, family.id]);
        render();
      });
      const node = el("article", { className: "theme-entry" }, [card, favourite]);
      node.dataset.family = family.id;
      entries.set(theme.family, node);
      return node;
    }
    /** Puts the wallpaper up when the tile comes near the window. */
    function hang(shot, url) {
      new IntersectionObserver(([seen], observer) => {
        if (!seen.isIntersecting) return;
        observer.disconnect();
        shot.style.backgroundImage = `url("${url}")`;
      }, { rootMargin: "400px" }).observe(shot);
    }
    function star(node, on) {
      const button = $(".favourite", node);
      button.setAttribute("aria-pressed", String(on));
      button.title = on ? "Remove from favourites" : "Add to favourites";
    }

    let arranging = 0;
    /** Puts these entries in the grid: ones that go fade out, ones that stay glide over, new ones fade in. */
    async function arrange(next) {
      const mine = ++arranging, now = [...grid.children];
      if (now.length === next.length && now.every((node, i) => node === next[i])) return;
      const near = (box) => box.bottom > -80 && box.top < innerHeight + 80 && box.width;
      const place = () => {
        const focused = grid.contains(document.activeElement) ? document.activeElement : null;
        const staying = new Set(next);
        for (const node of now) if (!staying.has(node)) node.remove();
        // Entries already in the right place aren't lifted out, so nothing about them restarts.
        next.forEach((node, i) => { if (grid.children[i] !== node) grid.insertBefore(node, grid.children[i] || null); });
        if (focused && document.activeElement !== focused) (focused.isConnected ? focused : $(`[data-filter="${filter}"]`)).focus({ preventScroll: true });
      };
      if (reduceMotion || !now.length || !near(grid.getBoundingClientRect())) { place(); return; }
      const wanted = new Set(next);
      await Promise.all(now.filter((node) => !wanted.has(node) && near(node.getBoundingClientRect()))
        .map((node) => node.animate([{ opacity: getComputedStyle(node).opacity }, { opacity: 0 }], { duration: 200, easing: FADE, fill: "forwards" }).finished.catch(() => {})));
      if (mine !== arranging) return;
      const before = new Map(now.map((node) => [node, node.getBoundingClientRect()]));
      const faded = new Map(now.map((node) => [node, Number(getComputedStyle(node).opacity)]));
      for (const node of [...now, ...next]) for (const animation of node.getAnimations()) animation.cancel();
      glideHeight(grid, place);
      for (const node of next) {
        const from = before.get(node), to = node.getBoundingClientRect();
        if (!near(to) && !(from && near(from))) continue;
        const x = from ? from.left - to.left : 0, y = from ? from.top - to.top : 0;
        if (from && faded.get(node) > 0.98 && Math.hypot(x, y) < innerHeight * 0.9) {
          if (x || y) node.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], { duration: 620, easing: SETTLE });
        } else node.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 560, easing: SETTLE });
      }
    }

    function render() {
      const favourites = localThemes.get("favourites"), recent = localThemes.get("recent");
      const query = search.value.trim().toLowerCase().slice(0, 80);
      const matches = lights.filter((t) => {
        const cats = (t.categories || [t.group]).map((c) => `${c} ${categoryNames[c] || ""}`).join(" ");
        return inFilter(t, filter) && `${t.familyTitle} ${t.tagline} ${cats}`.toLowerCase().includes(query);
      });
      if (filter === "recent") matches.sort((a, b) => recent.indexOf(a.family) - recent.indexOf(b.family));
      const compact = mobile.matches && !expanded && filter === "all" && !query;
      const next = (compact ? matches.slice(0, 6) : matches).map(entry);
      for (const [id, node] of entries) star(node, favourites.includes(id));
      arrange(next);
      more.hidden = !compact || matches.length <= 6;
      more.textContent = `Show all ${lights.length} themes`;
      more.setAttribute("aria-expanded", String(expanded));
      clear.hidden = !recent.length;
      for (const chip of filters) {
        const count = chip.querySelector(".n") || chip.appendChild(el("span", { className: "n" }));
        count.textContent = lights.filter((t) => inFilter(t, chip.dataset.filter)).length;
      }
      const empty = filter === "favourites" && !query ? "No favourites yet. Press the star beside a theme to keep it here."
        : filter === "recent" && !query ? "Nothing here yet. Themes you open will show up here."
          : "No themes match. Try another search or category.";
      results.textContent = matches.length ? `${matches.length} ${matches.length === 1 ? "theme" : "themes"}${compact ? ", showing the first 6" : ""}` : empty;
    }

    for (const chip of filters) {
      chip.addEventListener("click", () => {
        filter = chip.dataset.filter;
        for (const other of filters) {
          other.classList.toggle("active", other === chip);
          other.setAttribute("aria-pressed", String(other === chip));
        }
        render();
      });
    }
    const clear = el("button", { className: "chip", type: "button", id: "theme-clear", textContent: "Clear history" });
    clear.addEventListener("click", () => {
      localThemes.set("recent", []);
      render();
      $('[data-filter="recent"]').focus({ preventScroll: true });
    });
    more.after(clear);
    search.addEventListener("input", render);
    more.addEventListener("click", () => { expanded = true; render(); $$(".theme-card", grid)[6]?.focus({ preventScroll: true }); });
    mobile.addEventListener("change", render);
    document.addEventListener("theme-opened", () => {
      if (filter === "recent") render();
      else {
        clear.hidden = false;
        $('[data-filter="recent"] .n').textContent = localThemes.get("recent").length;
      }
    });
    render();
  }

  // MARK: Lightbox

  function lightbox(byId, families, open) {
    const box = $("#lightbox"), modes = $("#lightbox-mode"), image = $("#lightbox-image");
    const words = $(".lightbox-name", box);
    let origin = null, inerted = [], family = null, mode = "auto", series = [];
    image.decoding = "sync";

    const close = () => {
      box.hidden = true;
      document.body.style.overflow = "";
      for (const [node, old] of inerted) node.inert = old;
      inerted = [];
      if (origin?.isConnected) origin.focus({ preventScroll: true });
      else ($(`#theme-grid .theme-card[data-theme="${family?.id}"]`) || $("#theme-search")).focus({ preventScroll: true });
    };
    let wanted = "";
    /** Shows a preview, fading from the last one once it's ready. From the gallery it starts as the picture pressed. */
    const picture = async (url, tile) => {
      wanted = url;
      if (tile) image.src = tile;
      const ready = new Image();
      ready.src = url;
      await ready.decode().catch(() => {});
      if (wanted !== url) return;
      if (tile) image.src = url; else dissolve(image, () => { image.src = url; });
    };
    const show = (tile) => {
      const id = !family.dark ? family.light : mode === "auto" ? autoVariant(family) : family[mode];
      const theme = byId[id];
      picture(img(id, "preset.webp"), tile);
      image.alt = `The ${family.title} theme${family.dark ? ` (${theme.light ? "light" : "dark"})` : ""} on a desktop`;
      $("#lightbox-try").href = LayoutShare.query({ theme: family.id, mode }) + "#playground";
      $("#lightbox-page").href = `themes/${family.id}/${mode === "auto" ? "" : `?mode=${mode}`}`;
      for (const button of $$("button", modes)) button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
    };
    /** Puts a theme in the lightbox and remembers it was looked at. */
    const view = (next, tile) => {
      family = next;
      mode = lookOf(next);
      localThemes.set("recent", [family.id, ...localThemes.get("recent").filter((id) => id !== family.id)]);
      document.dispatchEvent(new Event("theme-opened"));
      const theme = byId[family.light];
      Dress.wear(box, family.id, theme.accent, img(family.dark || family.light, "wallpaper.webp"));
      const write = () => {
        $("#lightbox-title").textContent = next.title;
        $("#lightbox-tagline").textContent = `${theme.tagline}. Shown with sample data.`;
      };
      if (tile) write(); else rewrite(words, write);
      // A theme with one look has no switch, so focus on it moves on rather than being lost.
      if (!family.dark && modes.contains(document.activeElement)) $(".lightbox-close", box).focus();
      modes.hidden = !family.dark;
      show(tile);
    };
    const step = (by) => {
      const at = series.indexOf(family.id);
      view(families[series[(at + by + series.length) % series.length]]);
      origin = $(`#theme-grid .theme-card[data-theme="${family.id}"]`) || origin;
    };

    $("#lightbox-try").addEventListener("click", (event) => {
      event.preventDefault();
      // The page moves underneath while the lightbox still covers it, then the lightbox fades.
      close();
      open(family.id, mode, { instant: true });
    });
    modes.addEventListener("click", (event) => {
      const button = event.target.closest("button");
      if (button) { mode = button.dataset.mode; show(); }
    });
    systemDark.addEventListener("change", () => { if (family && !box.hidden) show(); });
    $("#lightbox-prev").addEventListener("click", () => step(-1));
    $("#lightbox-next").addEventListener("click", () => step(1));
    $("#theme-grid").addEventListener("click", (event) => {
      const card = event.target.closest(".theme-card");
      if (!card) return;
      origin = card;
      // Previous and next walk through what the gallery was showing.
      series = $$("#theme-grid .theme-card").map((node) => node.dataset.theme);
      const from = $(".shot", card).getBoundingClientRect(), chosen = families[card.dataset.theme];
      view(chosen, img(shownIn(chosen), "preset-small.webp"));
      $("#lightbox-prev").hidden = $("#lightbox-next").hidden = series.length < 2;
      box.hidden = false;
      box.scrollTop = 0;
      // The picture grows out of the one that was pressed.
      if (!reduceMotion) {
        const to = image.getBoundingClientRect();
        for (const animation of image.getAnimations()) animation.cancel();
        image.animate([{ transformOrigin: "0 0", transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})` }, { transformOrigin: "0 0", transform: "none" }], { duration: 620, easing: SETTLE });
      }
      document.body.style.overflow = "hidden";
      inerted = [...document.body.children].filter((node) => node !== box && node.tagName !== "SCRIPT").map((node) => [node, node.inert]);
      for (const [node] of inerted) node.inert = true;
      $(".lightbox-close", box).focus();
    });
    box.addEventListener("click", (event) => {
      if (event.target === box || event.target.closest(".lightbox-close")) close();
    });
    box.addEventListener("keydown", (event) => {
      if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && series.length > 1) { step(event.key === "ArrowLeft" ? -1 : 1); return; }
      if (event.key !== "Tab") return;
      const controls = $$("button,a[href]", box).filter((node) => !node.closest("[hidden]"));
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
    document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !box.hidden) { event.preventDefault(); close(); } });
  }

  // MARK: Widget wall

  // Widget images are drawn with this much space around them, for their shadows.
  const WIDGET_MARGIN = 48;

  function widgetWall(byId, lights, families, widgetInfo) {
    const select = $("#wg-theme"), grid = $("#widget-grid"), strip = $("#across-strip");
    let kind = "clock";
    for (const t of lights) select.append(el("option", { value: t.id, textContent: t.familyTitle }));

    /** The chosen widget as every theme draws it, each on its own wallpaper. */
    function renderAcross() {
      $("#across-title").textContent = `${widgetInfo[kind]?.title || kind} in every theme`;
      dissolve(strip, () => strip.replaceChildren(...lights.map((light) => {
        const theme = byId[shownIn(families[light.family])], size = theme.sizes[kind];
        if (!size) return "";
        const patch = el("span", {}, [el("img", { src: img(theme.id, `widgets/${kind}.webp`), alt: "", loading: "lazy", width: size.w + WIDGET_MARGIN, height: size.h + WIDGET_MARGIN })]);
        patch.style.backgroundImage = `url("${img(theme.id, "wallpaper-small.webp")}")`;
        return el("a", { className: "across-tile", href: `themes/${theme.family}/` }, [patch, theme.familyTitle]);
      })));
      strip.scrollLeft = 0;
    }
    function render() {
      const family = families[byId[select.value].family], id = shownIn(family), theme = byId[id];
      Dress.wear($("#widgets-room"), family.id, theme.accent, img(id, "wallpaper.webp"));
      matchHeader();
      const plate = $("#widgets-plate");
      plate.href = `themes/${family.id}/`;
      if ($("b", plate).textContent !== family.title) rewrite(plate, () => { $("img", plate).src = img(family.light, "chip.webp"); $("b", plate).textContent = family.title; });
      const back = new Image();
      back.src = img(id, "wallpaper.webp");
      dissolve(grid, () => glideHeight(grid, () => {
        grid.style.backgroundImage = `url("${back.src}")`;
        grid.replaceChildren(...Object.entries(theme.sizes).map(([name, size]) => {
        const info = widgetInfo[name] || { title: name, blurb: "" };
        const card = el("button", { type: "button", className: `widget-card${size.w > size.h * 1.5 ? " medium" : ""}`, title: `See ${info.title} in every theme` }, [
          el("img", { src: img(id, `widgets/${name}.webp`), alt: `${info.title} widget in ${theme.familyTitle}`, loading: "lazy", width: size.w + WIDGET_MARGIN, height: size.h + WIDGET_MARGIN }),
          el("span", { className: "meta" }, [el("b", { textContent: info.title }), info.blurb]),
        ]);
        card.setAttribute("aria-pressed", String(name === kind));
        card.addEventListener("click", () => {
          kind = name;
          for (const other of grid.children) other.setAttribute("aria-pressed", String(other === card));
          renderAcross();
          $("#across").scrollIntoView({ block: "nearest" });
        });
        return card;
      }));
      }), { ready: back.decode() });
    }
    select.addEventListener("change", render);
    select.value = byId.abyss ? "abyss" : lights[0].id;
    themePicker(select, lights);
    render();
    renderAcross();
  }

  // MARK: Download: Terminal command or disk image

  function installSection() {
    // The command points at wherever this page is published, so it's right on any host.
    const base = location.protocol.startsWith("http")
      ? location.origin + location.pathname.replace(/[^/]*$/, "")
      : "https://widgetthemes.example/";
    const command = `curl -fsSL ${base}install.sh | bash`;
    const code = $("#install-command"), copy = $("#copy-command");
    code.textContent = command;
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(command);
      } catch {
        const range = document.createRange();
        range.selectNodeContents(code);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
        document.execCommand("copy");
      }
      copy.textContent = "Copied";
      copy.classList.add("done");
      setTimeout(() => { copy.textContent = "Copy"; copy.classList.remove("done"); }, 1800);
    });
    const tabs = $$(".install-tabs .chip");
    const show = (tab) => {
      for (const other of tabs) {
        const on = other === tab;
        other.classList.toggle("active", on);
        other.setAttribute("aria-selected", String(on));
        other.tabIndex = on ? 0 : -1;
      }
      glideHeight($("#install-panels"), () => {
        for (const panel of $$(".install-panel")) {
          const shown = panel.dataset.panel === tab.dataset.tab;
          if (shown && panel.hidden && !reduceMotion) panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 460, easing: FADE });
          panel.hidden = !shown;
        }
      });
    };
    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => show(tab));
      tab.addEventListener("keydown", (event) => {
        const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (!by) return;
        event.preventDefault();
        const next = tabs[(index + by + tabs.length) % tabs.length];
        show(next);
        next.focus();
      });
    });
    // Visitors on Windows or Linux start on their own tab, and the hero button names their system.
    const system = desktopSystem();
    show(tabs.find((tab) => tab.dataset.tab === (system || "mac")));
    if (system) $("#hero-download").textContent = `Download for ${system === "windows" ? "Windows" : "Linux"}`;
  }

  // MARK: Feature demos

  function accentDemo(demo) {
    const row = $("#accent-swatches"), image = $("#accent-image"), panel = $("#accent-panel");
    if (!demo) return;
    const pick = (variant, swatch) => {
      for (const other of row.children) {
        other.classList.toggle("active", other === swatch);
        other.setAttribute("aria-pressed", String(other === swatch));
      }
      dissolve(image, () => { image.src = variant.file; });
      image.alt = `The ${demo.title} widget in ${variant.name}`;
      panel.style.setProperty("--tone", variant.color);
    };
    for (const variant of demo.variants) {
      const swatch = el("button", { className: "swatch", type: "button", title: variant.name });
      swatch.style.background = variant.color;
      swatch.setAttribute("aria-label", variant.name);
      swatch.addEventListener("click", () => pick(variant, swatch));
      row.append(swatch);
      new Image().src = variant.file; // preload
    }
    pick(demo.variants[0], row.children[0]);
  }

  function compareSlider(paired) {
    const compare = $("#compare"), pairs = $("#compare-pairs");
    const input = $("input", compare), top = $(".compare-top", compare), handle = $(".compare-handle", compare);
    const update = () => {
      top.style.clipPath = `inset(0 ${100 - input.value}% 0 0)`;
      handle.style.left = `${input.value}%`;
      input.setAttribute("aria-valuetext", `${input.value}% light`);
    };
    const pick = (family, chip) => {
      for (const other of pairs.children) {
        other.classList.toggle("active", other === chip);
        other.setAttribute("aria-pressed", String(other === chip));
      }
      dissolve(compare, () => {
        $("#compare-light").src = img(family.light, "preset.webp");
        $("#compare-light").alt = `${family.title} in light`;
        $("#compare-dark").src = img(family.dark, "preset.webp");
        $("#compare-dark").alt = `${family.title} in dark`;
      });
    };
    for (const family of paired) {
      const chip = el("button", { className: "chip", type: "button", textContent: family.title });
      chip.addEventListener("click", () => pick(family, chip));
      pairs.append(chip);
    }
    const first = Math.max(0, paired.findIndex((f) => f.id === "kiln"));
    if (paired.length) pick(paired[first], pairs.children[first]);
    input.addEventListener("input", update);
    update();
  }
})();
