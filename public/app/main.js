// 应用主逻辑：场景装配、交互联动、界面事件
import {
  SCENE_ORIGIN, SPLAT_BASE_Z, SPLAT_TILESET, MESH_MODEL, CHANNELS, VIEW_PRESETS,
  FRUSTUM_NEAR, FRUSTUM_FAR,
} from './config.js';
import {
  Frame, DEG, cameraBasis, add, sub, mul, norm, len, dot, lerp,
  rayPlaneZ, rayAABB, headingPitchFromDir, projectToImage,
} from './geo.js';
import { ProjectionSystem } from './projection.js';

const C = window.Cesium;
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const CAMERA_ICON = 'data:image/svg+xml;utf8,' + encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
  <g fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linejoin="round">
    <rect x="7" y="15" width="26" height="18" rx="4"/>
    <path d="M33 22l8-5v14l-8-5z"/>
    <circle cx="19" cy="24" r="4.2"/>
    <path d="M11 39h10" stroke-linecap="round"/>
  </g>
</svg>`);

const state = {
  activeId: null,
  projectionOn: true,
  splatOn: true,
  meshOn: true,
  frustumOn: true,
  orbit: false,
  targetFov: 42 * DEG,
  lite: false,
  hoverLocal: null,
  splatBox: null,
  lastFrameTime: 0,
  fps: 0,
  marks: [],
};

let viewer, scene, frame, proj, tileset, meshModel;
const centerLocal = [0, 0, 2.6];
let centerWorld;
const channelRuntime = new Map();
const keys = new Set();

/* ------------------------------------------------------------------ 初始化 */
async function boot() {
  const qs = new URLSearchParams(location.search);
  state.lite = qs.has('full') ? false : (qs.has('lite') || isSoftwareRenderer());
  // 渲染分辨率缩放：帧缓冲占用随面积线性增长，弱 GPU / 高分屏时用 ?res=0.7 立竿见影
  const res = Number(qs.get('res'));
  state.res = Number.isFinite(res) && res > 0.4 && res <= 1 ? res : 1;
  createViewer();
  frame = new Frame();
  centerWorld = frame.toWorld(centerLocal);

  applyCleanMode();
  setupLights();
  setupGround();

  proj = new ProjectionSystem(scene, frame);

  setLoading('加载 3DGS 高斯模型…', 0.15);
  const tilesetPromise = loadSplats();
  setLoading('加载 Mesh 场景模型…', 0.5);
  const meshPromise = loadMesh();
  await Promise.all([tilesetPromise, meshPromise]);

  buildChannelUi();
  buildFrustums();
  bindEvents();
  // ?depth=1 直接以"深度互遮挡"模式启动
  if (qs.has('depth')) {
    proj.setDepthMode(true);
    $('swDepth').checked = true;
  }
  selectChannel(CHANNELS[0], { fly: false, silent: true });
  const v = VIEW_PRESETS.overview;
  flyToLocal(v.position, v.target, v.fov, 0);
  setMode('预设视角 · 全景');
  setupHud();

  window.__app = { C, viewer, scene, frame, proj, tileset, meshModel, state, selectChannel, flyToLocal, VIEW_PRESETS, CHANNELS, refreshFrustumStyles };

  setLoading('场景就绪', 1);
  setTimeout(() => {
    const el = $('loading');
    el.classList.add('done');
    setTimeout(() => el.remove(), 700);
  }, 420);
}

function isSoftwareRenderer() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const name = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '';
    return /swiftshader|software|llvmpipe/i.test(String(name));
  } catch (e) {
    return false;
  }
}

function applyCleanMode() {
  const qs = new URLSearchParams(location.search);
  if (!qs.has('clean')) return;
  ['leftPanel', 'rightPanel', 'statusbar', 'loading'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
  const tb = document.querySelector('.topbar');
  if (tb) tb.style.display = 'none';
  document.querySelectorAll('.scene-vignette,.scene-scan').forEach((el) => { el.style.display = 'none'; });
}

function createViewer() {
  viewer = new C.Viewer('cesium', {
    baseLayer: false,
    timeline: false,
    animation: false,
    baseLayerPicker: false,
    geocoder: false,
    homeButton: false,
    sceneModePicker: false,
    navigationHelpButton: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    vrButton: false,
    requestRenderMode: false,
    shouldAnimate: true,
    contextOptions: {
      webgl: { alpha: false, antialias: true, powerPreference: 'high-performance' },
    },
  });
  scene = viewer.scene;
  // MSAA 是帧缓冲的大头（1440×900 下 4x 约 40MB，4K 下成倍放大），
  // 高斯是半透明软边、Mesh 是平直几何，4x 收益很小，这里降到 2（软件渲染直接 1）。
  scene.msaaSamples = state.lite ? 1 : 2;
  if (state.res && state.res !== 1) {
    viewer.resolutionScale = state.res;
  }
  scene.globe.show = false;
  scene.skyBox.show = false;
  scene.skyAtmosphere.show = false;
  scene.sun.show = false;
  scene.moon.show = false;
  scene.fog.enabled = false;
  scene.backgroundColor = C.Color.fromCssColorString('#05080f');
  scene.screenSpaceCameraController.minimumZoomDistance = 1.2;
  scene.screenSpaceCameraController.maximumZoomDistance = 220;
  scene.screenSpaceCameraController.inertiaSpin = 0.82;
  scene.screenSpaceCameraController.inertiaZoom = 0.7;

  const ctrl = scene.screenSpaceCameraController;
  ctrl.enableCollisionDetection = false;

  // 高斯泼溅对锐度敏感，关闭辉光后处理，发光质感交给材质自发光实现
  if (scene.postProcessStages && scene.postProcessStages.bloom) {
    scene.postProcessStages.bloom.enabled = false;
  }
  // FXAA 会额外申请一张全屏 RT；这里已有 MSAA，且画面以点云为主，关掉省显存
  if (scene.postProcessStages && scene.postProcessStages.fxaa) {
    scene.postProcessStages.fxaa.enabled = false;
  }
}

function setupLights() {
  const d = norm([-0.42, 0.5, -0.86]);
  const dir = C.Matrix3.multiplyByVector(frame.enuRotation, new C.Cartesian3(d[0], d[1], d[2]), new C.Cartesian3());
  scene.light = new C.DirectionalLight({ direction: dir, intensity: 3.2 });
}

function setupGround() {
  const R = 260;
  const corners = [[-R, -R], [R, -R], [R, R], [-R, R]].map(([x, y]) => frame.toWorld([x, y, -0.02]));
  viewer.entities.add({
    polygon: {
      hierarchy: new C.PolygonHierarchy(corners),
      material: new C.GridMaterialProperty({
        color: C.Color.fromCssColorString('#1d4f66').withAlpha(0.55),
        cellAlpha: 0.16,
        lineCount: new C.Cartesian2(52, 52),
        lineThickness: new C.Cartesian2(1.4, 1.4),
      }),
      perPositionHeight: true,
      outline: false,
    },
  });
  // 展台/基座轮廓灯带
  const rect = (hx, hy, z, alpha, width) => {
    const pts = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy], [-hx, -hy]].map(([x, y]) => frame.toWorld([x, y, z]));
    viewer.entities.add({
      polyline: {
        positions: pts,
        width,
        arcType: C.ArcType.NONE,
        material: new C.ColorMaterialProperty(C.Color.fromCssColorString('#5cecff').withAlpha(alpha)),
      },
    });
  };
  rect(11.0, 9.0, 0.015, 0.30, 1.4);
  rect(5.25, 4.5, 0.31, 0.22, 1.0);

  // 远处的地平线雾气
  const ring = [];
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    ring.push(frame.toWorld([Math.cos(a) * 210, Math.sin(a) * 210, -0.05]));
  }
  viewer.entities.add({
    polyline: {
      positions: ring,
      width: 1,
      material: new C.ColorMaterialProperty(C.Color.fromCssColorString('#2ba7c8').withAlpha(0.18)),
      arcType: C.ArcType.NONE,
    },
  });
}

async function loadSplats() {
  const url = state.lite ? SPLAT_TILESET.lite : SPLAT_TILESET.full;
  try {
    const manifest = await fetch('/assets/splat/manifest.json').then((r) => r.json());
    const box = (state.lite ? manifest.lite : manifest.full).bbox;
    state.splatBox = {
      min: [box.min[0] - 0.2, box.min[1] - 0.2, box.min[2] + SPLAT_BASE_Z - 0.2],
      max: [box.max[0] + 0.2, box.max[1] + 0.2, box.max[2] + SPLAT_BASE_Z + 0.2],
    };
  } catch (e) { /* 包围盒只用于拾取兜底 */ }

  tileset = await C.Cesium3DTileset.fromUrl(url, { maximumScreenSpaceError: 16 });
  const base = C.Matrix4.fromTranslation(new C.Cartesian3(0, 0, SPLAT_BASE_Z), new C.Matrix4());
  tileset.modelMatrix = C.Matrix4.multiply(frame.enu, base, new C.Matrix4());
  proj.bindSplat(tileset);
  tileset.show = state.splatOn;
  scene.primitives.add(tileset);

  if (tileset.loadProgress) {
    tileset.loadProgress.addEventListener(() => setLoading('加载 3DGS 高斯模型…', 0.35));
  }
  return tileset;
}

async function loadMesh() {
  meshModel = await C.Model.fromGltfAsync({
    url: MESH_MODEL,
    modelMatrix: frame.enu,
    customShader: proj.meshShader,
    allowPicking: true,
    shadows: C.ShadowMode.DISABLED,
    enableShowOutline: false,
  });
  meshModel.show = state.meshOn;
  scene.primitives.add(meshModel);
  return meshModel;
}

async function switchQuality(lite) {
  const prevShow = tileset ? tileset.show : true;
  state.lite = lite;
  $('statAssets').textContent = lite ? '3DGS(流畅) · Mesh · 3 路视频' : '3DGS(高清) · Mesh · 3 路视频';
  toast(lite ? '已切换到流畅模式（16 万高斯）' : '已切换到高清模式（190 万高斯），加载中…');
  if (tileset) {
    scene.primitives.remove(tileset);
    tileset = null;
  }
  await loadSplats();
  tileset.show = prevShow && state.splatOn;
  toast(lite ? '流畅模式已就绪' : '高清模型已就绪');
}

/* ------------------------------------------------------------- 通道与视锥 */
function buildChannelUi() {
  const list = $('channelList');
  list.innerHTML = '';
  CHANNELS.forEach((ch, i) => {
    // 先把视频元素挂进面板，保证静音自动播放可用
    const v = proj.ensureVideo(ch);
    v.classList.toggle('active', i === 0);
    $('videoLayer').appendChild(v);

    const el = document.createElement('div');
    el.className = 'channel';
    el.dataset.id = ch.id;
    el.innerHTML = `
      <div class="idx">0${i + 1}</div>
      <div>
        <div class="c-name">${ch.name}</div>
        <div class="c-sub">${ch.code} · ${ch.pole}</div>
      </div>
      <div class="c-state">
        <span class="badge">在线</span>
        <i class="dot ok"></i>
      </div>`;
    el.addEventListener('click', () => selectChannel(ch, { fly: true }));
    list.appendChild(el);
  });
}

function frustumGeometry(ch) {
  const basis = cameraBasis(ch.position, ch.target);
  const tanY = Math.tan(ch.fov * DEG * 0.5);
  const aspect = 16 / 9;
  const tanX = tanY * aspect;
  const corner = (sx, sy, d) => add(
    basis.position,
    add(mul(basis.forward, d), add(mul(basis.right, sx * tanX * d), mul(basis.up, sy * tanY * d)))
  );
  const n = FRUSTUM_NEAR, f = FRUSTUM_FAR;
  const nearPts = [corner(-1, 1, n), corner(1, 1, n), corner(1, -1, n), corner(-1, -1, n)];
  const farPts = [corner(-1, 1, f), corner(1, 1, f), corner(1, -1, f), corner(-1, -1, f)];
  const footprint = farPts.map((p) => {
    const dir = norm(sub(p, basis.position));
    return rayPlaneZ(basis.position, dir, 0.02);
  });
  return { basis, nearPts, farPts, footprint, aspect };
}

function buildFrustums() {
  CHANNELS.forEach((ch) => {
    const g = frustumGeometry(ch);
    const world = (p) => frame.toWorld(p);
    const group = { lines: [], footprint: [], icon: null, geom: g };

    const edges = [];
    for (let i = 0; i < 4; i++) edges.push([g.nearPts[i], g.nearPts[(i + 1) % 4]]);
    for (let i = 0; i < 4; i++) edges.push([g.farPts[i], g.farPts[(i + 1) % 4]]);
    for (let i = 0; i < 4; i++) edges.push([g.nearPts[i], g.farPts[i]]);
    for (let i = 0; i < 4; i++) edges.push([g.basis.position, g.nearPts[i]]);

    edges.forEach(([a, b]) => {
      const e = viewer.entities.add({
        polyline: {
          positions: [world(a), world(b)],
          width: 1.2,
          arcType: C.ArcType.NONE,
          material: new C.ColorMaterialProperty(C.Color.fromCssColorString('#49d9ff').withAlpha(0.16)),
        },
      });
      group.lines.push(e);
    });

    if (g.footprint.every(Boolean)) {
      const pts = g.footprint.map(world);
      const poly = viewer.entities.add({
        polygon: {
          hierarchy: new C.PolygonHierarchy(pts),
          material: new C.ColorMaterialProperty(C.Color.fromCssColorString('#38e1ff').withAlpha(0.09)),
          perPositionHeight: true,
        },
      });
      const loop = viewer.entities.add({
        polyline: {
          positions: [...pts, pts[0]],
          width: 1.6,
          arcType: C.ArcType.NONE,
          material: new C.ColorMaterialProperty(C.Color.fromCssColorString('#8ef0ff').withAlpha(0.45)),
        },
      });
      group.footprint.push(poly, loop);
    }


    const camPos = world(ch.position);
    const icon = viewer.entities.add({
      position: camPos,
      billboard: {
        image: CAMERA_ICON,
        width: 30,
        height: 30,
        color: C.Color.fromCssColorString('#9fe9ff').withAlpha(0.85),
        verticalOrigin: C.VerticalOrigin.CENTER,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        scaleByDistance: new C.NearFarScalar(6, 1.15, 160, 0.6),
      },
      label: {
        text: ch.code,
        font: '600 10px ui-monospace, Consolas, monospace',
        fillColor: C.Color.fromCssColorString('#c9f3ff'),
        showBackground: true,
        backgroundColor: C.Color.fromCssColorString('#06202b').withAlpha(0.65),
        backgroundPadding: new C.Cartesian2(6, 3),
        pixelOffset: new C.Cartesian2(0, 24),
        verticalOrigin: C.VerticalOrigin.TOP,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        distanceDisplayCondition: new C.DistanceDisplayCondition(0, 120),
      },
    });
    icon.__channelId = ch.id;
    group.icon = icon;

    channelRuntime.set(ch.id, group);
  });
  refreshFrustumStyles();
}

function refreshFrustumStyles() {
  CHANNELS.forEach((ch) => {
    const g = channelRuntime.get(ch.id);
    if (!g) return;
    const active = ch.id === state.activeId;
    g.lines.forEach((e) => {
      e.polyline.width = active ? 2.0 : 1.0;
      e.polyline.material = new C.ColorMaterialProperty(
        C.Color.fromCssColorString('#4fdfff').withAlpha(active ? 0.75 : 0.0)
      );
      e.show = state.frustumOn && active;
    });
    g.footprint.forEach((e) => {
      e.show = state.frustumOn && active;
    });
    if (g.icon) {
      g.icon.billboard.color = C.Color.fromCssColorString(active ? '#5eeaff' : '#9fe9ff')
        .withAlpha(active ? 1 : 0.7);
      g.icon.billboard.width = active ? 36 : 28;
      g.icon.billboard.height = active ? 36 : 28;
    }
  });
}

/* ------------------------------------------------------------------ 选择通道 */
function selectChannel(ch, { fly = false, instant = false, silent = false, switchOnly = false } = {}) {
  if (!ch) return;
  state.activeId = ch.id;
  proj.setChannel(ch);
  proj.enable(state.projectionOn);

  // 面板
  document.querySelectorAll('.channel').forEach((el) => {
    el.classList.toggle('active', el.dataset.id === ch.id);
  });
  $('mName').textContent = ch.name;
  $('mPole').textContent = ch.pole;
  $('mFov').textContent = `${ch.fov}° / 16:9`;
  $('vCode').textContent = ch.code;
  $('vRes').textContent = ch.resolution;
  $('projTag').classList.toggle('hidden', !state.projectionOn);
  $('kChannel').textContent = `${ch.code} ${ch.name}`;

  // 视频元素切换
  document.querySelectorAll('#videoLayer video').forEach((v) => {
    const on = v.dataset.channel === ch.id;
    v.classList.toggle('active', on);
    if (on) { v.currentTime = v.currentTime || 0; v.play().catch(() => {}); }
    else v.pause();
  });

  refreshFrustumStyles();

  if (fly) {
    const back = norm(sub(ch.position, ch.target));
    const pos = add(add(ch.position, mul(back, 4.8)), [0, 0, 1.6]);
    const target = add(ch.target, [0, 0, -0.2]);
    flyToLocal(pos, target, clamp(ch.fov + 9, 30, 55), instant ? 0 : 1.7, () => {
      if (!silent) toast(`已定位到 ${ch.code} 机位，视锥覆盖区已高亮`);
    });
    setMode(`机位视角 · ${ch.code}`);
  }
  if (!silent && !fly) toast(`视频面板已切换到 ${ch.code} · ${ch.name}`);
}

/* ------------------------------------------------------------------ 交互 */
function bindEvents() {
  // 通道点击已绑定
  $('projGain').addEventListener('input', (e) => {
    const v = Number(e.target.value) / 100;
    proj.setGain(v);
    $('gainVal').textContent = `${e.target.value}%`;
  });
  $('btnProjToggle').addEventListener('click', () => {
    state.projectionOn = !state.projectionOn;
    proj.enable(state.projectionOn);
    $('btnProjToggle').textContent = state.projectionOn ? '暂停投影' : '开启投影';
    $('projTag').classList.toggle('hidden', !state.projectionOn);
    toast(state.projectionOn ? '已恢复视频投影' : '已暂停视频投影（视锥保持显示）');
  });

  $('swSplat').addEventListener('change', (e) => {
    state.splatOn = e.target.checked;
    if (tileset) tileset.show = state.splatOn;
  });
  $('swMesh').addEventListener('change', (e) => {
    state.meshOn = e.target.checked;
    if (meshModel) meshModel.show = state.meshOn;
  });
  $('swFrustum').addEventListener('change', (e) => {
    state.frustumOn = e.target.checked;
    refreshFrustumStyles();
  });
  $('swOrbit').addEventListener('change', (e) => {
    state.orbit = e.target.checked;
    setMode(state.orbit ? '自动环绕漫游' : '自由视角');
  });
  // 深度互遮挡：高斯切到写深度通道，与 Mesh 双向遮挡（代价：边缘变硬）
  $('swDepth').addEventListener('change', (e) => {
    const on = proj.setDepthMode(e.target.checked);
    state.depthMode = on;
    toast(
      on
        ? '深度互遮挡已开启：高斯写入深度缓冲，与 Mesh 按真实深度互相遮挡（半透明边缘会变硬）'
        : '已恢复半透明叠加：边缘柔和，但高斯不会遮挡其后的 Mesh'
    );
  });

  // 渲染质量切换
  $('qualitySeg').addEventListener('click', async (ev) => {
    const btn = ev.target.closest('.btn');
    if (!btn) return;
    const lite = btn.dataset.q === 'lite';
    if (lite === state.lite) return;
    document.querySelectorAll('#qualitySeg .btn').forEach((b) => b.classList.toggle('active', b === btn));
    await switchQuality(lite);
  });

  // 视角切换
  const grid = $('viewButtons');
  const views = [...Object.entries(VIEW_PRESETS), ['channel', { name: '机位视角' }]];
  views.forEach(([key, v]) => {
    const b = document.createElement('button');
    b.className = 'btn';
    b.textContent = v.name;
    b.dataset.key = key;
    b.addEventListener('click', () => {
      document.querySelectorAll('#viewButtons .btn').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      if (key === 'channel') {
        const ch = CHANNELS.find((c) => c.id === state.activeId);
        selectChannel(ch, { fly: true });
      } else {
        flyToLocal(v.position, v.target, v.fov, 1.6);
        setMode(`预设视角 · ${v.name}`);
      }
    });
    grid.appendChild(b);
  });

  // 视频画面点击 -> 空间定位
  const frameEl = document.querySelector('.video-frame');
  frameEl.addEventListener('click', onVideoClick);
  frameEl.style.cursor = 'crosshair';

  // 场景点击
  const handler = new C.ScreenSpaceEventHandler(scene.canvas);
  let downPos = null;
  handler.setInputAction((m) => { downPos = C.Cartesian2.clone(m.position); }, C.ScreenSpaceEventType.LEFT_DOWN);
  handler.setInputAction((m) => {
    if (downPos && C.Cartesian2.distance(downPos, m.position) > 6) return;
    onSceneClick(m.position);
  }, C.ScreenSpaceEventType.LEFT_UP);

  // 鼠标移动 -> 坐标显示
  let lastMove = 0;
  handler.setInputAction((m) => {
    const now = performance.now();
    if (now - lastMove < 80) return;
    lastMove = now;
    updateCoordReadout(m.endPosition);
  }, C.ScreenSpaceEventType.MOUSE_MOVE);

  // 键盘漫游
  window.addEventListener('keydown', (e) => {
    if (e.target && /input|textarea/i.test(e.target.tagName)) return;
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  scene.preRender.addEventListener(onFrame);
  window.addEventListener('resize', () => {});
}

function updateCoordReadout(pos) {
  const ray = scene.camera.getPickRay(pos);
  if (!ray) return;
  const camLocal = frame.toLocal(ray.origin);
  const dirWorld = C.Cartesian3.subtract(ray.direction, C.Cartesian3.ZERO, new C.Cartesian3());
  const dirLocalV = C.Matrix4.multiplyByPointAsVector(frame.inv, dirWorld, new C.Cartesian3());
  const hit = rayPlaneZ(camLocal, norm([dirLocalV.x, dirLocalV.y, dirLocalV.z]), 0.0);
  if (!hit) return;
  state.hoverLocal = hit;
  $('sbCoord').textContent = `E ${hit[0].toFixed(2)} · N ${hit[1].toFixed(2)} · H ${hit[2].toFixed(2)}`;
}

function onSceneClick(pos) {
  const picked = scene.pick(pos);
  if (C.defined(picked) && picked.id && picked.id.__channelId) {
    const ch = CHANNELS.find((c) => c.id === picked.id.__channelId);
    selectChannel(ch, { fly: false });
    setMode('通道联动');
    return;
  }

  let local = null;
  let source = '';
  try {
    const wp = scene.pickPosition(pos);
    if (C.defined(wp)) {
      local = frame.toLocal(wp);
      source = '场景模型表面';
    }
  } catch (e) { /* pickPosition 不可用时走解析求交 */ }

  if (!local) {
    const ray = scene.camera.getPickRay(pos);
    if (ray) {
      const camLocal = frame.toLocal(ray.origin);
      const dirLocalV = C.Matrix4.multiplyByPointAsVector(frame.inv, ray.direction, new C.Cartesian3());
      const dir = norm([dirLocalV.x, dirLocalV.y, dirLocalV.z]);
      const cands = [rayPlaneZ(camLocal, dir, 0.35), rayPlaneZ(camLocal, dir, 0.0)];
      if (state.splatBox) cands.push(rayAABB(camLocal, dir, state.splatBox.min, state.splatBox.max));
      let best = null, bestD = Infinity;
      cands.filter(Boolean).forEach((p) => {
        const d = len(sub(p, camLocal));
        if (d < bestD) { bestD = d; best = p; }
      });
      local = best;
      source = '场景表面（射线求交）';
    }
  }
  if (!local) return;

  const covering = CHANNELS
    .map((ch) => {
      const p = projectToImage(cameraBasis(ch.position, ch.target), ch.fov * DEG, 16 / 9, local);
      return p && p.inside ? { ch, p } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.p.depth - b.p.depth);

  if (!covering.length) {
    toast('该位置不在任何通道的视锥覆盖范围内');
    return;
  }
  const best = covering[0];
  if (best.ch.id !== state.activeId) {
    selectChannel(best.ch, { fly: false, silent: true });
    toast(`该表面由 ${best.ch.code} 覆盖，画面已切换`);
  } else {
    toast(`该表面由当前通道 ${best.ch.code} 覆盖`);
  }
  addMarker(local, `${best.ch.code} 覆盖 · 画面点 (${(best.p.u * 100).toFixed(0)}%, ${(best.p.v * 100).toFixed(0)}%)`);
  setMode('表面 → 通道联动');
}

/* 画面点击：像素 -> 空间点 */
function onVideoClick(ev) {
  const ch = CHANNELS.find((c) => c.id === state.activeId);
  if (!ch) return;
  const rect = ev.currentTarget.getBoundingClientRect();
  const u = clamp((ev.clientX - rect.left) / rect.width, 0, 1);
  const v = clamp((ev.clientY - rect.top) / rect.height, 0, 1);

  const dot = document.createElement('div');
  dot.className = 'video-pick';
  dot.style.left = `${(ev.clientX - rect.left)}px`;
  dot.style.top = `${(ev.clientY - rect.top)}px`;
  ev.currentTarget.appendChild(dot);
  setTimeout(() => dot.remove(), 1700);
  const dir = proj.rayFromPixel(u, v);
  if (!dir) return;
  const origin = ch.position;

  const cands = [rayPlaneZ(origin, dir, 0.35), rayPlaneZ(origin, dir, 0.0)];
  if (state.splatBox) cands.push(rayAABB(origin, dir, state.splatBox.min, state.splatBox.max));
  let best = null, bestD = Infinity;
  cands.filter(Boolean).forEach((p) => {
    const d = len(sub(p, origin));
    if (d < bestD) { bestD = d; best = p; }
  });
  const point = best || add(origin, mul(dir, 12));

  // 保持当前观察方向，从同侧推近到目标点，避免视角翻转
  const camLocal = frame.toLocal(scene.camera.positionWC);
  let dirToCam = norm(sub(camLocal, point));
  if (len(sub(camLocal, point)) < 0.5) dirToCam = norm(sub(origin, point));
  const dist = clamp(len(sub(camLocal, point)) * 0.8, 9, 16);
  const pos = add(add(point, mul(dirToCam, dist)), [0, 0, 1.8]);
  flyToLocal(pos, point, 38, 1.3);
  addMarker(point, `${ch.code} 画面点 → 空间定位`);
  toast(`画面坐标 (${(u * 100).toFixed(0)}%, ${(v * 100).toFixed(0)}%) 已定位到场景空间点`);
  setMode('画面 → 场景联动');
}

function addMarker(p, text) {
  const pos = frame.toWorld(p);
  const ent = viewer.entities.add({
    position: pos,
    point: {
      pixelSize: 9,
      color: C.Color.fromCssColorString('#67ecff'),
      outlineColor: C.Color.WHITE,
      outlineWidth: 2,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
    label: {
      text,
      font: '600 10px ui-monospace, Consolas, monospace',
      fillColor: C.Color.fromCssColorString('#06202a'),
      showBackground: true,
      backgroundColor: C.Color.fromCssColorString('#67ecff'),
      backgroundPadding: new C.Cartesian2(7, 4),
      pixelOffset: new C.Cartesian2(0, -30),
      verticalOrigin: C.VerticalOrigin.BOTTOM,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
  });
  state.marks.push({ ent, t: performance.now() });
  setTimeout(() => {
    viewer.entities.remove(ent);
    state.marks = state.marks.filter((m) => m.ent !== ent);
  }, 9000);
}

/* ------------------------------------------------------------------ 相机 */
function flyToLocal(position, target, fov, duration = 1.6, complete) {
  const dest = frame.toWorld(position);
  const dir = norm(sub(target, position));
  const { heading, pitch } = headingPitchFromDir(dir);
  state.targetFov = fov * DEG;
  viewer.camera.flyTo({
    destination: dest,
    orientation: { heading, pitch, roll: 0 },
    duration,
    complete,
  });
}

function orbitStep(dt) {
  const camLocal = frame.toLocal(scene.camera.positionWC);
  const off = sub(camLocal, centerLocal);
  const range = len(off);
  if (range < 1) return;
  const heading = Math.atan2(off[0], off[1]);
  const pitch = Math.asin(clamp(off[2] / range, -1, 1));
  const h = heading + dt * 0.16;
  const p = clamp(pitch, -1.1, 0.85);
  scene.camera.lookAt(centerWorld, new C.HeadingPitchRange(h, p, range));
}

function walkStep(dt) {
  if (!keys.size) return;
  const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 26 : 11) * dt;
  const cam = scene.camera;
  if (keys.has('KeyW')) cam.moveForward(speed);
  if (keys.has('KeyS')) cam.moveBackward(speed);
  if (keys.has('KeyA')) cam.moveLeft(speed);
  if (keys.has('KeyD')) cam.moveRight(speed);
  if (keys.has('KeyQ')) cam.moveUp(speed);
  if (keys.has('KeyE')) cam.moveDown(speed);
}

function onFrame() {
  const now = performance.now();
  const rawDt = state.lastFrameTime ? (now - state.lastFrameTime) / 1000 : 0.016;
  state.lastFrameTime = now;
  const dt = Math.min(0.05, rawDt);
  const inst = 1 / Math.max(rawDt, 0.0005);
  state.fps = state.fps ? state.fps * 0.88 + inst * 0.12 : inst;

  // FOV 平滑过渡
  const f = scene.camera.frustum;
  if (f && C.defined(f.fov)) {
    const cur = f.fov;
    if (Math.abs(cur - state.targetFov) > 1e-4) {
      f.fov = lerp(cur, state.targetFov, 0.12);
    }
  }

  if (state.orbit) orbitStep(dt);
  walkStep(dt);
}

/* ------------------------------------------------------------------ HUD */
function setupHud() {
  const clock = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const s = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
    $('statClock').textContent = `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
    $('vTimestamp').textContent = s;
  };
  clock();
  setInterval(clock, 1000);

  setInterval(() => {
    $('statFps').textContent = `${Math.round(state.fps)} FPS`;
    const cam = scene.camera;
    const local = frame.toLocal(cam.positionWC);
    const off = sub(local, centerLocal);
    $('kAlt').textContent = `${local[2].toFixed(1)} m`;
    let hdg = (C.Math.toDegrees(cam.heading) + 360) % 360;
    $('kHeading').textContent = `${hdg.toFixed(0)}°`;
    $('kDist').textContent = `${len(off).toFixed(1)} m`;

  }, 400);

  $('viewButtons').firstChild && $('viewButtons').firstChild.classList.add('active');
  document.querySelectorAll('#qualitySeg .btn').forEach((b) => {
    b.classList.toggle('active', (b.dataset.q === 'lite') === state.lite);
  });
  $('statAssets').textContent = `${state.lite ? '3DGS(流畅)' : '3DGS(高清)'} · Mesh · 3 路视频`;
}

function setMode(t) { $('sbMode').textContent = t; }
function setStatus(t) { $('sbMsg').textContent = t; }

let toastTimer = 0;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function setLoading(text, ratio) {
  const sub = $('loadingSub');
  const bar = $('loadingBar');
  if (sub) sub.textContent = text;
  if (bar) bar.style.width = `${clamp(ratio, 0.05, 1) * 100}%`;
}

boot().catch((err) => {
  console.error(err);
  const sub = $('loadingSub');
  if (sub) sub.textContent = '初始化失败：' + (err && err.message ? err.message : err);
  setStatus('初始化失败');
});
