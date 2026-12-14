// Orbit math for the overview nucleus.
// Pure functions, no three.js, so the node tests can run them directly.
// Each satellite owns a fixed slot in the ring and swings inside it.
// The swing keeps a minimum angular gap, so two satellites never collide.

const TAU = Math.PI * 2;

export const MIN_GAP_DEG = 10;
export const BASE_SPIN_PERIOD = 96; // seconds for one full slow turn
export const CORE_RADIUS = 1;
export const CONTENT_RADIUS = 2.75;

function seeded(index, salt) {
  const value = Math.sin((index + 1) * 12.9898 + (salt + 1) * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

export function createOrbitPlan(count) {
  const slot = TAU / count;
  return Array.from({ length: count }, (_, index) => {
    // Periods 18 to 40 seconds, all different, spread across the count.
    const period = 18 + (count > 1 ? (index / (count - 1)) * 22 : 0);
    return {
      index,
      slot: index * slot,
      // 5 to 12 degrees of swing. Slot 40 degrees for nine items, so the
      // smallest gap is 40 - 12 - 12 = 16 degrees, above MIN_GAP_DEG.
      swing: ((5 + seeded(index, 1) * 7) * Math.PI) / 180,
      period,
      phase: seeded(index, 2) * TAU,
      // Radii from 1.85 to 2.5 times the core radius.
      radius: 1.85 + seeded(index, 3) * 0.65,
      tilt: (seeded(index, 4) - 0.5) * 0.5,
      bobPhase: seeded(index, 5) * TAU,
      bobAmp: 0.06 + seeded(index, 6) * 0.08,
    };
  });
}

export function orbitAngle(orbit, time) {
  return (
    orbit.slot +
    (TAU / BASE_SPIN_PERIOD) * time +
    orbit.swing * Math.sin((TAU * time) / orbit.period + orbit.phase)
  );
}

export function orbitPosition(orbit, time) {
  const angle = orbitAngle(orbit, time);
  const radius =
    orbit.radius * (1 + 0.035 * Math.sin((TAU * time) / (orbit.period * 0.7) + orbit.phase));
  const flatX = Math.cos(angle) * radius;
  const flatZ = Math.sin(angle) * radius * 0.84;
  const bob = orbit.bobAmp * Math.sin((TAU * time) / 6.5 + orbit.bobPhase);
  return {
    angle,
    x: flatX,
    y: -flatZ * Math.sin(orbit.tilt) + bob,
    z: flatZ * Math.cos(orbit.tilt),
  };
}

export function angularGapDeg(a, b) {
  let diff = Math.abs(a - b) % TAU;
  if (diff > Math.PI) diff = TAU - diff;
  return (diff * 180) / Math.PI;
}

// Smallest gap between any two satellites at one moment, in degrees.
export function minimumGapDeg(plan, time) {
  const angles = plan.map((orbit) => orbitAngle(orbit, time));
  let min = 360;
  for (let i = 0; i < angles.length; i += 1) {
    for (let j = i + 1; j < angles.length; j += 1) {
      min = Math.min(min, angularGapDeg(angles[i], angles[j]));
    }
  }
  return min;
}

// Smallest 3D distance between any two satellites at one moment.
export function minimumDistance(plan, time) {
  const points = plan.map((orbit) => orbitPosition(orbit, time));
  let min = Infinity;
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      const dx = points[i].x - points[j].x;
      const dy = points[i].y - points[j].y;
      const dz = points[i].z - points[j].z;
      min = Math.min(min, Math.hypot(dx, dy, dz));
    }
  }
  return min;
}
