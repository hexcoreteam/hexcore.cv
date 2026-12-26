// Live frame sync for the Thalassa refractive liquid-glass card.
// The card acts as a window onto a full-viewport-aligned duplicate of #bg-video
// passed through the #liquid-glass-refraction SVG filter.

const DUP_PIXEL_RATIO = 1;

export function createGlassCardRenderer({ video, card, container, canvas }) {
  const ctx = canvas ? canvas.getContext("2d") : null;

  function render(extraZoom = 1) {
    if (!ctx || !video || !card || !container || !canvas) return;
    if (!video.videoWidth || !video.videoHeight) return;

    const rect = card.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    if (vw <= 0 || vh <= 0) return;

    // Sizing the duplicate to the viewport rather than to the card is deliberate.
    // The filter shifts each colour channel by a different amount, so the filtered
    // element's own leading edges show hard channel-separation bands. At viewport
    // size those bands fall outside the card and only clean refraction shows.
    container.style.left = `${-rect.left}px`;
    container.style.top = `${-rect.top}px`;
    container.style.width = `${vw}px`;
    container.style.height = `${vh}px`;

    // The duplicate stays at 1x even on retina: the SVG filter's cost scales with
    // pixel count, and what shows through is a soft refraction where 4x the filter
    // work buys nothing.
    const w = Math.max(1, Math.round(vw * DUP_PIXEL_RATIO));
    const h = Math.max(1, Math.round(vh * DUP_PIXEL_RATIO));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const cover = Math.max(vw / video.videoWidth, vh / video.videoHeight);
    const sw = vw / cover;
    const sh = vh / cover;
    const sx = (video.videoWidth - sw) / 2;
    const sy = (video.videoHeight - sh) / 2;
    const baseZoom = window.innerWidth >= 1024 ? 1.14 : 1;
    const zoom = baseZoom * extraZoom;

    try {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#29678C";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "luminosity";
      ctx.globalAlpha = 0.72;
      ctx.drawImage(video, sx, sy, sw, sh, 0, (h * (1 - zoom)) / 2, w * zoom, h * zoom);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    } catch {
      // Frame may not be decodable yet.
    }
  }

  return { render };
}
