import { gameStorage } from "./storage.js";

const SHOT_FILES = [
  "battle-shot-1.wav",
  "battle-shot-2.wav",
  "battle-shot-3.wav",
  "battle-shot-4.wav",
];
const MAX_VOICES = 10;

export function createBattleAudio() {
  let ctx = null,
    master = null,
    muted = gameStorage.getItem("warclash-muted") === "1",
    voices = 0,
    suspended = false,
    soundsPromise = null,
    sounds = { shots: [], explosion: null },
    lastShotAt = -Infinity,
    lastExplosionAt = -Infinity,
    lastShotIndex = -1;

  const button = document.createElement("button");
  button.id = "soundtoggle";
  button.title = "切換戰場音效";
  button.setAttribute("aria-label", "切換戰場音效");
  button.textContent = muted ? "音效：關" : "音效：開";
  button.style.cssText = "font-size:11px;white-space:nowrap;padding:8px";
  document
    .querySelector("header")
    .insertBefore(button, document.querySelector("#pause"));

  function loadSounds() {
    if (soundsPromise || !ctx) return soundsPromise;
    const decode = async (file) => {
      const response = await fetch(new URL(`./assets/audio/${file}`, import.meta.url));
      if (!response.ok) throw new Error(`Audio file unavailable: ${file}`);
      return ctx.decodeAudioData(await response.arrayBuffer());
    };
    soundsPromise = Promise.all([
      ...SHOT_FILES.map((file) => decode(file).catch(() => null)),
      decode("battle-explosion.wav").catch(() => null),
    ]).then((buffers) => {
      sounds = {
        shots: buffers.slice(0, SHOT_FILES.length).filter(Boolean),
        explosion: buffers[SHOT_FILES.length],
      };
      return sounds;
    });
    return soundsPromise;
  }

  function init() {
    if (ctx) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      ctx = new Audio();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.2;
      master.connect(ctx.destination);
      loadSounds();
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
      master.gain.setTargetAtTime(muted ? 0 : 0.2, ctx.currentTime, 0.04);
  };

  function playBuffer(buffer, volume) {
    if (
      !buffer ||
      !ctx ||
      !master ||
      muted ||
      suspended ||
      ctx.state !== "running" ||
      voices >= MAX_VOICES
    )
      return false;
    voices++;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.setValueAtTime(0.88 + Math.random() * 0.24, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.008);
    gain.gain.setValueAtTime(volume, now + Math.min(buffer.duration * 0.12, 0.04));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + buffer.duration);
    source.connect(gain);
    gain.connect(master);
    source.onended = () => {
      voices = Math.max(0, voices - 1);
      source.disconnect();
      gain.disconnect();
    };
    source.start(now);
    return true;
  }

  function playFallback(low = false) {
    if (!ctx || !master || muted || suspended || ctx.state !== "running" || voices >= MAX_VOICES)
      return;
    voices++;
    const now = ctx.currentTime;
    const duration = low ? 0.34 : 0.075;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = low ? "triangle" : "square";
    osc.frequency.setValueAtTime(low ? 78 : 340, now);
    osc.frequency.exponentialRampToValueAtTime(low ? 28 : 95, now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(low ? 0.24 : 0.12, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.onended = () => {
      voices = Math.max(0, voices - 1);
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(now);
    osc.stop(now + duration);
  }

  function chooseShot() {
    if (sounds.shots.length === 0) return null;
    if (sounds.shots.length === 1) return sounds.shots[0];
    let index = Math.floor(Math.random() * sounds.shots.length);
    if (index === lastShotIndex) index = (index + 1) % sounds.shots.length;
    lastShotIndex = index;
    return sounds.shots[index];
  }

  function shot() {
    const now = performance.now();
    if (now - lastShotAt < 75) return;
    lastShotAt = now;
    init();
    const buffer = chooseShot();
    if (!playBuffer(buffer, 0.2)) playFallback(false);
  }

  function explosion() {
    const now = performance.now();
    if (now - lastExplosionAt < 220) return;
    lastExplosionAt = now;
    init();
    if (!playBuffer(sounds.explosion, 0.27)) playFallback(true);
  }

  return {
    shot,
    explosion,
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
