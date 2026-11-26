import { gameStorage } from "./storage.js";
export function createBattleAudio() {
  let ctx = null,
    master = null,
    muted = gameStorage.getItem("warclash-muted") === "1",
    voices = 0,
    suspended = false;
  const button = document.createElement("button");
  button.id = "soundtoggle";
  button.title = "切換戰場音效";
  button.setAttribute("aria-label", "切換戰場音效");
  button.textContent = muted ? "音效：關" : "音效：開";
  button.style.cssText = "font-size:11px;white-space:nowrap;padding:8px";
  document
    .querySelector("header")
    .insertBefore(button, document.querySelector("#pause"));
  function init() {
    if (ctx) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      ctx = new Audio();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.12;
      master.connect(ctx.destination);
    } catch {
      ctx = null;
    }
  }
  document.addEventListener(
    "pointerdown",
    () => {
      init();
      if (ctx?.state === "suspended" && !suspended)
        ctx.resume().catch(() => {});
    },
    { once: false },
  );
  button.onclick = () => {
    init();
    muted = !muted;
    gameStorage.setItem("warclash-muted", muted ? "1" : "0");
    button.textContent = muted ? "音效：關" : "音效：開";
    if (master)
      master.gain.setTargetAtTime(muted ? 0 : 0.12, ctx.currentTime, 0.04);
  };
  function play(low = false) {
    if (!ctx || muted || suspended || ctx.state !== "running" || voices >= 10)
      return;
    voices++;
    const now = ctx.currentTime,
      duration = low ? 0.48 : 0.1,
      osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.type = low ? "triangle" : "sawtooth";
    osc.frequency.setValueAtTime(low ? 95 : 250, now);
    osc.frequency.exponentialRampToValueAtTime(low ? 25 : 70, now + duration);
    gain.gain.setValueAtTime(low ? 0.6 : 0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + duration);
    osc.onended = () => {
      voices--;
      osc.disconnect();
      gain.disconnect();
    };
  }
  return {
    shot: () => play(false),
    explosion: () => play(true),
    setPaused(v) {
      if (v === suspended) return;
      suspended = v;
      if (ctx) {
        if (v) ctx.suspend().catch(() => {});
        else ctx.resume().catch(() => {});
      }
    },
  };
}
