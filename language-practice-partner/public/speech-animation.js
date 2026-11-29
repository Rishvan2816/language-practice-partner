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

    function render() {
      const animate = speaking && !isReducedMotion();
      for (const image of getImages()) {
        const stage = image.closest?.("[data-avatar-stage]") || image.parentElement;
        stage?.classList.toggle("is-speaking", animate);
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

    function setSpeaking(value) {
      speaking = Boolean(value);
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

    function refreshMotionPreference() {
      if (speaking) setSpeaking(true);
      else render();
    }

    function stop() {
      speaking = false;
      frameOpen = false;
      stopTimer();
      render();
    }

    return { refreshMotionPreference, setSpeaking, stop };
  }

  return { createSpeechAnimation };
});
