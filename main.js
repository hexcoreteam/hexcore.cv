import { createGlassCardRenderer } from "./glass-card.js";
import { createPerspectiveTunnel, DRIFT_SPEED, WHEEL_SPEED } from "./perspective-tunnel.js";
import { createFooterBackground } from "./footer-background.js";

// Unified 4-stage scroll budget (1 full scroll = 12 units ~ 1 PageDown / ~667px wheel):
//   0  -> 18 : Stage 0 (Clouds "ABOVE IT ALL") descends into foggy cloud bank & breaks out into Stage 1 (Thalassa)
//   18 -> 23 : Clean resting cushion on Stage 1 (Thalassa — "Signals from the Deep Blue")
//   23 -> 33 : Stage 1 -> Stage 2 crossfade/dive into "Scroll Me"
//   33 -> 69 : Stage 2 ("Scroll Me") 3 full scrolls through the 3D tunnel (3 x 12 = 36 units)
//   69 -> 75 : Fade "Scroll Me" cleanly into pure black screen
//   75 -> 79 : Pure black screen beat before center hole opens
//   79 -> 97 : Expanding circular hole at center revealing Stage 3 (Studio Footer)
const FULL_SCROLL_UNITS = 12;

const CLOUDS_TRANSITION_UNITS = 18;
const HERO_START_UNITS = CLOUDS_TRANSITION_UNITS; // 18
const HERO_DWELL_UNITS = 5;
const HERO_EXIT_START_UNITS = HERO_START_UNITS + HERO_DWELL_UNITS; // 23
const HERO_TO_TUNNEL_UNITS = 10;
const TUNNEL_START_UNITS = HERO_EXIT_START_UNITS + HERO_TO_TUNNEL_UNITS; // 33
const TUNNEL_SCROLL_UNITS = FULL_SCROLL_UNITS * 3; // 36 (3 full scrolls)
const BLACKOUT_START_UNITS = TUNNEL_START_UNITS + TUNNEL_SCROLL_UNITS; // 69
const BLACKOUT_UNITS = 6;
const BLACK_HOLD_UNITS = 4;
const IRIS_START_UNITS = BLACKOUT_START_UNITS + BLACKOUT_UNITS + BLACK_HOLD_UNITS; // 79
const IRIS_UNITS = 18;
const MAX_SCROLL_UNITS = IRIS_START_UNITS + IRIS_UNITS; // 97
const FOOTER_OPEN_COOLDOWN_MS = 280;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function easeOutCubic(t) {
  const inv = 1 - clamp(t, 0, 1);
  return 1 - inv * inv * inv;
}

// Stage 0: Clouds + Fog Veil
const cloudsStage = document.getElementById("clouds-stage");
const cloudsTitle = document.querySelector("[data-clouds-title]");
const cloudHolder = document.querySelector("[data-cloud-holder]");
const fogVeil = document.getElementById("cloud-fog-veil");
const fogBank = document.querySelector("[data-fog-bank]");
const fogWispA = document.querySelector("[data-fog-wisp-a]");
const fogWispB = document.querySelector("[data-fog-wisp-b]");
const fogMist = document.querySelector("[data-fog-mist]");

// Stage 1: Thalassa Hero
const heroStage = document.getElementById("hero-stage");
const bgVideo = document.getElementById("bg-video");
const heroLede = document.querySelector("[data-hero-lede]");
const cardSlot = document.querySelector("[data-card-slot]");
const heroRules = Array.from(document.querySelectorAll(".rule"));

const glassCard = createGlassCardRenderer({
  video: bgVideo,
  card: document.querySelector("[data-glass-card]"),
  container: document.getElementById("dup-video-container"),
  canvas: document.getElementById("dup-image"),
});

// Stage 2: Perspective Scroll ("Welcome to the NEW era of Technology")
const psStage = document.querySelector("[data-perspective-viewport]");
const psGallery = document.querySelector("[data-perspective-gallery]");
const psTitle = document.getElementById("perspective-title");
const tunnel = createPerspectiveTunnel(psStage, psGallery);

// Stage 3 & Stage 4: Creative Studio Footer + The Team (Albedo background)
const footerStage = document.getElementById("footer-stage");
const footerVideo = document.getElementById("footer-video");
const teamVideo = document.getElementById("team-video");
const footerBackground = createFooterBackground({
  video: footerVideo,
  scrollContainer: footerStage,
});

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

let frame = 0;
let lastTime = 0;

