const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { renderClipFromImageOrTheme, probeDuration } = require("../ffmpeg");

function fileToDataUri(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const ext = path.extname(filePath).toLowerCase().replace(".", "");
  const mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  const b64 = fs.readFileSync(filePath).toString("base64");
  return `data:${mime};base64,${b64}`;
}

async function downloadToFile(url, outputPath) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed downloading video HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(outputPath, buf);
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function createKlingJwt(ak, sk) {
  const b64u = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const header = b64u({ alg: "HS256", typ: "JWT" });
  const payload = b64u({ iss: ak, exp: now + 1800, nbf: now - 5 });
  const sig = crypto.createHmac("sha256", sk).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${sig}`;
}

function getRunwayRatio(aspect) {
  if (aspect === "16:9") return "1280:720";
  if (aspect === "1:1") return "960:960";
  return "720:1280";
}

async function generateRunwayClip({ apiKey, prompt, imagePath, duration, aspect, outputPath }) {
  const ratio = getRunwayRatio(aspect);
  const dur = Number(duration) >= 8 ? 10 : 5;
  const hasImg = imagePath && fs.existsSync(imagePath);
  const endpoint = hasImg
    ? "https://api.dev.runwayml.com/v1/image_to_video"
    : "https://api.dev.runwayml.com/v1/text_to_video";

  const body = hasImg
    ? { model: "gen4_turbo", promptImage: fileToDataUri(imagePath), promptText: prompt, ratio, duration: dur }
    : { model: "gen4_turbo", promptText: prompt, ratio, duration: dur };

  const startRes = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "X-Runway-Version": "2024-11-06",
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
  if (!startRes.ok) {
    const t = await startRes.text();
    throw new Error(`Runway HTTP ${startRes.status}: ${t.slice(0, 220)}`);
  }
  const { id } = await startRes.json();
  if (!id) throw new Error("Runway returned no task id");

  for (let i = 0; i < 45; i++) {
    await sleep(4000);
    const poll = await fetch(`https://api.dev.runwayml.com/v1/tasks/${id}`, {
      headers: { Authorization: `Bearer ${apiKey}`, "X-Runway-Version": "2024-11-06" }
    });
    if (!poll.ok) continue;
    const data = await poll.json();
    if (data.status === "SUCCEEDED" && data.output?.[0]) {
      await downloadToFile(data.output[0], outputPath);
      return { provider: "runway", duration: await probeDuration(outputPath) || dur };
    }
    if (data.status === "FAILED") {
      throw new Error(`Runway task failed: ${data.failure || "unknown error"}`);
    }
  }
  throw new Error("Runway task timed out");
}

async function generateKlingClip({ apiKey, prompt, imagePath, duration, aspect, outputPath }) {
  // Accept either a raw Bearer token OR "accessKey:secretKey" for official HS256 JWT auth
  const token = apiKey.includes(":")
    ? createKlingJwt(...apiKey.split(":").map(s => s.trim()))
    : apiKey.trim();

  const hasImg = imagePath && fs.existsSync(imagePath);
  const endpoint = hasImg
    ? "https://api.klingai.com/v1/videos/image2video"
    : "https://api.klingai.com/v1/videos/text2video";

  const body = {
    model_name: "kling-v1-6",
    prompt,
    duration: Number(duration) >= 8 ? "10" : "5",
    aspect_ratio: aspect === "16:9" ? "16:9" : aspect === "1:1" ? "1:1" : "9:16"
  };
  if (hasImg) body.image = fs.readFileSync(imagePath).toString("base64");

  const startRes = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!startRes.ok) {
    const t = await startRes.text();
    throw new Error(`Kling HTTP ${startRes.status}: ${t.slice(0, 220)}`);
  }
  const startData = await startRes.json();
  const taskId = startData?.data?.task_id;
  if (!taskId) throw new Error("Kling returned no task_id");

  const pollUrl = `${endpoint}/${encodeURIComponent(taskId)}`;
  for (let i = 0; i < 45; i++) {
    await sleep(4000);
    const poll = await fetch(pollUrl, { headers: { Authorization: `Bearer ${token}` } });
    if (!poll.ok) continue;
    const pData = await poll.json();
    const st = pData?.data?.task_status;
    if (st === "succeed") {
      const videoUrl = pData?.data?.task_result?.videos?.[0]?.url;
      if (videoUrl) {
        await downloadToFile(videoUrl, outputPath);
        return { provider: "kling", duration: await probeDuration(outputPath) || Number(body.duration) };
      }
    }
    if (st === "failed") throw new Error(`Kling task failed: ${pData?.data?.task_status_msg || "error"}`);
  }
  throw new Error("Kling task timed out");
}

