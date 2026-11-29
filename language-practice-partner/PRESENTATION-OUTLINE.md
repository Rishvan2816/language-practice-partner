# Short presentation outline

Use these notes to prepare your group's presentation. Add your members' names and screenshots from your own working demo.

1. **Project title and team** — Language Practice Partner; introduce the group.
2. **Problem and users** — Language learners need a low-pressure way to practice short conversations and understand mistakes.
3. **Main features** — Select a target language, level, and scenario; chat with Gemini; review a correction and grammar explanation.
4. **Technology** — HTML, CSS, JavaScript, Node.js, Gemini API, Web App Manifest, Service Worker, browser local storage.
5. **How the AI request works** — Browser sends the message to the Node server; server adds the practice instructions and privately calls Gemini; server returns a reply and learning feedback.
6. **PWA and privacy** — Responsive layout, install prompt, cached app shell for offline viewing; the API key stays server-side; chat history stays in the user's browser, while submitted text is sent to Gemini.
7. **Live demo and limitations** — Show one conversation with a correction, then show offline app-shell behavior. Be clear that new AI replies require internet and the configured Gemini API.