// Unified scroll state across all 4 stages
let scrollTarget = 0;
let scrollPos = 0;
let driftTravel = 0;
let lastDirection = 1;
let settleTimer = 0;

// Pointer & parallax state
let pointerX = 0;
let pointerY = 0;
let cameraX = 0;
let cameraY = 0;
let drag;
let footerTouch = null;
let lastActiveStage = "clouds";
let footerIsOpen = false;
let footerOpenedAt = 0;

function getCloudsProgress(pos) {
  return clamp(pos / CLOUDS_TRANSITION_UNITS, 0, 1);
}

function getHeroToTunnelProgress(pos) {
  return clamp((pos - HERO_EXIT_START_UNITS) / HERO_TO_TUNNEL_UNITS, 0, 1);
}

function getTunnelUserTravel(pos) {
  return Math.max(0, pos - TUNNEL_START_UNITS);
}

function getBlackoutProgress(pos) {
  return clamp((pos - BLACKOUT_START_UNITS) / BLACKOUT_UNITS, 0, 1);
}

function getIrisProgress(pos) {
  return clamp((pos - IRIS_START_UNITS) / IRIS_UNITS, 0, 1);
}

function isFooterOpen() {
  return footerIsOpen;
}

function clearSettle() {
  if (settleTimer) {
    clearTimeout(settleTimer);
    settleTimer = 0;
  }
}

function scheduleSettle() {
  clearSettle();
  if (drag) return;

  // Micro-snap near the top/bottom edges of Stage 0 -> Stage 1 so landings are crisp and haze-free
  if (scrollTarget > 0 && scrollTarget < CLOUDS_TRANSITION_UNITS) {
    const cTarget = getCloudsProgress(scrollTarget);
    if (cTarget <= 0.08 && lastDirection < 0) {
      settleTimer = window.setTimeout(() => {
        settleTimer = 0;
        if (drag) return;
        scrollTarget = 0;
        schedule();
      }, 140);
      return;
    }
    if (cTarget >= 0.90 && lastDirection >= 0) {
      settleTimer = window.setTimeout(() => {
        settleTimer = 0;
        if (drag) return;
        scrollTarget = HERO_START_UNITS;
        schedule();
      }, 140);
      return;
    }
    return;
  }

  // Snap Stage 1 <-> Stage 2 if stopped mid-dive
  if (scrollTarget > HERO_EXIT_START_UNITS && scrollTarget < TUNNEL_START_UNITS) {
    const pTarget = getHeroToTunnelProgress(scrollTarget);
    settleTimer = window.setTimeout(() => {
      settleTimer = 0;
      if (drag) return;
      if (lastDirection >= 0) {
        scrollTarget = pTarget >= 0.14 ? TUNNEL_START_UNITS : HERO_EXIT_START_UNITS;
      } else {
        scrollTarget = pTarget <= 0.86 ? HERO_EXIT_START_UNITS : TUNNEL_START_UNITS;
      }
      schedule();
    }, 160);
    return;
  }

  // Finish opening Stage 3 cleanly when iris is >= 95% open
  const irisTarget = getIrisProgress(scrollTarget);
  if (irisTarget >= 0.95 && irisTarget < 1 && lastDirection >= 0) {
    settleTimer = window.setTimeout(() => {
      settleTimer = 0;
      if (drag) return;
      scrollTarget = MAX_SCROLL_UNITS;
      schedule();
    }, 140);
  }
}

function applyDelta(units) {
  if (!units) return;
  lastDirection = units > 0 ? 1 : -1;

  // Pivot cleanly from visual position when reversing mid-ease
  if (units < 0 && scrollTarget > scrollPos + 0.4) {
    scrollTarget = scrollPos;
  } else if (units > 0 && scrollTarget < scrollPos - 0.4) {
    scrollTarget = scrollPos;
  }

  scrollTarget = clamp(scrollTarget + units, 0, MAX_SCROLL_UNITS);
  scheduleSettle();
  schedule();
}

function syncStageAccessibility(c, p, iris) {
  const active =
    iris >= 0.5 ? "footer"
      : p >= 0.5 ? "tunnel"
        : c >= 0.62 ? "hero"
          : "clouds";

  if (active === lastActiveStage) return;
  lastActiveStage = active;

  if (active === "clouds") cloudsStage.removeAttribute("aria-hidden");
  else cloudsStage.setAttribute("aria-hidden", "true");

  if (active === "hero") heroStage.removeAttribute("aria-hidden");
  else heroStage.setAttribute("aria-hidden", "true");

  if (active === "tunnel") psStage.removeAttribute("aria-hidden");
  else psStage.setAttribute("aria-hidden", "true");

  if (active === "footer") footerStage.removeAttribute("aria-hidden");
  else footerStage.setAttribute("aria-hidden", "true");
}

