const { execFile } = require("child_process");
const fs = require("fs");
const path = require("path");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);

function getDimensions(aspect = "9:16", resolution = "720p") {
  const high = resolution === "1080p" || resolution === "4k";
  if (aspect === "16:9") return high ? { w: 1280, h: 720 } : { w: 960, h: 540 };
  if (aspect === "1:1") return high ? { w: 1080, h: 1080 } : { w: 720, h: 720 };
  return high ? { w: 720, h: 1280 } : { w: 540, h: 960 };
}

async function runFfmpeg(args, timeoutMs = 120000) {
  try {
    const { stdout, stderr } = await execFileAsync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], {
      timeout: timeoutMs,
      maxBuffer: 25 * 1024 * 1024
    });
    return { stdout, stderr };
  } catch (err) {
    const msg = err.stderr || err.message || "FFmpeg failed";
    throw new Error(`FFmpeg error: ${msg.slice(0, 400)}`);
  }
}

async function probeDuration(filePath) {
  try {
    const { stdout } = await execFileAsync("ffprobe", [
      "-v", "error",
      "-show_entries", "format=duration",
      "-of", "default=noprint_wrappers=1:nokey=1",
      filePath
    ], { timeout: 15000 });
    const d = parseFloat(stdout.trim());
    return Number.isFinite(d) && d > 0 ? Number(d.toFixed(2)) : 0;
  } catch {
    return 0;
  }
}

async function computeWaveformPeaks(audioPath, barCount = 96) {
  if (!fs.existsSync(audioPath)) return Array(barCount).fill(0.15);
  try {
    const { stdout } = await execFileAsync("ffmpeg", [
      "-v", "error",
      "-i", audioPath,
      "-ac", "1",
      "-ar", "8000",
      "-f", "s16le",
      "pipe:1"
    ], { encoding: "buffer", maxBuffer: 32 * 1024 * 1024, timeout: 25000 });

    if (!stdout || stdout.length < 4) return Array(barCount).fill(0.15);
    const totalSamples = Math.floor(stdout.length / 2);
    const chunkSize = Math.max(1, Math.floor(totalSamples / barCount));
    const peaks = [];
    let maxPeak = 0.001;

    for (let i = 0; i < barCount; i++) {
      const start = i * chunkSize;
      const end = Math.min(totalSamples, start + chunkSize);
      let sumSq = 0;
      let count = 0;
      for (let j = start; j < end; j++) {
        const sample = stdout.readInt16LE(j * 2) / 32768;
        sumSq += sample * sample;
        count++;
      }
      const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
      peaks.push(rms);
      if (rms > maxPeak) maxPeak = rms;
    }

    return peaks.map(p => Number(Math.max(0.08, Math.min(0.98, (p / maxPeak) * 0.92 + 0.05)).toFixed(3)));
  } catch {
    return Array(barCount).fill(0.2);
  }
}

/**
 * Generates a real, pleasant, distinct-pitch MP3 track representing a speaker's
 * cadence (with syllable-like pulsing amplitude envelope) for offline mock mode.
 */
async function synthesizeMockToneAudio(outputPath, durationSec = 3.2, opts = {}) {
  const dur = Math.max(1.0, Math.min(25, Number(durationSec) || 3.0));
  const baseHz = Number(opts.pitchHz) || (opts.gender === "female" ? 310 : 195);
  const pulseRate = opts.tone === "energetic" ? 5.2 : opts.tone === "calm" ? 2.6 : 3.8;
  const f1 = baseHz;
  const f2 = Number((baseHz * 1.25).toFixed(1));
  const f3 = Number((baseHz * 1.5).toFixed(1));

  // Soft chordal syllable-cadence envelope so each speaker sounds distinctly musical & speech-paced
  const expr =
    `0.16*sin(2*PI*${f1}*t)+0.09*sin(2*PI*${f2}*t)+0.06*sin(2*PI*${f3}*t)` +
    `*(0.42+0.58*max(0,sin(2*PI*${pulseRate}*t)))` +
    `*(0.7+0.3*sin(2*PI*0.9*t))`;

  await runFfmpeg([
    "-f", "lavfi",
    "-i", `aevalsrc='${expr}':s=44100:d=${dur}`,
    "-af", `lowpass=f=1800,afade=t=in:st=0:d=0.08,afade=t=out:st=${Math.max(0.1, dur - 0.14).toFixed(2)}:d=0.12`,
    "-ac", "2",
    "-ar", "44100",
    "-c:a", "libmp3lame",
    "-b:a", "128k",
    outputPath
  ]);

  const actualDuration = await probeDuration(outputPath);
  return { duration: actualDuration || dur };
}

