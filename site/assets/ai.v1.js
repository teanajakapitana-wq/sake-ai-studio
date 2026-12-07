/* ==========================================================================
   SAKE AI STUDIO — Multi-Provider Chat Client, Markdown & Local History
   Developed by Muhammad Ma'mun, S.Sos
   ========================================================================== */
(function () {
  "use strict";

  const STORAGE_CFG = "sake_ai_cfg_v1";
  const STORAGE_THREADS = "sake_ai_threads_v1";

  const MODELS = {
    groq: [
      { id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B Versatile (Gratis Ngebut)" },
      { id: "llama-3.1-8b-instant", label: "Llama 3.1 8B Instant (Ultra Cepat)" },
      { id: "qwen/qwen3-32b", label: "Qwen 3 32B" },
      { id: "mixtral-8x7b-32768", label: "Mixtral 8x7B 32K" }
    ],
    gemini: [
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash (Gratis & Pintar)" },
      { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
      { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash" }
    ],
    openrouter: [
      { id: "meta-llama/llama-3.3-70b-instruct:free", label: "Llama 3.3 70B (Free)" },
      { id: "deepseek/deepseek-chat-v3-0324:free", label: "DeepSeek V3 (Free)" },
      { id: "qwen/qwen3-235b-a22b:free", label: "Qwen 3 235B (Free)" },
      { id: "google/gemini-2.0-flash-exp:free", label: "Gemini 2.0 Flash Exp (Free)" }
    ],
    custom: [
      { id: "gpt-4o-mini", label: "Custom Model (isi di Pengaturan)" }
    ]
  };

  const PERSONAS = {
    n3on: "Kamu adalah asisten AI pribadi yang cerdas, santai, lugas, bicara dalam Bahasa Indonesia kasual tanpa basa-basi korporat. Jawab langsung ke inti solusi.",
    coder: "Kamu adalah Principal Full-Stack Engineer. Berikan kode lengkap siap pakai tanpa placeholder, jelaskan langkah menjalankan, dan sebutkan edge-case penting secara ringkas.",
    creator: "Kamu adalah ahli strategi konten kreator Indonesia. Buat viral hooks, skrip Shorts/Reels/TikTok yang punchy, dan struktur storytelling yang bikin penonton bertahan sampai akhir.",
    translator: "Kamu adalah penerjemah profesional Indonesia <-> Inggris yang natural, kontekstual, dan tidak kaku."
  };

  const $ = (id) => document.getElementById(id);

  function loadConfig() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_CFG) || "{}");
      return Object.assign({
        provider: "groq",
        model: "llama-3.3-70b-versatile",
        customModel: "",
        baseUrl: "",
        keys: { groq: "", gemini: "", openrouter: "", custom: "" },
        persona: "n3on",
        systemPrompt: PERSONAS.n3on,
        temperature: 0.7
      }, raw, {
        keys: Object.assign({ groq: "", gemini: "", openrouter: "", custom: "" }, raw.keys || {})
      });
    } catch (_) {
      return {
        provider: "groq",
        model: "llama-3.3-70b-versatile",
        customModel: "",
        baseUrl: "",
        keys: { groq: "", gemini: "", openrouter: "", custom: "" },
        persona: "n3on",
        systemPrompt: PERSONAS.n3on,
        temperature: 0.7
      };
    }
  }

  function loadThreads() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_THREADS) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  const state = {
    cfg: loadConfig(),
    threads: loadThreads(),
    activeId: "",
    busy: false
  };

  if (!state.threads.length) {
    const first = { id: "t_" + Date.now(), title: "Obrolan Baru", updatedAt: new Date().toISOString(), messages: [] };
    state.threads.push(first);
  }
  state.activeId = state.threads[0].id;

  function saveConfig() {
    localStorage.setItem(STORAGE_CFG, JSON.stringify(state.cfg));
  }

  function saveThreads() {
    localStorage.setItem(STORAGE_THREADS, JSON.stringify(state.threads));
  }

  function activeThread() {
    return state.threads.find((t) => t.id === state.activeId) || state.threads[0];
  }

  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function renderMarkdown(md) {
    const parts = String(md || "").split(/```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g);
    let html = "";
    for (let i = 0; i < parts.length; i += 3) {
      const textChunk = parts[i] || "";
      if (textChunk.trim()) {
        const safe = esc(textChunk)
          .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
          .replace(/`([^`]+)`/g, "<code>$1</code>")
          .replace(/\n\n+/g, "</p><p>")
          .replace(/\n/g, "<br>");
        html += `<p>${safe}</p>`;
      }
      if (i + 2 < parts.length) {
        const lang = esc(parts[i + 1] || "code");
        const codeRaw = parts[i + 2] || "";
        const encoded = encodeURIComponent(codeRaw);
        html += `
          <div class="code-block-wrap">
            <div class="code-block-head">
              <span>${lang}</span>
              <button type="button" class="mini-copy-btn" data-copy-code="${encoded}">📋 Salin Kode</button>
            </div>
            <pre><code>${esc(codeRaw)}</code></pre>
          </div>
        `;
      }
    }
    return html || "<p></p>";
  }

  function effectiveModel() {
    return state.cfg.customModel.trim() || state.cfg.model;
  }

  function syncModelSelectors() {
    const prov = state.cfg.provider;
    const list = MODELS[prov] || MODELS.groq;
    $("quickProviderSelect").value = prov;
    $("quickModelSelect").innerHTML = list.map((m) => `<option value="${esc(m.id)}">${esc(m.label)}</option>`).join("");
    if (!list.some((m) => m.id === state.cfg.model)) {
      state.cfg.model = list[0].id;
    }
    $("quickModelSelect").value = state.cfg.model;
    const hasKey = Boolean((state.cfg.keys[prov] || "").trim());
    $("activeModelBadge").textContent = `${prov.toUpperCase()} • ${effectiveModel()} ${hasKey ? "✓ Key Siap" : "• Belum isi API Key"}`;
  }

  function renderThreads() {
    const box = $("threadList");
    box.innerHTML = state.threads.map((t) => `
      <div class="thread-item ${t.id === state.activeId ? "active" : ""}" data-thread-id="${esc(t.id)}">
        <div class="thread-item-title">💬 ${esc(t.title || "Obrolan Baru")}</div>
        <button type="button" class="thread-del-btn" data-del-thread="${esc(t.id)}" title="Hapus">✕</button>
      </div>
    `).join("");
  }

  function renderMessages() {
    const thread = activeThread();
    $("activeThreadTitle").textContent = thread.title || "Obrolan Baru";
    const vp = $("messagesViewport");
    if (!thread.messages.length) {
      const hasKey = Boolean((state.cfg.keys[state.cfg.provider] || "").trim());
      vp.innerHTML = `
        <div class="empty-hero card-3d">
          <div class="emblem-3d">🧠</div>
          <h1>Sake AI <span>24/7 Studio</span></h1>
          <p>${hasKey
            ? "Server pribadi aktif 24 jam tanpa antre GPU. Langsung ketik apa aja atau pilih prompt cepat di bawah."
            : "Klik tombol <strong>🔑 API Key</strong> di pojok kanan atas untuk tempel API key gratis Groq / Gemini (butuh 15 detik, tersimpan aman di browser lo)."
          }</p>
          <div class="starter-grid">
            <button type="button" class="starter-chip" data-starter="Buatkan 5 ide konten Shorts/Reels viral tentang AI & productivity untuk audiens Indonesia lengkap dengan hook 3 detik pertama.">🎬 5 Ide &amp; Hook Shorts Viral</button>
            <button type="button" class="starter-chip" data-starter="Buatkan skrip Node.js sederhana untuk memantau status uptime beberapa website dan kirim notifikasi ke Telegram.">💻 Skrip Monitor Website + Telegram</button>
            <button type="button" class="starter-chip" data-starter="Bantu susun penawaran jasa pembuatan website profesional untuk sekolah/UMKM dengan bahasa yang meyakinkan.">🧾 Draf Penawaran Jasa Klien</button>
            <button type="button" class="starter-chip" data-starter="Jelaskan cara kerja Cloudflare Workers dan kapan sebaiknya pakai Workers vs shared hosting dalam bahasa santai.">⚡ Jelasin Cloudflare Workers Santai</button>
          </div>
        </div>
      `;
      return;
    }

    vp.innerHTML = thread.messages.map((m, idx) => `
      <div class="msg-row ${m.role}">
        <div class="msg-bubble">${m.role === "assistant" ? renderMarkdown(m.content) : `<p>${esc(m.content).replace(/\n/g, "<br>")}</p>`}</div>
        ${m.role === "assistant" ? `
          <div class="msg-footer">
            <span>⚡ ${esc(m.meta || effectiveModel())}</span>
            <button type="button" class="mini-copy-btn" data-copy-msg="${idx}">📋 Salin</button>
          </div>
        ` : ""}
      </div>
    `).join("");
    vp.scrollTop = vp.scrollHeight;
  }

  function openSettings() {
    const p = state.cfg.provider;
    $("cfgProvider").value = p;
    $("cfgCustomModel").value = state.cfg.customModel || "";
    $("cfgApiKey").value = state.cfg.keys[p] || "";
    $("cfgKeyProviderLabel").textContent = p.toUpperCase();
    $("cfgBaseUrl").value = state.cfg.baseUrl || "";
    $("cfgBaseUrlGroup").classList.toggle("hidden", p !== "custom");
    $("cfgPersonaPreset").value = state.cfg.persona || "n3on";
    $("cfgTemp").value = String(state.cfg.temperature ?? 0.7);
    $("tempValLabel").textContent = String(state.cfg.temperature ?? 0.7);
    $("cfgSystemPrompt").value = state.cfg.systemPrompt || PERSONAS.n3on;
    $("settingsModal").classList.remove("hidden");
  }

  async function sendMessage(text) {
    const clean = text.trim();
    if (!clean || state.busy) return;
    const prov = state.cfg.provider;
    const apiKey = (state.cfg.keys[prov] || "").trim();
    if (!apiKey) {
      showToast("🔑 Masukkan API Key gratis dulu di Pengaturan");
      openSettings();
      return;
    }

    const thread = activeThread();
    if (!thread.messages.length) {
      thread.title = clean.slice(0, 42) + (clean.length > 42 ? "…" : "");
    }
    thread.messages.push({ role: "user", content: clean });
    thread.updatedAt = new Date().toISOString();
    saveThreads();
    renderThreads();
    renderMessages();

    state.busy = true;
    $("sendBtn").disabled = true;
    $("sendBtn").textContent = "⏳ Mikir...";

    // Append live thinking bubble
    const vp = $("messagesViewport");
    const thinking = document.createElement("div");
    thinking.className = "msg-row assistant";
    thinking.innerHTML = `<div class="msg-bubble"><p>⚡ Menghubungi <strong>${esc(effectiveModel())}</strong>…</p></div>`;
    vp.appendChild(thinking);
    vp.scrollTop = vp.scrollHeight;

    try {
      const resp = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: prov,
          apiKey,
          model: effectiveModel(),
          baseUrl: state.cfg.baseUrl,
          systemPrompt: state.cfg.systemPrompt,
          temperature: state.cfg.temperature,
          messages: thread.messages.map((m) => ({ role: m.role, content: m.content }))
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${resp.status}`);
      }
      const sec = ((data.latencyMs || 0) / 1000).toFixed(2);
      thread.messages.push({
        role: "assistant",
        content: data.reply,
        meta: `${sec}s · ${data.model || effectiveModel()}`
      });
      thread.updatedAt = new Date().toISOString();
      saveThreads();
    } catch (err) {
      thread.messages.push({
        role: "assistant",
        content: `⚠️ **Gagal membalas:** ${err.message}`,
        meta: "Error"
      });
      saveThreads();
      showToast(err.message);
    } finally {
      state.busy = false;
      $("sendBtn").disabled = false;
      $("sendBtn").textContent = "🚀 Kirim";
      renderMessages();
    }
  }

  // Event listeners
  $("chatForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const val = $("promptInput").value;
    $("promptInput").value = "";
    $("promptInput").style.height = "auto";
    sendMessage(val);
  });

  $("promptInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      $("chatForm").requestSubmit();
    }
  });

  $("promptInput").addEventListener("input", () => {
    const ta = $("promptInput");
    ta.style.height = "auto";
    ta.style.height = Math.min(170, ta.scrollHeight) + "px";
  });

  $("newChatBtn").addEventListener("click", () => {
    const t = { id: "t_" + Date.now(), title: "Obrolan Baru", updatedAt: new Date().toISOString(), messages: [] };
    state.threads.unshift(t);
    state.activeId = t.id;
    saveThreads();
    renderThreads();
    renderMessages();
    $("sidebar").classList.remove("open");
    $("sidebarBackdrop").classList.add("hidden");
    $("promptInput").focus();
  });

  $("quickProviderSelect").addEventListener("change", (e) => {
    state.cfg.provider = e.target.value;
    state.cfg.customModel = "";
    syncModelSelectors();
    saveConfig();
  });

  $("quickModelSelect").addEventListener("change", (e) => {
    state.cfg.model = e.target.value;
    state.cfg.customModel = "";
    syncModelSelectors();
    saveConfig();
  });

  $("openSettingsBtn").addEventListener("click", openSettings);
  $("topSettingsBtn").addEventListener("click", openSettings);
  $("closeSettingsBtn").addEventListener("click", () => $("settingsModal").classList.add("hidden"));

  $("cfgProvider").addEventListener("change", (e) => {
    const p = e.target.value;
    $("cfgKeyProviderLabel").textContent = p.toUpperCase();
    $("cfgApiKey").value = state.cfg.keys[p] || "";
    $("cfgBaseUrlGroup").classList.toggle("hidden", p !== "custom");
  });

  $("cfgPersonaPreset").addEventListener("change", (e) => {
    const v = e.target.value;
    if (PERSONAS[v]) $("cfgSystemPrompt").value = PERSONAS[v];
  });

  $("cfgTemp").addEventListener("input", (e) => {
    $("tempValLabel").textContent = e.target.value;
  });

  $("settingsForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const p = $("cfgProvider").value;
    state.cfg.provider = p;
    state.cfg.keys[p] = $("cfgApiKey").value.trim();
    state.cfg.customModel = $("cfgCustomModel").value.trim();
    state.cfg.baseUrl = $("cfgBaseUrl").value.trim();
    state.cfg.persona = $("cfgPersonaPreset").value;
    state.cfg.systemPrompt = $("cfgSystemPrompt").value.trim();
    state.cfg.temperature = Number($("cfgTemp").value) || 0.7;
    saveConfig();
    syncModelSelectors();
    renderMessages();
    $("settingsModal").classList.add("hidden");
    showToast("💾 Pengaturan & API Key tersimpan di browser");
  });

  $("exportMdBtn").addEventListener("click", () => {
    const t = activeThread();
    const md = [`# ${t.title}\n`].concat(
      t.messages.map((m) => `## ${m.role === "user" ? "Operator" : "Sake AI"}\n\n${m.content}\n`)
    ).join("\n");
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `sake-ai-chat-${Date.now()}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  });

  $("exportJsonBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state.threads, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `sake-ai-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  });

  $("clearAllChatsBtn").addEventListener("click", () => {
    if (!window.confirm("Hapus semua riwayat chat lokal di browser ini?")) return;
    state.threads = [{ id: "t_" + Date.now(), title: "Obrolan Baru", updatedAt: new Date().toISOString(), messages: [] }];
    state.activeId = state.threads[0].id;
    saveThreads();
    renderThreads();
    renderMessages();
    $("settingsModal").classList.add("hidden");
    showToast("🗑️ Semua riwayat chat dibersihkan");
  });

  $("mobileMenuBtn").addEventListener("click", () => {
    $("sidebar").classList.toggle("open");
    $("sidebarBackdrop").classList.toggle("hidden");
  });
  $("sidebarBackdrop").addEventListener("click", () => {
    $("sidebar").classList.remove("open");
    $("sidebarBackdrop").classList.add("hidden");
  });

  document.addEventListener("click", (e) => {
    const delBtn = e.target.closest("[data-del-thread]");
    if (delBtn) {
      e.stopPropagation();
      const id = delBtn.getAttribute("data-del-thread");
      state.threads = state.threads.filter((t) => t.id !== id);
      if (!state.threads.length) {
        state.threads.push({ id: "t_" + Date.now(), title: "Obrolan Baru", updatedAt: new Date().toISOString(), messages: [] });
      }
      if (state.activeId === id) state.activeId = state.threads[0].id;
      saveThreads();
      renderThreads();
      renderMessages();
      return;
    }

    const tItem = e.target.closest("[data-thread-id]");
    if (tItem) {
      state.activeId = tItem.getAttribute("data-thread-id");
      renderThreads();
      renderMessages();
      $("sidebar").classList.remove("open");
      $("sidebarBackdrop").classList.add("hidden");
      return;
    }

    const starter = e.target.closest("[data-starter]");
    if (starter) {
      sendMessage(starter.getAttribute("data-starter"));
      return;
    }

    const copyCode = e.target.closest("[data-copy-code]");
    if (copyCode) {
      navigator.clipboard.writeText(decodeURIComponent(copyCode.getAttribute("data-copy-code"))).then(() => showToast("📋 Kode disalin"));
      return;
    }

    const copyMsg = e.target.closest("[data-copy-msg]");
    if (copyMsg) {
      const idx = Number(copyMsg.getAttribute("data-copy-msg"));
      const msg = activeThread().messages[idx];
      if (msg) navigator.clipboard.writeText(msg.content).then(() => showToast("📋 Balasan disalin"));
    }
  });

  syncModelSelectors();
  renderThreads();
  renderMessages();
})();