function applyVisualState(pos, still) {
  const c = getCloudsProgress(pos);
  const p = getHeroToTunnelProgress(pos);
  const travel = getTunnelUserTravel(pos);
  const blackout = getBlackoutProgress(pos);
  const iris = getIrisProgress(pos);
  const nextFooterOpen = iris >= 0.998;

  if (nextFooterOpen && !footerIsOpen) {
    footerIsOpen = true;
    footerOpenedAt = performance.now();
    footerStage.dataset.open = "";
  } else if (!nextFooterOpen && footerIsOpen) {
    footerIsOpen = false;
    delete footerStage.dataset.open;
    if (footerStage.scrollTop !== 0) {
      footerStage.scrollTop = 0;
    }
  }

  syncStageAccessibility(c, p, iris);

  // ---- Stage 0: Clouds ("ABOVE IT ALL") ----
  // Visible while above or inside upper/mid cloud bank; hidden once below cloud core (c >= 0.68)
  const cloudsVisible = c < 0.68;
  const cloudsScene = window.__CLOUDS_SCENE__;

  if (!cloudsVisible) {
    cloudsStage.style.visibility = "hidden";
    cloudsStage.style.opacity = "0";
    cloudsStage.style.pointerEvents = "none";
    if (cloudsScene) {
      cloudsScene.setDescent(1);
      cloudsScene.setActive(false);
    }
  } else {
    cloudsStage.style.visibility = "visible";
    cloudsStage.style.pointerEvents = c < 0.5 ? "auto" : "none";

    // Crossfade clouds out right behind the peak dense fog bank (0.50 -> 0.66)
    const stageOpacity = 1 - smoothstep(0.50, 0.66, c);
    cloudsStage.style.opacity = stageOpacity.toFixed(4);

    if (cloudsScene) {
      cloudsScene.setDescent(still ? 0 : c);
      cloudsScene.setActive(!document.hidden);
    }

    // Headline rises up and softens into mist as viewpoint drops below it
    const titleFade = 1 - smoothstep(0.02, 0.42, c);
    cloudsTitle.style.opacity = titleFade.toFixed(4);
    if (still || c <= 0.001) {
      cloudsTitle.style.transform = "";
      cloudsTitle.style.filter = "";
    } else {
      const riseY = -smoothstep(0.0, 0.5, c) * 115;
      const titleScale = 1 + smoothstep(0.0, 0.45, c) * 0.06;
      const titleBlur = smoothstep(0.06, 0.42, c) * 9;
      cloudsTitle.style.transform = `translate3d(0, ${riseY.toFixed(2)}px, 0) scale(${titleScale.toFixed(4)})`;
      cloudsTitle.style.filter = titleBlur > 0.05 ? `blur(${titleBlur.toFixed(2)}px)` : "";
    }

    // Fallback static panorama descent for touch devices / reduced-motion / WebGL fallback
    if (cloudHolder) {
      if (still || c <= 0.001) {
        cloudHolder.style.transform = "";
      } else {
        const holderScale = 1 + smoothstep(0.0, 0.65, c) * 0.48;
        const holderY = -smoothstep(0.0, 0.65, c) * 14;
        cloudHolder.style.transform = `translate3d(0, ${holderY.toFixed(2)}%, 0) scale(${holderScale.toFixed(4)})`;
      }
    }
  }

  // ---- Volumetric Cloud-Entry Fog Veil (active during 0 < c < 1) ----
  const fogVisible = c > 0.04 && c < 0.996;
  if (!fogVisible) {
    fogVeil.style.visibility = "hidden";
    fogVeil.style.opacity = "0";
  } else {
    fogVeil.style.visibility = "visible";
    fogVeil.style.opacity = "1";

    // Cloud density rises into whiteout (0.14 -> 0.54), holds through core (0.54 -> 0.64),
    // then lifts upward and parts as you exit the bottom of the cloud (0.64 -> 0.98).
    const fogIn = smoothstep(0.12, 0.54, c);
    const fogOut = 1 - smoothstep(0.64, 0.97, c);
    const mistIn = smoothstep(0.18, 0.52, c);
    const mistOut = 1 - smoothstep(0.62, 0.94, c);
    const bankOpacity = fogIn * fogOut;
    const mistOpacity = mistIn * mistOut;

    const exitLift = smoothstep(0.60, 0.99, c);
    const bankY = still ? 0 : (1 - fogIn) * 28 - exitLift * 46;
    fogBank.style.opacity = bankOpacity.toFixed(4);
    fogBank.style.transform = still ? "" : `translate3d(0, ${bankY.toFixed(2)}vh, 0)`;

    fogMist.style.opacity = (mistOpacity * 0.96).toFixed(4);

    // Drifting translucent cloud wisps rush UPWARD past the camera as viewpoint drops down
    const wispOpacity = smoothstep(0.06, 0.38, c) * (1 - smoothstep(0.66, 0.96, c));
    if (still) {
      fogWispA.style.opacity = "0";
      fogWispB.style.opacity = "0";
    } else {
      const wispAY = 26 - c * 62;
      const wispAScale = 1.02 + c * 0.36;
      fogWispA.style.opacity = (wispOpacity * 0.72).toFixed(4);
      fogWispA.style.transform = `translate3d(${(-c * 4).toFixed(2)}vw, ${wispAY.toFixed(2)}vh, 0) scale(${wispAScale.toFixed(4)})`;

      const wispBY = 34 - c * 78;
      const wispBScale = 1.08 + c * 0.44;
      fogWispB.style.opacity = (wispOpacity * 0.58).toFixed(4);
      fogWispB.style.transform = `translate3d(${(c * 5).toFixed(2)}vw, ${wispBY.toFixed(2)}vh, 0) scale(${wispBScale.toFixed(4)})`;
    }
  }

  // ---- Stage 1: Thalassa Hero ("Signals from the Deep Blue") ----
  // Wakes up behind the fog core (c > 0.46) and stays active until Stage 2 dive completes (p < 0.998)
  const heroVisible = c > 0.46 && p < 0.998;
  if (!heroVisible) {
    heroStage.style.visibility = "hidden";
    heroStage.style.opacity = "0";
    heroStage.style.pointerEvents = "none";
    if (bgVideo && !bgVideo.paused) {
      bgVideo.pause();
    }
  } else {
    heroStage.style.visibility = "visible";
    heroStage.style.pointerEvents = c >= 0.72 && p <= 0.55 ? "auto" : "none";
    if (bgVideo && bgVideo.paused && !document.hidden) {
      bgVideo.play().catch(() => {});
    }

    const enterOpacity = smoothstep(0.46, 0.62, c);
    const exitOpacity = 1 - smoothstep(0.12, 0.92, p);
    const stageOpacity = enterOpacity * exitOpacity;
    heroStage.style.opacity = stageOpacity.toFixed(4);

    // Cloud-exit settling zoom (1.04 -> 1.0) combined with Stage 1->2 dive zoom (1.0 -> 1.08)
    const cloudSettle = 1 - smoothstep(0.62, 1.0, c);
    const extraZoom = 1 + (still ? 0 : cloudSettle * 0.04 + p * 0.08);
    const baseZoom = window.innerWidth >= 1024 ? 1.14 : 1;
    if ((p > 0.001 || cloudSettle > 0.001) && !still) {
      bgVideo.style.transformOrigin = "0 50%";
      bgVideo.style.transform = `scale(${(baseZoom * extraZoom).toFixed(4)})`;
    } else {
      bgVideo.style.transform = "";
      bgVideo.style.transformOrigin = "";
    }

    const ledeEnter = smoothstep(0.64, 0.96, c);
    const ledeExit = 1 - smoothstep(0.0, 0.52, p);
    const ledeOpacity = ledeEnter * ledeExit;
    const ledeOffset = still ? 0 : (1 - easeOutCubic(ledeEnter)) * 34 - p * 72;
    heroLede.style.opacity = ledeOpacity.toFixed(4);
    heroLede.style.transform = Math.abs(ledeOffset) > 0.05 ? `translate3d(0, ${ledeOffset.toFixed(2)}px, 0)` : "";

    const cardEnter = smoothstep(0.68, 0.98, c);
    const cardExit = 1 - smoothstep(0.06, 0.64, p);
    const cardOpacity = cardEnter * cardExit;
    const cardOffset = still ? 0 : (1 - easeOutCubic(cardEnter)) * 42 - p * 54;
    cardSlot.style.opacity = cardOpacity.toFixed(4);
    cardSlot.style.transform = Math.abs(cardOffset) > 0.05 ? `translate3d(0, ${cardOffset.toFixed(2)}px, 0)` : "";

    const ruleOpacity = smoothstep(0.66, 0.98, c) * (1 - smoothstep(0.0, 0.45, p));
    for (const rule of heroRules) {
      rule.style.opacity = ruleOpacity.toFixed(4);
    }

    if (cardOpacity > 0.004 || enterOpacity > 0.2) {
      glassCard.render(extraZoom);
    }
  }

  // ---- Stage 2: Perspective Scroll ("Scroll Me") & Pure Black Backdrop ----
  const tunnelStageVisible = p > 0.002 && !nextFooterOpen;
  if (!tunnelStageVisible) {
    psStage.style.visibility = "hidden";
    psStage.style.opacity = "0";
    psStage.style.pointerEvents = "none";
  } else {
    psStage.style.visibility = "visible";
    psStage.style.opacity = "1";
    psStage.style.pointerEvents = p >= 0.55 ? "auto" : "none";

    const blackoutFade = 1 - smoothstep(0.0, 1.0, blackout);
    const titleBlackoutFade = 1 - smoothstep(0.0, 0.85, blackout);

    const galleryOpacity = smoothstep(0.16, 0.94, p) * blackoutFade;
    psGallery.style.opacity = galleryOpacity.toFixed(4);

    const titleOpacity = smoothstep(0.42, 1.0, p) * titleBlackoutFade;
    psTitle.style.opacity = titleOpacity.toFixed(4);

    if (still) {
      psTitle.style.transform = "";
    } else if (blackout > 0.001) {
      const recedeScale = 1 - 0.06 * smoothstep(0.0, 0.85, blackout);
      psTitle.style.transform = `scale(${recedeScale.toFixed(4)})`;
    } else if (p >= 0.998) {
      psTitle.style.transform = "";
    } else {
      const titleEase = easeOutCubic(clamp((p - 0.42) / 0.58, 0, 1));
      const titleY = (1 - titleEase) * 28;
      const titleScale = 0.94 + 0.06 * titleEase;
      psTitle.style.transform = `translate3d(0, ${titleY.toFixed(2)}px, 0) scale(${titleScale.toFixed(4)})`;
    }

    if (galleryOpacity > 0.002) {
      const entryDepthOffset = still ? 0 : -(1 - easeOutCubic(p)) * 16;
      const parallaxMix = smoothstep(0.5, 1.0, p) * blackoutFade;
      const shiftX = still ? 0 : cameraX * 60 * parallaxMix;
      const shiftY = still ? 0 : cameraY * 60 * parallaxMix;

      tunnel.render({
        travel: travel + driftTravel + entryDepthOffset,
        shiftX,
        shiftY,
      });
    }
  }

  // ---- Stage 3 & Stage 4: Expanding Center Hole -> Creative Studio Footer -> The Team ----
  const footerVisible = iris > 0.0005;
  if (!footerVisible) {
    footerStage.style.visibility = "hidden";
    footerStage.style.opacity = "0";
    footerStage.style.clipPath = "circle(0px at 50% 50%)";
    footerBackground.setActive(false);
    if (teamVideo && !teamVideo.paused) {
      teamVideo.pause();
    }
  } else {
    footerStage.style.visibility = "visible";
    footerStage.style.opacity = "1";
    footerBackground.setActive(true);
    if (teamVideo) {
      if (still) {
        if (!teamVideo.paused) teamVideo.pause();
      } else if (teamVideo.paused && !document.hidden) {
        teamVideo.play().catch(() => {});
      }
    }

    if (nextFooterOpen) {
      footerStage.style.clipPath = "none";
    } else {
      const vw = document.documentElement.clientWidth || window.innerWidth;
      const vh = document.documentElement.clientHeight || window.innerHeight;
      const maxRadius = Math.hypot(vw / 2, vh / 2) + 4;
      const radius = maxRadius * Math.pow(iris, 1.35);
      footerStage.style.clipPath = `circle(${radius.toFixed(2)}px at 50% 50%)`;
    }
  }
}