/**
 * Stitches an ordered list of MP3 line tracks into a single normalized stereo MP3
 * with a crisp configurable silence gap between speakers.
 */
async function stitchAudioLines(linePaths, outputPath, gapMs = 280) {
  const valid = linePaths.filter(p => p && fs.existsSync(p));
  if (valid.length === 0) throw new Error("No audio files available to stitch.");

  const gapSec = Math.max(0, Math.min(2000, Number(gapMs) || 280)) / 1000;
  const inputs = [];
  const filterParts = [];
  const concatRefs = [];

  valid.forEach((fp, idx) => {
    inputs.push("-i", fp);
    filterParts.push(`[${idx}:a]aformat=sample_rates=44100:channel_layouts=stereo,apad=pad_dur=${idx < valid.length - 1 ? gapSec : 0}[a${idx}]`);
    concatRefs.push(`[a${idx}]`);
  });

  const filter = `${filterParts.join(";")};${concatRefs.join("")}concat=n=${valid.length}:v=0:a=1,loudnorm=I=-16:TP=-1.5:LRA=11[out]`;

  await runFfmpeg([
    ...inputs,
    "-filter_complex", filter,
    "-map", "[out]",
    "-c:a", "libmp3lame",
    "-b:a", "160k",
    "-ar", "44100",
    "-ac", "2",
    outputPath
  ]);

  const duration = await probeDuration(outputPath);
  const peaks = await computeWaveformPeaks(outputPath, 96);
  return { duration, peaks };
}

function escapeDrawtext(text) {
  return String(text || "")
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/:/g, "\\:")
    .replace(/%/g, "\\%")
    .replace(/\r?\n/g, " ");
}

function getThemeColors(theme = "oil") {
  const map = {
    oil: { bg: "0x24170a", accent: "0xe8b04b", bar: "0xc47d1e" },
    perfume: { bg: "0x1b1218", accent: "0xd8a865", bar: "0x8f5f28" },
    coffee: { bg: "0x1f140e", accent: "0xd49a6a", bar: "0x6f4326" },
    tech: { bg: "0x0f1724", accent: "0x58b4ff", bar: "0x2563eb" },
    studio: { bg: "0x14171d", accent: "0xe5e7eb", bar: "0x4b5563" }
  };
  return map[theme] || map.studio;
}

/**
 * Renders a real H.264 MP4 clip from either an uploaded image (with smooth Ken Burns motion)
 * or a styled studio background card matching the theme palette.
 */
