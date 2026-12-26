const express = require("express");
const fs = require("fs");
const path = require("path");
const multer = require("multer");
const {
  ROOT_DIR,
  UPLOADS_DIR,
  MEDIA_DIR,
  AUDIO_DIR,
  VIDEO_DIR,
  EXPORTS_DIR,
  ensureDirs,
  loadConfig,
  saveConfig,
  getMaskedConfig,
  loadProjects,
  getProject,
  upsertProject,
  deleteProject,
  loadVoiceLibrary,
  saveVoiceLibrary,
  resetAllData,
  uuidv4
} = require("./lib/storage");
const {
  stitchAudioLines,
  computeWaveformPeaks,
  mergeFinalVideo,
  probeDuration
} = require("./lib/ffmpeg");
const { planScript, pickVoicePreset } = require("./lib/providers/script");
const { synthesizeLineAudio, fetchElevenLabsVoices } = require("./lib/providers/tts");
const { generateVideoClip } = require("./lib/providers/video");

ensureDirs();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set("trust proxy", 1);
app.use(express.json({ limit: "15mb" }));

// Explicitly block direct HTTP access to server-side config/data files
app.use("/data", (_req, res) => res.status(404).json({ error: "Not found" }));

// Proper headers for PWA manifest & service worker updates
app.get("/manifest.json", (_req, res) => {
  res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
  res.sendFile(path.join(ROOT_DIR, "public", "manifest.json"));
});
app.get("/sw.js", (_req, res) => {
  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  res.sendFile(path.join(ROOT_DIR, "public", "sw.js"));
});

// Safe static media mounts
app.use("/uploads", express.static(UPLOADS_DIR));
app.use("/media", express.static(MEDIA_DIR));
app.use(express.static(path.join(ROOT_DIR, "public")));

// Multer config for image uploads (Upload Img 1 / Img 2)
const uploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const extRaw = path.extname(file.originalname || "").toLowerCase();
    const safeExt = [".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(extRaw) ? extRaw : ".png";
    cb(null, `img_${Date.now()}_${uuidv4().slice(0, 8)}${safeExt}`);
  }
});

const uploadMiddleware = multer({
  storage: uploadStorage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype || !file.mimetype.startsWith("image/")) {
      return cb(new Error("Only image files (PNG, JPG, WebP, GIF) are supported."));
    }
    cb(null, true);
  }
});

function resolveLocalUrl(urlPath, baseDir) {
  if (!urlPath || typeof urlPath !== "string") return null;
  const cleanName = path.basename(urlPath);
  const full = path.resolve(baseDir, cleanName);
  if (!full.startsWith(path.resolve(baseDir))) return null;
  return fs.existsSync(full) ? full : null;
}

function resolveUploadPath(imgMeta) {
  if (!imgMeta?.url) return null;
  return resolveLocalUrl(imgMeta.url, UPLOADS_DIR);
}