function render(now) {
  frame = 0;
  const seconds = lastTime ? clamp((now - lastTime) / 1000, 0, 0.05) : 0;
  lastTime = now;

  const still = reducedMotion.matches;
  const ease = still ? 1 : 1 - Math.exp(-5.5 * seconds);
  scrollPos += (scrollTarget - scrollPos) * ease;
  if (Math.abs(scrollTarget - scrollPos) < 0.0008) {
    scrollPos = scrollTarget;
  }

  const c = getCloudsProgress(scrollPos);
  const p = getHeroToTunnelProgress(scrollPos);
  const blackout = getBlackoutProgress(scrollPos);

  if (!still && p > 0.35 && blackout < 0.998) {
    const driftMix = smoothstep(0.35, 1.0, p) * (1 - smoothstep(0.0, 1.0, blackout));
    driftTravel += DRIFT_SPEED * seconds * driftMix;
  }

  const parallaxEase = still ? 0 : 1 - Math.exp(-3 * seconds);
  cameraX += (pointerX - cameraX) * parallaxEase;
  cameraY += (pointerY - cameraY) * parallaxEase;

  applyVisualState(scrollPos, still);

  // Keep rAF running only while Stage 1 live video glass card, Stage 2 tunnel drift, or easing is active.
  // (Stage 0 WebGL has its own pauseable rAF loop in flight.js, and Stage 3 uses pointer-driven seeking.)
  const needsHeroVideoLoop = c > 0.46 && p < 0.998;
  const needsTunnelLoop = !still && p > 0.002 && blackout < 0.998;
  const isSettling = Math.abs(scrollTarget - scrollPos) > 0.0008;

  if (needsHeroVideoLoop || needsTunnelLoop || isSettling) {
    schedule();
  }
}

