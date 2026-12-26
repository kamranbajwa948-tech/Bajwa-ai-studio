const fs = require("fs");
const path = require("path");
const { probeDuration, synthesizeMockToneAudio, computeWaveformPeaks } = require("../ffmpeg");

async function generateElevenLabsMp3({ apiKey, voiceId, text, modelId, outputPath }) {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
    method: "POST",
    headers: {
      "xi-api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "audio/mpeg"
    },
    body: JSON.stringify({
      text,
      model_id: modelId || "eleven_multilingual_v2",
      voice_settings: {
        stability: 0.45,
        similarity_boost: 0.78,
        style: 0.35,
        use_speaker_boost: true
      }
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`ElevenLabs HTTP ${res.status}: ${errText.slice(0, 220)}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 256) throw new Error("ElevenLabs returned empty audio buffer");
  fs.writeFileSync(outputPath, buf);
  return {
    provider: "elevenlabs",
    duration: await probeDuration(outputPath),
    peaks: await computeWaveformPeaks(outputPath, 64)
  };
}

async function generateOpenAiMp3({ apiKey, voiceId, text, modelId, tone, language, outputPath }) {
  const validVoices = ["alloy", "ash", "ballad", "coral", "echo", "fable", "nova", "onyx", "sage", "shimmer", "verse"];
  const chosenVoice = validVoices.includes(voiceId) ? voiceId : "nova";
  const model = modelId || "gpt-4o-mini-tts";
  const payload = {
    model,
    voice: chosenVoice,
    input: text,
    response_format: "mp3"
  };
  if (model.includes("gpt-4o")) {
    payload.instructions = `Speak in a natural ${tone || "warm"} commercial voice matching the language (${language || "multilingual Urdu/English"}).`;
  }

  const res = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI TTS HTTP ${res.status}: ${errText.slice(0, 220)}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 256) throw new Error("OpenAI TTS returned empty audio buffer");
  fs.writeFileSync(outputPath, buf);
  return {
    provider: "openai",
    duration: await probeDuration(outputPath),
    peaks: await computeWaveformPeaks(outputPath, 64)
  };
}

function estimateSpeechDuration(text) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean).length;
  return Number(Math.max(1.8, Math.min(18, words * 0.42 + 0.8)).toFixed(1));
}

async function synthesizeLineAudio({ text, voicePreset, config, outputPath, fallbackDuration }) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const pref = config.providerPrefs?.tts || "auto";
  const voiceProvider = voicePreset?.provider || "mock";
  const errors = [];

  // Determine exact attempt order: explicit voice provider first when key exists, then user preference, then mock
  const attempts = [];
  if (pref !== "mock") {
    if (pref === "elevenlabs" && config.apiKeys?.elevenlabs) {
      attempts.push({ provider: "elevenlabs", voiceId: voiceProvider === "elevenlabs" ? voicePreset.voiceId : "9BWtsMINqrJLrRacOk9x" });
    } else if (pref === "openai" && config.apiKeys?.openai) {
      attempts.push({ provider: "openai", voiceId: voiceProvider === "openai" ? voicePreset.voiceId : (voicePreset?.gender === "female" ? "nova" : "onyx") });
    } else {
      // Auto mode: honor the assigned voice's provider first if its key is configured
      if (voiceProvider === "elevenlabs" && config.apiKeys?.elevenlabs) {
        attempts.push({ provider: "elevenlabs", voiceId: voicePreset.voiceId });
      }
      if (voiceProvider === "openai" && config.apiKeys?.openai) {
        attempts.push({ provider: "openai", voiceId: voicePreset.voiceId });
      }
      if (config.apiKeys?.elevenlabs && !attempts.some(a => a.provider === "elevenlabs")) {
        attempts.push({ provider: "elevenlabs", voiceId: voicePreset?.gender === "female" ? "9BWtsMINqrJLrRacOk9x" : "nPczCjzI2devNBz1zQrb" });
      }
      if (config.apiKeys?.openai && !attempts.some(a => a.provider === "openai")) {
        attempts.push({ provider: "openai", voiceId: voicePreset?.gender === "female" ? "nova" : "onyx" });
      }
    }
  }

  for (const a of attempts) {
    try {
      if (a.provider === "elevenlabs") {
        return {
          ...(await generateElevenLabsMp3({
            apiKey: config.apiKeys.elevenlabs,
            voiceId: a.voiceId,
            text,
            modelId: config.providerPrefs?.elevenlabsModel,
            outputPath
          })),
          warning: null
        };
      }
      if (a.provider === "openai") {
        return {
          ...(await generateOpenAiMp3({
            apiKey: config.apiKeys.openai,
            voiceId: a.voiceId,
            text,
            modelId: config.providerPrefs?.openaiTtsModel,
            tone: voicePreset?.tone,
            language: voicePreset?.languages?.join(", "),
            outputPath
          })),
          warning: null
        };
      }
    } catch (err) {
      errors.push(`${a.provider}: ${err.message}`);
    }
  }

  // Always fallback cleanly to real FFmpeg-synthesized playable MP3 distinct per speaker
  const estDur = Number(fallbackDuration) || estimateSpeechDuration(text);
  const { duration } = await synthesizeMockToneAudio(outputPath, estDur, {
    gender: voicePreset?.gender || "male",
    tone: voicePreset?.tone || "narrator",
    pitchHz: voicePreset?.pitchHz
  });
  const peaks = await computeWaveformPeaks(outputPath, 64);

  return {
    provider: "mock",
    duration: duration || estDur,
    peaks,
    warning: errors.length ? `Fallback to mock MP3 (${errors.join(" | ")})` : null
  };
}

async function fetchElevenLabsVoices(apiKey) {
  const res = await fetch("https://api.elevenlabs.io/v1/voices", {
    headers: { "xi-api-key": apiKey }
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`ElevenLabs HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }
  const data = await res.json();
  return (data.voices || []).map(v => ({
    id: `el-${v.voice_id.slice(0, 10)}`,
    name: v.name,
    provider: "elevenlabs",
    voiceId: v.voice_id,
    gender: (v.labels?.gender || "").toLowerCase().includes("female") ? "female" : "male",
    tone: (v.labels?.description || v.labels?.use_case || "warm").split(/[,\s]+/)[0].toLowerCase() || "warm",
    languages: ["UR", "Roman UR", "EN"],
    roleTag: v.labels?.use_case || v.category || "ElevenLabs",
    pitchHz: (v.labels?.gender || "").toLowerCase().includes("female") ? 315 : 195,
    isDefault: false
  }));
}

module.exports = {
  synthesizeLineAudio,
  fetchElevenLabsVoices,
  estimateSpeechDuration
};
