# Language Practice Partner

A small, installable Progressive Web App (PWA) for practicing conversations in another language. Gemini creates the partner's replies and checks the learner's latest message for useful corrections. The API key stays in the Node.js server and is never sent to the browser.

## What is included

- A responsive chat screen with language, level, and topic choices.
- Gemini-powered replies, corrections, and short grammar explanations.
- Multiple dated conversations saved only in the browser's local storage; select an earlier chat to continue it.
- A PWA manifest and service worker that cache the app shell for offline viewing.
- A small Node.js backend with input checks and a basic per-minute request limit.
- A sample environment file and automated tests.

Sending a new message requires internet access and a valid Gemini API key. Offline mode loads the app shell; it does not generate AI replies offline. This project does not create accounts or send conversation history to a database. The current conversation is sent to Google's Gemini API so it can answer. Do not enter passwords, private details, or other sensitive information.

## Windows 11 setup

### 1. Install Node.js

1. Open [https://nodejs.org/](https://nodejs.org/).
2. Download and install the current **LTS** version (Node.js 20 or newer).
3. Close and reopen PowerShell, then check:

   ```powershell
   node --version
   npm --version
   ```

### 2. Unzip the project

1. Right-click `Language-Practice-Partner.zip` and choose **Extract All…**.
2. Open PowerShell in the extracted `language-practice-partner` folder. In File Explorer, open that folder, click the address bar, type `powershell`, and press Enter.
3. Check that the folder contains `server.js`, `package.json`, and `public`.

### 3. Create a Gemini API key

1. Sign in to Google AI Studio and create an API key: [https://aistudio.google.com/api-keys](https://aistudio.google.com/api-keys).
2. Keep the key private. Do not paste it into a website, `public` folder, screenshot, presentation, or GitHub repository.
3. Check Google's current API terms and usage limits before using the key.

Official API documentation: [Gemini API: generate content](https://ai.google.dev/api/rest/v1/models/generateContent) and [Gemini API quickstart](https://ai.google.dev/gemini-api/docs/quickstart).

### 4. Add your key privately

In PowerShell, run:

```powershell
Copy-Item .env.example .env
notepad .env
```

Replace `replace_with_your_key` with your key, save, and close Notepad. The line should look like this (with your own key):

```text
GEMINI_API_KEY=your_key_goes_here
PORT=5000
```

Do not add quotation marks around the key. The `.env` file is ignored by Git.

### 5. Start the app

In the same PowerShell window:

```powershell
npm start
```

Open [http://localhost:5000](http://localhost:5000) in Chrome or Edge. Choose a language, skill level, and topic, then send a short message. Keep the PowerShell window open while using the app. To stop the server, press **Ctrl+C**.

### 6. Run the included checks

Open a second PowerShell window in the project folder and run:

```powershell
npm test
```

The checks cover the backend status, key-not-configured message, input validation, and serving the app shell. A live Gemini response also requires your own valid key and an internet connection.

## Install the PWA

Run the app at `http://localhost:5000` and open it in Chrome or Edge. The browser may show an install icon in the address bar, or you can open the browser menu and choose **Install app**. Browsers may require HTTPS for installation on a hosted website; localhost is treated as a secure development address.

## Project structure

```text
language-practice-partner/
  public/
    app.js                 Browser interactions and local history
    conversation-store.js  Local conversation collection and legacy migration
    icon-192.png           Install icon (192 x 192)
    icon-512.png           Install icon (512 x 512)
    icon.svg               App icon
    index.html             Main screen
    manifest.webmanifest   PWA name, colors, and install settings
    styles.css             Responsive page styles
    sw.js                  Offline app-shell cache
  test/
    conversation-store.test.js Local history and migration tests
    server.test.js         Node.js built-in tests
  .env.example             Safe example; contains no real key
  package.json             Start and test commands
  server.js                Static web server and Gemini API proxy
```

No package installation is needed: the backend uses Node.js built-in modules and `fetch`.

## Hosting and submission checklist

The assignment PDF also asks for a presentation, a working HTTPS website link, and a GitHub repository link. Those are separate from this source ZIP and still need to be prepared by your group.

- **GitHub:** Create a private or public repository, upload the project source, and verify `.env` is not included. Only `.env.example` should be committed.
- **Hosting:** Choose a Node.js host that supports environment variables and HTTPS. Set its start command to `npm start`, set `GEMINI_API_KEY` in the host's private environment-variable settings, and do not upload `.env`. Confirm the hosted site can call Gemini before sharing the URL.
- **Public API safety:** The included request limit is a small in-memory safeguard for a class demo, not production abuse protection. Before leaving a public service running, add stronger rate limits and usage monitoring, and restrict or disable it when not in use.
- **Presentation:** Explain the problem, intended users, core features, PWA/offline behavior, tech stack, Gemini API flow, key security, and a short live demonstration.

## Troubleshooting

- **`node` or `npm` is not recognized:** Reinstall Node.js LTS, then close and reopen PowerShell.
- **The page opens but says Gemini is not set up:** Make sure `.env` is in the same folder as `server.js`, the key is on the `GEMINI_API_KEY=` line, and you restarted `npm start`.
- **Gemini reports a key or quota problem:** Check that the key is active, that the Gemini API is available to its Google project, and that the project has not reached its current usage limits.
- **The app opens but will not send:** Check internet access and keep the backend's PowerShell window running.
- **Port 5000 is already in use:** Change `PORT=5000` in `.env` to `PORT=5001`, restart the server, and open `http://localhost:5001`.

## Privacy and responsible use

Chat text is kept in this browser's local storage and sent to Gemini when a message is submitted. Clear a session with **New session** in the app, or clear the browser's site data to remove saved history. Review AI corrections before treating them as authoritative; language can vary by region and context.
