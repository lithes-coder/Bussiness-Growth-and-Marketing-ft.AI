// The 3D clay sphere in the hero. Its colour and light follow the live score.

import * as THREE from "https://unpkg.com/three@0.160.1/build/three.module.min.js";

const HOT = new THREE.Color(0xeaa267);
const WARM = new THREE.Color(0xbb7c4f);
const COLD = new THREE.Color(0x8c7565);

export function createScene(canvas) {
  const stage = canvas.parentElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(0, 0.55, 9.6);
  camera.lookAt(0, 0.2, 0);

  scene.add(new THREE.HemisphereLight(0xfff4e6, 0x4a2f1f, 1.7));

  const key = new THREE.DirectionalLight(0xffe8cf, 4.2);
  key.position.set(3.4, 5, 3.6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 18;
  key.shadow.camera.left = -6;
  key.shadow.camera.right = 6;
  key.shadow.camera.top = 6;
  key.shadow.camera.bottom = -6;
  key.shadow.radius = 6;
  scene.add(key);

  const rim = new THREE.DirectionalLight(0xffd0a8, 1.5);
  rim.position.set(-4, 1, -4);
  scene.add(rim);

  const group = new THREE.Group();
  group.position.y = 0.85;
  scene.add(group);

  const material = new THREE.MeshStandardMaterial({
    color: COLD.clone(),
    roughness: 0.62,
    metalness: 0.03,
    emissive: new THREE.Color(0x2c1506),
    emissiveIntensity: 0.14,
  });

  const sphere = new THREE.Mesh(new THREE.SphereGeometry(1.14, 96, 96), material);
  sphere.castShadow = true;
  sphere.receiveShadow = true;
  group.add(sphere);

  const pebbleMaterial = new THREE.MeshStandardMaterial({
    color: 0x8a5a3b,
    roughness: 0.6,
    metalness: 0.03,
  });

  const pebbles = [
    { size: 0.3, pos: [2.05, 0.75, -0.4], speed: 0.55 },
    { size: 0.21, pos: [-2.0, -0.25, 0.3], speed: 0.8 },
    { size: 0.15, pos: [1.65, -1.05, 0.6], speed: 1.05 },
  ].map((item, index) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(item.size, 40, 40), pebbleMaterial);
    mesh.position.set(...item.pos);
    group.add(mesh);
    return { mesh, base: item.pos.slice(), speed: item.speed, phase: index * 1.7 };
  });

  const ringGeometry = new THREE.TorusGeometry(2.05, 0.011, 16, 160);
  const ringMaterial = new THREE.MeshStandardMaterial({
    color: 0xc97a45,
    roughness: 0.35,
    metalness: 0.35,
    transparent: true,
    opacity: 0.55,
  });
  const ring = new THREE.Mesh(ringGeometry, ringMaterial);
  ring.rotation.set(1.35, 0.32, 0.1);
  group.add(ring);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(5, 64),
    new THREE.ShadowMaterial({ opacity: 0.16, color: 0x2a1b12 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -2.8;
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

  new ResizeObserver(resize).observe(stage);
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

  const target = { color: COLD.clone(), scale: 1 };
  let pulse = 0;

  function setScore(score) {
    const value = Math.max(0, Math.min(100, Number(score) || 0));
    const warmMix = Math.min(value / 65, 1);
    const hotMix = Math.max((value - 55) / 45, 0);
    const color = WARM.clone().lerp(HOT, hotMix).lerp(COLD, 1 - warmMix);
    target.color.copy(color);
    target.scale = 1 + value / 900;
    pulse = 0.7;
  }

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clock = new THREE.Clock();

  function draw() {
    const time = clock.getElapsedTime();
    material.color.lerp(target.color, 0.06);
    material.emissiveIntensity = 0.12 + (material.color.r - 0.5) * 0.5 + pulse * 0.06;
    pulse *= 0.94;

    const breathe = reduceMotion ? 0 : Math.sin(time * 0.9) * 0.03;
    sphere.scale.setScalar(target.scale * (1 + breathe));
    sphere.position.y = reduceMotion ? 0 : Math.sin(time * 0.6) * 0.07;

    pebbles.forEach((pebble) => {
      if (!reduceMotion) {
        pebble.mesh.position.y = pebble.base[1] + Math.sin(time * pebble.speed + pebble.phase) * 0.14;
        pebble.mesh.position.x = pebble.base[0] + Math.cos(time * pebble.speed * 0.8 + pebble.phase) * 0.08;
      }
      pebble.mesh.rotation.y = time * pebble.speed * 0.4;
    });

    ring.rotation.z = 0.1 + (reduceMotion ? 0 : time * 0.06);
    ring.material.opacity = 0.35 + material.color.r * 0.35;

    group.rotation.y += (pointer.x * 0.35 - group.rotation.y) * 0.05;
    group.rotation.x += (pointer.y * 0.16 - group.rotation.x) * 0.05;

    renderer.render(scene, camera);
  }

  if (reduceMotion) {
    draw();
  } else {
    (function loop() {
      draw();
      requestAnimationFrame(loop);
    })();
  }

  return { setScore };
}
