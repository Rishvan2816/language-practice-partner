(function (root, factory) {
  const playback = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = playback;
  } else {
    root.SpeechPlayback = playback;
  }
})(globalThis, function () {
  "use strict";

  function createSpeechPlayback({
    synthesis,
    Utterance,
    getVoice,
    getPartner,
    getLocale,
    onStateChange = () => {},
    onStart = () => {},
    onWordBoundary = () => {},
    onEnd = () => {},
    onError = () => {},
    onStop = () => {},
    onFailure = () => {},
  }) {
    let runId = 0;
    let speaking = false;

    function setSpeaking(value, contentType) {
      speaking = value;
      onStateChange(value, contentType);
    }

    function stop(showStatus = true) {
      runId += 1;
      const wasSpeaking = speaking;
      setSpeaking(false);
      try {
        synthesis.cancel();
      } catch {
        // Some browsers can reject cancellation during page shutdown.
      }
      onStop(showStatus, wasSpeaking);
    }

    function speak(text, { partnerId, contentType, boundaryTarget } = {}) {
      stop(false);
      const run = ++runId;
      try {
        const utterance = new Utterance(text);
        const voice = getVoice();
        const partner = getPartner(partnerId);
        utterance.lang = voice?.lang || getLocale();
        utterance.rate = partner.rate;
        utterance.pitch = partner.pitch;
        if (voice) utterance.voice = voice;
        utterance.onstart = () => {
          if (run !== runId) return;
          onStart(contentType);
        };
        utterance.onboundary = (event) => {
          if (run !== runId || !speaking) return;
          onWordBoundary(contentType, event, boundaryTarget);
        };
        utterance.onend = () => {
          if (run !== runId) return;
          setSpeaking(false, contentType);
          onEnd(contentType);
        };
        utterance.onerror = (event) => {
          if (run !== runId) return;
          setSpeaking(false, contentType);
          onError(contentType, event);
        };

        setSpeaking(true, contentType);
        synthesis.speak(utterance);
        return true;
      } catch (error) {
        if (run === runId) {
          setSpeaking(false, contentType);
          onFailure(contentType, error);
        }
        return false;
      }
    }

    function speakSequence(segments, { partnerId, contentType } = {}) {
      const queue = Array.isArray(segments)
        ? segments.filter((segment) =>
          segment &&
          typeof segment.text === "string" &&
          segment.text.trim()
        )
        : [];
      if (!queue.length) return false;

      stop(false);
      const run = ++runId;
      let index = 0;

      function playNext() {
        if (run !== runId) return;
        const segment = queue[index++];
        if (!segment) {
          setSpeaking(false, contentType);
          onEnd(contentType);
          return;
        }

        try {
          const utterance = new Utterance(segment.text);
          const voice = getVoice(segment.language);
          const partner = getPartner(partnerId);
          utterance.lang = voice?.lang || getLocale(segment.language);
          utterance.rate = partner.rate;
          utterance.pitch = partner.pitch;
          if (voice) utterance.voice = voice;
          utterance.onstart = () => {
            if (run === runId) onStart(contentType);
          };
          utterance.onboundary = (event) => {
            if (run === runId && speaking) {
              onWordBoundary(contentType, event, segment.boundaryTarget || null);
            }
          };
          utterance.onend = () => {
            if (run !== runId) return;
            if (index < queue.length) {
              playNext();
              return;
            }
            setSpeaking(false, contentType);
            onEnd(contentType);
          };
          utterance.onerror = (event) => {
            if (run !== runId) return;
            setSpeaking(false, contentType);
            onError(contentType, event);
          };
          setSpeaking(true, contentType);
          synthesis.speak(utterance);
        } catch (error) {
          if (run === runId) {
            setSpeaking(false, contentType);
            onFailure(contentType, error);
          }
        }
      }

      playNext();
      return true;
    }

    return { speak, speakSequence, stop };
  }

  return { createSpeechPlayback };
});
