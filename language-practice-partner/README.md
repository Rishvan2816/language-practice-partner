# Language Practice Partner

A small, installable Progressive Web App (PWA) for practicing conversations in another language. Gemini creates the partner's replies and checks the learner's latest message for useful corrections. The API key stays in the Node.js server and is never sent to the browser.

## What is included

- A responsive chat screen focused on Tagalog, English, Japanese, and Korean, with level, topic, and practice activity choices.
- Four activities in every practice language: easy greetings, partner practice, language quizzes, and self-introductions.
- A separate reply-language setting that defaults to English, with optional Japanese and Korean replies. Tagalog and Taglish replies are not offered because no suitable free voice is available on the target device.
- Japanese and Korean practice replies shown in Latin-letter romanization, with a one-by-one vocabulary breakdown and a hidden native-script phrase for matching device speech.
- Multiple dated conversations saved in the browser and, after sign-in, synced to a private Supabase account.
- Email sign-in, private per-learner conversations, and practice progress protected by database row-level security.
- Shared practice activity instructions and quiz starters loaded from PostgreSQL.
- Push-to-talk speech input that sends when you stop speaking and automatically reads the AI reply.
- Four illustrated partners with distinct personalities and simple speaking animations.
- Speech recognition and spoken explanations follow the selected reply language. Japanese and Korean practice phrases use the matching device voice when available, followed by explanations in the selected reply voice. Tagalog remains available as a text-first practice language.
- A PWA manifest and service worker that cache the app shell for offline viewing.
- A small Node.js backend with input checks and a basic per-minute request limit.
- Supabase database setup SQL, free-tier Netlify/Render deployment configuration, a sample environment file, and automated tests.

Sending a new message requires internet access and a valid Gemini API key. Offline mode loads the app shell; it does not generate AI replies offline. Sign in to sync conversations and progress to your Supabase account. Supabase stores the account email and hashed password; the app does not store passwords. Your conversation text is sent to Google's Gemini API when you request a reply. Do not enter private details or sensitive information.

Voice features depend on browser support and voices installed on the device. Microphone capture starts only after the learner presses **Start listening**. Press **Stop & send** to submit the recognized words; replies to spoken messages are read aloud automatically. The app saves recognized text, not microphone recordings. The browser's speech service may process audio according to its own terms.

The practice language is the language being learned; **Partner replies in** controls explanations and speech input, and starts at English. For Japanese or Korean practice, visible text uses Latin-letter romanization, while the practice phrase is spoken with the matching device voice when available; explanations use the selected reply voice. Tagalog remains text-first. No hosted text-to-speech service or billing-dependent voice API is connected.

## Windows 11 setup

### 1. Install Node.js

