/* ===============================================================
   NEXVO — GSAP-driven scroll experience
   =============================================================== */

gsap.registerPlugin(ScrollTrigger);

document.getElementById("year").textContent = new Date().getFullYear();

/* ---------- Lenis: smooth scroll (the magic that makes scroll-canvas feel cinematic) ---------- */
let lenis;
if (typeof Lenis !== "undefined") {
  lenis = new Lenis({
    duration: 0.85,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: true,
    wheelMultiplier: 1.0,
    touchMultiplier: 1.4,
  });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
}

/* ---------- Scroll-driven canvas background (180 frames) ---------- */
/* Same technique aiautomationsociety.ai uses, optimized for memory + decode cost:
   - Smaller frames (1024x576) → ~2 MB total, ~400 MB decoded
   - Batched preload (max 6 concurrent) so browser doesn't choke on a 180-request burst
   - Priority queue: frames near the current scroll position load first
   - Explicit img.decode() so decoding is off-thread and never blocks paint
   - rAF-throttled paint, only redraws when target index actually changes */
(function initBgCanvas() {
  const TOTAL = 180;
  const PATH = (i) => `bg-frames/frame-${String(i).padStart(4, "0")}.jpg`;
  const ANCHOR = "scroll-anchor-final";
  const MAX_CONCURRENT = 6;

  const canvas = document.getElementById("bgCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d", { alpha: false });
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const frames = new Array(TOTAL);  // Image objects
  const loaded = new Array(TOTAL).fill(false);
  let inFlight = 0;
  let queue = [];                   // indices waiting to load

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
  }
  resize();

  function paint(img) {
    if (!img || !img.complete || !img.naturalWidth) return;
    const cw = canvas.width, ch = canvas.height;
    const iw = img.naturalWidth, ih = img.naturalHeight;
    const scale = Math.max(cw / iw, ch / ih);
    const dw = iw * scale, dh = ih * scale;
    ctx.drawImage(img, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
  }

  /* Span: scrollY range over which the sequence plays. */
  let span = 1;
  function recalcSpan() {
    const a = document.getElementById(ANCHOR);
    if (a) {
      const r = a.getBoundingClientRect();
      const mid = r.top + window.scrollY + r.height / 2;
      span = Math.max(1, mid - window.innerHeight / 2);
    } else {
      span = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    }
  }

  function frameIndex() {
    const p = Math.min(1, Math.max(0, window.scrollY / span));
    return Math.min(TOTAL - 1, Math.round(p * (TOTAL - 1)));
  }

  let lastDrawn = -1;
  let target = 0;
  let raf = 0;

  function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (target === lastDrawn) return;
      // Prefer the exact target frame; if not yet loaded, use nearest loaded
      let drawIdx = -1;
      if (loaded[target]) {
        drawIdx = target;
      } else {
        for (let d = 1; d < TOTAL && drawIdx < 0; d++) {
          if (target - d >= 0 && loaded[target - d]) drawIdx = target - d;
          else if (target + d < TOTAL && loaded[target + d]) drawIdx = target + d;
        }
      }
      if (drawIdx >= 0) {
        paint(frames[drawIdx]);
        lastDrawn = target;
      }
      // Re-prioritize loading around new target
      reprioritize();
    });
  }

  function onScroll() {
    const next = frameIndex();
    if (next === target) return;
    target = next;
    schedule();
  }

  function onResize() {
    resize();
    recalcSpan();
    target = frameIndex();
    lastDrawn = -1;
    schedule();
  }

  /* ---- Loader: priority by distance from current target ---- */
  function reprioritize() {
    queue.sort((a, b) => Math.abs(a - target) - Math.abs(b - target));
    pump();
  }

  function pump() {
    while (inFlight < MAX_CONCURRENT && queue.length) {
      const i = queue.shift();
      if (loaded[i]) continue;
      inFlight++;
      const img = new Image();
      img.decoding = "async";
      img.src = PATH(i + 1);
      // img.decode() forces decode off-thread; complete() awaits both load + decode
      const finalize = () => {
        loaded[i] = true;
        frames[i] = img;
        inFlight--;
        if (i === target) { lastDrawn = -1; schedule(); }
        pump();
      };
      img.decode().then(finalize).catch(() => {
        // Some browsers reject decode() on cross-origin or partial; fall back to onload
        if (img.complete) finalize();
        else {
          img.onload = finalize;
          img.onerror = () => { inFlight--; pump(); };
        }
      });
    }
  }

  function startLoading() {
    queue = [];
    for (let i = 0; i < TOTAL; i++) if (!loaded[i]) queue.push(i);
    reprioritize();
  }

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onResize);

  requestAnimationFrame(() => {
    recalcSpan();
    target = frameIndex();
    startLoading();
  });

  if (reduced) {
    window.removeEventListener("scroll", onScroll);
    target = Math.floor(TOTAL / 2);
    schedule();
  }
})();

/* ---------- Nav: solidify on scroll ---------- */
const nav = document.querySelector(".nav");
ScrollTrigger.create({
  start: "top -20",
  end: 99999,
  toggleClass: { className: "is-scrolled", targets: nav },
});

