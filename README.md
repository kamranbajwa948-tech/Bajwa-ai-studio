# Bajwa AI Studio

Full-stack AI video & multi-voice voiceover studio with **PWA install support**, **Docker/Render/Railway cloud deployment**, a **Capacitor Android APK wrapper**, and **automatic offline mock fallback** when API keys are not configured.

## Local Quick Start

Requires **Node.js 18+** and **FFmpeg / ffprobe**.

```bash
npm install
npm start
```

Open `http://localhost:3000`.

## Providers Supported (configure in **API Keys** modal or via environment variables)

| Capability | Providers | Env Vars (optional cloud alternative to `data/config.json`) |
| --- | --- | --- |
| Scripting & Speaker Assignment | OpenAI (`gpt-4o-mini`) · Gemini (`gemini-2.5-flash`) · Local Mock | `OPENAI_API_KEY`, `GEMINI_API_KEY` |
| Multi-Voice TTS (UR / Roman UR / EN) | ElevenLabs (`eleven_multilingual_v2`) · OpenAI TTS · Mock FFmpeg MP3 | `ELEVENLABS_API_KEY`, `OPENAI_API_KEY` |
| Text/Image → Video | Runway (`gen4_turbo`) · Kling (`kling-v1-6`) · Replicate · FFmpeg Ken Burns | `RUNWAY_API_KEY`, `KLING_API_KEY`, `REPLICATE_API_TOKEN` |

API keys saved in the UI are written server-side to `data/config.json` (mode `0600`), blocked from HTTP access (`/data/*` returns `404`), git-ignored, docker-ignored, and returned masked to the browser. Environment variable keys are read at runtime and are **not** written back into `data/config.json`.

---

## Live HTTPS Deployment (Web + Installable PWA)

### Option A: Render (Blueprint / Docker)
Includes `render.yaml` and `Dockerfile` (Node 20 + FFmpeg + DejaVu fonts + `/api/health` healthcheck).

```bash
git init && git add . && git commit -m "Bajwa AI Studio cloud & PWA ready"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/bajwa-ai-studio.git
git push -u origin main
```
1. Go to **Render Dashboard → New → Blueprint** and select your repo (reads `render.yaml`).
2. Render builds the Docker image, attaches the persistent disk (`/var/data`), and gives you a live HTTPS URL:
   `https://bajwa-ai-studio.onrender.com`
3. Open that URL on mobile or desktop → tap **Install** (Chrome/Edge) or **Share → Add to Home Screen** (iOS Safari) to install the PWA.

*(Note: Free Render web services don't include persistent disks; remove the `disk:` block in `render.yaml` to try the free tier, or keep `starter` so uploaded images, MP3s, exports, and `config.json` persist across deploys.)*

### Option B: Railway (CLI / Docker)
Includes `railway.json` configured for `DOCKERFILE`.

```bash
npm i -g @railway/cli
railway login
railway init
railway up
railway domain
```
Add a Railway Volume mounted at `/var/data` and set:
```
DATA_DIR=/var/data/config
UPLOADS_DIR=/var/data/uploads
MEDIA_DIR=/var/data/media
```
Then optionally add your provider env vars in Railway's **Variables** tab.

---

## Android APK Build (Capacitor)

See full guide & signing steps in [`mobile/ANDROID_SETUP.md`](mobile/ANDROID_SETUP.md).

Quick commands after updating `"url"` in `mobile/capacitor.config.json` to your live HTTPS URL:
```bash
cd mobile
npm install
npx cap add android
npx cap sync android
cd android && ./gradlew assembleDebug
```
Debug APK output: `mobile/android/app/build/outputs/apk/debug/app-debug.apk`.
