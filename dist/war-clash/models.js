import * as THREE from "./vendor/three.module.js";
const cache = new Map(),
  materials = new Map();
const schemes = [
  { armor: "#5e6e50", shade: "#334033", metal: "#4c5952", mark: "#d4ee92" },
  { armor: "#a37b5a", shade: "#634636", metal: "#5c5b53", mark: "#f2a97e" },
  { armor: "#5f7c8a", shade: "#38505c", metal: "#4c5f68", mark: "#9edcf2" },
  { armor: "#8d7d57", shade: "#574d36", metal: "#5a5c4e", mark: "#edd482" },
];
const cube = new THREE.BoxGeometry(1, 1, 1),
  cylinder = new THREE.CylinderGeometry(1, 1, 1, 16),
  ball = new THREE.SphereGeometry(1, 12, 8);
function material(color) {
  if (!materials.has(color)) {
    const isGlass = color === "#4c707b" || color === "#4e707a" || color === "#65858b" || color === "#65858d" || color === "#759095";
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness: isGlass ? 0.22 : 0.72,
      metalness: isGlass ? 0.65 : 0.28,
    });
    if (
      schemes.some((p) => p.armor === color) &&
      typeof document !== "undefined"
    ) {
      const c = document.createElement("canvas");
      c.width = c.height = 256;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#d5d7c8";
      ctx.fillRect(0, 0, 256, 256);
      let n = 103;
      const r = () => {
        n = (n * 16807) % 2147483647;
        return n / 2147483647;
      };
      for (let i = 0; i < 35; i++) {
        const x = r() * 256,
          y = r() * 256;
        ctx.fillStyle = i % 3 ? "#8f9681" : "#b7bba3";
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let j = 0; j < 7; j++)
          ctx.lineTo(x + Math.sin(j) * r() * 60, y + Math.cos(j) * r() * 50);
        ctx.closePath();
        ctx.fill();
      }
      for (let i = 0; i < 10000; i++) {
        ctx.fillStyle = r() > 0.5 ? "#ffffff15" : "#00000016";
        ctx.fillRect(r() * 256, r() * 256, 1, 1);
      }
      const map = new THREE.CanvasTexture(c);
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(1.4, 1.4);
      m.map = map;
      m.bumpMap = map;
      m.bumpScale = 0.025;
    }
    materials.set(color, m);
  }
  return materials.get(color);
}
function part(g, x, y, z, w, h, d, color, geo = cube) {
  const m = new THREE.Mesh(geo, material(color));
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return m;
}
function beam(g, a, b, r, c) {
  const v = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
  const m = part(
    g,
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
    (a[2] + b[2]) / 2,
    r,
    v.length(),
    r,
    c,
    cylinder,
  );
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize());
  return m;
}
function shape(g, coords, depth, color, y = 0) {
  const s = new THREE.Shape();
  coords.forEach(([x, z], i) => (i ? s.lineTo(x, z) : s.moveTo(x, z)));
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.05,
    bevelThickness: 0.05,
  });
  geo.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(geo, material(color));
  m.position.y = y;
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return m;
}
function wheel(g, x, y, z, r, c) {
  const m = part(g, x, y, z, r, 0.19, r, c, cylinder);
  m.rotation.z = Math.PI / 2;
  return m;
}
function tracked(g, p, length = 3.5, width = 2) {
  part(g, 0, 0.7, 0, width, 0.55, length, p.armor);
  for (const x of [-width / 2, width / 2]) {
    part(g, x, 0.42, 0, 0.34, 0.63, length + 0.12, "#252c29");
    for (let i = 0; i < 6; i++)
      wheel(
        g,
        x + Math.sign(x) * 0.25,
        0.43,
        (i / 5 - 0.5) * (length - 0.35),
        0.28,
        p.metal,
      );
    for (let i = 0; i < 11; i++)
      part(g, x, 0.77, (i / 10 - 0.5) * length, 0.38, 0.08, 0.13, p.shade);
  }
  shape(
    g,
    [
      [-width / 2, -length / 2],
      [width / 2, -length / 2],
      [width * 0.55, length * 0.35],
      [width * 0.35, length / 2],
      [-width * 0.35, length / 2],
      [-width * 0.55, length * 0.35],
    ],
    0.5,
    p.armor,
    1.04,
  );
  for (let i = 0; i < 4; i++)
    part(
      g,
      (i % 2 ? 1 : -1) * 0.5,
      1.07,
      Math.floor(i / 2) * 1.25 - 0.7,
      0.55,
      0.035,
      0.4,
      p.shade,
    );
  part(g, 0, 1.13, 1, 0.9, 0.05, 0.65, p.metal);
}
function wheeled(g, p, length = 3.7, w = 1.9, axles = 3) {
  part(g, 0, 0.72, 0, w, 0.7, length, p.armor);
  for (let i = 0; i < axles; i++)
    for (const x of [-w / 2, w / 2]) {
      wheel(
        g,
        x,
        0.43,
        (i / (axles - 1) - 0.5) * (length - 0.7),
        0.43,
        "#252d2a",
      );
      wheel(
        g,
        x * 1.015,
        0.43,
        (i / (axles - 1) - 0.5) * (length - 0.7),
        0.2,
        p.metal,
      );
    }
  part(g, 0, 1.2, -length * 0.28, w * 0.91, 0.7, length * 0.35, p.armor);
  part(g, 0, 1.3, -length * 0.46, w * 0.75, 0.35, 0.035, "#65858b");
  for (const x of [-w * 0.36, w * 0.36])
    part(g, x, 0.82, -length / 2 - 0.03, 0.22, 0.13, 0.04, "#c6c6a9");
}
function tank(g, p, heavy = false) {
  const len = heavy ? 4.4 : 3.65, wid = heavy ? 2.45 : 2.1;
  tracked(g, p, len, wid);
  // Sloped front glacis armor & lower mudguards
  const glacis = part(g, 0, 1.05, -len * 0.44, wid * 0.88, 0.24, 0.72, p.armor);
  glacis.rotation.x = 0.38;
  for (const x of [-wid * 0.52, wid * 0.52]) {
    part(g, x, 0.86, 0, 0.14, 0.44, len * 0.94, p.shade);
    for (let i = 0; i < (heavy ? 6 : 4); i++) {
      part(g, x + Math.sign(x) * 0.08, 0.94, (i - (heavy ? 2.5 : 1.5)) * 0.62, 0.12, 0.34, 0.52, p.armor);
    }
  }
  // Rear engine deck louvers & twin auxiliary fuel drums
  for (let i = 0; i < 6; i++) {
    part(g, (i % 2 ? 1 : -1) * 0.52, 1.18, Math.floor(i / 2) * 0.3 + 0.82, 0.42, 0.045, 0.06, "#2c332f");
  }
  for (const x of [-0.62, 0.62]) {
    const drum = part(g, x, 1.14, len * 0.48, 0.24, 0.62, 0.24, p.shade, cylinder);
    drum.rotation.z = Math.PI / 2;
  }
  // Low-profile composite wedge turret
  shape(
    g,
    [
      [-0.55, -1.25],
      [0.55, -1.25],
      [1.12, -0.35],
      [1.06, 0.62],
      [0.72, 1.18],
      [-0.72, 1.18],
      [-1.06, 0.62],
      [-1.12, -0.35],
    ],
    heavy ? 0.58 : 0.5,
    p.armor,
    heavy ? 1.66 : 1.58,
  );
  // Turret bustle rack & ERA cheek plates
  part(g, 0, 1.48, 1.24, 1.28, 0.34, 0.26, p.metal);
  for (const x of [-0.88, 0.88]) {
    const cheek = part(g, x, 1.46, -0.78, 0.18, 0.38, 0.68, p.shade);
    cheek.rotation.y = x < 0 ? 0.48 : -0.48;
  }
  // Main cannon with mantlet, thermal sleeve, bore evacuator & muzzle reference sensor
  part(g, 0, 1.46, -1.25, 0.56, 0.36, 0.45, p.shade);
  const barrelLen = heavy ? 3.55 : 3.1;
  part(g, 0, 1.46, -1.35 - barrelLen / 2, 0.1, barrelLen, 0.1, p.metal, cylinder).rotation.x = Math.PI / 2;
  part(g, 0, 1.46, -2.55, 0.16, 0.55, 0.16, p.shade, cylinder).rotation.x = Math.PI / 2;
  part(g, 0, 1.46, -1.35 - barrelLen, 0.2, 0.2, 0.26, p.shade);
  // Commander CITV optic, hatch, remote weapon station & twin whip antennas
  part(g, 0.42, 1.82, -0.15, 0.26, 0.26, 0.26, "#4c707b", cylinder);
  part(g, -0.45, 1.72, 0.32, 0.32, 0.12, 0.32, p.metal, cylinder);
  part(g, -0.42, 1.98, 0.1, 0.1, 0.12, 0.88, "#2d3531");
  beam(g, [0.58, 1.72, 0.65], [0.62, 3.15, 0.72], 0.018, p.metal);
  beam(g, [-0.58, 1.72, 0.65], [-0.62, 2.85, 0.72], 0.016, p.metal);
  // Smoke grenade dischargers & headlights & faction stripe
  for (const x of [-0.94, 0.94]) {
    const smoke = part(g, x, 1.62, -0.32, 0.24, 0.14, 0.32, p.metal);
    smoke.rotation.x = -0.35;
    part(g, x * 0.85, 0.88, -len * 0.5, 0.22, 0.12, 0.05, "#e6e3be");
  }
  part(g, 0.96, 1.52, 0.25, 0.06, 0.22, 0.55, p.mark);
  part(g, -0.96, 1.52, 0.25, 0.06, 0.22, 0.55, p.mark);
}
function soldier(g, p, x = 0, z = 0, aa = false) {
  const h = new THREE.Group();
  // Torso, modular plate carrier, triple mag pouches, shoulder armor & tactical radio pack
  part(h, 0, 0.98, 0, 0.26, 0.38, 0.19, p.armor, ball);
  part(h, 0, 1.05, -0.08, 0.42, 0.46, 0.2, p.shade);
  for (let j = -1; j <= 1; j++) {
    part(h, j * 0.115, 0.98, -0.2, 0.085, 0.15, 0.085, p.armor);
  }
  for (const side of [-1, 1]) {
    part(h, side * 0.24, 1.21, 0, 0.13, 0.16, 0.18, p.shade);
  }
  part(h, 0, 1.05, 0.17, 0.36, 0.44, 0.2, p.shade);
  beam(h, [0.14, 1.24, 0.2], [0.16, 1.72, 0.22], 0.015, p.metal);
  // Head, FAST high-cut tactical helmet, NVG shroud, visor goggles, comms headset & strobe
  part(h, 0, 1.49, 0, 0.165, 0.21, 0.165, "#bfa184", ball);
  part(h, 0, 1.6, 0.01, 0.23, 0.145, 0.245, p.armor, ball);
  part(h, 0, 1.59, -0.19, 0.085, 0.09, 0.06, "#2c3430");
  part(h, 0, 1.51, -0.155, 0.265, 0.068, 0.055, "#4c707b");
  for (const side of [-1, 1]) {
    part(h, side * 0.19, 1.51, 0.02, 0.05, 0.09, 0.08, "#29312e");
  }
  part(h, 0, 1.7, 0.04, 0.07, 0.045, 0.05, p.mark);
  // Articulated legs with kneepads & combat boots
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.13, 0.7, 0);
    leg.userData.limb = true;
    leg.userData.phase = side > 0 ? Math.PI : 0;
    beam(leg, [0, 0, 0], [side * 0.04, -0.55, 0], 0.12, p.armor);
    part(leg, side * 0.04, -0.62, -0.08, 0.155, 0.175, 0.29, "#272e29");
    part(leg, 0, -0.28, -0.08, 0.135, 0.16, 0.065, "#2f3833");
    h.add(leg);
  }
  // Arms gripping modern tactical carbine / assault rifle
  beam(h, [-0.25, 1.2, 0], [-0.28, 0.97, -0.34], 0.1, p.armor);
  beam(h, [0.25, 1.2, 0], [0.06, 1.0, -0.46], 0.1, p.armor);
  part(h, -0.28, 0.97, -0.34, 0.08, 0.08, 0.095, "#bfa184", ball);
  part(h, 0.06, 1.0, -0.46, 0.08, 0.08, 0.095, "#bfa184", ball);
  // Detailed modern assault rifle: telescoping stock, upper/lower receiver, rail handguard, barrel, muzzle brake, curved mag, pistol grip, ACOG optic & PEQ laser
  const rx = -0.08;
  part(h, rx, 1.05, -0.14, 0.055, 0.125, 0.24, "#242b28"); // stock
  part(h, rx, 1.06, -0.42, 0.072, 0.115, 0.38, p.metal); // receiver
  part(h, rx, 1.06, -0.74, 0.062, 0.095, 0.34, "#2c3431"); // picatinny handguard
  part(h, rx, 1.07, -1.04, 0.026, 0.34, 0.026, "#1f2523", cylinder).rotation.x = Math.PI / 2; // barrel
  part(h, rx, 1.07, -1.22, 0.042, 0.08, 0.042, "#38413e", cylinder).rotation.x = Math.PI / 2; // muzzle brake / suppressor
  const mag = part(h, rx, 0.92, -0.46, 0.042, 0.21, 0.09, "#222926");
  mag.rotation.x = 0.22; // curved magazine
  const grip = part(h, rx, 0.94, -0.28, 0.042, 0.13, 0.06, "#222926");
  grip.rotation.x = -0.28; // pistol grip
  part(h, rx, 1.155, -0.42, 0.052, 0.065, 0.19, "#252c29"); // ACOG / holographic sight
  part(h, rx, 1.155, -0.52, 0.036, 0.042, 0.02, "#65858b"); // optic lens glint
  part(h, rx + 0.045, 1.09, -0.78, 0.035, 0.035, 0.11, p.shade); // side PEQ laser module
  if (aa) {
    // Detailed MANPADS shoulder-fired SAM launcher: launch tube, seeker cone, IFF antenna & gripstock
    const tube = part(h, 0.31, 1.32, -0.18, 0.14, 1.48, 0.14, p.shade, cylinder);
    tube.rotation.x = Math.PI / 2 - 0.24;
    part(h, 0.31, 1.49, -0.92, 0.21, 0.21, 0.16, p.mark);
    part(h, 0.31, 1.5, -1.01, 0.12, 0.12, 0.04, "#4c707b");
    part(h, 0.44, 1.42, -0.68, 0.18, 0.08, 0.22, p.metal); // IFF array
    part(h, 0.31, 1.2, -0.46, 0.09, 0.2, 0.16, "#272f2c"); // gripstock & BCU
  }
  h.position.set(x, 0, z);
  g.add(h);
}
function helicopter(g, p, type) {
  const heavy = type === "transportheli";
  part(g, 0, 0.9, 0, 0.85, 0.75, heavy ? 3.1 : 2.2, p.armor, ball);
  part(g, 0, 0.9, -0.8, 0.7, 0.55, 0.9, "#4e707a", ball);
  part(g, 0, 1.27, 0.4, 0.8, 0.35, 1.2, p.shade);
  beam(g, [0, 0.9, 1], [0, 1.3, 3.7], 0.17, p.armor);
  part(g, 0, 1.7, 3.7, 0.12, 0.85, 0.7, p.armor);
  part(g, 0, 1.3, 3.25, 1.5, 0.09, 0.4, p.armor);
  const rotor = new THREE.Group();
  rotor.position.set(0, 1.75, 0.1);
  for (let i = 0; i < 4; i++) {
    const b = part(rotor, 0, 0, -1.4, 0.12, 0.035, 2.8, "#2e3936");
    b.rotation.y = (i * Math.PI) / 2;
    b.position.set(
      Math.sin((i * Math.PI) / 2) * 1.4,
      0,
      Math.cos((i * Math.PI) / 2) * 1.4,
    );
  }
  g.add(rotor);
  rotor.userData.rotor = true;
  part(g, 0, 1.5, 0.1, 0.12, 0.5, 0.12, p.metal, cylinder);
  for (const x of [-0.65, 0.65]) {
    beam(g, [x * 0.7, 0.65, -0.7], [x, 0.13, -0.7], 0.07, p.metal);
    beam(g, [x * 0.7, 0.65, 0.7], [x, 0.13, 0.7], 0.07, p.metal);
    part(g, x, 0.13, 0, 0.08, 0.08, 2.5, p.shade);
  }
  // Nose FLIR electro-optical turret & twin engine exhaust pods
  part(g, 0, 0.62, -1.55, 0.28, 0.26, 0.28, "#283333", ball);
  for (const x of [-0.52, 0.52]) part(g, x, 1.25, 0.55, 0.24, 0.22, 0.95, p.metal);
  part(g, 0.12, 1.72, 3.7, 0.05, 0.68, 0.12, "#2a3532");
  if (type === "attackheli") {
    part(g, 0, 0.78, 0.15, 3.85, 0.13, 0.7, p.armor);
    for (const x of [-1.45, 1.45]) {
      part(g, x, 0.55, 0, 0.34, 0.34, 1.18, p.shade, cylinder).rotation.x =
        Math.PI / 2;
      part(g, x * 0.68, 0.52, -0.1, 0.12, 0.12, 1.05, p.mark);
      for (let j = 0; j < 3; j++)
        part(g, x + (j - 1) * 0.15, 0.48, -0.62, 0.08, 0.08, 0.05, p.metal);
    }
    part(g, 0, 0.4, -1.15, 0.14, 0.16, 1.35, p.metal);
  }
  if (heavy) {
    part(g, 0, 1, 0, 1.2, 0.9, 2.2, p.armor);
    for (const x of [-0.62, 0.62])
      for (let i = 0; i < 3; i++)
        part(g, x, 1.13, i * 0.5 - 0.5, 0.025, 0.25, 0.3, "#536e75");
  }
}
function aircraft(g, p, type) {
  if (type === "stealthjet") {
    // 5th-Gen Stealth Air-Superiority Fighter (angular chine fuselage, diamond delta wings, canted twin V-tails)
    part(g, 0, 0.42, 0, 1.25, 0.42, 5.8, "#334155");
    part(g, 0, 0.42, -3.2, 0.72, 0.34, 1.4, "#334155");
    part(g, 0, 0.68, -1.35, 0.56, 0.32, 1.45, "#93c5fd");
    part(g, 0, 0.4, 0.35, 5.6, 0.09, 2.25, p.shade);
    part(g, -0.78, 0.92, 2.25, 0.1, 1.15, 1.05, p.armor, undefined, [0, 0, 0.38]);
    part(g, 0.78, 0.92, 2.25, 0.1, 1.15, 1.05, p.armor, undefined, [0, 0, -0.38]);
    part(g, -0.36, 0.42, 2.95, 0.32, 0.24, 0.45, "#f59e0b");
    part(g, 0.36, 0.42, 2.95, 0.32, 0.24, 0.45, "#f59e0b");
    return;
  }
  if (type === "gunship") {
    // Heavy AC-130 Close Air Support Gunship (high-wing 4-turboprop fuselage + portside 105mm/40mm cannons)
    part(g, 0, 0.65, 0, 1.38, 1.25, 6.8, p.shade, cylinder, [Math.PI / 2, 0, 0]);
    part(g, 0, 0.65, -3.65, 1.1, 1.0, 1.25, p.armor, ball);
    part(g, 0, 0.85, -2.95, 0.85, 0.3, 0.95, "#759095");
    part(g, 0, 1.18, -0.25, 8.6, 0.16, 1.65, p.armor);
    for (const x of [-3.1, -1.65, 1.65, 3.1]) {
      part(g, x, 1.02, -0.95, 0.38, 0.38, 1.15, p.metal, cylinder, [Math.PI / 2, 0, 0]);
    }
    part(g, 0, 1.75, 2.95, 0.16, 1.9, 1.15, p.shade);
    part(g, 0, 1.15, 3.1, 3.4, 0.12, 0.85, p.armor);
    // Side-firing 105mm howitzer & 40mm Bofors barrels protruding port side
    beam(g, [-0.6, 0.48, -0.3], [-1.95, 0.22, -0.3], 0.1, "#f5be5b");
    beam(g, [-0.6, 0.52, 0.85], [-1.8, 0.28, 0.85], 0.08, p.metal);
    return;
  }
  if (type === "tanker") {
    part(g, 0, 0.55, 0, 1.05, 0.95, 7.2, p.armor, cylinder, [Math.PI / 2, 0, 0]);
    part(g, 0, 0.55, -3.9, 0.88, 0.78, 1.4, p.armor, ball);
    part(g, 0, 0.72, -3.2, 0.65, 0.25, 0.9, "#759095");
    part(g, 0, 0.52, -0.2, 8.2, 0.14, 1.75, p.shade);
    for (const x of [-2.1, 2.1]) {
      part(g, x, 0.26, -0.7, 0.52, 0.52, 1.55, p.metal, cylinder, [Math.PI / 2, 0, 0]);
    }
    for (const x of [-3.95, 3.95]) {
      part(g, x, 0.42, 0.15, 0.26, 0.26, 1.35, p.mark, cylinder, [Math.PI / 2, 0, 0]);
    }
    part(g, 0, 1.65, 3.1, 0.16, 1.85, 1.15, p.shade);
    part(g, 0, 2.48, 3.25, 3.2, 0.12, 0.85, p.armor);
    beam(g, [0, 0.32, 3.3], [0, -0.95, 5.4], 0.09, "#f5be5b");
    return;
  }
  const bomber = type === "bomber",
    drone = type === "drone",
    inter = type === "interceptor";
  shape(
    g,
    [
      [-0.12, -3.2],
      [0.25, -2.5],
      [0.42, 1.7],
      [0.16, 2.8],
      [-0.16, 2.8],
      [-0.42, 1.7],
      [-0.25, -2.5],
    ],
    0.3,
    p.armor,
    0.6,
  );
  shape(
    g,
    drone
      ? [
          [-5, 0.3],
          [5, 0.3],
          [5, 0.7],
          [-5, 0.7],
        ]
      : bomber
        ? [
            [-0.3, -1],
            [5, 1.8],
            [1.2, 2.2],
            [-1.2, 2.2],
            [-5, 1.8],
          ]
        : [
            [-0.2, -1],
            [3.8, 1.4],
            [1.1, 1.5],
            [-1.1, 1.5],
            [-3.8, 1.4],
          ],
    0.1,
    p.armor,
    0.55,
  );
  part(g, 0, 0.8, -1.5, 0.32, 0.2, 0.9, "#4c707b", ball);
  for (const x of [-0.35, 0.35]) {
    part(g, x, 0.55, 2.3, 0.24, 0.24, 0.7, p.metal, cylinder).rotation.x =
      Math.PI / 2;
    const tail = part(g, x, 0.95, 2, 0.07, 0.85, 0.9, p.shade);
    tail.rotation.z = x < 0 ? -0.25 : 0.25;
  }
  shape(
    g,
    [
      [-1.6, 1.6],
      [1.6, 1.6],
      [1.1, 2.4],
      [-1.1, 2.4],
    ],
    0.08,
    p.armor,
    0.6,
  );
  if (!drone) {
    for (const x of [-0.48, 0.48]) {
      part(g, x, 0.52, -0.65, 0.22, 0.24, 1.4, p.shade);
      part(g, x * 0.73, 0.55, 2.68, 0.18, 0.18, 0.14, "#f4a65a", cylinder).rotation.x = Math.PI / 2;
    }
    for (const x of [-1.55, 1.55]) {
      part(g, x, 0.32, 0.45, 0.12, 0.12, 1.45, p.metal);
      part(g, x, 0.32, -0.32, 0.16, 0.16, 0.32, p.mark);
    }
    for (const x of [-0.36, 0.36]) part(g, x, 1.25, 2.05, 0.09, 0.16, 0.72, p.mark);
  }
  if (bomber) g.scale.set(1.3, 1.15, 1.3);
  if (inter) g.scale.set(0.85, 1, 1.15);
  if (drone) {
    part(g, 0, 0.35, -1, 0.22, 0.22, 0.22, "#252f2e", ball);
    part(g, 0, 0.6, 2.8, 1.7, 0.06, 0.14, p.metal);
  }
}
function vessel(g, p, type) {
  const carrier = type === "carrier",
    cruiser = type === "cruiser",
    submarine = type === "submarine",
    dieselsub = type === "dieselsub",
    ssbn = type === "ssbn",
    midgetsub = type === "midgetsub",
    supplyship = type === "supplyship",
    landing = type === "landing",
    troopship = type === "troopship",
    destroyer = type === "destroyer";
  if (ssbn) {
    // Ballistic Missile Nuclear Submarine (SSBN): massive elongated hull + dorsal 16-tube VLS turtleback missile hump
    part(g, 0, 0.42, 0, 1.85, 1.38, 12.6, "#242e36", cylinder, [Math.PI / 2, 0, 0]);
    part(g, 0, 0.42, -6.9, 1.65, 1.25, 2.2, "#242e36", ball);
    part(g, 0, 0.42, 7.0, 1.35, 1.05, 2.6, "#1a2228", ball);
    // Raised dorsal ballistic missile deck hump
    part(g, 0, 1.18, 0.9, 1.38, 0.62, 6.4, p.shade);
    for (let mz = -1.6; mz <= 3.4; mz += 1.25) {
      part(g, -0.34, 1.52, mz, 0.34, 0.14, 0.34, p.mark, cylinder);
      part(g, 0.34, 1.52, mz, 0.34, 0.14, 0.34, p.mark, cylinder);
    }
    part(g, 0, 1.78, -3.2, 0.78, 1.55, 2.3, p.armor);
    part(g, 0, 1.82, -3.45, 2.45, 0.14, 0.56, p.metal);
    part(g, 0, 2.95, -3.3, 0.08, 1.2, 0.08, p.mark, cylinder);
    part(g, 0, 0.45, 7.2, 2.55, 0.14, 0.78, p.metal);
    part(g, 0, 0.55, 7.2, 0.16, 1.8, 0.78, p.metal);
    return;
  }
  if (midgetsub) {
    // Fast Special-Ops Midget Submarine (compact stealth teardrop hull + twin external torpedo tubes)
    part(g, 0, 0.24, 0, 0.92, 0.74, 5.2, "#2c3a42", cylinder, [Math.PI / 2, 0, 0]);
    part(g, 0, 0.24, -2.9, 0.82, 0.66, 1.1, "#2c3a42", ball);
    part(g, 0, 0.24, 3.0, 0.68, 0.54, 1.25, "#1d272e", ball);
    part(g, 0, 0.88, -0.45, 0.42, 0.76, 1.25, p.shade);
    part(g, -0.58, 0.22, -0.4, 0.22, 0.22, 2.6, p.mark, cylinder, [Math.PI / 2, 0, 0]);
    part(g, 0.58, 0.22, -0.4, 0.22, 0.22, 2.6, p.mark, cylinder, [Math.PI / 2, 0, 0]);
    return;
  }
  if (dieselsub) {
    // Conventional diesel-electric combat submarine (sleek compact hull, snorkel mast & forward torpedo bow)
    part(g, 0, 0.3, 0, 1.15, 0.92, 7.2, "#32404a", cylinder, [Math.PI / 2, 0, 0]);
    part(g, 0, 0.3, -4.0, 1.02, 0.82, 1.35, "#32404a", ball);
    part(g, 0, 0.3, 4.1, 0.85, 0.68, 1.6, "#232d35", ball);
    part(g, 0, 1.18, -0.8, 0.52, 1.05, 1.65, p.shade);
    part(g, 0, 1.98, -0.95, 0.06, 0.85, 0.06, p.mark, cylinder);
    part(g, 0, 0.32, 4.2, 1.65, 0.1, 0.5, p.metal);
    part(g, 0, 0.38, 4.2, 0.12, 1.1, 0.5, p.metal);
    return;
  }
  if (submarine) {
    // Nuclear attack submarine (stealth hull, conning sail, diving planes, mast & cruciform stern)
    part(g, 0, 0.36, 0, 1.48, 1.15, 9.8, "#2c363e", cylinder, [Math.PI / 2, 0, 0]);
    part(g, 0, 0.36, -5.4, 1.35, 1.05, 1.8, "#2c363e", ball);
    part(g, 0, 0.36, 5.5, 1.1, 0.85, 2.2, "#1f272d", ball);
    part(g, 0, 0.88, -0.2, 0.88, 0.25, 6.2, "#3a4650");
    part(g, 0, 1.48, -1.2, 0.66, 1.35, 2.1, p.shade);
    part(g, 0, 1.54, -1.45, 2.15, 0.12, 0.52, p.metal);
    part(g, 0, 2.52, -1.35, 0.08, 1.1, 0.08, p.mark, cylinder);
    part(g, 0.16, 2.35, -0.95, 0.06, 0.8, 0.06, p.metal, cylinder);
    part(g, 0, 0.38, 5.7, 2.1, 0.12, 0.65, p.metal);
    part(g, 0, 0.45, 5.7, 0.14, 1.45, 0.65, p.metal);
    return;
  }
  if (supplyship) {
    // Fast combat support replenishment ship (UNREP gantries, fuel tanks, cargo containers & helipad)
    shape(g, [[-1.6, -5.6], [0, -7.2], [1.6, -5.6], [1.75, 5.4], [1.25, 6.6], [-1.25, 6.6], [-1.75, 5.4]], 1.0, p.shade, 0.55);
    part(g, 0, 0.72, 0, 3.1, 0.2, 11.4, "#4b5962");
    part(g, 0, 1.85, 3.2, 2.45, 1.85, 2.9, p.armor);
    part(g, 0, 2.85, 2.65, 2.65, 0.48, 1.15, "#759095");
    part(g, -0.65, 3.15, 3.9, 0.42, 1.15, 0.42, p.metal, cylinder);
    part(g, 0.65, 3.15, 3.9, 0.42, 1.15, 0.42, p.metal, cylinder);
    for (const zPos of [-1.2, -4.0]) {
      part(g, -1.22, 2.25, zPos, 0.2, 2.55, 0.2, "#d8aa4c");
      part(g, 1.22, 2.25, zPos, 0.2, 2.55, 0.2, "#d8aa4c");
      part(g, 0, 3.45, zPos, 2.68, 0.22, 0.26, "#d8aa4c");
    }
    part(g, -0.68, 1.42, -2.55, 1.12, 1.12, 2.2, "#6c7c6e", cylinder, [Math.PI / 2, 0, 0]);
    part(g, 0.68, 1.42, -2.55, 1.12, 1.12, 2.2, "#8f5c3e", cylinder, [Math.PI / 2, 0, 0]);
    part(g, 0, 0.9, 5.4, 2.35, 0.08, 2.1, "#3b464e");
    part(g, 0, 0.94, 5.4, 1.15, 0.06, 0.14, "#f0c85a");
    return;
  }
  const l = carrier ? 20 : cruiser ? 14 : troopship ? 12.2 : landing ? 6.5 : destroyer ? 11 : 8,
    w = carrier ? 5.8 : cruiser ? 3.1 : troopship ? 3.6 : landing ? 3 : 2.5;
  shape(
    g,
    [
      [-w * 0.43, -l * 0.4],
      [0, -l * 0.55],
      [w * 0.43, -l * 0.4],
      [w * 0.5, l * 0.4],
      [w * 0.35, l * 0.5],
      [-w * 0.35, l * 0.5],
      [-w * 0.5, l * 0.4],
    ],
    0.9,
    p.shade,
    0.5,
  );
  part(g, 0, 0.65, 0, w * 0.85, 0.2, l * 0.85, p.armor);
  if (carrier) {
    part(g, 0, 0.83, 0, w * 1.06, 0.16, l, "#56605c");
    part(g, 1.9, 1.75, 2.2, 1.55, 1.9, 4.2, p.armor);
    part(g, 1.9, 2.95, 2.2, 1.75, 0.52, 3.1, "#759095");
    part(g, 1.9, 3.55, 2.6, 1.1, 0.65, 1.3, p.shade);
    part(g, 1.12, 2.4, 2.2, 0.08, 0.55, 1.1, p.mark);
    beam(g, [1.9, 3.85, 2.6], [1.9, 5.4, 2.6], 0.09, p.metal);
    part(g, 1.9, 4.9, 2.6, 1.5, 0.14, 0.28, p.metal);
    for (let i = -8; i < 9; i += 2) {
      part(g, -0.9, 0.93, i, 0.12, 0.02, 0.8, "#e6e8c8");
      part(g, 0.55, 0.93, i, 0.08, 0.02, 0.65, "#c9b879");
    }
    for (const z of [-4, 0, 4]) {
      const jet = new THREE.Group();
      aircraft(jet, p, "jet");
      jet.scale.setScalar(0.4);
      jet.position.set(1, 0.95, z);
      jet.rotation.y = -0.3;
      g.add(jet);
    }
  } else if (cruiser) {
    // Aegis Guided-Missile Cruiser: dual 127mm turrets, forward & aft VLS decks, SPY-1 radar tower
    part(g, 0, 1.52, 0.3, w * 0.72, 1.45, l * 0.42, p.armor);
    part(g, 0, 2.75, -0.45, w * 0.56, 1.25, l * 0.22, p.shade);
    part(g, 0, 2.85, -1.95, w * 0.6, 0.52, 0.14, "#b8cbd6");
    part(g, -w * 0.29, 2.85, -0.55, 0.14, 0.52, 1.1, "#b8cbd6");
    part(g, w * 0.29, 2.85, -0.55, 0.14, 0.52, 1.1, "#b8cbd6");
    beam(g, [0, 3.35, -0.2], [0, 5.35, -0.2], 0.14, p.metal);
    part(g, 0, 4.7, -0.2, 1.45, 0.14, 0.24, p.metal);
    part(g, 0, 3.6, 0.95, 0.58, 0.58, 0.58, "#dce5ec", ball);
    for (const [zGun, dir] of [[-l * 0.34, -1], [l * 0.35, 1]]) {
      part(g, 0, 1.25, zGun, 0.95, 0.56, 1.15, p.armor);
      beam(g, [0, 1.38, zGun], [0, 1.46, zGun + dir * 1.9], 0.09, p.metal);
    }
    part(g, 0, 1.05, -l * 0.21, 1.55, 0.24, 1.75, p.metal);
    part(g, 0, 1.05, l * 0.23, 1.55, 0.24, 1.55, p.metal);
  } else if (troopship) {
    // Dedicated Naval Troop Transport (軍隊運輸艦): high-capacity troop superstructure, twin davit landing craft, cargo cranes & stern helipad
    part(g, 0, 1.48, 0.8, w * 0.78, 1.38, l * 0.48, p.armor);
    part(g, 0, 2.38, 1.6, w * 0.68, 0.95, l * 0.24, p.shade);
    part(g, 0, 2.65, 0.42, w * 0.64, 0.36, 0.14, "#8fb2ba");
    beam(g, [0, 2.85, 1.5], [0, 4.75, 1.5], 0.1, p.metal);
    part(g, 0, 4.25, 1.5, 1.35, 0.12, 0.22, p.metal);
    // Twin port & starboard davit landing boats
    for (const sx of [-w * 0.44, w * 0.44]) {
      for (const sz of [-1.8, 0.2]) {
        part(g, sx, 1.58, sz, 0.52, 0.42, 1.45, p.mark);
      }
    }
    // Forward troop/vehicle deck & twin cranes
    part(g, 0, 0.96, -l * 0.24, w * 0.76, 0.16, l * 0.32, "#6a746c");
    beam(g, [-0.85, 1.05, -2.3], [-0.45, 2.45, -3.5], 0.08, p.metal);
    beam(g, [0.85, 1.05, -2.3], [0.45, 2.45, -3.5], 0.08, p.metal);
    // Stern helipad with H marking
    part(g, 0, 0.94, l * 0.36, w * 0.78, 0.12, 2.35, "#465156");
    part(g, 0, 1.01, l * 0.36, 1.15, 0.03, 0.12, "#f0d46b");
    part(g, -0.5, 1.01, l * 0.36, 0.12, 0.03, 1.1, "#f0d46b");
    part(g, 0.5, 1.01, l * 0.36, 0.12, 0.03, 1.1, "#f0d46b");
  } else if (landing) {
    part(g, 0, 0.95, 0, 2.6, 0.2, 4.5, "#747f73");
    for (const x of [-1.3, 1.3]) part(g, x, 1.2, 0, 0.2, 0.7, 5, p.armor);
    part(g, 0, 1.4, 2, 2.6, 1, 1, p.armor);
    const ramp = part(g, 0, 0.7, -2.8, 2.6, 0.1, 1.4, p.shade);
    ramp.rotation.x = 0.35;
    const vehicle = new THREE.Group();
    wheeled(vehicle, p, 2.5, 1.3, 2);
    vehicle.scale.setScalar(0.65);
    vehicle.position.y = 1;
    g.add(vehicle);
  } else {
    // Stealth superstructure, bridge glazing, phased-array mast, VLS deck & stern helipad
    part(g, 0, 1.42, 0.5, 1.72, 1.35, 3.2, p.armor);
    part(g, 0, 2.18, 0.15, 1.76, 0.42, 1.15, "#65858d");
    part(g, 0, 2.58, 0.65, 1.15, 0.55, 1.35, p.shade);
    for (const x of [-0.6, 0.6]) part(g, x, 2.6, 0.65, 0.06, 0.32, 0.45, p.mark);
    beam(g, [0, 2.8, 0.8], [0, 5.0, 0.8], 0.09, p.metal);
    part(g, 0, 4.2, 0.8, 2.1, 0.12, 0.38, p.shade);
    part(g, 0, 1.15, -2.1, 0.92, 0.55, 0.95, p.armor);
    part(g, 0, 1.45, -2.9, 0.13, 0.13, 1.55, p.metal);
    // VLS missile cells forward of bridge
    for (let i = 0; i < (destroyer ? 8 : 4); i++) {
      part(g, ((i % 2) - 0.5) * 0.55, 0.88, -1.1 + Math.floor(i / 2) * 0.42, 0.4, 0.18, 0.34, p.metal);
    }
    // Stern helipad with H marking
    part(g, 0, 0.8, l * 0.34, w * 0.72, 0.1, l * 0.24, "#4b5652");
    part(g, 0, 0.86, l * 0.34, 0.75, 0.02, 0.12, "#e2e6c8");
    for (const x of [-0.34, 0.34]) part(g, x, 0.86, l * 0.34, 0.12, 0.02, 0.75, "#e2e6c8");
  }
}
const vertexMaterial = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.78,
  metalness: 0.2,
});
function optimize(root) {
  root.updateMatrixWorld(true);
  const buckets = new Map(),
    dynamic = [];
  function walk(o) {
    if (o.userData.rotor || o.userData.limb) {
      dynamic.push(o);
      return;
    }
    if (o.isMesh) {
      const key = o.material.map ? o.material.uuid : "solid";
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          material: o.material.map ? o.material : vertexMaterial,
          geometries: [],
        };
        buckets.set(key, bucket);
      }
      const geo = (
        o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
      ).applyMatrix4(o.matrixWorld);
      if (!o.material.map) {
        const colors = new Float32Array(geo.attributes.position.count * 3),
          c = o.material.color;
        for (let i = 0; i < colors.length; i += 3) {
          colors[i] = c.r;
          colors[i + 1] = c.g;
          colors[i + 2] = c.b;
        }
        geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      }
      bucket.geometries.push(geo);
    }
    for (const child of o.children) walk(child);
  }
  walk(root);
  const out = new THREE.Group();
  for (const bucket of buckets.values()) {
    const geo = new THREE.BufferGeometry();
    for (const name of ["position", "normal", "uv", "color"]) {
      const list = bucket.geometries;
      if (!list.every((g) => g.attributes[name])) continue;
      const total = list.reduce(
          (a, g) => a + g.attributes[name].array.length,
          0,
        ),
        data = new Float32Array(total);
      let cursor = 0;
      for (const g of list) {
        data.set(g.attributes[name].array, cursor);
        cursor += g.attributes[name].array.length;
      }
      geo.setAttribute(
        name,
        new THREE.BufferAttribute(data, name === "uv" ? 2 : 3),
      );
    }
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, bucket.material);
    mesh.castShadow = mesh.receiveShadow = true;
    out.add(mesh);
    bucket.geometries.forEach((g) => g.dispose());
  }
  for (const r of dynamic) {
    const temp = new THREE.Group();
    for (const child of r.children) temp.add(child.clone(true));
    const m = optimize(temp);
    m.userData = { ...r.userData };
    m.position.copy(r.getWorldPosition(new THREE.Vector3()));
    m.quaternion.copy(r.getWorldQuaternion(new THREE.Quaternion()));
    out.add(m);
  }
  return out;
}
export function createMilitaryModel(type, faction = 0) {
  const key = type + ":" + faction;
  if (cache.has(key)) return cache.get(key).clone(true);
  const p = schemes[faction % schemes.length],
    g = new THREE.Group();
  if (["tank", "heavy"].includes(type)) tank(g, p, type === "heavy");
  else if (type === "flametank") {
    tank(g, p, false);
    // Armored siege dozer blade + twin pressurized napalm fuel tanks on rear deck
    part(g, 0, 0.52, -2.55, 2.55, 0.72, 0.25, p.metal);
    part(g, -0.58, 1.18, 1.55, 0.56, 0.56, 1.45, "#dc2626", cylinder, [Math.PI / 2, 0, 0]);
    part(g, 0.58, 1.18, 1.55, 0.56, 0.56, 1.45, "#dc2626", cylinder, [Math.PI / 2, 0, 0]);
  } else if (type === "railguntank") {
    tank(g, p, true);
    // Twin glowing electromagnetic rail barrels + rear high-voltage capacitor bank
    beam(g, [-0.24, 1.62, -1.1], [-0.24, 1.66, -4.45], 0.11, "#38bdf8");
    beam(g, [0.24, 1.62, -1.1], [0.24, 1.66, -4.45], 0.11, "#38bdf8");
    part(g, 0, 1.55, 1.65, 1.45, 0.52, 0.95, "#0ea5e9");
  }
  else if (
    [
      "apc",
      "recon",
      "transport",
      "aa",
      "sam",
      "radartruck",
      "longmissile",
      "artillery",
      "truck",
      "recovery",
      "ifv",
      "mlrs",
      "humvee",
    ].includes(type)
  ) {
    if (type === "artillery" || type === "ifv") tracked(g, p, type === "ifv" ? 4.1 : 4.3, 2.2);
    else
      wheeled(
        g,
        p,
        type === "longmissile" ? 6 : type === "truck" ? 4.5 : 3.8,
        type === "longmissile" ? 2.1 : 1.9,
        type === "recon" ? 2 : type === "longmissile" ? 4 : 3,
      );
    if (type === "apc") {
      part(g, 0, 1.55, 0.3, 0.9, 0.45, 1.1, p.armor);
      part(g, 0, 1.7, -0.7, 0.09, 0.09, 1.6, p.metal);
    }
    if (type === "recon") {
      part(g, 0, 1.6, 0.5, 0.7, 0.4, 0.7, p.armor);
      beam(g, [0.5, 1.7, 1], [0.5, 3, 1], 0.025, p.metal);
      part(g, 0, 1.75, -0.5, 0.08, 0.08, 1.3, p.metal);
    }
    if (type === "transport") {
      part(g, 0, 1.45, 0.6, 1.75, 0.8, 2.1, p.armor);
      for (const x of [-0.89, 0.89])
        for (let i = 0; i < 3; i++)
          part(g, x, 1.5, i * 0.6, 0.035, 0.25, 0.35, "#586e71");
      part(g, 0, 1.94, 1, 0.5, 0.08, 0.5, p.shade);
    }
    if (type === "aa") {
      part(g, 0, 1.55, 0.4, 1.3, 0.55, 1.5, p.armor);
      for (const x of [-0.42, -0.2, 0.2, 0.42])
        beam(g, [x, 1.7, 0.2], [x, 2.8, -1.4], 0.065, p.metal);
      part(g, 0, 2.1, 1, 0.7, 0.5, 0.2, p.shade);
    }
    if (type === "sam")
      for (const x of [-0.6, 0, 0.6]) {
        const tube = part(g, x, 1.9, 0.3, 0.42, 0.42, 3, p.shade);
        tube.rotation.x = -0.45;
        part(g, x, 2.55, -1.1, 0.3, 0.3, 0.25, p.mark);
      }
    if (type === "radartruck") {
      beam(g, [0, 1.3, 0.5], [0, 3.3, 0.5], 0.1, p.metal);
      const dish = part(g, 0, 3.5, 0.5, 2, 0.9, 0.15, p.armor);
      dish.rotation.x = -0.25;
      for (let i = -2; i <= 2; i++)
        part(g, i * 0.35, 3.5, 0.4, 0.03, 0.85, 0.03, p.shade);
    }
    if (type === "longmissile") {
      part(g, 0, 1.8, 0.3, 1.8, 0.6, 4.5, p.shade);
      for (const x of [-0.45, 0.45]) {
        part(g, x, 2, 0.2, 0.3, 0.3, 4.5, p.armor, cylinder).rotation.x =
          Math.PI / 2;
        part(
          g,
          x,
          2,
          -2.2,
          0.3,
          0.3,
          0.6,
          p.mark,
          new THREE.ConeGeometry(1, 1, 12),
        ).rotation.x = -Math.PI / 2;
      }
    }
    if (type === "artillery") {
      part(g, 0, 1.65, 0.85, 1.85, 1.18, 2.15, p.armor);
      part(g, 0, 1.72, 1.95, 1.6, 0.42, 0.22, p.shade);
      part(g, 0, 1.25, -1.6, 0.5, 0.45, 0.35, p.metal);
      beam(g, [0, 1.95, 0.2], [0, 3.25, -3.9], 0.18, p.metal);
      part(g, 0, 2.55, -1.65, 0.28, 0.28, 0.8, p.shade);
    }
    if (type === "truck") {
      part(g, 0, 1.62, 0.65, 1.76, 1.14, 2.6, p.shade);
      for (let i = 0; i < 5; i++)
        part(g, 0, 2.21, i * 0.55 - 0.45, 1.84, 0.08, 0.07, p.armor);
      part(g, 0, 1.72, -1.1, 0.65, 0.14, 0.18, p.mark);
    }
    if (type === "recovery") {
      part(g, 0, 1.52, 0.55, 1.62, 0.68, 2.15, p.armor);
      part(g, 0, 1.92, -0.95, 0.95, 0.14, 0.2, "#f5be5b");
      beam(g, [0, 1.82, 0.6], [0, 3.35, 1.8], 0.2, p.mark);
      beam(g, [0, 3.35, 1.8], [0, 1.35, 2.9], 0.05, p.metal);
      for (const x of [-0.88, 0.88]) part(g, x, 0.65, 1.65, 0.22, 0.72, 0.26, p.metal);
    }
    if (type === "ifv") {
      part(g, 0, 1.32, -0.15, 1.42, 0.62, 1.65, p.armor);
      beam(g, [0, 1.42, -0.75], [0, 1.48, -2.95], 0.08, p.metal);
      part(g, 0.88, 1.46, -0.1, 0.36, 0.38, 1.15, p.mark);
      part(g, -0.45, 1.72, -0.4, 0.26, 0.22, 0.26, "#7fd0e8");
    }
    if (type === "mlrs") {
      part(g, 0, 1.42, -1.25, 1.85, 0.96, 1.35, p.armor);
      part(g, 0, 1.56, -1.94, 1.55, 0.38, 0.1, "#759095");
      part(g, 0, 2.02, 0.75, 1.68, 1.02, 2.55, p.mark, undefined, [0.52, 0, 0]);
      for (const rx of [-0.46, 0, 0.46])
        part(g, rx, 2.15, 0.78, 0.26, 0.26, 2.65, p.metal, cylinder, [Math.PI / 2 + 0.52, 0, 0]);
    }
    if (type === "humvee") {
      part(g, 0, 1.24, 0.1, 1.58, 0.76, 1.85, p.armor);
      part(g, 0, 1.32, -0.84, 1.42, 0.34, 0.09, "#759095");
      part(g, 0, 1.74, 0.08, 0.76, 0.26, 0.76, p.mark, cylinder);
      beam(g, [0, 1.88, 0.05], [0, 1.92, -1.28], 0.06, p.metal);
    }
  } else if (["infantry", "aainfantry"].includes(type)) {
    for (let i = 0; i < 3; i++)
      soldier(g, p, (i - 1) * 0.9, (i % 2) * 0.8, type === "aainfantry");
  } else if (["heli", "attackheli", "transportheli"].includes(type))
    helicopter(g, p, type);
  else if (["jet", "interceptor", "bomber", "drone", "tanker", "stealthjet", "gunship"].includes(type))
    aircraft(g, p, type);
  else vessel(g, p, type);
  const result = optimize(g);
  result.userData.type = type;
  cache.set(key, result);
  return result.clone(true);
}

export { optimize as optimizeStatic };