function resolveAudioPath(urlPath) {
  if (!urlPath) return null;
  const rel = urlPath.replace(/^\/media\/audio\//, "");
  const cleanName = path.basename(rel);
  const full = path.resolve(AUDIO_DIR, cleanName);
  if (!full.startsWith(path.resolve(AUDIO_DIR))) return null;
  return fs.existsSync(full) ? full : null;
}

function resolveVideoPath(urlPath) {
  if (!urlPath) return null;
  const rel = urlPath.replace(/^\/media\/video\//, "");
  const cleanName = path.basename(rel);
  const full = path.resolve(VIDEO_DIR, cleanName);
  if (!full.startsWith(path.resolve(VIDEO_DIR))) return null;
  return fs.existsSync(full) ? full : null;
}

function getActiveModeSummary(cfg) {
  const keys = cfg.apiKeys || {};
  const activeProviders = [];
  if (keys.openai) activeProviders.push("OpenAI");
  if (keys.gemini) activeProviders.push("Gemini");
  if (keys.elevenlabs) activeProviders.push("ElevenLabs");
  if (keys.runway) activeProviders.push("Runway");
  if (keys.kling) activeProviders.push("Kling");
  if (keys.replicate) activeProviders.push("Replicate");
  return {
    isLive: activeProviders.length > 0,
    activeProviders
  };
}

function buildClipsFromLines(lines, totalDuration) {
  if (!lines || lines.length === 0) return [];
  let cursor = 0;
  return lines.map((line, idx) => {
    const dur = Number((line.duration || line.durationEst || totalDuration / lines.length).toFixed(2));
    const clip = {
      id: `c-${line.id}`,
      lineId: line.id,
      title: `${line.speaker} (Scene ${idx + 1})`,
      start: Number(cursor.toFixed(2)),
      dur: Math.max(1.2, dur),
      visualPrompt: line.visualPrompt || line.text,
      caption: line.text,
      videoUrl: null,
      status: "pending",
      source: "local"
    };
    cursor += clip.dur;
    return clip;
  });
}

function syncClipTimings(project) {
  let cursor = 0;
  for (const clip of project.clips || []) {
    clip.start = Number(cursor.toFixed(2));
    clip.dur = Math.max(1.0, Number(clip.dur) || 3.0);
    cursor += clip.dur;
  }
  project.duration = Number(Math.max(1, cursor).toFixed(1));
}

function findVoicePreset(lib, id, gender = "male") {
  return lib.voices.find(v => v.id === id)
    || lib.voices.find(v => v.gender === gender)
    || lib.voices[0];
}

/* ---------------------------------------------------------
   HEALTH & CONFIG ROUTES
--------------------------------------------------------- */
app.get("/api/health", async (_req, res) => {
  const cfg = loadConfig();
  const mode = getActiveModeSummary(cfg);
  res.json({
    ok: true,
    studio: "Bajwa AI Studio",
    mode,
    ffmpeg: true
  });
});

app.get("/api/config", (_req, res) => {
  const masked = getMaskedConfig();
  const mode = getActiveModeSummary(loadConfig());
  res.json({ ...masked, mode });
});

app.put("/api/config", (req, res) => {
  const cfg = loadConfig({ includeEnv: false });
  const body = req.body || {};

  if (body.apiKeys && typeof body.apiKeys === "object") {
    for (const keyName of ["openai", "gemini", "elevenlabs", "runway", "kling", "replicate"]) {
      const incoming = body.apiKeys[keyName];
      if (incoming === null) {
        cfg.apiKeys[keyName] = "";
      } else if (typeof incoming === "string" && incoming.trim().length > 0 && !incoming.includes("•••")) {
        cfg.apiKeys[keyName] = incoming.trim();
      }
    }
  }

  if (body.clearKeys === true) {
    for (const keyName of Object.keys(cfg.apiKeys)) cfg.apiKeys[keyName] = "";
  }

  if (body.providerPrefs && typeof body.providerPrefs === "object") {
    cfg.providerPrefs = { ...cfg.providerPrefs, ...body.providerPrefs };
  }

  if (body.settings && typeof body.settings === "object") {
    cfg.settings = { ...cfg.settings, ...body.settings };
  }

  saveConfig(cfg);
  res.json({ ...getMaskedConfig(), mode: getActiveModeSummary(loadConfig()) });
});

app.post("/api/config/test/:provider", async (req, res) => {
  const provider = req.params.provider;
  const cfg = loadConfig();
  const supplied = req.body?.apiKey && !String(req.body.apiKey).includes("•••") ? String(req.body.apiKey).trim() : "";
  const apiKey = supplied || cfg.apiKeys[provider];

  if (!apiKey) {
    return res.status(400).json({ ok: false, message: `No ${provider} API key provided.` });
  }

  try {
    if (provider === "openai") {
      const r = await fetch("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${apiKey}` } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return res.json({ ok: true, message: "OpenAI key verified successfully." });
    }
    if (provider === "gemini") {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return res.json({ ok: true, message: "Gemini key verified successfully." });
    }
    if (provider === "elevenlabs") {
      const r = await fetch("https://api.elevenlabs.io/v1/user", { headers: { "xi-api-key": apiKey } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = await r.json();
      const rem = d?.subscription ? `${(d.subscription.character_limit - d.subscription.character_count).toLocaleString()} chars left` : "connected";
      return res.json({ ok: true, message: `ElevenLabs connected (${rem}).` });
    }
    if (provider === "runway") {
      const r = await fetch("https://api.dev.runwayml.com/v1/organization", {
        headers: { Authorization: `Bearer ${apiKey}`, "X-Runway-Version": "2024-11-06" }
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return res.json({ ok: true, message: "Runway API key verified." });
    }
    if (provider === "replicate") {
      const r = await fetch("https://api.replicate.com/v1/account", { headers: { Authorization: `Bearer ${apiKey}` } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return res.json({ ok: true, message: "Replicate token verified." });
    }
    if (provider === "kling") {
      const looksValid = apiKey.length >= 16;
      return res.json({
        ok: looksValid,
        message: looksValid
          ? apiKey.includes(":")
            ? "Kling AccessKey:SecretKey format valid (JWT signing enabled)."
            : "Kling Bearer key format saved."
          : "Kling key looks too short."
      });
    }
    return res.status(400).json({ ok: false, message: "Unknown provider." });
  } catch (err) {
    return res.status(400).json({ ok: false, message: `Verification failed: ${err.message}` });
  }
});

/* ---------------------------------------------------------
   VOICE LIBRARY & SPEAKER MAPPING PRESETS
--------------------------------------------------------- */
app.get("/api/voices", (_req, res) => {
  res.json(loadVoiceLibrary());
});

app.post("/api/voices", (req, res) => {
  const lib = loadVoiceLibrary();
  const b = req.body || {};
  if (!b.name || !b.voiceId) {
    return res.status(400).json({ error: "Voice name and Voice ID are required." });
  }
  const newVoice = {
    id: `custom-${uuidv4().slice(0, 8)}`,
    name: String(b.name).trim(),
    provider: ["elevenlabs", "openai", "mock"].includes(b.provider) ? b.provider : "elevenlabs",
    voiceId: String(b.voiceId).trim(),
    gender: b.gender === "female" ? "female" : "male",
    tone: String(b.tone || "warm").trim().toLowerCase(),
    languages: Array.isArray(b.languages) && b.languages.length ? b.languages : ["UR", "Roman UR", "EN"],
    roleTag: String(b.roleTag || "Custom").trim(),
    pitchHz: Number(b.pitchHz) || (b.gender === "female" ? 315 : 195),
    isDefault: false
  };
  lib.voices.unshift(newVoice);
  saveVoiceLibrary(lib);
  res.status(201).json(newVoice);
});

app.delete("/api/voices/:id", (req, res) => {
  const lib = loadVoiceLibrary();
  lib.voices = lib.voices.filter(v => v.id !== req.params.id || v.isDefault);
  saveVoiceLibrary(lib);
  res.json(lib);
});

app.post("/api/voices/sync-elevenlabs", async (_req, res) => {
  const cfg = loadConfig();
  if (!cfg.apiKeys.elevenlabs) {
    return res.status(400).json({ error: "Add your ElevenLabs API key first in API Keys modal." });
  }
  try {
    const remoteVoices = await fetchElevenLabsVoices(cfg.apiKeys.elevenlabs);
    const lib = loadVoiceLibrary();
    const existingIds = new Set(lib.voices.map(v => `${v.provider}:${v.voiceId}`));
    let added = 0;
    for (const rv of remoteVoices) {
      const k = `${rv.provider}:${rv.voiceId}`;
      if (!existingIds.has(k)) {
        lib.voices.push(rv);
        added++;
      }
    }
    saveVoiceLibrary(lib);
    res.json({ added, total: lib.voices.length, voices: lib.voices, presets: lib.presets });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

app.post("/api/voices/presets", (req, res) => {
  const lib = loadVoiceLibrary();
  const b = req.body || {};
  if (!b.name || !b.mapping || typeof b.mapping !== "object") {
    return res.status(400).json({ error: "Preset name and speaker mapping are required." });
  }
  const preset = {
    id: `preset-${uuidv4().slice(0, 8)}`,
    name: String(b.name).trim(),
    description: String(b.description || "Custom speaker mapping preset").trim(),
    mapping: b.mapping
  };
  lib.presets.unshift(preset);
  saveVoiceLibrary(lib);
  res.status(201).json(preset);
});

app.delete("/api/voices/presets/:id", (req, res) => {
  const lib = loadVoiceLibrary();
  lib.presets = lib.presets.filter(p => p.id !== req.params.id);
  saveVoiceLibrary(lib);
  res.json(lib);
});

app.post("/api/voices/preview", async (req, res) => {
  const { voicePresetId, text } = req.body || {};
  const cfg = loadConfig();
  const lib = loadVoiceLibrary();
  const voicePreset = findVoicePreset(lib, voicePresetId);
  const sampleText = String(text || `Assalam-o-Alaikum, I am ${voicePreset.name} on Bajwa AI Studio.`).trim();
  const filename = `preview_${voicePreset.id}_${Date.now()}.mp3`;
  const outPath = path.join(AUDIO_DIR, filename);

  try {
    const result = await synthesizeLineAudio({
      text: sampleText,
      voicePreset,
      config: cfg,
      outputPath: outPath,
      fallbackDuration: 2.6
    });
    res.json({
      audioUrl: `/media/audio/${filename}`,
      provider: result.provider,
      duration: result.duration,
      peaks: result.peaks,
      warning: result.warning
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ---------------------------------------------------------
   PROJECTS CRUD & REAL FILE UPLOADS
--------------------------------------------------------- */
app.get("/api/projects", (_req, res) => {
  res.json(loadProjects());
});

app.get("/api/projects/:id", (req, res) => {
  const proj = getProject(req.params.id);
  if (!proj) return res.status(404).json({ error: "Project not found" });
  res.json(proj);
});

app.post("/api/projects", (req, res) => {
  const projects = loadProjects();
  const nextNum = String(projects.length + 1).padStart(2, "0");
  const cfg = loadConfig();
  const lib = loadVoiceLibrary();
  const b = req.body || {};
  const vHost = pickVoicePreset(lib.voices, { gender: "female", tone: "warm", preferredProvider: cfg.apiKeys.elevenlabs ? "elevenlabs" : cfg.apiKeys.openai ? "openai" : "mock" });
  const vNar = pickVoicePreset(lib.voices, { gender: "male", tone: "narrator", preferredProvider: cfg.apiKeys.elevenlabs ? "elevenlabs" : cfg.apiKeys.openai ? "openai" : "mock" });

  const proj = {
    id: `proj-${uuidv4().slice(0, 8)}`,
    filename: b.filename || `Project_${nextNum}.mp4`,
    title: b.title || `New Studio Reel ${nextNum}`,
    prompt: b.prompt || "Make a 10s reel for organic argan hair oil with warm lighting and bilingual UR/EN voiceover.",
    aspect: b.aspect || cfg.settings.defaultAspect || "9:16",
    duration: Number(b.duration) || 10,
    voiceMode: b.voiceMode || "UR/EN",
    theme: b.theme || "oil",
    style: b.style || "Cinematic Product",
    motion: b.motion || "Slow Push-in",
    transition: b.transition || "Crossfade",
    status: "Draft",
    createdAt: new Date().toISOString(),
    images: { img1: null, img2: null },
    scriptLines: [
      {
        id: "l-" + uuidv4().slice(0, 8),
        sceneIndex: 1,
        speaker: "Ayesha",
        gender: "female",
        tone: "warm",
        language: "EN",
        voicePresetId: vHost?.id || "",
        text: "Stop scrolling — discover something truly crafted for you.",
        visualPrompt: "Hero opening shot in warm studio lighting.",
        durationEst: 4.5,
        duration: null,
        audioUrl: null,
        providerUsed: null,
        status: "pending"
      },
      {
        id: "l-" + uuidv4().slice(0, 8),
        sceneIndex: 2,
        speaker: "Narrator",
        gender: "male",
        tone: "narrator",
        language: "UR",
        voicePresetId: vNar?.id || "",
        text: "بہترین معیار اور دلکش انداز — آج ہی آرڈر کریں!",
        visualPrompt: "Clean product packshot with soft rim light.",
        durationEst: 5.5,
        duration: null,
        audioUrl: null,
        providerUsed: null,
        status: "pending"
      }
    ],
    clips: [],
    stitchedAudioUrl: null,
    stitchedDuration: null,
    waveformPeaks: [],
    finalVideoUrl: null,
    modeUsed: getActiveModeSummary(cfg).isLive ? "live" : "mock"
  };
  proj.clips = buildClipsFromLines(proj.scriptLines, proj.duration);
  upsertProject(proj);
  res.status(201).json(proj);
});

app.put("/api/projects/:id", (req, res) => {
  const existing = getProject(req.params.id);
  if (!existing) return res.status(404).json({ error: "Project not found" });
  const allowed = ["title", "filename", "prompt", "aspect", "duration", "voiceMode", "theme", "style", "motion", "transition", "scriptLines", "clips"];
  for (const k of allowed) {
    if (req.body[k] !== undefined) existing[k] = req.body[k];
  }
  upsertProject(existing);
  res.json(existing);
});

app.post("/api/projects/:id/duplicate", (req, res) => {
  const existing = getProject(req.params.id);
  if (!existing) return res.status(404).json({ error: "Project not found" });
  const projects = loadProjects();
  const nextNum = String(projects.length + 1).padStart(2, "0");
  const copy = {
    ...structuredClone(existing),
    id: `proj-${uuidv4().slice(0, 8)}`,
    filename: `Project_${nextNum}.mp4`,
    title: `${existing.title} (Copy)`,
    createdAt: new Date().toISOString()
  };
  upsertProject(copy);
  res.status(201).json(copy);
});

app.delete("/api/projects/:id", (req, res) => {
  const remaining = deleteProject(req.params.id);
  res.json({ ok: true, projects: remaining });
});

app.post("/api/projects/:id/upload", (req, res) => {
  uploadMiddleware.single("file")(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message });
    const proj = getProject(req.params.id);
    if (!proj) return res.status(404).json({ error: "Project not found" });
    if (!req.file) return res.status(400).json({ error: "No image file received." });

    const slot = req.body?.slot === "img2" ? "img2" : "img1";
    proj.images = proj.images || { img1: null, img2: null };

    // Remove previous uploaded file if replacing
    const prevPath = resolveUploadPath(proj.images[slot]);
    if (prevPath) {
      try { fs.unlinkSync(prevPath); } catch {}
    }

    proj.images[slot] = {
      url: `/uploads/${req.file.filename}`,
      filename: req.file.filename,
      originalName: req.file.originalname,
      size: req.file.size,
      uploadedAt: new Date().toISOString()
    };
    upsertProject(proj);
    res.json({ slot, image: proj.images[slot], project: proj });
  });
});

app.delete("/api/projects/:id/upload/:slot", (req, res) => {
  const proj = getProject(req.params.id);
  if (!proj) return res.status(404).json({ error: "Project not found" });
  const slot = req.params.slot === "img2" ? "img2" : "img1";
  const prevPath = resolveUploadPath(proj.images?.[slot]);
  if (prevPath) {
    try { fs.unlinkSync(prevPath); } catch {}
  }
  proj.images = proj.images || { img1: null, img2: null };
  proj.images[slot] = null;
  upsertProject(proj);
  res.json({ ok: true, project: proj });
});

/* ---------------------------------------------------------
   1. SCRIPT PLANNING (MULTI-VOICE AUTO-ASSIGNMENT)
--------------------------------------------------------- */
app.post("/api/projects/:id/plan", async (req, res) => {
  const proj = getProject(req.params.id);
  if (!proj) return res.status(404).json({ error: "Project not found" });
  const cfg = loadConfig();
  const lib = loadVoiceLibrary();

  const prompt = req.body?.prompt ?? proj.prompt;
  const duration = Number(req.body?.duration ?? proj.duration) || 10;
  const aspect = req.body?.aspect ?? proj.aspect;
  const voiceMode = req.body?.voiceMode ?? proj.voiceMode;

  try {
    const planned = await planScript({ prompt, duration, aspect, voiceMode, config: cfg, voices: lib.voices });
    proj.prompt = prompt;
    proj.duration = duration;
    proj.aspect = aspect;
    proj.voiceMode = voiceMode;
    proj.theme = planned.theme;
    proj.title = planned.title || proj.title;
    proj.scriptLines = planned.scriptLines;
    proj.clips = buildClipsFromLines(planned.scriptLines, duration);
    proj.stitchedAudioUrl = null;
    proj.stitchedDuration = null;
    proj.waveformPeaks = [];
    proj.finalVideoUrl = null;
    proj.modeUsed = planned.provider === "mock" ? "mock" : "live";
    proj.status = "Script Ready";
    upsertProject(proj);
    res.json({ project: proj, provider: planned.provider, warning: planned.warning });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ---------------------------------------------------------
   2. PER-LINE VOICEOVER GENERATION
--------------------------------------------------------- */
app.post("/api/projects/:id/lines/:lineId/audio", async (req, res) => {
  const proj = getProject(req.params.id);
  if (!proj) return res.status(404).json({ error: "Project not found" });
  const line = (proj.scriptLines || []).find(l => l.id === req.params.lineId);
  if (!line) return res.status(404).json({ error: "Script line not found" });

  // Apply any inline edits sent alongside generation
  if (req.body?.text !== undefined) line.text = String(req.body.text).trim();
  if (req.body?.voicePresetId) line.voicePresetId = req.body.voicePresetId;
  if (req.body?.speaker) line.speaker = String(req.body.speaker).trim();
  if (req.body?.language) line.language = req.body.language;

  const cfg = loadConfig();
  const lib = loadVoiceLibrary();
  const voicePreset = findVoicePreset(lib, line.voicePresetId, line.gender);
  const filename = `${proj.id}_${line.id}_${Date.now()}.mp3`;
  const outPath = path.join(AUDIO_DIR, filename);

  try {
    const result = await synthesizeLineAudio({
      text: line.text,
      voicePreset,
      config: cfg,
      outputPath: outPath,
      fallbackDuration: line.durationEst
    });
    line.audioUrl = `/media/audio/${filename}`;
    line.duration = result.duration;
    line.providerUsed = result.provider;
    line.status = "done";

    // Sync corresponding clip timing if linked
    const clip = (proj.clips || []).find(c => c.lineId === line.id);
    if (clip) {
      clip.dur = Math.max(1.2, result.duration);
      clip.caption = line.text;
    }
    syncClipTimings(proj);
    upsertProject(proj);

    res.json({ line, project: proj, peaks: result.peaks, warning: result.warning });
  } catch (err) {
    line.status = "error";
    upsertProject(proj);
    res.status(500).json({ error: err.message });
  }
});

/* ---------------------------------------------------------
   3. GENERATE MISSING LINES + STITCH ALL INTO MASTER MP3
--------------------------------------------------------- */
app.post("/api/projects/:id/audio/stitch", async (req, res) => {
  const proj = getProject(req.params.id);
  if (!proj) return res.status(404).json({ error: "Project not found" });
  const cfg = loadConfig();
  const lib = loadVoiceLibrary();
  const forceRegen = Boolean(req.body?.forceRegen);
  const gapMs = Number(req.body?.gapMs ?? cfg.settings.stitchGapMs ?? 280);
  const warnings = [];

  try {
    const lineAudioPaths = [];
    for (const line of proj.scriptLines || []) {
      let existingPath = resolveAudioPath(line.audioUrl);
      if (!existingPath || forceRegen) {
        const voicePreset = findVoicePreset(lib, line.voicePresetId, line.gender);
        const fn = `${proj.id}_${line.id}_${Date.now()}.mp3`;
        const outPath = path.join(AUDIO_DIR, fn);
        const synth = await synthesizeLineAudio({
          text: line.text,
          voicePreset,
          config: cfg,
          outputPath: outPath,
          fallbackDuration: line.durationEst
        });
        line.audioUrl = `/media/audio/${fn}`;
        line.duration = synth.duration;
        line.providerUsed = synth.provider;
        line.status = "done";
        if (synth.warning) warnings.push(synth.warning);
        existingPath = outPath;
      }
      lineAudioPaths.push(existingPath);
    }

    const masterName = `${proj.id}_master_${Date.now()}.mp3`;
    const masterPath = path.join(AUDIO_DIR, masterName);
    const stitched = await stitchAudioLines(lineAudioPaths, masterPath, gapMs);

    proj.stitchedAudioUrl = `/media/audio/${masterName}`;
    proj.stitchedDuration = stitched.duration;
    proj.waveformPeaks = stitched.peaks;
    proj.duration = Number(stitched.duration.toFixed(1));

    // Align clip timings to stitched line durations + gaps
    let cursor = 0;
    const gapSec = gapMs / 1000;
    (proj.scriptLines || []).forEach((line, idx) => {
      let clip = (proj.clips || []).find(c => c.lineId === line.id) || proj.clips?.[idx];
      if (!clip) {
        clip = { id: `c-${line.id}`, lineId: line.id, title: `${line.speaker} (Scene ${idx + 1})`, visualPrompt: line.visualPrompt, caption: line.text, videoUrl: null, status: "pending", source: "local" };
        proj.clips.push(clip);
      }
      clip.start = Number(cursor.toFixed(2));
      const pad = idx < proj.scriptLines.length - 1 ? gapSec : 0;
      clip.dur = Math.max(1.2, Number(((line.duration || 3) + pad).toFixed(2)));
      clip.caption = line.text;
      cursor += clip.dur;
    });

    const usedLive = proj.scriptLines.some(l => l.providerUsed && l.providerUsed !== "mock");
    proj.modeUsed = usedLive ? "live" : "mock";
    proj.status = "Audio Ready";
    upsertProject(proj);

    res.json({
      project: proj,
      audioUrl: proj.stitchedAudioUrl,
      duration: stitched.duration,
      peaks: stitched.peaks,
      warning: warnings.length ? warnings.join(" | ") : null
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ---------------------------------------------------------
   4. GENERATE VIDEO CLIP (RUNWAY / KLING / REPLICATE / FFMPEG)
--------------------------------------------------------- */
app.post("/api/projects/:id/clips/:clipId/generate", async (req, res) => {
  const proj = getProject(req.params.id);
  if (!proj) return res.status(404).json({ error: "Project not found" });
  const clipIdx = (proj.clips || []).findIndex(c => c.id === req.params.clipId);
  if (clipIdx < 0) return res.status(404).json({ error: "Clip not found" });

  const clip = proj.clips[clipIdx];
  const cfg = loadConfig();
  const img1Path = resolveUploadPath(proj.images?.img1);
  const img2Path = resolveUploadPath(proj.images?.img2);
  // Alternate between uploaded Img 1 and Img 2 cleanly across clips
  const chosenImg = clipIdx % 2 === 0 ? (img1Path || img2Path) : (img2Path || img1Path);

  const fn = `${proj.id}_${clip.id}_${Date.now()}.mp4`;
  const outPath = path.join(VIDEO_DIR, fn);

  try {
    const result = await generateVideoClip({
      prompt: req.body?.visualPrompt || clip.visualPrompt || proj.prompt,
      imagePath: chosenImg,
      durationSec: clip.dur,
      aspect: proj.aspect,
      theme: proj.theme,
      caption: cfg.settings.autoCaptions ? clip.caption : "",
      zoomDir: clipIdx % 2 === 0 ? "in" : "out",
      config: cfg,
      outputPath: outPath
    });
    clip.videoUrl = `/media/video/${fn}`;
    clip.status = "done";
    clip.source = result.provider;
    upsertProject(proj);

    res.json({ clip, project: proj, provider: result.provider, warning: result.warning });
  } catch (err) {
    clip.status = "error";
    upsertProject(proj);
    res.status(500).json({ error: err.message });
  }
});

/* ---------------------------------------------------------
   5. MERGE & EXPORT FINAL MP4
--------------------------------------------------------- */
app.post("/api/projects/:id/export", async (req, res) => {
  const proj = getProject(req.params.id);
  if (!proj) return res.status(404).json({ error: "Project not found" });
  const cfg = loadConfig();
  const lib = loadVoiceLibrary();
  const warnings = [];

  try {
    // 1. Ensure stitched audio track exists
    let masterAudioPath = resolveAudioPath(proj.stitchedAudioUrl);
    if (!masterAudioPath && (proj.scriptLines || []).length > 0) {
      const linePaths = [];
      for (const line of proj.scriptLines) {
        let lp = resolveAudioPath(line.audioUrl);
        if (!lp) {
          const vp = findVoicePreset(lib, line.voicePresetId, line.gender);
          const fn = `${proj.id}_${line.id}_${Date.now()}.mp3`;
          const out = path.join(AUDIO_DIR, fn);
          const s = await synthesizeLineAudio({
            text: line.text,
            voicePreset: vp,
            config: cfg,
            outputPath: out,
            fallbackDuration: line.durationEst
          });
          line.audioUrl = `/media/audio/${fn}`;
          line.duration = s.duration;
          line.providerUsed = s.provider;
          line.status = "done";
          if (s.warning) warnings.push(s.warning);
          lp = out;
        }
        linePaths.push(lp);
      }
      const masterName = `${proj.id}_master_${Date.now()}.mp3`;
      masterAudioPath = path.join(AUDIO_DIR, masterName);
      const stitched = await stitchAudioLines(linePaths, masterAudioPath, cfg.settings.stitchGapMs || 280);
      proj.stitchedAudioUrl = `/media/audio/${masterName}`;
      proj.stitchedDuration = stitched.duration;
      proj.waveformPeaks = stitched.peaks;
      proj.duration = Number(stitched.duration.toFixed(1));
    }

    // 2. Ensure clips exist & are rendered
    if (!proj.clips || proj.clips.length === 0) {
      proj.clips = buildClipsFromLines(proj.scriptLines, proj.duration);
    }
    const img1Path = resolveUploadPath(proj.images?.img1);
    const img2Path = resolveUploadPath(proj.images?.img2);
    const clipPaths = [];

    for (let i = 0; i < proj.clips.length; i++) {
      const clip = proj.clips[i];
      let cp = resolveVideoPath(clip.videoUrl);
      if (!cp || req.body?.rerenderClips) {
        const chosenImg = i % 2 === 0 ? (img1Path || img2Path) : (img2Path || img1Path);
        const fn = `${proj.id}_${clip.id}_${Date.now()}.mp4`;
        const out = path.join(VIDEO_DIR, fn);
        const resClip = await generateVideoClip({
          prompt: clip.visualPrompt || proj.prompt,
          imagePath: chosenImg,
          durationSec: clip.dur,
          aspect: proj.aspect,
          theme: proj.theme,
          caption: cfg.settings.autoCaptions ? clip.caption : "",
          zoomDir: i % 2 === 0 ? "in" : "out",
          config: cfg,
          outputPath: out
        });
        clip.videoUrl = `/media/video/${fn}`;
        clip.status = "done";
        clip.source = resClip.provider;
        if (resClip.warning) warnings.push(resClip.warning);
        cp = out;
      }
      clipPaths.push(cp);
    }

    // 3. Final FFmpeg merge (video clips + stitched MP3 -> H.264/AAC MP4)
    const safeBase = (proj.filename || proj.id).replace(/[^a-zA-Z0-9_-]/g, "_").replace(/_mp4$/i, "");
    const outFilename = `${safeBase}_${Date.now()}.mp4`;
    const outPath = path.join(EXPORTS_DIR, outFilename);
    const merged = await mergeFinalVideo(clipPaths, masterAudioPath, outPath, {
      aspect: proj.aspect,
      resolution: cfg.settings.resolution || "720p",
      fps: cfg.settings.fps || 30
    });

    proj.finalVideoUrl = `/media/exports/${outFilename}`;
    proj.duration = Number((merged.duration || proj.duration).toFixed(1));
    proj.status = getActiveModeSummary(cfg).isLive ? "Exported (Live)" : "Exported (Mock)";
    upsertProject(proj);

    res.json({
      project: proj,
      videoUrl: proj.finalVideoUrl,
      duration: proj.duration,
      downloadFilename: proj.filename || outFilename,
      warning: warnings.length ? warnings.join(" | ") : null
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ---------------------------------------------------------
   AUDIO PEAKS HELPER
--------------------------------------------------------- */
app.get("/api/audio/peaks", async (req, res) => {
  const url = String(req.query.url || "");
  const audioPath = resolveAudioPath(url);
  if (!audioPath) return res.status(404).json({ error: "Audio file not found" });
  const peaks = await computeWaveformPeaks(audioPath, Number(req.query.bars) || 96);
  const duration = await probeDuration(audioPath);
  res.json({ peaks, duration });
});

/* ---------------------------------------------------------
   RESET DEMO WORKSPACE
--------------------------------------------------------- */
app.post("/api/reset", (_req, res) => {
  const projects = resetAllData();
  res.json({ ok: true, projects, voices: loadVoiceLibrary() });
});

// SPA fallback
app.get("*", (req, res, next) => {
  if (
    req.path.startsWith("/api/") ||
    req.path.startsWith("/media/") ||
    req.path.startsWith("/uploads/") ||
    req.path.startsWith("/data/")
  ) {
    return next();
  }
  res.sendFile(path.join(ROOT_DIR, "public", "index.html"));
});

const HOST = process.env.HOST || "0.0.0.0";
app.listen(PORT, HOST, () => {
  const cfg = loadConfig();
  const mode = getActiveModeSummary(cfg);
  console.log(`Bajwa AI Studio running at http://${HOST}:${PORT} (mode: ${mode.isLive ? mode.activeProviders.join(", ") : "Mock Fallback"})`);
});
