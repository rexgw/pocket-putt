import * as THREE from 'three';
import { head } from './animals.js';
import { BLAST, FUSE } from './game.js';
import { STEP, WALL, corners, DIRS, CUP_R, CUP_D } from './physics.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';

// Colours are scene-linear inputs to an ACES filmic tone map, so lights and glows can go well past 1 and roll off instead of clipping.
const THEMES = [
  { sky: ['#4fb4ee', '#d5efff'], fog: '#c5e6f5', ground: '#2f7a1e', hazard: '#1787d8', tile: ['#4fae2a', '#3f9a20'], deck: ['#d9e8c0', '#cadbae'], side: '#6b3d1f', wall: '#e8d3a6', block: '#e2452c', mover: '#ff3b4b', arm: '#ff8a1f', sand: ['#f0d58c', '#e6c670'], sun: '#fff0cf', key: 2.9, env: 0.6, exposure: 0.84, oob: '#bfe8ff' },
  { sky: ['#ee7d45', '#ffe0a8'], fog: '#f7c98f', ground: '#b98450', hazard: '#4a1a14', tile: ['#dcb478', '#cda264'], deck: ['#f3dfb8', '#e8d0a2'], side: '#7a3218', wall: '#8a412a', block: '#1c7f80', mover: '#ff3b4b', arm: '#ffb21a', sand: ['#fff0c4', '#f7e3ab'], sun: '#ffd79a', key: 3.0, env: 0.5, exposure: 0.84, oob: '#e0a35c' },
  { sky: ['#140a1c', '#7d261b'], fog: '#3f1416', ground: '#ff5a1f', hazard: null, tile: ['#5d6384', '#4e5473'], deck: ['#b7b2cf', '#a6a1c0'], side: '#2c2436', wall: '#8f98c4', block: '#5a4fa0', mover: '#ff3b3b', arm: '#ffa41f', sand: ['#8c7d78', '#83746f'], sun: '#ffe2cc', key: 3.2, env: 0.55, exposure: 1.0, oob: '#ff9d2e' },
  { sky: ['#03050f', '#0d1738'], fog: '#070c1e', ground: '#0a1230', hazard: null, tile: ['#4f6596', '#465a88'], deck: ['#dbe3f4', '#c8d3ea'], side: '#1d2744', wall: '#aab9dc', block: '#e08a1e', mover: '#ff3b4b', arm: '#ff8a1f', sand: ['#8c9cc0', '#8293b8'], sun: '#fff6ea', key: 3.6, env: 0.85, exposure: 1.0, space: true, oob: '#8fd3ff' },
];
const PAIR = ['#8f3dff', '#0fd6a0', '#ff7a1a'];
const col = c => new THREE.Color(c);
const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const rng = s => () => (s = Math.imul(s ^ s >>> 15, 2246822507) + 0x9e3779b9 | 0, ((s ^ s >>> 13) >>> 0) / 4294967296);
const lam = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, ...o });
const hot = (color, k) => col(color).multiplyScalar(k); // HDR colour for things that emit light

// ---------- hard-surface kit (modelled in models/build.py)
const KIT = {}, keep = m => (m.keep = true, m), std = o => keep(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }));
const PBR = { Steel: std({ color: '#aeb6c2', metalness: 0.95, roughness: 0.3 }), Dark: std({ color: '#141824', metalness: 0.5, roughness: 0.5 }), Gold: std({ color: '#ffb21a', metalness: 0.85, roughness: 0.28 }), White: std({ color: '#f4f4f8', roughness: 0.32 }), Navy: std({ color: '#12245c', metalness: 0.35, roughness: 0.36 }) };
const paint = (color, o = {}) => new THREE.MeshStandardMaterial({ color, vertexColors: true, metalness: 0.12, roughness: 0.36, ...o }), glow = (color, k = 2.6) => new THREE.MeshBasicMaterial({ color: hot(color, k) });
export async function loadKit(url = 'models/kit.glb') {
  const { scene } = await new GLTFLoader().loadAsync(url);
  for (const n of scene.children) { const name = n.name; KIT[name] = []; n.traverse(m => { if (m.isMesh) { m.geometry.keep = true; KIT[name].push([m.geometry, m.material.name.replace(/\.\d+$/, '')]); } }); }
}
const kitName = n => KIT[n] ? n : THREE.PropertyBinding.sanitizeNodeName(n);
const matFor = (k, o) => k === 'Paint' ? o.paint : k === 'Glow' ? o.glow : o[k] || PBR[k];
function piece(name, o = {}) { const g = new THREE.Group(); for (const [geo, k] of KIT[kitName(name)]) { const m = new THREE.Mesh(geo, matFor(k, o)); m.castShadow = k !== 'Glow'; m.receiveShadow = true; g.add(m); } return g; }
function pieces(name, o, at) { return KIT[kitName(name)].map(([geo, k]) => { const m = new THREE.InstancedMesh(geo, matFor(k, o), at.length), M = new THREE.Matrix4(); at.forEach((p, i) => m.setMatrixAt(i, M.makeTranslation(...p))); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m; }); }

