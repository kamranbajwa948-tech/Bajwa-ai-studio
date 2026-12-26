const { uuidv4 } = require("../storage");

function detectLanguage(text) {
  if (/[\u0600-\u06FF]/.test(text)) return "UR";
  const romanUrduHints = /\b(hai|hain|mein|ke|liye|aaj|abhi|baal|khushbu|khubsurat|yaar|bhai|acha|zabardast|karo|karein|apna|apni|hamara|yeh|woh|bhi|bohat|sirf|order karein|shuru|zindagi|dil|rang|khail|mazay|chahiye|milega|ghar|baithay)\b/i;
  if (romanUrduHints.test(text)) return "Roman UR";
  return "EN";
}

function detectTheme(text) {
  const t = (text || "").toLowerCase();
  if (/oil|argan|serum|drop|hair|skin|shampoo|honey/.test(t)) return "oil";
  if (/perfume|oud|fragrance|scent|eid|attar|luxury/.test(t)) return "perfume";
  if (/coffee|brew|espresso|tea|chai|roast|drink|cafe/.test(t)) return "coffee";
  if (/tech|earbud|phone|laptop|watch|gadget|app|ai|sound|audio/.test(t)) return "tech";
  return "studio";
}

/**
 * Picks the best matching voice preset from the Voice Library for a given
 * speaker gender/tone and active preferred TTS provider.
 */
function pickVoicePreset(voices, { gender = "male", tone = "narrator", preferredProvider = "mock", usedIds = new Set() }) {
  const poolByProvider = preferredProvider && preferredProvider !== "auto"
    ? voices.filter(v => v.provider === preferredProvider)
    : voices;
  const pool = poolByProvider.length ? poolByProvider : voices;

  // Prefer exact gender + tone not yet used
  let match = pool.find(v => v.gender === gender && v.tone === tone && !usedIds.has(v.id));
  if (!match) match = pool.find(v => v.gender === gender && !usedIds.has(v.id));
  if (!match) match = pool.find(v => !usedIds.has(v.id));
  if (!match) match = pool.find(v => v.gender === gender && v.tone === tone);
  if (!match) match = pool.find(v => v.gender === gender);
  return match || pool[0] || voices[0];
}

function determinePreferredTtsProvider(config) {
  const pref = config.providerPrefs?.tts || "auto";
  if (pref === "mock") return "mock";
  if (pref === "elevenlabs" && config.apiKeys?.elevenlabs) return "elevenlabs";
  if (pref === "openai" && config.apiKeys?.openai) return "openai";
  if (config.apiKeys?.elevenlabs) return "elevenlabs";
  if (config.apiKeys?.openai) return "openai";
  return "mock";
}

