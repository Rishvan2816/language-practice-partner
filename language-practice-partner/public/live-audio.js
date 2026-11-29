(function (root, factory) {
  const liveAudio = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = liveAudio;
  } else {
    root.LiveAudio = liveAudio;
  }
})(globalThis, function () {
  "use strict";

  const LIVE_SOCKET_URL =
    "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";
  const INPUT_SAMPLE_RATE = 16000;
  const DEFAULT_OUTPUT_SAMPLE_RATE = 24000;
  const FRAME_SIZE = 4096;
  const MAX_SESSION_MS = 15 * 60 * 1000;

  function floatToPcm16Base64(samples, sampleRate, targetRate = INPUT_SAMPLE_RATE) {
    if (!samples || typeof samples.length !== "number" || !sampleRate) {
      throw new TypeError("A valid audio buffer and sample rate are required.");
    }

    const ratio = sampleRate / targetRate;
    const outputLength = Math.floor(samples.length / ratio);
    const bytes = new Uint8Array(outputLength * 2);
    const view = new DataView(bytes.buffer);

    for (let index = 0; index < outputLength; index++) {
      const sourcePosition = index * ratio;
      const sourceIndex = Math.floor(sourcePosition);
      const fraction = sourcePosition - sourceIndex;
      const first = samples[sourceIndex] || 0;
      const second = samples[Math.min(sourceIndex + 1, samples.length - 1)] || 0;
      const sample = Math.max(-1, Math.min(1, first + (second - first) * fraction));
      view.setInt16(index * 2, sample < 0 ? sample * 32768 : sample * 32767, true);
    }

    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    }
    return btoa(binary);
  }

  function pcm16Base64ToFloat32(base64) {
    if (typeof base64 !== "string" || !base64) return new Float32Array(0);
    const binary = atob(base64);
    const view = new DataView(new ArrayBuffer(binary.length));
    for (let index = 0; index < binary.length; index++) {
      view.setUint8(index, binary.charCodeAt(index));
    }

    const sampleCount = Math.floor(binary.length / 2);
    const samples = new Float32Array(sampleCount);
    for (let index = 0; index < sampleCount; index++) {
      samples[index] = view.getInt16(index * 2, true) / 32768;
    }
    return samples;
  }

  function updateTranscript(current, nextChunk) {
    const chunk = typeof nextChunk === "string" ? nextChunk.trim() : "";
    if (!chunk) return current;
    if (!current) return chunk;
    if (chunk.startsWith(current)) return chunk;
    if (current.endsWith(chunk)) return current;
    return `${current} ${chunk}`;
  }

  function createLiveAudioSession({
    WebSocketImpl = globalThis.WebSocket,
    getUserMedia = (constraints) => navigator.mediaDevices.getUserMedia(constraints),
    AudioContextImpl = globalThis.AudioContext || globalThis.webkitAudioContext,
    onStatus = () => {},
    onError = () => {},
    onTranscript = () => {},
    onTurnComplete = () => {},
    onSpeaking = () => {},
  } = {}) {
    let socket = null;
    let stream = null;
    let audioContext = null;
    let mediaSource = null;
    let processor = null;
    let silentGain = null;
    let activeSources = new Set();
    let nextPlaybackTime = 0;
    let startedAt = 0;
    let sessionTimer = null;
    let active = false;
    let setupComplete = false;
    let currentUserTranscript = "";
    let currentPartnerTranscript = "";

    function setSpeaking(isSpeaking) {
      onSpeaking(Boolean(isSpeaking));
    }

    function stopOutput() {
      for (const source of activeSources) {
        try {
          source.stop();
        } catch {
          // A source can finish between the state check and stop call.
        }
      }
      activeSources.clear();
      nextPlaybackTime = audioContext?.currentTime || 0;
      setSpeaking(false);
    }

    function releaseMicrophone() {
      if (processor) {
        processor.onaudioprocess = null;
        processor.disconnect();
      }
      mediaSource?.disconnect();
      silentGain?.disconnect();
      processor = null;
      mediaSource = null;
      silentGain = null;

      for (const track of stream?.getTracks?.() || []) track.stop();
      stream = null;
    }

    async function closeAudioContext() {
      if (!audioContext) return;
      const context = audioContext;
      audioContext = null;
      try {
        await context.close();
      } catch {
        // Browsers can reject closing a context during page shutdown.
      }
    }

    function finishTurn() {
      const turn = {
        userText: currentUserTranscript.trim(),
        partnerText: currentPartnerTranscript.trim(),
      };
      currentUserTranscript = "";
      currentPartnerTranscript = "";
      onTurnComplete(turn);
    }

    function playAudioChunk(part) {
      const base64 = part?.inlineData?.data;
      if (!base64 || !audioContext || !active) return;
      const samples = pcm16Base64ToFloat32(base64);
      if (!samples.length) return;

      const mimeType = part.inlineData.mimeType || "";
      const rateMatch = mimeType.match(/rate=(\d+)/i);
      const sampleRate = rateMatch ? Number(rateMatch[1]) : DEFAULT_OUTPUT_SAMPLE_RATE;
      const buffer = audioContext.createBuffer(1, samples.length, sampleRate);
      buffer.copyToChannel(samples, 0);
      const source = audioContext.createBufferSource();
      source.buffer = buffer;
      source.connect(audioContext.destination);
      const startAt = Math.max(audioContext.currentTime + 0.04, nextPlaybackTime);
      nextPlaybackTime = startAt + buffer.duration;
      activeSources.add(source);
      source.onended = () => {
        activeSources.delete(source);
        if (active && activeSources.size === 0 && nextPlaybackTime <= audioContext.currentTime + 0.03) {
          setSpeaking(false);
        }
      };
      setSpeaking(true);
      source.start(startAt);
    }

    function handleServerMessage(rawMessage, history) {
      let message;
      try {
        message = JSON.parse(rawMessage);
      } catch {
        onError("Gemini sent an unreadable live-audio response.");
        return;
      }

      if (message.setupComplete) {
        setupComplete = true;
        if (history.length) {
          socket.send(JSON.stringify({
            clientContent: {
              turns: history.map((item) => ({
                role: item.role === "model" ? "model" : "user",
                parts: [{ text: item.text.slice(0, 2000) }],
              })),
              turnComplete: false,
            },
          }));
        }
        startMicrophoneStream();
        return;
      }

      if (message.error) {
        onError("Gemini could not start the live conversation. Check Live API access and usage limits.");
        return;
      }

      const content = message.serverContent;
      if (!content) return;
      if (content.interrupted) stopOutput();

      const inputText = content.inputTranscription?.text;
      if (inputText) {
        currentUserTranscript = updateTranscript(currentUserTranscript, inputText);
        onTranscript({ role: "user", text: currentUserTranscript, partial: true });
      }

      const outputText = content.outputTranscription?.text;
      if (outputText) {
        currentPartnerTranscript = updateTranscript(currentPartnerTranscript, outputText);
        onTranscript({ role: "model", text: currentPartnerTranscript, partial: true });
      }

      const parts = content.modelTurn?.parts || [];
      for (const part of parts) playAudioChunk(part);

      if (content.turnComplete) finishTurn();
    }

    function startMicrophoneStream() {
      if (!active || !setupComplete || !audioContext || !stream || processor) return;
      mediaSource = audioContext.createMediaStreamSource(stream);
      processor = audioContext.createScriptProcessor(FRAME_SIZE, 1, 1);
      silentGain = audioContext.createGain();
      silentGain.gain.value = 0;
      processor.onaudioprocess = (event) => {
        if (!active || !setupComplete || socket?.readyState !== WebSocketImpl.OPEN) return;
        try {
          const data = floatToPcm16Base64(
            event.inputBuffer.getChannelData(0),
            audioContext.sampleRate,
          );
          socket.send(JSON.stringify({
            realtimeInput: {
              audio: {
                data,
                mimeType: `audio/pcm;rate=${INPUT_SAMPLE_RATE}`,
              },
            },
          }));
        } catch {
          onError("Microphone audio could not be sent. Stop and start the live session again.");
        }
      };
      mediaSource.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(audioContext.destination);
      onStatus("Live—speak naturally. Your voice is being streamed to Google.");
    }

    async function start({ token, model, config, history = [] }) {
      if (active) throw new Error("A live conversation is already running.");
      if (!token || !model || !config) throw new TypeError("Live session details are missing.");
      if (typeof WebSocketImpl !== "function" || typeof AudioContextImpl !== "function") {
        throw new Error("Live audio is not supported in this browser. You can continue with text chat.");
      }

      active = true;
      currentUserTranscript = "";
      currentPartnerTranscript = "";
      onStatus("Requesting microphone permission…");

      try {
        stream = await getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        if (!active) {
          releaseMicrophone();
          return;
        }

        audioContext = new AudioContextImpl();
        await audioContext.resume();
        const socketUrl = `${LIVE_SOCKET_URL}?access_token=${encodeURIComponent(token)}`;
        socket = new WebSocketImpl(socketUrl);
        socket.onopen = () => {
          if (!active) return;
          onStatus("Connecting to Gemini Live…");
          socket.send(JSON.stringify({ setup: { model, ...config } }));
        };
        socket.onmessage = (event) => handleServerMessage(event.data, history);
        socket.onerror = () => {
          if (active) onError("Could not connect to Gemini Live. Check your internet connection and API access.");
        };
        socket.onclose = (event) => {
          if (!active) return;
          if (event.code !== 1000) {
            onError("The live connection ended unexpectedly. Start a new session and try again.");
          }
          void stop({ notify: false });
        };

        startedAt = Date.now();
        sessionTimer = setTimeout(() => {
          onStatus("This live session reached its 15-minute limit.");
          void stop();
        }, MAX_SESSION_MS);
      } catch (error) {
        await stop({ notify: false });
        if (error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError") {
          throw new Error("Microphone permission is required for live practice. Allow access or use text chat.");
        }
        throw error;
      }
    }

    async function stop({ notify = true } = {}) {
      const wasActive = active;
      active = false;
      setupComplete = false;
      if (sessionTimer) clearTimeout(sessionTimer);
      sessionTimer = null;

      if (socket?.readyState === WebSocketImpl.OPEN) {
        try {
          socket.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
        } catch {
          // Closing the connection also ends the audio stream.
        }
      }
      if (socket && socket.readyState < WebSocketImpl.CLOSING) {
        try {
          socket.close(1000, "User stopped live practice");
        } catch {
          // The connection may already be closing.
        }
      }
      socket = null;
      releaseMicrophone();
      stopOutput();
      await closeAudioContext();

      if (notify && wasActive) onStatus("Live conversation stopped. You can continue by text or start another session.");
    }

    return {
      start,
      stop,
      isActive: () => active,
      startedAt: () => startedAt,
    };
  }

  return {
    createLiveAudioSession,
    floatToPcm16Base64,
    pcm16Base64ToFloat32,
    updateTranscript,
  };
});
