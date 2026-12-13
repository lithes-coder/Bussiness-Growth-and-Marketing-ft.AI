import * as THREE from "https://unpkg.com/three@0.160.1/build/three.module.min.js";

const stage = document.getElementById("stage");
const canvas = document.getElementById("clay");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const clayColors = [0x6b4028, 0x7d4c31, 0x8f5c3d, 0x5f3822];

function buildScene() {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
  camera.position.set(0, 1.1, 8.4);
  camera.lookAt(0, -0.1, 0);

  const hemi = new THREE.HemisphereLight(0xfff1e0, 0x3a2418, 1.4);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xffe2c4, 3.4);
  key.position.set(3, 4.5, 3.2);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 14;
  key.shadow.camera.left = -5;
  key.shadow.camera.right = 5;
  key.shadow.camera.top = 5;
  key.shadow.camera.bottom = -5;
  key.shadow.radius = 5;
  scene.add(key);

  const rim = new THREE.DirectionalLight(0xffc59b, 1.2);
  rim.position.set(-4, 1.2, -3);
  scene.add(rim);

  const group = new THREE.Group();
  group.position.y = 0.35;
  scene.add(group);

  const sphereGeometry = new THREE.SphereGeometry(1, 64, 64);

  function clayMesh(radius, color, position) {
    const material = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.52,
      metalness: 0.04,
    });
    const mesh = new THREE.Mesh(sphereGeometry, material);
    mesh.scale.setScalar(radius);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  const hotMaterial = new THREE.MeshStandardMaterial({
    color: 0xd08a56,
    roughness: 0.3,
    metalness: 0.16,
    emissive: 0x4a2410,
    emissiveIntensity: 0.45,
  });
  const hot = new THREE.Mesh(sphereGeometry, hotMaterial);
  hot.scale.setScalar(1.12);
  hot.position.set(0.62, 0.5, 0.45);
  hot.castShadow = true;
  group.add(hot);

  const layout = [
    [0.82, [1.45, 1.35, -0.4]],
    [0.66, [-1.25, 0.72, 0.15]],
    [0.58, [-0.55, 1.62, -0.7]],
    [0.48, [1.75, -0.55, 0.6]],
    [0.36, [-1.7, -0.42, 0.8]],
  ];
  layout.forEach(([radius, position], index) => {
    group.add(clayMesh(radius, clayColors[index % clayColors.length], position));
  });

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(4.4, 64),
    new THREE.ShadowMaterial({ opacity: 0.22, color: 0x2a1b12 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.45;
  floor.receiveShadow = true;
  scene.add(floor);

  function resize() {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (!width || !height) {
      return;
    }
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  resize();

  const pointer = { x: 0, y: 0 };
  stage.addEventListener("pointermove", (event) => {
    const rect = stage.getBoundingClientRect();
    pointer.x = (event.clientX - rect.left) / rect.width - 0.5;
    pointer.y = (event.clientY - rect.top) / rect.height - 0.5;
  });
  stage.addEventListener("pointerleave", () => {
    pointer.x = 0;
    pointer.y = 0;
  });

  const clock = new THREE.Clock();

  function draw() {
    const elapsed = clock.getElapsedTime();
    const spin = reduceMotion ? 0 : elapsed * 0.12;
    group.rotation.y += (spin + pointer.x * 0.35 - group.rotation.y) * 0.06;
    group.rotation.x += (pointer.y * 0.18 - group.rotation.x) * 0.06;
    group.position.y = 0.35 + (reduceMotion ? 0 : Math.sin(elapsed * 0.7) * 0.05);
    renderer.render(scene, camera);
  }

  function loop() {
    draw();
    requestAnimationFrame(loop);
  }

  if (reduceMotion) {
    group.rotation.y = 0.3;
    draw();
  } else {
    loop();
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      clock.getDelta();
      draw();
    }
  });
}

try {
  buildScene();
} catch (error) {
  stage.classList.add("no-webgl");
  console.warn("3D scene not available:", error);
}