async function generateReplicateClip({ apiKey, model, prompt, imagePath, aspect, outputPath }) {
  const modelSlug = (model || "minimax/video-01").trim();
  const input = { prompt };
  if (imagePath && fs.existsSync(imagePath)) input.first_frame_image = fileToDataUri(imagePath);
  if (modelSlug.includes("kling")) input.aspect_ratio = aspect;

  const startRes = await fetch(`https://api.replicate.com/v1/models/${modelSlug}/predictions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ input })
  });
  if (!startRes.ok) {
    const t = await startRes.text();
    throw new Error(`Replicate HTTP ${startRes.status}: ${t.slice(0, 220)}`);
  }
  let pred = await startRes.json();
  const pollUrl = pred?.urls?.get;
  if (!pollUrl) throw new Error("Replicate returned no prediction URL");

  for (let i = 0; i < 45; i++) {
    if (pred.status === "succeeded") {
      const outUrl = Array.isArray(pred.output) ? pred.output[0] : pred.output;
      if (typeof outUrl === "string") {
        await downloadToFile(outUrl, outputPath);
        return { provider: "replicate", duration: await probeDuration(outputPath) || 5 };
      }
    }
    if (pred.status === "failed" || pred.status === "canceled") {
      throw new Error(`Replicate failed: ${pred.error || pred.status}`);
    }
    await sleep(4000);
    const poll = await fetch(pollUrl, { headers: { Authorization: `Bearer ${apiKey}` } });
    if (poll.ok) pred = await poll.json();
  }
  throw new Error("Replicate prediction timed out");
}

async function generateVideoClip({ prompt, imagePath, durationSec, aspect, theme, caption, zoomDir, config, outputPath }) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const pref = config.providerPrefs?.video || "auto";
  const errors = [];

  const order = pref === "mock"
    ? []
    : pref === "runway"
    ? ["runway"]
    : pref === "kling"
    ? ["kling"]
    : pref === "replicate"
    ? ["replicate"]
    : ["runway", "kling", "replicate"];

  for (const p of order) {
    if (p === "runway" && config.apiKeys?.runway) {
      try {
        return {
          ...(await generateRunwayClip({
            apiKey: config.apiKeys.runway,
            prompt,
            imagePath,
            duration: durationSec,
            aspect,
            outputPath
          })),
          warning: null
        };
      } catch (err) {
        errors.push(`Runway: ${err.message}`);
      }
    }
    if (p === "kling" && config.apiKeys?.kling) {
      try {
        return {
          ...(await generateKlingClip({
            apiKey: config.apiKeys.kling,
            prompt,
            imagePath,
            duration: durationSec,
            aspect,
            outputPath
          })),
          warning: null
        };
      } catch (err) {
        errors.push(`Kling: ${err.message}`);
      }
    }
    if (p === "replicate" && config.apiKeys?.replicate) {
      try {
        return {
          ...(await generateReplicateClip({
            apiKey: config.apiKeys.replicate,
            model: config.providerPrefs?.replicateModel,
            prompt,
            imagePath,
            aspect,
            outputPath
          })),
          warning: null
        };
      } catch (err) {
        errors.push(`Replicate: ${err.message}`);
      }
    }
  }

  // Fallback: render smooth H.264 MP4 clip locally via FFmpeg using uploaded image or styled theme card
  const { duration } = await renderClipFromImageOrTheme({
    imagePath,
    outputPath,
    durationSec,
    aspect,
    resolution: config.settings?.resolution || "720p",
    fps: config.settings?.fps || 30,
    theme,
    caption,
    zoomDir
  });

  return {
    provider: imagePath ? "local-ffmpeg-img" : "local-ffmpeg",
    duration,
    warning: errors.length ? `Rendered locally with FFmpeg (${errors.join(" | ")})` : null
  };
}

module.exports = {
  generateVideoClip
};
