// Exact Perspective Scroll 3D tunnel geometry, artwork sequence, and card renderer.

const MEDIA_PATH = "./logos";
const ARTWORK = [
  { file: "claude", portrait: true, description: "Claude logo on warm terracotta-parchment background" },
  { file: "antigravity", portrait: false, description: "Google Antigravity logo on luminous ice-blue background" },
  { file: "grok", portrait: true, description: "Grok logo on obsidian charcoal background" },
  { file: "gemini", portrait: false, description: "Google Gemini logo on deep midnight sapphire background" },
  { file: "codex", portrait: true, description: "OpenAI Codex logo on electric indigo background" },
  { file: "perplexity", portrait: false, description: "Perplexity logo on deep slate-teal background" },
  { file: "notion", portrait: true, description: "Notion logo on warm ivory-stone background" },
  { file: "hermes", portrait: true, description: "Hermes Agent logo on dark obsidian-bronze background" },
  { file: "openclaw", portrait: false, description: "Claw Agent logo on deep crimson-ember background" },
  { file: "deepseek", portrait: false, description: "DeepSeek logo on glacier-blue background" },
  { file: "zai", portrait: true, description: "Z.ai logo on vibrant royal-blue background" },
  { file: "kimi", portrait: false, description: "Kimi logo on midnight-slate background" },
];

export const TILE_COUNT = 220;
export const FAR_DEPTH = 72;
export const LOOP_LENGTH = 76;
export const PIXELS_PER_UNIT = 100;
export const CARD_WIDTH = 5.2;
export const INNER_RADIUS = CARD_WIDTH * 2;
export const OUTER_RADIUS = INNER_RADIUS + CARD_WIDTH * 3.6;
export const VERTICAL_SQUASH = 0.9;
export const FIELD_OF_VIEW = 55;
export const WHEEL_SPEED = 0.018;
export const DRIFT_SPEED = 3.6;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function layoutCards() {
  let seed = 873218;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  return Array.from({ length: TILE_COUNT }, (_, index) => {
    const angle = random() * Math.PI * 2;
    const radius = INNER_RADIUS + Math.sqrt(random()) * (OUTER_RADIUS - INNER_RADIUS);
    return {
      image: ARTWORK[index % ARTWORK.length],
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius * VERTICAL_SQUASH,
      depth: (-FAR_DEPTH * (index + 0.5)) / TILE_COUNT,
    };
  });
}

function inwardRotation(x, y) {
  const length = Math.hypot(x, y);
  const normalX = -x / length;
  const normalY = -y / length;
  const side = Math.sign(normalX) || 1;
  return `matrix3d(0,0,${-side},0,${-normalY * side},${normalX * side},0,0,${normalX},${normalY},0,0,0,0,0,1)`;
}

export function createPerspectiveTunnel(stage, gallery) {
  const cards = layoutCards();
  const fragment = document.createDocumentFragment();

  for (const { image } of cards) {
    const card = document.createElement("div");
    card.className = "ps-card";
    card.setAttribute("data-card", "");
    card.hidden = true;

    const artwork = document.createElement("img");
    artwork.className = image.portrait ? "ps-portrait" : "ps-landscape";
    artwork.src = `${MEDIA_PATH}/${image.file}.svg`;
    artwork.alt = "";
    artwork.draggable = false;
    artwork.decoding = "async";

    card.append(artwork);
    fragment.append(card);
  }
  gallery.append(fragment);

  const nodes = Array.from(gallery.querySelectorAll("[data-card]"));
  let width = 0;
  let height = 0;
  let perspective = 0;
  let visibleCards = [];

  function resize() {
    width = stage.clientWidth || window.innerWidth;
    height = stage.clientHeight || window.innerHeight;
    perspective = height / (2 * Math.tan((FIELD_OF_VIEW * Math.PI) / 360));
    const horizontalScale = clamp(width / height, 0.40, 1);
    gallery.style.perspective = `${perspective}px`;
    visibleCards = cards.map((card) => {
      const x = card.x * horizontalScale;
      return { ...card, x, rotation: inwardRotation(x, card.y) };
    });
  }

  function render({ travel, shiftX, shiftY }) {
    for (let index = 0; index < visibleCards.length; index++) {
      const card = visibleCards[index];
      const depth = (((card.depth + travel + FAR_DEPTH) % LOOP_LENGTH) + LOOP_LENGTH) % LOOP_LENGTH - FAR_DEPTH;
      const node = nodes[index];
      if (depth > -0.12) {
        if (!node.hidden) node.hidden = true;
        continue;
      }
      const fade = clamp((depth + FAR_DEPTH) / 25.2, 0, 1) * clamp((4 - depth) / 6, 0, 1);
      if (fade < 0.002) {
        if (!node.hidden) node.hidden = true;
        continue;
      }
      if (node.hidden) node.hidden = false;
      const x = card.x * PIXELS_PER_UNIT - shiftX;
      const y = card.y * PIXELS_PER_UNIT - shiftY;
      const z = perspective + depth * PIXELS_PER_UNIT;
      node.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,${z.toFixed(2)}px) ${card.rotation}`;
      node.style.opacity = fade.toFixed(3);
      node.style.zIndex = String(Math.round((depth + FAR_DEPTH) * TILE_COUNT));
    }
  }

  resize();

  return {
    resize,
    render,
    getSize: () => ({ width, height }),
  };
}
