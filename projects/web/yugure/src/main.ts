import "./style.css";
// Japanese face is only used for a dozen accent glyphs: load its (large) @font-face table off the critical path
import("@fontsource/shippori-mincho/500.css");
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { createLight } from "./light";

gsap.registerPlugin(ScrollTrigger);
const root = document.documentElement;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---- smooth scroll (never hijacked: Lenis only adds inertia)
if (!reduce) {
  const lenis = new Lenis({ lerp: 0.085 });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
  document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((a) =>
    a.addEventListener("click", (e) => { e.preventDefault(); lenis.scrollTo(a.getAttribute("href")!, { duration: 2.2 }); }));
}

// ---- the story hour: whole-page progress drives light, palette and the clock
const state = { hour: 0, mouse: [0.5, 0.5] as [number, number], smoothMouse: [0.5, 0.5] as [number, number] };
const clock = document.getElementById("clock")!;
const hoursH = document.getElementById("hours-h")!;
const hoursM = document.getElementById("hours-m")!;
const fmt = (h: number) => { const mins = Math.round(17 * 60 + 40 + h * 100); return [String(Math.floor(mins / 60)), String(mins % 60).padStart(2, "0")]; };

// One story clock for the whole page: 17:40 → ~18:10 while reading the collection,
// then the pinned "hours" chapter carries it to 19:20 (when the lamp lights).
const INTRO_SHARE = 0.3;
let introP = 0, hoursP = 0;
const steps = document.querySelectorAll(".hours__steps li");
function applyHour() {
  state.hour = hoursP > 0 ? INTRO_SHARE + (1 - INTRO_SHARE) * hoursP : INTRO_SHARE * introP;
  root.style.setProperty("--h", state.hour.toFixed(4));
  const [h, m] = fmt(state.hour);
  clock.textContent = `${h}:${m}`; hoursH.textContent = h; hoursM.textContent = m;
  const active = state.hour < 0.5 ? 0 : state.hour < 0.88 ? 1 : 2; // 18:30 and ~19:08 thresholds
  steps.forEach((s, j) => s.classList.toggle("is-active", j === active));
}
ScrollTrigger.create({ start: 0, endTrigger: ".hours", end: "top top", onUpdate: (s) => { introP = s.progress; applyHour(); } });
ScrollTrigger.create({ trigger: ".hours", start: "top top", end: "bottom bottom", onUpdate: (s) => { hoursP = s.progress; applyHour(); } });
applyHour();

// ---- WebGL light (with CSS fallback)
const canvas = document.getElementById("light") as HTMLCanvasElement;
let draw: ReturnType<typeof createLight> = null;
try { draw = createLight(canvas); } catch (e) { console.warn("light shader disabled", e); }
if (!draw) root.classList.add("no-webgl");
addEventListener("pointermove", (e) => { state.mouse = [e.clientX / innerWidth, 1 - e.clientY / innerHeight]; }, { passive: true });
let visible = true;
document.addEventListener("visibilitychange", () => (visible = !document.hidden));
gsap.ticker.add((t) => {
  if (!draw || !visible) return;
  state.smoothMouse[0] += (state.mouse[0] - state.smoothMouse[0]) * 0.06;
  state.smoothMouse[1] += (state.mouse[1] - state.smoothMouse[1]) * 0.06;
  draw(reduce ? 0 : t, state.hour, state.smoothMouse);
});

// ---- typography reveals
const mm = gsap.matchMedia();
mm.add("(prefers-reduced-motion: no-preference)", () => {
  gsap.from(".hero__title .line > span", { yPercent: 110, duration: 1.6, ease: "expo.out", stagger: 0.12, delay: 0.15 });
  gsap.from(".hero__jp", { opacity: 0, y: 30, duration: 2.2, ease: "expo.out", delay: 0.6 });
  gsap.from(".hero .reveal", { opacity: 0, y: 16, duration: 1.4, ease: "expo.out", delay: 0.7, stagger: 0.12 });

  gsap.utils.toArray<HTMLElement>(".h2").forEach((el) =>
    gsap.from(el.querySelectorAll(".line > span"), { yPercent: 110, duration: 1.4, ease: "expo.out", stagger: 0.09, scrollTrigger: { trigger: el, start: "top 85%" } }));
  gsap.utils.toArray<HTMLElement>("main section:not(.hero) .reveal").forEach((el) =>
    gsap.from(el, { opacity: 0, y: 18, duration: 1.4, ease: "expo.out", scrollTrigger: { trigger: el, start: "top 90%" } }));

  // light studies: the lamp "warms up" as it enters, then drifts with scroll
  gsap.utils.toArray<HTMLElement>(".study").forEach((el) => {
    const core = el.querySelector(".study__core")!;
    gsap.fromTo(core, { opacity: 0, scale: 0.82 }, { opacity: 1, scale: 1, duration: 2.4, ease: "power2.inOut", scrollTrigger: { trigger: el, start: "top 75%" } });
    gsap.fromTo(el, { clipPath: "inset(12% 8% 12% 8%)" }, { clipPath: "inset(0% 0% 0% 0%)", ease: "none", scrollTrigger: { trigger: el, start: "top bottom", end: "center center", scrub: 0.6 } });
    gsap.to(core, { yPercent: -6, ease: "none", scrollTrigger: { trigger: el, start: "top bottom", end: "bottom top", scrub: 0.6 } });
  });
});

// manifesto: words come into light as you read (scrubbed, so scrolling back un-reads them)
const manifesto = document.querySelector<HTMLElement>("[data-words]")!;
manifesto.innerHTML = manifesto.textContent!.trim().split(/\s+/).map((w) => `<span class="w">${w}</span>`).join(" ");
if (!reduce) {
  gsap.to(manifesto.querySelectorAll(".w"), { opacity: 1, stagger: 0.1, ease: "none", scrollTrigger: { trigger: manifesto, start: "top 78%", end: "bottom 45%", scrub: 0.4 } });
}

