// Exact calibrated video-scrubbing gaze controller for Stage 3 (Studio Footer).
// Uses gaze-frames.json measured from the actual pupil positions in the clip's
// first complete orbit. Matches direction rather than assuming constant speed.

const TAU = Math.PI * 2;
const wrappedAngle = (angle) => ((angle % TAU) + TAU) % TAU;

export function createFooterBackground({ video, scrollContainer }) {
  let gazeFrames = null;
  let frame = 0;
  let desiredTime = 0;
  let pointer = null;
  let active = false;
  let disposed = false;

  const mobile = window.matchMedia("(max-width: 700px)");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function timeForAngle(angle) {
    if (!gazeFrames || gazeFrames.length === 0) return 0;
    const target = wrappedAngle(angle);
    let nearestTime = gazeFrames[0][1];
    let nearestDistance = Infinity;
    for (const [sampleAngle, time] of gazeFrames) {
      const difference = Math.abs(target - sampleAngle);
      const distance = Math.min(difference, TAU - difference);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestTime = time;
      }
    }
    return nearestTime + 1 / 240;
  }

  const seek = () => {
    frame = 0;
    if (disposed || !active || mobile.matches || video.readyState < 2 || video.seeking) return;
    if (Math.abs(video.currentTime - desiredTime) > 1 / 48) {
      video.currentTime = Math.min(desiredTime, video.duration - 1 / 24);
    }
  };

  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(seek);
  };

  const updateTarget = () => {
    if (!active || mobile.matches || !pointer || !gazeFrames) return;
    const rect = video.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const scale = Math.max(rect.width / 1920, rect.height / 1080);
    // Match the exact object-fit: cover positioning, including mobile crops.
    const eyeX = rect.left + rect.width / 2 + (948 - 960) * scale;
    const eyeY = rect.top + rect.height / 2 + (418 - 540) * scale;
    const dx = pointer.x - eyeX;
    const dy = pointer.y - eyeY;
    // Avoid unstable angles directly between the eyes.
    if (Math.hypot(dx, dy) > 8) {
      desiredTime = timeForAngle(Math.atan2(dy, dx));
      schedule();
    }
  };

  const move = (event) => {
    if (!active) return;
    pointer = { x: event.clientX, y: event.clientY };
    updateTarget();
  };

  const ready = () => {
    if (disposed) return;
    video.loop = mobile.matches;
    if (!active) {
      if (!video.paused) video.pause();
      return;
    }
    if (mobile.matches && !reducedMotion.matches) {
      void video.play().catch(() => {
        /* Keep the first frame if autoplay is unavailable. */
      });
    } else {
      video.pause();
      if (!mobile.matches) {
        updateTarget();
        schedule();
      }
    }
  };

  const onVisibility = () => {
    if (document.hidden) {
      if (!video.paused) video.pause();
    } else {
      ready();
    }
  };

  // Load the authoritative gaze-frames.json lookup table
  fetch(new URL("./gaze-frames.json", import.meta.url))
    .then((response) => response.json())
    .then((data) => {
      if (disposed) return;
      gazeFrames = data;
      if (active && !mobile.matches && pointer) {
        updateTarget();
      }
    })
    .catch(() => {
      /* Lookup table unavailable */
    });

  // Coalesce fast pointer movements while a frame is decoding. When it
  // finishes, seek immediately to the latest requested gaze direction.
  video.addEventListener("seeked", schedule);
  video.addEventListener("loadeddata", ready);
  mobile.addEventListener("change", ready);
  reducedMotion.addEventListener("change", ready);
  window.addEventListener("pointermove", move, { passive: true });
  window.addEventListener("resize", updateTarget);
  window.addEventListener("scroll", updateTarget, { passive: true });
  if (scrollContainer) {
    scrollContainer.addEventListener("scroll", updateTarget, { passive: true });
  }
  document.addEventListener("visibilitychange", onVisibility);

  if (video.readyState >= 2) ready();

  function setActive(nextActive) {
    if (active === nextActive) return;
    active = nextActive;
    ready();
  }

  function destroy() {
    disposed = true;
    cancelAnimationFrame(frame);
    video.removeEventListener("seeked", schedule);
    video.removeEventListener("loadeddata", ready);
    mobile.removeEventListener("change", ready);
    reducedMotion.removeEventListener("change", ready);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("resize", updateTarget);
    window.removeEventListener("scroll", updateTarget);
    if (scrollContainer) {
      scrollContainer.removeEventListener("scroll", updateTarget);
    }
    document.removeEventListener("visibilitychange", onVisibility);
  }

  return { setActive, updateTarget, destroy };
}
