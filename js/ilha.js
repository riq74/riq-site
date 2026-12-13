import * as T from './vendor/three/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/three/RoundedBoxGeometry.js';

const root = document.querySelector('.archipelago');
const canvas = root.querySelector('canvas');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const stops = [
  ['Ilha do Riq', 'Conhecer a mesa', '#mesa'],
  ['Oficina', 'Explorar projetos', '#oficina'],
  ['Farol', 'Casos de trabalho', '/trabalho/'],
];
const names = root.querySelectorAll('[data-stop]'),
  visit = root.querySelector('.visit');
// Shared by the 3D hit test, keyboard links and the WebGL-free postcards.
// Positions are relative to the island centre, at the height of the lawn.
function point(stop, pos, size, tag, label, go, anchorRatio = 0.47) {
  const position = new T.Vector3(...pos);
  const anchor = position.clone();
  anchor.y += size[1] * anchorRatio;
  return { stop, position, anchor, size: new T.Vector3(...size), tag, label, go };
}
const jump = (stop) => root.querySelector('[data-stop="' + stop + '"]').click();
const demo = (detail) => document.dispatchEvent(new CustomEvent('riq:demo', { detail }));
const points = [
  point(0, [-4.7, 1.3, -0.26], [3.1, 3.3, 3], 'Oficina', 'Ir à oficina', () => jump(1)),
  point(0, [0, 1.5, 0.55], [6.1, 3, 1.4], 'Mesa', 'Conhecer a mesa', () => visit.click()),
  point(0, [5.32, 2.2, -1.52], [2.2, 5.1, 2.2], 'Farol', 'Ir ao farol', () => jump(2)),
  point(1, [-3.68, 0.95, 0.93], [2.4, 2.3, 2.3], 'Tipografia', 'Tipografia de rua', () =>
    demo('#demo-tipografia'),
  ),
  point(1, [0, 1.68, -0.14], [3.46, 3.4, 2.56], 'ASCII', 'Conversor ASCII', () =>
    location.assign('/ascii/'),
  ),
  point(1, [3.55, 2.3, 0.46], [2.3, 5, 2.1], 'Escrita', 'Escrita à mão', () => demo('#demo-escrita')),
  point(2, [-1, 3, -0.6], [3.2, 7.6, 3.2], 'Trabalho', 'Casos de trabalho', () => visit.click(), 0.24),
  point(2, [3.18, 2.1, -0.54], [2.8, 5.3, 2.5], 'Dossiê', 'Dossiê técnico', () =>
    location.assign('/dossie/'),
  ),
];
const signs = root.querySelector('.landmarks');
let visiblePoints = [];
function setSigns(stop) {
  visiblePoints = points.filter((p) => p.stop === stop);
  signs.replaceChildren();
  for (const item of visiblePoints) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'map-sign';
    button.setAttribute('aria-label', item.label);
    button.onclick = () => {
      item.go();
      if (!button.isConnected)
        root.querySelector('[data-stop][aria-pressed="true"]').focus({ preventScroll: true });
    };
    button.innerHTML = '<span></span><svg aria-hidden="true" width="1" height="1"><path/><path/></svg>';
    button.firstChild.textContent = item.tag;
    signs.append(button);
    item.button = button;
  }
}

// Distribute the labels in screen space. The arrow tips stay attached to the models.
function placeSigns(project, w, h) {
  const gap = w < 520 ? 92 : 119;
  const minY = w <= 760 && h > 560 ? 155 : h < 560 ? 87 : 110;
  const dots = visiblePoints
    .map((item) => ({ ...project(item.anchor), button: item.button }))
    .sort((a, b) => a.x - b.x);
  const center = (dots.length - 1) / 2;
  let last = 0;
  for (const [i, dot] of dots.entries()) {
    const { x, y, button } = dot;
    const side = (i - center) * (dots.length === 2 ? 2 : 1);
    const offset = Math.min(w * 0.075, 96) * side;
    const bx = Math.round(
      Math.max(last || gap * 0.53, Math.min(w - gap * (dots.length - i - 0.47), x + offset)),
    );
    last = bx + gap;
    const by = Math.round(Math.max(minY, Math.min(h * 0.71, y - (w < 600 ? 72 : 84))));
    const dx = Math.round(x - bx),
      dy = Math.round(y - by) - 6;
    const lineStart = dy > 0 ? 12 : -12;
    const bend = dx * 0.78 + (side < 0 ? 9 : -9);
    const mid = (dy + lineStart) / 2;
    const angle = Math.atan2(dy - mid, dx - bend);
    const wing = (a) => dx - 10 * Math.cos(angle + a) + ' ' + (dy - 10 * Math.sin(angle + a));
    const path = `M0 ${lineStart} Q${bend} ${mid} ${dx} ${dy} M${wing(.58)} L${dx} ${dy} ${wing(-.58)}`;
    button.style.transform = `translate(${bx}px,${by}px) translate(-50%,-50%)`;
    button.style.setProperty('--tilt', (side > 0 ? 4 : -4) + 'deg');
    const paths = button.lastChild.children;
    for (const line of paths)
      line.setAttribute('d', Math.abs(dy) < 27 || y < 0 || x < 0 || x > w ? '' : path);
  }
}
const context = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
if (context) start();
else showPostcards();

