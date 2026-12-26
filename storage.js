const fs = require("fs");
const path = require("path");
const { v4: uuidv4 } = require("uuid");

const ROOT_DIR = path.join(__dirname, "..");
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT_DIR, "data");
const UPLOADS_DIR = process.env.UPLOADS_DIR ? path.resolve(process.env.UPLOADS_DIR) : path.join(ROOT_DIR, "uploads");
const MEDIA_DIR = process.env.MEDIA_DIR ? path.resolve(process.env.MEDIA_DIR) : path.join(ROOT_DIR, "media");
const AUDIO_DIR = path.join(MEDIA_DIR, "audio");
const VIDEO_DIR = path.join(MEDIA_DIR, "video");
const EXPORTS_DIR = path.join(MEDIA_DIR, "exports");

const CONFIG_PATH = path.join(DATA_DIR, "config.json");
const PROJECTS_PATH = path.join(DATA_DIR, "projects.json");
const VOICES_PATH = path.join(DATA_DIR, "voice_library.json");

function ensureDirs() {
  for (const dir of [DATA_DIR, UPLOADS_DIR, MEDIA_DIR, AUDIO_DIR, VIDEO_DIR, EXPORTS_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, data, mode) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = filePath + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  if (mode) {
    try { fs.chmodSync(tmp, mode); } catch {}
  }
  fs.renameSync(tmp, filePath);
}

const DEFAULT_CONFIG = {
  apiKeys: {
    openai: "",
    gemini: "",
    elevenlabs: "",
    runway: "",
    kling: "",
    replicate: ""
  },
  providerPrefs: {
    script: "auto", // auto | openai | gemini | mock
    tts: "auto",    // auto | elevenlabs | openai | mock
    video: "auto",  // auto | runway | kling | replicate | mock
    openaiTtsModel: "gpt-4o-mini-tts",
    elevenlabsModel: "eleven_multilingual_v2",
    replicateModel: "minimax/video-01",
    openaiModel: "gpt-4o-mini",
    geminiModel: "gemini-2.5-flash"
  },
  settings: {
    resolution: "1080p",
    fps: 30,
    autoCaptions: true,
    safeZones: false,
    stitchGapMs: 280,
    defaultAspect: "9:16"
  }
};

const DEFAULT_VOICES = [
  // ElevenLabs multilingual preset voice IDs (standard public premade IDs)
  {
    id: "el-aria-host",
    name: "Ayesha (Aria)",
    provider: "elevenlabs",
    voiceId: "9BWtsMINqrJLrRacOk9x",
    gender: "female",
    tone: "warm",
    languages: ["UR", "Roman UR", "EN"],
    roleTag: "Host / Skincare",
    pitchHz: 330,
    isDefault: true
  },
  {
    id: "el-brian-narrator",
    name: "Hamza (Brian)",
    provider: "elevenlabs",
    voiceId: "nPczCjzI2devNBz1zQrb",
    gender: "male",
    tone: "narrator",
    languages: ["UR", "Roman UR", "EN"],
    roleTag: "Narrator / Documentary",
    pitchHz: 196,
    isDefault: true
  },
  {
    id: "el-charlie-energetic",
    name: "Zayd (Charlie)",
    provider: "elevenlabs",
    voiceId: "IKne3meq5aSn9XLyUdCD",
    gender: "male",
    tone: "energetic",
    languages: ["UR", "Roman UR", "EN"],
    roleTag: "Promo / CTA",
    pitchHz: 247,
    isDefault: true
  },
  {
    id: "el-sarah-calm",
    name: "Nora (Sarah)",
    provider: "elevenlabs",
    voiceId: "EXAVITQu4vr4xnSDxMaL",
    gender: "female",
    tone: "calm",
    languages: ["UR", "Roman UR", "EN"],
    roleTag: "Calm / Luxury",
    pitchHz: 294,
    isDefault: true
  },
  // OpenAI TTS voices
  {
    id: "oai-nova",
    name: "Nova (OpenAI)",
    provider: "openai",
    voiceId: "nova",
    gender: "female",
    tone: "energetic",
    languages: ["UR", "Roman UR", "EN"],
    roleTag: "Host / Social",
    pitchHz: 349,
    isDefault: true
  },
  {
    id: "oai-onyx",
    name: "Onyx (OpenAI)",
    provider: "openai",
    voiceId: "onyx",
    gender: "male",
    tone: "narrator",
    languages: ["UR", "Roman UR", "EN"],
    roleTag: "Deep Narrator",
    pitchHz: 175,
    isDefault: true
  },
  {
    id: "oai-coral",
    name: "Coral (OpenAI)",
    provider: "openai",
    voiceId: "coral",
    gender: "female",
    tone: "warm",
    languages: ["UR", "Roman UR", "EN"],
    roleTag: "Conversational",
    pitchHz: 311,
    isDefault: true
  },
  {
    id: "oai-ash",
    name: "Ash (OpenAI)",
    provider: "openai",
    voiceId: "ash",
    gender: "male",
    tone: "calm",
    languages: ["UR", "Roman UR", "EN"],
    roleTag: "Studio Guide",
    pitchHz: 220,
    isDefault: true
  },
  // Built-in Mock Studio Voices (used when no API key is configured)
  {
    id: "mock-ayesha",
    name: "Ayesha (Mock)",
    provider: "mock",
    voiceId: "mock-female-warm",
    gender: "female",
    tone: "warm",
    languages: ["UR", "Roman UR", "EN"],
    roleTag: "Female Host",
    pitchHz: 330,
    isDefault: true
  },
  {
    id: "mock-hamza",
    name: "Hamza (Mock)",
    provider: "mock",
    voiceId: "mock-male-narrator",
    gender: "male",
    tone: "narrator",
    languages: ["UR", "Roman UR", "EN"],
    roleTag: "Male Narrator",
    pitchHz: 185,
    isDefault: true
  },
  {
    id: "mock-zayd",
    name: "Zayd (Mock)",
    provider: "mock",
    voiceId: "mock-male-energetic",
    gender: "male",
    tone: "energetic",
    languages: ["UR", "Roman UR", "EN"],
    roleTag: "Energetic CTA",
    pitchHz: 247,
    isDefault: true
  },
  {
    id: "mock-nora",
    name: "Nora (Mock)",
    provider: "mock",
    voiceId: "mock-female-calm",
    gender: "female",
    tone: "calm",
    languages: ["UR", "Roman UR", "EN"],
    roleTag: "Calm Studio",
    pitchHz: 277,
    isDefault: true
  }
];

const DEFAULT_SPEAKER_PRESETS = [
  {
    id: "preset-skincare-ad",
    name: "Product Ad Duo (F Host + M Narrator)",
    description: "Warm female hook, authentic narrator benefit line, energetic CTA",
    mapping: {
      Host: "el-aria-host",
      Ayesha: "el-aria-host",
      Narrator: "el-brian-narrator",
      CTA: "el-charlie-energetic",
      Customer: "el-charlie-energetic"
    }
  },
  {
    id: "preset-urdu-luxury",
    name: "Luxury Urdu Showcase (Calm + Deep)",
    description: "Ideal for Oud perfume, argan oil, and Eid campaigns",
    mapping: {
      Host: "el-sarah-calm",
      Narrator: "el-brian-narrator",
      Ayesha: "el-sarah-calm",
      Hamza: "el-brian-narrator",
      CTA: "el-brian-narrator"
    }
  },
  {
    id: "preset-openai-social",
    name: "Fast Social Reel (OpenAI TTS)",
    description: "Uses Nova, Onyx, and Coral voices for crisp social pacing",
    mapping: {
      Host: "oai-nova",
      Ayesha: "oai-coral",
      Narrator: "oai-onyx",
      Hamza: "oai-ash",
      CTA: "oai-nova",
      Customer: "oai-ash"
    }
  }
];

const DEFAULT_PROJECTS = [
  {
    id: "proj-01",
    filename: "Project_01.mp4",
    title: "Argan Hair Oil Reel",
    prompt: "Make a 10s reel for organic argan hair oil with warm female host intro in English, male narrator benefit in Urdu, and energetic Roman Urdu CTA.",
    aspect: "9:16",
    duration: 10,
    voiceMode: "UR/EN",
    theme: "oil",
    style: "Cinematic Product",
    motion: "Slow Push-in",
    transition: "Crossfade",
    status: "Ready (Mock)",
    createdAt: new Date().toISOString(),
    images: { img1: null, img2: null },
    scriptLines: [
      {
        id: "l1",
        sceneIndex: 1,
        speaker: "Ayesha",
        gender: "female",
        tone: "warm",
        language: "EN",
        voicePresetId: "mock-ayesha",
        text: "Dry, dull hair? One golden drop changes everything.",
        visualPrompt: "Macro amber argan oil bottle under warm golden studio key light, slow push-in.",
        durationEst: 3.2,
        duration: null,
        audioUrl: null,
        providerUsed: null,
        status: "pending"
      },
      {
        id: "l2",
        sceneIndex: 2,
        speaker: "Narrator",
        gender: "male",
        tone: "narrator",
        language: "UR",
        voicePresetId: "mock-hamza",
        text: "خالص آرگن آئل — مضبوط، نرم اور چمکدار بالوں کے لیے۔",
        visualPrompt: "Silky oil droplet falling onto glowing glass surface with warm bokeh highlights.",
        durationEst: 3.8,
        duration: null,
        audioUrl: null,
        providerUsed: null,
        status: "pending"
      },
      {
        id: "l3",
        sceneIndex: 3,
        speaker: "Zayd",
        gender: "male",
        tone: "energetic",
        language: "Roman UR",
        voicePresetId: "mock-zayd",
        text: "Aaj hi order karein — limited stock, free delivery!",
        visualPrompt: "Clean hero packshot of argan oil bottle with warm gold rim light and CTA space.",
        durationEst: 3.0,
        duration: null,
        audioUrl: null,
        providerUsed: null,
        status: "pending"
      }
    ],
    clips: [
      { id: "c1", title: "Hero Bottle Hook", start: 0, dur: 3.2, visualPrompt: "Macro amber bottle in golden light", caption: "Dry, dull hair? One golden drop changes everything.", videoUrl: null, status: "pending", source: "local" },
      { id: "c2", title: "Golden Oil Texture", start: 3.2, dur: 3.8, visualPrompt: "Golden droplet shimmer", caption: "خالص آرگن آئل — مضبوط، نرم اور چمکدار بال", videoUrl: null, status: "pending", source: "local" },
      { id: "c3", title: "Packshot CTA", start: 7.0, dur: 3.0, visualPrompt: "Product packshot rim light", caption: "Aaj hi order karein — free delivery!", videoUrl: null, status: "pending", source: "local" }
    ],
    stitchedAudioUrl: null,
    stitchedDuration: null,
    waveformPeaks: [],
    finalVideoUrl: null,
    modeUsed: "mock"
  },
  {
    id: "proj-02",
    filename: "Project_02.mp4",
    title: "Wireless Earbuds Launch",
    prompt: "Create a 15s YouTube intro for matte black wireless earbuds with deep narrator opening and calm female studio close.",
    aspect: "16:9",
    duration: 15,
    voiceMode: "EN",
    theme: "tech",
    style: "Minimal Studio",
    motion: "Orbit Drift",
    transition: "Zoom Slide",
    status: "Ready (Mock)",
    createdAt: new Date(Date.now() - 86400000).toISOString(),
    images: { img1: null, img2: null },
    scriptLines: [
      {
        id: "l1",
        sceneIndex: 1,
        speaker: "Narrator",
        gender: "male",
        tone: "narrator",
        language: "EN",
        voicePresetId: "mock-hamza",
        text: "Engineered for silence. Tuned for studio-grade clarity.",
        visualPrompt: "Matte black earbuds case rotating slowly in dark blue rim light.",
        durationEst: 5.0,
        duration: null,
        audioUrl: null,
        providerUsed: null,
        status: "pending"
      },
      {
        id: "l2",
        sceneIndex: 2,
        speaker: "Nora",
        gender: "female",
        tone: "calm",
        language: "EN",
        voicePresetId: "mock-nora",
        text: "Forty-hour battery life meets featherlight all-day comfort.",
        visualPrompt: "Close-up acoustic mesh texture with subtle light sweep.",
        durationEst: 5.0,
        duration: null,
        audioUrl: null,
        providerUsed: null,
        status: "pending"
      },
      {
        id: "l3",
        sceneIndex: 3,
        speaker: "Zayd",
        gender: "male",
        tone: "energetic",
        language: "EN",
        voicePresetId: "mock-zayd",
        text: "Pre-orders drop this Friday. Reserve yours now.",
        visualPrompt: "Clean minimalist end-card reveal with glowing LED accent.",
        durationEst: 5.0,
        duration: null,
        audioUrl: null,
        providerUsed: null,
        status: "pending"
      }
    ],
    clips: [
      { id: "c1", title: "Case Reveal", start: 0, dur: 5.0, visualPrompt: "Matte black case rim light", caption: "Engineered for silence.", videoUrl: null, status: "pending", source: "local" },
      { id: "c2", title: "Acoustic Detail", start: 5.0, dur: 5.0, visualPrompt: "Mesh macro light sweep", caption: "40-hour battery life & comfort.", videoUrl: null, status: "pending", source: "local" },
      { id: "c3", title: "Launch Card", start: 10.0, dur: 5.0, visualPrompt: "End-card reveal", caption: "Pre-orders drop this Friday.", videoUrl: null, status: "pending", source: "local" }
    ],
    stitchedAudioUrl: null,
    stitchedDuration: null,
    waveformPeaks: [],
    finalVideoUrl: null,
    modeUsed: "mock"
  }
];

const ENV_KEY_MAP = {
  openai: "OPENAI_API_KEY",
  gemini: "GEMINI_API_KEY",
  elevenlabs: "ELEVENLABS_API_KEY",
  runway: "RUNWAY_API_KEY",
  kling: "KLING_API_KEY",
  replicate: "REPLICATE_API_TOKEN"
};

function loadConfig(opts = {}) {
  ensureDirs();
  const includeEnv = opts.includeEnv !== false;
  const saved = readJson(CONFIG_PATH, {});
  const apiKeys = { ...DEFAULT_CONFIG.apiKeys, ...(saved.apiKeys || {}) };
  if (includeEnv) {
    for (const [k, envName] of Object.entries(ENV_KEY_MAP)) {
      if (!apiKeys[k] && process.env[envName]) {
        apiKeys[k] = String(process.env[envName]).trim();
      }
    }
  }
  return {
    apiKeys,
    providerPrefs: { ...DEFAULT_CONFIG.providerPrefs, ...(saved.providerPrefs || {}) },
    settings: { ...DEFAULT_CONFIG.settings, ...(saved.settings || {}) }
  };
}

function saveConfig(cfg) {
  ensureDirs();
  writeJson(CONFIG_PATH, cfg, 0o600);
}

function maskKey(val) {
  if (!val || typeof val !== "string" || val.trim().length === 0) return "";
  const v = val.trim();
  if (v.length <= 8) return "••••" + v.slice(-2);
  return v.slice(0, 4) + "•••" + v.slice(-4);
}

function getMaskedConfig() {
  const cfg = loadConfig();
  const keysStatus = {};
  for (const [k, v] of Object.entries(cfg.apiKeys)) {
    keysStatus[k] = {
      configured: Boolean(v && v.trim()),
      hint: maskKey(v)
    };
  }
  return {
    apiKeys: keysStatus,
    providerPrefs: cfg.providerPrefs,
    settings: cfg.settings
  };
}

function loadProjects() {
  ensureDirs();
  let projects = readJson(PROJECTS_PATH, null);
  if (!Array.isArray(projects) || projects.length === 0) {
    projects = structuredClone(DEFAULT_PROJECTS);
    saveProjects(projects);
  }
  return projects;
}

function saveProjects(projects) {
  ensureDirs();
  writeJson(PROJECTS_PATH, projects);
}

function getProject(id) {
  return loadProjects().find(p => p.id === id) || null;
}

function upsertProject(project) {
  const projects = loadProjects();
  const idx = projects.findIndex(p => p.id === project.id);
  if (idx >= 0) projects[idx] = project;
  else projects.unshift(project);
  saveProjects(projects);
  return project;
}

function deleteProject(id) {
  const projects = loadProjects().filter(p => p.id !== id);
  saveProjects(projects);
  return projects;
}

function loadVoiceLibrary() {
  ensureDirs();
  let lib = readJson(VOICES_PATH, null);
  if (!lib || !Array.isArray(lib.voices) || lib.voices.length === 0) {
    lib = {
      voices: structuredClone(DEFAULT_VOICES),
      presets: structuredClone(DEFAULT_SPEAKER_PRESETS)
    };
    saveVoiceLibrary(lib);
  }
  return lib;
}

function saveVoiceLibrary(lib) {
  ensureDirs();
  writeJson(VOICES_PATH, lib);
}

function resetAllData() {
  const projects = structuredClone(DEFAULT_PROJECTS);
  saveProjects(projects);
  saveVoiceLibrary({
    voices: structuredClone(DEFAULT_VOICES),
    presets: structuredClone(DEFAULT_SPEAKER_PRESETS)
  });
  return projects;
}

module.exports = {
  ROOT_DIR,
  DATA_DIR,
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
  saveProjects,
  getProject,
  upsertProject,
  deleteProject,
  loadVoiceLibrary,
  saveVoiceLibrary,
  resetAllData,
  uuidv4
};