function localPlanScript({ prompt, duration = 10, voiceMode = "UR/EN", aspect = "9:16", voices = [], preferredTtsProvider = "mock" }) {
  const theme = detectTheme(prompt);
  const totalDur = Math.max(5, Math.min(60, Number(duration) || 10));
  const rawLines = String(prompt || "").split(/\r?\n/).map(s => s.trim()).filter(Boolean);

  // Check if user wrote explicit dialogue lines like "Ayesha: Hello..."
  const dialogueRegex = /^([A-Za-z\u0600-\u06FF][A-Za-z0-9\s\u0600-\u06FF_-]{0,22})\s*[:：]\s*(.+)$/;
  const parsedDialogue = rawLines
    .map(l => {
      const m = l.match(dialogueRegex);
      if (!m) return null;
      return { speaker: m[1].trim(), text: m[2].trim() };
    })
    .filter(Boolean);

  const femaleNames = /\b(ayesha|sara|sana|fatima|hira|zoya|nora|clara|female|woman|girl|host|she)\b/i;
  const narratorNames = /\b(narrator|voiceover|vo|announcer|studio)\b/i;
  const calmWords = /\b(calm|soft|luxury|gentle|peace|whisper|slow)\b/i;
  const energyWords = /\b(cta|promo|order|sale|energy|energetic|fast|bold|hype|zayd|buy|limited)\b/i;

  const speakerVoiceCache = new Map();
  const usedIds = new Set();

  function assignVoice(speaker, text) {
    if (speakerVoiceCache.has(speaker)) return speakerVoiceCache.get(speaker);
    const gender = femaleNames.test(speaker) ? "female" : "male";
    const tone = narratorNames.test(speaker)
      ? "narrator"
      : calmWords.test(speaker + " " + text)
      ? "calm"
      : energyWords.test(speaker + " " + text)
      ? "energetic"
      : gender === "female"
      ? "warm"
      : "narrator";
    const preset = pickVoicePreset(voices, {
      gender,
      tone,
      preferredProvider: preferredTtsProvider,
      usedIds
    });
    if (preset) usedIds.add(preset.id);
    const result = { gender, tone, voicePresetId: preset?.id || "" };
    speakerVoiceCache.set(speaker, result);
    return result;
  }

  let draftLines = [];

  if (parsedDialogue.length >= 2) {
    const perLine = Number((totalDur / parsedDialogue.length).toFixed(1));
    draftLines = parsedDialogue.map((d, idx) => {
      const assigned = assignVoice(d.speaker, d.text);
      return {
        id: "l-" + uuidv4().slice(0, 8),
        sceneIndex: idx + 1,
        speaker: d.speaker,
        gender: assigned.gender,
        tone: assigned.tone,
        language: detectLanguage(d.text),
        voicePresetId: assigned.voicePresetId,
        text: d.text,
        visualPrompt: `Scene ${idx + 1} for ${theme} video (${aspect}): ${d.text.slice(0, 80)}`,
        durationEst: Math.max(1.8, perLine),
        duration: null,
        audioUrl: null,
        providerUsed: null,
        status: "pending"
      };
    });
  } else {
    // Auto-create multi-voice scenes tailored to theme + voiceMode
    const templates = {
      oil: {
        "UR/EN": [
          { speaker: "Ayesha", gender: "female", tone: "warm", language: "EN", text: "Dry, dull hair? One golden drop changes everything.", visualPrompt: "Macro amber argan oil bottle under warm golden key light, slow push-in." },
          { speaker: "Narrator", gender: "male", tone: "narrator", language: "UR", text: "خالص آرگن آئل — مضبوط، نرم اور چمکدار بالوں کے لیے۔", visualPrompt: "Golden droplet glistening on glass surface with warm studio bokeh." },
          { speaker: "Zayd", gender: "male", tone: "energetic", language: "Roman UR", text: "Aaj hi order karein — limited stock, free delivery!", visualPrompt: "Clean packshot of argan oil bottle with dramatic rim light." }
        ],
        UR: [
          { speaker: "Ayesha", gender: "female", tone: "warm", language: "UR", text: "کیا آپ کے بال خشک اور بے جان لگ رہے ہیں؟", visualPrompt: "Soft warm close-up of hair oil bottle in golden light." },
          { speaker: "Narrator", gender: "male", tone: "narrator", language: "UR", text: "خالص آرگن آئل کا صرف ایک قطرہ دے قدرتی چمک اور مضبوطی۔", visualPrompt: "Macro golden oil swirl with soft rim highlights." },
          { speaker: "Zayd", gender: "male", tone: "energetic", language: "UR", text: "آج ہی آرڈر کریں اور فری ڈلیوری حاصل کریں!", visualPrompt: "Hero product bottle with gold glow end card." }
        ],
        EN: [
          { speaker: "Ayesha", gender: "female", tone: "warm", language: "EN", text: "Meet the secret to mirror-smooth, healthy shine.", visualPrompt: "Editorial beauty shot of golden oil bottle, slow zoom." },
          { speaker: "Narrator", gender: "male", tone: "narrator", language: "EN", text: "Cold-pressed organic argan oil nourishes from root to tip.", visualPrompt: "Slow motion amber droplet macro shot." },
          { speaker: "Zayd", gender: "male", tone: "energetic", language: "EN", text: "Shop today and get free nationwide delivery.", visualPrompt: "Clean studio packshot with soft reflection." }
        ]
      },
      perfume: {
        "UR/EN": [
          { speaker: "Nora", gender: "female", tone: "calm", language: "EN", text: "Some scents fade. True oud lingers in memory.", visualPrompt: "Dark velvet studio shot of luxury oud glass flacon with gold mist." },
          { speaker: "Narrator", gender: "male", tone: "narrator", language: "UR", text: "شاہی عود کی دلکش خوشبو — ہر خاص محفل کی پہچان۔", visualPrompt: "Warm amber perfume mist diffusing across rim-lit bottle." },
          { speaker: "Zayd", gender: "male", tone: "energetic", language: "Roman UR", text: "Eid limited edition live hai — abhi apna bottle reserve karein!", visualPrompt: "Luxury packshot reveal with warm flare." }
        ],
        UR: [
          { speaker: "Nora", gender: "female", tone: "calm", language: "UR", text: "خوشبو جو آپ کی آمد کا اعلان کرے۔", visualPrompt: "Dark velvet perfume flacon in amber light." },
          { speaker: "Narrator", gender: "male", tone: "narrator", language: "UR", text: "خالص عود اور عنبر کا شاہانہ امتزاج۔", visualPrompt: "Golden mist swirling behind glass bottle." },
          { speaker: "Zayd", gender: "male", tone: "energetic", language: "UR", text: "محدود ایڈیشن — آج ہی آرڈر کریں!", visualPrompt: "Hero perfume end-card shot." }
        ],
        EN: [
          { speaker: "Nora", gender: "female", tone: "calm", language: "EN", text: "Warm oud, amber resin, and unmistakable presence.", visualPrompt: "Luxury perfume bottle in moody studio lighting." },
          { speaker: "Narrator", gender: "male", tone: "narrator", language: "EN", text: "Crafted to stay with you from dusk until dawn.", visualPrompt: "Slow motion fragrance mist macro." },
          { speaker: "Zayd", gender: "male", tone: "energetic", language: "EN", text: "Limited edition out now. Claim yours today.", visualPrompt: "Bold minimalist fragrance end card." }
        ]
      },
      coffee: {
        "UR/EN": [
          { speaker: "Ayesha", gender: "female", tone: "warm", language: "EN", text: "Start every morning with aroma that wakes the room.", visualPrompt: "Warm sunrise steam rising from espresso pour." },
          { speaker: "Narrator", gender: "male", tone: "narrator", language: "Roman UR", text: "Freshly roasted beans — har ghoont mein rich crema aur asli zaiqa.", visualPrompt: "Roasted coffee beans tumbling in slow motion." },
          { speaker: "Zayd", gender: "male", tone: "energetic", language: "UR", text: "آج ہی تازہ بیچ آرڈر کریں!", visualPrompt: "Clean matte coffee bag packshot on wood table." }
        ],
        UR: [
          { speaker: "Ayesha", gender: "female", tone: "warm", language: "UR", text: "صبح کا آغاز ایسی خوشبو سے جو دن بنا دے۔", visualPrompt: "Rising steam above espresso cup." },
          { speaker: "Narrator", gender: "male", tone: "narrator", language: "UR", text: "تازہ بھنی ہوئی پریمیم کافی، بھرپور ذائقے کے ساتھ۔", visualPrompt: "Slow motion coffee pour macro." },
          { speaker: "Zayd", gender: "male", tone: "energetic", language: "UR", text: "ابھی آرڈر کریں اور تازگی کا مزہ لیں!", visualPrompt: "Coffee bag packshot." }
        ],
        EN: [
          { speaker: "Ayesha", gender: "female", tone: "warm", language: "EN", text: "Small-batch roasted for bold crema and smooth finish.", visualPrompt: "Macro espresso pour in warm lighting." },
          { speaker: "Narrator", gender: "male", tone: "narrator", language: "EN", text: "Single-origin beans delivered fresh every single week.", visualPrompt: "Coffee beans rotating in moody studio." },
          { speaker: "Zayd", gender: "male", tone: "energetic", language: "EN", text: "Brew better mornings — tap to order.", visualPrompt: "Minimal coffee packshot end card." }
        ]
      },
      tech: {
        "UR/EN": [
          { speaker: "Narrator", gender: "male", tone: "narrator", language: "EN", text: "Engineered for silence. Tuned for studio-grade clarity.", visualPrompt: "Sleek matte tech product reveal with crisp blue rim light." },
          { speaker: "Nora", gender: "female", tone: "calm", language: "Roman UR", text: "Din bhar ka comfort aur crystal-clear audio — har call, har track.", visualPrompt: "Macro product texture with smooth light sweep." },
          { speaker: "Zayd", gender: "male", tone: "energetic", language: "EN", text: "Pre-orders drop Friday. Don't miss out.", visualPrompt: "Hero end-card with subtle LED pulse." }
        ],
        UR: [
          { speaker: "Narrator", gender: "male", tone: "narrator", language: "UR", text: "کرسٹل کلیئر آواز اور جدید ڈیزائن۔", visualPrompt: "Sleek gadget reveal in dark studio." },
          { speaker: "Nora", gender: "female", tone: "calm", language: "UR", text: "طویل بیٹری ٹائم اور بے مثال آرام۔", visualPrompt: "Macro metallic detail sweep." },
          { speaker: "Zayd", gender: "male", tone: "energetic", language: "UR", text: "آج ہی پری آرڈر کریں!", visualPrompt: "Minimal tech end card." }
        ],
        EN: [
          { speaker: "Narrator", gender: "male", tone: "narrator", language: "EN", text: "Engineered for silence. Tuned for pure studio detail.", visualPrompt: "Matte black gadget rotating in soft rim light." },
          { speaker: "Nora", gender: "female", tone: "calm", language: "EN", text: "Forty-hour battery meets featherlight comfort.", visualPrompt: "Acoustic detail macro with light sweep." },
          { speaker: "Zayd", gender: "male", tone: "energetic", language: "EN", text: "Pre-orders drop this Friday. Reserve yours now.", visualPrompt: "Minimal launch end card." }
        ]
      },
      studio: {
        "UR/EN": [
          { speaker: "Ayesha", gender: "female", tone: "warm", language: "EN", text: "Stop scrolling — your next favorite upgrade is right here.", visualPrompt: "Clean high-contrast hero reveal in studio lighting." },
          { speaker: "Narrator", gender: "male", tone: "narrator", language: "Roman UR", text: "Behtareen quality aur modern design — aapke rozana ke liye banaya gaya.", visualPrompt: "Smooth orbiting product showcase with warm rim light." },
          { speaker: "Zayd", gender: "male", tone: "energetic", language: "UR", text: "ابھی آرڈر کریں اور فرق خود محسوس کریں!", visualPrompt: "Crisp final CTA packshot." }
        ],
        UR: [
          { speaker: "Ayesha", gender: "female", tone: "warm", language: "UR", text: "اپنے برانڈ کی نئی اور شاندار پہچان دیکھیں۔", visualPrompt: "Clean studio opening shot." },
          { speaker: "Narrator", gender: "male", tone: "narrator", language: "UR", text: "معیار، خوبصورتی اور اعتماد ایک ہی جگہ۔", visualPrompt: "Smooth macro showcase." },
          { speaker: "Zayd", gender: "male", tone: "energetic", language: "UR", text: "مزید جاننے کے لیے آج ہی رابطہ کریں!", visualPrompt: "Final CTA card." }
        ],
        EN: [
          { speaker: "Ayesha", gender: "female", tone: "warm", language: "EN", text: "Built to stop the scroll in the very first second.", visualPrompt: "Dynamic studio hero opening." },
          { speaker: "Narrator", gender: "male", tone: "narrator", language: "EN", text: "Clean storytelling paired with effortless studio polish.", visualPrompt: "Smooth macro dolly reveal." },
          { speaker: "Zayd", gender: "male", tone: "energetic", language: "EN", text: "Discover more and launch yours today.", visualPrompt: "Clean brand end card." }
        ]
      }
    };

    const langKey = templates[theme][voiceMode] ? voiceMode : "UR/EN";
    const rows = templates[theme][langKey];
    const perLine = Number((totalDur / rows.length).toFixed(1));

    draftLines = rows.map((row, idx) => {
      const preset = pickVoicePreset(voices, {
        gender: row.gender,
        tone: row.tone,
        preferredProvider: preferredTtsProvider,
        usedIds
      });
      if (preset) usedIds.add(preset.id);
      return {
        id: "l-" + uuidv4().slice(0, 8),
        sceneIndex: idx + 1,
        speaker: row.speaker,
        gender: row.gender,
        tone: row.tone,
        language: row.language,
        voicePresetId: preset?.id || "",
        text: row.text,
        visualPrompt: row.visualPrompt,
        durationEst: Math.max(1.8, perLine),
        duration: null,
        audioUrl: null,
        providerUsed: null,
        status: "pending"
      };
    });
  }

  return {
    provider: "mock",
    theme,
    title: String(prompt || "AI Reel").replace(/\r?\n/g, " ").slice(0, 36).trim(),
    scriptLines: draftLines
  };
}

