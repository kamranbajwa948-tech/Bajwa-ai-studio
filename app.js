(() => {
  "use strict";

  const TOOLS = [
    {
      id: "command",
      label: "Command Chat (Smart)",
      subtitle: "Enter a natural language prompt or Speaker: Dialogue lines. Auto-assigns distinct voices, synthesizes real MP3 audio, and exports merged MP4.",
      icon: `<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>`
    },
    {
      id: "text2video",
      label: "Text → Video",
      subtitle: "Generate individual video scenes via Runway, Kling, Replicate, or local FFmpeg fallback.",
      icon: `<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9h6M7 13h4"/><polygon points="15 10 18.5 12 15 14 15 10" fill="currentColor" stroke="none"/>`
    },
    {
      id: "img2video",
      label: "Image → Video",
      subtitle: "Upload Img 1 / Img 2 directly to the server, preview them inside the player, and animate them into H.264 MP4 clips.",
      icon: `<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>`
    },
    {
      id: "voiceover",
      label: "AI Voiceover (UR/EN)",
      subtitle: "Multi-voice studio with Urdu, Roman Urdu & English line overrides, Voice Library, ElevenLabs sync, per-line MP3 generation, and stitching.",
      icon: `<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/>`
    },
    {
      id: "timeline",
      label: "Timeline / Merge",
      subtitle: "Manage video clips synced to multi-speaker voiceover timing, render individual clips, and merge into final MP4.",
      icon: `<rect x="3" y="4" width="18" height="4" rx="1"/><rect x="3" y="10" width="11" height="4" rx="1"/><rect x="16" y="10" width="5" height="4" rx="1"/><rect x="3" y="16" width="14" height="4" rx="1"/>`
    },
    {
      id: "history",
      label: "History / Exports",
      subtitle: "Search, reload, duplicate, delete, or download your rendered Bajwa AI Studio MP4 projects.",
      icon: `<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>`
    }
  ];

  const PRESETS = [
    {
      id: "tiktok",
      label: "TikTok / Reels (9:16)",
      aspect: "9:16",
      duration: 10,
      voiceMode: "UR/EN",
      prompt: "Make a 10s reel for organic argan hair oil with warm female host intro in English, male narrator benefit in Urdu, and energetic Roman Urdu CTA."
    },
    {
      id: "youtube",
      label: "YouTube (16:9)",
      aspect: "16:9",
      duration: 15,
      voiceMode: "EN",
      prompt: "Create a 15s YouTube launch video for wireless earbuds with deep narrator opening, calm female detail line, and energetic promo finish."
    },
    {
      id: "showcase",
      label: "Product Showcase",
      aspect: "1:1",
      duration: 10,
      voiceMode: "UR/EN",
      prompt: "Make a 10s square showcase for luxury oud perfume:\nNora: Some scents fade. True oud stays forever.\nNarrator: شاہی عود کی دلکش خوشبو — ہر محفل کی پہچان۔\nZayd: Eid edition live hai — abhi order karein!"
    }
  ];

  const SMART_CHIPS = [
    {
      label: "Oil Reel (UR/EN Multi-Voice)",
      prompt: "Make a 10s reel for organic argan hair oil with female host hook, Urdu narrator benefit, and energetic Roman Urdu CTA.",
      voiceMode: "UR/EN", aspect: "9:16", duration: 10
    },
    {
      label: "Dialogue Script (Ayesha + Hamza)",
      prompt: "Ayesha: Yaar, baal bohat dry aur rough lag rahe thay!\nHamza: Argan oil try karo — pehle week mein natural shine.\nNarrator: خالص آرگن آئل — آج ہی آرڈر کریں، فری ڈلیوری!",
      voiceMode: "UR/EN", aspect: "9:16", duration: 12
    },
    {
      label: "Eid Perfume Ad (UR)",
      prompt: "Create a 10s luxury oud perfume reel in Urdu with calm female opening and deep male narrator close.",
      voiceMode: "UR", aspect: "9:16", duration: 10
    },
    {
      label: "Earbuds YouTube (EN)",
      prompt: "15s YouTube intro for matte black wireless earbuds with deep narrator and energetic CTA.",
      voiceMode: "EN", aspect: "16:9", duration: 15
    }
  ];

  const API_FIELDS = [
    { id: "openai", label: "OpenAI API Key", desc: "Powers GPT script/speaker planning and OpenAI TTS voices (nova, onyx, coral, ash).", placeholder: "sk-..." },
    { id: "gemini", label: "Gemini API Key", desc: "Alternative LLM for natural-language Urdu/Roman Urdu/EN scripting & speaker assignment.", placeholder: "AIza..." },
    { id: "elevenlabs", label: "ElevenLabs API Key", desc: "Multilingual v2 neural voices for Urdu, Roman Urdu & English + live Voice Library sync.", placeholder: "xi_..." },
    { id: "runway", label: "Runway API Key", desc: "Gen-4 Turbo text-to-video and image-to-video clip generation.", placeholder: "key_..." },
    { id: "kling", label: "Kling API Key", desc: "Accepts Bearer key OR AccessKey:SecretKey pair (auto HS256 JWT signing).", placeholder: "ak:sk or bearer token" },
    { id: "replicate", label: "Replicate API Token", desc: "Runs configurable video model slug (default: minimax/video-01).", placeholder: "r8_..." }
  ];

  const state = {
    activeTool: "command",
    mode: "auto",
    activePresetId: "tiktok",
    config: { apiKeys: {}, providerPrefs: {}, settings: {}, mode: { isLive: false, activeProviders: [] } },
    voices: [],
    speakerPresets: [],
    projects: [],
    activeProjectId: null,
    selectedClipId: null,
    busy: false,
    busyMessage: "",
    pipeline: [
      { id: "script", label: "Script & Speaker Plan", status: "Ready", pct: 0, detail: "Click Plan or Generate to assign voices" },
      { id: "audio", label: "Multi-Voice Audio (MP3)", status: "Queued", pct: 0, detail: "Per-line TTS & FFmpeg stitching" },
      { id: "video", label: "Video Clips & Merge MP4", status: "Queued", pct: 0, detail: "Runway/Kling/Replicate or FFmpeg Ken Burns" }
    ],
    playing: false,
    currentTime: 0,
    muted: false,
    showCaptions: true,
    showGuides: false,
    historyQuery: "",
    historyFilter: "all",
    previewingVoiceId: null,
    previewingLineId: null,
    virtualRaf: null,
    virtualLastTs: 0,
    voiceTab: "lines" // lines | library
  };

  const $ = (id) => document.getElementById(id);

  /* ---------------------------------------------------------
     HELPERS
  --------------------------------------------------------- */
  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function hasUrdu(str) {
    return /[\u0600-\u06FF]/.test(str || "");
  }

  function fmtTime(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const m = Math.floor(s / 60);
    const rem = Math.floor(s % 60);
    const t = Math.floor((s - Math.floor(s)) * 10);
    return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}.${t}`;
  }

  function getProj() {
    return state.projects.find(p => p.id === state.activeProjectId) || state.projects[0] || null;
  }

  function getVoice(id) {
    return state.voices.find(v => v.id === id) || state.voices[0] || null;
  }

  function toast(msg, kind = "info") {
    const c = $("toast-container");
    const el = document.createElement("div");
    el.className = `toast ${kind}`;
    const color = kind === "success" ? "var(--success)" : kind === "error" ? "var(--error)" : kind === "warning" ? "var(--warning)" : "var(--primary)";
    el.innerHTML = `<span style="width:7px;height:7px;border-radius:50%;background:${color};margin-top:5px;flex-shrink:0;"></span><span>${esc(msg)}</span>`;
    c.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.25s ease";
      setTimeout(() => el.remove(), 260);
    }, 3800);
  }

  async function api(url, opts = {}) {
    const headers = opts.body instanceof FormData ? {} : { "Content-Type": "application/json", ...(opts.headers || {}) };
    const res = await fetch(url, { ...opts, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || data.message || `HTTP ${res.status}`);
    return data;
  }

  function saveProjectDebounced() {
    const p = getProj();
    if (!p) return;
    clearTimeout(saveProjectDebounced._t);
    saveProjectDebounced._t = setTimeout(() => {
      api(`/api/projects/${p.id}`, {
        method: "PUT",
        body: JSON.stringify({
          title: p.title,
          prompt: p.prompt,
          aspect: p.aspect,
          duration: p.duration,
          voiceMode: p.voiceMode,
          theme: p.theme,
          style: p.style,
          motion: p.motion,
          transition: p.transition,
          scriptLines: p.scriptLines,
          clips: p.clips
        })
      }).catch(() => {});
    }, 450);
  }

  function buildVoiceOptionsHtml(selectedId) {
    const groups = { elevenlabs: [], openai: [], mock: [] };
    for (const v of state.voices) {
      (groups[v.provider] || groups.mock).push(v);
    }
    const labels = {
      elevenlabs: "ElevenLabs (Multilingual UR/EN)",
      openai: "OpenAI TTS",
      mock: "Mock Studio (Offline FFmpeg MP3)"
    };
    return Object.entries(groups)
      .filter(([, arr]) => arr.length > 0)
      .map(([prov, arr]) => `
        <optgroup label="${esc(labels[prov])}">
          ${arr.map(v => `<option value="${esc(v.id)}" ${v.id === selectedId ? "selected" : ""}>${esc(v.name)} · ${esc(v.gender)} · ${esc(v.tone)}</option>`).join("")}
        </optgroup>
      `).join("");
  }

  function setPipelineStage(idx, status, pct, detail) {
    if (!state.pipeline[idx]) return;
    state.pipeline[idx].status = status;
    state.pipeline[idx].pct = pct;
    if (detail) state.pipeline[idx].detail = detail;
    renderPipeline();
  }

  function syncPipelineFromProject(p) {
    if (!p) return;
    const lines = p.scriptLines || [];
    const linesDone = lines.filter(l => l.status === "done" && l.audioUrl).length;
    const clips = p.clips || [];
    const clipsDone = clips.filter(c => c.status === "done" && c.videoUrl).length;

    state.pipeline = [
      {
        id: "script",
        label: "Script & Speaker Plan",
        status: lines.length ? "Done" : "Ready",
        pct: lines.length ? 100 : 0,
        detail: `${lines.length} dialogue lines • ${new Set(lines.map(l => l.speaker)).size} speakers`
      },
      {
        id: "audio",
        label: "Multi-Voice Audio (MP3)",
        status: p.stitchedAudioUrl ? "Done" : linesDone > 0 ? "Partial" : "Queued",
        pct: p.stitchedAudioUrl ? 100 : lines.length ? Math.round((linesDone / lines.length) * 100) : 0,
        detail: p.stitchedAudioUrl ? `Stitched master MP3 (${Number(p.stitchedDuration || p.duration).toFixed(1)}s)` : `${linesDone}/${lines.length} lines generated`
      },
      {
        id: "video",
        label: "Video Clips & Merge MP4",
        status: p.finalVideoUrl ? "Done" : clipsDone > 0 ? "Partial" : "Queued",
        pct: p.finalVideoUrl ? 100 : clips.length ? Math.round((clipsDone / clips.length) * 100) : 0,
        detail: p.finalVideoUrl ? `Final MP4 ready to download` : `${clipsDone}/${clips.length} clips rendered`
      }
    ];
  }

  /* ---------------------------------------------------------
     BOOTSTRAP
  --------------------------------------------------------- */
  async function loadAllData() {
    const [cfg, lib, projects] = await Promise.all([
      api("/api/config"),
      api("/api/voices"),
      api("/api/projects")
    ]);
    state.config = cfg;
    state.voices = lib.voices || [];
    state.speakerPresets = lib.presets || [];
    state.projects = projects || [];
    if (!state.activeProjectId || !state.projects.some(p => p.id === state.activeProjectId)) {
      state.activeProjectId = state.projects[0]?.id || null;
    }
    const p = getProj();
    state.showGuides = Boolean(cfg.settings?.safeZones);
    state.showCaptions = cfg.settings?.autoCaptions !== false;
    state.selectedClipId = p?.clips?.[0]?.id || null;
    syncPipelineFromProject(p);
    renderAll();
    syncMediaElements();
  }

  /* ---------------------------------------------------------
     HEADER & SIDEBAR
  --------------------------------------------------------- */
  function renderChrome() {
    const mode = state.config.mode || { isLive: false, activeProviders: [] };
    const keyEntries = Object.values(state.config.apiKeys || {});
    const configuredCount = keyEntries.filter(k => k?.configured).length;
    const p = getProj();

    $("api-key-badge").textContent = `${configuredCount}/6`;
    $("header-status-dot").classList.toggle("live", mode.isLive);
    $("sidebar-status-dot").classList.toggle("live", mode.isLive);
    $("header-status-text").textContent = mode.isLive ? `Live: ${mode.activeProviders.join(", ")}` : "Mock Fallback Mode";
    $("sidebar-engine-title").textContent = mode.isLive ? `${configuredCount} Provider${configuredCount > 1 ? "s" : ""} Active` : "FFmpeg + Local Mock";
    $("sidebar-engine-sub").textContent = `${p?.aspect || "9:16"} • ${state.config.settings?.fps || 30} fps • ${state.config.settings?.resolution || "720p"}`;

    const modeBadge = $("active-mode-badge");
    modeBadge.textContent = mode.isLive ? `Live (${mode.activeProviders.slice(0, 2).join("+")})` : "Mock Fallback";
    modeBadge.className = `badge ${mode.isLive ? "badge-success" : "badge-warning"}`;

    // Tools nav
    $("tools-nav").innerHTML = TOOLS.map(t => `
      <li>
        <button type="button" data-tool="${t.id}" class="nav-item ${state.activeTool === t.id ? "active" : ""}">
          <span class="nav-item-left">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;">${t.icon}</svg>
            <span>${esc(t.label)}</span>
          </span>
        </button>
      </li>
    `).join("");
    $("tools-nav").querySelectorAll("[data-tool]").forEach(btn => {
      btn.addEventListener("click", () => {
        state.activeTool = btn.dataset.tool;
        closeMobileSidebar();
        renderAll();
      });
    });

    // Presets
    $("presets-nav").innerHTML = PRESETS.map(pr => `
      <li>
        <button type="button" data-preset="${pr.id}" class="nav-item ${state.activePresetId === pr.id ? "subtle-active" : ""}">
          <span class="nav-item-left"><span>${esc(pr.label)}</span></span>
          <span class="nav-item-meta mono">${pr.duration}s</span>
        </button>
      </li>
    `).join("");
    $("presets-nav").querySelectorAll("[data-preset]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const pr = PRESETS.find(x => x.id === btn.dataset.preset);
        const proj = getProj();
        if (!pr || !proj) return;
        state.activePresetId = pr.id;
        proj.prompt = pr.prompt;
        proj.aspect = pr.aspect;
        proj.duration = pr.duration;
        proj.voiceMode = pr.voiceMode;
        saveProjectDebounced();
        if (state.activeTool === "history") state.activeTool = "command";
        closeMobileSidebar();
        renderAll();
        toast(`Applied ${pr.label}`, "info");
      });
    });

    // Recent Projects
    $("recent-projects-list").innerHTML = state.projects.slice(0, 8).map(proj => `
      <li>
        <button type="button" data-proj="${esc(proj.id)}" class="nav-item ${proj.id === state.activeProjectId ? "subtle-active" : ""}">
          <span class="nav-item-left">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0;opacity:0.75;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
            <span class="mono">${esc(proj.filename)}</span>
          </span>
          <span class="nav-item-meta mono">${esc(proj.aspect)}</span>
        </button>
      </li>
    `).join("");
    $("recent-projects-list").querySelectorAll("[data-proj]").forEach(btn => {
      btn.addEventListener("click", () => {
        stopPlayback();
        state.activeProjectId = btn.dataset.proj;
        const proj = getProj();
        state.selectedClipId = proj?.clips?.[0]?.id || null;
        state.currentTime = 0;
        syncPipelineFromProject(proj);
        if (state.activeTool === "history") state.activeTool = "command";
        closeMobileSidebar();
        renderAll();
        syncMediaElements();
      });
    });
  }

  /* ---------------------------------------------------------
     UPLOAD SLOTS (REAL SERVER MULTIPART)
  --------------------------------------------------------- */
  function renderUploadSlot(slotKey, label) {
    const p = getProj();
    const img = p?.images?.[slotKey];
    if (img?.url) {
      return `
        <div class="upload-slot filled">
          <img src="${esc(img.url)}" alt="${esc(label)}" class="upload-thumb" />
          <div class="upload-meta">
            <p>${esc(img.originalName || img.filename)}</p>
            <span>${esc(label)} · Saved on server</span>
          </div>
          <div style="display:flex;gap:4px;">
            <button type="button" data-upload-trigger="${slotKey}" class="btn btn-sm" title="Replace">Swap</button>
            <button type="button" data-upload-del="${slotKey}" class="btn btn-sm btn-icon btn-danger" title="Remove">✕</button>
          </div>
        </div>
      `;
    }
    return `
      <button type="button" data-upload-trigger="${slotKey}" data-drop-slot="${slotKey}" class="upload-slot">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
        <span>${esc(label)}</span>
      </button>
    `;
  }

  function wireUploadSlots(root) {
    root.querySelectorAll("[data-upload-trigger]").forEach(el => {
      el.addEventListener("click", () => {
        const slot = el.dataset.uploadTrigger;
        $(`file-input-${slot}`).click();
      });
    });
    root.querySelectorAll("[data-drop-slot]").forEach(el => {
      const slot = el.dataset.dropSlot;
      el.addEventListener("dragover", e => { e.preventDefault(); el.classList.add("dragover"); });
      el.addEventListener("dragleave", () => el.classList.remove("dragover"));
      el.addEventListener("drop", e => {
        e.preventDefault();
        el.classList.remove("dragover");
        const f = e.dataTransfer?.files?.[0];
        if (f && f.type.startsWith("image/")) uploadImageToServer(slot, f);
      });
    });
    root.querySelectorAll("[data-upload-del]").forEach(el => {
      el.addEventListener("click", async () => {
        const slot = el.dataset.uploadDel;
        const p = getProj();
        if (!p) return;
        try {
          const data = await api(`/api/projects/${p.id}/upload/${slot}`, { method: "DELETE" });
          replaceProjectInState(data.project);
          renderToolPanel();
          syncMediaElements();
          toast(`Removed ${slot === "img1" ? "Image 1" : "Image 2"}`, "info");
        } catch (err) {
          toast(err.message, "error");
        }
      });
    });
  }

  async function uploadImageToServer(slot, file) {
    const p = getProj();
    if (!p) return;
    const fd = new FormData();
    fd.append("slot", slot);
    fd.append("file", file);
    try {
      toast(`Uploading ${file.name}...`, "info");
      const data = await api(`/api/projects/${p.id}/upload`, { method: "POST", body: fd });
      replaceProjectInState(data.project);
      renderToolPanel();
      syncMediaElements();
      toast(`Uploaded ${file.name} to ${slot === "img1" ? "Img 1" : "Img 2"}`, "success");
    } catch (err) {
      toast(`Upload failed: ${err.message}`, "error");
    }
  }

  function replaceProjectInState(updated) {
    if (!updated?.id) return;
    const idx = state.projects.findIndex(x => x.id === updated.id);
    if (idx >= 0) state.projects[idx] = updated;
    else state.projects.unshift(updated);
  }

  /* ---------------------------------------------------------
     TOOL PANEL ROUTER
  --------------------------------------------------------- */
  function renderToolPanel() {
    const tMeta = TOOLS.find(t => t.id === state.activeTool) || TOOLS[0];
    const p = getProj();
    $("view-title").textContent = tMeta.label;
    $("view-subtitle").textContent = tMeta.subtitle;
    $("active-spec-badge").textContent = `${p?.aspect || "9:16"} • ${Number(p?.duration || 10).toFixed(1)}s`;
    $("active-project-chip").textContent = p?.filename || "Project.mp4";

    const panel = $("tool-panel");
    const shared = $("shared-studio-section");

    if (state.activeTool === "history") {
      shared.classList.add("hidden");
      renderHistoryView(panel);
      return;
    }
    shared.classList.remove("hidden");

    if (!p) return;
    if (state.activeTool === "command") renderCommandView(panel, p);
    else if (state.activeTool === "text2video") renderTextToVideoView(panel, p);
    else if (state.activeTool === "img2video") renderImageToVideoView(panel, p);
    else if (state.activeTool === "voiceover") renderVoiceoverView(panel, p);
    else if (state.activeTool === "timeline") renderTimelineView(panel, p);
  }

  /* ---------------------------------------------------------
     MULTI-VOICE DIALOGUE LINES EDITOR (SHARED COMPONENT)
  --------------------------------------------------------- */
  function renderScriptLinesHtml(p, compact = false) {
    const lines = p.scriptLines || [];
    if (lines.length === 0) {
      return `<p style="font-size:12px;color:var(--muted);margin:0;">No dialogue lines yet. Click <strong>Auto-Plan Voices</strong> or <strong>+ Add Line</strong>.</p>`;
    }
    return `
      <div class="lines-list">
        ${lines.map((line, idx) => {
          const rtl = line.language === "UR" || hasUrdu(line.text);
          const v = getVoice(line.voicePresetId);
          const stBadge = line.status === "done"
            ? `<span class="badge badge-success mono">${esc(line.providerUsed || "mp3")} · ${Number(line.duration || 0).toFixed(1)}s</span>`
            : line.status === "error"
            ? `<span class="badge badge-error">Error</span>`
            : `<span class="badge">Pending</span>`;
          return `
            <div class="line-card" data-line-card="${esc(line.id)}">
              <div class="line-top">
                <div class="line-controls">
                  <span class="step-num mono">${idx + 1}</span>
                  <input type="text" data-line-field="speaker" data-line-id="${esc(line.id)}" value="${esc(line.speaker)}" class="input line-speaker" placeholder="Speaker" />
                  <select data-line-field="language" data-line-id="${esc(line.id)}" class="select line-lang" aria-label="Language">
                    <option value="UR" ${line.language === "UR" ? "selected" : ""}>Urdu</option>
                    <option value="Roman UR" ${line.language === "Roman UR" ? "selected" : ""}>Roman UR</option>
                    <option value="EN" ${line.language === "EN" ? "selected" : ""}>English</option>
                  </select>
                  <select data-line-field="voicePresetId" data-line-id="${esc(line.id)}" class="select line-voice" aria-label="Voice override">
                    ${buildVoiceOptionsHtml(line.voicePresetId)}
                  </select>
                  ${!compact ? `<span class="badge">${esc(v?.tone || line.tone || "warm")}</span>` : ""}
                </div>
                <div style="display:flex;align-items:center;gap:6px;">
                  ${stBadge}
                  <button type="button" data-line-gen="${esc(line.id)}" class="btn btn-sm" ${state.busy ? "disabled" : ""}>
                    ${state.previewingLineId === line.id ? "..." : line.audioUrl ? "Regen" : "Gen MP3"}
                  </button>
                  ${line.audioUrl ? `
                    <button type="button" data-line-play="${esc(line.id)}" class="btn btn-sm btn-icon" title="Play this line MP3">
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>
                    </button>
                  ` : ""}
                  <button type="button" data-line-del="${esc(line.id)}" class="btn btn-sm btn-icon btn-danger" title="Delete line">✕</button>
                </div>
              </div>
              <textarea data-line-field="text" data-line-id="${esc(line.id)}" rows="2" dir="${rtl ? "rtl" : "ltr"}"
                class="textarea line-text ${rtl ? "urdu" : ""}" placeholder="Dialogue line in Urdu, Roman Urdu, or English...">${esc(line.text)}</textarea>
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  function wireScriptLines(root, p) {
    root.querySelectorAll("[data-line-field]").forEach(el => {
      const evt = el.tagName === "SELECT" ? "change" : "input";
      el.addEventListener(evt, () => {
        const line = p.scriptLines.find(l => l.id === el.dataset.lineId);
        if (!line) return;
        const field = el.dataset.lineField;
        line[field] = el.value;
        if (field === "voicePresetId") {
          const vp = getVoice(el.value);
          if (vp) {
            line.gender = vp.gender;
            line.tone = vp.tone;
          }
        }
        if (field === "text" || field === "language") {
          const rtl = line.language === "UR" || hasUrdu(line.text);
          const ta = root.querySelector(`textarea[data-line-id="${line.id}"]`);
          if (ta) {
            ta.setAttribute("dir", rtl ? "rtl" : "ltr");
            ta.classList.toggle("urdu", rtl);
          }
          const clip = (p.clips || []).find(c => c.lineId === line.id);
          if (clip) clip.caption = line.text;
          updateOverlayCaption();
        }
        saveProjectDebounced();
      });
    });

    root.querySelectorAll("[data-line-gen]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const line = p.scriptLines.find(l => l.id === btn.dataset.lineGen);
        if (!line) return;
        state.previewingLineId = line.id;
        btn.disabled = true;
        btn.textContent = "...";
        try {
          const data = await api(`/api/projects/${p.id}/lines/${line.id}/audio`, {
            method: "POST",
            body: JSON.stringify({
              text: line.text,
              voicePresetId: line.voicePresetId,
              speaker: line.speaker,
              language: line.language
            })
          });
          replaceProjectInState(data.project);
          syncPipelineFromProject(data.project);
          if (data.warning) toast(data.warning, "warning");
          else toast(`Generated ${line.speaker} audio (${data.line.providerUsed})`, "success");
          renderAll();
          // Immediately play the generated line MP3!
          playLineMp3(data.line.audioUrl);
        } catch (err) {
          toast(`Line TTS error: ${err.message}`, "error");
          btn.disabled = false;
          btn.textContent = "Gen MP3";
        } finally {
          state.previewingLineId = null;
        }
      });
    });

    root.querySelectorAll("[data-line-play]").forEach(btn => {
      btn.addEventListener("click", () => {
        const line = p.scriptLines.find(l => l.id === btn.dataset.linePlay);
        if (line?.audioUrl) playLineMp3(line.audioUrl);
      });
    });

    root.querySelectorAll("[data-line-del]").forEach(btn => {
      btn.addEventListener("click", () => {
        if (p.scriptLines.length <= 1) {
          toast("Keep at least one script line", "warning");
          return;
        }
        p.scriptLines = p.scriptLines.filter(l => l.id !== btn.dataset.lineDel);
        saveProjectDebounced();
        renderToolPanel();
        syncPipelineFromProject(p);
        renderPipeline();
      });
    });
  }

  function addNewLineToProject(p) {
    const defVoice = state.voices.find(v => v.provider === (state.config.apiKeys?.elevenlabs?.configured ? "elevenlabs" : state.config.apiKeys?.openai?.configured ? "openai" : "mock")) || state.voices[0];
    p.scriptLines.push({
      id: "l-" + Math.random().toString(36).slice(2, 9),
      sceneIndex: p.scriptLines.length + 1,
      speaker: `Speaker ${p.scriptLines.length + 1}`,
      gender: defVoice?.gender || "male",
      tone: defVoice?.tone || "warm",
      language: "Roman UR",
      voicePresetId: defVoice?.id || "",
      text: "Nayi line yahan likhein...",
      visualPrompt: "Clean studio shot.",
      durationEst: 3.0,
      duration: null,
      audioUrl: null,
      providerUsed: null,
      status: "pending"
    });
    saveProjectDebounced();
    renderToolPanel();
  }

  /* ---------------------------------------------------------
     VIEW 1: COMMAND CHAT (SMART)
  --------------------------------------------------------- */
  function renderCommandView(panel, p) {
    panel.innerHTML = `
      <div class="card" style="display:flex;flex-direction:column;gap:12px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <span class="card-label">Prompt / Natural Language Command</span>
          <span style="font-size:11.5px;color:var(--muted);">Supports Urdu, Roman Urdu, English &amp; <code class="mono">Speaker: line</code> format</span>
        </div>

        <textarea id="cmd-prompt" rows="3" class="textarea" placeholder="Make a 10s reel for oil — or paste:\nAyesha: Hook line...\nHamza: اردو وائس اوور...">${esc(p.prompt)}</textarea>

        <div class="chip-row">
          <span style="font-size:11.5px;color:var(--muted);flex-shrink:0;">Try:</span>
          ${SMART_CHIPS.map((c, i) => `<button type="button" class="chip" data-chip="${i}">${esc(c.label)}</button>`).join("")}
        </div>

        <div class="upload-grid">
          ${renderUploadSlot("img1", "Upload Img 1")}
          ${renderUploadSlot("img2", "Upload Img 2")}
        </div>

        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding-top:10px;border-top:1px solid var(--card-border);">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
            <select id="cmd-voice-mode" class="inline-select" aria-label="Voice mode">
              <option value="UR/EN" ${p.voiceMode === "UR/EN" ? "selected" : ""}>Voice: Urdu / EN</option>
              <option value="UR" ${p.voiceMode === "UR" ? "selected" : ""}>Voice: Urdu Only</option>
              <option value="EN" ${p.voiceMode === "EN" ? "selected" : ""}>Voice: English Only</option>
            </select>
            <select id="cmd-duration" class="inline-select mono" aria-label="Duration">
              <option value="5" ${Math.round(p.duration) === 5 ? "selected" : ""}>5s</option>
              <option value="10" ${Math.round(p.duration) === 10 ? "selected" : ""}>10s</option>
              <option value="15" ${Math.round(p.duration) === 15 ? "selected" : ""}>15s</option>
              <option value="30" ${Math.round(p.duration) === 30 ? "selected" : ""}>30s</option>
            </select>
            <select id="cmd-aspect" class="inline-select mono" aria-label="Aspect ratio">
              <option value="9:16" ${p.aspect === "9:16" ? "selected" : ""}>9:16</option>
              <option value="16:9" ${p.aspect === "16:9" ? "selected" : ""}>16:9</option>
              <option value="1:1" ${p.aspect === "1:1" ? "selected" : ""}>1:1</option>
            </select>
          </div>

          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button id="cmd-plan-btn" type="button" class="btn" ${state.busy ? "disabled" : ""}>Auto-Plan Voices</button>
            <button id="cmd-generate-btn" type="button" class="btn btn-primary" ${state.busy ? "disabled" : ""}>
              ${state.busy ? esc(state.busyMessage || "Working...") : "Generate"}
            </button>
          </div>
        </div>
      </div>

      <!-- Inline Multi-Voice Line Override Card -->
      <div class="card" style="margin-top:14px;">
        <div class="card-head">
          <div>
            <h3 class="card-title">Assigned Speakers &amp; Voice Overrides</h3>
            <span style="font-size:11.5px;color:var(--muted);">Override any speaker's voice before generating audio or stitching the final MP3.</span>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button id="cmd-add-line-btn" type="button" class="btn btn-sm">+ Add Line</button>
            <button id="cmd-stitch-btn" type="button" class="btn btn-sm btn-primary" ${state.busy ? "disabled" : ""}>Generate &amp; Stitch Audio</button>
          </div>
        </div>
        ${renderScriptLinesHtml(p, true)}
      </div>
    `;

    wireUploadSlots(panel);
    wireScriptLines(panel, p);

    $("cmd-prompt").addEventListener("input", e => { p.prompt = e.target.value; saveProjectDebounced(); });
    $("cmd-voice-mode").addEventListener("change", e => { p.voiceMode = e.target.value; saveProjectDebounced(); });
    $("cmd-duration").addEventListener("change", e => {
      p.duration = Number(e.target.value);
      $("active-spec-badge").textContent = `${p.aspect} • ${p.duration}s`;
      saveProjectDebounced();
    });
    $("cmd-aspect").addEventListener("change", e => {
      p.aspect = e.target.value;
      saveProjectDebounced();
      applyAspectUI();
      renderChrome();
    });
    panel.querySelectorAll("[data-chip]").forEach(btn => {
      btn.addEventListener("click", () => {
        const c = SMART_CHIPS[Number(btn.dataset.chip)];
        p.prompt = c.prompt;
        p.voiceMode = c.voiceMode;
        p.aspect = c.aspect;
        p.duration = c.duration;
        saveProjectDebounced();
        renderAll();
      });
    });
    $("cmd-add-line-btn").addEventListener("click", () => addNewLineToProject(p));
    $("cmd-plan-btn").addEventListener("click", () => runPlanScript(p));
    $("cmd-stitch-btn").addEventListener("click", () => runStitchAudio(p, false));
    $("cmd-generate-btn").addEventListener("click", () => runFullPipeline(p));
  }

  /* ---------------------------------------------------------
     VIEW 2: TEXT -> VIDEO
  --------------------------------------------------------- */
  function renderTextToVideoView(panel, p) {
    const clips = p.clips || [];
    panel.innerHTML = `
      <div class="card" style="display:flex;flex-direction:column;gap:12px;">
        <div class="card-head" style="margin-bottom:0;">
          <div>
            <h3 class="card-title">Scene Video Prompts</h3>
            <span style="font-size:11.5px;color:var(--muted);">Uses Runway, Kling, or Replicate when keys exist — otherwise renders crisp H.264 MP4 locally via FFmpeg.</span>
          </div>
          <button id="t2v-export-btn" type="button" class="btn btn-primary btn-sm" ${state.busy ? "disabled" : ""}>Render All &amp; Export MP4</button>
        </div>
        <div class="lines-list">
          ${clips.map((c, idx) => `
            <div class="line-card">
              <div class="line-top">
                <div style="display:flex;align-items:center;gap:8px;">
                  <span class="step-num mono">${idx + 1}</span>
                  <strong style="font-size:12.5px;">${esc(c.title)}</strong>
                  <span class="badge mono">${Number(c.dur).toFixed(1)}s</span>
                  <span class="badge ${c.status === "done" ? "badge-success" : ""}">${esc(c.status === "done" ? c.source : "queued")}</span>
                </div>
                <button type="button" data-clip-gen="${esc(c.id)}" class="btn btn-sm" ${state.busy ? "disabled" : ""}>${c.videoUrl ? "Re-render Clip" : "Generate Clip"}</button>
              </div>
              <textarea data-clip-prompt="${esc(c.id)}" rows="2" class="textarea">${esc(c.visualPrompt || "")}</textarea>
            </div>
          `).join("")}
        </div>
      </div>
    `;
    panel.querySelectorAll("[data-clip-prompt]").forEach(ta => {
      ta.addEventListener("input", () => {
        const c = p.clips.find(x => x.id === ta.dataset.clipPrompt);
        if (c) { c.visualPrompt = ta.value; saveProjectDebounced(); }
      });
    });
    panel.querySelectorAll("[data-clip-gen]").forEach(btn => {
      btn.addEventListener("click", () => runGenerateSingleClip(p, btn.dataset.clipGen));
    });
    $("t2v-export-btn").addEventListener("click", () => runExportFinal(p, true));
  }

  /* ---------------------------------------------------------
     VIEW 3: IMAGE -> VIDEO
  --------------------------------------------------------- */
  function renderImageToVideoView(panel, p) {
    panel.innerHTML = `
      <div class="card" style="display:flex;flex-direction:column;gap:14px;">
        <div class="upload-grid">
          <div class="field">
            <label>Start Frame (Upload Img 1)</label>
            ${renderUploadSlot("img1", "Upload Img 1 (Start Frame)")}
          </div>
          <div class="field">
            <label>End Frame (Upload Img 2)</label>
            ${renderUploadSlot("img2", "Upload Img 2 (End Frame)")}
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding-top:10px;border-top:1px solid var(--card-border);">
          <span style="font-size:12px;color:var(--muted);">Uploaded images display immediately inside the Video Player Preview and animate with Ken Burns motion (or Runway/Kling/Replicate Image-to-Video when API keys are set).</span>
          <button id="i2v-render-btn" type="button" class="btn btn-primary" ${state.busy ? "disabled" : ""}>Animate Frames &amp; Export MP4</button>
        </div>
      </div>
    `;
    wireUploadSlots(panel);
    $("i2v-render-btn").addEventListener("click", () => runExportFinal(p, true));
  }

  /* ---------------------------------------------------------
     VIEW 4: AI VOICEOVER (MULTI-VOICE + VOICE LIBRARY + PRESETS)
  --------------------------------------------------------- */
  function renderVoiceoverView(panel, p) {
    panel.innerHTML = `
      <div class="card" style="display:flex;flex-direction:column;gap:14px;">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid var(--card-border);padding-bottom:10px;">
          <div style="display:flex;gap:6px;">
            <button type="button" data-vo-tab="lines" class="btn btn-sm ${state.voiceTab === "lines" ? "btn-primary" : ""}">Dialogue Lines &amp; Stitching</button>
            <button type="button" data-vo-tab="library" class="btn btn-sm ${state.voiceTab === "library" ? "btn-primary" : ""}">Voice Library &amp; Presets (${state.voices.length})</button>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button id="vo-plan-btn" type="button" class="btn btn-sm" ${state.busy ? "disabled" : ""}>Auto-Assign Voices</button>
            <button id="vo-stitch-btn" type="button" class="btn btn-sm btn-primary" ${state.busy ? "disabled" : ""}>Stitch All Lines → MP3</button>
          </div>
        </div>

        ${state.voiceTab === "lines" ? `
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <label style="font-size:12px;color:var(--muted);">Apply Preset:</label>
              <select id="vo-apply-preset" class="inline-select" style="height:30px;font-size:11.5px;">
                <option value="">Choose Speaker Mapping...</option>
                ${state.speakerPresets.map(pr => `<option value="${esc(pr.id)}">${esc(pr.name)}</option>`).join("")}
              </select>
            </div>
            <div style="display:flex;gap:6px;">
              <button id="vo-save-preset-btn" type="button" class="btn btn-sm">Save Mapping as Preset</button>
              <button id="vo-add-line-btn" type="button" class="btn btn-sm">+ Add Line</button>
            </div>
          </div>

          ${renderScriptLinesHtml(p, false)}

          ${p.stitchedAudioUrl ? `
            <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:9px;background:var(--content);border:1px solid var(--success);">
              <span style="font-size:12px;"><strong>Stitched Master MP3 ready</strong> · <span class="mono">${Number(p.stitchedDuration || 0).toFixed(2)}s</span></span>
              <div style="display:flex;gap:8px;">
                <button id="vo-play-master" type="button" class="btn btn-sm btn-primary">Play Master MP3</button>
                <a href="${esc(p.stitchedAudioUrl)}" download="${esc(p.filename.replace(/\.mp4$/i, ""))}_voiceover.mp3" class="btn btn-sm" style="text-decoration:none;">Download MP3</a>
              </div>
            </div>
          ` : ""}
        ` : `
          <!-- VOICE LIBRARY -->
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">
            <span class="card-label">Available Voices (ElevenLabs / OpenAI / Mock)</span>
            <button id="sync-el-voices-btn" type="button" class="btn btn-sm">Sync ElevenLabs Voices</button>
          </div>
          <div class="voice-grid">
            ${state.voices.map(v => `
              <div class="voice-card">
                <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:6px;">
                  <div style="min-width:0;">
                    <strong style="font-size:12.5px;display:block;">${esc(v.name)}</strong>
                    <span class="mono" style="font-size:11px;color:var(--muted);word-break:break-all;">${esc(v.voiceId)}</span>
                  </div>
                  <span class="badge ${v.provider === "elevenlabs" ? "badge-accent" : v.provider === "openai" ? "badge-primary" : ""}">${esc(v.provider)}</span>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:4px;">
                  <span class="badge">${esc(v.gender)}</span>
                  <span class="badge">${esc(v.tone)}</span>
                  <span class="badge">${esc(v.roleTag || "")}</span>
                </div>
                <div style="display:flex;gap:6px;margin-top:auto;">
                  <button type="button" data-voice-preview="${esc(v.id)}" class="btn btn-sm" style="flex:1;">
                    ${state.previewingVoiceId === v.id ? "Generating..." : "▶ Preview"}
                  </button>
                  ${!v.isDefault ? `<button type="button" data-voice-del="${esc(v.id)}" class="btn btn-sm btn-icon btn-danger" title="Delete custom voice">✕</button>` : ""}
                </div>
              </div>
            `).join("")}
          </div>

          <!-- ADD CUSTOM VOICE -->
          <div class="line-card" style="margin-top:6px;">
            <span class="card-label">Add Custom Voice ID</span>
            <div class="field-grid">
              <input id="nv-name" type="text" class="input" placeholder="Display Name (e.g. Bilal Urdu)" />
              <input id="nv-voiceid" type="text" class="input mono" placeholder="Voice ID (ElevenLabs ID or OpenAI voice)" />
              <select id="nv-provider" class="select">
                <option value="elevenlabs">ElevenLabs</option>
                <option value="openai">OpenAI TTS</option>
                <option value="mock">Mock Studio</option>
              </select>
              <div style="display:flex;gap:6px;">
                <select id="nv-gender" class="select"><option value="male">Male</option><option value="female">Female</option></select>
                <select id="nv-tone" class="select"><option value="warm">Warm</option><option value="narrator">Narrator</option><option value="energetic">Energetic</option><option value="calm">Calm</option></select>
              </div>
            </div>
            <div style="display:flex;justify-content:flex-end;">
              <button id="nv-save-btn" type="button" class="btn btn-sm btn-primary">+ Add to Library</button>
            </div>
          </div>

          <!-- SAVED SPEAKER PRESETS -->
          <div style="margin-top:6px;">
            <span class="card-label" style="display:block;margin-bottom:8px;">Saved Speaker Mapping Presets</span>
            <div class="preset-grid">
              ${state.speakerPresets.map(pr => `
                <div class="preset-card">
                  <div>
                    <strong style="font-size:12.5px;">${esc(pr.name)}</strong>
                    <p style="font-size:11.5px;color:var(--muted);margin:3px 0 0;">${esc(pr.description)}</p>
                  </div>
                  <div style="display:flex;gap:6px;">
                    <button type="button" data-apply-preset="${esc(pr.id)}" class="btn btn-sm btn-primary" style="flex:1;">Apply to Script</button>
                    <button type="button" data-del-preset="${esc(pr.id)}" class="btn btn-sm btn-icon btn-danger">✕</button>
                  </div>
                </div>
              `).join("")}
            </div>
          </div>
        `}
      </div>
    `;

    panel.querySelectorAll("[data-vo-tab]").forEach(btn => {
      btn.addEventListener("click", () => {
        state.voiceTab = btn.dataset.voTab;
        renderToolPanel();
      });
    });

    $("vo-plan-btn").addEventListener("click", () => runPlanScript(p));
    $("vo-stitch-btn").addEventListener("click", () => runStitchAudio(p, false));

    if (state.voiceTab === "lines") {
      wireScriptLines(panel, p);
      $("vo-add-line-btn").addEventListener("click", () => addNewLineToProject(p));
      $("vo-apply-preset").addEventListener("change", e => {
        if (!e.target.value) return;
        applySpeakerPreset(p, e.target.value);
      });
      $("vo-save-preset-btn").addEventListener("click", async () => {
        const name = prompt("Name this speaker mapping preset:", `${p.title} Voices`);
        if (!name?.trim()) return;
        const mapping = {};
        for (const l of p.scriptLines) mapping[l.speaker] = l.voicePresetId;
        try {
          const preset = await api("/api/voices/presets", {
            method: "POST",
            body: JSON.stringify({ name: name.trim(), description: `Saved from ${p.filename}`, mapping })
          });
          state.speakerPresets.unshift(preset);
          toast(`Saved preset "${preset.name}"`, "success");
          renderToolPanel();
        } catch (err) {
          toast(err.message, "error");
        }
      });
      if ($("vo-play-master")) {
        $("vo-play-master").addEventListener("click", () => {
          syncMediaElements();
          togglePlayback(true);
        });
      }
    } else {
      $("sync-el-voices-btn").addEventListener("click", async () => {
        try {
          toast("Syncing ElevenLabs voices...", "info");
          const d = await api("/api/voices/sync-elevenlabs", { method: "POST" });
          state.voices = d.voices;
          toast(`Synced ${d.added} new voices (${d.total} total)`, "success");
          renderToolPanel();
        } catch (err) {
          toast(err.message, "error");
        }
      });
      panel.querySelectorAll("[data-voice-preview]").forEach(btn => {
        btn.addEventListener("click", async () => {
          const id = btn.dataset.voicePreview;
          state.previewingVoiceId = id;
          btn.disabled = true;
          btn.textContent = "Generating...";
          try {
            const d = await api("/api/voices/preview", { method: "POST", body: JSON.stringify({ voicePresetId: id }) });
            if (d.warning) toast(d.warning, "warning");
            playLineMp3(d.audioUrl);
          } catch (err) {
            toast(err.message, "error");
          } finally {
            state.previewingVoiceId = null;
            btn.disabled = false;
            btn.textContent = "▶ Preview";
          }
        });
      });
      panel.querySelectorAll("[data-voice-del]").forEach(btn => {
        btn.addEventListener("click", async () => {
          const d = await api(`/api/voices/${btn.dataset.voiceDel}`, { method: "DELETE" });
          state.voices = d.voices;
          renderToolPanel();
        });
      });
      $("nv-save-btn").addEventListener("click", async () => {
        const name = $("nv-name").value.trim();
        const voiceId = $("nv-voiceid").value.trim();
        if (!name || !voiceId) return toast("Enter both name and Voice ID", "warning");
        try {
          const v = await api("/api/voices", {
            method: "POST",
            body: JSON.stringify({
              name,
              voiceId,
              provider: $("nv-provider").value,
              gender: $("nv-gender").value,
              tone: $("nv-tone").value
            })
          });
          state.voices.unshift(v);
          toast(`Added ${v.name} to Voice Library`, "success");
          renderToolPanel();
        } catch (err) {
          toast(err.message, "error");
        }
      });
      panel.querySelectorAll("[data-apply-preset]").forEach(btn => {
        btn.addEventListener("click", () => {
          applySpeakerPreset(p, btn.dataset.applyPreset);
          state.voiceTab = "lines";
          renderToolPanel();
        });
      });
      panel.querySelectorAll("[data-del-preset]").forEach(btn => {
        btn.addEventListener("click", async () => {
          const d = await api(`/api/voices/presets/${btn.dataset.delPreset}`, { method: "DELETE" });
          state.speakerPresets = d.presets;
          renderToolPanel();
        });
      });
    }
  }

  function applySpeakerPreset(p, presetId) {
    const preset = state.speakerPresets.find(x => x.id === presetId);
    if (!preset) return;
    const mappingEntries = Object.entries(preset.mapping || {});
    for (const line of p.scriptLines || []) {
      const exact = preset.mapping[line.speaker];
      const fallbackByRole = exact || mappingEntries.find(([k]) => line.speaker.toLowerCase().includes(k.toLowerCase()))?.[1];
      const chosenId = fallbackByRole || mappingEntries[0]?.[1];
      if (chosenId && state.voices.some(v => v.id === chosenId)) {
        line.voicePresetId = chosenId;
        const vp = getVoice(chosenId);
        if (vp) { line.gender = vp.gender; line.tone = vp.tone; }
      }
    }
    saveProjectDebounced();
    toast(`Applied "${preset.name}"`, "success");
    renderToolPanel();
  }

  /* ---------------------------------------------------------
     VIEW 5: TIMELINE / MERGE
  --------------------------------------------------------- */
  function renderTimelineView(panel, p) {
    const clips = p.clips || [];
    const total = Math.max(1, Number(p.duration) || 10);
    const sel = clips.find(c => c.id === state.selectedClipId) || clips[0];
    panel.innerHTML = `
      <div class="card" style="display:flex;flex-direction:column;gap:12px;">
        <div class="card-head" style="margin-bottom:0;">
          <div style="display:flex;align-items:center;gap:8px;">
            <h3 class="card-title">Multi-Track Merge</h3>
            <span class="badge mono">${total.toFixed(1)}s</span>
          </div>
          <button id="tl-merge-btn" type="button" class="btn btn-primary btn-sm" ${state.busy ? "disabled" : ""}>Merge &amp; Export MP4</button>
        </div>

        <div class="timeline-scroll">
          <div class="timeline-inner">
            <div class="track-row">
              <div class="track-label">Video</div>
              <div class="track-lane">
                ${clips.map(c => {
                  const pct = Math.max(12, (Number(c.dur) / total) * 100);
                  return `
                    <button type="button" data-tl-clip="${esc(c.id)}" style="width:${pct}%;" class="clip-block ${sel?.id === c.id ? "active" : ""}">
                      <strong>${esc(c.title)}</strong>
                      <span class="mono">${Number(c.dur).toFixed(1)}s · ${esc(c.status === "done" ? c.source : "pending")}</span>
                    </button>
                  `;
                }).join("")}
              </div>
            </div>
            <div class="track-row">
              <div class="track-label">Audio MP3</div>
              <div class="track-lane" style="align-items:center;padding:0 10px;font-size:12px;color:var(--muted);">
                ${p.stitchedAudioUrl ? `Stitched Multi-Voice Track (${Number(p.stitchedDuration || p.duration).toFixed(1)}s) — ready to mux` : `Not stitched yet — click "Generate & Stitch Audio" or "Merge & Export MP4"`}
              </div>
            </div>
          </div>
        </div>

        ${sel ? `
          <div class="field-grid" style="padding-top:10px;border-top:1px solid var(--card-border);">
            <div class="field">
              <label>Selected Clip Title</label>
              <input id="tl-title" type="text" class="input" value="${esc(sel.title)}" />
            </div>
            <div class="field">
              <label>Caption</label>
              <input id="tl-caption" type="text" class="input" value="${esc(sel.caption)}" />
            </div>
          </div>
        ` : ""}
      </div>
    `;
    panel.querySelectorAll("[data-tl-clip]").forEach(btn => {
      btn.addEventListener("click", () => {
        state.selectedClipId = btn.dataset.tlClip;
        const c = clips.find(x => x.id === state.selectedClipId);
        if (c) seekToTime(c.start || 0);
        renderToolPanel();
      });
    });
    if (sel) {
      $("tl-title").addEventListener("input", e => { sel.title = e.target.value; saveProjectDebounced(); });
      $("tl-caption").addEventListener("input", e => { sel.caption = e.target.value; saveProjectDebounced(); updateOverlayCaption(); });
    }
    $("tl-merge-btn").addEventListener("click", () => runExportFinal(p, false));
  }

  /* ---------------------------------------------------------
     VIEW 6: HISTORY / EXPORTS
  --------------------------------------------------------- */
  function renderHistoryView(panel) {
    const q = state.historyQuery.trim().toLowerCase();
    const list = state.projects.filter(p => {
      const mr = state.historyFilter === "all" || p.aspect === state.historyFilter;
      const mq = !q || p.filename.toLowerCase().includes(q) || p.title.toLowerCase().includes(q) || p.prompt.toLowerCase().includes(q);
      return mr && mq;
    });
    panel.innerHTML = `
      <div class="card" style="display:flex;flex-direction:column;gap:14px;">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
          <input id="hist-q" type="search" value="${esc(state.historyQuery)}" class="input" style="max-width:280px;" placeholder="Search projects..." />
          <div style="display:flex;gap:6px;">
            ${["all", "9:16", "16:9", "1:1"].map(f => `<button type="button" data-hf="${f}" class="btn btn-sm ${state.historyFilter === f ? "btn-primary" : ""}">${f === "all" ? "All" : f}</button>`).join("")}
          </div>
        </div>
        <div class="history-grid">
          ${list.map(p => `
            <div class="history-card">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <strong class="mono" style="font-size:12.5px;">${esc(p.filename)}</strong>
                <span class="badge ${p.finalVideoUrl ? "badge-success" : ""}">${esc(p.status)}</span>
              </div>
              <p style="margin:0;font-size:13px;font-weight:600;">${esc(p.title)}</p>
              <p style="margin:0;font-size:11.5px;color:var(--muted);">${esc(p.aspect)} • ${Number(p.duration).toFixed(1)}s • ${p.scriptLines?.length || 0} voice lines</p>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:auto;">
                <button type="button" data-h-open="${esc(p.id)}" class="btn btn-sm btn-primary">Open</button>
                ${p.finalVideoUrl ? `<a href="${esc(p.finalVideoUrl)}" download="${esc(p.filename)}" class="btn btn-sm" style="text-decoration:none;">Download MP4</a>` : ""}
                <button type="button" data-h-dup="${esc(p.id)}" class="btn btn-sm">Duplicate</button>
                <button type="button" data-h-del="${esc(p.id)}" class="btn btn-sm btn-danger">Delete</button>
              </div>
            </div>
          `).join("")}
        </div>
      </div>
    `;
    $("hist-q").addEventListener("input", e => {
      state.historyQuery = e.target.value;
      renderHistoryView(panel);
      const inp = $("hist-q"); inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length);
    });
    panel.querySelectorAll("[data-hf]").forEach(b => b.addEventListener("click", () => { state.historyFilter = b.dataset.hf; renderHistoryView(panel); }));
    panel.querySelectorAll("[data-h-open]").forEach(b => b.addEventListener("click", () => {
      state.activeProjectId = b.dataset.hOpen;
      state.activeTool = "command";
      syncPipelineFromProject(getProj());
      renderAll();
      syncMediaElements();
    }));
    panel.querySelectorAll("[data-h-dup]").forEach(b => b.addEventListener("click", async () => {
      const copy = await api(`/api/projects/${b.dataset.hDup}/duplicate`, { method: "POST" });
      state.projects.unshift(copy);
      renderChrome(); renderHistoryView(panel);
      toast(`Duplicated as ${copy.filename}`, "success");
    }));
    panel.querySelectorAll("[data-h-del]").forEach(b => b.addEventListener("click", async () => {
      if (state.projects.length <= 1) return toast("Keep at least one project", "warning");
      const d = await api(`/api/projects/${b.dataset.hDel}`, { method: "DELETE" });
      state.projects = d.projects;
      if (state.activeProjectId === b.dataset.hDel) state.activeProjectId = state.projects[0]?.id;
      renderAll();
      toast("Project deleted", "info");
    }));
  }

  /* ---------------------------------------------------------
     PIPELINE RENDER & BACKEND ACTIONS
  --------------------------------------------------------- */
  function renderPipeline() {
    $("pipeline-steps").innerHTML = state.pipeline.map((st, idx) => {
      const cls = st.status === "Done" ? "badge-success" : st.status === "Working" || st.status === "Partial" ? "badge-warning" : st.status === "Error" ? "badge-error" : "";
      const fillCls = st.status === "Done" ? "done" : st.status === "Working" ? "working" : "";
      return `
        <li class="pipeline-step">
          <div class="pipeline-row">
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
              <span class="step-num mono">${idx + 1}</span>
              <strong style="font-size:12.5px;">${esc(st.label)}</strong>
            </div>
            <span class="badge ${cls}">${esc(st.status)}</span>
          </div>
          <p class="pipeline-detail">${esc(st.detail)}</p>
          <div class="progress-track"><div class="progress-fill ${fillCls}" style="width:${st.pct}%;"></div></div>
        </li>
      `;
    }).join("");
    const done = state.pipeline.filter(s => s.status === "Done").length;
    $("pipeline-meta").textContent = state.busy ? state.busyMessage : `${done}/3 stages complete`;
  }

  async function runPlanScript(p) {
    if (state.busy) return;
    state.busy = true; state.busyMessage = "Planning script & voices...";
    setPipelineStage(0, "Working", 45, "Parsing speakers & languages (UR / Roman UR / EN)...");
    renderToolPanel();
    try {
      const data = await api(`/api/projects/${p.id}/plan`, {
        method: "POST",
        body: JSON.stringify({ prompt: p.prompt, duration: p.duration, aspect: p.aspect, voiceMode: p.voiceMode })
      });
      replaceProjectInState(data.project);
      setPipelineStage(0, "Done", 100, `Planned via ${data.provider} (${data.project.scriptLines.length} lines)`);
      syncPipelineFromProject(data.project);
      if (data.warning) toast(data.warning, "warning");
      else toast(`Planned ${data.project.scriptLines.length} voiceover lines via ${data.provider}`, "success");
    } catch (err) {
      setPipelineStage(0, "Error", 0, err.message);
      toast(`Script plan failed: ${err.message}`, "error");
    } finally {
      state.busy = false; state.busyMessage = "";
      renderAll();
      syncMediaElements();
    }
  }

  async function runStitchAudio(p, silent = false) {
    if (state.busy && !silent) return;
    const prevBusy = state.busy;
    if (!silent) { state.busy = true; state.busyMessage = "Generating & stitching MP3..."; }
    setPipelineStage(1, "Working", 55, "Generating per-line TTS & stitching with FFmpeg...");
    if (!silent) renderToolPanel();
    try {
      const data = await api(`/api/projects/${p.id}/audio/stitch`, {
        method: "POST",
        body: JSON.stringify({ gapMs: state.config.settings?.stitchGapMs ?? 280 })
      });
      replaceProjectInState(data.project);
      setPipelineStage(1, "Done", 100, `Master MP3 stitched (${Number(data.duration).toFixed(1)}s)`);
      if (data.warning) toast(data.warning, "warning");
      else toast(`Master MP3 ready (${Number(data.duration).toFixed(1)}s)`, "success");
      syncMediaElements();
      return data.project;
    } catch (err) {
      setPipelineStage(1, "Error", 0, err.message);
      toast(`Audio stitch failed: ${err.message}`, "error");
      throw err;
    } finally {
      if (!silent) {
        state.busy = prevBusy; state.busyMessage = "";
        renderAll();
      }
    }
  }

  async function runGenerateSingleClip(p, clipId) {
    if (state.busy) return;
    state.busy = true; state.busyMessage = "Rendering video clip...";
    setPipelineStage(2, "Working", 40, "Rendering scene clip...");
    renderToolPanel();
    try {
      const clip = p.clips.find(c => c.id === clipId);
      const data = await api(`/api/projects/${p.id}/clips/${clipId}/generate`, {
        method: "POST",
        body: JSON.stringify({ visualPrompt: clip?.visualPrompt })
      });
      replaceProjectInState(data.project);
      syncPipelineFromProject(data.project);
      if (data.warning) toast(data.warning, "warning");
      else toast(`Rendered clip via ${data.provider}`, "success");
    } catch (err) {
      toast(`Clip render failed: ${err.message}`, "error");
    } finally {
      state.busy = false; state.busyMessage = "";
      renderAll();
    }
  }

  async function runExportFinal(p, rerenderClips = false) {
    if (state.busy) return;
    state.busy = true; state.busyMessage = "Merging clips + MP3 → MP4...";
    setPipelineStage(2, "Working", 50, "Running FFmpeg merge (H.264 + AAC +faststart)...");
    renderToolPanel();
    $("download-label").textContent = "Exporting...";
    try {
      const data = await api(`/api/projects/${p.id}/export`, {
        method: "POST",
        body: JSON.stringify({ rerenderClips })
      });
      replaceProjectInState(data.project);
      syncPipelineFromProject(data.project);
      if (data.warning) toast(data.warning, "warning");
      else toast(`Final MP4 exported (${Number(data.duration).toFixed(1)}s)!`, "success");
      syncMediaElements();
      return data;
    } catch (err) {
      setPipelineStage(2, "Error", 0, err.message);
      toast(`Export failed: ${err.message}`, "error");
      throw err;
    } finally {
      state.busy = false; state.busyMessage = "";
      $("download-label").textContent = "Download MP4";
      renderAll();
    }
  }

  async function runFullPipeline(p) {
    if (state.busy) return;
    stopPlayback();
    state.busy = true;
    try {
      // 1. Plan Script & Speaker Assignment
      state.busyMessage = "1/3 Planning script & voices...";
      setPipelineStage(0, "Working", 40, "Parsing multi-voice dialogue...");
      renderToolPanel();
      const planned = await api(`/api/projects/${p.id}/plan`, {
        method: "POST",
        body: JSON.stringify({ prompt: p.prompt, duration: p.duration, aspect: p.aspect, voiceMode: p.voiceMode })
      });
      replaceProjectInState(planned.project);
      setPipelineStage(0, "Done", 100, `Planned via ${planned.provider} (${planned.project.scriptLines.length} lines)`);
      if (planned.warning) toast(planned.warning, "warning");

      // 2. Generate Per-Line Audio & Stitch Master MP3
      state.busyMessage = "2/3 Generating multi-voice MP3...";
      setPipelineStage(1, "Working", 50, "Synthesizing distinct speaker voices...");
      renderPipeline();
      const stitched = await api(`/api/projects/${p.id}/audio/stitch`, {
        method: "POST",
        body: JSON.stringify({ forceRegen: true, gapMs: state.config.settings?.stitchGapMs ?? 280 })
      });
      replaceProjectInState(stitched.project);
      setPipelineStage(1, "Done", 100, `Stitched master MP3 (${Number(stitched.duration).toFixed(1)}s)`);
      if (stitched.warning) toast(stitched.warning, "warning");

      // 3. Generate Clips & Merge Final MP4
      state.busyMessage = "3/3 Rendering clips & merging MP4...";
      setPipelineStage(2, "Working", 60, "Encoding clips & muxing audio via FFmpeg...");
      renderPipeline();
      const exported = await api(`/api/projects/${p.id}/export`, {
        method: "POST",
        body: JSON.stringify({ rerenderClips: true })
      });
      replaceProjectInState(exported.project);
      syncPipelineFromProject(exported.project);
      if (exported.warning) toast(exported.warning, "warning");
      toast(`${exported.project.filename} ready! Click Play or Download MP4.`, "success");
      syncMediaElements();
    } catch (err) {
      toast(`Pipeline error: ${err.message}`, "error");
    } finally {
      state.busy = false;
      state.busyMessage = "";
      renderAll();
    }
  }

  /* ---------------------------------------------------------
     REAL AUDIO / VIDEO PLAYER & REAL WAVEFORM PEAKS
  --------------------------------------------------------- */
  function applyAspectUI() {
    const p = getProj();
    const aspect = p?.aspect || "9:16";
    const frame = $("player-frame");
    frame.classList.remove("ratio-16-9", "ratio-1-1");
    if (aspect === "16:9") frame.classList.add("ratio-16-9");
    else if (aspect === "1:1") frame.classList.add("ratio-1-1");
    $("player-ratio-badge").textContent = aspect;
    $("player-aspect-select").value = aspect;
  }

  function syncMediaElements() {
    const p = getProj();
    if (!p) return;
    applyAspectUI();

    const video = $("preview-video");
    const audio = $("master-audio");
    const stageLayer = $("live-stage-layer");
    const img1 = $("stage-img-1");
    const img2 = $("stage-img-2");
    const art = $("stage-placeholder-art");

    // Theme backdrop
    stageLayer.className = `player-theme-bg ${p.theme || "oil"}`;
    const themeLabels = { oil: "ORGANIC ARGAN OIL", perfume: "ROYAL OUD ELIXIR", coffee: "SINGLE ORIGIN ROAST", tech: "STUDIO AUDIO PRO", studio: "BAJWA AI STUDIO" };
    $("stage-theme-label").textContent = themeLabels[p.theme] || "BAJWA AI STUDIO";

    // Uploaded images directly visible inside player!
    const has1 = Boolean(p.images?.img1?.url);
    const has2 = Boolean(p.images?.img2?.url);
    img1.classList.toggle("hidden", !has1);
    if (has1 && img1.getAttribute("src") !== p.images.img1.url) img1.src = p.images.img1.url;
    img2.classList.toggle("hidden", !has2);
    if (has2 && img2.getAttribute("src") !== p.images.img2.url) img2.src = p.images.img2.url;
    art.classList.toggle("hidden", has1 || has2);

    // Final MP4 video takes precedence in player when exported
    if (p.finalVideoUrl) {
      if (video.getAttribute("src") !== p.finalVideoUrl) {
        video.src = p.finalVideoUrl;
        video.load();
      }
      video.classList.remove("hidden");
      stageLayer.classList.add("hidden");
      $("player-source-badge").textContent = "Final MP4";
      $("player-source-badge").className = "badge badge-success";
    } else {
      video.removeAttribute("src");
      video.classList.add("hidden");
      stageLayer.classList.remove("hidden");
      $("player-source-badge").textContent = has1 || has2 ? "Uploaded Frames" : "Live Stage";
      $("player-source-badge").className = "badge";
    }

    // Master stitched MP3
    if (p.stitchedAudioUrl) {
      if (audio.getAttribute("src") !== p.stitchedAudioUrl) {
        audio.src = p.stitchedAudioUrl;
        audio.load();
      }
      $("wave-source-tag").textContent = "Real MP3";
      $("wave-source-tag").className = "badge badge-success";
    } else {
      audio.removeAttribute("src");
      $("wave-source-tag").textContent = "Not stitched";
      $("wave-source-tag").className = "badge";
    }

    $("safe-zone-guide").classList.toggle("hidden", !state.showGuides || p.aspect !== "9:16");
    updateOverlayCaption();
    updateTimeUI();
    drawWaveform();
  }

  function updateOverlayCaption() {
    const p = getProj();
    const box = $("player-caption-box");
    const pill = $("player-speaker-pill");
    if (!p || !state.showCaptions || p.finalVideoUrl) {
      box.classList.add("hidden");
      pill.classList.add("hidden");
      return;
    }
    const clips = p.clips || [];
    const lines = p.scriptLines || [];
    const activeClip = clips.find(c => state.currentTime >= c.start && state.currentTime < c.start + c.dur) || clips[0];
    const activeLine = lines.find(l => l.id === activeClip?.lineId) || lines[0];
    const text = activeLine?.text || activeClip?.caption || "";
    if (!text) { box.classList.add("hidden"); pill.classList.add("hidden"); return; }
    box.textContent = text;
    box.classList.toggle("urdu", hasUrdu(text));
    box.setAttribute("dir", hasUrdu(text) ? "rtl" : "ltr");
    box.classList.remove("hidden");
    if (activeLine?.speaker) {
      pill.textContent = `${activeLine.speaker} (${activeLine.language || ""})`;
      pill.classList.remove("hidden");
    }
  }

  function updateStageImageCrossfade() {
    const p = getProj();
    if (!p || p.finalVideoUrl) return;
    const has1 = Boolean(p.images?.img1?.url);
    const has2 = Boolean(p.images?.img2?.url);
    if (has1 && has2) {
      const dur = Math.max(1, Number(p.duration) || 10);
      const half = state.currentTime >= dur * 0.5;
      $("stage-img-2").style.opacity = half ? "1" : "0";
    }
  }

  function getActiveDuration() {
    const p = getProj();
    const video = $("preview-video");
    const audio = $("master-audio");
    if (p?.finalVideoUrl && Number.isFinite(video.duration) && video.duration > 0) return video.duration;
    if (p?.stitchedAudioUrl && Number.isFinite(audio.duration) && audio.duration > 0) return audio.duration;
    return Math.max(1, Number(p?.stitchedDuration || p?.duration || 10));
  }

  function updateTimeUI() {
    const dur = getActiveDuration();
    $("timecode").textContent = `${fmtTime(state.currentTime)} / ${fmtTime(dur)}`;
    $("seek-slider").value = String(Math.min(1000, Math.round((state.currentTime / dur) * 1000)));
  }

  function playLineMp3(url) {
    const el = $("line-preview-audio");
    stopPlayback();
    el.src = url;
    el.muted = state.muted;
    el.play().catch(() => toast("Click again to allow audio playback.", "warning"));
  }

  function togglePlayback(forcePlay) {
    const wantPlay = typeof forcePlay === "boolean" ? forcePlay : !state.playing;
    if (!wantPlay) { stopPlayback(); return; }

    const p = getProj();
    if (!p) return;
    const video = $("preview-video");
    const audio = $("master-audio");
    $("line-preview-audio").pause();

    state.playing = true;
    $("play-icon").classList.add("hidden");
    $("pause-icon").classList.remove("hidden");
    $("play-overlay-btn").classList.add("hidden");
    $("stage-img-1").classList.add("kb-playing");
    $("stage-img-2").classList.add("kb-playing");

    if (p.finalVideoUrl && video.src) {
      video.muted = state.muted;
      if (state.currentTime >= getActiveDuration() - 0.1) video.currentTime = 0;
      else video.currentTime = state.currentTime;
      video.play().catch(() => stopPlayback());
    } else if (p.stitchedAudioUrl && audio.src) {
      audio.muted = state.muted;
      if (state.currentTime >= getActiveDuration() - 0.1) audio.currentTime = 0;
      else audio.currentTime = state.currentTime;
      audio.play().catch(() => stopPlayback());
    } else {
      // Gentle silent timeline preview if user hasn't generated MP3 yet
      if (state.currentTime >= getActiveDuration() - 0.05) state.currentTime = 0;
      state.virtualLastTs = performance.now();
      state.virtualRaf = requestAnimationFrame(tickVirtual);
    }
  }

  function tickVirtual(ts) {
    if (!state.playing) return;
    const p = getProj();
    if (p?.finalVideoUrl || p?.stitchedAudioUrl) return;
    const dt = (ts - state.virtualLastTs) / 1000;
    state.virtualLastTs = ts;
    state.currentTime += dt;
    if (state.currentTime >= getActiveDuration()) {
      state.currentTime = getActiveDuration();
      updateTimeUI(); updateOverlayCaption(); updateStageImageCrossfade(); drawWaveform();
      stopPlayback();
      return;
    }
    updateTimeUI(); updateOverlayCaption(); updateStageImageCrossfade(); drawWaveform();
    state.virtualRaf = requestAnimationFrame(tickVirtual);
  }

  function stopPlayback() {
    state.playing = false;
    cancelAnimationFrame(state.virtualRaf);
    $("preview-video").pause();
    $("master-audio").pause();
    $("play-icon").classList.remove("hidden");
    $("pause-icon").classList.add("hidden");
    $("play-overlay-btn").classList.remove("hidden");
    $("stage-img-1").classList.remove("kb-playing");
    $("stage-img-2").classList.remove("kb-playing");
    drawWaveform();
  }

  function seekToTime(sec) {
    const dur = getActiveDuration();
    state.currentTime = Math.max(0, Math.min(dur, sec));
    const p = getProj();
    if (p?.finalVideoUrl && $("preview-video").src) $("preview-video").currentTime = state.currentTime;
    if (p?.stitchedAudioUrl && $("master-audio").src) $("master-audio").currentTime = state.currentTime;
    updateTimeUI();
    updateOverlayCaption();
    updateStageImageCrossfade();
    drawWaveform();
  }

  function drawWaveform() {
    const canvas = $("waveform-canvas");
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const cs = getComputedStyle(document.documentElement);
    const playedCol = cs.getPropertyValue("--primary").trim() || "#e5a93b";
    const idleCol = cs.getPropertyValue("--border").trim() || "#3a404c";
    const p = getProj();
    const realPeaks = p?.waveformPeaks?.length ? p.waveformPeaks : null;
    const bars = realPeaks || Array.from({ length: 84 }, (_, i) => 0.16 + 0.08 * Math.abs(Math.sin(i * 0.35)));
    const step = rect.width / bars.length;
    const bw = Math.max(1.5, step * 0.56);
    const prog = Math.max(0, Math.min(1, state.currentTime / getActiveDuration()));

    bars.forEach((amp, i) => {
      const h = Math.max(4, amp * (rect.height - 6));
      const x = i * step + (step - bw) / 2;
      const y = (rect.height - h) / 2;
      ctx.fillStyle = (i / bars.length) <= prog ? playedCol : idleCol;
      ctx.globalAlpha = realPeaks ? 1 : 0.45;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x, y, bw, h, bw / 2) : ctx.rect(x, y, bw, h);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  /* ---------------------------------------------------------
     MODALS: API KEYS & SETTINGS
  --------------------------------------------------------- */
  function openModal(id) { $(id).classList.remove("hidden"); }
  function closeModal(id) { $(id).classList.add("hidden"); }

  function renderApiKeysModal() {
    $("api-keys-body").innerHTML = API_FIELDS.map(f => {
      const meta = state.config.apiKeys?.[f.id] || { configured: false, hint: "" };
      return `
        <div class="provider-row">
          <div class="provider-row-head">
            <label for="api-${f.id}" style="font-size:12.5px;font-weight:650;">${esc(f.label)}</label>
            <span class="badge ${meta.configured ? "badge-success" : ""}">${meta.configured ? `Saved (${esc(meta.hint)})` : "Not set"}</span>
          </div>
          <div class="provider-input-row">
            <input id="api-${f.id}" data-api-field="${f.id}" type="password" class="input mono" placeholder="${meta.configured ? "Leave blank to keep saved key" : esc(f.placeholder)}" />
            <button type="button" data-test-provider="${f.id}" class="btn btn-sm" style="height:34px;">Test</button>
          </div>
          <span style="font-size:11px;color:var(--muted);">${esc(f.desc)}</span>
        </div>
      `;
    }).join("");

    $("api-keys-body").querySelectorAll("[data-test-provider]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const prov = btn.dataset.testProvider;
        const val = $(`api-${prov}`).value.trim();
        btn.disabled = true; btn.textContent = "...";
        try {
          const d = await api(`/api/config/test/${prov}`, { method: "POST", body: JSON.stringify({ apiKey: val }) });
          toast(d.message, "success");
        } catch (err) {
          toast(err.message, "error");
        } finally {
          btn.disabled = false; btn.textContent = "Test";
        }
      });
    });
  }

  function populateSettingsModal() {
    const pr = state.config.providerPrefs || {};
    const st = state.config.settings || {};
    $("pref-script").value = pr.script || "auto";
    $("pref-tts").value = pr.tts || "auto";
    $("pref-video").value = pr.video || "auto";
    $("pref-replicate-model").value = pr.replicateModel || "minimax/video-01";
    $("pref-eleven-model").value = pr.elevenlabsModel || "eleven_multilingual_v2";
    $("pref-openai-tts-model").value = pr.openaiTtsModel || "gpt-4o-mini-tts";
    $("set-resolution").value = st.resolution || "720p";
    $("set-fps").value = String(st.fps || 30);
    $("set-gap-ms").value = String(st.stitchGapMs ?? 280);
    $("set-gap-label").textContent = String(st.stitchGapMs ?? 280);
    $("set-captions").checked = st.autoCaptions !== false;
    $("set-safezones").checked = Boolean(st.safeZones);
  }

  /* ---------------------------------------------------------
     MASTER RENDER & EVENTS
  --------------------------------------------------------- */
  function renderAll() {
    renderChrome();
    renderToolPanel();
    renderPipeline();
    applyAspectUI();
    updateOverlayCaption();
    updateTimeUI();
    drawWaveform();
  }

  function closeMobileSidebar() {
    $("sidebar").classList.remove("open");
    $("sidebar-backdrop").classList.add("hidden");
  }

  function bindEvents() {
    $("mobile-menu-btn").addEventListener("click", () => {
      $("sidebar").classList.add("open");
      $("sidebar-backdrop").classList.remove("hidden");
    });
    $("sidebar-backdrop").addEventListener("click", closeMobileSidebar);
    $("brand-home-btn").addEventListener("click", () => { state.activeTool = "command"; renderAll(); });
    $("theme-toggle-btn").addEventListener("click", () => {
      document.documentElement.classList.toggle("light");
      drawWaveform();
    });

    $("new-project-btn").addEventListener("click", async () => {
      const p = await api("/api/projects", { method: "POST", body: JSON.stringify({}) });
      state.projects.unshift(p);
      state.activeProjectId = p.id;
      state.activeTool = "command";
      syncPipelineFromProject(p);
      renderAll();
      syncMediaElements();
      toast(`Created ${p.filename}`, "success");
    });

    $("file-input-img1").addEventListener("change", e => {
      const f = e.target.files?.[0];
      if (f) uploadImageToServer("img1", f);
      e.target.value = "";
    });
    $("file-input-img2").addEventListener("change", e => {
      const f = e.target.files?.[0];
      if (f) uploadImageToServer("img2", f);
      e.target.value = "";
    });

    $("pipeline-run-all-btn").addEventListener("click", () => { const p = getProj(); if (p) runFullPipeline(p); });

    // Transport & media events
    $("play-pause-btn").addEventListener("click", () => togglePlayback());
    $("play-overlay-btn").addEventListener("click", () => togglePlayback(true));
    $("restart-btn").addEventListener("click", () => { seekToTime(0); togglePlayback(true); });
    $("seek-slider").addEventListener("input", e => seekToTime((Number(e.target.value) / 1000) * getActiveDuration()));
    $("mute-btn").addEventListener("click", () => {
      state.muted = !state.muted;
      $("preview-video").muted = state.muted;
      $("master-audio").muted = state.muted;
      $("line-preview-audio").muted = state.muted;
      $("vol-on").classList.toggle("hidden", state.muted);
      $("vol-off").classList.toggle("hidden", !state.muted);
    });
    $("toggle-captions-btn").addEventListener("click", () => { state.showCaptions = !state.showCaptions; updateOverlayCaption(); });
    $("toggle-guides-btn").addEventListener("click", () => {
      state.showGuides = !state.showGuides;
      $("safe-zone-guide").classList.toggle("hidden", !state.showGuides || getProj()?.aspect !== "9:16");
    });
    $("player-aspect-select").addEventListener("change", e => {
      const p = getProj(); if (!p) return;
      p.aspect = e.target.value;
      saveProjectDebounced();
      applyAspectUI();
      renderChrome();
    });

    // Real <video> & <audio> sync callbacks
    $("preview-video").addEventListener("timeupdate", () => {
      if (!state.playing || !getProj()?.finalVideoUrl) return;
      state.currentTime = $("preview-video").currentTime;
      updateTimeUI(); drawWaveform();
    });
    $("preview-video").addEventListener("ended", stopPlayback);
    $("master-audio").addEventListener("timeupdate", () => {
      if (!state.playing || getProj()?.finalVideoUrl) return;
      state.currentTime = $("master-audio").currentTime;
      updateTimeUI(); updateOverlayCaption(); updateStageImageCrossfade(); drawWaveform();
    });
    $("master-audio").addEventListener("ended", stopPlayback);

    // Waveform scrubbing
    const wave = $("waveform-canvas");
    let drag = false;
    const seekWave = (x) => {
      const r = wave.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (x - r.left) / r.width));
      seekToTime(frac * getActiveDuration());
    };
    wave.addEventListener("pointerdown", e => { drag = true; wave.setPointerCapture(e.pointerId); seekWave(e.clientX); });
    wave.addEventListener("pointermove", e => { if (drag) seekWave(e.clientX); });
    wave.addEventListener("pointerup", () => { drag = false; });

    // Listen Preview: plays real stitched MP3 (generates & stitches first if missing!)
    $("listen-preview-btn").addEventListener("click", async () => {
      const p = getProj(); if (!p) return;
      if (!p.stitchedAudioUrl) {
        try {
          await runStitchAudio(p, false);
        } catch { return; }
      }
      seekToTime(0);
      togglePlayback(true);
    });

    // Download MP4: exports real FFmpeg MP4 if not built yet, then downloads file!
    $("download-mp4-btn").addEventListener("click", async () => {
      const p = getProj(); if (!p) return;
      let url = p.finalVideoUrl;
      if (!url) {
        try {
          const data = await runExportFinal(p, false);
          url = data?.videoUrl;
        } catch { return; }
      }
      if (url) {
        const a = document.createElement("a");
        a.href = url;
        a.download = p.filename || "Bajwa_AI_Studio.mp4";
        document.body.appendChild(a);
        a.click();
        a.remove();
        toast(`Downloading ${p.filename}`, "success");
      }
    });

    $("export-script-btn").addEventListener("click", () => {
      const p = getProj(); if (!p) return;
      const blob = new Blob([JSON.stringify(p, null, 2)], { type: "application/json" });
      const u = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = u;
      a.download = p.filename.replace(/\.mp4$/i, "") + "_script.json";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 2000);
      toast("Exported project JSON", "success");
    });

    // Modals
    $("open-api-keys-btn").addEventListener("click", () => { renderApiKeysModal(); openModal("api-keys-modal"); });
    $("open-settings-btn").addEventListener("click", () => { populateSettingsModal(); openModal("settings-modal"); });
    document.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => closeModal(b.dataset.close)));
    $("set-gap-ms").addEventListener("input", e => { $("set-gap-label").textContent = e.target.value; });

    $("save-keys-btn").addEventListener("click", async () => {
      const apiKeys = {};
      $("api-keys-body").querySelectorAll("[data-api-field]").forEach(inp => {
        if (inp.value.trim()) apiKeys[inp.dataset.apiField] = inp.value.trim();
      });
      try {
        state.config = await api("/api/config", { method: "PUT", body: JSON.stringify({ apiKeys }) });
        closeModal("api-keys-modal");
        renderChrome();
        toast("API keys saved to local server config", "success");
      } catch (err) {
        toast(err.message, "error");
      }
    });

    $("clear-keys-btn").addEventListener("click", async () => {
      state.config = await api("/api/config", { method: "PUT", body: JSON.stringify({ clearKeys: true }) });
      renderApiKeysModal();
      renderChrome();
      toast("Cleared all stored API keys (mock fallback active)", "info");
    });

    $("save-settings-btn").addEventListener("click", async () => {
      const providerPrefs = {
        script: $("pref-script").value,
        tts: $("pref-tts").value,
        video: $("pref-video").value,
        replicateModel: $("pref-replicate-model").value.trim() || "minimax/video-01",
        elevenlabsModel: $("pref-eleven-model").value.trim() || "eleven_multilingual_v2",
        openaiTtsModel: $("pref-openai-tts-model").value.trim() || "gpt-4o-mini-tts"
      };
      const settings = {
        resolution: $("set-resolution").value,
        fps: Number($("set-fps").value) || 30,
        stitchGapMs: Number($("set-gap-ms").value) || 280,
        autoCaptions: $("set-captions").checked,
        safeZones: $("set-safezones").checked
      };
      state.config = await api("/api/config", { method: "PUT", body: JSON.stringify({ providerPrefs, settings }) });
      state.showCaptions = settings.autoCaptions;
      state.showGuides = settings.safeZones;
      closeModal("settings-modal");
      renderChrome();
      syncMediaElements();
      toast("Settings saved", "success");
    });

    $("reset-demo-btn").addEventListener("click", async () => {
      const d = await api("/api/reset", { method: "POST" });
      state.projects = d.projects;
      state.voices = d.voices.voices;
      state.speakerPresets = d.voices.presets;
      state.activeProjectId = state.projects[0]?.id;
      closeModal("settings-modal");
      syncPipelineFromProject(getProj());
      renderAll();
      syncMediaElements();
      toast("Demo workspace reset", "info");
    });

    window.addEventListener("resize", drawWaveform);
    document.addEventListener("keydown", e => {
      if (e.key === "Escape") { closeModal("api-keys-modal"); closeModal("settings-modal"); closeMobileSidebar(); }
    });
  }

  // PWA service worker registration & install prompt handling
  let deferredInstallPrompt = null;
  const installBtn = $("pwa-install-btn");
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (installBtn) installBtn.classList.remove("hidden");
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    if (installBtn) installBtn.classList.add("hidden");
    toast("Bajwa AI Studio installed", "success");
  });
  if (installBtn) {
    installBtn.addEventListener("click", async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice.catch(() => {});
      deferredInstallPrompt = null;
      installBtn.classList.add("hidden");
    });
  }
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }

  // Respect manifest shortcut ?tool=<id>
  try {
    const startTool = new URLSearchParams(window.location.search).get("tool");
    if (startTool && TOOLS.some(t => t.id === startTool)) state.activeTool = startTool;
  } catch {}

  bindEvents();
  loadAllData().catch(err => toast(`Failed to initialize studio: ${err.message}`, "error"));
})();