/* ---------- HERO: the "3D" effect ---------- */
/* Orb floats + scales as you scroll, rings counter-rotate.
   This is the same trick AIS uses — pure GSAP transforms tied to
   scroll progress give a parallax / depth illusion without WebGL. */

const orb = document.querySelector(".hero__orb");
const orbImg = document.querySelector(".hero__orb-img");
const ring1 = document.querySelector(".hero__ring--1");
const ring2 = document.querySelector(".hero__ring--2");
const ring3 = document.querySelector(".hero__ring--3");

/* Idle float — runs always, gives life when not scrolling */
gsap.to(orbImg, {
  y: -16,
  duration: 4,
  ease: "sine.inOut",
  yoyo: true,
  repeat: -1,
});

/* Slow orb rotation — independent of scroll */
gsap.to(orbImg, {
  rotation: 360,
  duration: 60,
  ease: "none",
  repeat: -1,
  transformOrigin: "50% 50%",
});

/* Scroll-driven hero parallax */
gsap.timeline({
  scrollTrigger: {
    trigger: ".hero",
    start: "top top",
    end: "bottom top",
    scrub: 1,
  },
})
  .to(orb, { y: 180, scale: 1.18, ease: "none" }, 0)
  .to(".hero__inner", { y: -80, opacity: 0.35, ease: "none" }, 0)
  .to(ring1, { rotation: 90, scale: 1.15, ease: "none" }, 0)
  .to(ring2, { rotation: -60, scale: 1.1, ease: "none" }, 0)
  .to(ring3, { rotation: 45, scale: 1.05, ease: "none" }, 0);

/* Continuous ring rotation (independent of scroll) */
gsap.to(ring1, { rotation: "+=360", duration: 80, ease: "none", repeat: -1 });
gsap.to(ring2, { rotation: "-=360", duration: 120, ease: "none", repeat: -1 });
gsap.to(ring3, { rotation: "+=360", duration: 200, ease: "none", repeat: -1 });

/* ---------- Stat count-up ---------- */
document.querySelectorAll(".stat__num").forEach((el) => {
  const target = parseFloat(el.dataset.count);
  const isFloat = !Number.isInteger(target);
  const obj = { val: 0 };
  ScrollTrigger.create({
    trigger: el,
    start: "top 85%",
    once: true,
    onEnter: () => {
      gsap.to(obj, {
        val: target,
        duration: 2,
        ease: "power2.out",
        onUpdate: () => {
          el.textContent = isFloat ? obj.val.toFixed(1) : Math.floor(obj.val);
        },
      });
    },
  });
});

/* ---------- [data-reveal] cards ---------- */
gsap.utils.toArray("[data-reveal]").forEach((el, i) => {
  gsap.to(el, {
    opacity: 1,
    y: 0,
    duration: 0.9,
    ease: "power3.out",
    scrollTrigger: {
      trigger: el,
      start: "top 85%",
      once: true,
    },
    delay: (i % 3) * 0.08,
  });
});

/* ---------- Section headings: subtle slide-in ---------- */
gsap.utils.toArray(".section__head").forEach((el) => {
  gsap.from(el, {
    opacity: 0,
    y: 24,
    duration: 0.8,
    ease: "power2.out",
    scrollTrigger: { trigger: el, start: "top 85%", once: true },
  });
});

/* ---------- Founder card: cursor-follow tilt ---------- */
document.querySelectorAll(".founder").forEach((card) => {
  const photo = card.querySelector(".founder__photo");
  card.addEventListener("mousemove", (e) => {
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    gsap.to(card, { rotationY: x * 6, rotationX: -y * 6, transformPerspective: 800, duration: 0.6, ease: "power2.out" });
    if (photo) gsap.to(photo, { x: x * 8, y: y * 8, duration: 0.6, ease: "power2.out" });
  });
  card.addEventListener("mouseleave", () => {
    gsap.to(card, { rotationY: 0, rotationX: 0, duration: 0.8, ease: "power2.out" });
    if (photo) gsap.to(photo, { x: 0, y: 0, duration: 0.8, ease: "power2.out" });
  });
});

/* ---------- Service card: mouse-tracking glow ---------- */
document.querySelectorAll(".service-card").forEach((card) => {
  card.addEventListener("mousemove", (e) => {
    const r = card.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 100;
    const y = ((e.clientY - r.top) / r.height) * 100;
    card.style.setProperty("--mx", x + "%");
    card.style.setProperty("--my", y + "%");
  });
});

/* ---------- CTA orb counter-rotation ---------- */
const ctaOrb = document.querySelector(".cta__orb img");
if (ctaOrb) {
  gsap.to(ctaOrb, { rotation: -360, duration: 90, ease: "none", repeat: -1 });
  gsap.to(".cta__orb", {
    scale: 1.15,
    yoyo: true,
    repeat: -1,
    duration: 5,
    ease: "sine.inOut",
  });
}

/* ---------- Smooth-scroll for anchor links ---------- */
document.querySelectorAll('a[href^="#"]').forEach((a) => {
  a.addEventListener("click", (e) => {
    const id = a.getAttribute("href");
    if (id.length < 2) return;
    const target = document.querySelector(id);
    if (!target) return;
    e.preventDefault();
    window.scrollTo({ top: target.getBoundingClientRect().top + window.pageYOffset - 70, behavior: "smooth" });
  });
});