function buildLlmSystemPrompt({ duration, aspect, voiceMode, voices }) {
  const voiceSummary = voices.slice(0, 20).map(v => `${v.id} (${v.name}, ${v.provider}, ${v.gender}, ${v.tone})`).join("; ");
  return [
    "You are Bajwa AI Studio's expert video director and bilingual (Urdu, Roman Urdu, English) multi-voice scriptwriter.",
    `Target duration: ~${duration} seconds. Aspect ratio: ${aspect}. Preferred voice mode: ${voiceMode}.`,
    "Parse the user's natural language command into 2 to 5 concise, high-impact scenes/dialogue lines.",
    "Assign DISTINCT voices to different speakers/roles using ONLY voicePresetId values from this list:",
    voiceSummary,
    "Return STRICT JSON ONLY with this exact schema:",
    `{
  "title": "short 3-5 word title",
  "theme": "oil|perfume|coffee|tech|studio",
  "lines": [
    {
      "speaker": "Ayesha",
      "gender": "female|male",
      "tone": "warm|narrator|energetic|calm",
      "language": "UR|Roman UR|EN",
      "voicePresetId": "exact id from list",
      "text": "spoken line in Urdu script, Roman Urdu, or English",
      "visualPrompt": "vivid cinematic visual description for video generation",
      "durationEst": 3.2
    }
  ]
}`
  ].join("\n");
}

