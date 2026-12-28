// All 42 SVGs share a 210 x 255 viewBox. The inset front panel (rect3008)
// spans x=13..163 and y=53..242. Stay inside its bevel and rounded corners.
export const WIDTH = 144;
export const HEIGHT = 184;
const cache = new Map();

export function edgeField(rgba, width, height) {
  const gray = new Float32Array(width * height);
  const edges = new Uint8Array(gray.length);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = 0.299 * rgba[4*i] + 0.587 * rgba[4*i+1] + 0.114 * rgba[4*i+2];
  }
  // Sobel gradients discard the colors and slowly varying face shading.
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const a = i - width, b = i + width;
      const gx = gray[a+1] - gray[a-1] + 2*(gray[i+1] - gray[i-1]) + gray[b+1] - gray[b-1];
      const gy = gray[b-1] - gray[a-1] + 2*(gray[b] - gray[a]) + gray[b+1] - gray[a+1];
      edges[i] = Math.min(255, Math.max(0, (Math.hypot(gx, gy) - 65) * 0.55));
    }
  }
  return edges;
}

export function loadEdges(url) {
  if (!cache.has(url)) {
    cache.set(url, fetch(url).then(async response => {
      if (!response.ok) throw Error('Tile unavailable');
      // Illustrator embeds a foreignObject for editor metadata. Chromium
      // blocks pixel reads even on same-origin canvases containing this node.
      const svg = (await response.text()).replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/g, '');
      const image = new Image(210, 255);
      image.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      try {
        await image.decode();
      } finally {
        URL.revokeObjectURL(image.src);
      }
      const canvas = document.createElement('canvas');
      canvas.width = 210;
      canvas.height = 255;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0, 210, 255);
      const pixels = ctx.getImageData(16, 56, WIDTH, HEIGHT).data;
      const edges = edgeField(pixels, WIDTH, HEIGHT);
      for (let i = 0; i < edges.length; i++) {
        const dx = Math.max(0, Math.abs(i % WIDTH - WIDTH / 2) - (WIDTH / 2 - 18));
        const dy = Math.max(0, Math.abs(Math.floor(i / WIDTH) - HEIGHT / 2) - (HEIGHT / 2 - 18));
        if (dx*dx + dy*dy > 15*15) edges[i] = 0;
      }
      return edges;
    }).catch(error => {
      cache.delete(url);
      throw error;
    }));
  }
  return cache.get(url);
}

// At a quarter of the face width, the brush has half its peak strength.
const HALF_STRENGTH_RADIUS = WIDTH / 4;

// Distance to a whole stroke segment avoids gaps during fast swipes.
export function brushStrength(x, y, from, to) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const u = Math.min(1, Math.max(0,
    ((x - from.x)*dx + (y - from.y)*dy) / (dx*dx + dy*dy || 1)));
  const d2 = (x - from.x - u*dx)**2 + (y - from.y - u*dy)**2;
  return Math.exp(-Math.LN2 * d2 / HALF_STRENGTH_RADIUS**2);
}

export function makeInk(canvas, inverted) {
  const ctx = canvas.getContext('2d');
  const dots = Array.from({ length: 3100 }, () => ({
    x: Math.random() * WIDTH, y: Math.random() * HEIGHT,
    dx: 0, dy: 0, edge: 0, heat: 0, pull: 0,
    size: 0.38 + Math.random() * 0.46,
    phase: Math.random() * Math.PI * 2,
  }));

  function arrange(edges) {
    for (const dot of dots) {
      // Sample nearby edges stochastically, leaving some grains free to drift.
      if (Math.random() < 0.16) continue;
      let best = 0;
      for (let k = 0; k < 60; k++) {
        const dx = (Math.random() - 0.5) * 25, dy = (Math.random() - 0.5) * 25;
        const x = Math.floor(dot.x + dx), y = Math.floor(dot.y + dy);
        if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) continue;
        const i = y * WIDTH + x;
        const edge = edges[inverted ? edges.length - 1 - i : i] / 255;
        const score = edge * Math.random() / (1 + (dx*dx + dy*dy) / 95);
        if (score > best) {
          best = score;
          dot.dx = dx;
          dot.dy = dy;
          dot.edge = edge;
        }
      }
    }
  }

  function stroke(from, to) {
    for (const d of dots) {
      d.heat = Math.max(d.heat, brushStrength(d.x, d.y, from, to));
    }
  }

  let last = 0;
  function draw(now) {
    const dt = Math.min(100, now - last);
    last = now;
    const decay = Math.exp(-dt / 2800);
    const ease = 1 - Math.exp(-dt / 70);
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = '#defaff';
    for (const d of dots) {
      d.pull += (d.heat - d.pull) * ease;
      d.heat *= decay;
      const phase = d.phase + now * 0.0016;
      const wave = Math.sin(phase);
      const drift = 1.35 - d.pull * 0.65;
      const x = d.x + d.dx * d.pull + wave * drift;
      const y = d.y + d.dy * d.pull + Math.cos(phase * 1.3) * drift;
      ctx.globalAlpha = Math.min(1, (0.36 + wave * 0.15) * (1 - d.pull * 0.7)
        + d.pull * d.edge * 0.92);
      ctx.beginPath();
      ctx.arc(x, y, d.size + d.pull * d.edge * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return { arrange, stroke, draw };
}
