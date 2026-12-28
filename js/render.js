import * as THREE from 'three';
import { STEP, WALL, corners, DIRS, CUP_R } from './physics.js';
import { LEVELS } from './levels.js';

const THEMES = [
  { sky: ['#5cc3f2', '#d8f3ff'], fog: '#cfeefb', ground: '#5fb04a', hazard: '#2f9fe0', tile: ['#79d35a', '#6bc64e'], side: '#8a5a35', wall: '#fff3da', trim: '#e8553d', block: '#e8553d', sand: ['#f0d58c', '#e9cb7c'], sun: '#fff4d6', amb: 1.15 },
  { sky: ['#f2935c', '#ffe3b3'], fog: '#fbd6a4', ground: '#e0a35c', hazard: '#6b2d22', tile: ['#e9bf6d', '#e0b35f'], side: '#a8512f', wall: '#c4623a', trim: '#1f8a8a', block: '#a8472c', sand: ['#fbe6b0', '#f5dc9f'], sun: '#ffe1b0', amb: 1.05 },
  { sky: ['#1c0f24', '#7a2620'], fog: '#4a1a1c', ground: '#ff5a1f', hazard: null, tile: ['#8783a0', '#7a7693'], side: '#3a3144', wall: '#c3bbdc', trim: '#ffb02e', block: '#4a4060', sand: ['#8c7d78', '#83746f'], sun: '#ffd0a6', amb: 1.5 },
];
const col = c => new THREE.Color(c);
const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const rng = s => () => (s = Math.imul(s ^ s >>> 15, 2246822507) + 0x9e3779b9 | 0, ((s ^ s >>> 13) >>> 0) / 4294967296);
const lam = (color, o = {}) => new THREE.MeshLambertMaterial({ color, ...o });