function normalizeLlmJson(parsed, voices, preferredTtsProvider, fallbackPrompt) {
  const rawLines = Array.isArray(parsed?.lines) ? parsed.lines : [];
  if (rawLines.length === 0) throw new Error("LLM returned empty lines array");

  const validIds = new Set(voices.map(v => v.id));
  const usedIds = new Set();

  const scriptLines = rawLines.slice(0, 6).map((l, idx) => {
    const gender = l.gender === "female" ? "female" : "male";
    const tone = ["warm", "narrator", "energetic", "calm"].includes(l.tone) ? l.tone : "narrator";
    let voicePresetId = validIds.has(l.voicePresetId) ? l.voicePresetId : "";
    if (!voicePresetId) {
      const picked = pickVoicePreset(voices, { gender, tone, preferredProvider: preferredTtsProvider, usedIds });
      voicePresetId = picked?.id || "";
    }
    if (voicePresetId) usedIds.add(voicePresetId);
    const text = String(l.text || "").trim();
    return {
      id: "l-" + uuidv4().slice(0, 8),
      sceneIndex: idx + 1,
      speaker: String(l.speaker || `Speaker ${idx + 1}`).trim(),
      gender,
      tone,
      language: ["UR", "Roman UR", "EN"].includes(l.language) ? l.language : detectLanguage(text),
      voicePresetId,
      text,
      visualPrompt: String(l.visualPrompt || `Cinematic scene for ${text.slice(0, 50)}`).trim(),
      durationEst: Math.max(1.8, Math.min(12, Number(l.durationEst) || 3.2)),
      duration: null,
      audioUrl: null,
      providerUsed: null,
      status: "pending"
    };
  });

  return {
    title: String(parsed.title || fallbackPrompt.slice(0, 34)).trim(),
    theme: ["oil", "perfume", "coffee", "tech", "studio"].includes(parsed.theme) ? parsed.theme : detectTheme(fallbackPrompt),
    scriptLines
  };
}

