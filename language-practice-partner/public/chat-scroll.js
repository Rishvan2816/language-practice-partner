(function (root, factory) {
  const chatScroll = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = chatScroll;
  } else {
    root.ChatScroll = chatScroll;
  }
})(globalThis, function () {
  "use strict";

  const FOLLOW_THRESHOLD = 72;

  function shouldFollow(element, threshold = FOLLOW_THRESHOLD) {
    if (!element) return false;
    const distanceFromBottom = element.scrollHeight - element.scrollTop - element.clientHeight;
    return distanceFromBottom <= threshold;
  }

  function scrollToLatest(element) {
    if (element) element.scrollTop = element.scrollHeight;
  }

  return { FOLLOW_THRESHOLD, scrollToLatest, shouldFollow };
});