function prismGeo(c, local) { // outward-facing triangles for any prism
  const cs = local ? corners({ ...c, o: [0, 0, 0], U: [1, 0, 0], V: [0, 1, 0], W: [0, 0, 1] }) : corners(c), n = c.poly.length, pos = [], ctr = [0, 1, 2].map(i => cs.reduce((a, p) => a + p[i], 0) / cs.length);
  const tri = (a, b, d) => {
    const u = b.map((v, i) => v - a[i]), w = d.map((v, i) => v - a[i]), nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    if (nn.reduce((s, v, i) => s + v * (a[i] - ctr[i]), 0) < 0) pos.push(...a, ...d, ...b); else pos.push(...a, ...b, ...d);
  };
  for (let i = 1; i < n - 1; i++) { tri(cs[0], cs[i], cs[i + 1]); tri(cs[n], cs[n + i], cs[n + i + 1]); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(cs[i], cs[j], cs[n + j]); tri(cs[i], cs[n + j], cs[n + i]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
function mergeGeo(list) { const pos = [], nor = []; for (const g of list) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g; }

export class Renderer {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(50, 1, 0.3, 260);
    this.hemi = new THREE.HemisphereLight('#fff', '#777', 1); this.sun = new THREE.DirectionalLight('#fff', 2.1); this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.ballGeo = new THREE.SphereGeometry(1, 28, 20); this.parts = []; this.balls = new Map(); this.pos = new THREE.Vector3(0, 20, 20); this.look = new THREE.Vector3(); this.camYaw = 0; this.shake = 0; this.t = 0;
    this.partMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial(), 400); this.partMesh.frustumCulled = false; this.partMesh.setColorAt(0, col('#fff')); this.scene.add(this.partMesh);
    this.boxTex = canvasTex(128, 128, (g, w) => { g.fillStyle = '#ffc531'; g.fillRect(0, 0, w, w); g.strokeStyle = '#0e1f45'; g.lineWidth = 12; g.strokeRect(6, 6, w - 12, w - 12); g.fillStyle = '#0e1f45'; g.font = '92px "Lilita One", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', w / 2, w / 2 + 6); });
    this.chev = canvasTex(64, 128, (g, w, h) => { g.strokeStyle = '#fff'; g.lineWidth = 12; g.lineCap = 'round'; g.lineJoin = 'round'; for (const y of [40, 104]) { g.beginPath(); g.moveTo(12, y); g.lineTo(32, y - 24); g.lineTo(52, y); g.stroke(); } }); this.chev.wrapS = this.chev.wrapT = THREE.RepeatWrapping;
    this.swirl = canvasTex(128, 128, (g, w) => { g.translate(64, 64); for (let a = 0; a < 5; a++) { g.rotate(Math.PI * 0.4); g.strokeStyle = '#fff'; g.lineWidth = 7; g.beginPath(); for (let i = 0; i < 40; i++) { const q = i / 40 * 2.6, d = 6 + i * 1.4; g.lineTo(Math.cos(q) * d, Math.sin(q) * d); } g.stroke(); } });
    // aim arrow
    this.arrow = new THREE.Group(); this.dots = [];
    for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(new THREE.CircleGeometry(0.09, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, depthTest: false })); m.renderOrder = 5; this.dots.push(m); this.arrow.add(m); }
    const s = new THREE.Shape(); s.moveTo(0, 0.5); s.lineTo(0.36, -0.12); s.lineTo(0, 0.05); s.lineTo(-0.36, -0.12);
    this.tip = new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, depthTest: false })); this.tip.renderOrder = 6; this.arrow.add(this.tip); this.scene.add(this.arrow); this.arrow.visible = false;
    addEventListener('resize', () => this.size()); this.size();
  }
  size() { const w = innerWidth, h = innerHeight; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.fov = w < h ? 70 : 50; this.cam.updateProjectionMatrix(); }

  load(world) {
    if (this.g) { this.scene.remove(this.g); this.g.traverse(o => { if (o.geometry && o.geometry !== this.ballGeo) o.geometry.dispose(); if (o.material && !o.material.keep) [].concat(o.material).forEach(m => m.dispose()); }); }
    this.world = world; this.balls.clear(); this.parts.length = 0; this.anim = []; this.tw = new Map(); this.bm = new Map();
    const g = this.g = new THREE.Group(), th = this.th = THEMES[world.level.set], S = this.scene; S.add(g);
    S.background = canvasTex(4, 256, (c, w, h) => { const q = c.createLinearGradient(0, 0, 0, h); q.addColorStop(0, th.sky[0]); q.addColorStop(0.62, th.sky[1]); c.fillStyle = q; c.fillRect(0, 0, w, h); });
    S.fog = new THREE.Fog(th.fog, 45, 130); this.hemi.color.set('#ffffff'); this.hemi.groundColor.set(th.ground); this.hemi.intensity = th.amb; this.sun.color.set(th.sun);
    const ex = world.cols + 3, ez = world.rows + 3, R = Math.max(ex, ez) + 2; this.R = R;
    this.sun.position.set(-R * 0.7, R * 1.3, R * 0.45); const c = this.sun.shadow.camera; c.left = c.bottom = -R; c.right = c.top = R; c.near = 1; c.far = R * 3.5; c.updateProjectionMatrix();
    const add = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };
    this.addMesh = add;
    // ground, or a lava sea
    const lava = world.level.set === 2;
    if (lava) {
      this.lava = new THREE.ShaderMaterial({ uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){vec4 w=modelMatrix*vec4(position,1.);u=w.xz;gl_Position=projectionMatrix*viewMatrix*w;}',
        fragmentShader: 'varying vec2 u;uniform float t;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}void main(){vec2 p=u*.32;float a=n(p+vec2(t*.12,n(p*1.7-t*.08)*2.));a=a*.65+.35*n(p*2.7-t*.15);vec3 c=mix(vec3(.98,.5,.07),vec3(.66,.11,.02),smoothstep(.2,.42,a));c=mix(c,vec3(.17,.04,.05),smoothstep(.44,.62,a));float d=length(u)/110.;gl_FragColor=vec4(mix(c,vec3(.12,.02,.025),clamp(d*d*2.,0.,1.)),1.);\n#include <colorspace_fragment>\n}' });
      const m = new THREE.Mesh(new THREE.CircleGeometry(130, 48).rotateX(-Math.PI / 2), this.lava); m.position.y = -0.78; g.add(m); this.anim.push(t => { this.lava.uniforms.t.value = t; });
    } else { const m = add(new THREE.CircleGeometry(130, 48).rotateX(-Math.PI / 2), lam(th.ground), false); m.position.y = -0.95; }
    // hazard pools
    if (!lava) { const l = []; for (const a of world.cells.flat()) if (a.ch === '~') { const q = new THREE.PlaneGeometry(2, 2).toNonIndexed(); q.rotateX(-Math.PI / 2); q.translate(a.x, -0.72, a.z); l.push(q); } if (l.length) add(mergeGeo(l), lam(th.hazard), false); }
    // solids
    const of = f => world.statics.filter(f).map(c => prismGeo(c));
    add(mergeGeo(of(c => c.kind === 'floor')), lam(th.side, { flatShading: true }));
    const walls = of(c => c.kind === 'wall'); if (walls.length) add(mergeGeo(walls), lam(th.wall));
    const blocks = of(c => c.block); if (blocks.length) add(mergeGeo(blocks), lam(th.block));
    for (const c of world.statics.filter(c => c.bumper)) {
      const x = (c.lo[0] + c.hi[0]) / 2, z = (c.lo[2] + c.hi[2]) / 2, b = new THREE.Group();
      const m1 = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.62, 28), lam('#f7f7ff')), m2 = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.2, 28), lam('#ff3d68', { emissive: '#ff1f50', emissiveIntensity: 0.35 })), m3 = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 10, 0, 6.3, 0, 1.4), lam('#ffd23f'));
      m1.position.y = 0.3; m2.position.y = 0.5; m3.position.y = 0.5; b.add(m1, m2, m3); b.position.set(x, c.lo[1] + 0.05, z); b.traverse(o => { o.castShadow = true; }); g.add(b); c.bump = 0;
      this.anim.push((t, dt) => { c.bump = Math.max(0, c.bump - dt * 5); b.scale.set(1 + c.bump * 0.25, 1 - c.bump * 0.15, 1 + c.bump * 0.25); });
    }
    this.tiles(world, th, add);
    this.movers(world, th); this.cup(world); this.boxes = world.boxes.map(b => this.box(b));
    for (const [k, p] of Object.entries(world.portals)) {
      const color = 'pP'.includes(k) ? '#a35bff' : '#2fe0b0', out = k === 'P' || k === 'Q';
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.09, 10, 36).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color })), d = new THREE.Mesh(new THREE.CircleGeometry(0.76, 30).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.swirl, color, transparent: true, blending: THREE.AdditiveBlending })), base = new THREE.Mesh(new THREE.CircleGeometry(0.76, 30).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#150a2b' }));
      base.position.y = 0.012; d.position.y = 0.02; ring.position.y = 0.04; const G = new THREE.Group(); G.add(base, d, ring); G.position.set(p.x, p.y, p.z); g.add(G); this.anim.push(t => { d.rotation.y = t * (out ? 1.6 : -1.6); });
    }
    this.decor(world, th); this.arrow.visible = false;
  }
  tiles(world, th, add) {
    const pos = [], cl = [], boosts = [];
    for (const a of world.cells.flat()) {
      if (!a.solid) continue;
      const y = (dx, dz) => { if (!a.ramp) return a.h; const [ux, uz] = DIRS[a.ramp]; return a.h + STEP * (1 + dx * ux + dz * uz) / 2; };
      const P = (dx, dz) => [a.x + dx, y(dx, dz) + 0.008, a.z + dz], k = (a.c + a.r) & 1;
      const c = col(a.mat === 'sand' ? th.sand[k] : a.mat === 'ice' ? '#c9f3ff' : a.boost ? '#1b3b8f' : th.tile[k]); if (a.ramp) c.multiplyScalar(k ? 0.95 : 1.06);
      for (const p of [P(-1, -1), P(-1, 1), P(1, 1), P(-1, -1), P(1, 1), P(1, -1)]) { pos.push(...p); cl.push(c.r, c.g, c.b); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); geo.computeVertexNormals();
    add(geo, new THREE.MeshLambertMaterial({ vertexColors: true }), false);
    // ramps get arrows so slopes read from a low camera
    for (const a of world.cells.flat()) if (a.ramp) {
      const [ux, uz] = DIRS[a.ramp], tilt = Math.atan2(STEP, 2), m = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.4), new THREE.MeshBasicMaterial({ map: this.chev, transparent: true, opacity: 0.3, depthWrite: false }));
      m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-uz, 0, ux), new THREE.Vector3(ux * Math.cos(tilt), Math.sin(tilt), uz * Math.cos(tilt)), new THREE.Vector3(-ux * Math.sin(tilt), Math.cos(tilt), -uz * Math.sin(tilt)))); m.position.set(a.x, a.h + STEP / 2 + 0.02, a.z); this.g.add(m);
    }
  }
  movers(world, th) {
    const seen = new Set();
    for (const c of world.movers) {
      const m = new THREE.Mesh(prismGeo(c, true), lam(c.mover.t === 'mill' ? '#fff8ea' : c.mover.t === 'spin' ? th.trim : '#ff3d4f')); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; this.g.add(m);
      this.anim.push(() => { m.matrix.set(c.U[0], c.V[0], c.W[0], c.o[0], c.U[1], c.V[1], c.W[1], c.o[1], c.U[2], c.V[2], c.W[2], c.o[2], 0, 0, 0, 1); });
      if (c.mover.t === 'slide') { const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: '#0e1f45' })); m.add(e); }
      if (seen.has(c.mover)) continue; seen.add(c.mover);
      if (c.mover.t === 'spin') { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.85, 20), lam(th.wall)); h.position.set(c.cx, c.y + 0.42, c.cz); h.castShadow = true; this.g.add(h); }
      if (c.mover.t === 'mill') {
        const G = new THREE.Group(), body = lam(th.trim), roof = lam('#0e1f45');
        for (const s of [-1, 1]) { const q = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.7, 1.1), body); q.position.set(s * 1.5, 1.35, -0.75); G.add(q); }
        const top = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.1, 1.1), body), cap = new THREE.Mesh(new THREE.ConeGeometry(2.5, 1.3, 4).rotateY(Math.PI / 4), roof), hub = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 12), lam('#ffc531')); cap.scale.z = 0.5;
        top.position.set(0, 2.45, -0.75); cap.position.set(0, 3.65, -0.75); hub.position.set(0, 2.3, 0.12); G.add(top, cap, hub); G.traverse(o => { o.castShadow = true; }); G.position.set(c.cx, c.y, c.cz); this.g.add(G);
      }
    }
  }
  cup(world) {
    const C = world.cup, G = new THREE.Group(); G.position.set(C.x, C.y, C.z);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(CUP_R, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0a0d18' })), ring = new THREE.Mesh(new THREE.RingGeometry(CUP_R, CUP_R + 0.09, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    hole.position.y = 0.014; ring.position.y = 0.018; const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 3, 8), lam('#f4f4f4')); pole.position.y = 1.5; pole.castShadow = true;
    const fg = new THREE.PlaneGeometry(1.15, 0.7, 10, 1); fg.translate(0.575, 0, 0); const base = fg.attributes.position.array.slice(), flag = new THREE.Mesh(fg, lam('#ffc531', { side: THREE.DoubleSide, emissive: '#ffb000', emissiveIntensity: 0.55 })); flag.position.y = 2.6; flag.castShadow = true;
    this.mag = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff5a5a', transparent: true, depthWrite: false })); this.mag.position.y = 0.05; this.mag.visible = false;
    G.add(hole, ring, pole, flag, this.mag); this.g.add(G);
    this.anim.push(t => { const p = fg.attributes.position; for (let i = 0; i < p.count; i++) p.array[i * 3 + 2] = Math.sin(t * 5 - base[i * 3] * 4) * 0.12 * base[i * 3]; p.needsUpdate = true; if (this.mag.visible) { const k = 1 - (t * 0.8) % 1; this.mag.scale.setScalar(0.5 + k * 4); this.mag.material.opacity = 1 - k * 0.9; } });
  }
  box(b) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.72, 0.72), new THREE.MeshLambertMaterial({ map: this.boxTex, emissive: '#ffb000', emissiveIntensity: 0.18 })); m.castShadow = true; this.g.add(m); m.scale.setScalar(1);
    this.anim.push((t, dt) => { const k = b.active ? 1 : 0; m.scale.setScalar(Math.max(0.001, m.scale.x + (k - m.scale.x) * Math.min(1, dt * 9))); m.position.set(b.x, b.y + 0.75 + Math.sin(t * 2.4 + b.x) * 0.1, b.z); m.rotation.y = t * 1.3; }); return m;
  }
  decor(world, th) {
    const rand = rng(world.level.name.length * 977 + world.rows * 31 + 7), set = world.level.set, spots = [], W = world.cols + 1, H = world.rows + 1;
    for (let i = 0; i < 700 && spots.length < 90; i++) {
      const x = (rand() * 2 - 1) * (W + 26), z = (rand() * 2 - 1) * (H + 26); let ok = true;
      for (let dx = -2; dx <= 2 && ok; dx += 2) for (let dz = -2; dz <= 2; dz += 2) { const a = world.at(x + dx, z + dz); if (a) { ok = false; break; } }
      if (z > H && Math.abs(x) < 9 && z < H + 13) ok = false; // keep the tee camera clear
      if (ok) spots.push([x, z, 0.7 + rand() * 0.8, rand() * 6.28, rand()]);
    }
    const inst = (geo, color, list, fn) => { if (!list.length) return; const m = new THREE.InstancedMesh(geo, lam(color, { flatShading: true }), list.length), o = new THREE.Object3D(); list.forEach((s, i) => { o.position.set(s[0], -0.95, s[1]); o.rotation.set(0, s[3], 0); o.scale.setScalar(s[2]); fn(o, s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; this.g.add(m); };
    const up = y => (o, s) => { o.position.y += y * s[2]; };
    if (set === 0) {
      const a = spots.filter(s => s[4] < 0.4), b = spots.filter(s => s[4] >= 0.4 && s[4] < 0.7), c = spots.filter(s => s[4] >= 0.7);
      inst(new THREE.CylinderGeometry(0.18, 0.28, 1.4, 6), '#8a5a35', [...a, ...b], up(0.7)); inst(new THREE.IcosahedronGeometry(1.25, 1), '#3f9b45', a, up(2.2)); inst(new THREE.ConeGeometry(1.15, 3, 7), '#2f8450', b, up(2.6)); inst(new THREE.IcosahedronGeometry(0.6, 0), '#4fae4c', c, up(0.3));
      const f = []; for (let i = 0; i < 160; i++) { const x = (rand() * 2 - 1) * (W + 18), z = (rand() * 2 - 1) * (H + 18); if (!world.at(x, z) || world.at(x, z).ch === '.' && !world.at(x + 1.5, z)?.solid && !world.at(x - 1.5, z)?.solid && !world.at(x, z + 1.5)?.solid && !world.at(x, z - 1.5)?.solid) f.push([x, z, 1, 0, rand()]); }
      ['#ffffff', '#ffd23f', '#ff8fb8'].forEach((q, i) => inst(new THREE.IcosahedronGeometry(0.13, 0), q, f.filter(s => Math.floor(s[4] * 3) === i), up(0.12)));
    } else if (set === 1) {
      const a = spots.filter(s => s[4] < 0.4), b = spots.filter(s => s[4] >= 0.4 && s[4] < 0.85), c = spots.filter(s => s[4] >= 0.85 && Math.hypot(s[0] / (W + 14), s[1] / (H + 14)) > 1);
      inst(new THREE.CapsuleGeometry(0.32, 2.2, 3, 8), '#4d9a5b', a, up(1.3)); inst(new THREE.CapsuleGeometry(0.2, 0.8, 3, 8), '#4d9a5b', a, (o, s) => { o.position.x += Math.cos(s[3]) * 0.62 * s[2]; o.position.z += Math.sin(s[3]) * 0.62 * s[2]; o.position.y += 1.75 * s[2]; });
      inst(new THREE.DodecahedronGeometry(0.75, 0), '#b8643c', b, up(0.25)); inst(new THREE.CylinderGeometry(2, 3.2, 7, 8), '#c06a3e', c, up(3)); inst(new THREE.CylinderGeometry(2.05, 2.2, 1.2, 8), '#e08a55', c, up(5));
    } else {
      inst(new THREE.ConeGeometry(0.9, 3.4, 5), '#2a222e', spots.filter(s => s[4] < 0.6), up(1)); inst(new THREE.DodecahedronGeometry(0.9, 0), '#3a303c', spots.filter(s => s[4] >= 0.6), up(0.2));
      const v = new THREE.Mesh(new THREE.CylinderGeometry(5, 24, 22, 12, 1, true), lam('#2b1d26', { flatShading: true, side: THREE.DoubleSide })); v.position.set(-14, 8, -H - 48); this.g.add(v); const gl = new THREE.Mesh(new THREE.CylinderGeometry(5.05, 5.6, 1.4, 12, 1, true), new THREE.MeshBasicMaterial({ color: '#ff7a1f' })); gl.position.set(-14, 18.5, -H - 48); this.g.add(gl);
      this.anim.push((t, dt) => { if (Math.random() < dt * 14) this.spark((Math.random() * 2 - 1) * (W + 6), -0.6, (Math.random() * 2 - 1) * (H + 6), '#ffa53a', 1, 0.4, 0.06, 2.4, -1.2); });
    }
  }
  spark(x, y, z, color, n = 10, sp = 3, size = 0.08, life = 0.7, g = 7) { for (let i = 0; i < n && this.parts.length < 400; i++) { const a = Math.random() * 6.28, u = Math.random(); this.parts.push({ x, y, z, vx: Math.cos(a) * sp * Math.sqrt(1 - u * u) * (0.4 + Math.random() * 0.6), vy: u * sp, vz: Math.sin(a) * sp * Math.sqrt(1 - u * u) * (0.4 + Math.random() * 0.6), c: col(color), s: size * (0.6 + Math.random() * 0.8), l: life * (0.6 + Math.random() * 0.4), m: life, g }); } }
  confetti(x, y, z, color) { for (const c of [color, '#ffc531', '#ffffff']) this.spark(x, y + 0.2, z, c, 26, 7, 0.09, 1.5, 9); }
  boom(x, y, z) { this.spark(x, y, z, '#ff9d2e', 40, 9, 0.17, 0.8, 6); this.spark(x, y, z, '#4b4450', 24, 5, 0.28, 1.1, 1); this.shake = 1; }
  label(p) {
    const t = canvasTex(256, 64, (g, w, h) => { g.font = '34px "Lilita One", sans-serif'; const tw = Math.min(w - 8, g.measureText(p.name).width + 34); g.fillStyle = '#0b1a3dd9'; g.beginPath(); g.roundRect((w - tw) / 2, 8, tw, 48, 24); g.fill(); g.fillStyle = p.color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(p.name, w / 2, 34, w - 30); });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.scale.set(2, 0.5, 1); s.renderOrder = 9; return s;
  }
  ball(p) {
    let o = this.balls.get(p.id); if (o && o.name === p.name) return o; if (o) this.g.remove(o.m, o.tag, o.sh, o.stars);
    const tex = canvasTex(128, 64, (g, w, h) => { g.fillStyle = p.color; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(0, h * 0.42, w, h * 0.16); g.beginPath(); g.arc(w * 0.25, h * 0.2, 6, 0, 7); g.arc(w * 0.75, h * 0.8, 6, 0, 7); g.fill(); });
    const m = new THREE.Mesh(this.ballGeo, new THREE.MeshPhongMaterial({ map: tex, shininess: 70, specular: '#666', transparent: true })); m.castShadow = true;
    const sh = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.25, depthWrite: false }));
    const stars = new THREE.Group(); for (let i = 0; i < 4; i++) { const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), new THREE.MeshBasicMaterial({ color: '#ffe14d' })); s.position.set(Math.cos(i * 1.571) * 0.42, 0, Math.sin(i * 1.571) * 0.42); stars.add(s); }
    o = { m, sh, stars, tag: this.label(p), name: p.name, last: null, sink: 0, tr: 0 }; this.balls.set(p.id, o); this.g.add(m, sh, stars, o.tag); return o;
  }
  drawBalls(G, dt) {
    const ax = new THREE.Vector3(), q = new THREE.Quaternion();
    for (const [id, o] of this.balls) if (!G.player(id)) { this.g.remove(o.m, o.tag, o.sh, o.stars); this.balls.delete(id); }
    for (const p of G.players) {
      const b = p.ball; if (!b) continue; const o = this.ball(p), [x, y, z] = b.p; o.sink = b.holed ? o.sink + dt : 0;
      const vis = b.inPlay && (!b.holed || o.sink < 0.45); o.m.visible = vis; o.tag.visible = b.inPlay && !b.holed && G.phase !== 'intro' && !(p === G.cur && G.phase === 'aim');
      o.sh.visible = vis && p.shield; o.stars.visible = vis && !!p.pending.stun; if (!vis) { o.last = null; continue; }
      if (o.last) { const dx = x - o.last[0], dz = z - o.last[2], d = Math.hypot(dx, dz); if (d > 1e-5 && d < 2) { ax.set(dz / d, 0, -dx / d); q.setFromAxisAngle(ax, d / b.r); o.m.quaternion.premultiply(q); } }
      o.last = [x, y, z]; o.m.position.set(x, y - (b.holed ? o.sink * 1.6 : 0), z); if (b.holed) { o.m.position.x += (this.world.cup.x - x) * Math.min(1, o.sink * 5); o.m.position.z += (this.world.cup.z - z) * Math.min(1, o.sink * 5); }
      o.m.scale.setScalar(b.r); o.m.material.opacity = b.fx.ghost || p.pending.ghost ? 0.4 : 1; o.sh.position.copy(o.m.position); o.sh.scale.setScalar(b.r * 1.5 + Math.sin(this.t * 4) * 0.02);
      o.stars.position.set(x, y + b.r + 0.35, z); o.stars.rotation.y = this.t * 4; o.tag.position.set(x, y + b.r + 0.55, z);
      const sp = Math.hypot(...b.v); o.tr += dt * sp; if (sp > 5 && o.tr > 0.35) { o.tr = 0; this.spark(x, y, z, b.fx.ice ? '#9ff3ff' : b.fx.power ? '#ff8a3d' : p.color, 1, 0.3, b.r * 0.45, 0.5, 0); }
    }
  }
  tornadoMesh(T) {
    const G = new THREE.Group(), rings = []; for (let i = 0; i < 13; i++) { const r = 0.22 + i * 0.105, m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.09 + i * 0.012, 6, 22, 5.2).rotateX(Math.PI / 2), lam(this.th === THEMES[2] ? '#c9a5a0' : '#dfe9f2', { transparent: true, opacity: 0.72 })); m.position.y = 0.12 + i * 0.27; rings.push(m); G.add(m); }
    const danger = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.2, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false })); danger.position.y = 0.03; G.add(danger); G.position.set(T.x, T.y, T.z); this.g.add(G);
    G.tick = t => rings.forEach((m, i) => { m.rotation.y = -t * (9 - i * 0.35) + i; m.position.x = Math.sin(t * 2.6 + i * 0.32) * 0.022 * i; m.position.z = Math.cos(t * 2.1 + i * 0.32) * 0.022 * i; }); return G;
  }
  sync(map, list, make) { for (const [k, m] of map) if (!list.includes(k)) { this.g.remove(m); map.delete(k); } for (const k of list) if (!map.has(k)) map.set(k, make(k)); }
  bombMesh(B) { const G = new THREE.Group(), m = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 14), lam('#1b1d2a')), r = new THREE.Mesh(new THREE.RingGeometry(3.1, 3.2, 60).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff4a3d', transparent: true, opacity: 0.8, depthTest: false })); m.position.y = 0.34; m.castShadow = true; G.add(m, r); G.position.set(B.x, B.y + 0.03, B.z); this.g.add(G); G.tick = t => { const f = Math.sin(t * (6 + (3 - B.fuse) * 8)) > 0; m.material.emissive.set(f ? '#c01a10' : '#000'); if (f) this.spark(B.x, B.y + 0.75, B.z, '#ffd23f', 1, 1.6, 0.05, 0.3); }; return G; }

  frame(G, dt, overview) {
    this.t += dt; const t = this.t, w = this.world; if (!w) return;
    for (const f of this.anim) f(t, dt);
    this.drawBalls(G, dt); this.sync(this.tw, w.tornadoes, T => this.tornadoMesh(T)); this.sync(this.bm, G.bombs, B => this.bombMesh(B)); for (const m of [...this.tw.values(), ...this.bm.values()]) m.tick(t);
    this.mag.visible = !!(G.cur && (G.cur.pending.magnet || G.cur.ball.fx.magnet));
    // particles
    const o = this.po ||= new THREE.Object3D(); let n = 0; this.parts = this.parts.filter(p => (p.l -= dt) > 0);
    for (const p of this.parts) { p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; o.position.set(p.x, p.y, p.z); o.scale.setScalar(p.s * Math.min(1, 2 * p.l / p.m)); o.rotation.set(p.l * 5, p.l * 7, 0); o.updateMatrix(); this.partMesh.setMatrixAt(n, o.matrix); this.partMesh.setColorAt(n++, p.c); }
    this.partMesh.count = n; this.partMesh.instanceMatrix.needsUpdate = true; this.partMesh.instanceColor.needsUpdate = true;
    // arrow
    const aim = G.phase === 'aim' && G.canShoot; this.arrow.visible = aim;
    if (aim) {
      const b = G.cur.ball, y = G.aimYaw, k = G.aimPull, len = 2.2 + k * 3.2, c = col('#ffffff').lerp(col(k > 0.75 ? '#ff4a3d' : '#ffc531'), k ? 0.5 + k / 2 : 0);
      this.arrow.position.set(b.p[0], b.p[1] - b.r + 0.06, b.p[2]); this.arrow.rotation.y = -y; this.dots.forEach((d, i) => { const q = 0.45 + b.r + i * 0.38; d.visible = q < len + b.r - 0.25; d.position.z = -q; d.material.color.copy(c); }); this.tip.position.z = -(len + b.r); this.tip.material.color.copy(c); this.tip.scale.setScalar(1 + k * 0.5);
    }
    this.camera(G, dt, overview); this.r.render(this.scene, this.cam);
  }
  camera(G, dt, overview) {
    const P = new THREE.Vector3(), L = new THREE.Vector3(), w = this.world, t = this.t; let ease = 4.5;
    const behind = (x, y, z, yaw, d, h, ahead) => { P.set(x - Math.sin(yaw) * d, y + h, z + Math.cos(yaw) * d); L.set(x + Math.sin(yaw) * ahead, y + 0.3, z - Math.cos(yaw) * ahead); };
    const fit = () => { const v = this.cam.fov * Math.PI / 360, h = Math.max((w.rows + 3) / Math.tan(v) * 0.88, (w.cols + 3) / Math.tan(v) / this.cam.aspect); const s = h * 0.13; P.set(0, h * 1.12, h * 0.42 + s); L.set(0, 0, s); };
    if (G.phase === 'lobby') { const R = this.R * 1.25; P.set(Math.sin(t * 0.12) * R, R * 0.62, Math.cos(t * 0.12) * R); L.set(0, 0, 0); ease = 2; }
    else if (G.phase === 'intro') { const k = Math.min(1, G.time / 3.8), s = k * k * (3 - 2 * k), a = w.cup, b = w.tee, yaw = w.suggestYaw(b.x, b.z), x = a.x + (b.x - a.x) * s, z = a.z + (b.z - a.z) * s, up = 5.5 + Math.sin(s * Math.PI) * 5; P.set(x - Math.sin(yaw) * 8, up, z + Math.cos(yaw) * 8); L.set(x, a.y + (b.y - a.y) * s, z); ease = G.time < 0.1 ? 1e3 : 6; }
    else if (overview && G.phase !== 'holeEnd') { fit(); ease = 5; }
    else if (G.phase === 'holeEnd' || G.phase === 'final') { const c = w.cup; P.set(c.x + Math.sin(t * 0.3) * 8, c.y + 5, c.z + Math.cos(t * 0.3) * 8); L.set(c.x, c.y + 0.5, c.z); ease = 2; }
    else if (G.cur) {
      const b = G.cur.ball, B = G.bombs[0]; let yaw = G.yaw;
      if (G.phase === 'roll') { const s = Math.hypot(b.v[0], b.v[2]); if (s > 2 && !b.holed) this.wantYaw = Math.atan2(b.v[0], -b.v[2]); yaw = this.wantYaw ?? G.yaw; } else this.wantYaw = G.yaw;
      const d = Math.atan2(Math.sin(yaw - this.camYaw), Math.cos(yaw - this.camYaw)); this.camYaw += d * Math.min(1, dt * (G.phase === 'roll' ? 1.3 : 9));
      if (B) { behind(B.x, B.y, B.z, this.camYaw, 8, 6, 0); ease = 5; } else behind(b.p[0], Math.max(0, b.p[1] - b.r), b.p[2], this.camYaw, 6.2, 4, 2.6);
      if (G.phase === 'roll') ease = 6;
    } else fit();
    const k = Math.min(1, dt * ease); this.pos.lerp(P, k); this.look.lerp(L, Math.min(1, k * 1.4)); this.shake = Math.max(0, this.shake - dt * 1.8); const s = this.shake * this.shake * 0.35;
    this.cam.position.set(this.pos.x + (Math.random() - 0.5) * s, this.pos.y + (Math.random() - 0.5) * s, this.pos.z + (Math.random() - 0.5) * s); this.cam.lookAt(this.look);
  }
}
