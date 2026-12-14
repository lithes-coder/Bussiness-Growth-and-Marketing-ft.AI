// LeadPilot overview nucleus: one faceted glass core, nine orbiting satellites.
// The satellites are real links in the DOM, moved each frame from the 3D projection.
// No network calls. Everything here is decorative except the links and the hook panel.

import * as THREE from "./vendor/three.module.min.js";
import { createOrbitPlan, orbitPosition, CONTENT_RADIUS } from "./orbit.js";
import { FOG_TIMING, createFogClock, tapDecision } from "./hook.js";

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

function readToken(name, fallback) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

function glowTexture() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.35, "rgba(255,255,255,0.6)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function environmentTexture(renderer) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const sky = ctx.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, "#e8f1ff");
  sky.addColorStop(0.45, "#5d7fb8");
  sky.addColorStop(0.62, "#10182a");
  sky.addColorStop(1, "#030407");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 256);
  const glow = ctx.createRadialGradient(120, 60, 0, 120, 60, 120);
  glow.addColorStop(0, "rgba(255,255,255,0.95)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 512, 256);
  const rim = ctx.createRadialGradient(400, 180, 0, 400, 180, 160);
  rim.addColorStop(0, "rgba(90,140,255,0.8)");
  rim.addColorStop(1, "rgba(90,140,255,0)");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, 512, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(texture).texture;
  pmrem.dispose();
  texture.dispose();
  return env;
}

const SHAPES = {
  "wireframe-icosahedron": { make: () => new THREE.IcosahedronGeometry(0.13, 0), wireframe: true },
  tetrahedron: { make: () => new THREE.TetrahedronGeometry(0.145) },
  octahedron: { make: () => new THREE.OctahedronGeometry(0.135) },
  cone: { make: () => new THREE.ConeGeometry(0.1, 0.18, 14) },
  slab: { make: () => new THREE.BoxGeometry(0.19, 0.11, 0.035) },
  torus: { make: () => new THREE.TorusGeometry(0.1, 0.032, 10, 26) },
  dodecahedron: { make: () => new THREE.DodecahedronGeometry(0.125) },
  capsule: { make: () => new THREE.CapsuleGeometry(0.058, 0.12, 4, 10) },
  "torus-knot": { make: () => new THREE.TorusKnotGeometry(0.085, 0.024, 56, 8) },
};

