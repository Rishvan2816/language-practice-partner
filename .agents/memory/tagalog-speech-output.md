---
name: Tagalog speech output
description: The no-billing voice approach for Tagalog playback in this project.
---

Prefer a Filipino/Tagalog voice already exposed by the learner's browser or device, matching `fil` or `tl` voice tags. If none is available, explain that the browser default may sound different instead of choosing an unrelated language voice.

Do not assume Google Cloud Text-to-Speech is free to use without billing: its free monthly character allowance still requires billing to be enabled. Ask the user before connecting a cloud TTS provider or adding billing-dependent credentials.

**Why:** The user asked for a free Filipino/Tagalog voice, and avoiding surprise charges is part of that request.

**How to apply:** Keep local voice detection as the no-cost default; clearly explain the tradeoff before adding a hosted voice API.