// The same portfolio destinations are reachable on devices without WebGL 2.
function showPostcards() {
  let stop = 0,
    night = false;
  const card = document.createElement('img');
  card.alt = '';
  card.className = 'postcard';
  canvas.replaceWith(card);
  const toggle = root.querySelector('.time-toggle');
  const update = () => {
    const [name, title, href] = stops[stop];
    for (const btn of names) btn.setAttribute('aria-pressed', String(Number(btn.dataset.stop) === stop));
    root.querySelector('.current').textContent = name;
    visit.href = href;
    visit.querySelector('span').textContent = title;
    setSigns(stop);
    layoutCard();
    card.src = 'assets/mesa/' + (night ? 'noite' : 'dia') + stop + '.webp?v=placas-1';
    toggle.title = night ? 'Amanhecer' : 'Anoitecer';
    toggle.setAttribute('aria-label', toggle.title);
    document.body.classList.toggle('night', night);
  };
  for (const btn of names)
    btn.onclick = () => {
      stop = Number(btn.dataset.stop);
      update();
    };
  toggle.onclick = () => {
    night = !night;
    update();
  };
  function layoutCard() {
    const w = root.clientWidth,
      h = root.clientHeight;
    const yaw = stop === 2 ? -0.2 : 0.17;
    const unit = (card.clientWidth * (stop ? 1.025 : 1)) / (1.6 * 16.65);
    placeSigns(
      ({ x, y, z }) => ({
        x: w / 2 + unit * (x * Math.cos(yaw) - z * Math.sin(yaw)),
        y: h / 2 + unit * ((x * Math.sin(yaw) + z * Math.cos(yaw)) * Math.sin(0.573) - y * Math.cos(0.573)),
      }),
      w,
      h,
    );
  }
  new ResizeObserver(layoutCard).observe(root);
  card.onclick = () => visit.click();
  root.classList.add('postcards');
  root.setAttribute('aria-label', 'Arquipélago');
  document.body.classList.add('has-world');
  root.hidden = false;
  update();
}