export function createScene(stage) {
  if (!stage) {
    return null;
  }
  const canvas = stage.querySelector("#scene");
  const nodes = Array.from(stage.querySelectorAll("[data-sat]"));
  if (!canvas || !nodes.length) {
    return null;
  }

  const panel = stage.querySelector("#hook-panel");
  const panelLabel = stage.querySelector("#hook-label");
  const panelHook = stage.querySelector("#hook-text");
  const openButton = stage.querySelector("#hook-open");
  const closeButton = stage.querySelector("#hook-close");
  const line = stage.querySelector("#hook-line");
  const fog = stage.querySelector("#hook-fog");
  const hint = document.querySelector(".globe-hint");

  const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let motionOn = !reducedQuery.matches;
  let staticMode = !motionOn;
  let destroyed = false;
  let hookNode = null;
  let hookIndex = -1;
  let clock = null;
  let persistent = false;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
  } catch (error) {
    return null;
  }
  if (!renderer.getContext()) {
    renderer.dispose();
    return null;
  }

  const webgl2 = Boolean(renderer.capabilities?.isWebGL2);
  const small = window.matchMedia("(max-width: 720px)").matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.25 : 1.5));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  const system = new THREE.Group();
  scene.add(system);

  const palette = {
    a: readToken("--crystal-a", "#cfe3ff"),
    b: readToken("--crystal-b", "#8ab4ff"),
    c: readToken("--crystal-c", "#ffffff"),
  };

  const glow = glowTexture();
  let env = null;
  if (webgl2) {
    env = environmentTexture(renderer);
  }

  // Core: faceted glass.
  // Cheap glass: no transmission pass, so one render per frame.
  // Opacity, a clearcoat and the polished rim carry the glass look.
  const coreGeometry = new THREE.IcosahedronGeometry(1, 2);
  const coreMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(palette.a),
    metalness: 0,
    roughness: 0.08,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    flatShading: true,
    envMap: env,
    envMapIntensity: 2.4,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const core = new THREE.Mesh(coreGeometry, coreMaterial);
  core.scale.setScalar(0.86);
  system.add(core);

  // Polished rim, so the faceted glass reads as glass.
  const fresnelMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(palette.b) },
      uIntensity: { value: 1.15 },
    },
    vertexShader: [
      "varying vec3 vNormal;",
      "varying vec3 vView;",
      "void main() {",
      "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
      "  vNormal = normalize(normalMatrix * normal);",
      "  vView = normalize(-mv.xyz);",
      "  gl_Position = projectionMatrix * mv;",
      "}",
    ].join("\n"),
    fragmentShader: [
      "uniform vec3 uColor;",
      "uniform float uIntensity;",
      "varying vec3 vNormal;",
      "varying vec3 vView;",
      "void main() {",
      "  float rim = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vView)), 0.0, 1.0), 2.2);",
      "  gl_FragColor = vec4(uColor * rim * uIntensity, rim * uIntensity);",
      "}",
    ].join("\n"),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fresnel = new THREE.Mesh(coreGeometry, fresnelMaterial);
  fresnel.scale.setScalar(0.873);
  system.add(fresnel);

  // Thin wireframe shell, spinning against the core.
  const shellGeometry = new THREE.IcosahedronGeometry(1.04, 2);
  const shellMaterial = new THREE.MeshBasicMaterial({
    color: new THREE.Color(palette.c),
    wireframe: true,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  const shell = new THREE.Mesh(shellGeometry, shellMaterial);
  shell.scale.setScalar(0.86);
  system.add(shell);

  // Inner lattice, turning against the shell for depth.
  const innerGeometry = new THREE.IcosahedronGeometry(0.64, 1);
  const innerEdges = new THREE.EdgesGeometry(innerGeometry);
  const innerMaterial = new THREE.LineBasicMaterial({
    color: new THREE.Color(palette.a),
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  const inner = new THREE.LineSegments(innerEdges, innerMaterial);
  inner.scale.setScalar(0.86);
  system.add(inner);

  // A faint guide ring shows the orbit plane.
  const guidePoints = [];
  for (let i = 0; i <= 96; i += 1) {
    const angle = (i / 96) * TAU;
    guidePoints.push(new THREE.Vector3(Math.cos(angle) * 2.05, 0, Math.sin(angle) * 2.05 * 0.84));
  }
  const guideGeometry = new THREE.BufferGeometry().setFromPoints(guidePoints);
  const guideMaterial = new THREE.LineBasicMaterial({
    color: new THREE.Color(palette.b),
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });
  const guide = new THREE.Line(guideGeometry, guideMaterial);
  system.add(guide);

  // Soft light behind the glass.
  const haloMaterial = new THREE.SpriteMaterial({
    map: glow,
    color: new THREE.Color(palette.b),
    transparent: true,
    opacity: 0.3,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Sprite(haloMaterial);
  halo.scale.setScalar(5.4);
  halo.position.z = -1.4;
  halo.renderOrder = -1;
  system.add(halo);

  // Faint background stars.
  const starCount = small ? 70 : 100;
  const starGeometry = new THREE.BufferGeometry();
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i += 1) {
    const u = Math.random();
    const v = Math.random();
    const theta = TAU * u;
    const phi = Math.acos(2 * v - 1);
    const r = 9 + Math.random() * 5;
    starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPositions[i * 3 + 1] = r * Math.cos(phi) * 0.6;
    starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
  const starMaterial = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 0.1,
    map: glow,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const stars = new THREE.Points(starGeometry, starMaterial);
  scene.add(stars);

  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(3, 3.5, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(new THREE.Color(palette.b), 2.4);
  rim.position.set(-4, -2, -3);
  scene.add(rim);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));

  // Satellites, one mesh per route.
  const plan = createOrbitPlan(nodes.length);
  const meshes = nodes.map((node, index) => {
    const shape = node.dataset.shape || "octahedron";
    const spec = SHAPES[shape] || SHAPES.octahedron;
    const geometry = spec.make();
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(index % 2 ? palette.b : palette.a),
      metalness: 0.2,
      roughness: 0.3,
      emissive: new THREE.Color(index % 2 ? palette.b : palette.a),
      emissiveIntensity: 0.3,
      flatShading: true,
      wireframe: Boolean(spec.wireframe),
      envMap: env,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.index = index;
    mesh.scale.setScalar(2.2);
    system.add(mesh);
    return { mesh, node, geometry, material };
  });

  // A thin spoke from the core to each satellite makes the link clear.
  const spokeGeometry = new THREE.BufferGeometry();
  spokeGeometry.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array(nodes.length * 6), 3),
  );
  const spokeMaterial = new THREE.LineBasicMaterial({
    color: new THREE.Color(palette.a),
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const spokes = new THREE.LineSegments(spokeGeometry, spokeMaterial);
  system.add(spokes);

  // Layout and camera fit. The camera sits above the orbit plane, so the
  // ring reads as an ellipse and not as a flat line.
  const CAM_Y = 4.1;
  let baseDistance = 8;
  function fitCamera() {
    const width = stage.clientWidth || 1;
    const height = stage.clientHeight || 1;
    stageW = width;
    stageH = height;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const halfFov = Math.tan((camera.fov * Math.PI) / 360);
    const fitHeight = CONTENT_RADIUS / halfFov;
    const fitWidth = CONTENT_RADIUS / (halfFov * camera.aspect);
    baseDistance = Math.max(fitHeight, fitWidth) * 1.04;
    camera.position.set(0, CAM_Y, baseDistance / zoom);
    camera.lookAt(0, 0, 0);
  }

  // Interaction state.
  let zoom = 1;
  let targetZoom = 1;
  let systemRotX = 0;
  let systemRotY = 0;
  let rotVelX = 0;
  let rotVelY = 0;
  let dragging = false;
  let lastPointer = { x: 0, y: 0, time: 0 };
  let pinchStart = 0;
  let pinchZoom = 1;
  let time = 0;
  let resetTween = null;
  let score = 0;
  let paintedScore = -1;
  const crystalA = new THREE.Color(palette.a);
  const crystalB = new THREE.Color(palette.b);

  const projection = new THREE.Vector3();
  const anchors = nodes.map(() => ({ x: 0, y: 0 }));
  const lastPaint = nodes.map(() => ({ opacity: -1, z: -1 }));
  let stageW = 1;
  let stageH = 1;

  // One style write per link per frame. No layout reads here.
  function projectAll() {
    meshes.forEach(({ mesh, node }, index) => {
      mesh.getWorldPosition(projection);
      projection.project(camera);
      const x = (projection.x * 0.5 + 0.5) * stageW;
      const y = (-projection.y * 0.5 + 0.5) * stageH;
      anchors[index].x = x;
      anchors[index].y = y;
      const depth = clamp((projection.z + 1) / 2, 0, 1);
      const scale = 0.92 + (1 - depth) * 0.18;
      node.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(3)})`;
      const opacity = Math.round((0.66 + (1 - depth) * 0.34) * 100) / 100;
      if (opacity !== lastPaint[index].opacity) {
        node.style.opacity = String(opacity);
        lastPaint[index].opacity = opacity;
      }
      const zIndex = 2 + Math.round((1 - depth) * 6);
      if (zIndex !== lastPaint[index].z) {
        node.style.zIndex = String(zIndex);
        lastPaint[index].z = zIndex;
      }
    });
  }

  // Hook panel -------------------------------------------------------------
  function labelFor(index) {
    const node = nodes[index];
    return {
      title: node.dataset.title || node.textContent.trim(),
      hook: node.dataset.hook || "",
    };
  }

  function positionHook(anchor) {
    if (!panel) return;
    const width = stageW;
    const height = stageH;
    if (window.matchMedia("(max-width: 720px)").matches) {
      panel.style.left = "";
      panel.style.top = "";
      if (line) line.style.display = "none";
      return;
    }
    const panelWidth = panel.offsetWidth || 208;
    const gap = 22;
    const rightSide = anchor.x < width / 2;
    let left = rightSide ? anchor.x + gap : anchor.x - gap - panelWidth;
    left = clamp(left, 4, Math.max(width - panelWidth - 4, 4));
    const panelHeight = panel.offsetHeight || 154;
    const top = clamp(anchor.y - panelHeight / 2, 4, Math.max(height - panelHeight - 4, 4));
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    if (line) {
      line.style.display = "block";
      const start = rightSide ? anchor.x + 12 : left + panelWidth;
      const end = rightSide ? left : anchor.x - 12;
      line.style.left = `${Math.min(start, end)}px`;
      line.style.top = `${anchor.y}px`;
      line.style.width = `${Math.max(Math.abs(end - start), 0)}px`;
      line.style.transformOrigin = rightSide ? "left center" : "right center";
    }
  }

  function setFog(anchor) {
    if (!fog || staticMode || !motionOn) return;
    fog.style.left = `${anchor.x}px`;
    fog.style.top = `${anchor.y}px`;
    stage.classList.add("is-fogging");
  }

  function clearFog() {
    stage.classList.remove("is-fogging");
  }

  function showHook(index, { instant = false, keepOpen = false } = {}) {
    if (index < 0 || !nodes[index] || !panel) return;
    const info = labelFor(index);
    hookNode = nodes[index];
    hookIndex = index;
    persistent = keepOpen;
    nodes.forEach((node, i) => node.classList.toggle("is-hot", i === index));
    panelLabel.textContent = info.title;
    panelHook.textContent = info.hook;
    panel.dataset.route = hookNode.dataset.sat || "";
    panel.setAttribute("aria-hidden", "false");
    panel.classList.add("is-open");
    line?.classList.add("is-open");
    positionHook(anchors[index] || { x: stageW / 2, y: stageH / 2 });
    clock?.cancel();
    clock = null;

    if (instant || staticMode || !motionOn) {
      panel.classList.add("is-instant");
      clearFog();
      return;
    }
    panel.classList.remove("is-instant");
    setFog(anchors[index]);
    if (keepOpen) {
      return;
    }
    clock = createFogClock(
      {
        onPhase: (phase) => {
          if (phase === "fade-out") {
            panel.classList.remove("is-open");
            line?.classList.remove("is-open");
            clearFog();
          }
        },
        onGone: () => hideHook(),
      },
      FOG_TIMING,
    );
    clock.start();
  }

  function hideHook({ focusBack = false } = {}) {
    if (!panel) return;
    clock?.cancel();
    clock = null;
    const previous = hookNode;
    hookNode = null;
    hookIndex = -1;
    persistent = false;
    panel.classList.remove("is-open");
    line?.classList.remove("is-open");
    panel.setAttribute("aria-hidden", "true");
    nodes.forEach((node) => node.classList.remove("is-hot"));
    clearFog();
    window.setTimeout(() => {
      if (!hookNode) {
        panel.classList.remove("is-instant");
      }
    }, 60);
    if (focusBack && previous) {
      previous.focus({ preventScroll: true });
    }
  }

  if (panel) {
    panel.addEventListener("pointerenter", () => clock?.pause());
    panel.addEventListener("pointerleave", () => clock?.resume());
    panel.addEventListener("focusin", () => clock?.pause());
    panel.addEventListener("focusout", (event) => {
      if (!panel.contains(event.relatedTarget)) {
        clock?.resume();
      }
    });
    openButton?.addEventListener("click", () => {
      const route = panel.dataset.route;
      if (route) {
        window.location.hash = `#/${route}`;
      }
      hideHook();
    });
    closeButton?.addEventListener("click", () => hideHook({ focusBack: true }));
  }

  // Satellite input -------------------------------------------------------
  const hoverTimers = new WeakMap();
  const pointerTypes = new WeakMap();
  const pressTimers = new WeakMap();

  nodes.forEach((node, index) => {
    node.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "mouse" || staticMode || !motionOn) return;
      const timer = window.setTimeout(() => showHook(index), FOG_TIMING.hoverDelay);
      hoverTimers.set(node, timer);
    });
    node.addEventListener("pointerleave", () => {
      window.clearTimeout(hoverTimers.get(node));
      hoverTimers.delete(node);
    });
    node.addEventListener("focus", () => showHook(index, { instant: staticMode || !motionOn }));
    node.addEventListener("blur", (event) => {
      if (panel && panel.contains(event.relatedTarget)) return;
      if (hookIndex === index) hideHook();
    });
    node.addEventListener("pointerdown", (event) => {
      pointerTypes.set(node, event.pointerType || "mouse");
      if ((event.pointerType === "touch" || event.pointerType === "pen") && !staticMode) {
        pressTimers.set(
          node,
          window.setTimeout(() => {
            showHook(index, { keepOpen: true, instant: true });
          }, FOG_TIMING.longPress),
        );
      }
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach((name) => {
      node.addEventListener(name, () => {
        window.clearTimeout(pressTimers.get(node));
        pressTimers.delete(node);
      });
    });
    node.addEventListener("click", (event) => {
      const pointerType = pointerTypes.get(node) || "mouse";
      const action = tapDecision({ pointerType, onOpenControl: false });
      if (action === "hook") {
        event.preventDefault();
        showHook(index, { keepOpen: true, instant: true });
      }
    });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && hookNode) {
      hideHook({ focusBack: true });
    }
  });

  // Gestures --------------------------------------------------------------
  function onPointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    dragging = true;
    resetTween = null;
    canvas.setPointerCapture?.(event.pointerId);
    lastPointer = { x: event.clientX, y: event.clientY, time: performance.now() };
    rotVelX = 0;
    rotVelY = 0;
    hideHint();
  }

  function onPointerMove(event) {
    if (!dragging) return;
    const now = performance.now();
    const dt = Math.max(now - lastPointer.time, 1) / 1000;
    const dx = event.clientX - lastPointer.x;
    const dy = event.clientY - lastPointer.y;
    systemRotY += dx * 0.006;
    systemRotX = clamp(systemRotX + dy * 0.006, -1.1, 1.1);
    rotVelY = clamp((dx * 0.006) / dt, -6, 6);
    rotVelX = clamp((dy * 0.006) / dt, -6, 6);
    lastPointer = { x: event.clientX, y: event.clientY, time: now };
  }

  function onPointerUp() {
    dragging = false;
    rotVelX = clamp(rotVelX, -6, 6);
    rotVelY = clamp(rotVelY, -6, 6);
  }

  function onWheel(event) {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    targetZoom = clamp(targetZoom - event.deltaY * 0.0015, 0.8, 1.4);
    hideHint();
  }

  function onTouchStart(event) {
    if (event.touches.length === 2) {
      const [a, b] = event.touches;
      pinchStart = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      pinchZoom = targetZoom;
    }
  }

  function onTouchMove(event) {
    if (event.touches.length !== 2) return;
    event.preventDefault();
    const [a, b] = event.touches;
    const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    if (pinchStart > 0) {
      targetZoom = clamp(pinchZoom * (distance / pinchStart), 0.8, 1.4);
    }
    hideHint();
  }

  function startReset() {
    resetTween = {
      fromX: systemRotX,
      fromY: systemRotY,
      fromZoom: targetZoom,
      start: performance.now(),
      duration: 500,
    };
  }

  function onDoubleClick(event) {
    if (event.target !== canvas) return;
    startReset();
  }

  function onKeyDown(event) {
    const step = ((event.shiftKey ? 15 : 5) * Math.PI) / 180;
    if (event.key === "ArrowLeft") systemRotY -= step;
    else if (event.key === "ArrowRight") systemRotY += step;
    else if (event.key === "ArrowUp") systemRotX = clamp(systemRotX - step, -1.1, 1.1);
    else if (event.key === "ArrowDown") systemRotX = clamp(systemRotX + step, -1.1, 1.1);
    else if (event.key === "Home") startReset();
    else if (event.key === "Escape" && hookNode) hideHook({ focusBack: true });
    else return;
    event.preventDefault();
    hideHint();
  }

  let hintGone = false;
  let hintTimer = window.setTimeout(hideHint, 7000);
  function hideHint() {
    if (hintGone) return;
    hintGone = true;
    window.clearTimeout(hintTimer);
    hint?.setAttribute("data-hidden", "true");
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("dblclick", onDoubleClick);
  canvas.addEventListener("touchstart", onTouchStart, { passive: true });
  canvas.addEventListener("touchmove", onTouchMove, { passive: false });
  canvas.addEventListener("keydown", onKeyDown);

  // Visibility and loop ---------------------------------------------------
  let onScreen = true;
  const observer = new IntersectionObserver(
    (entries) => {
      onScreen = entries[0].isIntersecting;
      if (onScreen) lastFrame = performance.now();
    },
    { threshold: 0 },
  );
  observer.observe(stage);

  const resizeObserver = new ResizeObserver(() => {
    fitCamera();
    if (!motionOn) renderOnce();
  });
  resizeObserver.observe(stage);

  let raf = 0;
  let lastFrame = performance.now();

  function updateScene(delta) {
    if (resetTween) {
      const t = clamp((performance.now() - resetTween.start) / resetTween.duration, 0, 1);
      const eased = 1 - (1 - t) ** 3;
      systemRotX = resetTween.fromX * (1 - eased);
      systemRotY = resetTween.fromY * (1 - eased);
      targetZoom = resetTween.fromZoom + (1 - resetTween.fromZoom) * eased;
      if (t >= 1) {
        systemRotX = 0;
        systemRotY = 0;
        targetZoom = 1;
        resetTween = null;
      }
    } else {
      systemRotX += rotVelX * delta;
      systemRotY += rotVelY * delta;
      rotVelX *= Math.exp(-delta * 3);
      rotVelY *= Math.exp(-delta * 3);
      if (Math.abs(rotVelX) < 0.002) rotVelX = 0;
      if (Math.abs(rotVelY) < 0.002) rotVelY = 0;
      systemRotX = clamp(systemRotX, -1.2, 1.2);
    }

    zoom += (targetZoom - zoom) * Math.min(delta * 8, 1);
    camera.position.z = baseDistance / zoom;
    camera.position.y = CAM_Y;
    camera.lookAt(0, 0, 0);

    if (motionOn && !dragging) {
      time += delta;
    }
    core.rotation.y = time * 0.08;
    core.rotation.x = Math.sin(time * 0.32) * 0.17;
    shell.rotation.y = -time * 0.128;
    shell.rotation.x = -core.rotation.x * 0.6;

    system.rotation.x = systemRotX;
    system.rotation.y = systemRotY;

    inner.rotation.y = time * 0.2;
    inner.rotation.x = -time * 0.14;

    const spokeArray = spokeGeometry.attributes.position.array;
    const slow = hookIndex;
    meshes.forEach(({ mesh, node }, index) => {
      const t = index === slow ? time * 0.3 + index : time;
      const pos = orbitPosition(plan[index], t);
      mesh.position.set(pos.x, pos.y, pos.z);
      mesh.rotation.y += delta * (0.5 + index * 0.08);
      mesh.rotation.x += delta * 0.22;
      spokeArray[index * 6 + 3] = pos.x;
      spokeArray[index * 6 + 4] = pos.y;
      spokeArray[index * 6 + 5] = pos.z;
      if (index === hookIndex) {
        mesh.material.emissiveIntensity = 1.1;
        mesh.scale.setScalar(2.7);
        node.classList.add("is-hot");
      } else if (mesh.scale.x !== 2.2) {
        mesh.material.emissiveIntensity = 0.3;
        mesh.scale.setScalar(2.2);
        node.classList.remove("is-hot");
      }
    });
    spokeGeometry.attributes.position.needsUpdate = true;

    if (score !== paintedScore) {
      paintedScore = score;
      const warmth = clamp(score / 100, 0, 1);
      coreMaterial.color.copy(crystalB).lerp(crystalA, 1 - warmth * 0.55);
      fresnelMaterial.uniforms.uIntensity.value = 1.05 + warmth * 0.5;
      haloMaterial.opacity = 0.24 + warmth * 0.2;
    }

    renderer.render(scene, camera);
    projectAll();
  }

  function renderOnce() {
    if (destroyed) return;
    updateScene(0);
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!onScreen || document.hidden) return;
    const delta = Math.min(now - lastFrame, 50) / 1000;
    lastFrame = now;
    updateScene(delta);
  }

  fitCamera();
  if (motionOn) {
    raf = requestAnimationFrame(frame);
  } else {
    renderOnce();
  }

  const onMotionQuery = () => {
    if (reducedQuery.matches) setMotion(false);
  };
  reducedQuery.addEventListener("change", onMotionQuery);

  function updateTheme() {
    const a = readToken("--crystal-a", "#cfe3ff");
    const b = readToken("--crystal-b", "#8ab4ff");
    palette.a = a;
    palette.b = b;
    coreMaterial.color.set(a);
    shellMaterial.color.set(readToken("--crystal-c", "#ffffff"));
    meshes.forEach(({ material }, index) => {
      const color = new THREE.Color(index % 2 ? b : a);
      material.color.copy(color);
      material.emissive.copy(color);
    });
    renderOnce();
  }

  return {
    setScore(value) {
      score = Number(value) || 0;
    },
    setMotion(on) {
      motionOn = Boolean(on);
      staticMode = !motionOn || reducedQuery.matches;
      if (!motionOn) {
        hideHook();
        cancelAnimationFrame(raf);
        raf = 0;
        renderOnce();
        return;
      }
      lastFrame = performance.now();
      if (!raf) raf = requestAnimationFrame(frame);
    },
    refreshTheme: updateTheme,
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(hintTimer);
      maskCleanup();
    },
  };

  function maskCleanup() {
    observer.disconnect();
    resizeObserver.disconnect();
    reducedQuery.removeEventListener("change", onMotionQuery);
    canvas.removeEventListener("pointerdown", onPointerDown);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);
    canvas.removeEventListener("wheel", onWheel);
    canvas.removeEventListener("dblclick", onDoubleClick);
    canvas.removeEventListener("touchstart", onTouchStart);
    canvas.removeEventListener("touchmove", onTouchMove);
    canvas.removeEventListener("keydown", onKeyDown);
    nodes.forEach((node) => {
      node.style.transform = "";
      node.style.opacity = "";
      node.style.zIndex = "";
    });
    coreGeometry.dispose();
    coreMaterial.dispose();
    fresnelMaterial.dispose();
    innerGeometry.dispose();
    innerEdges.dispose();
    innerMaterial.dispose();
    guideGeometry.dispose();
    guideMaterial.dispose();
    spokeGeometry.dispose();
    spokeMaterial.dispose();
    shellGeometry.dispose();
    shellMaterial.dispose();
    starGeometry.dispose();
    starMaterial.dispose();
    halo.material.dispose();
    meshes.forEach(({ geometry, material }) => {
      geometry.dispose();
      material.dispose();
    });
    glow.dispose();
    env?.dispose();
    renderer.dispose();
  }
}
