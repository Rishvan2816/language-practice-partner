(function (root, factory) {
  const animation = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = animation;
  } else {
    root.SpeechAnimation = animation;
  }
})(globalThis, function () {
  "use strict";

  function createSpeechAnimation({
    getImages,
    isReducedMotion = () => false,
    setIntervalImpl = globalThis.setInterval,
    clearIntervalImpl = globalThis.clearInterval,
    intervalMs = 190,
  }) {
    let speaking = false;
    let frameOpen = false;
    let timer = null;
    let state = "idle";

    function render() {
      const animate = speaking && !isReducedMotion();
      for (const image of getImages()) {
        const stage = image.closest?.("[data-avatar-stage]") || image.parentElement;
        stage?.classList.toggle("is-speaking", animate);
        stage?.classList.toggle("is-listening", state === "listening");
        stage?.classList.toggle("is-thinking", state === "thinking");
        if (stage?.dataset) stage.dataset.tutorState = state;
        const idleSrc = image.dataset.idleSrc;
        const speakingSrc = image.dataset.speakingSrc;
        if (idleSrc) image.src = animate && frameOpen ? speakingSrc : idleSrc;
      }
    }

    function stopTimer() {
      if (timer !== null) {
        clearIntervalImpl(timer);
        timer = null;
      }
    }

    function setState(nextState) {
      state = ["idle", "listening", "thinking", "speaking"].includes(nextState)
        ? nextState
        : "idle";
      speaking = state === "speaking";
      frameOpen = false;
      stopTimer();
      render();
      if (!speaking || isReducedMotion()) return;
      timer = setIntervalImpl(() => {
        if (!speaking || isReducedMotion()) {
          stopTimer();
          frameOpen = false;
          render();
          return;
        }
        frameOpen = !frameOpen;
        render();
      }, intervalMs);
    }

    function setSpeaking(value) {
      setState(value ? "speaking" : "idle");
    }

    function refreshMotionPreference() {
      if (speaking) setState("speaking");
      else render();
    }

    function stop() {
      setState("idle");
    }

    return { refreshMotionPreference, setSpeaking, setState, stop };
  }

  return { createSpeechAnimation };
});
