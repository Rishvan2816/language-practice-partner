(function (root, factory) {
  const settings = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = settings;
  } else {
    root.PartnerSettings = settings;
  }
})(globalThis, function () {
  "use strict";

  const SUPPORTED_LANGUAGES = Object.freeze(["Tagalog", "English", "Japanese", "Korean"]);
  const SPEECH_LOCALES = Object.freeze({
    Tagalog: "fil-PH",
    English: "en-US",
    Japanese: "ja-JP",
    Korean: "ko-KR",
  });
  const PARTNERS = Object.freeze({
    sunny: Object.freeze({
      label: "Sunny",
      src: "/avatars/sunny.svg",
      speakingSrc: "/avatars/sunny-speaking.svg",
      persona:
        "Sunny is warmly upbeat and celebrates small wins, using friendly encouragement without being overly enthusiastic.",
      rate: 1.02,
      pitch: 1.08,
    }),
    moss: Object.freeze({
      label: "Moss",
      src: "/avatars/moss.svg",
      speakingSrc: "/avatars/moss-speaking.svg",
      persona:
        "Moss is thoughtful and unhurried, responding with gentle curiosity and calm, grounded language.",
      rate: 0.9,
      pitch: 0.92,
    }),
    coco: Object.freeze({
      label: "Coco",
      src: "/avatars/coco.svg",
      speakingSrc: "/avatars/coco-speaking.svg",
      persona:
        "Coco is curious and playful, adding light wit when it fits and asking lively, genuine questions.",
      rate: 1.08,
      pitch: 1.18,
    }),
    sky: Object.freeze({
      label: "Sky",
      src: "/avatars/sky.svg",
      speakingSrc: "/avatars/sky-speaking.svg",
      persona:
        "Sky is calm and imaginative, making gentle observations and leaving room for reflective answers.",
      rate: 0.96,
      pitch: 1.02,
    }),
  });

  return { PARTNERS, SPEECH_LOCALES, SUPPORTED_LANGUAGES };
});
