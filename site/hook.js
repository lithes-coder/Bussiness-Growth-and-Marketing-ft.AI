// Hook panel timing and touch rules. Pure, so node tests can run it.

export const FOG_TIMING = {
  fadeIn: 600,
  hold: 3500,
  fadeOut: 1200,
  resumeHold: 2000,
  hoverDelay: 150,
  longPress: 500,
};

export function phaseAt(elapsed, timing = FOG_TIMING) {
  const t = Math.max(0, Number(elapsed) || 0);
  if (t >= timing.fadeIn + timing.hold + timing.fadeOut) return "gone";
  if (t >= timing.fadeIn + timing.hold) return "fade-out";
  if (t >= timing.fadeIn) return "hold";
  return "fade-in";
}

// A single tap never navigates on a touch screen. Only the Open control does.
export function tapDecision({ pointerType = "mouse", onOpenControl = false } = {}) {
  if (pointerType === "touch" || pointerType === "pen") {
    return onOpenControl ? "navigate" : "hook";
  }
  return "navigate";
}

// Fog clock: fade in, hold, fade out. Pause keeps the panel open.
// Resume starts a short hold again, then fades out.
export function createFogClock(hooks = {}, timing = FOG_TIMING) {
  const later = (fn, delay) => globalThis.setTimeout(fn, delay);
  let timers = [];
  let phase = "idle";
  let holdStart = 0;
  let remaining = timing.hold;

  const clear = () => {
    timers.forEach((id) => globalThis.clearTimeout(id));
    timers = [];
  };
  const setPhase = (next) => {
    phase = next;
    hooks.onPhase?.(next);
  };
  const scheduleOut = (delay) => {
    timers.push(
      later(() => {
        setPhase("fade-out");
        timers.push(
          later(() => {
            setPhase("gone");
            hooks.onGone?.();
          }, timing.fadeOut),
        );
      }, delay),
    );
  };

  return {
    start() {
      clear();
      setPhase("fade-in");
      timers.push(
        later(() => {
          holdStart = Date.now();
          remaining = timing.hold;
          setPhase("hold");
          scheduleOut(timing.hold);
        }, timing.fadeIn),
      );
    },
    pause() {
      if (phase === "idle" || phase === "gone" || phase === "fade-out") return;
      clear();
      remaining = Math.max(0, timing.hold - (Date.now() - holdStart));
      setPhase("paused");
    },
    resume() {
      if (phase !== "paused") return;
      clear();
      setPhase("hold");
      scheduleOut(timing.resumeHold);
    },
    cancel() {
      clear();
      phase = "idle";
    },
    get phase() {
      return phase;
    },
  };
}

// Touch state machine: the first tap opens the hook, a tap on Open navigates.
export function createTapState() {
  let opened = false;
  return {
    tap({ pointerType = "mouse", onOpenControl = false } = {}) {
      const action = tapDecision({ pointerType, onOpenControl });
      if (action === "hook") opened = true;
      return action;
    },
    reset() {
      opened = false;
    },
    get opened() {
      return opened;
    },
  };
}
