
// admin_factory.js — Lazy-loaded In-App AI Content Factory for Shiksha Vikas v2
(function () {
  const STREAMS = [
    "c12_science", "c12_arts", "c12_commerce",
    "c11_science", "c11_arts", "c11_commerce",
    "c10", "c9", "c8"
  ];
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

  async function callAIWithRotation(prompt, log) {
    const active = (VAULT.providers || []).filter((p) => p.enabled !== false && p.key && p.url && p.model);
    if (!active.length) throw new Error("Koi active AI key nahi mili. Vault tab mein keys save karein.");
    for (let attempt = 0; attempt < active.length; attempt++) {
      const idx = (PROVIDER_CURSOR + attempt) % active.length;
      const p = active[idx];
      try {
        log(`AI Call -> ${p.name} (${p.model})...`);
        const res = await fetch(p.url, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${p.key}` },
          body: JSON.stringify({
            model: p.model,
            temperature: 0.35,
            messages: [
              { role: "system", content: "You are a BSEB/NCERT exam content generator. Output ONLY valid raw JSON." },
              { role: "user", content: prompt }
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
    throw new Error("Saare configured AI providers fail ho gaye (rate limit / CORS / invalid key).");
  }

  function buildPrompt(kind, count, medium, sub, cname) {
    if (kind === "mcq") {
      return `Generate ${count} unique BSEB/NCERT exam-oriented MCQs in ${medium} for subject ${sub}, chapter '${cname}'. Return ONLY a JSON array: [["Question?", ["OptA","OptB","OptC","OptD"], 0, "Subtopic", "HIGH YIELD", "Short conceptual hint without revealing answer letter"]]. Rules: 4 distinct options, answer index 0-3, no unverified PYQ years.`;
    }
    if (kind === "subj") {
      return `Generate ${count} BSEB exam subjective questions (mix of 2-mark and 5-mark) in ${medium} for subject ${sub}, chapter '${cname}'. Return ONLY a JSON array: [{"marks":2,"tag":"VVI / High-Yield","question":"...","answer":"...","steps":[{"title":"Step 1","text":"..."}]}].`;
    }
    return `Generate concise BSEB exam revision notes in ${medium} for subject ${sub}, chapter '${cname}'. Return ONLY a JSON object: {"summary":"...","keyPoints":["..."],"formulas":["..."],"examTips":["..."]}.`;
  }

  function renderUI() {
    document.getElementById("sv2-factory-modal")?.remove();
    const wrap = document.createElement("div");
    wrap.id = "sv2-factory-modal";
    wrap.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(10,15,30,.88);display:flex;justify-content:center;align-items:flex-start;overflow:auto;padding:12px;font-family:system-ui,sans-serif;color:#e2e8f0;";
    wrap.innerHTML = `
      <div style="width:100%;max-width:640px;background:#0f172a;border:1px solid #334155;border-radius:14px;padding:14px;box-shadow:0 20px 50px rgba(0,0,0,.5);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <strong style="font-size:16px;color:#facc15;">Shiksha Vikas AI Factory</strong>
          <button id="sv2f-close" style="background:#334155;color:#fff;border:0;border-radius:8px;padding:6px 12px;cursor:pointer;">Close</button>
        </div>
        <div style="display:flex;gap:8px;margin-bottom:12px;">
          <button id="sv2f-tab-gen" style="flex:1;padding:8px;border:0;border-radius:8px;background:#2563eb;color:#fff;font-weight:600;">Generate & Push</button>
          <button id="sv2f-tab-vault" style="flex:1;padding:8px;border:0;border-radius:8px;background:#1e293b;color:#cbd5e1;font-weight:600;">Key Vault (Firestore)</button>
        </div>

        <div id="sv2f-pane-gen">
          <div style="font-size:12px;color:#94a3b8;margin-bottom:4px;">1. Target Streams (Common subject ke liye multiple tick karein):</div>
          <div id="sv2f-streams" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;">
            ${STREAMS.map((s, i) => `<label style="background:#1e293b;padding:4px 8px;border-radius:6px;font-size:12px;"><input type="checkbox" class="sv2f-st" value="${s}" ${i === 0 ? "checked" : ""}> ${s}</label>`).join("")}
          </div>
          <button id="sv2f-load-ch" style="width:100%;padding:8px;border:0;border-radius:8px;background:#0ea5e9;color:#0f172a;font-weight:700;margin-bottom:10px;">Load Fresh Chapters from GitHub</button>

          <input id="sv2f-search" placeholder="Search chapter (e.g. physics, english, biology)..." style="width:100%;box-sizing:border-box;padding:8px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;margin-bottom:6px;">
          <div id="sv2f-chapters" style="max-height:190px;overflow:auto;border:1px solid #334155;border-radius:8px;padding:6px;background:#020617;margin-bottom:10px;font-size:12px;">Pehle "Load Fresh Chapters" dabaiye.</div>

          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:10px;">
            <select id="sv2f-kind" style="padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;">
              <option value="mcq">MCQ Pack</option>
              <option value="subj">Subjective (2/5M)</option>
              <option value="notes">Revision Notes</option>
            </select>
            <input id="sv2f-count" type="number" value="15" min="1" max="30" style="padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;">
            <select id="sv2f-med" style="padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;">
              <option value="English">English</option>
              <option value="Hindi">Hindi</option>
            </select>
          </div>

          <button id="sv2f-run" style="width:100%;padding:11px;border:0;border-radius:10px;background:#22c55e;color:#052e16;font-weight:800;font-size:14px;">Generate, Deduplicate & Push Live</button>
          <pre id="sv2f-log" style="margin-top:10px;background:#020617;border:1px solid #334155;border-radius:8px;padding:8px;font-size:11px;max-height:170px;overflow:auto;white-space:pre-wrap;">Ready.</pre>
        </div>

        <div id="sv2f-pane-vault" style="display:none;">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
            <input id="sv2v-owner" placeholder="GitHub Owner" style="padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;">
            <input id="sv2v-repo" placeholder="Repo Name" style="padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;">
          </div>
          <input id="sv2v-token" type="password" placeholder="GitHub Fine-grained Token (Contents: Read & Write)" style="width:100%;box-sizing:border-box;padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;margin-bottom:8px;">
          <div style="font-size:12px;color:#94a3b8;margin-bottom:4px;">AI Providers JSON (24–25 keys yahan ek saath paste karein):</div>
          <textarea id="sv2v-providers" rows="10" style="width:100%;box-sizing:border-box;padding:8px;border-radius:8px;background:#020617;color:#a7f3d0;border:1px solid #334155;font-family:monospace;font-size:11px;margin-bottom:8px;"></textarea>
          <button id="sv2v-save" style="width:100%;padding:10px;border:0;border-radius:10px;background:#facc15;color:#1e293b;font-weight:800;">Save Vault to Firestore</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);

    const logEl = document.getElementById("sv2f-log");
    const log = (m) => { logEl.textContent += "\n" + m; logEl.scrollTop = logEl.scrollHeight; };

    document.getElementById("sv2f-close").onclick = () => wrap.remove();
    const switchTab = (tab) => {
      document.getElementById("sv2f-pane-gen").style.display = tab === "gen" ? "block" : "none";
      document.getElementById("sv2f-pane-vault").style.display = tab === "vault" ? "block" : "none";
      document.getElementById("sv2f-tab-gen").style.background = tab === "gen" ? "#2563eb" : "#1e293b";
      document.getElementById("sv2f-tab-vault").style.background = tab === "vault" ? "#2563eb" : "#1e293b";
    };
    document.getElementById("sv2f-tab-gen").onclick = () => switchTab("gen");
    document.getElementById("sv2f-tab-vault").onclick = () => switchTab("vault");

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

    function drawChapterList(filter = "") {
      const selectedStreams = [...document.querySelectorAll(".sv2f-st:checked")].map((x) => x.value);
      const primary = CATALOG_CACHE[selectedStreams[0]];
      const box = document.getElementById("sv2f-chapters");
      if (!primary) { box.textContent = "Pehle Load Fresh Chapters dabaiye."; return; }
      const q = filter.toLowerCase();
      const list = (primary.chapters || []).filter((c) => `${c.id} ${c.sub || ""} ${c.name || ""}`.toLowerCase().includes(q));
      box.innerHTML = list.map((c) => `
        <label style="display:block;padding:4px 2px;border-bottom:1px solid #1e293b;">
          <input type="checkbox" class="sv2f-ch" value="${c.id}">
          <b>${c.id}</b> — ${c.name || c.title} <span style="color:#38bdf8;">(MCQ:${c.mcqCount || 0} | Subj:${c.subjCount || 0})</span>
        </label>`).join("") || "Koi chapter match nahi hua.";
    }

    document.getElementById("sv2f-search").oninput = (e) => drawChapterList(e.target.value);

    document.getElementById("sv2f-load-ch").onclick = async () => {
      if (!VAULT.ghToken) { alert("Pehle Key Vault tab mein GitHub Token save karein."); switchTab("vault"); return; }
      const selected = [...document.querySelectorAll(".sv2f-st:checked")].map((x) => x.value);
      if (!selected.length) return alert("Kam se kam 1 stream select karein.");
      logEl.textContent = "Loading fresh catalogs from GitHub...";
      try {
        const ref = await ghReq(`git/ref/heads/${VAULT.ghBranch || "main"}`);
        const sha = ref.object.sha;
        for (const s of selected) {
          CATALOG_CACHE[s] = await ghReadJson(`catalog/${s}.json`, sha);
        }
        drawChapterList(document.getElementById("sv2f-search").value);
        log(`Loaded ${selected.join(", ")} successfully.`);
      } catch (e) {
        log("Error: " + e.message);
      }
    };

    document.getElementById("sv2f-run").onclick = async () => {
      const selectedStreams = [...document.querySelectorAll(".sv2f-st:checked")].map((x) => x.value);
      const selectedCids = [...document.querySelectorAll(".sv2f-ch:checked")].map((x) => x.value);
      const kind = document.getElementById("sv2f-kind").value;
      const count = parseInt(document.getElementById("sv2f-count").value, 10) || 15;
      const medium = document.getElementById("sv2f-med").value;
      if (!selectedStreams.length || !selectedCids.length) return alert("Stream aur kam se kam 1 chapter tick karein.");

      const btn = document.getElementById("sv2f-run");
      btn.disabled = true; btn.textContent = "Running AI Factory...";
      logEl.textContent = `Starting ${selectedCids.length} chapter(s) x ${selectedStreams.length} stream(s)...`;

      try {
        const ref = await ghReq(`git/ref/heads/${VAULT.ghBranch || "main"}`);
        const headSha = ref.object.sha;
        const catalogs = {};
        for (const s of selectedStreams) catalogs[s] = await ghReadJson(`catalog/${s}.json`, headSha);

        const usesPacks = Object.values(catalogs).some((cat) =>
          (cat?.chapters || []).some((ch) => String(ch.mcqPack || ch.subjPack || "").startsWith("packs/"))
        );

        const filesToCommit = {};
        let totalAdded = 0, totalDups = 0;

        for (const cid of selectedCids) {
          const baseCh = catalogs[selectedStreams[0]]?.chapters?.find((c) => c.id === cid);
          if (!baseCh) continue;
          const cname = baseCh.name || baseCh.title || cid;
          const sub = baseCh.sub || baseCh.subject || "general";
          const aiData = await callAIWithRotation(buildPrompt(kind, count, medium, sub, cname), log);

          for (const skey of selectedStreams) {
            const ch = catalogs[skey]?.chapters?.find((c) => c.id.toLowerCase() === cid.toLowerCase());
            if (!ch) { log(`Skip ${skey}: ${cid} not found`); continue; }
            const cSub = ch.sub || ch.subject || sub;
            const rel = `${skey.replace(/_/g, "/")}/${cSub}/${ch.id}_${kind}.json`;
            const repoPath = `packs/${rel}`;
            const cval = usesPacks ? `packs/${rel}` : rel;

            if (kind === "notes") {
              filesToCommit[repoPath] = aiData;
              ch.notesPack = cval;
              totalAdded++;
            } else if (kind === "mcq" && Array.isArray(aiData)) {
              const existing = (await ghReadJson(repoPath, headSha)) || [];
              const seen = new Set(await Promise.all(existing.filter((x) => Array.isArray(x) && x.length >= 2).map((x) => qHash(x[0], x[1]))));
              const merged = [...existing];
              for (const raw of aiData) {
                const clean = validateMcq(raw, ch.name || cname);
                if (!clean) continue;
                const h = await qHash(clean[0], clean[1]);
                if (seen.has(h)) { totalDups++; continue; }
                seen.add(h); merged.push(clean); totalAdded++;
              }
              filesToCommit[repoPath] = merged;
              ch.mcqPack = cval; ch.mcqCount = merged.length;
            } else if (kind === "subj" && Array.isArray(aiData)) {
              const existing = (await ghReadJson(repoPath, headSha)) || [];
              const seen = new Set(await Promise.all(existing.filter((x) => x?.question).map((x) => subjHash(x.question))));
              const merged = [...existing];
              for (const raw of aiData) {
                const clean = validateSubj(raw);
                if (!clean) continue;
                const h = await subjHash(clean.question);
                if (seen.has(h)) { totalDups++; continue; }
                seen.add(h); merged.push(clean); totalAdded++;
              }
              filesToCommit[repoPath] = merged;
              ch.subjPack = cval; ch.subjCount = merged.length;
            }
            filesToCommit[`catalog/${skey}.json`] = catalogs[skey];
          }
          log(`Done ${cid} -> total added: ${totalAdded}, dups skipped: ${totalDups}`);
        }

        if (!Object.keys(filesToCommit).length) {
          log("Koi naya change nahi bana, push skip kiya.");
        } else {
          log(`Pushing ${Object.keys(filesToCommit).length} file(s) in 1 atomic commit...`);
          const commitShort = await ghPushAtomic(filesToCommit, `AI Factory: ${selectedCids.join(",")} (${kind})`);
          log(`SUCCESS! Live Commit: ${commitShort} | Added: ${totalAdded} | Dups: ${totalDups}`);
          CATALOG_CACHE = { ...CATALOG_CACHE, ...catalogs };
          drawChapterList(document.getElementById("sv2f-search").value);
        }
      } catch (e) {
        log("FAILED: " + e.message);
      } finally {
        btn.disabled = false; btn.textContent = "Generate, Deduplicate & Push Live";
      }
    };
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