async function renderClipFromImageOrTheme({
  imagePath = null,
  outputPath,
  durationSec = 3.5,
  aspect = "9:16",
  resolution = "720p",
  fps = 30,
  theme = "oil",
  caption = "",
  zoomDir = "in"
}) {
  const { w, h } = getDimensions(aspect, resolution);
  const dur = Math.max(1.2, Math.min(30, Number(durationSec) || 3.5));
  const totalFrames = Math.max(1, Math.round(dur * fps));
  const pal = getThemeColors(theme);

  // Only burn ASCII/Latin captions via drawtext to avoid missing-glyph boxes in headless Linux fonts;
  // Urdu captions still render cleanly in the frontend HTML overlay!
  const isLatinCaption = caption && !/[\u0600-\u06FF]/.test(caption);
  const fontFile = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf";
  const canDrawText = isLatinCaption && fs.existsSync(fontFile);
  const safeCap = canDrawText ? escapeDrawtext(caption.slice(0, 62)) : "";

  const drawTextFilter = safeCap
    ? `,drawtext=fontfile='${fontFile}':text='${safeCap}':fontcolor=white:fontsize=${Math.round(Math.min(w, h) * 0.042)}:box=1:boxcolor=black@0.58:boxborderw=14:x=(w-text_w)/2:y=h*0.76`
    : "";

  if (imagePath && fs.existsSync(imagePath)) {
    const zoomExpr = zoomDir === "out"
      ? `if(eq(on,1),1.16,max(1.0,zoom-0.0014))`
      : `min(1.16,zoom+0.0014)`;
    const vf = [
      `scale=${w * 2}:${h * 2}:force_original_aspect_ratio=increase`,
      `crop=${w * 2}:${h * 2}`,
      `zoompan=z='${zoomExpr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${w}x${h}:fps=${fps}`,
      `fade=t=in:st=0:d=0.2,fade=t=out:st=${Math.max(0.1, dur - 0.2).toFixed(2)}:d=0.2`,
      `format=yuv420p${drawTextFilter}`
    ].join(",");

    await runFfmpeg([
      "-loop", "1",
      "-i", imagePath,
      "-vf", vf,
      "-t", String(dur),
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", "23",
      "-pix_fmt", "yuv420p",
      "-movflags", "+faststart",
      outputPath
    ]);
  } else {
    // Rich studio backdrop with animated accent bar and fade
    const vf = [
      `drawbox=x=0:y=ih-10:w='iw*min(1,t/${dur})':h=10:color=${pal.accent}:t=fill`,
      `drawbox=x=iw*0.14:y=ih*0.18:w=iw*0.72:h=ih*0.44:color=${pal.bar}@0.28:t=fill`,
      `fade=t=in:st=0:d=0.25,fade=t=out:st=${Math.max(0.1, dur - 0.25).toFixed(2)}:d=0.25`,
      `format=yuv420p${drawTextFilter}`
    ].join(",");

    await runFfmpeg([
      "-f", "lavfi",
      "-i", `color=c=${pal.bg}:s=${w}x${h}:r=${fps}:d=${dur}`,
      "-vf", vf,
      "-t", String(dur),
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", "23",
      "-pix_fmt", "yuv420p",
      "-movflags", "+faststart",
      outputPath
    ]);
  }

  return { duration: await probeDuration(outputPath) || dur };
}

/**
 * Merges ordered video clips + optional stitched MP3 voiceover track into a single
 * web-playable H.264/AAC MP4 with +faststart.
 */
async function mergeFinalVideo(clipPaths, audioPath, outputPath, opts = {}) {
  const validClips = clipPaths.filter(p => p && fs.existsSync(p));
  if (validClips.length === 0) throw new Error("No video clips available to merge.");

  const { w, h } = getDimensions(opts.aspect || "9:16", opts.resolution || "720p");
  const fps = Number(opts.fps) || 30;
  const hasAudio = audioPath && fs.existsSync(audioPath);

  const inputs = [];
  const normParts = [];
  const concatRefs = [];

  validClips.forEach((fp, idx) => {
    inputs.push("-i", fp);
    normParts.push(
      `[${idx}:v]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,fps=${fps},format=yuv420p[v${idx}]`
    );
    concatRefs.push(`[v${idx}]`);
  });

  if (hasAudio) inputs.push("-i", audioPath);

  const filter = `${normParts.join(";")};${concatRefs.join("")}concat=n=${validClips.length}:v=1:a=0[vout]`;

  const args = [
    ...inputs,
    "-filter_complex", filter,
    "-map", "[vout]"
  ];

  if (hasAudio) {
    const audioIdx = validClips.length;
    args.push("-map", `${audioIdx}:a:0`, "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-shortest");
  }

  args.push(
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-crf", "22",
    "-pix_fmt", "yuv420p",
    "-movflags", "+faststart",
    outputPath
  );

  await runFfmpeg(args, 180000);
  const duration = await probeDuration(outputPath);
  return { duration };
}

module.exports = {
  getDimensions,
  probeDuration,
  computeWaveformPeaks,
  synthesizeMockToneAudio,
  stitchAudioLines,
  renderClipFromImageOrTheme,
  mergeFinalVideo
};