function schedule() {
  if (!frame && !document.hidden) {
    frame = requestAnimationFrame(render);
  }
}

function onWheel(event) {
  if (event.ctrlKey || event.metaKey || !event.deltaY) return;

  if (isFooterOpen()) {
    const atTop = footerStage.scrollTop <= 1;
    if (event.deltaY > 0) {
      if (performance.now() - footerOpenedAt < FOOTER_OPEN_COOLDOWN_MS) {
        event.preventDefault();
      }
      return;
    }
    if (!atTop) {
      return;
    }
  }

  event.preventDefault();
  const { height } = tunnel.getSize();
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
  applyDelta(event.deltaY * unit * WHEEL_SPEED);
}

function onKey(event) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === " " && event.target instanceof Element && event.target.closest("a, button")) {
    return;
  }

  const step =
    event.key === "ArrowDown" || event.key === "ArrowRight" ? 2
      : event.key === "ArrowUp" || event.key === "ArrowLeft" ? -2
        : event.key === "PageDown" || (event.key === " " && !event.shiftKey) ? FULL_SCROLL_UNITS
          : event.key === "PageUp" || event.key === " " ? -FULL_SCROLL_UNITS
            : 0;
  if (!step) return;

  if (isFooterOpen()) {
    const atTop = footerStage.scrollTop <= 1;
    if (step > 0 || !atTop) {
      event.preventDefault();
      const scrollStep = Math.abs(step) >= FULL_SCROLL_UNITS ? footerStage.clientHeight * 0.85 : 80;
      footerStage.scrollBy({ top: step > 0 ? scrollStep : -scrollStep, behavior: reducedMotion.matches ? "auto" : "smooth" });
      return;
    }
  }

  event.preventDefault();
  applyDelta(step);
}