async function callOpenAiScript(apiKey, model, sysPrompt, userPrompt) {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: model || "gpt-4o-mini",
      response_format: { type: "json_object" },
      temperature: 0.7,
      messages: [
        { role: "system", content: sysPrompt },
        { role: "user", content: userPrompt }
      ]
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI HTTP ${res.status}: ${errText.slice(0, 220)}`);
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content || "";
  return JSON.parse(content);
}

async function callGeminiScript(apiKey, model, sysPrompt, userPrompt) {
  const m = model || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: sysPrompt }] },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.7
      }
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 220)}`);
  }
  const data = await res.json();
  const content = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  return JSON.parse(content);
}

async function planScript({ prompt, duration = 10, aspect = "9:16", voiceMode = "UR/EN", config, voices }) {
  const pref = config.providerPrefs?.script || "auto";
  const preferredTts = determinePreferredTtsProvider(config);
  const sysPrompt = buildLlmSystemPrompt({ duration, aspect, voiceMode, voices });
  const errors = [];

  const order = pref === "openai"
    ? ["openai"]
    : pref === "gemini"
    ? ["gemini"]
    : pref === "mock"
    ? []
    : ["openai", "gemini"];

  for (const p of order) {
    if (p === "openai" && config.apiKeys?.openai) {
      try {
        const raw = await callOpenAiScript(config.apiKeys.openai, config.providerPrefs?.openaiModel, sysPrompt, prompt);
        return { ...normalizeLlmJson(raw, voices, preferredTts, prompt), provider: "openai", warning: null };
      } catch (err) {
        errors.push(`OpenAI: ${err.message}`);
      }
    }
    if (p === "gemini" && config.apiKeys?.gemini) {
      try {
        const raw = await callGeminiScript(config.apiKeys.gemini, config.providerPrefs?.geminiModel, sysPrompt, prompt);
        return { ...normalizeLlmJson(raw, voices, preferredTts, prompt), provider: "gemini", warning: null };
      } catch (err) {
        errors.push(`Gemini: ${err.message}`);
      }
    }
  }

  const local = localPlanScript({ prompt, duration, voiceMode, aspect, voices, preferredTtsProvider: preferredTts });
  return {
    ...local,
    warning: errors.length ? `Used local fallback (${errors.join(" | ")})` : null
  };
}

module.exports = {
  planScript,
  detectLanguage,
  detectTheme,
  pickVoicePreset
};