1. Open [https://nodejs.org/](https://nodejs.org/).
2. Download and install the current **LTS** version (Node.js 20 or newer).
3. Close and reopen PowerShell, then check Node and npm:

   ```powershell
   node --version
   npm.cmd --version
   ```

PowerShell may block the `npm.ps1` script on some computers. Use `npm.cmd` for the commands below; do not change PowerShell's script policy just to run this project.

### 2. Unzip the project

1. Right-click `Language-Practice-Partner-latest.zip` and choose **Extract All…**.
2. Open PowerShell in the extracted `language-practice-partner` folder. In File Explorer, open that folder, click the address bar, type `powershell`, and press Enter.
3. Check that the folder contains `server.js`, `package.json`, and `public`.

### 3. Create a Gemini API key

1. Sign in to Google AI Studio and create an API key: [https://aistudio.google.com/api-keys](https://aistudio.google.com/api-keys).
2. Keep the key private. Do not paste it into a website, `public` folder, screenshot, presentation, or GitHub repository.
3. Check Google's current API terms and usage limits before using the key.

Official API documentation: [Gemini API: generate content](https://ai.google.dev/api/rest/v1/models/generateContent) and [Gemini API quickstart](https://ai.google.dev/gemini-api/docs/quickstart).

### Optional Supabase cloud sync

1. Create a free Supabase project at [supabase.com](https://supabase.com/).
2. In the Supabase Dashboard, open **SQL Editor**, create a query, paste the contents of `supabase/schema.sql`, and run it. This creates shared lesson rows and learner-owned conversation/progress tables with row-level security.
3. In **Project Settings → API Keys**, copy the Project URL and the **publishable** key (`sb_publishable_…`). The app also supports the older anon key. Never use a secret or `service_role` key in this app.
4. In **Authentication → URL Configuration**, set the site URL to your local app while testing (`http://localhost:5000`) and add it to the allowed redirect URLs.
5. Email sign-up may require confirmation. Supabase handles passwords; the app never stores them. Confirm that the project allows email/password sign-in.

If these settings are not present, the app still works with device-only history; private account sync and database-backed practice starters remain unavailable.
After signing in, older device-only chats are not uploaded automatically. Use **Import device chats** in the account panel to copy them to the signed-in account.

### 4. Add your key privately

In PowerShell, run:

```powershell
Copy-Item .env.example .env
notepad .env
```

Replace `replace_with_your_key` with your key, save, and close Notepad. The line should look like this (with your own key):

```text
GEMINI_API_KEY=your_key_goes_here
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_PUBLISHABLE_KEY=your_publishable_key
SESSION_SECRET=your_long_random_secret
PORT=5000
```

Also replace the Supabase placeholders if you want cloud sync. Generate a local session secret with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Do not add quotation marks around values. Keep `.env` private; it is ignored by Git.

### 5. Start the app

In the same PowerShell window:

```powershell
npm.cmd start
```

Open [http://localhost:5000](http://localhost:5000) in Chrome or Edge. Choose a language, skill level, and topic, then send a short message. Keep the PowerShell window open while using the app. To stop the server, press **Ctrl+C**.

### 6. Run the included checks

Open a second PowerShell window in the project folder and run:

```powershell
npm.cmd test
```

The checks cover saved conversation migration, the supported languages, partner personalities, voice preferences, speaking animations, reduced-motion behavior, word boundaries, server validation, and app assets. A Gemini response requires your own valid key and an internet connection.

## Update an existing Windows installation

The updated ZIP does not contain `.env`, so extracting it over the existing project folder will not replace your Gemini key. Conversation history and voice/avatar preferences are stored in your browser, not in the project folder.

1. In the PowerShell window running the old version, press **Ctrl+C**.
2. Open PowerShell in the existing `language-practice-partner` folder and make a private backup of your key file:

   ```powershell
   Copy-Item .env "$env:USERPROFILE\Documents\language-practice-partner.env.backup"
   ```

   Keep this backup private. Do not upload or send it to anyone.
3. Download the new `Language-Practice-Partner-latest.zip`. In File Explorer, right-click it and choose **Extract All…**. Choose the folder that contains your existing `language-practice-partner` folder as the destination—**not the project folder itself**.
4. If Windows asks what to do with files that already exist, choose **Replace the files in the destination**. This updates the app files while leaving `.env` in place. Do not delete the old folder first.
5. Open PowerShell in the updated `language-practice-partner` folder and start the app:

   ```powershell
   npm.cmd start
   ```

6. In the same browser you used before, open or refresh [http://localhost:5000](http://localhost:5000). Keep using the same browser and address so your saved conversations remain available.
7. Optional: run the checks:

   ```powershell
   npm.cmd test
   ```

If `.env` is missing afterward, stop the app and copy your private backup back into the project folder as `.env`. Do not paste the key into chat.

## Install the PWA

Run the app at `http://localhost:5000` and open it in Chrome or Edge. The browser may show an install icon in the address bar, or you can open the browser menu and choose **Install app**. Browsers may require HTTPS for installation on a hosted website; localhost is treated as a secure development address.

## Project structure

```text
language-practice-partner/
  netlify/
    functions/api-proxy.mjs Same-origin proxy from Netlify to Render
  public/
    app.js                 Browser interactions, account sync, history, and voice features
    avatars/               Four original partner illustrations
    cloud-store.js         Same-origin account and cloud data requests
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
  netlify.toml             Static frontend and API proxy configuration
  package.json             Start and test commands
  render.yaml              Render Node.js service configuration
  server.js                Static web server and Gemini API proxy
  supabase/schema.sql      Shared content, private data, RLS policies, and seed rows
```

No package installation is needed: the backend uses Node.js built-in modules and `fetch`.

## Hosting and submission checklist

The assignment PDF also asks for a presentation, a working HTTPS website link, and a GitHub repository link.

- **Supabase:** Create a free project, run `supabase/schema.sql`, and copy the Project URL and publishable key. Never use a secret or `service_role` key in this application. The free plan has a 500 MB database and projects may pause after a week of inactivity; check current [Supabase limits](https://supabase.com/pricing).
- **GitHub:** Create a repository containing the app files, upload the project source, and verify `.env` is not included. Only `.env.example` should be committed.
- **Render backend:** Connect the repository and create a web service using `render.yaml`. Set `GEMINI_API_KEY`, `SUPABASE_URL`, and `SUPABASE_PUBLISHABLE_KEY` in Render's private environment settings. `SESSION_SECRET` is generated by the blueprint. Never upload `.env`. Free Render services sleep after inactivity, so allow time for the first request to wake up; review [Render's free service limits](https://render.com/docs/free).
- **Netlify frontend:** Connect the same repository and publish the `public` directory using `netlify.toml`. In the Netlify site environment settings, set `RENDER_API_URL` to the Render service's HTTPS origin (for example, the service URL without a path). The Netlify function forwards `/api/*` to Render while keeping browser requests same-origin.
- **Supabase redirects:** After Netlify creates the site, set its HTTPS URL as Supabase's Site URL and add it to the allowed redirect URLs so confirmation emails return to the deployed app.
- **Verify:** Wait for Render to become ready, then test account creation, confirmation/sign-in, chat sync, progress, Gemini responses, and PWA installation over HTTPS before sharing the links.
- **Free-tier note:** Netlify's Free plan currently has 300 monthly credits. Supabase projects may pause after inactivity and Render free services spin down; these plans suit a small class demo but are not guaranteed always-on hosting.
- **Public API safety:** The included request limit is a small in-memory safeguard for a class demo, not production abuse protection. Before leaving a public service running, add stronger rate limits and usage monitoring, and restrict or disable it when not in use.
- **Presentation:** Explain the problem, intended users, core features, PWA/offline behavior, tech stack, Gemini API flow, key security, and a short live demonstration.

## Troubleshooting

- **`node` is not recognized:** Reinstall Node.js LTS, then close and reopen PowerShell. In PowerShell use `npm.cmd`, not `npm`.
- **The page opens but says Gemini is not set up:** Make sure `.env` is in the same folder as `server.js`, the key is on the `GEMINI_API_KEY=` line, and you restarted `npm start`.
- **Gemini reports a key or quota problem:** Check that the key is active, that the Gemini API is available to its Google project, and that the project has not reached its current usage limits.
- **The app opens but will not send:** Check internet access and keep the backend's PowerShell window running.
- **Port 5000 is already in use:** Change `PORT=5000` in `.env` to `PORT=5001`, restart the server, and open `http://localhost:5001`.

## Privacy and responsible use

Chat text and dated sessions are kept in this browser's local storage. After you sign in, your conversations and practice progress are also synced to your private Supabase account, protected by row-level security. Signing out switches back to this device's local history; it does not delete your cloud records. Email and password sign-in is handled by Supabase. Voice/avatar choices stay on this device. The app does not save microphone recordings; browser speech recognition may process audio according to the browser provider's terms. Review AI corrections before treating them as authoritative; language can vary by region and context.