function onPointerDown(event) {
  if (!event.isPrimary || event.button !== 0) return;
  if (isFooterOpen()) return;
  if (event.target instanceof Element && event.target.closest("a, button")) return;
  clearSettle();
  drag = { id: event.pointerId, y: event.clientY };
  if (getHeroToTunnelProgress(scrollPos) >= 0.5 && getBlackoutProgress(scrollPos) < 0.998) {
    psStage.setPointerCapture(event.pointerId);
    psStage.dataset.dragging = "";
  }
}

function onPointerMove(event) {
  if (!event.isPrimary) return;
  const { width, height } = tunnel.getSize();
  if (event.pointerType === "mouse" && width > 0 && height > 0) {
    pointerX = (event.clientX / width) * 2 - 1;
    pointerY = (event.clientY / height) * 2 - 1;
  }
  if (drag?.id === event.pointerId) {
    const gain = event.pointerType === "touch" ? 0.054 : 0.0216;
    applyDelta((drag.y - event.clientY) * gain);
    drag.y = event.clientY;
  }
}

function endDrag(event) {
  if (drag?.id !== event.pointerId) return;
  drag = undefined;
  delete psStage.dataset.dragging;
  if (psStage.hasPointerCapture(event.pointerId)) {
    psStage.releasePointerCapture(event.pointerId);
  }
  scheduleSettle();
}