function start() {
  const pi = Math.PI,
    { sin, cos, abs } = Math;
  let seed = 741;
  function rnd() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  const range = (a, b) => a + rnd() * (b - a);
  const pick = (a) => a[Math.floor(a.length * rnd())];
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-12, 12, 8, -8, 0.1, 145);
  const renderer = new T.WebGLRenderer({
    canvas,
    context,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const light = new T.DirectionalLight(0xfff1d9, 2.32);
  light.position.set(-16, 24, 10);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  Object.assign(light.shadow.camera, { left: -29, right: 29, bottom: -26, top: 26, far: 86 });
  light.shadow.normalBias = 0.012;
  light.shadow.bias = -0.00025;
  const sky = new T.HemisphereLight(0xfffaf3, 0xb5a6f0, 1.62);
  scene.add(sky, light);
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowCanvas.height = 128;
  const paint = glowCanvas.getContext('2d');
  const radial = paint.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, alpha] of [
    [0, 1],
    [0.28, 0.65],
    [0.55, 0.29],
    [1, 0],
  ])
    radial.addColorStop(at, 'rgba(255,255,255,' + alpha + ')');
  paint.fillStyle = radial;
  paint.fillRect(0, 0, 128, 128);
  const falloff = new T.CanvasTexture(glowCanvas);
  const contactMaterial = new T.MeshBasicMaterial({
    color: 0x33230a,
    map: falloff,
    transparent: true,
    depthWrite: false,
    opacity: 0.47,
  });
  const glowMaterial = new T.SpriteMaterial({
    color: 0xffb832,
    map: falloff,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  const spotGeo = new T.PlaneGeometry();
  const spillMaterial = new T.MeshBasicMaterial({
    map: falloff,
    transparent: true,
    depthWrite: false,
    color: 0xff9d19,
    blending: T.AdditiveBlending,
  });
  function shadow(x, z, w, d, y = 1.246) {
    const m = new T.Mesh(spotGeo, contactMaterial);
    m.position.set(x, y, z);
    m.scale.set(w, d, 1);
    m.rotation.x = -Math.PI / 2;
    scene.add(m);
  }
  function glow(x, y, z, r) {
    const s = new T.Sprite(glowMaterial);
    s.position.set(x, y, z);
    s.scale.set(r, r, 1);
    scene.add(s);
  }
  const moon = new T.Color(0x627cfc),
    sun = new T.Color(0xfff1d9),
    daySky = new T.Color(0xfffaf3),
    twilight = new T.Color(0x899dff);
  let night = 0,
    dark = 0;
  const moonButton = root.querySelector('.time-toggle');
  moonButton.onclick = () => {
    dark = 1 - dark;
    document.body.classList.toggle('night', !!dark);
    moonButton.title = dark ? 'Amanhecer' : 'Anoitecer';
    moonButton.setAttribute('aria-label', moonButton.title);
    redraw();
  };
  function lightUp() {
    light.color.copy(sun).lerp(moon, night);
    light.intensity = 2.48 - 1.25 * night;
    sky.color.copy(daySky).lerp(twilight, night);
    sky.intensity = 1.62 - 1.16 * night;
    spillMaterial.opacity = 0.06 + night * 0.72;
    glowMaterial.opacity = 0.13 + night * 0.86;
    water.uniforms.night.value = night;
  }

  const wood = 0xa85626,
    bark = 0x783824,
    cream = 0xffebb9,
    blue = 0x1b4a94,
    navy = 0x162f46,
    red = 0xec4927,
    lemon = 0xffbb22;
  const leaves = [0x2e9e54, 0x77b830, 0x9cca32, 0x44ae50, 0x30834a];
  const stone = [0x847372, 0x988380, 0xc69878, 0x947267];
  const movers = [],
    towns = [],
    distantBoats = [];
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    flatShading: true,
    side: T.DoubleSide,
  });
  const boxGeo = new T.BoxGeometry(),
    rockGeo = new T.DodecahedronGeometry(1, 0),
    orbGeo = new T.IcosahedronGeometry(1, 1);
  function group(parent, x = 0, y = 0, z = 0, turn = 0) {
    const g = new T.Group();
    g.position.set(x, y, z);
    g.rotation.y = turn;
    parent.add(g);
    return g;
  }
  function mesh(g, geo, col, x, y, z, w = 1, h = 1, d = 1) {
    const m = new T.Mesh(geo, mat);
    m.userData.tint = col;
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    g.add(m);
    return m;
  }
  function block(g, c, x, y, z, w, h, d) {
    return mesh(g, boxGeo, c, x, y, z, w, h, d);
  }
  function round(g, c, x, y, z, w, h, d, r = 0.07) {
    return mesh(g, new RoundedBoxGeometry(w, h, d, 1, r), c, x, y, z);
  }
  function rock(g, c, x, y, z, w, h = w, d = w) {
    const m = mesh(g, rockGeo, c, x, y, z, w, h, d);
    m.rotation.set(rnd(), rnd() * pi, rnd());
    return m;
  }
  function ball(g, c, x, y, z, w, h = w, d = w) {
    return mesh(g, orbGeo, c, x, y, z, w, h, d);
  }
  function tube(g, c, x, y, z, rt, rb, h, n = 10) {
    return mesh(g, new T.CylinderGeometry(rt, rb, h, n), c, x, y, z);
  }
  function stick(g, c, a, b, r, n = 7) {
    const u = new T.Vector3(...a),
      v = new T.Vector3(...b),
      mid = u.clone().lerp(v, 0.5);
    const m = tube(g, c, ...mid.toArray(), r, r, u.distanceTo(v), n);
    m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.sub(u).normalize());
    return m;
  }
  // One draw call per static island, with the local transforms baked into vertex colors and positions.
  function bake(g, shadow = true) {
    const positions = [],
      colors = [],
      cache = new Map(),
      vec = new T.Vector3(),
      col = new T.Color();
    g.updateWorldMatrix(true, true);
    const inverse = g.matrixWorld.clone().invert();
    g.traverse((m) => {
      if (!m.isMesh) return;
      const geo = m.geometry,
        pos = geo.attributes.position,
        transform = inverse.clone().multiply(m.matrixWorld);
      col.set(m.userData.tint);
      for (let i = 0, n = geo.index?.count || pos.count; i < n; i++) {
        vec.fromBufferAttribute(pos, geo.index ? geo.index.getX(i) : i).applyMatrix4(transform);
        const low = m.geometry === rockGeo || m.geometry === orbGeo;
        const ao = low ? 0.76 + 0.24 * pos.getY(geo.index ? geo.index.getX(i) : i) : 1;
        positions.push(vec.x, vec.y, vec.z);
        colors.push(col.r * ao, col.g * ao, col.b * ao);
      }
      cache.set(geo.uuid, geo);
    });
    g.clear();
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const merged = new T.Mesh(geo, mat);
    merged.castShadow = shadow;
    merged.receiveShadow = true;
    g.add(merged);
    for (const obj of cache.values()) if (![boxGeo, rockGeo, orbGeo].includes(obj)) obj.dispose();
  }
  function land(g, rx, rz, x = 0, z = 0, tiers) {
    const count = 42,
      coords = [],
      rings = [];
    for (let i = 0; i < count; i++) {
      const a = (i * 2 * pi) / count,
        f = range(0.95, 1.045) + 0.048 * sin(a * 5 + 0.3);
      coords.push([rx * cos(a) * f, rz * sin(a) * f]);
    }
    for (const [scale, y, color] of tiers) {
      const ring = coords.map(([u, v]) => [x + scale * u, y, z + scale * v]);
      const prev = rings.at(-1),
        pts = [];
      if (prev)
        for (let i = 0; i < count; i++) {
          const j = (i + 1) % count;
          pts.push(...prev[i], ...ring[i], ...ring[j], ...prev[i], ...ring[j], ...prev[j]);
        }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
      mesh(g, geo, color, 0, 0, 0);
      rings.push(ring);
    }
  }
  function islet(g, rx, rz) {
    land(g, rx, rz, 0, 0, [
      [1.02, -0.25, cream],
      [0.96, 0.22, 0xedb364],
      [0.79, 0.39, 0xffda8a],
      [0, 0.39, 0xffdf9b],
    ]);
    land(g, rx * 0.9, rz * 0.79, 0, -0.55, [
      [1, 0.36, wood],
      [0.94, 0.86, 0xba7139],
      [0.95, 1.06, 0x789636],
      [0.91, 1.23, 0xb4cb3b],
      [0, 1.23, 0xafd144],
    ]);
    for (let i = 0; i < 33; i++) {
      const a = range(0, pi * 2),
        r = range(0.12, 0.61);
      if (Math.abs(cos(a)) < 0.31) continue;
      rock(
        g,
        pick(stone),
        cos(a) * rx * range(0.94, 1.06),
        0.05,
        sin(a) * rz * range(0.91, 1.14),
        r,
        r * 0.75,
        r * 0.9,
      );
    }
    for (let i = 0; i < 105; i++) {
      const a = rnd() * pi * 2,
        f = range(0.4, 0.79),
        x = cos(a) * rx * f,
        z = sin(a) * rz * f * 0.78 - 0.55;
      if (z > 1 && abs(x) < 1.1) continue;
      const h = range(0.12, 0.39);
      for (let j = -1; j < 2; j++)
        tube(
          g,
          pick([0x649c29, 0x8fb523, 0xf3dd4a]),
          x + j * 0.075,
          1.21 + h * 0.32,
          z,
          0.002,
          0.063,
          h,
          4,
        ).rotation.z = -j * 0.45;
      if (rnd() < 0.22) ball(g, pick([0xf86627, 0xffbe07, 0xffffe9]), x, 1.23 + h * 0.86, z, 0.09);
    }
  }
  function bush(g, x, y, z, r = 1) {
    for (let i = 0; i < 4; i++)
      rock(
        g,
        pick(leaves),
        x + range(-0.5, 0.5) * r,
        y + r * 0.32,
        z + range(-0.5, 0.5) * r,
        range(0.34, 0.62) * r,
      );
  }
  function palm(g, x, y, z, h) {
    const t = group(g, x, y, z, range(-1.4, 1.4)),
      bend = range(-0.26, 0.26);
    const p = (i) => [bend * h * i * i, h * i, 0];
    for (let i = 0; i < 8; i++)
      stick(t, i % 2 ? 0xba702d : 0x91502a, p(i / 8), p((i + 1) / 8), h * (0.033 - (0.011 * i) / 8));
    const crown = group(t, ...p(1));
    for (let j = 0; j < 10; j++) {
      const a = j * 2.4,
        l = h * range(0.35, 0.61),
        elev = j < 7 ? range(0.22, 0.47) : range(0.68, 0.91);
      const branch = group(crown, 0, 0, 0, a);
      const pts = [];
      function leaf(u, k) {
        return [
          u * l,
          l * (u * elev + 0.18 * sin(u * pi) - u * u * 0.52) - abs(k) * 0.055 * l,
          k * l * (0.027 + 0.139 * sin(u * pi)),
        ];
      }
      for (let i = 0; i < 6; i++) {
        const a = i / 6,
          b = (i + 1) / 6;
        for (const k of [1, -1]) {
          pts.push(
            ...leaf(a, 0),
            ...leaf(a, k),
            ...leaf(b, 0),
            ...leaf(a, k),
            ...leaf(b - 0.018, k),
            ...leaf(b, 0),
          );
        }
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
      mesh(branch, geo, pick([0x19723e, 0x27813d, 0x429933, 0x65ac26]), 0, 0, 0);
    }
    for (let j = 0; j < 3; j++) ball(crown, wood, 0.13 * cos(2 * j), -0.13, 0.14 * sin(2 * j), 0.145);
    bush(t, 0, 0, 0, h * 0.27);
  }
  function house(g, x, z, c, angle = 0, s = 1) {
    const h = group(g, x, 1.23, z, angle);
    h.scale.setScalar(s);
    const roof = pick([red, 0xd14c20, 0xc33c1a]);
    block(h, c, 0, 1, 0, 2.1, 2, 1.8);
    for (const side of [1, -1]) {
      block(h, roof, 0, 2.21, side * 0.56, 2.43, 0.16, 1.38).rotation.x = side * 0.48;
      for (let j = -5; j <= 5; j++)
        stick(h, 0xea662b, [j * 0.21, 2.62, 0], [j * 0.21, 2.02, side * 1.18], 0.051);
      block(h, cream, side * 1.06, 1.18, 0, 0.09, 0.86, 0.86);
      block(h, blue, side * 1.11, 1.18, 0, 0.05, 0.69, 0.67);
    }
    block(h, cream, -0.42, 0.75, 0.92, 0.83, 1.5, 0.12);
    block(h, 0x146783, -0.42, 0.69, 0.99, 0.66, 1.41, 0.09);
    block(h, cream, 0.49, 1.14, 0.92, 0.72, 0.83, 0.15);
    block(h, navy, 0.49, 1.14, 1, 0.54, 0.65, 0.06);
    block(h, cream, 0.49, 1.14, 1.04, 0.048, 0.65, 0.04);
    block(h, roof, 0.47, 0.69, 1, 0.8, 0.14, 0.36);
    block(h, cream, 0.69, 2.55, -0.26, 0.31, 0.91, 0.34);
  }
  function flags(g, x1, z1, x2, z2, h = 3.4) {
    const p = (t) => [x1 + (x2 - x1) * t, h - 0.54 * sin(t * pi), z1 + (z2 - z1) * t];
    for (const i of [0, 1]) stick(g, wood, [p(i)[0], 1, p(i)[2]], p(i), 0.054);
    for (let j = 0; j < 10; j++) {
      const a = p(j / 10),
        b = p((j + 1) / 10),
        m = p((j + 0.5) / 10);
      m[1] -= 0.4;
      m[2] += 0.08;
      stick(g, navy, a, b, 0.013, 4);
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute([...a, ...m, ...b], 3));
      mesh(g, geo, [red, lemon, blue, cream][j % 4], 0, 0, 0);
    }
  }
  function pier(g, x, z, angle = 0, length = 5) {
    const t = group(g, x, 0, z, angle);
    for (let i = 0; i < length * 3; i++) {
      block(t, pick([0xc68647, 0xe5a55f, 0xb97537]), 0, 0.51, i * 0.33, 1.7, 0.16, 0.307).rotation.y =
        range(-0.026, 0.026);
      if (i % 4 === 0) for (const s of [-1, 1]) tube(t, wood, s * 0.78, 0.33, i * 0.33, 0.108, 0.12, 1.12);
    }
    for (const s of [-1, 1]) block(t, bark, s * 0.62, 0.34, length / 2 - 0.14, 0.13, 0.18, length);
  }
  function lighthouse(g, x, z, s) {
    const l = group(g, x, 1.2, z);
    const cx = g.position.x + x,
      cz = g.position.z + z;
    glow(cx, 1.2 + 4.74 * s, cz + 0.39 * s, 3.2 * s);
    shadow(cx, cz, s * 3.9, s * 3.9);
    const lamp = new T.PointLight(0xffb13b, 0, 8, 1.5);
    lamp.position.set(cx, 1.2 + s * 4.64, cz + 0.87 * s);
    scene.add(lamp);
    movers.push((t) => {
      lamp.intensity = night * (16 + 3 * sin(2 * t));
    });
    l.scale.setScalar(s);
    for (let i = 0; i < 4; i++)
      tube(l, i % 2 ? red : cream, 0, i + 0.5, 0, 1.04 - i * 0.11, 1.15 - i * 0.11, 1, 14);
    tube(l, navy, 0, 4, 0, 0.96, 0.96, 0.21, 16);
    for (let j = 0; j < 12; j++)
      tube(l, navy, 0.89 * cos((j * pi) / 6), 4.3, 0.89 * sin((j * pi) / 6), 0.032, 0.032, 0.54, 5);
    mesh(l, new T.TorusGeometry(0.89, 0.035, 5, 24), navy, 0, 4.55, 0).rotation.x = pi / 2;
    tube(l, cream, 0, 4.7, 0, 0.57, 0.57, 1.29);
    for (let i = 0; i < 6; i++)
      tube(l, navy, 0.55 * cos((i * pi) / 3), 4.76, 0.55 * sin((i * pi) / 3), 0.04, 0.04, 1.15, 5);
    tube(l, red, 0, 5.53, 0, 0.1, 0.84, 0.67, 14);
    ball(l, lemon, 0, 5.91, 0, 0.14);
    for (let i = 0; i < 3; i++) block(l, navy, 0, 1.13 + i, 1.06 - i * 0.11, 0.23, 0.45, 0.1);
    block(l, wood, 0, 0.57, 1.1, 0.63, 1.17, 0.18);
  }
  function boat(x, z, turn, s, c) {
    const g = group(scene, x, 0.07, z, turn);
    g.scale.setScalar(s);
    tube(g, c, 0, 0.16, 0, 0.72, 0.45, 0.45, 8).scale.z = 2;
    tube(g, cream, 0, 0.38, 0, 0.74, 0.74, 0.1, 8).scale.z = 2;
    tube(g, wood, 0, 0.44, 0, 0.62, 0.62, 0.04, 8).scale.z = 2;
    tube(g, bark, 0, 1.73, 0, 0.033, 0.046, 2.7);
    for (const side of [1, -1]) {
      const geo = new T.BufferGeometry();
      geo.setAttribute(
        'position',
        new T.Float32BufferAttribute(
          [0, 0.74, 0.07 * side, 0, 3 - 0.28 * side, 0.07 * side, 0.18, 0.76, side * 1.22],
          3,
        ),
      );
      mesh(g, geo, side > 0 ? cream : c, 0, 0, 0);
    }
    bake(g, false);
    movers.push((t) => {
      g.rotation.z = 0.078 * sin(t * 1.45 + x);
      g.position.y = 0.1 + 0.064 * sin(t * 1.55 + z);
    });
    return g;
  }
  function logo(g) {
    const base = group(g, 0, 1.25, 0.55, 0.045);
    function contour(points) {
      return points.map(([x, y]) => new T.Vector2(x, y));
    }
    const chars = [
      [
        [0, 0],
        [0, 3],
        [1.65, 3],
        [2.16, 2.49],
        [2.16, 1.57],
        [1.7, 1.1],
        [2.36, 0],
        [1.43, 0],
        [0.89, 1.04],
        [0.79, 1.04],
        [0.79, 0],
      ],
      [
        [0, 0],
        [0, 3],
        [0.86, 3],
        [0.86, 0],
      ],
      [
        [0, 0.52],
        [0, 2.48],
        [0.5, 3],
        [1.88, 3],
        [2.36, 2.48],
        [2.36, 0.56],
        [2.71, 0.17],
        [2.18, -0.31],
        [1.83, 0],
        [0.5, 0],
      ],
    ];
    chars.forEach((p, i) => {
      const shape = new T.Shape(contour(p));
      if (i !== 1)
        shape.holes.push(
          new T.Path(
            contour(
              i === 0
                ? [
                    [0.77, 1.69],
                    [1.37, 1.69],
                    [1.37, 2.28],
                    [0.77, 2.28],
                  ]
                : [
                    [0.81, 0.76],
                    [1.55, 0.76],
                    [1.55, 2.23],
                    [0.81, 2.23],
                  ],
            ),
          ),
        );
      const geo = new T.ExtrudeGeometry(shape, {
        depth: 0.58,
        bevelThickness: 0.045,
        bevelSize: 0.045,
        bevelSegments: 2,
      });
      const l = group(base, [-3.13, -0.59, 0.54][i], 0, 0);
      mesh(l, geo, 0x134777, 0, 0, -0.38);
      mesh(l, geo, 0xfff7df, 0, 0, 0.292, 1, 1, 0.36);
    });
  }

  function atelier(g) {
    const pc = group(g, 0, 1.23, -0.14, -0.03);
    pc.scale.setScalar(0.84);
    round(pc, 0xf9dd9c, 0, 2, 0, 4.05, 4, 2.88, 0.25);
    round(pc, 0x463a3a, 0, 2.45, 1.42, 3.45, 2.59, 0.22, 0.2);
    round(pc, 0x064dda, 0, 2.45, 1.56, 3.12, 2.26, 0.23, 0.17);
    for (const s of [1, -1]) {
      block(pc, cream, s * 0.5, 2.78, 1.69, 0.24, 0.34, 0.04);
      block(pc, cream, s * 0.65, 2.28, 1.69, 0.24, 0.23, 0.04);
      block(pc, cream, s * 0.45, 2.06, 1.69, 0.21, 0.23, 0.04);
    }
    block(pc, cream, 0, 1.89, 1.69, 0.72, 0.21, 0.04);
    block(pc, navy, 0.8, 0.61, 1.45, 1.45, 0.14, 0.09);
    block(pc, red, -1.36, 0.62, 1.45, 0.33, 0.33, 0.08);
    round(pc, cream, 0, 0.13, 2.52, 4.04, 0.3, 1.45);
    for (let x = 0; x < 13; x++)
      for (let y = 0; y < 4; y++)
        block(
          pc,
          y === 3 && x === 12 ? red : 0xe0bf85,
          (x - 6) * 0.29,
          0.335,
          2.07 + y * 0.29,
          0.245,
          0.17,
          0.23,
        );
    const cup = group(g, 3.55, 1.23, 0.46, 0.28);
    tube(cup, red, 0, 0.88, 0, 0.81, 0.67, 1.76, 16);
    for (let j = -2; j <= 2; j++) {
      const pen = group(cup, j * 0.09, 0.98, (j % 2) * 0.28);
      pen.rotation.z = -j * 0.158;
      const h = range(2.5, 3.9);
      tube(pen, pick([blue, 0x309647, lemon, navy]), 0, h * 0.5, 0, 0.17, 0.17, h, 6);
      tube(pen, cream, 0, h + 0.24, 0, 0.04, 0.17, 0.5, 6);
      tube(pen, navy, 0, h + 0.55, 0, 0.002, 0.065, 0.26, 6);
    }
    for (let i = 0; i < 5; i++)
      block(g, pick([blue, red, lemon]), -3.68, 1.43 + i * 0.37, 0.93, 2, 0.36, 2.2).rotation.y = range(
        -0.24,
        0.25,
      );
  }
  function radar(g) {
    const tower = group(g, 3.18, 1.23, -0.54);
    for (const x of [-1, 1])
      for (const z of [-1, 1]) stick(tower, navy, [x * 0.86, 0, z * 0.86], [x * 0.21, 3, z * 0.21], 0.072);
    for (let i = 0; i < 3; i++) block(tower, red, 0, 0.44 + i, 0, 1.66 - i * 0.4, 0.09, 1.66 - i * 0.4);
    const dish = group(scene, 3.18 + 23, 4.65, -0.54 - 9);
    const face = group(dish);
    face.rotation.x = -0.48;
    ball(face, cream, 0, 0, 0, 1.32, 1.32, 0.28);
    for (let i = 0; i < 3; i++) stick(face, navy, [cos(i * 2.094), sin(i * 2.094), 0.1], [0, 0, 1.2], 0.04);
    ball(face, red, 0, 0, 1.18, 0.21);
    bake(dish, false);
    movers.push((t) => (dish.rotation.y = 0.95 * sin(t * 0.7)));
  }
  function build(x, z, index) {
    const g = group(scene, x, 0, z);
    islet(g, 9, 6.55);
    shadow(x, z + 0.35, 9, 3.8);
    shadow(x - 4.5, z - 0.2, 4.4, 4);
    shadow(x + 4.7, z, 3.5, 4);
    shadow(x + 0.44, z + 6.54, 3.3, 5.1, 0.032);
    shadow(x, z + 5, 4.5, 1.7, 0.406);
    for (let j = 0; j < 12; j++) {
      const a = (j * pi) / 6;
      shadow(x + 5.74 * cos(a), z + 2.93 * sin(a) - 0.66, 3, 2.2);
    }
    if (!index) {
      logo(g);
      lighthouse(g, 5.32, -1.52, 0.81);
      house(g, -4.7, -0.26, 0xffb624, 0.32, 0.94);
      house(g, -3.35, -2.19, 0x349fa4, 0.05, 0.78);
      house(g, 3.9, -2.45, 0xfe7a32, -0.22, 0.77);
      flags(g, -6.15, 1.15, -3.1, 2.22, 3.35);
    } else if (index === 1) {
      atelier(g);
      house(g, 5.72, -1.3, 0x47ada7, -0.35, 0.84);
      flags(g, 2.62, -1.86, 5.63, -1.13, 4.12);
    } else {
      lighthouse(g, -1, -0.6, 1.21);
      house(g, -3.77, -0.45, cream, 0.28, 1.12);
      radar(g);
      flags(g, 1.02, 1.64, 5.42, 1.08, 3.22);
    }
    for (let i = 0; i < 12; i++) {
      const u = range(-4.5, 4.5),
        v = range(-4, -2.4);
      const h = range(0.6, 1.54);
      rock(g, pick(stone), u, 1.17, v, 1.12, h, 1.21);
      bush(g, u, 1.42 + h * 0.63, v, 1.25);
    }
    for (const [u, v, h] of [
      [-6.26, -1.17, 3.95],
      [-5.61, 2.11, 2.38],
      [-2.24, -3.2, 4.4],
      [1.78, -3.3, 3.49],
      [4.33, 1.86, 2.96],
      [6.82, 0.68, 3.58],
    ])
      palm(g, u, 1.21, v, h);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 2 * pi;
      if (abs(cos(a)) < 0.27) continue;
      bush(g, cos(a) * 6.48, 1.22, sin(a) * 3.6 - 0.68, range(0.49, 1.25));
    }
    for (let i = index === 1 ? 4 : 0; i < 6; i++)
      block(g, 0xf5cf87, sin(i) * 0.15, 1.25, 1.36 + 0.48 * i, range(0.8, 1.52), 0.076, 0.39).rotation.y =
        range(-0.21, 0.21);
    for (let i = 0; i < 5; i++) block(g, wood, 0, 1.25 - i * 0.15, 3.28 + i * 0.34, 1.72, 0.28, 0.35);
    pier(g, 0, 4.68, 0.18, 4);
    for (const [u, v] of [
      [-1.47, 2.68],
      [2.32, 2.13],
      [-2.07, 3.65],
      [2.93, 3.71],
    ]) {
      if (index === 1 && u < 0 && v < 3.3) continue;
      const h = group(g, u, 1.2, v);
      shadow(x + u, z + v, 0.82, 0.9);
      glow(x + u, 2.73, z + v + 0.12, 1.37);
      const fire = new T.Mesh(spotGeo, spillMaterial);
      fire.position.set(x + u, 1.27, z + v);
      fire.rotation.x = -pi / 2;
      fire.scale.set(2.85, 2.85, 1);
      scene.add(fire);
      tube(h, bark, 0, 0.66, 0, 0.05, 0.065, 1.4);
      tube(h, navy, 0, 1.28, 0, 0.21, 0.19, 0.12);
      tube(h, 0xffda79, 0, 1.52, 0, 0.22, 0.16, 0.39, 6);
      tube(h, navy, 0, 1.83, 0, 0.025, 0.32, 0.27, 6);
    }
    bake(g);
    towns.push(new T.Vector3(x, 1.25, z));
    boat(x + 2.61, z + 7.27, -0.41, 0.82, red);
    boat(x - 8.14, z + 5.52, 0.9, 0.68, blue);
    distantBoats.push(
      boat(x + 2.3, z - 17.6, 0.75, 0.85, lemon),
      boat(x - 4.5, z + 15.6, -0.97, 0.98, red),
    );
  }
  build(0, 0, 0);
  build(-23, -9, 1);
  build(23, -9, 2);
  for (const s of [1, -1]) {
    const isle = group(scene, s * 13.35, 0, -2.5);
    for (let i = 0; i < 10; i++)
      rock(isle, pick(stone), range(-1.32, 1.32), 0.11, range(-1.1, 1.1), range(0.38, 0.97));
    bush(isle, 0, 0.72, 0, 1.33);
    bake(isle);
    const trail = group(scene);
    for (let i = 0; i < 11; i++) {
      const f = i / 10;
      const buoy = group(trail, s * (6 + 11 * f), 0, 6 - 9 * f + sin(f * pi) * 1.62);
      ball(buoy, red, 0, 0.08, 0, 0.17, 0.2, 0.17);
      tube(buoy, cream, 0, 0.14, 0, 0.164, 0.17, 0.057);
    }
    bake(trail, false);
  }
  for (let i = 0; i < 9; i++) {
    const gull = group(scene);
    for (const s of [1, -1]) stick(gull, 0xfffaf1, [0, 0, 0], [s * 0.31, 0.12, 0], 0.046);
    bake(gull, false);
    movers.push((t) => {
      const a = 0.19 * t + i * 0.45;
      const center = towns[i % 3];
      gull.position.set(center.x + 8.6 * cos(a), 5.8 + 0.42 * sin(3 * a), center.z + 5.5 * sin(a));
      gull.rotation.y = -a;
      gull.rotation.z = 0.22 * sin(a * 7);
    });
  }
  const water = new T.ShaderMaterial({
    uniforms: { clock: { value: 0 }, night: { value: 0 } },
    vertexShader: `
    varying vec2 place;
    void main(){place=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,
    fragmentShader: `
    varying vec2 place;
    uniform float clock,night;
    float hash(vec2 u){return fract(52.982*fract(dot(u,vec2(.06711056,.00583715))));}
    float noise(vec2 p){
      vec2 i=floor(p), f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
    }
    float dist(vec2 p){return length(p*vec2(.735,1.))-.29*sin(p.x*1.3)-.24*cos(p.y*2.);}
    void main(){
      float t=clock*.48;
      vec2 p=place;
      float d=min(dist(p),dist(vec2(abs(p.x)-23.,p.y-9.)));
      float n=noise(p*.49+.15*t);
      float h=noise(p*vec2(1.2,6.)+vec2(.19*t,-t));
      vec3 col=mix(vec3(.26,.67,.86),vec3(.15,.75,.77),(1.-smoothstep(4.,18.,d+n*1.5)));
      col=mix(col,vec3(.49,.88,.81),(1.-smoothstep(6.,10.,d+n)));
      col+=.045*(n-.4)+.024*(h-.5);
      float shoreline=d+.19*h+.13*sin(t*2.);
      col+=vec3(.3,.15,.15)*(1.-smoothstep(0.,.15,abs(shoreline-6.65)));
      col+=vec3(.15,.09,.08)*(1.-smoothstep(0.,.065,abs(shoreline-7.04)));
      col+=.22*smoothstep(.766,.87,h)*smoothstep(.52,.75,n);
      col=mix(col,vec3(.028,.135,.31)+col*vec3(.075,.145,.19)+vec3(.025,.12,.12)*(1.-smoothstep(6.,10.,d)),night);
      col+=night*.21*smoothstep(.82,.87,h);
      col+=.07*(noise(p*.14)-.4);
      col+=(hash(gl_FragCoord.xy)-.5)*.018;
      gl_FragColor=vec4(col,1.);
    }
  `,
  });
  const sea = new T.Mesh(new T.PlaneGeometry(230, 230), water);
  sea.rotation.x = -pi / 2;
  scene.add(sea);

  let index = 0,
    azimuth = 0.17,
    elevation = 0.573,
    active = false,
    frame = 0,
    drag = null;
  let theta = reduced.matches ? azimuth : -0.47,
    phi = reduced.matches ? elevation : 1.05,
    zoom = 1,
    scale = reduced.matches ? 1 : 0.71,
    baseWidth = 26;
  let last = 0,
    time = 0,
    paused = reduced.matches;
  const target = towns[0].clone(),
    dir = new T.Vector3(),
    ray = new T.Raycaster();
  let labelsDirty = true;
  function resize() {
    labelsDirty = true;
    const w = root.clientWidth,
      h = root.clientHeight,
      aspect = w / h;
    for (const boat of distantBoats) boat.visible = aspect < 0.94;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65, 1870 / w));
    renderer.setSize(w, h, false);
    baseWidth = Math.max(Math.min(24.4, 18 + aspect * 4.6), aspect * 16.65);
    camera.left = -baseWidth / 2;
    camera.right = baseWidth / 2;
    camera.top = baseWidth / aspect / 2;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    redraw();
  }
  function redraw() {
    if (!frame && active && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function draw(now) {
    frame = 0;
    if (!active || document.hidden) return;
    const dt = Math.min(0.056, (now - last) / 1000);
    const moving =
      abs(dark - night) > 0.001 ||
      target.distanceTo(towns[index]) > 0.003 ||
      abs(theta - azimuth) + abs(elevation - phi) + abs(scale - zoom) > 0.0004;
    if (!moving && !paused && dt < 0.031) return redraw();
    last = now;
    if (!paused) time += dt;
    const f = reduced.matches ? 1 : 1 - Math.exp(-dt * (drag ? 18 : 6));
    night += (dark - night) * f;
    lightUp();
    target.lerp(towns[index], f);
    theta += (azimuth - theta) * f;
    phi += (elevation - phi) * f;
    scale += (zoom - scale) * f;
    camera.zoom = scale;
    camera.updateProjectionMatrix();
    dir.set(sin(theta) * cos(phi), sin(phi), cos(theta) * cos(phi));
    camera.position.copy(target).addScaledVector(dir, 50);
    camera.lookAt(target);
    water.uniforms.clock.value = time;
    for (const move of movers) move(time);
    renderer.render(scene, camera);
    if (moving || labelsDirty) {
      labelsDirty = moving;
      const w = root.clientWidth,
        h = root.clientHeight;
      signs.classList.toggle('travelling', target.distanceTo(towns[index]) > 0.5 || !!drag?.moved);
      placeSigns(
        (anchor) => {
          const pt = anchor.clone().add(towns[index]).project(camera);
          return { x: (w * (1 + pt.x)) / 2, y: (h * (1 - pt.y)) / 2 };
        },
        w,
        h,
      );
    }
    if (moving || !paused) redraw();
  }
  function select(n) {
    index = (n + 3) % 3;
    labelsDirty = true;
    setSigns(index);
    hint.hidden = true;
    for (const btn of names) btn.setAttribute('aria-pressed', String(Number(btn.dataset.stop) === index));
    const [name, text, href] = stops[index];
    visit.href = href;
    visit.querySelector('span').textContent = text;
    root.querySelector('.current').textContent = name;
    azimuth = index === 2 ? -0.2 : 0.17;
    elevation = 0.573;
    zoom = index ? 1.025 : 1;
    redraw();
  }
  for (const btn of names) btn.addEventListener('click', () => select(Number(btn.dataset.stop)));
  function reset() {
    select(0);
  }
  const play = root.querySelector('.waves');
  function animation(stop) {
    paused = stop;
    play.setAttribute('aria-label', stop ? 'Animar paisagem' : 'Pausar paisagem');
    play.title = play.getAttribute('aria-label');
    play.classList.toggle('stopped', stop);
    redraw();
  }
  animation(paused);
  play.onclick = () => animation(!paused);
  reduced.addEventListener('change', () => animation(reduced.matches));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  root.querySelector('.plus').onclick = () => {
    zoom = clamp(zoom + 0.22, 0.73, 2);
    redraw();
  };
  root.querySelector('.minus').onclick = () => {
    zoom = clamp(zoom - 0.22, 0.73, 2);
    redraw();
  };
  root.querySelector('.recenter').onclick = reset;
  root.querySelectorAll('[data-rotate]').forEach(
    (b) =>
      (b.onclick = () => {
        azimuth += Number(b.dataset.rotate) * 0.55;
        redraw();
      }),
  );
  canvas.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    hint.hidden = true;
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId, a: azimuth, b: elevation, moved: false };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    azimuth = drag.a - (dx * 4.1) / root.clientWidth;
    elevation = clamp(drag.b + (dy * 1.65) / root.clientHeight, 0.26, 1.32);
    redraw();
  });
  canvas.addEventListener('lostpointercapture', () => {
    drag = null;
    labelsDirty = true;
    redraw();
  });
  const hitAreas = points.map(({ stop, position, size, label, go }) => ({
    stop,
    label,
    go,
    bounds: new T.Box3().setFromCenterAndSize(towns[stop].clone().add(position), size),
  }));
  const hit = new T.Vector3();
  const hint = root.querySelector('.hover-note');
  function actionAt(e) {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new T.Vector2(
        ((e.clientX - rect.x) / rect.width) * 2 - 1,
        1 - ((e.clientY - rect.y) / rect.height) * 2,
      ),
      camera,
    );
    let nearest = Infinity,
      action;
    for (const { stop, bounds, label, go } of hitAreas) {
      if (stop !== index || !ray.ray.intersectBox(bounds, hit)) continue;
      const distance = ray.ray.origin.distanceToSquared(hit);
      if (distance < nearest) {
        nearest = distance;
        action = [label, go];
      }
    }
    if (action) return action;
    const pt = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -1.45), new T.Vector3());
    if (!pt) return;
    for (const [i, center] of towns.entries()) {
      const x = pt.x - center.x,
        z = pt.z - center.z;
      if (Math.hypot(x / 8.55, z / 6.55) < 1.08 || (abs(x) < 2 && abs(z) < 9)) {
        if (i !== index) return [stops[i][0], () => select(i)];
        return [stops[i][1], () => visit.click()];
      }
    }
    if (index === 0 && abs(pt.x) > 6 && abs(pt.x) < 18 && pt.z > -5 && pt.z < 8) {
      const direction = pt.x < 0 ? 1 : 2;
      return [stops[direction][0], () => select(direction)];
    }
  }
  canvas.addEventListener('pointermove', (e) => {
    if (drag || e.pointerType !== 'mouse') return;
    const action = actionAt(e);
    canvas.style.cursor = action ? 'pointer' : '';
    const match = visiblePoints.find((p) => p.label === action?.[0]);
    for (const point of visiblePoints) point.button.classList.toggle('lit', point === match);
    hint.hidden = !action || !!match;
    if (hint.hidden) return;
    hint.textContent = action[0] + ' ↗';
    hint.style.left = Math.min(e.offsetX + 15, canvas.clientWidth - hint.offsetWidth - 8) + 'px';
    hint.style.top = Math.max(e.offsetY - 48, 8) + 'px';
  });
  canvas.addEventListener('pointerleave', () => {
    for (const point of visiblePoints) point.button.classList.remove('lit');
    hint.hidden = true;
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!drag || drag.moved || drag.id !== e.pointerId) return;
    actionAt(e)?.[1]();
  });
  canvas.addEventListener('keydown', (e) => {
    const actions = {
      ArrowLeft: () => (azimuth -= 0.24),
      ArrowRight: () => (azimuth += 0.24),
      ArrowUp: () => (elevation = clamp(elevation + 0.12, 0.26, 1.32)),
      ArrowDown: () => (elevation = clamp(elevation - 0.12, 0.26, 1.32)),
      Enter: () => visit.click(),
      Home: reset,
      1: () => select(1),
      2: () => select(0),
      3: () => select(2),
    };
    if (actions[e.key]) {
      e.preventDefault();
      actions[e.key]();
      redraw();
    }
  });
  document.addEventListener('visibilitychange', redraw);
  new ResizeObserver(resize).observe(root);
  new IntersectionObserver(([entry]) => {
    active = entry.isIntersecting;
    redraw();
  }).observe(root);
  canvas.addEventListener('webglcontextlost', () => {
    active = false;
    root.hidden = true;
    document.body.classList.remove('has-world');
  });
  root.hidden = false;
  document.body.classList.add('has-world');
  renderer.shadowMap.needsUpdate = true;
  active = true;
  resize();
  select(0);
}
