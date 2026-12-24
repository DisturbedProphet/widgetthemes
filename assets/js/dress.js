// The tones the site wears for each theme. Every theme names one colour from its own artwork;
// only the hue of it is used at full strength. Lightness is the same for all of them and
// saturation is capped, so moving between themes shifts the light in the room and never glares.
(() => {
  "use strict";

  const COLOURS = {
    abyss: "#2AA79A", aero: "#5AB1F0", alloy: "#74C7EC", apollo: "#6BFF7A", atelier: "#D6B265", atlas: "#C9A66B", atomic: "#2F9C95",
    basalt: "#FF9A52", bauhaus: "#F5B81C", bento: "#D94D3A", blueprint: "#4C86DA", botanical: "#A9B86A", bricks: "#E0473F",
    brutalist: "#FF6A3A", carbon: "#E8483F", chalk: "#A8C4A0", circuit: "#40F2A6", classic: "#A6A6A6",
    cockpit: "#FFB219", comic: "#FFD93B", cork: "#D0975A", crt: "#FFB545", cyanotype: "#6FA3E0",
    darkroom: "#E04338", dune: "#EED49F", eclipse: "#E8B85C", eink: "#B9B4A6", field: "#FF6A2A", glass: "#4B8CF0", groove: "#EBB83D", grove: "#B9A766",
    halo: "#C6A0F6", haze: "#F4B8E4", hifi: "#F47B20", kiln: "#C4935F", kyoto: "#D9523E", lantern: "#F2A541", lumen: "#7A7AF0", maison: "#F2CDCD", marble: "#C9A05A",
    midnight: "#6F8FF5", monsoon: "#4FD1E8", moonstone: "#94B8F0", moss: "#A9CB5E", neon: "#FF45CF", obsidian: "#7FD9CC", orbit: "#89DCEB", overdrive: "#FCEB0D",
    paper: "#C9AE7C", patchbay: "#E8A43C", pocketLCD: "#9BBC0F", polar: "#5FD0AE", prism: "#B79BFA", pulse: "#FF5C7A",
    quest: "#8A78E6", riso: "#FF62B2", saltFlat: "#D98A6C", scholar: "#C98A5E", soft: "#8E9BEE", stainedGlass: "#E2A21B",
    stillwater: "#5CD6E8", swiss: "#E8483F", tone: "#81C8BE", velvet: "#C98AB4",
  };

  const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const gamma = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

  /** A hex colour's chroma and hue in OKLab. */
  function reading(hex) {
    const [r, g, b] = [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
    const c = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
    return { chroma: Math.hypot(a, c), hue: Math.atan2(c, a) };
  }
  function hex(light, chroma, hue) {
    const a = chroma * Math.cos(hue), b = chroma * Math.sin(hue);
    const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (light - 0.0894841775 * a - 1.2914855480 * b) ** 3;
    return "#" + [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
    ].map((v) => Math.round(gamma(Math.min(1, Math.max(0, v))) * 255).toString(16).padStart(2, "0")).join("");
  }

  /** The dark ground, the pale ink and the quiet accent for a theme family. */
  function of(family, fallback = "#A6A6A6") {
    const { chroma, hue } = reading(COLOURS[family] || fallback);
    return {
      ground: hex(0.232, Math.min(chroma * 0.22, 0.026), hue),
      ink: hex(0.935, Math.min(chroma * 0.1, 0.014), hue),
      accent: hex(0.745, Math.min(chroma, 0.115), hue),
    };
  }

  /** Puts a theme's tones, and its wallpaper as the material, on an element; everything inside it that uses them follows. */
  function wear(node, family, fallback, wallpaper) {
    const tones = of(family, fallback);
    node.style.setProperty("--ground", tones.ground);
    node.style.setProperty("--ground-ink", tones.ink);
    node.style.setProperty("--accent", tones.accent);
    if (wallpaper) node.style.setProperty("--material", `url("${new URL(wallpaper, document.baseURI)}")`);
    return tones.ground;
  }

  window.Dress = { of, wear, COLOURS };
})();