function onFooterTouchStart(event) {
  if (!isFooterOpen() || event.touches.length !== 1) return;
  footerTouch = {
    y: event.touches[0].clientY,
    pullingBack: false,
  };
}

function onFooterTouchMove(event) {
  if (!footerTouch || event.touches.length !== 1) return;
  const currentY = event.touches[0].clientY;
  const dy = currentY - footerTouch.y;
  footerTouch.y = currentY;

  if (!footerTouch.pullingBack) {
    if (isFooterOpen() && footerStage.scrollTop <= 1 && dy > 2) {
      footerTouch.pullingBack = true;
    } else {
      return;
    }
  }

  event.preventDefault();
  applyDelta(-dy * 0.054);
}

function onFooterTouchEnd() {
  if (!footerTouch) return;
  const wasPulling = footerTouch.pullingBack;
  footerTouch = null;
  if (wasPulling) {
    scheduleSettle();
  }
}

function resetPointer() {
  pointerX = 0;
  pointerY = 0;
}

function onVisibility() {
  const cloudsScene = window.__CLOUDS_SCENE__;
  if (document.hidden) {
    cancelAnimationFrame(frame);
    frame = 0;
    lastTime = 0;
    if (cloudsScene) cloudsScene.setActive(false);
    if (bgVideo && !bgVideo.paused) {
      bgVideo.pause();
    }
    if (teamVideo && !teamVideo.paused) {
      teamVideo.pause();
    }
  } else {
    const c = getCloudsProgress(scrollPos);
    const p = getHeroToTunnelProgress(scrollPos);
    const iris = getIrisProgress(scrollPos);
    if (cloudsScene && c < 0.68) cloudsScene.setActive(true);
    if (bgVideo && c > 0.46 && p < 0.998) {
      bgVideo.play().catch(() => {});
    }
    if (teamVideo && iris > 0.0005 && !reducedMotion.matches) {
      teamVideo.play().catch(() => {});
    }
    schedule();
  }
}

const resizeObserver = new ResizeObserver(() => {
  tunnel.resize();
  schedule();
});
resizeObserver.observe(psStage);

window.addEventListener("wheel", onWheel, { passive: false });
window.addEventListener("pointerdown", onPointerDown);
window.addEventListener("pointermove", onPointerMove);
window.addEventListener("pointerup", endDrag);
window.addEventListener("pointercancel", endDrag);
psStage.addEventListener("lostpointercapture", endDrag);
footerStage.addEventListener("touchstart", onFooterTouchStart, { passive: true });
footerStage.addEventListener("touchmove", onFooterTouchMove, { passive: false });
footerStage.addEventListener("touchend", onFooterTouchEnd);
footerStage.addEventListener("touchcancel", onFooterTouchEnd);
document.documentElement.addEventListener("pointerleave", resetPointer);
window.addEventListener("keydown", onKey);
document.addEventListener("visibilitychange", onVisibility);
reducedMotion.addEventListener("change", schedule);

window.__STAGE_STATE__ = () => ({
  scrollPos,
  scrollTarget,
  cloudsProgress: getCloudsProgress(scrollPos),
  heroToTunnel: getHeroToTunnelProgress(scrollPos),
  tunnelUserTravel: getTunnelUserTravel(scrollPos),
  blackout: getBlackoutProgress(scrollPos),
  iris: getIrisProgress(scrollPos),
  footerIsOpen,
  constants: {
    CLOUDS_TRANSITION_UNITS,
    HERO_START_UNITS,
    HERO_DWELL_UNITS,
    HERO_EXIT_START_UNITS,
    HERO_TO_TUNNEL_UNITS,
    TUNNEL_START_UNITS,
    TUNNEL_SCROLL_UNITS,
    BLACKOUT_START_UNITS,
    BLACKOUT_UNITS,
    BLACK_HOLD_UNITS,
    IRIS_START_UNITS,
    IRIS_UNITS,
    MAX_SCROLL_UNITS,
  },
});

// Start on Stage 0 (Clouds) — keep Thalassa video paused until user approaches Stage 1
if (bgVideo && !bgVideo.paused) {
  bgVideo.pause();
}
schedule();
