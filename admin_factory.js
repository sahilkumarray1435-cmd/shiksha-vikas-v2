// admin_factory.js v2 — In-App AI Content Factory for Shiksha Vikas v2
// Features: All 3 Tabs (Chapter MCQs, Subjective, Notes, Model Sets) + Dual-Medium (Hi/En/Both)
// + Zero-Token 3-Stream Sync (Class 11 & 12 Hindi/English) + Source File Upload (PDF/Image/TXT)
// + 1-Click Full Class 8-12 Syllabus Sync + Auto Version Bump for Mobile Auto-Sync
(function () {
  const STREAMS = [
    "c12_science", "c12_arts", "c12_commerce",
    "c11_science", "c11_arts", "c11_commerce",
    "c10", "c9", "c8"
  ];
  const C12_ALL = ["c12_science", "c12_arts", "c12_commerce"];
  const C11_ALL = ["c11_science", "c11_arts", "c11_commerce"];
  const LANG_SUBS = new Set(["hindi", "english", "sanskrit"]);
  const VALID_LABELS = new Set([
    "BSEB PYQ 2022", "BSEB PYQ 2023", "BSEB PYQ 2024",
    "BSEB PYQ 2025", "BSEB PYQ 2026", "BSEB PYQ 2024 & 2025",
    "HIGH YIELD", "SAMPLE PYQ 2024", "SAMPLE PYQ 2025", "CHAPTER MCQ"
  ]);
  const DEFAULT_PROVIDERS = [
    { name: "gemini-1", url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: "gemini-2.5-flash", key: "", enabled: true },
    { name: "groq-1", url: "https://api.groq.com/openai/v1/chat/completions", model: "llama-3.3-70b-versatile", key: "", enabled: true },
    { name: "openrouter-1", url: "https://openrouter.ai/api/v1/chat/completions", model: "deepseek/deepseek-chat", key: "", enabled: true }
  ];

  let CTX = null, VAULT = null, CATALOG_CACHE = {}, PROVIDER_CURSOR = 0;
  let SOURCE_CTX = { type: "none", name: "", text: "", imageUrl: "" };

  const norm = (s) => String(s || "").normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

  async function sha12(text) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 12);
  }
  const qHash = (q, opts) => sha12(`${norm(q)}|${opts.map(norm).sort().join("|")}`);
  const subjHash = (q) => sha12(norm(q));

  function validateMcq(it, cname) {
    let q, opts, ans, topic, label, hint;
    if (Array.isArray(it) && it.length >= 3) {
      [q, opts, ans] = it;
      topic = it[3] || cname; label = it[4] || "CHAPTER MCQ"; hint = it[5] || "";
    } else if (it && typeof it === "object") {
      q = it.q || it.question; opts = it.options || it.opts || it.o;
      ans = it.answer ?? it.ans; topic = it.topic || it.sec || cname;
      label = it.label || it.source || "CHAPTER MCQ"; hint = it.hint || "";
    } else return null;
    if (typeof q !== "string" || !q.trim() || !Array.isArray(opts) || opts.length !== 4) return null;
    opts = opts.map((o) => String(o).trim());
    if (opts.some((o) => !o) || new Set(opts.map(norm)).size !== 4) return null;
    if (typeof ans === "string" && /^[ABCD]$/i.test(ans.trim())) ans = "ABCD".indexOf(ans.trim().toUpperCase());
    if (![0, 1, 2, 3].includes(ans)) return null;
    if (!VALID_LABELS.has(label) && !/^BSEB PYQ 202[2-6]( & 202[2-6])*$/.test(String(label))) label = "CHAPTER MCQ";
    return [q.trim(), opts, ans, String(topic).trim(), String(label), String(hint).trim()];
  }

  function validateSubj(it) {
    if (!it || typeof it !== "object" || ![2, 5].includes(it.marks)) return null;
    const q = String(it.question || it.q || "").trim();
    let ans = Array.isArray(it.answer) ? it.answer.join("\n") : String(it.answer || it.a || "").trim();
    const steps = Array.isArray(it.steps) && it.steps.length ? it.steps : null;
    if (!ans && steps) ans = steps.map((s, i) => `${s.title || "Step " + (i + 1)}: ${s.text || s.body || ""}`).join("\n\n").trim();
    if (!q || !ans) return null;
    const out = { marks: it.marks, tag: String(it.tag || "VVI / High-Yield").trim(), question: q, answer: ans };
    if (steps) out.steps = steps;
    return out;
  }

  async function loadVault() {
    if (CTX.doc && CTX.getDoc) {
      const snap = await CTX.getDoc(CTX.doc(CTX.db, "admin_vault", "factory_config"));
      return snap.exists() ? snap.data() : null;
    }
    const snap = await CTX.db.collection("admin_vault").doc("factory_config").get();
    return snap.exists ? snap.data() : null;
  }

  async function saveVault(data) {
    if (CTX.doc && CTX.setDoc) {
      return CTX.setDoc(CTX.doc(CTX.db, "admin_vault", "factory_config"), data, { merge: true });
    }
    return CTX.db.collection("admin_vault").doc("factory_config").set(data, { merge: true });
  }

  async function ghReq(path, method = "GET", body = null) {
    const res = await fetch(`https://api.github.com/repos/${VAULT.ghOwner}/${VAULT.ghRepo}/${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${VAULT.ghToken}`,
        Accept: "application/vnd.github+json",
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    if (res.status === 404 && method === "GET") return null;
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || `GitHub ${res.status}`);
    return data;
  }

  async function ghReadJson(filePath, refSha) {
    const data = await ghReq(`contents/${filePath}?ref=${refSha}`);
    if (!data || !data.content) return null;
    const bytes = Uint8Array.from(atob(data.content.replace(/\n/g, "")), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder("utf-8").decode(bytes));
  }

  async function ghPushAtomic(filesMap, message) {
    const branch = VAULT.ghBranch || "main";
    const ref = await ghReq(`git/ref/heads/${branch}`);
    const headSha = ref.object.sha;
    const commit = await ghReq(`git/commits/${headSha}`);
    const tree = [];
    for (const [path, obj] of Object.entries(filesMap)) {
      const blob = await ghReq("git/blobs", "POST", {
        content: JSON.stringify(obj, null, 2) + "\n",
        encoding: "utf-8"
      });
      tree.push({ path, mode: "100644", type: "blob", sha: blob.sha });
    }
    const newTree = await ghReq("git/trees", "POST", { base_tree: commit.tree.sha, tree });
    const newCommit = await ghReq("git/commits", "POST", { message, tree: newTree.sha, parents: [headSha] });
    await ghReq(`git/refs/heads/${branch}`, "PATCH", { sha: newCommit.sha });
    return newCommit.sha.slice(0, 7);
  }

  function extractJson(raw) {
    const clean = String(raw || "").replace(/```json\s*/gi, "").replace(/```/g, "").trim();
    const s = Math.min(...[clean.indexOf("["), clean.indexOf("{")].filter((i) => i >= 0));
    const e = Math.max(clean.lastIndexOf("]"), clean.lastIndexOf("}"));
    return JSON.parse(clean.slice(s, e + 1));
  }

  /* ---- Source File Extractor (PDF / Image / TXT / JSON / MD / CSV) ---- */
  async function ensurePdfJs() {
    if (window.pdfjsLib) return window.pdfjsLib;
    await new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
      s.onload = res;
      s.onerror = () => rej(new Error("PDF.js load failed (internet check karein)"));
      document.head.appendChild(s);
    });
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    return window.pdfjsLib;
  }

  function parsePageRange(spec, total) {
    const s = String(spec || "").trim();
    if (!s || s.toLowerCase() === "all") {
      const maxP = Math.min(total, 8);
      return Array.from({ length: maxP }, (_, i) => i + 1);
    }
    const pages = new Set();
    for (const part of s.split(",")) {
      const m = part.trim().match(/^(\d+)\s*-\s*(\d+)$/);
      if (m) {
        const a = Math.max(1, parseInt(m[1], 10));
        const b = Math.min(total, parseInt(m[2], 10));
        for (let i = a; i <= b && pages.size < 15; i++) pages.add(i);
      } else if (/^\d+$/.test(part.trim())) {
        const p = parseInt(part.trim(), 10);
        if (p >= 1 && p <= total && pages.size < 15) pages.add(p);
      }
    }
    return [...pages].sort((a, b) => a - b);
  }

  async function compressImageToDataUrl(file) {
    const bmpUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => {
        const el = new Image();
        el.onload = () => res(el);
        el.onerror = rej;
        el.src = bmpUrl;
      });
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", 0.82);
    } finally {
      URL.revokeObjectURL(bmpUrl);
    }
  }

  async function processSourceFile(file, pageSpec, setStatus) {
    if (!file) {
      SOURCE_CTX = { type: "none", name: "", text: "", imageUrl: "" };
      setStatus("No source file attached (AI apne BSEB/NCERT knowledge se generate karega).");
      return;
    }
    const name = file.name || "file";
    const mime = (file.type || "").toLowerCase();
    setStatus(`⏳ Reading ${name}...`);
    if (mime.startsWith("image/") || /\.(png|jpe?g|webp|bmp)$/i.test(name)) {
      const dataUrl = await compressImageToDataUrl(file);
      SOURCE_CTX = { type: "image", name, text: "", imageUrl: dataUrl };
      setStatus(`🖼️ Image ready: ${name} (${Math.round(dataUrl.length / 1024)} KB) — Vision AI models use honge.`);
      return;
    }
    if (mime === "application/pdf" || /\.pdf$/i.test(name)) {
      const pdfjs = await ensurePdfJs();
      const buf = await file.arrayBuffer();
      const pdf = await pdfjs.getDocument({ data: buf }).promise;
      const pages = parsePageRange(pageSpec, pdf.numPages);
      let out = "";
      for (const pno of pages) {
        const pg = await pdf.getPage(pno);
        const tc = await pg.getTextContent();
        out += `\n--- Page ${pno} ---\n` + tc.items.map((x) => x.str).join(" ");
        if (out.length >= 22000) break;
      }
      out = out.trim().slice(0, 22000);
      if (out.length < 40) {
        SOURCE_CTX = { type: "none", name: "", text: "", imageUrl: "" };
        setStatus(`⚠️ PDF "${name}" scanned/image-only lag raha hai (text nahi mila). Page ka screenshot/photo upload karein.`);
        return;
      }
      SOURCE_CTX = { type: "text", name, text: out, imageUrl: "" };
      setStatus(`📄 PDF ready: ${name} (${pages.length}/${pdf.numPages} pages, ${out.length.toLocaleString("en-IN")} chars extracted).`);
      return;
    }
    const txt = (await file.text()).trim().slice(0, 22000);
    SOURCE_CTX = { type: "text", name, text: txt, imageUrl: "" };
    setStatus(`📝 File ready: ${name} (${txt.length.toLocaleString("en-IN")} chars loaded).`);
  }

  async function callAIWithRotation(prompt, log) {
    const active = (VAULT.providers || []).filter((p) => p.enabled !== false && p.key && p.url && p.model);
    if (!active.length) throw new Error("Koi active AI key nahi mili. Vault tab mein keys save karein.");

    let userContent = prompt;
    if (SOURCE_CTX.type === "text" && SOURCE_CTX.text) {
      userContent = `${prompt}\n\nSTRICTLY ground your questions/answers in this uploaded source material (${SOURCE_CTX.name}):\n<<<SOURCE>>>\n${SOURCE_CTX.text}\n<<<END>>>`;
    } else if (SOURCE_CTX.type === "image" && SOURCE_CTX.imageUrl) {
      userContent = [
        { type: "text", text: `${prompt}\n\nExtract and generate accurate questions/answers directly from the attached image (${SOURCE_CTX.name}).` },
        { type: "image_url", image_url: { url: SOURCE_CTX.imageUrl } }
      ];
    }

    for (let attempt = 0; attempt < active.length; attempt++) {
      const idx = (PROVIDER_CURSOR + attempt) % active.length;
      const p = active[idx];
      try {
        log(`AI Call -> ${p.name} (${p.model})${SOURCE_CTX.type !== "none" ? " [+" + SOURCE_CTX.type + "]" : ""}...`);
        const res = await fetch(p.url, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${p.key}` },
          body: JSON.stringify({
            model: p.model,
            temperature: 0.35,
            messages: [
              { role: "system", content: "You are a BSEB/NCERT exam content generator. Output ONLY valid raw JSON with zero markdown or prose." },
              { role: "user", content: userContent }
            ]
          })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const text = data.choices?.[0]?.message?.content;
        const parsed = extractJson(text);
        PROVIDER_CURSOR = (idx + 1) % active.length;
        return parsed;
      } catch (err) {
        log(`Skip ${p.name}: ${err.message}`);
      }
    }
    throw new Error("Saare configured AI providers fail ho gaye (rate limit / CORS / vision unsupported / invalid key).");
  }

  function langLabelFor(sub, medCode) {
    if (sub === "hindi") return "Hindi (Devanagari script)";
    if (sub === "english") return "English";
    if (sub === "sanskrit") return "Sanskrit / Hindi";
    return medCode === "hi"
      ? "Hindi (Devanagari script — standard BSEB Hindi medium terminology)"
      : "English (standard BSEB/NCERT English medium terminology)";
  }

  function buildPrompt(kind, count, medCode, sub, cname, streamHint, setNum) {
    const lang = langLabelFor(sub, medCode);
    const cls = streamHint.startsWith("c12") ? "Class 12" : streamHint.startsWith("c11") ? "Class 11" : streamHint === "c10" ? "Class 10" : streamHint === "c9" ? "Class 9" : "Class 8";
    if (kind === "model_set") {
      return `Generate ${count} unique full-syllabus BSEB ${cls} Model Set ${setNum} exam-oriented MCQs in ${lang} for subject ${sub} (covering mixed important chapters). Return ONLY a JSON array: [["Question?", ["OptA","OptB","OptC","OptD"], 0, "Chapter/Topic Name", "HIGH YIELD", "Short conceptual hint without revealing answer letter"]]. Rules: 4 distinct options, valid answer index 0-3, no unverified PYQ years.`;
    }
    if (kind === "mcq") {
      return `Generate ${count} unique BSEB ${cls} NCERT/board exam-oriented MCQs in ${lang} for subject ${sub}, chapter "${cname}". Return ONLY a JSON array: [["Question?", ["OptA","OptB","OptC","OptD"], 0, "Subtopic", "HIGH YIELD", "Short conceptual hint without revealing answer letter"]]. Rules: 4 distinct options, answer index 0-3, no unverified PYQ years.`;
    }
    if (kind === "subj") {
      return `Generate ${count} BSEB ${cls} exam subjective questions (mix of 2-mark Short and 5-mark Long) in ${lang} for subject ${sub}, chapter "${cname}". Return ONLY a JSON array: [{"marks":2,"tag":"VVI / High-Yield","question":"...","answer":"...","steps":[{"title":"Step 1","text":"..."}]}].`;
    }
    return `Generate concise BSEB ${cls} exam revision notes in ${lang} for subject ${sub}, chapter "${cname}". Return ONLY a JSON object: {"summary":"...","sections":[{"heading":"Key Concepts","points":["..."]},{"heading":"Important Formulas / Dates / Rules","points":["..."]},{"heading":"Board Exam Tips","points":["..."]}]}.`;
  }

  function sharedStreamsFor(streamKey, sub) {
    if (sub === "hindi" || sub === "english") {
      if (streamKey.startsWith("c12_")) return C12_ALL;
      if (streamKey.startsWith("c11_")) return C11_ALL;
    }
    return null;
  }

  function sharedPackPath(streamKey, sub, filename) {
    if (sub === "hindi" || sub === "english") {
      if (streamKey.startsWith("c12_")) return `packs/c12/common/${sub}/${filename}`;
      if (streamKey.startsWith("c11_")) return `packs/c11/common/${sub}/${filename}`;
    }
    return `packs/${streamKey.replace(/_/g, "/")}/${sub}/${filename}`;
  }

  function sharedModelSetPath(streamKey, sub, setNum, medCode) {
    const isLang = LANG_SUBS.has(sub);
    const fname = isLang ? `${sub}_set${setNum}.json` : `${sub}_set${setNum}_${medCode}.json`;
    if (sub === "hindi" || sub === "english") {
      if (streamKey.startsWith("c12_")) return `packs/c12/common/model_sets/${fname}`;
      if (streamKey.startsWith("c11_")) return `packs/c11/common/model_sets/${fname}`;
    }
    return `packs/${streamKey.replace(/_/g, "/")}/model_sets/${fname}`;
  }

  function catalogFallback(streamKey) {
    if (typeof window.SV2_GET_MASTER_CATALOG === "function") {
      return JSON.parse(JSON.stringify(window.SV2_GET_MASTER_CATALOG(streamKey)));
    }
    return null;
  }

  function renderUI() {
    document.getElementById("sv2-factory-modal")?.remove();
    const wrap = document.createElement("div");
    wrap.id = "sv2-factory-modal";
    wrap.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(10,15,30,.9);display:flex;justify-content:center;align-items:flex-start;overflow:auto;padding:10px;font-family:system-ui,sans-serif;color:#e2e8f0;";
    wrap.innerHTML = `
      <div style="width:100%;max-width:680px;background:#0f172a;border:1px solid #334155;border-radius:14px;padding:14px;box-shadow:0 20px 50px rgba(0,0,0,.55);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <strong style="font-size:15px;color:#facc15;">🤖 Shiksha Vikas AI Factory v2</strong>
          <button id="sv2f-close" style="background:#334155;color:#fff;border:0;border-radius:8px;padding:6px 12px;cursor:pointer;font-weight:700;">✕ Close</button>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:12px;">
          <button id="sv2f-tab-gen" style="padding:8px 4px;border:0;border-radius:8px;background:#2563eb;color:#fff;font-weight:700;font-size:12px;">⚡ Generate & Push</button>
          <button id="sv2f-tab-vault" style="padding:8px 4px;border:0;border-radius:8px;background:#1e293b;color:#cbd5e1;font-weight:700;font-size:12px;">🔐 Key Vault</button>
          <button id="sv2f-tab-syl" style="padding:8px 4px;border:0;border-radius:8px;background:#1e293b;color:#cbd5e1;font-weight:700;font-size:12px;">📚 8–12 Syllabus</button>
        </div>

        <!-- PANE 1: GENERATE & PUSH -->
        <div id="sv2f-pane-gen">
          <div style="background:#052e16;border:1px solid #166534;color:#86efac;border-radius:8px;padding:6px 8px;font-size:11px;margin-bottom:8px;">
            ⚡ <b>Zero-Token Auto-Sync ON:</b> Class 11 ya 12 mein Hindi/English ka data kisi bhi ek stream mein generate karne par <b>teeno streams (Sci + Arts + Comm)</b> mein bina extra AI call ke 100% same sync ho jayega!
          </div>

          <div style="font-size:12px;color:#94a3b8;margin-bottom:4px;">1. Target Stream(s):</div>
          <div id="sv2f-streams" style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px;">
            ${STREAMS.map((s, i) => `<label style="background:#1e293b;padding:4px 8px;border-radius:6px;font-size:11px;"><input type="checkbox" class="sv2f-st" value="${s}" ${i === 0 ? "checked" : ""}> ${s}</label>`).join("")}
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px;">
            <select id="sv2f-kind" style="padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;font-size:12px;font-weight:700;">
              <option value="mcq">🗂️ Tab 1: Chapter MCQs</option>
              <option value="subj">📝 Tab 2: Subjective (2/5M)</option>
              <option value="model_set">📚 Tab 3: Model Sets (Set 1–5)</option>
              <option value="notes">📒 Chapter Revision Notes</option>
            </select>
            <button id="sv2f-load-ch" style="padding:8px;border:0;border-radius:8px;background:#0ea5e9;color:#0f172a;font-weight:800;font-size:12px;">🔄 Load Fresh Chapters</button>
          </div>

          <!-- Chapter Picker Box -->
          <div id="sv2f-ch-wrap">
            <input id="sv2f-search" placeholder="🔍 Search chapter / subject (e.g. physics, english, biology)..." style="width:100%;box-sizing:border-box;padding:8px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;margin-bottom:6px;font-size:12px;">
            <div id="sv2f-chapters" style="max-height:175px;overflow:auto;border:1px solid #334155;border-radius:8px;padding:6px;background:#020617;margin-bottom:8px;font-size:12px;">Pehle "Load Fresh Chapters" dabaiye.</div>
          </div>

          <!-- Model Set Picker Box -->
          <div id="sv2f-ms-wrap" style="display:none;border:1px solid #334155;border-radius:8px;padding:8px;background:#020617;margin-bottom:8px;">
            <div style="font-size:11px;color:#94a3b8;margin-bottom:6px;">Select Subject & Set Number (1–5) for Model Sets Tab:</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <select id="sv2f-ms-sub" style="padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;font-size:12px;"></select>
              <select id="sv2f-ms-set" style="padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;font-size:12px;">
                <option value="1">Set 1</option><option value="2">Set 2</option><option value="3">Set 3</option><option value="4">Set 4</option><option value="5">Set 5</option>
              </select>
            </div>
          </div>

          <!-- Count & Medium -->
          <div style="display:grid;grid-template-columns:1fr 2fr;gap:8px;margin-bottom:8px;">
            <div>
              <div style="font-size:11px;color:#94a3b8;margin-bottom:2px;">Question Count:</div>
              <input id="sv2f-count" type="number" value="15" min="1" max="50" style="width:100%;box-sizing:border-box;padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;font-size:12px;">
            </div>
            <div>
              <div style="font-size:11px;color:#94a3b8;margin-bottom:2px;">Target Medium (UI + Test Language):</div>
              <select id="sv2f-med" style="width:100%;box-sizing:border-box;padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;font-size:12px;">
                <option value="hi">🇮🇳 Hindi Medium (_hi)</option>
                <option value="en">🇬🇧 English Medium (_en)</option>
                <option value="both">🌐 Both Hindi + English (Dual Pack)</option>
              </select>
            </div>
          </div>

          <!-- Optional Source File Upload -->
          <div style="border:1px dashed #475569;border-radius:8px;padding:8px;background:#020617;margin-bottom:10px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
              <span style="font-size:11px;font-weight:700;color:#38bdf8;">📎 Optional Source File (NCERT PDF / PYQ Photo / TXT / JSON)</span>
              <button id="sv2f-src-clear" style="background:#334155;color:#fff;border:0;border-radius:6px;padding:2px 8px;font-size:11px;cursor:pointer;">Clear</button>
            </div>
            <div style="display:grid;grid-template-columns:2fr 1fr;gap:6px;">
              <input id="sv2f-src-file" type="file" accept=".pdf,.txt,.md,.json,.csv,image/*" style="font-size:11px;color:#cbd5e1;background:#1e293b;padding:5px;border-radius:6px;border:1px solid #334155;">
              <input id="sv2f-src-pages" placeholder="PDF pages e.g. 1-5" style="padding:5px 8px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#fff;font-size:11px;">
            </div>
            <div id="sv2f-src-status" style="font-size:11px;color:#94a3b8;margin-top:4px;">No source file attached (AI apne BSEB/NCERT knowledge se generate karega).</div>
          </div>

          <button id="sv2f-run" style="width:100%;padding:11px;border:0;border-radius:10px;background:#22c55e;color:#052e16;font-weight:800;font-size:14px;cursor:pointer;">🚀 Generate, Deduplicate & Push Live</button>
          <pre id="sv2f-log" style="margin-top:8px;background:#020617;border:1px solid #334155;border-radius:8px;padding:8px;font-size:11px;max-height:175px;overflow:auto;white-space:pre-wrap;">Ready.</pre>
        </div>

        <!-- PANE 2: KEY VAULT -->
        <div id="sv2f-pane-vault" style="display:none;">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
            <input id="sv2v-owner" placeholder="GitHub Owner" style="padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;">
            <input id="sv2v-repo" placeholder="Repo Name" style="padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;">
          </div>
          <input id="sv2v-token" type="password" placeholder="GitHub Fine-grained Token (Contents: Read & Write)" style="width:100%;box-sizing:border-box;padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;margin-bottom:8px;">
          <div style="font-size:12px;color:#94a3b8;margin-bottom:4px;">AI Providers JSON (24–25 keys yahan ek saath paste karein):</div>
          <textarea id="sv2v-providers" rows="10" style="width:100%;box-sizing:border-box;padding:8px;border-radius:8px;background:#020617;color:#a7f3d0;border:1px solid #334155;font-family:monospace;font-size:11px;margin-bottom:8px;"></textarea>
          <button id="sv2v-save" style="width:100%;padding:10px;border:0;border-radius:10px;background:#facc15;color:#1e293b;font-weight:800;cursor:pointer;">💾 Save Vault to Firestore</button>
        </div>

        <!-- PANE 3: FULL 8-12 SYLLABUS SYNC -->
        <div id="sv2f-pane-syl" style="display:none;">
          <div style="background:#1e293b;border:1px solid #334155;border-radius:10px;padding:10px;font-size:12px;margin-bottom:10px;line-height:1.5;">
            <b>📚 Complete BSEB Class 8th–12th All-Streams Syllabus Sync</b><br>
            Is button ko 1 baar dabane se aapke GitHub repo ke <code>catalog/</code> folder mein sabhi <b>9 streams</b> (Class 12 Sci/Arts/Comm, Class 11 Sci/Arts/Comm, Class 10, Class 9, Class 8) aur <code>root_index.json</code> ka poora syllabus + direct NCERT chapter codes merge hokar save ho jayenge.<br><br>
            ✅ <b>100% Safe Merge:</b> Aapke pehle se bane saare packs (jaise <code>physics-2</code>, <code>english-1</code>) aur unke counts bilkul safe rahenge — kuch bhi delete nahi hoga!
          </div>
          <button id="sv2s-sync-all" style="width:100%;padding:12px;border:0;border-radius:10px;background:#f59e0b;color:#0f172a;font-weight:800;font-size:13px;cursor:pointer;">🚀 Sync All 9 Class 8–12 Catalogs to GitHub (1 Commit)</button>
          <pre id="sv2s-log" style="margin-top:8px;background:#020617;border:1px solid #334155;border-radius:8px;padding:8px;font-size:11px;max-height:200px;overflow:auto;white-space:pre-wrap;">Ready to sync.</pre>
        </div>
      </div>`;
    document.body.appendChild(wrap);

    const logEl = document.getElementById("sv2f-log");
    const log = (m) => { logEl.textContent += "\n" + m; logEl.scrollTop = logEl.scrollHeight; };

    document.getElementById("sv2f-close").onclick = () => wrap.remove();
    const switchTab = (tab) => {
      ["gen", "vault", "syl"].forEach((t) => {
        document.getElementById("sv2f-pane-" + t).style.display = tab === t ? "block" : "none";
        document.getElementById("sv2f-tab-" + t).style.background = tab === t ? "#2563eb" : "#1e293b";
        document.getElementById("sv2f-tab-" + t).style.color = tab === t ? "#fff" : "#cbd5e1";
      });
    };
    document.getElementById("sv2f-tab-gen").onclick = () => switchTab("gen");
    document.getElementById("sv2f-tab-vault").onclick = () => switchTab("vault");
    document.getElementById("sv2f-tab-syl").onclick = () => switchTab("syl");

    document.getElementById("sv2v-owner").value = VAULT.ghOwner || "sahilkumarray1435-cmd";
    document.getElementById("sv2v-repo").value = VAULT.ghRepo || "shiksha-vikas-v2";
    document.getElementById("sv2v-token").value = VAULT.ghToken || "";
    document.getElementById("sv2v-providers").value = JSON.stringify(VAULT.providers || DEFAULT_PROVIDERS, null, 2);

    document.getElementById("sv2v-save").onclick = async () => {
      try {
        const providers = JSON.parse(document.getElementById("sv2v-providers").value);
        VAULT = {
          ghOwner: document.getElementById("sv2v-owner").value.trim(),
          ghRepo: document.getElementById("sv2v-repo").value.trim(),
          ghBranch: "main",
          ghToken: document.getElementById("sv2v-token").value.trim(),
          providers
        };
        await saveVault(VAULT);
        alert("Vault Firestore mein safe save ho gaya!");
        switchTab("gen");
      } catch (e) {
        alert("JSON ya Save error: " + e.message);
      }
    };

    function syncKindUI() {
      const k = document.getElementById("sv2f-kind").value;
      const isMs = k === "model_set";
      document.getElementById("sv2f-ch-wrap").style.display = isMs ? "none" : "block";
      document.getElementById("sv2f-ms-wrap").style.display = isMs ? "block" : "none";
      if (isMs) populateModelSetSubjects();
    }
    document.getElementById("sv2f-kind").onchange = syncKindUI;

    function populateModelSetSubjects() {
      const selectedStreams = [...document.querySelectorAll(".sv2f-st:checked")].map((x) => x.value);
      const st = selectedStreams[0] || "c12_science";
      const cat = CATALOG_CACHE[st] || catalogFallback(st);
      const sel = document.getElementById("sv2f-ms-sub");
      const subs = (cat && cat.subjects) || [["hindi","🇮🇳","हिंदी"],["english","🇬🇧","English"],["physics","⚛️","Physics"],["chemistry","⚗️","Chemistry"],["biology","🧬","Biology"],["maths","📐","Maths"]];
      sel.innerHTML = subs.map((s) => {
        const id = Array.isArray(s) ? s[0] : (s.id || s.key);
        const ico = Array.isArray(s) ? s[1] : (s.icon || "📘");
        const nm = Array.isArray(s) ? s[2] : (s.name || id);
        return `<option value="${id}">${ico} ${nm} (${id})</option>`;
      }).join("");
    }

    function drawChapterList(filter = "") {
      const selectedStreams = [...document.querySelectorAll(".sv2f-st:checked")].map((x) => x.value);
      const primary = CATALOG_CACHE[selectedStreams[0]];
      const box = document.getElementById("sv2f-chapters");
      if (!primary) { box.textContent = "Pehle Load Fresh Chapters dabaiye."; return; }
      const q = filter.toLowerCase();
      const list = (primary.chapters || []).filter((c) => `${c.id} ${c.sub || ""} ${c.name || ""} ${c.nameHi || ""}`.toLowerCase().includes(q));
      box.innerHTML = list.map((c) => {
        const mcHi = c.mcqCount_hi || 0, mcEn = c.mcqCount_en || 0, mcLeg = c.mcqCount || 0;
        const badge = LANG_SUBS.has(c.sub)
          ? `MCQ:${mcLeg} | Subj:${c.subjCount || 0}`
          : `HI:${mcHi} EN:${mcEn}${mcLeg && !mcHi && !mcEn ? " (Base:" + mcLeg + ")" : ""} | Subj:${(c.subjCount_hi || 0) + (c.subjCount_en || 0) + (c.subjCount || 0)}`;
        return `<label style="display:block;padding:4px 2px;border-bottom:1px solid #1e293b;">
          <input type="checkbox" class="sv2f-ch" value="${c.id}">
          <b>${c.id}</b> — ${c.name || c.title} <span style="color:#38bdf8;font-size:11px;">(${badge})</span>
        </label>`;
      }).join("") || "Koi chapter match nahi hua.";
      populateModelSetSubjects();
    }

    document.getElementById("sv2f-search").oninput = (e) => drawChapterList(e.target.value);

    const srcStatus = document.getElementById("sv2f-src-status");
    const srcFileIn = document.getElementById("sv2f-src-file");
    const srcPagesIn = document.getElementById("sv2f-src-pages");
    srcFileIn.onchange = async () => {
      const f = srcFileIn.files?.[0];
      try { await processSourceFile(f, srcPagesIn.value, (m) => (srcStatus.textContent = m)); }
      catch (e) { srcStatus.textContent = "❌ Source read error: " + e.message; }
    };
    srcPagesIn.onchange = async () => {
      const f = srcFileIn.files?.[0];
      if (f && /\.pdf$/i.test(f.name)) {
        try { await processSourceFile(f, srcPagesIn.value, (m) => (srcStatus.textContent = m)); }
        catch (e) { srcStatus.textContent = "❌ PDF error: " + e.message; }
      }
    };
    document.getElementById("sv2f-src-clear").onclick = () => {
      srcFileIn.value = "";
      SOURCE_CTX = { type: "none", name: "", text: "", imageUrl: "" };
      srcStatus.textContent = "No source file attached (AI apne BSEB/NCERT knowledge se generate karega).";
    };

    document.getElementById("sv2f-load-ch").onclick = async () => {
      if (!VAULT.ghToken) { alert("Pehle Key Vault tab mein GitHub Token save karein."); switchTab("vault"); return; }
      const selected = [...document.querySelectorAll(".sv2f-st:checked")].map((x) => x.value);
      if (!selected.length) return alert("Kam se kam 1 stream select karein.");
      logEl.textContent = "Loading fresh catalogs from GitHub...";
      try {
        const ref = await ghReq(`git/ref/heads/${VAULT.ghBranch || "main"}`);
        const sha = ref.object.sha;
        for (const s of selected) {
          const remote = await ghReadJson(`catalog/${s}.json`, sha);
          CATALOG_CACHE[s] = remote || catalogFallback(s);
          if (!remote) log(`ℹ️ ${s} GitHub par abhi nahi mila — built-in full syllabus loaded (8-12 Syllabus tab se 1-click sync kar sakte hain).`);
        }
        drawChapterList(document.getElementById("sv2f-search").value);
        log(`Loaded ${selected.join(", ")} successfully.`);
      } catch (e) {
        log("Error: " + e.message);
      }
    };

    /* ---- 1-CLICK FULL 8-12 SYLLABUS SYNC TO GITHUB ---- */
    document.getElementById("sv2s-sync-all").onclick = async () => {
      if (!VAULT.ghToken) { alert("Pehle Key Vault tab mein GitHub Token save karein."); switchTab("vault"); return; }
      if (typeof window.SV2_GET_MASTER_CATALOG !== "function") {
        return alert("index.html update hona chahiye (SV2_GET_MASTER_CATALOG missing).");
      }
      const btn = document.getElementById("sv2s-sync-all");
      const slog = document.getElementById("sv2s-log");
      btn.disabled = true; btn.textContent = "⏳ Syncing all 9 streams...";
      slog.textContent = "Reading existing GitHub catalogs to preserve all packs...";
      try {
        const ref = await ghReq(`git/ref/heads/${VAULT.ghBranch || "main"}`);
        const headSha = ref.object.sha;
        const filesToCommit = {};
        const rootIndex = { version: 2, updatedAt: Date.now(), streams: {}, catalogs: {} };

        const existingMap = {};
        for (const s of STREAMS) {
          existingMap[s] = await ghReadJson(`catalog/${s}.json`, headSha);
        }

        const sharedPointers = {};
        for (const grp of [C12_ALL, C11_ALL]) {
          for (const s of grp) {
            for (const ch of (existingMap[s]?.chapters || [])) {
              if (ch.sub === "hindi" || ch.sub === "english") {
                const prev = sharedPointers[ch.id] || {};
                if ((ch.mcqCount || 0) >= (prev.mcqCount || 0) && ch.mcqPack) {
                  prev.mcqPack = ch.mcqPack; prev.mcqCount = ch.mcqCount; prev.mcqRev = ch.mcqRev || 1;
                }
                if ((ch.subjCount || 0) >= (prev.subjCount || 0) && ch.subjPack) {
                  prev.subjPack = ch.subjPack; prev.subjCount = ch.subjCount; prev.subjRev = ch.subjRev || 1;
                }
                if (ch.notesPack) { prev.notesPack = ch.notesPack; prev.notesRev = ch.notesRev || 1; }
                sharedPointers[ch.id] = prev;
              }
            }
          }
        }

        let totalChaps = 0;
        for (const s of STREAMS) {
          const master = JSON.parse(JSON.stringify(window.SV2_GET_MASTER_CATALOG(s)));
          const existing = existingMap[s];
          const oldById = {};
          for (const c of (existing?.chapters || [])) oldById[String(c.id).toLowerCase()] = c;

          master.chapters = master.chapters.map((ch) => {
            const old = oldById[ch.id.toLowerCase()] || {};
            const keepKeys = [
              "mcqPack", "mcqCount", "mcqRev", "mcqPack_hi", "mcqCount_hi", "mcqRev_hi", "mcqPack_en", "mcqCount_en", "mcqRev_en",
              "subjPack", "subjCount", "subjRev", "subjPack_hi", "subjCount_hi", "subjRev_hi", "subjPack_en", "subjCount_en", "subjRev_en",
              "notesPack", "notesRev", "notesPack_hi", "notesRev_hi", "notesPack_en", "notesRev_en"
            ];
            for (const k of keepKeys) {
              if (old[k] !== undefined) ch[k] = old[k];
            }
            if ((s.startsWith("c12_") || s.startsWith("c11_")) && (ch.sub === "hindi" || ch.sub === "english") && sharedPointers[ch.id]) {
              const sp = sharedPointers[ch.id];
              if (sp.mcqPack && !(ch.mcqCount > (sp.mcqCount || 0))) { ch.mcqPack = sp.mcqPack; ch.mcqCount = sp.mcqCount; ch.mcqRev = sp.mcqRev || 1; }
              if (sp.subjPack && !(ch.subjCount > (sp.subjCount || 0))) { ch.subjPack = sp.subjPack; ch.subjCount = sp.subjCount; ch.subjRev = sp.subjRev || 1; }
              if (sp.notesPack && !ch.notesPack) { ch.notesPack = sp.notesPack; ch.notesRev = sp.notesRev || 1; }
            }
            return ch;
          });
          if (existing?.modelSets) master.modelSets = existing.modelSets;
          master.rev = (existing?.rev || 0) + 1;
          master.updatedAt = Date.now();
          totalChaps += master.chapters.length;
          filesToCommit[`catalog/${s}.json`] = master;
          CATALOG_CACHE[s] = master;
          rootIndex.streams[s] = { catalog: `catalog/${s}.json`, chapters: master.chapters.length, rev: master.rev };
          rootIndex.catalogs[s] = `catalog/${s}.json`;
          slog.textContent += `\n✔ Prepared ${s}: ${master.chapters.length} chapters`;
        }
        filesToCommit["catalog/root_index.json"] = rootIndex;
        slog.textContent += `\nPushing ${Object.keys(filesToCommit).length} catalog files in 1 atomic commit...`;
        const sha = await ghPushAtomic(filesToCommit, "AI Factory: Sync complete Class 8-12 all-stream syllabus catalogs");
        if (CTX.bump) await CTX.bump("Syllabus updated: Class 8-12 all streams ready");
        slog.textContent += `\n✅ SUCCESS! Commit: ${sha} | Total chapters across 9 streams: ${totalChaps}`;
      } catch (e) {
        slog.textContent += "\n❌ FAILED: " + e.message;
      } finally {
        btn.disabled = false; btn.textContent = "🚀 Sync All 9 Class 8–12 Catalogs to GitHub (1 Commit)";
      }
    };

    /* ---- MAIN GENERATE, DEDUPLICATE & PUSH ---- */
    document.getElementById("sv2f-run").onclick = async () => {
      if (!VAULT.ghToken) { alert("Pehle Key Vault mein GitHub Token save karein."); switchTab("vault"); return; }
      const selectedStreams = [...document.querySelectorAll(".sv2f-st:checked")].map((x) => x.value);
      const kind = document.getElementById("sv2f-kind").value;
      const count = parseInt(document.getElementById("sv2f-count").value, 10) || 15;
      const medChoice = document.getElementById("sv2f-med").value;

      if (!selectedStreams.length) return alert("Kam se kam 1 stream select karein.");

      const selectedCids = kind === "model_set" ? [] : [...document.querySelectorAll(".sv2f-ch:checked")].map((x) => x.value);
      const msSub = kind === "model_set" ? document.getElementById("sv2f-ms-sub").value : "";
      const msSet = kind === "model_set" ? parseInt(document.getElementById("sv2f-ms-set").value, 10) : 1;

      if (kind !== "model_set" && !selectedCids.length) return alert("Kam se kam 1 chapter tick karein.");
      if (kind === "model_set" && !msSub) return alert("Model Set ke liye Subject select karein.");

      const btn = document.getElementById("sv2f-run");
      btn.disabled = true; btn.textContent = "⏳ Running AI Factory...";
      logEl.textContent = `Starting ${kind.toUpperCase()} generation...`;

      try {
        const ref = await ghReq(`git/ref/heads/${VAULT.ghBranch || "main"}`);
        const headSha = ref.object.sha;

        const catalogs = {};
        const loadCat = async (s) => {
          if (catalogs[s]) return catalogs[s];
          const remote = await ghReadJson(`catalog/${s}.json`, headSha);
          catalogs[s] = remote || catalogFallback(s);
          return catalogs[s];
        };
        for (const s of selectedStreams) await loadCat(s);

        const filesToCommit = {};
        let totalAdded = 0, totalDups = 0;

        const medListFor = (sub) => {
          if (LANG_SUBS.has(sub)) return [sub === "english" ? "en" : "hi"];
          return medChoice === "both" ? ["hi", "en"] : [medChoice];
        };

        if (kind === "model_set") {
          const streamSet = new Set(selectedStreams);
          for (const s of selectedStreams) {
            const sibs = sharedStreamsFor(s, msSub);
            if (sibs) sibs.forEach((x) => streamSet.add(x));
          }
          const targetStreams = [...streamSet];
          for (const s of targetStreams) await loadCat(s);

          const isLang = LANG_SUBS.has(msSub);
          const meds = medListFor(msSub);
          for (const med of meds) {
            const prompt = buildPrompt("model_set", count, med, msSub, `Model Set ${msSet}`, targetStreams[0], msSet);
            const aiData = await callAIWithRotation(prompt, log);
            if (!Array.isArray(aiData)) { log(`⚠️ AI returned non-array for ${msSub} Set ${msSet}`); continue; }

            const byPath = {};
            for (const skey of targetStreams) {
              const p = sharedModelSetPath(skey, msSub, msSet, med);
              (byPath[p] = byPath[p] || []).push(skey);
            }

            for (const [repoPath, streamGroup] of Object.entries(byPath)) {
              const existing = filesToCommit[repoPath] || (await ghReadJson(repoPath, headSha)) || [];
              const seen = new Set(await Promise.all(existing.filter((x) => Array.isArray(x) && x.length >= 2).map((x) => qHash(x[0], x[1]))));
              const merged = [...existing];
              let addedHere = 0;
              for (const raw of aiData) {
                const clean = validateMcq(raw, msSub);
                if (!clean) continue;
                const h = await qHash(clean[0], clean[1]);
                if (seen.has(h)) { totalDups++; continue; }
                seen.add(h);
                merged.push([...clean, msSet]);
                totalAdded++; addedHere++;
              }
              filesToCommit[repoPath] = merged;
              for (const skey of streamGroup) {
                const cat = catalogs[skey];
                if (!cat) continue;
                cat.modelSets = cat.modelSets || {};
                cat.modelSets[msSub] = cat.modelSets[msSub] || {};
                const slotKey = isLang ? String(msSet) : `${msSet}_${med}`;
                const prevRev = (cat.modelSets[msSub][slotKey]?.rev || 0);
                cat.modelSets[msSub][slotKey] = { pack: repoPath, count: merged.length, rev: prevRev + 1, updatedAt: Date.now() };
                cat.rev = (cat.rev || 0) + 1;
                cat.updatedAt = Date.now();
                filesToCommit[`catalog/${skey}.json`] = cat;
              }
              log(`✔ Model Set ${msSub} Set ${msSet} [${med}] -> +${addedHere} (total ${merged.length}) synced to: ${streamGroup.join(", ")}`);
            }
          }
        } else {
          for (const cid of selectedCids) {
            const baseCh = catalogs[selectedStreams[0]]?.chapters?.find((c) => c.id === cid);
            if (!baseCh) continue;
            const cname = baseCh.name || baseCh.title || cid;
            const sub = baseCh.sub || baseCh.subject || "general";
            const isLang = LANG_SUBS.has(sub);

            const streamSet = new Set(selectedStreams);
            for (const s of selectedStreams) {
              const sibs = sharedStreamsFor(s, sub);
              if (sibs) sibs.forEach((x) => streamSet.add(x));
            }
            const targetStreams = [...streamSet];
            for (const s of targetStreams) await loadCat(s);
            if (targetStreams.length > selectedStreams.length) {
              log(`⚡ Auto-syncing ${sub} (${cid}) across all 3 streams: ${targetStreams.join(", ")} (0 extra tokens!)`);
            }

            const meds = medListFor(sub);
            for (const med of meds) {
              const prompt = buildPrompt(kind, count, med, sub, cname, targetStreams[0], 1);
              const aiData = await callAIWithRotation(prompt, log);

              const byPath = {};
              for (const skey of targetStreams) {
                const ch = catalogs[skey]?.chapters?.find((c) => c.id.toLowerCase() === cid.toLowerCase());
                if (!ch) { log(`Skip ${skey}: ${cid} not found`); continue; }
                const cSub = ch.sub || ch.subject || sub;
                const fname = isLang ? `${ch.id}_${kind}.json` : `${ch.id}_${kind}_${med}.json`;
                const repoPath = sharedPackPath(skey, cSub, fname);
                (byPath[repoPath] = byPath[repoPath] || []).push({ skey, ch });
              }

              for (const [repoPath, entries] of Object.entries(byPath)) {
                let existing = filesToCommit[repoPath] || (await ghReadJson(repoPath, headSha));
                if (!existing) {
                  for (const { ch } of entries) {
                    const legacyPath = isLang
                      ? ch[kind + "Pack"]
                      : (ch[`${kind}Pack_${med}`] || (med === "en" ? ch[kind + "Pack"] : null));
                    if (legacyPath && legacyPath !== repoPath) {
                      const lp = legacyPath.startsWith("packs/") ? legacyPath : `packs/${legacyPath}`;
                      const leg = await ghReadJson(lp, headSha);
                      if (leg) { existing = leg; break; }
                    }
                  }
                }

                if (kind === "notes") {
                  filesToCommit[repoPath] = aiData;
                  totalAdded++;
                  for (const { skey, ch } of entries) {
                    if (isLang) {
                      ch.notesPack = repoPath; ch.notesRev = (ch.notesRev || 0) + 1;
                    } else {
                      ch[`notesPack_${med}`] = repoPath; ch[`notesRev_${med}`] = (ch[`notesRev_${med}`] || 0) + 1;
                      if (!ch.notesPack) { ch.notesPack = repoPath; ch.notesRev = ch[`notesRev_${med}`]; }
                    }
                    catalogs[skey].rev = (catalogs[skey].rev || 0) + 1;
                    catalogs[skey].updatedAt = Date.now();
                    filesToCommit[`catalog/${skey}.json`] = catalogs[skey];
                  }
                } else if (kind === "mcq" && Array.isArray(aiData)) {
                  const baseList = Array.isArray(existing) ? existing : [];
                  const seen = new Set(await Promise.all(baseList.filter((x) => Array.isArray(x) && x.length >= 2).map((x) => qHash(x[0], x[1]))));
                  const merged = [...baseList];
                  let addedHere = 0;
                  for (const raw of aiData) {
                    const clean = validateMcq(raw, cname);
                    if (!clean) continue;
                    const h = await qHash(clean[0], clean[1]);
                    if (seen.has(h)) { totalDups++; continue; }
                    seen.add(h); merged.push(clean); totalAdded++; addedHere++;
                  }
                  filesToCommit[repoPath] = merged;
                  for (const { skey, ch } of entries) {
                    if (isLang) {
                      ch.mcqPack = repoPath; ch.mcqCount = merged.length; ch.mcqRev = (ch.mcqRev || 0) + 1;
                    } else {
                      ch[`mcqPack_${med}`] = repoPath; ch[`mcqCount_${med}`] = merged.length; ch[`mcqRev_${med}`] = (ch[`mcqRev_${med}`] || 0) + 1;
                      if (!ch.mcqPack) { ch.mcqPack = repoPath; ch.mcqCount = merged.length; ch.mcqRev = ch[`mcqRev_${med}`]; }
                    }
                    catalogs[skey].rev = (catalogs[skey].rev || 0) + 1;
                    catalogs[skey].updatedAt = Date.now();
                    filesToCommit[`catalog/${skey}.json`] = catalogs[skey];
                  }
                  log(`✔ ${cid} [MCQ ${med}] -> +${addedHere} (total ${merged.length}) synced to: ${entries.map((e) => e.skey).join(", ")}`);
                } else if (kind === "subj" && Array.isArray(aiData)) {
                  const baseList = Array.isArray(existing) ? existing : [];
                  const seen = new Set(await Promise.all(baseList.filter((x) => x?.question || Array.isArray(x)).map((x) => subjHash(Array.isArray(x) ? x[2] : x.question))));
                  const merged = [...baseList];
                  let addedHere = 0;
                  for (const raw of aiData) {
                    const clean = validateSubj(raw);
                    if (!clean) continue;
                    const h = await subjHash(clean.question);
                    if (seen.has(h)) { totalDups++; continue; }
                    seen.add(h); merged.push(clean); totalAdded++; addedHere++;
                  }
                  filesToCommit[repoPath] = merged;
                  for (const { skey, ch } of entries) {
                    if (isLang) {
                      ch.subjPack = repoPath; ch.subjCount = merged.length; ch.subjRev = (ch.subjRev || 0) + 1;
                    } else {
                      ch[`subjPack_${med}`] = repoPath; ch[`subjCount_${med}`] = merged.length; ch[`subjRev_${med}`] = (ch[`subjRev_${med}`] || 0) + 1;
                      if (!ch.subjPack) { ch.subjPack = repoPath; ch.subjCount = merged.length; ch.subjRev = ch[`subjRev_${med}`]; }
                    }
                    catalogs[skey].rev = (catalogs[skey].rev || 0) + 1;
                    catalogs[skey].updatedAt = Date.now();
                    filesToCommit[`catalog/${skey}.json`] = catalogs[skey];
                  }
                  log(`✔ ${cid} [Subj ${med}] -> +${addedHere} (total ${merged.length}) synced to: ${entries.map((e) => e.skey).join(", ")}`);
                }
              }
            }
          }
        }

        if (!Object.keys(filesToCommit).length) {
          log("Koi naya change nahi bana, push skip kiya.");
        } else {
          const msgTag = kind === "model_set" ? `${msSub}_set${msSet}` : selectedCids.join(",");
          log(`Pushing ${Object.keys(filesToCommit).length} file(s) in 1 atomic commit...`);
          const commitShort = await ghPushAtomic(filesToCommit, `AI Factory: ${msgTag} (${kind}/${medChoice})`);
          log(`✅ GitHub Live Commit: ${commitShort} | Added: ${totalAdded} | Dups skipped: ${totalDups}`);

          if (CTX.bump) {
            try {
              await CTX.bump(`New ${kind.toUpperCase()}: ${msgTag} (+${totalAdded} items)`);
              log("🔔 Auto-sync version bumped in Firestore! Students' apps will auto-update & notify.");
            } catch (be) {
              log("⚠️ Version bump skipped: " + be.message);
            }
          }

          CATALOG_CACHE = { ...CATALOG_CACHE, ...catalogs };
          if (kind !== "model_set") drawChapterList(document.getElementById("sv2f-search").value);
        }
      } catch (e) {
        log("❌ FAILED: " + e.message);
      } finally {
        btn.disabled = false; btn.textContent = "🚀 Generate, Deduplicate & Push Live";
      }
    };

    populateModelSetSubjects();
  }

  window.openSV2Factory = async function (ctx) {
    if (!ctx?.auth?.currentUser) return alert("Pehle Admin UID se login karein.");
    CTX = ctx;
    try {
      VAULT = (await loadVault()) || { ghOwner: "sahilkumarray1435-cmd", ghRepo: "shiksha-vikas-v2", ghBranch: "main", ghToken: "", providers: DEFAULT_PROVIDERS };
      renderUI();
    } catch (e) {
      alert("Vault access denied (Admin UID check karein): " + e.message);
    }
  };
})();