// cuts the hole out of a floor material, so there is a real opening to look into
function pierce(m, C) {
  m.onBeforeCompile = s => {
    s.uniforms.cup = { value: new THREE.Vector3(C.x, C.y, C.z) };
    s.vertexShader = 'varying vec3 vCup;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvCup = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = 'varying vec3 vCup; uniform vec3 cup;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nif (distance(vCup.xz, cup.xz) < ${CUP_R.toFixed(3)} && abs(vCup.y - cup.y) < .4) discard;`);
  }; m.customProgramCacheKey = () => 'cup'; return m;
}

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
function railGeo(c, ch = 0.06) { // upright rail or wedge with a chamfered top edge
  if (c.W[1] < 0.9) return prismGeo(c);
  const n = c.edges.length, top = c.edges.map((e, i) => { const q = c.edges[(i + n - 1) % n], d = q.dx * e.dy - q.dy * e.dx || 1e-6; // inset corner = where the two offset edges meet
    const k = ((e.x - q.x - (e.nx - q.nx) * ch) * e.dy - (e.y - q.y - (e.ny - q.ny) * ch) * e.dx) / d; return [q.x - q.nx * ch + q.dx * k, q.y - q.ny * ch + q.dy * k]; });
  const P = (p, y) => [p[0], y, p[1]], pos = [], quad = (a, b, d, e) => pos.push(...a, ...b, ...d, ...a, ...d, ...e);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = c.poly[i], b = c.poly[j]; quad(P(a, c.w1 - ch), P(b, c.w1 - ch), P(b, c.w0), P(a, c.w0)); quad(P(top[i], c.w1), P(top[j], c.w1), P(b, c.w1 - ch), P(a, c.w1 - ch)); if (i && i < n - 1) pos.push(...P(top[0], c.w1), ...P(top[i + 1], c.w1), ...P(top[i], c.w1), ...P(c.poly[0], c.w0), ...P(a, c.w0), ...P(b, c.w0)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
function mergeGeo(list) { const pos = [], nor = []; for (const g of list) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g; }

export class Renderer {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1; this.pm = new THREE.PMREMGenerator(r); this.envs = []; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; this.q = Math.min(devicePixelRatio, 1.75); this.slow = 0; r.setPixelRatio(this.q);
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(50, 1, 0.3, 260);
    this.hemi = new THREE.HemisphereLight('#fff', '#777', 1); this.sun = new THREE.DirectionalLight('#fff', 2.1); this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.ballGeo = new THREE.SphereGeometry(1, 28, 20); this.parts = []; this.balls = new Map(); this.pos = new THREE.Vector3(0, 20, 20); this.look = new THREE.Vector3(); this.camYaw = 0; this.shake = 0; this.t = 0;
    this.partMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial(), 400); this.partMesh.frustumCulled = false; this.partMesh.setColorAt(0, col('#fff')); this.scene.add(this.partMesh);
    this.chev = canvasTex(64, 128, (g, w, h) => { g.strokeStyle = '#fff'; g.lineWidth = 12; g.lineCap = 'round'; g.lineJoin = 'round'; for (const y of [40, 104]) { g.beginPath(); g.moveTo(12, y); g.lineTo(32, y - 24); g.lineTo(52, y); g.stroke(); } }); this.chev.wrapS = this.chev.wrapT = THREE.RepeatWrapping;
    this.swirl = canvasTex(128, 128, (g, w) => { g.translate(64, 64); for (let a = 0; a < 5; a++) { g.rotate(Math.PI * 0.4); g.strokeStyle = '#fff'; g.lineWidth = 7; g.beginPath(); for (let i = 0; i < 40; i++) { const q = i / 40 * 2.6, d = 6 + i * 1.4; g.lineTo(Math.cos(q) * d, Math.sin(q) * d); } g.stroke(); } });
    // aim arrow
    this.arrow = new THREE.Group(); this.dots = [];
    for (let i = 0; i < 20; i++) { const m = new THREE.Mesh(new THREE.CircleGeometry(0.09, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, depthTest: false, toneMapped: false })); m.renderOrder = 5; this.dots.push(m); this.arrow.add(m); }
    const s = new THREE.Shape(); s.moveTo(0, 0.5); s.lineTo(0.36, -0.12); s.lineTo(0, 0.05); s.lineTo(-0.36, -0.12);
    this.tip = new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, depthTest: false, toneMapped: false })); this.tip.renderOrder = 6; this.arrow.add(this.tip); this.scene.add(this.arrow); this.arrow.visible = false;
    addEventListener('resize', () => this.size()); this.size();
  }
  size() { const w = innerWidth, h = innerHeight; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.fov = w < h ? 70 : 50; this.cam.updateProjectionMatrix(); }

  load(world) {
    if (this.g) { this.scene.remove(this.g); this.g.traverse(o => { if (o.geometry && o.geometry !== this.ballGeo && !o.geometry.keep) o.geometry.dispose(); if (o.material && !o.material.keep) [].concat(o.material).forEach(m => m.dispose()); }); }
    this.world = world; this.balls.clear(); this.parts.length = 0; this.anim = []; this.tw = new Map(); this.bm = new Map();
    const g = this.g = new THREE.Group(), th = this.th = THEMES[world.level.set], S = this.scene; S.add(g);
    S.background = canvasTex(4, 256, (c, w, h) => { const q = c.createLinearGradient(0, 0, 0, h); q.addColorStop(0, th.sky[0]); q.addColorStop(0.62, th.sky[1]); c.fillStyle = q; c.fillRect(0, 0, w, h); });
    S.fog = new THREE.Fog(th.fog, 45, 130); this.hemi.color.set(th.sky[1]); this.hemi.groundColor.set(th.ground); this.hemi.intensity = 0.35; this.sun.color.set(th.sun); this.sun.intensity = th.key;
    S.environment = this.env(world.level.set); S.environmentIntensity = th.env; this.r.toneMappingExposure = th.exposure; this.deckMats = []; this.fade = 1;
    const ex = world.cols + 3, ez = world.rows + 3, R = Math.max(ex, ez) + 2; this.R = R;
    this.sun.position.set(-R * 0.7, R * 1.3, R * 0.45); const c = this.sun.shadow.camera; c.left = c.bottom = -R; c.right = c.top = R; c.near = 1; c.far = R * 3.5; c.updateProjectionMatrix();
    const add = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };
    this.addMesh = add;
    // ground, or a lava sea
    const lava = world.level.set === 2;
    if (th.space) this.space(world); else if (lava) {
      this.lava = new THREE.ShaderMaterial({ uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){vec4 w=modelMatrix*vec4(position,1.);u=w.xz;gl_Position=projectionMatrix*viewMatrix*w;}',
        fragmentShader: 'varying vec2 u;uniform float t;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}void main(){vec2 p=u*.32;float a=n(p+vec2(t*.12,n(p*1.7-t*.08)*2.));a=a*.65+.35*n(p*2.7-t*.15);vec3 c=mix(vec3(2.4,.62,.05),vec3(.62,.05,.008),smoothstep(.16,.36,a));c=mix(c,vec3(.05,.012,.015),smoothstep(.36,.54,a));float d=length(u)/110.;gl_FragColor=vec4(mix(c,vec3(.12,.02,.025),clamp(d*d*2.,0.,1.)),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
      const m = new THREE.Mesh(new THREE.CircleGeometry(130, 48).rotateX(-Math.PI / 2), this.lava); m.position.y = -0.78; g.add(m); this.anim.push(t => { this.lava.uniforms.t.value = t; });
    } else { const m = add(new THREE.CircleGeometry(130, 48).rotateX(-Math.PI / 2), lam(th.ground), false); m.position.y = -0.95; }
    // hazard pools
    if (!lava && !th.space) { const l = []; for (const a of world.cells.flat()) if (a.ch === '~') { const q = new THREE.PlaneGeometry(2, 2).toNonIndexed(); q.rotateX(-Math.PI / 2); q.translate(a.x, -0.72, a.z); l.push(q); } if (l.length) add(mergeGeo(l), lam(th.hazard, world.level.set ? {} : { roughness: 0.12, metalness: 0.1 }), false); }
    // solids; deck pieces get their own see-through materials so a ball underneath stays visible
    const mat = (color, L, o = {}) => { const m = lam(color, { roughness: 0.55, ...o, ...(L ? { transparent: true } : {}) }); if (L) this.deckMats.push(m); return m; }, put = (list, m) => { return list.length && add(mergeGeo(list), m); };
    for (const L of [0, 1]) {
      const of = k => world.statics.filter(c => c.kind === k && !c.portal && (c.L || 0) === L);
      const fl = put(of('floor').map(c => prismGeo(c)), pierce(mat(th.side, L, { flatShading: true, roughness: 0.8 }), world.cup)); if (fl) fl.customDepthMaterial = pierce(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), world.cup); put(of('wall').map(c => railGeo(c)), mat(th.wall, L, th.space ? { metalness: 0.5, roughness: 0.38 } : {}));
    }
    const blocks = world.all.filter(a => a.ch === 'X').map(a => [a.x, a.h, a.z]); if (blocks.length) for (const m of pieces('block', { paint: paint(th.block), glow: glow('#fff') }, blocks)) g.add(m);
    for (const c of world.statics.filter(c => c.bumper)) {
      const b = piece('bumper', { paint: paint('#ff2454'), glow: glow('#ffd76a', 2.2) }); b.position.set((c.lo[0] + c.hi[0]) / 2, c.lo[1] + 0.05, (c.lo[2] + c.hi[2]) / 2); g.add(b); c.bump = 0;
      this.anim.push((t, dt) => { c.bump = Math.max(0, c.bump - dt * 5); b.scale.set(1 + c.bump * 0.25, 1 - c.bump * 0.15, 1 + c.bump * 0.25); });
    }
    this.tiles(world, th, add);
    this.movers(world, th); this.cup(world); this.boxes = world.boxes.map(b => this.box(b));
    this.gates = world.portals.map(q => { // each gate owns its materials so it can fade when it stands in front of the ball
      const color = PAIR[q.i], own = Object.fromEntries(['Steel', 'Dark'].map(k => { const m = PBR[k].clone(); m.keep = false; m.transparent = true; return [k, m]; })), set = { ...own, paint: paint(color, { transparent: true, metalness: 0.4 }), glow: glow(color, 3) }; set.glow.transparent = true;
      const G = piece('gate', set), disc = (r, o) => new THREE.Mesh(new THREE.CircleGeometry(r, 48), new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, ...o }));
      const base = disc(0.76, { color: hot(color, 0.16) }), a = disc(0.75, { map: this.swirl, color: hot(color, 1.5), blending: THREE.AdditiveBlending, depthWrite: false }), b = disc(0.5, { map: this.swirl, color: hot(color, 2.4), blending: THREE.AdditiveBlending, depthWrite: false });
      [base, a, b].forEach((m, n) => { m.rotation.y = Math.PI; m.position.set(0, 0.72, -0.012 - n * 0.012); G.add(m); }); G.position.set(q.x, q.y, q.z); G.rotation.y = -Math.atan2(q.D[0], -q.D[1]); g.add(G);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(2, 1.7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.halo ||= keep(canvasTex(64, 64, (c, w) => { const f = c.createRadialGradient(32, 64, 2, 32, 64, 40); f.addColorStop(0, '#ffffffb0'); f.addColorStop(1, '#ffffff00'); c.fillStyle = f; c.fillRect(0, 0, w, w); })), color: hot(color, 0.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); pool.position.set(0, 0.02, -0.85); G.add(pool);
      this.anim.push(t => { a.rotation.z = t * 1.1; b.rotation.z = -t * 2.3; }); return { q, fade: 1, mats: [...Object.values(set), base.material, a.material, b.material] };
    });
    this.decor(world, th); this.arrow.visible = false;
  }
  tiles(world, th, add) {
   for (const L of [0, 1]) {
    const pos = [], cl = [], e = th.space || L ? 0.975 : 1; // panel seams on plated floors
    for (const a of world.all) {
      if (a.L !== L) continue;
      if (!a.solid) continue;
      const y = (dx, dz) => { if (!a.ramp) return a.h; const [ux, uz] = DIRS[a.ramp]; return a.h + STEP * (1 + dx * ux + dz * uz) / 2; };
      const P = (dx, dz) => [a.x + dx, y(dx, dz) + 0.008, a.z + dz], k = (a.c + a.r) & 1;
      const c = col(a.mat === 'sand' ? th.sand[k] : a.mat === 'ice' ? '#c9f3ff' : a.boost ? '#1b3b8f' : (L ? th.deck : th.tile)[k]); if (a.ramp) c.multiplyScalar(k ? 0.95 : 1.06);
      for (const p of [P(-e, -e), P(-e, e), P(e, e), P(-e, -e), P(e, e), P(e, -e)]) { pos.push(...p); cl.push(c.r, c.g, c.b); }
    }
    if (!pos.length) continue;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); geo.computeVertexNormals();
    const m = lam('#ffffff', { vertexColors: true, ...(th.space ? { roughness: 0.42, metalness: 0.45 } : {}), ...(L ? { transparent: true } : {}) }); if (L) this.deckMats.push(m); add(geo, pierce(m, world.cup), false);
   }
    // ramps get arrows so slopes read from a low camera
    for (const a of world.all) if (a.ramp) {
      const D = DIRS[a.ramp]; if (world.cell(a.c + D[0], a.r + D[1], a.L)?.ch === '~') { const l = piece('lip', { paint: paint(th.arm), glow: glow('#ffd23f', 2.4) }); l.position.set(a.x + D[0], a.h + STEP, a.z + D[1]); l.rotation.y = -Math.atan2(D[0], -D[1]); this.g.add(l); }
      const [ux, uz] = DIRS[a.ramp], tilt = Math.atan2(STEP, 2), m = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.4), new THREE.MeshBasicMaterial({ map: this.chev, transparent: true, opacity: 0.4, depthWrite: false }));
      m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-uz, 0, ux), new THREE.Vector3(ux * Math.cos(tilt), Math.sin(tilt), uz * Math.cos(tilt)), new THREE.Vector3(-ux * Math.sin(tilt), Math.cos(tilt), -uz * Math.sin(tilt)))); m.position.set(a.x, a.h + STEP / 2 + 0.02, a.z); this.g.add(m);
    }
  }
  movers(world, th) {
    const seen = new Set(), set = { paint: paint(th.mover), glow: glow('#ffd23f', 2.4) }, arm = { paint: paint(th.arm), glow: glow('#ff3b3b', 3) }, mill = { paint: paint(world.level.set ? '#17a3a0' : '#e2452c'), glow: glow('#ffc45a', 1.8) };
    for (const c of world.movers) {
      const m = c.mover, G = piece(m.t === 'slide' ? `crusher_${m.w}_${m.d}` : m.t === 'spin' ? `arm_${m.len}` : 'sail', m.t === 'slide' ? set : m.t === 'spin' ? arm : mill); this.g.add(G);
      this.anim.push(() => { G.position.set(c.o[0], c.y + (m.t === 'mill' ? 2.3 : 0), c.o[2]); if (m.t === 'spin') G.rotation.y = -Math.atan2(c.U[2], c.U[0]); if (m.t === 'mill') G.rotation.z = Math.atan2(c.U[1], c.U[0]); });
      if (seen.has(m)) continue; seen.add(m);
      if (m.t === 'spin') { const h = piece('hub', {}); h.position.set(c.cx, c.y, c.cz); this.g.add(h); }
      if (m.t === 'mill') { const T = piece('mill', mill), h = piece('millhub', {}); T.position.set(c.cx, c.y, c.cz); h.position.set(c.cx, c.y + 2.3, c.cz + 0.1); h.rotation.x = Math.PI / 2; this.g.add(T, h); }
    }
  }
  cup(world) {
    const C = world.cup, G = new THREE.Group(); G.position.set(C.x, C.y, C.z);
    // a lined cup: walls seen from inside, darker with depth, and a floor at the bottom
    const wall = new THREE.CylinderGeometry(CUP_R, CUP_R, CUP_D, 48, 6, true).translate(0, 0.012 - CUP_D / 2, 0), shade = []; for (let i = 0; i < wall.attributes.position.count; i++) { const k = 0.2 + 0.8 * (1 + (wall.attributes.position.getY(i) - 0.012) / CUP_D) ** 1.6; shade.push(k, k, k); }
    wall.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
    const liner = new THREE.Mesh(wall, lam('#dfe3ee', { vertexColors: true, side: THREE.BackSide, roughness: 0.6 })), floor = new THREE.Mesh(new THREE.CircleGeometry(CUP_R, 48).rotateX(-Math.PI / 2), lam('#2b3042', { roughness: 0.9 })); floor.position.y = 0.012 - CUP_D; liner.receiveShadow = floor.receiveShadow = true;
    const ring = piece('cup', {}), pole = piece('pole', {}), pin = new THREE.Group(); ring.position.y = 0.006; pole.position.y = -CUP_D; pole.scale.y = (2.9 + CUP_D) / 2.9; // the pin stands on the bottom
    const fg = new THREE.PlaneGeometry(1.15, 0.7, 10, 1); fg.translate(0.575, 0, 0); const base = fg.attributes.position.array.slice(), flag = new THREE.Mesh(fg, lam('#ffb81f', { side: THREE.DoubleSide, emissive: '#ff9d00', emissiveIntensity: 0.5, roughness: 0.6 })); flag.position.y = 2.55; flag.castShadow = true;
    this.mag = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff5a5a', transparent: true, depthWrite: false })); this.mag.position.y = 0.05; this.mag.visible = false;
    pin.add(pole, flag); G.add(liner, floor, ring, pin, this.mag); this.g.add(G); let up = false, hold = 0;
    this.anim.push((t, dt) => { // the pin lifts out for any ball that is close, or coming in fast
      let near = false; for (const b of world.balls) { if (!b.inPlay || Math.abs(b.p[1] - C.y) > 1.6) continue; const d = Math.hypot(b.p[0] - C.x, b.p[2] - C.z), s = b.asleep ? 0 : Math.hypot(b.v[0], b.v[2]); if (!b.holed && d < (up ? 3 : 2.4) + s * 0.35) near = true; if (b.holed && this.sinking) near = true; }
      hold = near ? 0.5 : hold - dt; up = hold > 0; this.pin = pin.position.y += ((up ? 1.9 : 0) - pin.position.y) * Math.min(1, dt * (up ? 11 : 5)); });
    this.anim.push(t => { const p = fg.attributes.position; for (let i = 0; i < p.count; i++) p.array[i * 3 + 2] = Math.sin(t * 5 - base[i * 3] * 4) * 0.12 * base[i * 3]; p.needsUpdate = true; if (this.mag.visible) { const k = 1 - (t * 0.8) % 1; this.mag.scale.setScalar(0.5 + k * 4); this.mag.material.opacity = 1 - k * 0.9; } });
  }
  box(b) {
    // glassy, so the course behind stays readable: faint panels, a slightly stronger frame, a clear question mark
    const see = (m, o) => Object.assign(m, { transparent: true, opacity: o, depthWrite: false }), m = piece('crate', { paint: see(paint('#ffb020', { metalness: 0.2, roughness: 0.25, emissive: '#ff9a00', emissiveIntensity: 0.35 }), 0.42), Navy: see(paint('#7fb4ff', { roughness: 0.1 }), 0.1), glow: see(glow('#ffd86b', 2.2), 0.8) }); m.traverse(o => { o.castShadow = false; o.renderOrder = 3; }); this.g.add(m);
    const spot = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: hot('#ffc531', 1.4), transparent: true, opacity: 0.7, depthWrite: false })); spot.position.set(b.x, b.y + 0.02, b.z); this.g.add(spot); m.scale.setScalar(1);
    this.anim.push((t, dt) => { const k = b.active ? 1 : 0; m.scale.setScalar(Math.max(0.001, m.scale.x + (k - m.scale.x) * Math.min(1, dt * 9))); m.position.set(b.x, b.y + 0.75 + Math.sin(t * 2.4 + b.x) * 0.1, b.z); m.rotation.y = t * 1.3; spot.rotation.y = t * 1.3; spot.visible = b.active; }); return m;
  }
  env(i) { // one small HDR room per theme, prefiltered for reflections
    if (this.envs[i]) return this.envs[i]; const th = THEMES[i], S = new THREE.Scene(), B = (c, k) => new THREE.MeshBasicMaterial({ color: hot(c, k), side: THREE.DoubleSide });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { a: { value: col(th.sky[0]) }, b: { value: col(th.sky[1]) }, g: { value: col(th.ground).multiplyScalar(i === 2 ? 0.45 : 0.45) }, k: { value: i > 1 ? 1.6 : 1.1 } }, vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p;uniform vec3 a,b,g;uniform float k;void main(){vec3 c=mix(b,a,smoothstep(0.,.7,p.y));c=mix(g,c,smoothstep(-.06,.06,p.y));gl_FragColor=vec4(c*k,1.);}' })); S.add(sky);
    for (const [x, y, z, w, h, k] of [[-14, 18, 9, 12, 7, 9], [16, 14, -8, 5, 12, 4], [0, 24, -4, 16, 3, 5], [4, 8, 22, 14, 2, 3]]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), B(th.sun, k)); q.position.set(x, y, z); q.lookAt(0, 0, 0); S.add(q); }
    return this.envs[i] = this.pm.fromScene(S, 0.03).texture;
  }
  space(world) {
    const g = this.g, n = 1500, pos = new Float32Array(n * 3), cl = new Float32Array(n * 3), rand = rng(77); this.scene.fog.near = 90; this.scene.fog.far = 260;
    for (let i = 0; i < n; i++) { const a = rand() * 6.283, y = rand() * 2 - 1, q = Math.sqrt(1 - y * y), k = 0.4 + rand() ** 6 * 5; pos.set([Math.cos(a) * q * 200, y * 200, Math.sin(a) * q * 200], i * 3); const c = hot(['#ffffff', '#bcd4ff', '#ffe2b8'][i % 3], k); cl.set([c.r, c.g, c.b], i * 3); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setAttribute('color', new THREE.BufferAttribute(cl, 3)); g.add(new THREE.Points(sg, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, fog: false })));
    const pl = new THREE.Mesh(new THREE.SphereGeometry(46, 64, 40), new THREE.ShaderMaterial({ uniforms: { l: { value: new THREE.Vector3(-0.55, 0.75, 0.35).normalize() } }, vertexShader: 'varying vec3 n,q,w;void main(){n=normalize(mat3(modelMatrix)*normal);q=position;w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}', fragmentShader: 'varying vec3 n,q,w;uniform vec3 l;void main(){float b=sin(q.y*.32+sin(q.x*.09+q.y*.11)*1.6+sin(q.z*.13)*.8);vec3 c=mix(vec3(.10,.22,.62),vec3(.85,.42,.16),smoothstep(-.7,.9,b));c=mix(c,vec3(.95,.82,.6),smoothstep(.75,1.,sin(q.y*.9+b*2.)));float d=max(dot(n,l),0.);float r=pow(1.-max(dot(n,normalize(cameraPosition-w)),0.),3.);gl_FragColor=vec4(c*c*(d*.75+.01)+vec3(.25,.55,1.6)*r*(d+.08)*1.1,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); pl.position.set(52, -18, -120); g.add(pl); this.anim.push(t => { pl.rotation.y = t * 0.01; });
  }
  decor(world, th) {
    if (th.space) return this.asteroids(world);
    const rand = rng(world.level.name.length * 977 + world.rows * 31 + 7), set = world.level.set, spots = [], W = world.cols + 1, H = world.rows + 1;
    for (let i = 0; i < 700 && spots.length < 90; i++) {
      const x = (rand() * 2 - 1) * (W + 26), z = (rand() * 2 - 1) * (H + 26); let ok = true;
      for (let dx = -10; dx <= 10 && ok; dx += 2) for (let dz = -10; dz <= 10; dz += 2) { if (Math.abs(dx) + Math.abs(dz) < 15 && world.at(x + dx, z + dz)?.solid) { ok = false; break; } } // room for the camera behind a ball at the edge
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
  asteroids(world) {
    const rand = rng(world.rows * 91 + world.cols), geo = new THREE.IcosahedronGeometry(1, 1), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.78 + 0.4 * Math.abs(Math.sin(p.getX(i) * 5.1 + p.getY(i) * 3.7) * Math.cos(p.getZ(i) * 4.3)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } geo.computeVertexNormals();
    const n = 46, m = new THREE.InstancedMesh(geo, lam('#6d6a78', { flatShading: true, roughness: 0.95 }), n), o = new THREE.Object3D(), R = Math.max(world.cols, world.rows); for (let i = 0; i < n; i++) { const a = rand() * 6.283, d = R + 12 + rand() * 45; o.position.set(Math.cos(a) * d, -4 - rand() * 24, Math.sin(a) * d); o.rotation.set(rand() * 6, rand() * 6, 0); o.scale.setScalar(0.5 + rand() ** 3 * 5); o.updateMatrix(); m.setMatrixAt(i, o.matrix); } m.frustumCulled = false; this.g.add(m);
  }
  spark(x, y, z, color, n = 10, sp = 3, size = 0.08, life = 0.7, g = 7) { for (let i = 0; i < n && this.parts.length < 400; i++) { const a = Math.random() * 6.28, u = Math.random(); this.parts.push({ x, y, z, vx: Math.cos(a) * sp * Math.sqrt(1 - u * u) * (0.4 + Math.random() * 0.6), vy: u * sp, vz: Math.sin(a) * sp * Math.sqrt(1 - u * u) * (0.4 + Math.random() * 0.6), c: col(color), s: size * (0.6 + Math.random() * 0.8), l: life * (0.6 + Math.random() * 0.4), m: life, g }); } }
  confetti(x, y, z, color) { for (const c of [color, '#ffc531', '#ffffff']) this.spark(x, y + 0.2, z, c, 26, 7, 0.09, 1.5, 9); }
  boom(x, y, z) { this.spark(x, y, z, '#ff9d2e', 40, 9, 0.17, 0.8, 6); this.spark(x, y, z, '#4b4450', 24, 5, 0.28, 1.1, 1); this.shake = 1; }
  label(p) { // character sticker over an outlined name
    const t = canvasTex(256, 176, g => { const go = img => { g.clearRect(0, 0, 256, 176); if (img) g.drawImage(img, 74, 0, 108, 119); g.font = '40px "Lilita One", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 13; g.strokeStyle = '#1a1430'; g.strokeText(p.name, 128, 146, 236); g.fillStyle = '#fff'; g.fillText(p.name, 128, 146, 236); }; go(); const im = new Image(); im.onload = () => { go(im); t.needsUpdate = true; }; im.src = 'data:image/svg+xml,' + encodeURIComponent(head(p.animal, 'ok').replace('style="width:1em;height:auto"', 'width="240" height="264"')); });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true, toneMapped: false })); s.scale.set(1.75, 1.2, 1); s.center.set(0.5, 0.1); s.renderOrder = 9; return s;
  }
  ball(p) {
    let o = this.balls.get(p.id); if (o && o.name === p.name + p.animal) return o; if (o) this.g.remove(o.m, o.tag, o.sh, o.stars);
    const skin = { paint: paint(p.color, { roughness: 0.22, metalness: 0.05, transparent: true }), White: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3, vertexColors: true, transparent: true }) }, m = piece('ball', skin);
    const sh = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.25, depthWrite: false }));
    const stars = new THREE.Group(); for (let i = 0; i < 4; i++) { const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), new THREE.MeshBasicMaterial({ color: '#ffe14d' })); s.position.set(Math.cos(i * 1.571) * 0.42, 0, Math.sin(i * 1.571) * 0.42); stars.add(s); }
    o = { m, skin, sh, stars, tag: this.label(p), name: p.name + p.animal, last: null, sink: 0, tr: 0 }; this.balls.set(p.id, o); this.g.add(m, sh, stars, o.tag); return o;
  }
  drawBalls(G, dt) {
    const ax = new THREE.Vector3(), q = new THREE.Quaternion();
    for (const [id, o] of this.balls) if (!G.player(id)) { this.g.remove(o.m, o.tag, o.sh, o.stars); this.balls.delete(id); }
    for (const p of G.players) {
      const b = p.ball; if (!b) continue; const o = this.ball(p), [x, y, z] = b.p; o.sink = b.holed ? o.sink + dt : 0; if (b.holed && o.sink < 1.3) this.sinking = 0.1;
      const vis = b.inPlay && (!b.holed || o.sink < 1.3) && !G.bombs.some(B => B.owner === p.id); o.m.visible = vis; o.tag.visible = b.inPlay && !b.holed && G.phase !== 'intro' && !(p === G.cur && G.phase === 'aim');
      o.sh.visible = vis && p.shield; o.stars.visible = vis && !!p.pending.stun; if (!vis) { o.last = null; continue; }
      if (o.last) { const dx = x - o.last[0], dz = z - o.last[2], d = Math.hypot(dx, dz); if (d > 1e-5 && d < 2) { ax.set(dz / d, 0, -dx / d); q.setFromAxisAngle(ax, d / b.r); o.m.quaternion.premultiply(q); } }
      o.last = [x, y, z]; o.m.position.set(x, y, z); if (b.holed) { const C = this.world.cup, k = Math.min(1, o.sink * 6), t = o.sink, low = C.y - CUP_D + 0.02 + b.r, fall = y + Math.min(0, b.v[1]) * t - 9 * t * t, hop = Math.max(0, 0.12 - Math.abs(t - 0.36) * 1.1); o.m.position.set(x + (C.x - x) * k * 0.7, Math.max(low + (t > 0.25 && t < 0.47 ? hop : 0), fall), z + (C.z - z) * k * 0.7); }
      o.m.scale.setScalar(b.r); o.skin.paint.opacity = o.skin.White.opacity = b.fx.ghost || p.pending.ghost ? 0.38 : 1; o.sh.position.copy(o.m.position); o.sh.scale.setScalar(b.r * 1.5 + Math.sin(this.t * 4) * 0.02);
      o.stars.position.set(x, y + b.r + 0.35, z); o.stars.rotation.y = this.t * 4; o.tag.position.set(x, y + b.r + 0.12, z);
      if ((b.fx.bomb || p.pending.bomb) && Math.random() < dt * 22) this.spark(x, y + b.r, z, '#ffb02e', 1, 1.4, 0.045, 0.35); // lit fuse
      const sp = Math.hypot(...b.v); o.tr += dt * sp; if (sp > 5 && o.tr > 0.35) { o.tr = 0; this.spark(x, y, z, b.fx.ice ? '#9ff3ff' : b.fx.power ? '#ff8a3d' : p.color, 1, 0.3, b.r * 0.45, 0.5, 0); }
    }
  }
  tornadoMesh(T) {
    const G = new THREE.Group(), rings = []; for (let i = 0; i < 13; i++) { const r = 0.22 + i * 0.105, m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.09 + i * 0.012, 6, 22, 5.2).rotateX(Math.PI / 2), lam(this.th === THEMES[2] ? '#c9a5a0' : '#dfe9f2', { transparent: true, opacity: 0.72 })); m.position.y = 0.12 + i * 0.27; rings.push(m); G.add(m); }
    const danger = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.2, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false })); danger.position.y = 0.03; G.add(danger); G.position.set(T.x, T.y, T.z); this.g.add(G);
    G.tick = t => rings.forEach((m, i) => { m.rotation.y = -t * (9 - i * 0.35) + i; m.position.x = Math.sin(t * 2.6 + i * 0.32) * 0.022 * i; m.position.z = Math.cos(t * 2.1 + i * 0.32) * 0.022 * i; }); return G;
  }
  sync(map, list, make) { for (const [k, m] of map) if (!list.includes(k)) { this.g.remove(m); map.delete(k); } for (const k of list) if (!map.has(k)) map.set(k, make(k)); }
  bombMesh(B) { const lit = glow('#ff2a1a', 1), G = new THREE.Group(), m = piece('bomb', { glow: lit }), r = new THREE.Mesh(new THREE.RingGeometry(BLAST - 0.1, BLAST, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff4a3d', transparent: true, opacity: 0.8, depthTest: false })); G.add(m, r); G.position.set(B.x, B.y + 0.03, B.z); this.g.add(G); G.tick = t => { const f = Math.sin(t * (9 + (FUSE - B.fuse) * 16)) > 0; lit.color.copy(hot('#ff2a1a', f ? 5 : 0.25)); if (f) this.spark(B.x, B.y + 0.75, B.z, '#ffd23f', 1, 1.6, 0.05, 0.3); }; return G; }

  frame(G, dt, overview) {
    this.t += dt; const t = this.t, w = this.world; if (!w) return;
    for (const f of this.anim) f(t, dt); this.sinking = Math.max(0, (this.sinking || 0) - dt);
    this.drawBalls(G, dt); this.sync(this.tw, w.tornadoes, T => this.tornadoMesh(T)); this.sync(this.bm, G.bombs, B => this.bombMesh(B)); for (const m of [...this.tw.values(), ...this.bm.values()]) m.tick(t);
    this.mag.visible = !!(G.cur && (G.cur.pending.magnet || G.cur.ball.fx.magnet));
    // particles
    const o = this.po ||= new THREE.Object3D(); let n = 0; this.parts = this.parts.filter(p => (p.l -= dt) > 0);
    for (const p of this.parts) { p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; o.position.set(p.x, p.y, p.z); o.scale.setScalar(p.s * Math.min(1, 2 * p.l / p.m)); o.rotation.set(p.l * 5, p.l * 7, 0); o.updateMatrix(); this.partMesh.setMatrixAt(n, o.matrix); this.partMesh.setColorAt(n++, p.c); }
    this.partMesh.count = n; this.partMesh.instanceMatrix.needsUpdate = true; this.partMesh.instanceColor.needsUpdate = true;
    // arrow
    const aim = G.phase === 'aim' && G.canShoot; this.arrow.visible = aim;
    if (aim) {
      const b = G.cur.ball, y = G.aimYaw, k = G.cur.pending.power ? 1 : G.aimPull, len = 2.2 + k * 3.2 + (G.cur.pending.power ? 2.6 : 0), c = col('#ffffff').lerp(col(k > 0.75 ? '#ff4a3d' : '#ffc531'), k ? 0.5 + k / 2 : 0);
      this.arrow.position.set(b.p[0], b.p[1] - b.r + 0.06, b.p[2]); this.arrow.rotation.y = -y; this.dots.forEach((d, i) => { const q = 0.45 + b.r + i * 0.38; d.visible = q < len + b.r - 0.25; d.position.z = -q; d.material.color.copy(c); }); this.tip.position.z = -(len + b.r); this.tip.material.color.copy(c); this.tip.scale.setScalar(1 + k * 0.5);
    }
    this.camera(G, dt, overview); this.seeThrough(G, dt); this.r.render(this.scene, this.cam);
  }
  // fade the deck when it is between the camera and the ball in play
  seeThrough(G, dt) {
    for (const g of this.gates) { // a gate between the camera and the ball
      const q = g.q, b = G.phase === 'intro' || G.phase === 'lobby' ? null : G.cur?.ball.p, c = this.cam.position; let hide = false;
      if (b) { const f = p => (p.x - q.x) * q.D[0] + (p.z - q.z) * q.D[1], db = f({ x: b[0], z: b[2] }), dc = f(c); if (db * dc < 0) { const k = db / (db - dc), y = b[1] + (c.y - b[1]) * k, s = (b[0] + (c.x - b[0]) * k - q.x) * q.D[1] - (b[2] + (c.z - b[2]) * k - q.z) * q.D[0]; hide = Math.abs(s) < 1.4 && y > q.y - 0.2 && y < q.y + 1.9; } }
      g.fade += ((hide ? 0.16 : 1) - g.fade) * Math.min(1, dt * 8); for (const m of g.mats) { m.opacity = g.fade; if (m.blending !== THREE.AdditiveBlending) m.depthWrite = g.fade > 0.9; }
    }
    if (!this.deckMats.length) return; let hide = false; const w = this.world, f = G.phase === 'intro' || G.phase === 'lobby' ? null : G.cur?.ball.p, c = this.cam.position;
    if (f) for (let i = 0; i <= 40 && !hide; i++) { const k = i / 40, x = f[0] + (c.x - f[0]) * k, y = f[1] + (c.y - f[1]) * k, z = f[2] + (c.z - f[2]) * k, u = w.cell(Math.round(x / 2 + (w.cols - 1) / 2), Math.round(z / 2 + (w.rows - 1) / 2), 1); if (u?.solid && y < u.h && y > u.h - 1.6 && f[1] < u.h - 0.1) hide = true; }
    this.fade += ((hide ? 0.24 : 1) - this.fade) * Math.min(1, dt * 7); for (const m of this.deckMats) { m.opacity = this.fade; m.depthWrite = this.fade > 0.9; }
  }
  // drop the resolution a step whenever the screen can't keep up
  pace(ms) { this.slow = this.slow * 0.97 + ms * 0.03; this.held = (this.held || 0) + 1; if (this.held > 120 && this.slow > 25 && this.q > 0.65) { this.q *= 0.82; this.r.setPixelRatio(this.q); this.size(); this.held = 0; this.slow = 16; } }
  camera(G, dt, overview) {
    const P = new THREE.Vector3(), L = new THREE.Vector3(), w = this.world, t = this.t; let ease = 4.5;
    const behind = (x, y, z, yaw, d, h, ahead) => { P.set(x - Math.sin(yaw) * d, y + h, z + Math.cos(yaw) * d); L.set(x + Math.sin(yaw) * ahead, y + 0.3, z - Math.cos(yaw) * ahead); };
    const fit = () => { const v = this.cam.fov * Math.PI / 360, h = Math.max((w.rows + 3) / Math.tan(v) * 0.88, (w.cols + 3) / Math.tan(v) / this.cam.aspect); const s = h * 0.13; P.set(0, h * 1.12, h * 0.42 + s); L.set(0, 0, s); };
    if (G.phase === 'lobby') { const R = this.R * 1.25; P.set(Math.sin(t * 0.12) * R, R * 0.62, Math.cos(t * 0.12) * R); L.set(0, 0, 0); ease = 2; }
    else if (G.phase === 'intro') { const k = Math.min(1, G.time / 3.8), s = k * k * (3 - 2 * k), a = w.cup, b = w.tee, yaw = w.suggestYaw(b.x, b.z, b.y + 0.2), x = a.x + (b.x - a.x) * s, z = a.z + (b.z - a.z) * s, up = 5.5 + Math.sin(s * Math.PI) * 5; P.set(x - Math.sin(yaw) * 8, up, z + Math.cos(yaw) * 8); L.set(x, a.y + (b.y - a.y) * s, z); ease = G.time < 0.1 ? 1e3 : 6; }
    else if (overview && G.phase !== 'holeEnd') { fit(); ease = 5; }
    else if (G.phase === 'holeEnd' || G.phase === 'final') { const c = w.cup; P.set(c.x + Math.sin(t * 0.3) * 8, c.y + 5, c.z + Math.cos(t * 0.3) * 8); L.set(c.x, c.y + 0.5, c.z); ease = 2; }
    else if (G.cur) {
      const b = G.cur.ball, B = G.bombs[0]; let yaw = G.base;
      if (G.phase === 'roll') { const s = Math.hypot(b.v[0], b.v[2]); if (s > 2 && !b.holed) this.wantYaw = Math.atan2(b.v[0], -b.v[2]); yaw = this.wantYaw ?? G.base; } else this.wantYaw = G.yaw;
      const d = Math.atan2(Math.sin(yaw - this.camYaw), Math.cos(yaw - this.camYaw)); this.camYaw += d * Math.min(1, dt * (G.phase === 'roll' ? 1.3 : 7));
      if (B) { behind(B.x, B.y, B.z, this.camYaw, 9.5, 7, 0); ease = 5; } else behind(b.p[0], Math.max(0, b.p[1] - b.r), b.p[2], this.camYaw, 6.2, 4, 2.6);
      if (G.phase === 'roll') ease = 6;
    } else fit();
    const k = Math.min(1, dt * ease); this.pos.lerp(P, k); this.look.lerp(L, Math.min(1, k * 1.4)); this.shake = Math.max(0, this.shake - dt * 1.8); const s = this.shake * this.shake * 0.35;
    this.cam.position.set(this.pos.x + (Math.random() - 0.5) * s, this.pos.y + (Math.random() - 0.5) * s, this.pos.z + (Math.random() - 0.5) * s); this.cam.lookAt(this.look);
  }
}
