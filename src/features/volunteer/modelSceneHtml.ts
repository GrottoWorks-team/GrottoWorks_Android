// Render model `.glb` THẬT trong WebView bằng three.js (tải từ CDN jsDelivr).
//
// 03/12/2026: màn "Mô hình 3D" của TNV trước đây chỉ vẽ khối hộp (2D canvas) vì app không tải
// model. Nay nếu bản thiết kế dùng mẫu `.glb` (catalog mẫu 3D) thì tải đúng model từ presigned URL
// và dựng bằng three.js; mỗi hạng mục được chuẩn hoá về kích thước thật khai báo (`base`) rồi
// nhân `scale` — cùng công thức với trình dựng web.
//
// Không có mạng / WebGL lỗi / model lỗi 404-CORS → gửi `{type:'fallback'}` về RN để chuyển lại
// renderer khối hộp (`sceneHtml.ts`), không để màn hình trắng.

export interface ModelItemPayload {
  /**
   * Nguồn model: `data:model/gltf-binary;base64,…` (app tải qua gateway rồi nhúng — WebView không
   * bị CORS chặn) hoặc URL http(s) nếu bucket đã cấu hình CORS.
   */
  url: string;
  /** Kích thước thật khai báo trong catalog (mét). */
  base: [number, number, number];
  position: [number, number, number];
  /** Euler XYZ (radian) — lưu sẵn trong scene. */
  rotation: [number, number, number];
  scale: [number, number, number];
}

export function buildModelHtml(items: ModelItemPayload[]): string {
  const payload = JSON.stringify(items);

  return `<!doctype html>
<html><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
<style>
  html, body { margin: 0; height: 100%; background: #F8F9FA; overflow: hidden; }
  canvas { display: block; width: 100%; height: 100%; touch-action: none; }
  #hint { position: absolute; left: 12px; bottom: 10px; font: 11px/1.4 system-ui, sans-serif; color: #6B7280; }
</style>
<script type="importmap">
{ "imports": {
  "three": "https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js",
  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/"
} }
</script>
</head>
<body>
<div id="hint">Đang tải mô hình…</div>
<script type="module">
const ITEMS = ${payload};
const post = (msg) => {
  try { window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(msg)); } catch (_) {}
};

try {
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#F8F9FA');

  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 2000);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.body.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f98, 1.15));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(6, 12, 8);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xffffff, 0.5);
  fill.position.set(-8, 6, -6);
  scene.add(fill);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;

  const loader = new GLTFLoader();
  const cache = new Map();
  const loadModel = (url) =>
    cache.has(url)
      ? Promise.resolve(cache.get(url))
      : new Promise((resolve, reject) =>
          loader.load(url, (gltf) => { cache.set(url, gltf.scene); resolve(gltf.scene); }, undefined, reject),
        );

  const root = new THREE.Group();
  scene.add(root);

  for (const item of ITEMS) {
    let src;
    try {
      src = await loadModel(item.url);
    } catch (error) {
      post({ type: 'fallback', reason: String(error && error.message || error), url: item.url });
      throw error;
    }

    const obj = src.clone(true);
    const bounds = new THREE.Box3().setFromObject(obj);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const fx = size.x > 0.0001 ? item.base[0] / size.x : 1;
    const fy = size.y > 0.0001 ? item.base[1] / size.y : 1;
    const fz = size.z > 0.0001 ? item.base[2] / size.z : 1;

    // Chuẩn hoá: gốc model = tâm đáy (giống anchor BASE_CENTER của catalog).
    obj.scale.set(fx, fy, fz);
    obj.position.set(-center.x * fx, -bounds.min.y * fy, -center.z * fz);

    const pivot = new THREE.Group();
    pivot.add(obj);
    pivot.position.fromArray(item.position);
    pivot.rotation.fromArray(item.rotation);
    pivot.scale.fromArray(item.scale);
    root.add(pivot);
  }

  // Camera canh vừa toàn bộ công trình (zoom được, không bị cắt).
  const frame = new THREE.Box3().setFromObject(root);
  if (frame.isEmpty()) frame.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(1, 1, 1));
  const center = frame.getCenter(new THREE.Vector3());
  const span = frame.getSize(new THREE.Vector3()).length() || 1;
  const distance = span * 1.35;
  camera.position.set(center.x + distance * 0.75, center.y + distance * 0.65, center.z + distance * 0.9);
  camera.near = Math.max(0.05, distance / 200);
  camera.far = distance * 40;
  camera.updateProjectionMatrix();
  controls.target.copy(center);
  controls.update();

  const hint = document.getElementById('hint');
  if (hint) hint.style.display = 'none';

  const resize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', resize);

  window.__resetView = () => {
    camera.position.set(center.x + distance * 0.75, center.y + distance * 0.65, center.z + distance * 0.9);
    controls.target.copy(center);
    controls.update();
    return true;
  };

  const tick = () => {
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(tick);
  };
  tick();
  post({ type: 'ready', items: ITEMS.length });
} catch (error) {
  post({ type: 'fallback', reason: String(error && error.message || error) });
}
</script>
</body></html>`;
}
