// admin_factory.js v2.3 — Hybrid BSEB Mind-Hack AI Content Factory for Shiksha Vikas v2
// Features: All 3 Tabs (Chapter MCQs, Subjective, Notes, Model Sets) + Dual-Medium (Hi/En/Both)
// + Zero-Token 3-Stream Sync (Class 11 & 12 Hindi/English) + Multi-file Source Upload + Lazy OCR
// + v2.2: Live Researcher AI (Gemini google_search / Groq browser_search / optional Tavily)
//         + 3-Bucket BSEB Mind-Hack + Pure PYQ Extractor + AI Examiner Audit Pass
//         + Pre-prompt Anti-Repeat + Smart Hindi/English Fuzzy Dedupe + Spam Cap
//         + 6-Block Topper Notes + LaTeX/Markdown/HTML Unicode Sanitizer + KrutiDev Detector
//         + 2-Tier Model Routing + Source Text Preview + Zero-Added Guard
// + v2.3: Full Chapter Metadata Lock (author/genre/book/alt/nameHi -> Research + Setter + Audit)
//         + Subject-aware factBox headers + 3-col Comparison Auto-Repair + Strict Acronym/Boundary Audit
(function () {
  const STREAMS = [
    "c12_science", "c12_arts", "c12_commerce",
    "c11_science", "c11_arts", "c11_commerce",
    "c10", "c9", "c8"
  ];
  const C12_ALL = ["c12_science", "c12_arts", "c12_commerce"];
  const C11_ALL = ["c11_science", "c11_arts", "c11_commerce"];
  const LANG_SUBS = new Set(["hindi", "english", "sanskrit", "maithili"]);
  const VALID_LABELS = new Set([
    "BSEB PYQ 2022", "BSEB PYQ 2023", "BSEB PYQ 2024",
    "BSEB PYQ 2025", "BSEB PYQ 2026", "BSEB PYQ 2024 & 2025",
    "HIGH YIELD", "SAMPLE PYQ 2024", "SAMPLE PYQ 2025", "CHAPTER MCQ"
  ]);
  const DEFAULT_PROVIDERS = [
    { name: "gemini-1", url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: "gemini-2.5-flash", key: "", enabled: true, tier: 1 },
    { name: "gemini-2", url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: "gemini-3.5-flash-lite", key: "", enabled: true, tier: 2 },
    { name: "groq-1", url: "https://api.groq.com/openai/v1/chat/completions", model: "openai/gpt-oss-120b", key: "", enabled: true, tier: 1 },
    { name: "groq-2", url: "https://api.groq.com/openai/v1/chat/completions", model: "openai/gpt-oss-20b", key: "", enabled: true, tier: 2 },
    { name: "openrouter-1", url: "https://openrouter.ai/api/v1/chat/completions", model: "deepseek/deepseek-chat", key: "", enabled: true, tier: 1 }
  ];

  let CTX = null, VAULT = null, CATALOG_CACHE = {};
  let CURSOR_T1 = 0, CURSOR_T2 = 0, RESEARCH_CURSOR = 0;

  const norm = (s) => String(s || "").normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

  async function sha12(text) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 12);
  }
  const qHash = (q, opts) => sha12(`${norm(q)}|${opts.map(norm).sort().join("|")}`);
  const subjHash = (q) => sha12(norm(q));

  /* ---- Zero Code-Leak Sanitizer: Markdown / HTML / LaTeX -> Clean Unicode ---- */
  const SUPER_MAP = { "0":"⁰","1":"¹","2":"²","3":"³","4":"⁴","5":"⁵","6":"⁶","7":"⁷","8":"⁸","9":"⁹","+":"⁺","-":"⁻","=":"⁼","(":"⁽",")":"⁾","n":"ⁿ","i":"ⁱ" };
  const SUB_MAP   = { "0":"₀","1":"₁","2":"₂","3":"₃","4":"₄","5":"₅","6":"₆","7":"₇","8":"₈","9":"₉","+":"₊","-":"₋","=":"₌","(":"₍",")":"₎","a":"ₐ","e":"ₑ","o":"ₒ","x":"ₓ" };
  const toSuper = (s) => {
    const t = String(s).trim();
    return /^[0-9+\-=()ni]+$/.test(t) ? t.split("").map((c) => SUPER_MAP[c] || c).join("") : `^(${t})`;
  };
  const toSub = (s) => {
    const t = String(s).trim();
    return /^[0-9+\-=()aeox]+$/.test(t) ? t.split("").map((c) => SUB_MAP[c] || c).join("") : `(${t})`;
  };
  const LATEX_SYMS = [
    [/\\varepsilon\b/g, "ε"], [/\\epsilon\b/g, "ε"], [/\\pi\b/g, "π"], [/\\theta\b/g, "θ"],
    [/\\vartheta\b/g, "ϑ"], [/\\lambda\b/g, "λ"], [/\\mu\b/g, "μ"], [/\\nu\b/g, "ν"],
    [/\\Omega\b/g, "Ω"], [/\\omega\b/g, "ω"], [/\\alpha\b/g, "α"], [/\\beta\b/g, "β"],
    [/\\gamma\b/g, "γ"], [/\\Gamma\b/g, "Γ"], [/\\Delta\b/g, "Δ"], [/\\delta\b/g, "δ"],
    [/\\sigma\b/g, "σ"], [/\\Sigma\b/g, "Σ"], [/\\rho\b/g, "ρ"], [/\\Phi\b/g, "Φ"],
    [/\\phi\b/g, "φ"], [/\\varphi\b/g, "φ"], [/\\Psi\b/g, "Ψ"], [/\\psi\b/g, "ψ"],
    [/\\eta\b/g, "η"], [/\\tau\b/g, "τ"], [/\\kappa\b/g, "κ"], [/\\chi\b/g, "χ"],
    [/\\zeta\b/g, "ζ"], [/\\times\b/g, "×"], [/\\cdot\b/g, "·"], [/\\div\b/g, "÷"],
    [/\\pm\b/g, "±"], [/\\mp\b/g, "∓"], [/\\leq\b/g, "≤"], [/\\le\b/g, "≤"],
    [/\\geq\b/g, "≥"], [/\\ge\b/g, "≥"], [/\\neq\b/g, "≠"], [/\\ne\b/g, "≠"],
    [/\\approx\b/g, "≈"], [/\\equiv\b/g, "≡"], [/\\propto\b/g, "∝"], [/\\infty\b/g, "∞"],
    [/\\longrightarrow\b/g, "→"], [/\\rightarrow\b/g, "→"], [/\\to\b/g, "→"],
    [/\\Longrightarrow\b/g, "⇒"], [/\\Rightarrow\b/g, "⇒"], [/\\implies\b/g, "⇒"],
    [/\\leftarrow\b/g, "←"], [/\\rightleftharpoons\b/g, "⇌"], [/\\leftrightarrow\b/g, "↔"],
    [/\\degree\b/g, "°"], [/\\circ\b/g, "°"], [/\\oint\b/g, "∮"], [/\\int\b/g, "∫"],
    [/\\sum\b/g, "∑"], [/\\prod\b/g, "∏"], [/\\partial\b/g, "∂"], [/\\nabla\b/g, "∇"],
    [/\\notin\b/g, "∉"], [/\\in\b/g, "∈"], [/\\subseteq\b/g, "⊆"], [/\\subset\b/g, "⊂"],
    [/\\cup\b/g, "∪"], [/\\cap\b/g, "∩"], [/\\emptyset\b/g, "∅"],
    [/\\forall\b/g, "∀"], [/\\exists\b/g, "∃"], [/\\therefore\b/g, "∴"], [/\\because\b/g, "∵"],
    [/\\perp\b/g, "⊥"], [/\\parallel\b/g, "∥"], [/\\angle\b/g, "∠"], [/\\triangle\b/g, "△"],
    [/\\(sin|cos|tan|cot|sec|csc|log|ln|lim|max|min)\b/g, "$1"],
    [/\\(left|right|big|Big|bigg|Bigg|quad|qquad|displaystyle)\b/g, ""],
    [/\\[,;:! ]/g, " "]
  ];

  function cleanText(raw, singleLine = false) {
    let s = String(raw ?? "");
    if (!s) return "";
    // Clean known HTML formatting tags without eating math "<" or ">"
    s = s.replace(/<br\s*\/?>/gi, "\n")
         .replace(/<sup>([^<]+)<\/sup>/gi, (_, x) => toSuper(x))
         .replace(/<sub>([^<]+)<\/sub>/gi, (_, x) => toSub(x))
         .replace(/<\/?(?:b|i|u|em|strong|p|div|span|ul|ol|li|h[1-6]|table|tr|td|th|code|pre|hr|font|small)\b[^>]*>/gi, "");
    // Strip markdown fences & backticks
    s = s.replace(/```[a-z]*\s*/gi, "").replace(/```/g, "").replace(/`([^`]*)`/g, "$1");
    // Strip LaTeX math wrappers safely (keep currency like $100 untouched)
    s = s.replace(/\\\[([\s\S]*?)\\\]/g, "$1").replace(/\\\(([\s\S]*?)\\\)/g, "$1");
    s = s.replace(/\$\$([\s\S]*?)\$\$/g, "$1");
    s = s.replace(/\$([^$\n]{1,120})\$/g, (m, inner) => {
      if (/[\\^_{}=+\-×÷]|^[A-Za-z0-9\s]+$/.test(inner) && !/^\d+(\.\d+)?$/.test(inner.trim())) return inner;
      return m;
    });
    // Nested LaTeX wrappers -> clean readable text (MUST run BEFORE literal \n / \t unescaping)
    for (let i = 0; i < 3; i++) {
      s = s.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname|rm|bf)\{([^{}]*)\}/g, "$1");
      s = s.replace(/\\boxed\{([^{}]*)\}/g, "[$1]");
      s = s.replace(/\\(?:d|t)?frac\{([^{}]*)\}\{([^{}]*)\}/g, "($1)/($2)");
      s = s.replace(/\\sqrt\[([^\]]+)\]\{([^{}]*)\}/g, (_, n, x) => `${toSuper(n)}√(${x})`);
      s = s.replace(/\\sqrt\{([^{}]*)\}/g, "√($1)");
      s = s.replace(/\\vec\{([^{}]*)\}/g, "$1⃗");
      s = s.replace(/\\hat\{([^{}]*)\}/g, "$1̂");
      s = s.replace(/\\(?:bar|overline)\{([^{}]*)\}/g, "$1̄");
    }
    // Replace LaTeX symbols BEFORE converting double-escaped \n / \t (prevents corrupting \times, \theta, \neq)
    for (const [re, rep] of LATEX_SYMS) s = s.replace(re, rep);
    // Convert literal escaped sequences if double-escaped by LLM
    s = s.replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n").replace(/\\t/g, " ");
    // Super/subscripts (avoid breaking snake_case like chapter_id)
    s = s.replace(/\^\{([^{}]+)\}/g, (_, x) => toSuper(x));
    s = s.replace(/\^([0-9]+|[-+]?[0-9]|n|i)(?![A-Za-z0-9])/g, (_, x) => toSuper(x));
    s = s.replace(/_\{([^{}]+)\}/g, (_, x) => toSub(x));
    s = s.replace(/([A-Za-zεμρσωλΔαβγΦΨθπ])_([0-9]{1,3})(?![A-Za-z0-9_])/g, (_, ch, d) => ch + toSub(d));
    // Markdown headings, bold, italic & star bullets
    s = s.replace(/^[ \t]*#{1,6}[ \t]+/gm, "");
    s = s.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/__([^_]+)__/g, "$1");
    s = s.replace(/^[ \t]*\*[ \t]+/gm, "• ");
    // Strip stray LaTeX orphan backslashes before ASCII commands
    s = s.replace(/\\([A-Za-z]+)\b/g, "$1");
    if (singleLine) {
      s = s.replace(/\s*\n\s*/g, " ").replace(/[ \t]{2,}/g, " ").trim();
    } else {
      s = s.replace(/[ \t]+\n/g, "\n").replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    }
    return s;
  }

  /* ---- Hint Anti-Spoiler Guard ---- */
  function safeHint(rawHint, opts, ans, topic) {
    let h = cleanText(rawHint, true);
    h = h.replace(/(?:correct\s+answer|answer\s+is|ans\s*[:\-]|सही\s+उत्तर|उत्तर\s*[:\-]|option|विकल्प)\s*[\(\[]?\s*[A-Dक-घ]\s*[\)\]]?(?![A-Za-z0-9])/gi, "").trim();
    h = h.replace(/^[\s•:,\-–—]+/, "").trim();
    const right = norm(opts[ans] || "");
    if (!h || h.length < 4) return `Revise "${topic}": mukhya paribhasha/niyam yaad karke galat options hatayein.`;
    // Preserve optional Exam Radar badge at start if right answer appears later
    const radarM = h.match(/^((?:🔥\s*MOST PROBABLE|🔁\s*OPTION-FLIP|🎯\s*PYQ-TWIN|📘\s*NCERT CORE)\s*•\s*)/i);
    const prefix = radarM ? radarM[1] : "";
    const body = prefix ? h.slice(prefix.length).trim() : h;
    if (!body || (right.length >= 2 && norm(body).includes(right))) {
      return `${prefix}Revise "${topic}": mukhya concept ya sutra dhyan mein rakh kar galat vikalp hatayein.`;
    }
    return prefix + body;
  }

  /* ---- Smart Hindi/English Fuzzy Deduplicator ---- */
  const STOP_WORDS = new Set([
    "निम्नलिखित", "निम्न", "में", "से", "कौन", "कौन-सा", "कौन-सी", "कौनसा", "कौनसी",
    "क्या", "है", "हैं", "था", "थी", "थे", "होता", "होती", "होते", "कहलाता", "कहलाती",
    "का", "के", "की", "को", "पर", "एक", "यह", "वह", "इस", "उस", "और", "या", "तथा",
    "कहा", "जाता", "जाती", "जाते", "सही", "उत्तर", "बताएँ", "लिखें", "द्वारा", "दिया",
    "which", "of", "the", "following", "is", "are", "was", "were", "what", "who",
    "where", "when", "why", "how", "called", "known", "as", "an", "a", "in", "on",
    "at", "to", "for", "by", "from", "with", "that", "this", "it", "be", "choose",
    "correct", "option", "statement", "true", "false"
  ]);
  // Note: "not" / "नहीं" / "न" intentionally kept OUT of STOP_WORDS so opposite questions stay distinct!
  function stemTokens(str) {
    const parts = norm(str).split(/[\s,.;:!?()[\]{}"'“”‘’।|—–\-/\\]+/).filter(Boolean);
    const out = new Set();
    for (const w of parts) {
      if (STOP_WORDS.has(w)) continue;
      if (/^[a-z]$/.test(w)) continue;
      out.add(w);
    }
    return out;
  }
  function charBigrams(str) {
    const compact = norm(str).replace(/[\s,.;:!?()[\]{}"'“”‘’।|—–\-/\\]+/g, "");
    const out = new Set();
    for (let i = 0; i < compact.length - 1; i++) out.add(compact.slice(i, i + 2));
    return out;
  }
  function diceSim(a, b) {
    if (!a.size || !b.size) return 0;
    let inter = 0;
    const [small, big] = a.size <= b.size ? [a, b] : [b, a];
    for (const x of small) if (big.has(x)) inter++;
    return (2 * inter) / (a.size + b.size);
  }
  function makeMcqRec(q, opts, ans) {
    return {
      ansText: norm((opts && opts[ans]) || ""),
      tokens: stemTokens(q),
      bigrams: charBigrams(q)
    };
  }
  function isFuzzyDupMcq(rec, recs) {
    for (const r of recs) {
      const ts = diceSim(rec.tokens, r.tokens);
      const bs = diceSim(rec.bigrams, r.bigrams);
      const mx = Math.max(ts, bs);
      if (rec.ansText.length >= 2 && rec.ansText === r.ansText && mx >= 0.58) return true;
      if (ts >= 0.85 && bs >= 0.82) return true;
    }
    return false;
  }
  function isFuzzyDupSubj(q, recList) {
    const t = stemTokens(q), b = charBigrams(q);
    for (const r of recList) {
      if (diceSim(t, r.tokens) >= 0.72 || diceSim(b, r.bigrams) >= 0.78) return true;
    }
    return { tokens: t, bigrams: b };
  }
  const ALL_NONE_RE = /all\s+of\s+(the\s+)?above|none\s+of\s+(the\s+)?(above|these)|both\s*\(?a\)?\s*(and|&)\s*\(?b\)?|उपर्युक्त\s+सभी|इनमें\s+से\s+सभी|सभी\s+सही|इनमें\s+से\s+कोई\s+नहीं|उपर्युक्त\s+में\s+से\s+कोई\s+नहीं/i;

  /* ---- Validators ---- */
  function validateMcq(it, cname, optsCfg = {}) {
    let q, opts, ans, topic, label, hint;
    if (Array.isArray(it) && it.length >= 3) {
      [q, opts, ans] = it;
      topic = it[3] || cname; label = it[4] || "HIGH YIELD"; hint = it[5] || "";
    } else if (it && typeof it === "object") {
      q = it.q || it.question; opts = it.options || it.opts || it.o;
      ans = it.answer ?? it.ans; topic = it.topic || it.sec || cname;
      label = it.label || it.source || "HIGH YIELD"; hint = it.hint || "";
    } else return null;
    if (typeof q !== "string" || !Array.isArray(opts) || opts.length !== 4) return null;
    q = cleanText(q, true);
    if (q.length < 8) return null;
    opts = opts.map((o) => cleanText(o, true));
    if (opts.some((o) => !o) || new Set(opts.map(norm)).size !== 4) return null;
    if (typeof ans === "string" && /^[ABCD]$/i.test(ans.trim())) ans = "ABCD".indexOf(ans.trim().toUpperCase());
    if (![0, 1, 2, 3].includes(ans)) return null;
    topic = cleanText(topic || cname, true) || cname;
    // Strict label discipline: unverified PYQ years NEVER allowed in hybrid/direct modes
    const rawLbl = String(label || "").trim();
    const isValidPyq = /^BSEB PYQ 202[2-6]( & 202[2-6])*$/.test(rawLbl);
    if (optsCfg.allowPyqLabel && isValidPyq) {
      label = rawLbl;
    } else if (VALID_LABELS.has(rawLbl) && !rawLbl.startsWith("BSEB PYQ") && !rawLbl.startsWith("SAMPLE PYQ")) {
      label = rawLbl;
    } else {
      label = optsCfg.defaultLabel || "HIGH YIELD";
    }
    hint = safeHint(hint, opts, ans, topic);
    return [q, opts, ans, topic, label, hint];
  }

  function validateSubj(it) {
    if (!it || typeof it !== "object" || ![2, 5].includes(Number(it.marks))) return null;
    const marks = Number(it.marks);
    const q = cleanText(it.question || it.q || "", false);
    const stepsRaw = Array.isArray(it.steps) && it.steps.length ? it.steps : null;
    const steps = stepsRaw
      ? stepsRaw.map((s, i) => ({
          title: cleanText(s?.title || `Step ${i + 1}`, true),
          text: cleanText(s?.text || s?.body || "", false)
        })).filter((s) => s.text)
      : null;
    let ans = Array.isArray(it.answer) ? it.answer.map((x) => cleanText(x, false)).join("\n") : cleanText(it.answer || it.a || "", false);
    if (!ans && steps && steps.length) ans = steps.map((s) => `${s.title}: ${s.text}`).join("\n\n").trim();
    if (!q || !ans) return null;
    const out = { marks, tag: cleanText(it.tag || "VVI / High-Yield", true), question: q, answer: ans };
    if (steps && steps.length) out.steps = steps;
    return out;
  }

  function toCleanPoints(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.map((x) => {
      if (typeof x === "string") return cleanText(x, false);
      if (x && typeof x === "object") {
        const k = cleanText(x.title || x.label || x.name || x.term || "", true);
        const v = cleanText(x.text || x.value || x.trick || x.desc || x.detail || x.meaning || "", false);
        return k && v ? `${k}: ${v}` : (k || v);
      }
      return "";
    }).filter(Boolean);
  }

  function factBoxDefaultsFor(sub) {
    const s = norm(sub);
    if (["hindi", "english", "sanskrit", "maithili"].includes(s)) {
      return { title: "✒️ Lekhak / Kavi Parichay", headers: ["Vivaran", "Mukhya Jankari"], isLit: true };
    }
    if (s === "physics") {
      return { title: "⚡ Key Formulas & SI Units", headers: ["Quantity / Law", "Formula / SI Unit"], isLit: false };
    }
    if (s === "chemistry") {
      return { title: "⚗️ Key Formulas, Reactions & Tests", headers: ["Concept / Reaction", "Formula / Reagent / Product"], isLit: false };
    }
    if (s === "biology") {
      return { title: "🧬 Key Terms, Processes & Examples", headers: ["Term / Process", "Key Role / Example"], isLit: false };
    }
    if (s === "maths") {
      return { title: "📐 Key Formulas & Identities", headers: ["Rule / Identity", "Formula / Condition"], isLit: false };
    }
    if (["history", "polsci", "sst", "geography", "economics"].includes(s)) {
      return { title: "📅 Key Dates, Events & Terms", headers: ["Event / Term", "Year / Key Fact"], isLit: false };
    }
    if (["accountancy", "bst", "eps"].includes(s)) {
      return { title: "📊 Key Ratios, Rules & Terms", headers: ["Term / Formula", "Meaning / Rule"], isLit: false };
    }
    return { title: "📌 Key Facts & Formulas", headers: ["Concept / Term", "Key Detail"], isLit: false };
  }

  function formatChapMeta(meta, cname) {
    if (!meta || typeof meta !== "object") return `"${cname}"`;
    const parts = [`"${meta.name || cname}"`];
    if (meta.nameHi && norm(meta.nameHi) !== norm(meta.name || cname)) parts.push(`Hindi Title: "${meta.nameHi}"`);
    if (meta.alt && norm(meta.alt) !== norm(meta.name || cname)) parts.push(`Alt: "${meta.alt}"`);
    if (meta.by) parts.push(`Author/Genre/Meta: "${meta.by}"`);
    if (meta.grp || meta.grpHi) parts.push(`Book/Unit: "${meta.grp || meta.grpHi}"`);
    return parts.join(" | ");
  }

  function sanitizeNotes(raw, sub = "") {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const summary = cleanText(raw.summary || raw.overview || "", true);
    const sections = [];
    const seenH = new Set();
    const pushSec = (heading, pts) => {
      const h = cleanText(heading, true);
      const list = pts.filter(Boolean);
      if (!h || !list.length || seenH.has(norm(h))) return;
      seenH.add(norm(h));
      sections.push({ heading: h, points: list });
    };

    if (summary) pushSec("⚡ 60-Second Chapter Overview", [summary]);
    const highYield = toCleanPoints(raw.highYield);
    if (highYield.length) pushSec("🎯 High-Yield Exam Points", highYield);

    const fbDef = factBoxDefaultsFor(sub);
    let rawFbTitle = raw.factBox && raw.factBox.title ? cleanText(raw.factBox.title, true) : "";
    if (!rawFbTitle || /Formula\s*\/\s*SI\s*Unit\s*\/\s*Reaction\s*\/\s*Lekhak\s*Parichay/i.test(rawFbTitle) || /Formula\s*\/\s*Reaction\s*\/\s*Lekhak\s*Parichay/i.test(rawFbTitle)) {
      rawFbTitle = fbDef.title;
    }
    const factBox = raw.factBox && typeof raw.factBox === "object" ? {
      title: rawFbTitle,
      headers: Array.isArray(raw.factBox.headers) && raw.factBox.headers.length
        ? raw.factBox.headers.map((x) => cleanText(x, true)).filter(Boolean).slice(0, 3)
        : fbDef.headers,
      rows: Array.isArray(raw.factBox.rows) ? raw.factBox.rows.map((r) => Array.isArray(r) ? r.map((c) => cleanText(c, true)) : []).filter((r) => r.some(Boolean)) : []
    } : null;
    if (factBox && factBox.rows.length) {
      const pts = factBox.rows.map((r) => r.filter(Boolean).join(" — "));
      pushSec(factBox.title, pts);
    }

    const comparisons = Array.isArray(raw.comparisons) ? raw.comparisons.map((cp) => {
      const colA = cleanText(cp?.colA || "A", true);
      const colB = cleanText(cp?.colB || "B", true);
      const rows = Array.isArray(cp?.rows) ? cp.rows.map((r) => {
        if (!Array.isArray(r)) return [];
        if (r.length >= 3) {
          // Defensive auto-repair: AI returned [Basis, A-value, B-value] instead of [A-value, B-value]
          const basis = cleanText(r[0], true);
          const vA = cleanText(r[1], true);
          const vB = cleanText(r[2], true);
          if (!vA && !vB) return [];
          return [basis ? `${basis}: ${vA}` : vA, vB];
        }
        return [cleanText(r[0], true), cleanText(r[1], true)];
      }).filter((r) => r[0] || r[1]) : [];
      return {
        title: cleanText(cp?.title || "Antar Batayein", true),
        colA,
        colB,
        rows
      };
    }).filter((cp) => cp.rows.length) : [];
    if (comparisons.length) {
      const pts = [];
      for (const cp of comparisons) {
        pts.push(`▸ ${cp.title} (${cp.colA} vs ${cp.colB})`);
        cp.rows.forEach((r) => pts.push(`• ${r[0]}  |  ${r[1]}`));
      }
      pushSec("⚖️ Antar Batayein (Comparison)", pts);
    }

    const mnemonics = Array.isArray(raw.mnemonics) ? raw.mnemonics.map((m) => ({
      label: cleanText(m?.label || "Trick", true),
      trick: cleanText(m?.trick || m?.text || (typeof m === "string" ? m : ""), false)
    })).filter((m) => m.trick) : [];
    if (mnemonics.length) pushSec("🧠 Desi Memory Trick (Mnemonic)", mnemonics.map((m) => `${m.label}: ${m.trick}`));

    const traps = toCleanPoints(raw.traps);
    if (traps.length) pushSec("⚠️ Examiner Trap Alert", traps);

    // Legacy sections fallback/append
    if (Array.isArray(raw.sections)) {
      for (const sec of raw.sections) {
        if (!sec || typeof sec !== "object") continue;
        pushSec(sec.heading || sec.title || "Notes", toCleanPoints(sec.points || sec.items || []));
      }
    }

    if (!summary && !sections.length) return null;
    const out = {
      schemaVersion: 2,
      summary: summary || (sections[0]?.points?.[0] || ""),
      sections
    };
    if (highYield.length) out.highYield = highYield;
    if (factBox && factBox.rows.length) out.factBox = factBox;
    if (comparisons.length) out.comparisons = comparisons;
    if (mnemonics.length) out.mnemonics = mnemonics;
    if (traps.length) out.traps = traps;
    return out;
  }

  /* ---- Firestore Vault ---- */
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

  /* ---- GitHub API ---- */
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
    const clean = String(raw || "").replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/```json\s*/gi, "").replace(/```/g, "").trim();
    const starts = [clean.indexOf("["), clean.indexOf("{")].filter((i) => i >= 0);
    if (!starts.length) throw new Error("JSON start nahi mila");
    const s = Math.min(...starts);
    const e = Math.max(clean.lastIndexOf("]"), clean.lastIndexOf("}"));
    if (e <= s) throw new Error("JSON end nahi mila");
    const slice = clean.slice(s, e + 1);
    try { return JSON.parse(slice); }
    catch (_) { return JSON.parse(slice.replace(/,\s*([}\]])/g, "$1")); }
  }

  /* ---- Source Engine: Multi-file + PDF page ranges + lazy OCR + KrutiDev detector ---- */
  const SRC_TOTAL_CHARS = 36000;
  const MAX_FILES = 12, MAX_VISION_IMAGES = 6, MAX_PDF_PAGES = 150, DEFAULT_PAGES = 8;
  const OCR_PAGE_MIN = 80, OCR_TOTAL_MIN = 400, OCR_MAX_PAGES = 30;
  const PDFJS_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
  const PDFJS_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  const TESS_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";

  let SOURCE_FILES = [], ITEM_SEQ = 0, SRC_BUSY = Promise.resolve(), OCR_WORKER = null;
  const SRC_UI = { refresh() {} };

  const escHtml = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const tick = () => new Promise((r) => setTimeout(r, 0));

  function detectKrutiDev(text) {
    const t = String(text || "");
    if (t.length < 100) return false;
    const devCount = (t.match(/[\u0900-\u097F]/g) || []).length;
    if (devCount / t.length >= 0.04) return false;
    const hits = (t.match(/(?:vkSj|iz'u|mÙkj|f'k\{kk|gSA|gSa|\bds\s|\besa\s|\bdk\s|\bdh\s|\bfd\s|\bdks\s|\bls\s|;g\s|og\s|tkrk\s|gksrk\s)/g) || []).length;
    return hits >= 5;
  }

  function loadScriptOnce(url, label) {
    return new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = url;
      s.onload = res;
      s.onerror = () => rej(new Error(`${label} load failed (internet check karein)`));
      document.head.appendChild(s);
    });
  }
  async function ensurePdfJs() {
    if (window.pdfjsLib) return window.pdfjsLib;
    await loadScriptOnce(PDFJS_URL, "PDF.js");
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    return window.pdfjsLib;
  }
  async function getOcrWorker(log) {
    if (OCR_WORKER) return OCR_WORKER;
    if (!window.Tesseract) await loadScriptOnce(TESS_URL, "OCR engine (Tesseract.js)");
    log("🔍 OCR engine load ho raha hai (pehli baar Hindi language data download hoga)...");
    try { OCR_WORKER = await window.Tesseract.createWorker("hin+eng", 1, {}); }
    catch (e) {
      log(`⚠️ Hindi OCR data load fail (${e.message}) — sirf English OCR try kar rahe hain.`);
      OCR_WORKER = await window.Tesseract.createWorker("eng", 1, {});
    }
    return OCR_WORKER;
  }
  async function releaseOcr() {
    const w = OCR_WORKER; OCR_WORKER = null;
    if (w) { try { await w.terminate(); } catch (_) {} }
  }
  async function ocrCanvas(canvas, log) {
    const w = await getOcrWorker(log);
    const r = await w.recognize(canvas);
    return String((r && r.data && r.data.text) || "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  function freeCanvas(c) { try { c.width = 0; c.height = 0; } catch (_) {} }
  async function fileToCanvas(file, maxDim) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => {
        const el = new Image();
        el.onload = () => res(el);
        el.onerror = () => rej(new Error("Image read nahi ho paayi"));
        el.src = url;
      });
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return c;
    } finally { URL.revokeObjectURL(url); }
  }
  async function compressImageToDataUrl(file) {
    const c = await fileToCanvas(file, 1280);
    const out = c.toDataURL("image/jpeg", 0.82);
    freeCanvas(c);
    return out;
  }

  function parsePageRange(spec, total) {
    const raw = String(spec || "").replace(/[०-९]/g, (d) => "०१२३४५६७८९".indexOf(d)).replace(/[–—−]/g, "-").trim();
    const info = { pages: [], invalid: [], clipped: false, defaulted: false };
    if (!raw || raw.toLowerCase() === "all") {
      const n = Math.min(total, DEFAULT_PAGES);
      info.pages = Array.from({ length: n }, (_, i) => i + 1);
      info.defaulted = true;
      return info;
    }
    const set = new Set();
    const parts = raw.replace(/\s*-\s*/g, "-").split(/[,;\s]+/).filter(Boolean);
    for (const part of parts) {
      let a, b;
      const m = part.match(/^(\d+)-(\d*)$/);
      if (m) { a = parseInt(m[1], 10); b = m[2] === "" ? total : parseInt(m[2], 10); }
      else if (/^\d+$/.test(part)) { a = b = parseInt(part, 10); }
      else { info.invalid.push(part); continue; }
      if (a > b) [a, b] = [b, a];
      if (b < 1 || a > total) { info.invalid.push(part); continue; }
      a = Math.max(1, a); b = Math.min(total, b);
      for (let p = a; p <= b; p++) {
        if (set.size >= MAX_PDF_PAGES) { info.clipped = true; break; }
        set.add(p);
      }
    }
    info.pages = [...set].sort((x, y) => x - y);
    return info;
  }
  function detectKind(file) {
    const name = file.name || "", mime = (file.type || "").toLowerCase();
    if (mime.startsWith("image/") || /\.(png|jpe?g|webp|bmp)$/i.test(name)) return "image";
    if (mime === "application/pdf" || /\.pdf$/i.test(name)) return "pdf";
    return "text";
  }
  const getOcrMode = () => (document.getElementById("sv2f-ocr-mode") || {}).value || "auto";
  const getGlobalPages = () => (document.getElementById("sv2f-src-pages") || {}).value || "";
  const alive = (it) => SOURCE_FILES.includes(it);

  async function ocrImageItem(it, log) {
    it.ocrTried = true; it.note = "🔍 OCR chal raha hai..."; SRC_UI.refresh();
    const c = await fileToCanvas(it.file, 2000);
    try {
      const txt = await ocrCanvas(c, log);
      it.text = txt; it.chars = txt.length;
      log(`🔍 OCR ${it.name}: ${txt.length.toLocaleString("en-IN")} chars`);
    } finally { freeCanvas(c); }
  }

  async function processItem(it, log) {
    it.status = "reading"; it.note = "reading..."; it.text = ""; it.imageUrl = ""; it.chars = 0; it.ocrTried = false; it.garbled = false;
    SRC_UI.refresh();
    const ocrMode = getOcrMode();

    if (it.kind === "image") {
      it.imageUrl = await compressImageToDataUrl(it.file);
      if (ocrMode === "force") await ocrImageItem(it, log);
      it.status = "ready";
      it.note = `🖼️ ${Math.round(it.imageUrl.length / 1024)} KB${it.chars ? ` • OCR ${it.chars.toLocaleString("en-IN")} chars` : ""}`;
      log(`🖼️ Image ready: ${it.name}${it.chars ? ` (OCR ${it.chars} chars)` : " (Vision models ke liye ready)"}`);
      return;
    }

    if (it.kind === "pdf") {
      const pdfjs = await ensurePdfJs();
      const buf = await it.file.arrayBuffer();
      const pdf = await pdfjs.getDocument({ data: buf }).promise;
      try {
        const pr = parsePageRange(it.pages || getGlobalPages(), pdf.numPages);
        if (pr.invalid.length) log(`⚠️ ${it.name}: invalid range: ${pr.invalid.join(", ")}`);
        if (pr.clipped) log(`⚠️ ${it.name}: max ${MAX_PDF_PAGES} pages tak hi liye.`);
        if (pr.defaulted && pdf.numPages > DEFAULT_PAGES) log(`ℹ️ ${it.name}: page range khaali hai — pehle ${DEFAULT_PAGES} pages liye.`);
        if (!pr.pages.length) throw new Error("Valid page nahi mila");

        const pageText = {};
        let textChars = 0;
        for (let k = 0; k < pr.pages.length; k++) {
          if (!alive(it)) return;
          const pno = pr.pages[k];
          const pg = await pdf.getPage(pno);
          const tc = await pg.getTextContent();
          const t = tc.items.map((x) => x.str + (x.hasEOL ? "\n" : " ")).join("").replace(/[ \t]+/g, " ").trim();
          pageText[pno] = t; textChars += t.length; pg.cleanup();
          it.note = `page ${k + 1}/${pr.pages.length} • ${textChars.toLocaleString("en-IN")} chars`;
          if (k % 3 === 0) { SRC_UI.refresh(); await tick(); }
        }
        const joinedRaw = pr.pages.map((p) => pageText[p]).join(" ");
        const looksKruti = detectKrutiDev(joinedRaw);
        if (looksKruti) log(`🚨 ${it.name}: KrutiDev / non-Unicode Hindi font detected! OCR fallback zaroori hai.`);

        const low = pr.pages.filter((p) => pageText[p].length < OCR_PAGE_MIN);
        let targets = [];
        if (ocrMode === "force") targets = pr.pages.slice();
        else if (ocrMode === "auto" && (looksKruti || (low.length && (textChars < OCR_TOTAL_MIN || low.length / pr.pages.length >= 0.5)))) {
          targets = looksKruti ? pr.pages.slice() : low;
        }
        if (targets.length > OCR_MAX_PAGES) {
          log(`⚠️ ${it.name}: OCR pehle ${OCR_MAX_PAGES} pages tak hi (${targets.length} the).`);
          targets = targets.slice(0, OCR_MAX_PAGES);
        }
        let ocrChars = 0, ocrPages = 0;
        if (targets.length) {
          log(`🔍 ${it.name}: OCR chal raha hai (${targets.length} pages)...`);
          for (let k = 0; k < targets.length; k++) {
            if (!alive(it)) return;
            const pno = targets[k];
            it.note = `🔍 OCR ${k + 1}/${targets.length} (page ${pno})`; SRC_UI.refresh();
            const pg = await pdf.getPage(pno);
            const base = pg.getViewport({ scale: 1 });
            const scale = Math.min(3, Math.max(1, 1800 / Math.max(base.width, base.height)));
            const vp = pg.getViewport({ scale });
            const c = document.createElement("canvas");
            c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
            try {
              await pg.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
              const txt = await ocrCanvas(c, log);
              if (looksKruti ? txt.length >= 20 : txt.length > pageText[pno].length) {
                ocrChars += txt.length; pageText[pno] = txt; ocrPages++;
              }
            } finally { freeCanvas(c); pg.cleanup(); }
            log(`   OCR page ${pno} (${k + 1}/${targets.length}) • ${ocrChars.toLocaleString("en-IN")} OCR chars`);
          }
        }
        const out = pr.pages.filter((p) => pageText[p]).map((p) => `--- Page ${p} ---\n${pageText[p]}`).join("\n\n").trim();
        it.text = out; it.chars = out.length;
        it.garbled = detectKrutiDev(out);
        if (out.length < 40) {
          it.status = "empty";
          it.note = ocrMode === "off" ? "⚠️ text nahi mila — OCR Auto/Force karein" : "⚠️ OCR ke baad bhi text nahi mila";
        } else {
          it.status = "ready";
          it.note = `${pr.pages.length} pg • ${out.length.toLocaleString("en-IN")} chars${ocrPages ? ` • OCR ${ocrPages} pg` : ""}${it.garbled ? " • ⚠️ KrutiDev!" : ""}`;
          log(`✅ ${it.name}: final ${out.length.toLocaleString("en-IN")} chars${it.garbled ? " (⚠️ abhi bhi garbled font lag raha hai — screenshot/photo upload karein!)" : ""}`);
        }
      } finally { try { await pdf.destroy(); } catch (_) {} }
      return;
    }

    const txt = (await it.file.text()).trim();
    it.text = txt; it.chars = txt.length; it.garbled = detectKrutiDev(txt);
    it.status = txt.length ? "ready" : "empty";
    it.note = `${txt.length.toLocaleString("en-IN")} chars${it.garbled ? " • ⚠️ KrutiDev!" : ""}`;
    log(`📝 ${it.name}: ${txt.length.toLocaleString("en-IN")} chars loaded`);
  }

  async function processPending(log) {
    for (const it of SOURCE_FILES.slice()) {
      if (it.status !== "pending" || !alive(it)) continue;
      try { await processItem(it, log); }
      catch (e) { it.status = "error"; it.note = "❌ " + e.message; log(`❌ ${it.name}: ${e.message}`); }
      SRC_UI.refresh(); await tick();
    }
    await releaseOcr(); SRC_UI.refresh();
  }
  function queueSources(log) {
    SRC_BUSY = SRC_BUSY.then(() => processPending(log)).catch((e) => log("❌ Source error: " + e.message));
    return SRC_BUSY;
  }
  function getSourceBundle(includeImageOcr) {
    const parts = [], images = [];
    for (const it of SOURCE_FILES) {
      if (it.status !== "ready") continue;
      if (it.kind === "image") {
        if (it.imageUrl && images.length < MAX_VISION_IMAGES) images.push({ name: it.name, url: it.imageUrl });
        if (includeImageOcr && it.text) parts.push({ name: it.name, text: it.text });
      } else if (it.text) parts.push({ name: it.name, text: it.text });
    }
    const total = parts.reduce((a, x) => a + x.text.length, 0);
    let used = parts;
    if (total > SRC_TOTAL_CHARS) {
      used = parts.map((x) => ({ name: x.name, text: x.text.slice(0, Math.max(1200, Math.floor((SRC_TOTAL_CHARS * x.text.length) / total))) }));
    }
    const text = used.map((x, i) => `[FILE ${i + 1}: ${x.name}]\n${x.text}`).join("\n\n");
    const kept = used.reduce((a, x) => a + x.text.length, 0);
    return { text, images, total, dropped: Math.max(0, total - kept), textFiles: used.length, names: used.map((x) => x.name), hasGarbled: SOURCE_FILES.some((f) => f.status === "ready" && f.garbled) };
  }
  async function ensureImageOcr(log) {
    for (const it of SOURCE_FILES) {
      if (it.kind !== "image" || it.status !== "ready" || it.ocrTried || getOcrMode() === "off") continue;
      try { await ocrImageItem(it, log); }
      catch (e) { log(`⚠️ OCR fail (${it.name}): ${e.message}`); it.note = "⚠️ OCR fail"; }
      SRC_UI.refresh();
    }
  }

  /* ---- 2-Tier Provider Ordering + Live Researcher AI ---- */
  const modelTier = (p) => {
    if (p.tier === 1 || p.tier === 2) return p.tier;
    const m = String(p.model || "");
    if (/flash-lite|\b8b\b|\b7b\b|\b9b\b|\b20b\b|\bmini\b|\bnano\b|haiku/i.test(m)) return 2;
    if (/gemini-2\.5|gemini-3|\bpro\b|70b|72b|120b|deepseek|qwen.*(27b|32b|72b)|minimax/i.test(m)) return 1;
    return 2;
  };
  const isVisionProvider = (p) => {
    if (typeof p.vision === "boolean") return p.vision;
    return /gemini|gpt-4o|gpt-4\.1|gpt-5|claude|llava|vision|[-_/]vl\b|pixtral|llama-4|qwen.*vl|gemma-3/i.test(String(p.model || ""));
  };
  const isGeminiProvider = (p) => /generativelanguage\.googleapis\.com/i.test(String(p.url || ""));
  const isGroqGptOss = (p) => /api\.groq\.com/i.test(String(p.url || "")) && /gpt-oss/i.test(String(p.model || ""));

  function orderedProviders(excludeName = "") {
    const active = (VAULT.providers || []).filter((p) => p.enabled !== false && p.key && p.url && p.model);
    const t1 = active.filter((p) => modelTier(p) === 1);
    const t2 = active.filter((p) => modelTier(p) !== 1);
    const rot = (arr, cur) => arr.length ? arr.map((_, i) => arr[(cur + i) % arr.length]) : [];
    let list = [...rot(t1, CURSOR_T1), ...rot(t2, CURSOR_T2)];
    if (excludeName && list.length > 1) {
      list = [...list.filter((p) => p.name !== excludeName), ...list.filter((p) => p.name === excludeName)];
    }
    return list;
  }
  function advanceCursor(p) {
    const active = (VAULT.providers || []).filter((x) => x.enabled !== false && x.key && x.url && x.model);
    const arr = active.filter((x) => modelTier(x) === modelTier(p));
    const i = arr.findIndex((x) => x.name === p.name);
    if (i < 0) return;
    if (modelTier(p) === 1) CURSOR_T1 = (i + 1) % arr.length;
    else CURSOR_T2 = (i + 1) % arr.length;
  }

  async function fetchWithTimeout(url, opts, ms = 45000) {
    const ac = new AbortController();
    const tm = setTimeout(() => ac.abort(), ms);
    try { return await fetch(url, { ...opts, signal: ac.signal }); }
    finally { clearTimeout(tm); }
  }

  async function callTavilySearch(query, log) {
    const key = String(VAULT.tavilyKey || "").trim();
    if (!key) return null;
    log("🔎 Research -> Tavily Search...");
    const res = await fetchWithTimeout("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: key, query, search_depth: "basic", max_results: 6, include_answer: true })
    }, 30000);
    if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);
    const data = await res.json();
    const snippets = (data.results || []).map((r) => `- ${r.title}: ${String(r.content || "").slice(0, 420)}`).join("\n");
    const out = [data.answer ? `Overview: ${data.answer}` : "", snippets].filter(Boolean).join("\n").trim();
    return out ? out.slice(0, 4500) : null;
  }

  async function callGeminiNativeSearch(p, prompt) {
    const model = String(p.model || "gemini-2.5-flash").replace(/^models\//, "");
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await fetchWithTimeout(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": p.key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
        generationConfig: { temperature: 0.2 }
      })
    }, 45000);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const parts = data.candidates?.[0]?.content?.parts || [];
    const text = parts.map((x) => x.text || "").join("\n").trim();
    const srcs = (data.candidates?.[0]?.groundingMetadata?.groundingChunks || []).slice(0, 5).map((c) => c.web?.title).filter(Boolean);
    if (!text) throw new Error("Empty search output");
    return `${text}${srcs.length ? `\nSources consulted: ${srcs.join(", ")}` : ""}`.slice(0, 4500);
  }

  async function callGroqBrowserSearch(p, prompt) {
    const res = await fetchWithTimeout("https://api.groq.com/openai/v1/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${p.key}` },
      body: JSON.stringify({ model: p.model, input: prompt, tools: [{ type: "browser_search" }] })
    }, 45000);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    let text = String(data.output_text || "").trim();
    if (!text && Array.isArray(data.output)) {
      text = data.output.flatMap((o) => Array.isArray(o.content) ? o.content.map((c) => c.text || "") : []).join("\n").trim();
    }
    if (!text) throw new Error("Empty browser_search output");
    return text.slice(0, 4500);
  }

  async function runResearcherAI(sub, cname, cls, kind, isMs, setNum, log, chapMeta = null) {
    const metaDesc = isMs ? `full syllabus Model Set ${setNum}` : formatChapMeta(chapMeta, cname);
    const authorHint = (!isMs && chapMeta && chapMeta.by) ? ` ${chapMeta.by}` : "";
    const altHint = (!isMs && chapMeta && chapMeta.alt) ? ` ${chapMeta.alt}` : "";
    const query = `Bihar Board BSEB ${cls} ${sub} ${isMs ? "important model paper questions" : `${cname}${altHint}${authorHint}`} chapter summary author repeated exam topics`;
    const researchPrompt = `Search the web for Bihar Board (BSEB) ${cls} ${sub}, exact chapter: ${metaDesc}.
Compile a concise Exam Radar Brief (plain text, max 380 words) covering:
1. Exact verified chapter identity (for literature: author/poet name, genre, textbook name, birth/death ONLY if verified; for science/maths: strictly ONLY concepts belonging inside THIS chapter, NOT adjacent chapters).
2. Top repeated concepts, formulas, dates, reactions, or author/work facts asked often in BSEB ${cls} for THIS specific chapter.
3. Common MCQ distractor traps (e.g., SI vs CGS unit, sign flips, lookalike authors/dates, exceptions).
4. Top recurring 2-mark Short and 5-mark Long subjective question themes (for ${kind}).
Important: Stay strictly on THIS exact chapter. Do NOT treat a literature chapter title (like "Baatcheet") as a generic grammar/communication topic. Do NOT invent unverified exact exam years or publication dates.`;

    try {
      const tav = await callTavilySearch(query, log);
      if (tav) { log(`✅ Research ready via Tavily (${tav.length} chars)`); return tav; }
    } catch (e) { log(`Skip Tavily: ${e.message}`); }

    const active = orderedProviders();
    const gemList = active.filter(isGeminiProvider);
    const groqList = active.filter(isGroqGptOss);
    const pool = [...gemList, ...groqList];
    if (!pool.length) { log("ℹ️ Live search skipped (koi Gemini/Groq search key ya Tavily key nahi mili)."); return ""; }

    for (let i = 0; i < Math.min(pool.length, 4); i++) {
      const p = pool[(RESEARCH_CURSOR + i) % pool.length];
      try {
        log(`🔎 Research AI -> ${p.name} (${p.model})${isGeminiProvider(p) ? " [google_search]" : " [browser_search]"}...`);
        const brief = isGeminiProvider(p)
          ? await callGeminiNativeSearch(p, researchPrompt)
          : await callGroqBrowserSearch(p, researchPrompt);
        RESEARCH_CURSOR = (RESEARCH_CURSOR + i + 1) % pool.length;
        log(`✅ Live Exam Radar ready via ${p.name} (${brief.length} chars)`);
        return brief;
      } catch (e) {
        log(`Skip Search ${p.name}: ${e.name === "AbortError" ? "timeout" : e.message}`);
      }
    }
    log("ℹ️ Live search unavailable abhi — Step 2 seedhe BSEB Mind-Hack + source/NCERT se chalega.");
    return "";
  }

  async function callAIWithRotation(prompt, log, opts = {}) {
    const useSource = opts.useSource !== false && SOURCE_FILES.some((f) => f.status === "ready");
    const hasImages = useSource && SOURCE_FILES.some((f) => f.status === "ready" && f.kind === "image" && f.imageUrl);
    const bundleVision = useSource ? getSourceBundle(false) : null;
    let bundleText = null, warnedTrim = false;

    const list = orderedProviders(opts.excludeName || "");
    if (!list.length) throw new Error("Koi active AI key nahi mili. Key Vault tab mein keys save karein.");

    const sysMsg = opts.system || "You are a senior Bihar Board (BSEB) examiner & content architect. Output ONLY valid raw JSON with zero markdown, zero code fences, zero LaTeX commands, and zero prose.";
    const temp = typeof opts.temperature === "number" ? opts.temperature : 0.3;

    for (const p of list) {
      try {
        let userContent = prompt, tag = `[T${modelTier(p)}]`;
        if (useSource) {
          if (hasImages && isVisionProvider(p)) {
            const b = bundleVision;
            const textPart = `${prompt}${b.text ? `\n\nAlso ground in this source text (${b.names.join(", ")}):\n<<<SOURCE>>>\n${b.text}\n<<<END>>>` : ""}\n\nUse the attached PYQ/textbook image(s) carefully.`;
            userContent = [{ type: "text", text: textPart }, ...b.images.map((im) => ({ type: "image_url", image_url: { url: im.url } }))];
            tag += ` [+${b.images.length} img${b.textFiles ? ` +${b.textFiles} txt` : ""}]`;
            if (b.dropped && !warnedTrim) { log(`⚠️ Source text ${b.dropped.toLocaleString("en-IN")} chars trim hua.`); warnedTrim = true; }
          } else {
            if (hasImages && !bundleText) { await ensureImageOcr(log); bundleText = getSourceBundle(true); }
            const b = hasImages ? bundleText : bundleVision;
            if (!b || !b.text) { log(`Skip ${p.name}: image source hai par OCR text nahi.`); continue; }
            userContent = `${prompt}\n\nUploaded source material (${b.names.join(", ")}):\n<<<SOURCE>>>\n${b.text}\n<<<END>>>`;
            tag += ` [+${b.textFiles} src]`;
            if (b.dropped && !warnedTrim) { log(`⚠️ Source text ${b.dropped.toLocaleString("en-IN")} chars trim hua.`); warnedTrim = true; }
          }
        }

        log(`AI Call ${tag} -> ${p.name} (${p.model})...`);
        const res = await fetchWithTimeout(p.url, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${p.key}` },
          body: JSON.stringify({
            model: p.model,
            temperature: temp,
            messages: [
              { role: "system", content: sysMsg },
              { role: "user", content: userContent }
            ]
          })
        }, 120000);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        let text = data.choices?.[0]?.message?.content;
        if (Array.isArray(text)) text = text.map((x) => (typeof x === "string" ? x : x?.text || "")).join("");
        const parsed = extractJson(text);
        advanceCursor(p);
        return { data: parsed, providerName: p.name };
      } catch (err) {
        log(`Skip ${p.name}: ${err.name === "AbortError" ? "timeout" : err.message}`);
      }
    }
    throw new Error("Saare configured AI providers fail ho gaye (rate limit / CORS / vision / invalid key).");
  }

  /* ---- Language & Path Helpers ---- */
  function langLabelFor(sub, medCode) {
    if (sub === "hindi") return "Hindi (Devanagari script — standard BSEB Hindi terminology)";
    if (sub === "english") return "English (clear BSEB English exam phrasing)";
    if (sub === "sanskrit") return "Sanskrit / Hindi (Devanagari script)";
    if (sub === "maithili") return "Maithili (Devanagari script — standard Bihar Board Maithili terminology)";
    return medCode === "hi"
      ? "Hindi (Devanagari script — standard BSEB Hindi medium terminology)"
      : "English (standard BSEB/NCERT English medium terminology)";
  }
  const classNameFor = (s) => s.startsWith("c12") ? "Class 12" : s.startsWith("c11") ? "Class 11" : s === "c10" ? "Class 10" : s === "c9" ? "Class 9" : "Class 8";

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
    const fname = LANG_SUBS.has(sub) ? `${sub}_set${setNum}.json` : `${sub}_set${setNum}_${medCode}.json`;
    if (sub === "hindi" || sub === "english") {
      if (streamKey.startsWith("c12_")) return `packs/c12/common/model_sets/${fname}`;
      if (streamKey.startsWith("c11_")) return `packs/c11/common/model_sets/${fname}`;
    }
    return `packs/${streamKey.replace(/_/g, "/")}/model_sets/${fname}`;
  }
  function sharedModelSetSubjPath(streamKey, sub, setNum, medCode) {
    const fname = LANG_SUBS.has(sub) ? `${sub}_set${setNum}_subj.json` : `${sub}_set${setNum}_subj_${medCode}.json`;
    if (sub === "hindi" || sub === "english") {
      if (streamKey.startsWith("c12_")) return `packs/c12/common/model_sets_subj/${fname}`;
      if (streamKey.startsWith("c11_")) return `packs/c11/common/model_sets_subj/${fname}`;
    }
    return `packs/${streamKey.replace(/_/g, "/")}/model_sets_subj/${fname}`;
  }

  /* ---- Prompt Builders: Hybrid Mind-Hack / Pure PYQ / Topper Notes / Auditor ---- */
  function buildGenerationPrompt(cfg) {
    const { kind, count, medCode, sub, cname, chapMeta, streamHint, setNum, genMode, researchBrief, avoidList, shortN, longN } = cfg;
    const lang = langLabelFor(sub, medCode);
    const cls = classNameFor(streamHint);
    const isMsScope = (kind === "model_set" || kind === "model_set_subj");
    const chapInfo = isMsScope ? "" : formatChapMeta(chapMeta, cname);
    const scopeTxt = isMsScope
      ? `full-syllabus BSEB ${cls} Model Set ${setNum} for subject ${sub} (spread evenly across core chapters/grammar)`
      : `BSEB ${cls} subject ${sub}, exact chapter: ${chapInfo}`;
    const boundaryLock = isMsScope ? "" : `
STRICT CHAPTER IDENTITY & BOUNDARY LOCK:
- Cover ONLY content that strictly belongs to ${chapInfo}.
- Do NOT pull topics from neighboring/other chapters (e.g., for Class 12 Biology "Reproduction in Organisms", cover lifespan, asexual modes, vegetative propagation, phases, pre/post-fertilisation events — DO NOT include Human Reproduction topics like spermatogenesis, oogenesis, FSH/LH, ovulation, or placenta).
- For literature chapters (Hindi/English/Maithili/Sanskrit), NEVER treat the chapter title as a generic communication/grammar topic — write strictly about the actual textbook lesson, its verified author/poet listed above, characters, theme, and vidha/genre.
- If a date/publication year is uncertain, OMIT it rather than guessing (never write "2022" for an old textbook lesson!).`;

    const radarBlock = researchBrief
      ? `\n\nLIVE EXAM RADAR BRIEF (topics/traps frequently seen in BSEB — verify every answer yourself using NCERT/board rules):\n${researchBrief}\n`
      : "";
    const avoidBlock = (avoidList && avoidList.length)
      ? `\n\nDO NOT REPEAT OR PARAPHRASE THESE ALREADY-SAVED QUESTIONS/STEMS:\n${avoidList.map((x, i) => `${i + 1}. ${x}`).join("\n")}\n`
      : "";
    const noLatexRule = "Use CLEAN plain Unicode only (e.g., ε₀, π, θ, λ, Δ, Ω, ×, ÷, →, ², ³, √, °, ±, ≤, ≥). ZERO LaTeX (\\frac, \\vec, $...$), ZERO Markdown (###, **, ```), ZERO HTML tags.";

    if (kind === "notes") {
      const fbDef = factBoxDefaultsFor(sub);
      return `Create TOPPER-LEVEL Bihar Board (BSEB) revision notes in ${lang} for ${scopeTxt}.
${noLatexRule}${boundaryLock}
Return ONLY ONE valid JSON object with EXACTLY this schema:
{
  "summary": "60-second revision overview in 3-4 crisp, simple exam lines.",
  "highYield": ["Short crisp exam fact #1", "Short crisp exam fact #2", "... (6 to 10 points)"],
  "factBox": {
    "title": "${fbDef.title}",
    "headers": ${JSON.stringify(fbDef.headers)},
    "rows": [["...", "..."], ["...", "..."]]
  },
  "comparisons": [
    {
      "title": "Important Antar Batayein (2-Mark/5-Mark Favourite)",
      "colA": "Concept A",
      "colB": "Concept B",
      "rows": [["Point strictly about Concept A", "Matching point strictly about Concept B"], ["A point 2", "B point 2"], ["A point 3", "B point 3"]]
    }
  ],
  "mnemonics": [
    {"label": "Yaad rakhne ki trick", "trick": "Easy accurate Hindi/Hinglish memory clue (NO fake mismatched acronym!)"}
  ],
  "traps": ["Common exam mistake #1 students make (sign/unit/author/spelling trap)", "Common exam mistake #2"]
}
CRITICAL QUALITY RULES:
1. "comparisons.rows" MUST have EXACTLY 2 strings per row: [value for colA, value for colB]. NEVER put a 3-column row like ["Basis", "A value", "B value"] — if you want to mention the basis, write it inside cell 1 like "Parents: One parent" | "Parents: Two parents".
2. "mnemonics": If you create an acronym, EVERY SINGLE letter MUST match the exact starting letter of each item in order. If not exact, write a simple story/phrase memory trick instead — never invent a broken acronym.
3. Zero filler paragraphs. Every point must directly match THIS chapter in BSEB ${cls} and help score marks.
4. Double-check any author name, genre, birth/death year, formula, or division count — never invent uncertain numbers.${radarBlock}`;
    }

    if (kind === "subj" || kind === "model_set_subj") {
      const sCount = shortN || Math.max(1, Math.round(count * 0.6));
      const lCount = longN || Math.max(1, count - sCount);
      const modeLine = genMode === "pyq_extract"
        ? "STRICT PURE PYQ EXTRACTION: Extract ONLY real subjective questions present in the attached source paper. Do NOT invent new questions."
        : `Generate ${sCount} Short Answer (2 marks) and ${lCount} Long Answer (5 marks) BSEB-examiner-level questions following Bihar Board full-marks checking blueprints.`;
      return `${modeLine}
Target: ${scopeTxt}. Language: ${lang}.
${noLatexRule}${boundaryLock}
Return ONLY a JSON array:
[{"marks":2,"tag":"VVI / High-Yield","question":"...","answer":"Direct definition/rule + 1 formula/example (30-50 words). Key scoring words highlighted in quotes/caps.","steps":[{"title":"Step 1: Paribhasha / Niyam","text":"..."},{"title":"Step 2: Sutra / Udaharan","text":"..."}]}]
Full-Marks Rules:
- Marks must be exact integer 2 or 5.
- 2-Mark answers: crisp 30-50 words, direct answer + 1 formula/example/author fact.
- 5-Mark answers: 100-120 words, short intro + 3 to 4 numbered step headings + diagram/formula guidance + final 1-line "Exam Tip".
- Zero textbook bloat, zero copyrighted guide phrasing — write 100% original student-friendly answers.${radarBlock}${avoidBlock}`;
    }

    // MCQ & MODEL_SET
    const isModelSet = kind === "model_set";
    const defaultLbl = isModelSet ? "HIGH YIELD" : "CHAPTER MCQ";
    if (genMode === "pyq_extract") {
      return `STRICT PURE PYQ EXTRACTOR — Target: ${scopeTxt}. Language: ${lang}.
${noLatexRule}
Extract questions and 4 options FAITHFULLY from the uploaded source material. Do NOT invent unrelated extra questions. If the source paper visibly prints a real exam year (2022–2026), set label to "BSEB PYQ 20XX"; otherwise set label to "${defaultLbl}". Double-check every answer key yourself — correct any wrong tick mark found in the source!
Return ONLY a JSON array:
[["Exact clean question?", ["OptA","OptB","OptC","OptD"], 0, "Subtopic/Chapter", "${defaultLbl}", "Short conceptual hint without revealing the answer text or option letter"]]
Rules: 4 distinct realistic options; answer index integer 0-3 (0=A,1=B,2=C,3=D).${avoidBlock}`;
    }

    if (genMode === "hybrid") {
      const genN = count <= 25 ? Math.min(32, Math.ceil(count * 1.25)) : count;
      return `You are a BSEB Question-Setter Analyst. Target: ${scopeTxt}. Language: ${lang}.
${boundaryLock}
Generate EXACTLY ${genN} high-hit-rate, 100% copyright-safe ORIGINAL Bihar Board style MCQs using this 3-Bucket Exam Blueprint:
- ~40% PYQ-TWIN (start hint with "🎯 PYQ-TWIN • "): take recurring BSEB concepts and rewrite them in crisp, original 1-line exam wording.
- ~35% OPTION-FLIP (start hint with "🔁 OPTION-FLIP • "): test sibling facts, lookalike authors/dates, related formulas/units, and common wrong-option concepts around core topics.
- ~25% NCERT CORE TRAPS (start hint with "📘 NCERT CORE • "): exact SI units, dimensions, exceptions, reactions, grammar rules, bold textbook lines, or simple 1-step numericals.
${noLatexRule}
STRICT RULES:
1. Direct crisp BSEB-style 1-line stems (NO lengthy CBSE/UPSC case-study paragraphs).
2. 4 distinct, realistic, confusing distractors (units/signs/similar names). Avoid "All of the above" / "None of these" spam (max 1 in 10 questions).
3. Answer index integer 0, 1, 2, or 3. Verify mathematically/factually before outputting!
4. Label MUST be strictly "${defaultLbl}" — NEVER invent unverified PYQ years!
5. Hint must NEVER contain the exact correct answer text or letter (A/B/C/D).
Return ONLY a JSON array:
[["Question?", ["OptA","OptB","OptC","OptD"], 0, "Topic/Subtopic", "${defaultLbl}", "🎯 PYQ-TWIN • Short conceptual clue without spoiling answer"]]${radarBlock}${avoidBlock}`;
    }

    // Direct/legacy fast mode
    return `Generate ${count} unique BSEB ${cls} exam-oriented MCQs in ${lang} for ${scopeTxt}.
${noLatexRule}${boundaryLock}
Return ONLY a JSON array:
[["Question?", ["OptA","OptB","OptC","OptD"], 0, "Topic/Subtopic", "${defaultLbl}", "Short conceptual hint without revealing answer text or letter"]]
Rules: 4 distinct options, integer answer 0-3, label strictly "${defaultLbl}" (never invent PYQ years).${radarBlock}${avoidBlock}`;
  }

  function buildAuditPrompt(kind, items, sub, cname, cls, medCode, chapMeta = null) {
    const lang = langLabelFor(sub, medCode);
    const chapInfo = chapMeta ? formatChapMeta(chapMeta, cname) : `"${cname}"`;
    if (kind === "notes") {
      return `You are a strict Bihar Board Chief Examiner & Fact-Checker. Audit and FIX these ${cls} ${sub} revision notes for exact chapter: ${chapInfo}, in ${lang}.
CHECK & FIX EVERY SINGLE ITEM:
1. CHAPTER BOUNDARY: DELETE any fact/row/point from a different chapter (e.g., remove Human Reproduction content like spermatogenesis/FSH/LH/placenta from "Reproduction in Organisms"; rewrite completely if a literature chapter like "Baatcheet" was treated as generic dialogue writing!).
2. AUTHOR / DATE / SCIENCE FACTS: Match exact author/poet/genre from chapter metadata above. Remove wrong/guessed publication years (like "2022" for classic lessons). Fix any wrong biological/physics/chemistry counts or formulas.
3. COMPARISONS TABLE ALIGNMENT: Verify EVERY row in "comparisons.rows" has EXACTLY 2 strings: [point about colA, matching point about colB]. Fix any shifted 3-column rows so NO fact appears under the wrong heading!
4. MNEMONIC CHECK: Verify EVERY letter of any acronym matches the exact first letter of each listed item in order; if it does NOT match, replace it with a simple accurate memory clue.
5. CLEAN OUTPUT: Zero LaTeX/Markdown/HTML tags; clean Unicode only; keep JSON schema exact and crisp.
Return ONLY the corrected JSON object.\nINPUT:\n${JSON.stringify(items)}`;
    }
    if (kind === "subj" || kind === "model_set_subj") {
      return `You are a strict Bihar Board Chief Examiner. Audit these ${cls} ${sub} subjective items in ${lang}.
1. Fix any factual/formula/spelling errors.
2. Drop any vague, duplicate, or off-syllabus question.
3. Ensure 2-mark answers stay concise (30-50 words) and 5-mark answers have crisp numbered steps.
4. Ensure clean Unicode only (no LaTeX, Markdown, HTML).
Return ONLY the verified JSON array.\nINPUT:\n${JSON.stringify(items)}`;
    }
    return `You are a strict Bihar Board Chief Examiner & Fact-Checker. Audit these ${cls} ${sub} MCQs in ${lang}.
For each MCQ:
1. Solve it independently and FIX the answer index (0-3) if wrong.
2. Drop any ambiguous question (with 2 right options or 0 right options), duplicate question, or CBSE-style lengthy fluff.
3. Keep 4 distinct realistic options and clean Unicode (zero LaTeX/Markdown/HTML).
4. Ensure hint does NOT reveal the correct answer text or option letter (keep any radar emoji prefix like "🎯 PYQ-TWIN • ").
5. Do NOT invent PYQ years in the label field.
Return ONLY the verified JSON array in exact format [["q", ["A","B","C","D"], ansIndex, "topic", "label", "hint"]].\nINPUT:\n${JSON.stringify(items)}`;
  }

  function catalogFallback(streamKey) {
    if (typeof window.SV2_GET_MASTER_CATALOG === "function") {
      return JSON.parse(JSON.stringify(window.SV2_GET_MASTER_CATALOG(streamKey)));
    }
    return null;
  }

  /* ---- UI ---- */
  function renderUI() {
    document.getElementById("sv2-factory-modal")?.remove();
    const wrap = document.createElement("div");
    wrap.id = "sv2-factory-modal";
    wrap.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(10,15,30,.92);display:flex;justify-content:center;align-items:flex-start;overflow:auto;padding:10px;font-family:system-ui,sans-serif;color:#e2e8f0;";
    wrap.innerHTML = `
      <div style="width:100%;max-width:690px;background:#0f172a;border:1px solid #334155;border-radius:14px;padding:14px;box-shadow:0 20px 50px rgba(0,0,0,.55);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <strong style="font-size:15px;color:#facc15;">🤖 Shiksha Vikas AI Factory v2.3</strong>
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
            ⚡ <b>v2.3 Hybrid Engine ON:</b> Live Researcher AI → BSEB 3-Bucket Setter → Examiner Audit → Fuzzy Dedupe + Unicode Topper Notes + Zero-Token 3-Stream Sync!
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
              <option value="model_set_subj">✍️ Tab 3B: Subjective Model Sets (2M+5M)</option>
              <option value="notes">📒 Topper Revision Notes (6 Cards)</option>
            </select>
            <button id="sv2f-load-ch" style="padding:8px;border:0;border-radius:8px;background:#0ea5e9;color:#0f172a;font-weight:800;font-size:12px;">🔄 Load Fresh Chapters</button>
          </div>

          <!-- Quality / Research Pipeline Controls -->
          <div style="border:1px solid #334155;border-radius:8px;padding:7px 8px;background:#020617;margin-bottom:8px;">
            <select id="sv2f-gen-mode" style="width:100%;padding:6px 8px;border-radius:6px;background:#1e293b;color:#fde68a;border:1px solid #475569;font-size:11px;font-weight:700;margin-bottom:6px;">
              <option value="hybrid">🔥 BSEB Mind-Hack Hybrid (PYQ-Twin + Option-Flip + NCERT Core)</option>
              <option value="pyq_extract">📄 Pure PYQ Extractor (Sirf uploaded paper se exact sawal)</option>
              <option value="direct">⚡ Fast Direct Mode (No buffer / legacy)</option>
            </select>
            <div style="display:flex;flex-wrap:wrap;gap:12px;font-size:11px;color:#cbd5e1;">
              <label style="cursor:pointer;"><input type="checkbox" id="sv2f-research" checked> 🔎 Live Researcher AI (Google/Groq Search)</label>
              <label style="cursor:pointer;"><input type="checkbox" id="sv2f-audit" checked> 🛡️ AI Examiner Audit Pass (Cross-verify)</label>
            </div>
          </div>

          <!-- Chapter Picker -->
          <div id="sv2f-ch-wrap">
            <input id="sv2f-search" placeholder="🔍 Search chapter / subject (e.g. physics, maithili, hindi)..." style="width:100%;box-sizing:border-box;padding:8px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;margin-bottom:6px;font-size:12px;">
            <div id="sv2f-chapters" style="max-height:165px;overflow:auto;border:1px solid #334155;border-radius:8px;padding:6px;background:#020617;margin-bottom:8px;font-size:12px;">Pehle "Load Fresh Chapters" dabaiye.</div>
          </div>

          <!-- Model Set Picker -->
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
              <div style="font-size:11px;color:#94a3b8;margin-bottom:2px;">Count (15–25 best):</div>
              <input id="sv2f-count" type="number" value="15" min="1" max="100" style="width:100%;box-sizing:border-box;padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;font-size:12px;">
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

          <!-- Multi-file Source Upload + Preview -->
          <div style="border:1px dashed #475569;border-radius:8px;padding:8px;background:#020617;margin-bottom:10px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
              <span style="font-size:11px;font-weight:700;color:#38bdf8;">📎 Source Files — multiple (NCERT PDF / PYQ Photos / TXT / JSON)</span>
              <button id="sv2f-src-clear" style="background:#334155;color:#fff;border:0;border-radius:6px;padding:2px 8px;font-size:11px;cursor:pointer;">Clear all</button>
            </div>
            <div style="display:grid;grid-template-columns:1fr;gap:6px;">
              <input id="sv2f-src-file" type="file" multiple accept=".pdf,.txt,.md,.json,.csv,image/*" style="font-size:11px;color:#cbd5e1;background:#1e293b;padding:5px;border-radius:6px;border:1px solid #334155;">
              <input id="sv2f-src-pages" placeholder="PDF pages e.g. 2-20, 26-44, 50-68, 74-90" style="padding:5px 8px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#fff;font-size:11px;">
              <select id="sv2f-ocr-mode" style="padding:5px 8px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#fff;font-size:11px;">
                <option value="auto">🔍 OCR Auto (scan / KrutiDev / kam text hone par)</option>
                <option value="force">🔍 OCR Force (sab pages)</option>
                <option value="off">⛔ OCR Off</option>
              </select>
            </div>
            <div id="sv2f-src-chips" style="display:flex;flex-direction:column;gap:4px;margin-top:6px;"></div>
            <div id="sv2f-src-status" style="font-size:11px;color:#94a3b8;margin-top:4px;">No source file attached (AI Researcher + BSEB Mind-Hack se generate karega).</div>
            <div id="sv2f-src-warn" style="display:none;font-size:11px;color:#fca5a5;background:#450a0a;border:1px solid #991b1b;border-radius:6px;padding:4px 6px;margin-top:4px;"></div>
            <details id="sv2f-src-preview-wrap" style="display:none;margin-top:6px;">
              <summary style="cursor:pointer;font-size:11px;color:#93c5fd;font-weight:700;">👁️ Extracted Source Text Preview (Generate se pehle check karein)</summary>
              <pre id="sv2f-src-preview" style="margin-top:4px;max-height:110px;overflow:auto;background:#0f172a;border:1px solid #334155;border-radius:6px;padding:6px;font-size:10px;white-space:pre-wrap;color:#e2e8f0;"></pre>
            </details>
          </div>

          <button id="sv2f-run" style="width:100%;padding:11px;border:0;border-radius:10px;background:#22c55e;color:#052e16;font-weight:800;font-size:14px;cursor:pointer;">🚀 Research, Generate, Audit & Push Live</button>
          <pre id="sv2f-log" style="margin-top:8px;background:#020617;border:1px solid #334155;border-radius:8px;padding:8px;font-size:11px;max-height:190px;overflow:auto;white-space:pre-wrap;">Ready (v2.3 Hybrid Engine — Chapter/Author Lock + Table Auto-Repair).</pre>
        </div>

        <!-- PANE 2: KEY VAULT -->
        <div id="sv2f-pane-vault" style="display:none;">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
            <input id="sv2v-owner" placeholder="GitHub Owner" style="padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;">
            <input id="sv2v-repo" placeholder="Repo Name" style="padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;">
          </div>
          <input id="sv2v-token" type="password" placeholder="GitHub Fine-grained Token (Contents: Read & Write)" style="width:100%;box-sizing:border-box;padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;margin-bottom:8px;">
          <input id="sv2v-tavily" type="password" placeholder="Optional: Tavily Search API Key (1000 free/mo — blank chhod sakte hain)" style="width:100%;box-sizing:border-box;padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;margin-bottom:8px;">
          <div style="font-size:12px;color:#94a3b8;margin-bottom:4px;">AI Providers JSON (optional "tier": 1 ya 2 set kar sakte hain; 1 = heavy models):</div>
          <textarea id="sv2v-providers" rows="10" style="width:100%;box-sizing:border-box;padding:8px;border-radius:8px;background:#020617;color:#a7f3d0;border:1px solid #334155;font-family:monospace;font-size:11px;margin-bottom:8px;"></textarea>
          <button id="sv2v-save" style="width:100%;padding:10px;border:0;border-radius:10px;background:#facc15;color:#1e293b;font-weight:800;cursor:pointer;">💾 Save Vault to Firestore</button>
        </div>

        <!-- PANE 3: FULL 8-12 SYLLABUS SYNC -->
        <div id="sv2f-pane-syl" style="display:none;">
          <div style="background:#1e293b;border:1px solid #334155;border-radius:10px;padding:10px;font-size:12px;margin-bottom:10px;line-height:1.5;">
            <b>📚 Complete BSEB Class 8th–12th All-Streams Syllabus Sync</b><br>
            Is button se GitHub ke <code>catalog/</code> folder mein sabhi <b>9 streams</b> (including <b>Maithili</b> in c8, c9, c10, c11_arts, c12_arts) aur <code>root_index.json</code> safe-merge ho jayenge.<br><br>
            ✅ Pehle se bane saare packs aur unke counts bilkul safe rahenge!
          </div>
          <button id="sv2s-sync-all" style="width:100%;padding:12px;border:0;border-radius:10px;background:#f59e0b;color:#0f172a;font-weight:800;font-size:13px;cursor:pointer;">🚀 Sync All 9 Class 8–12 Catalogs to GitHub (1 Commit)</button>
          <pre id="sv2s-log" style="margin-top:8px;background:#020617;border:1px solid #334155;border-radius:8px;padding:8px;font-size:11px;max-height:200px;overflow:auto;white-space:pre-wrap;">Ready to sync.</pre>
        </div>
      </div>`;
    document.body.appendChild(wrap);

    const logEl = document.getElementById("sv2f-log");
    const log = (m) => { logEl.textContent += "\n" + m; logEl.scrollTop = logEl.scrollHeight; };

    document.getElementById("sv2f-close").onclick = () => { releaseOcr(); wrap.remove(); };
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
    document.getElementById("sv2v-tavily").value = VAULT.tavilyKey || "";
    document.getElementById("sv2v-providers").value = JSON.stringify(VAULT.providers || DEFAULT_PROVIDERS, null, 2);

    document.getElementById("sv2v-save").onclick = async () => {
      try {
        const providers = JSON.parse(document.getElementById("sv2v-providers").value);
        VAULT = {
          ghOwner: document.getElementById("sv2v-owner").value.trim(),
          ghRepo: document.getElementById("sv2v-repo").value.trim(),
          ghBranch: "main",
          ghToken: document.getElementById("sv2v-token").value.trim(),
          tavilyKey: document.getElementById("sv2v-tavily").value.trim(),
          providers
        };
        await saveVault(VAULT);
        alert("Vault Firestore mein safe save ho gaya!");
        switchTab("gen");
      } catch (e) { alert("JSON ya Save error: " + e.message); }
    };

    function syncKindUI() {
      const k = document.getElementById("sv2f-kind").value;
      const isMs = k === "model_set" || k === "model_set_subj";
      const isNotes = k === "notes";
      document.getElementById("sv2f-ch-wrap").style.display = isMs ? "none" : "block";
      document.getElementById("sv2f-ms-wrap").style.display = isMs ? "block" : "none";
      document.getElementById("sv2f-count").disabled = isNotes;
      document.getElementById("sv2f-gen-mode").disabled = isNotes;
      if (isMs) populateModelSetSubjects();
    }
    document.getElementById("sv2f-kind").onchange = syncKindUI;

    function populateModelSetSubjects() {
      const selectedStreams = [...document.querySelectorAll(".sv2f-st:checked")].map((x) => x.value);
      const st = selectedStreams[0] || "c12_science";
      const cat = CATALOG_CACHE[st] || catalogFallback(st);
      const sel = document.getElementById("sv2f-ms-sub");
      const subs = (cat && (cat.subjects || cat.subs)) || [["hindi","🇮🇳","हिंदी"],["english","🇬🇧","English"],["physics","⚛️","Physics"],["chemistry","⚗️","Chemistry"],["biology","🧬","Biology"],["maths","📐","Maths"]];
      sel.innerHTML = subs.map((s) => {
        const id = Array.isArray(s) ? s[0] : (s.id || s.key);
        const ico = Array.isArray(s) ? s[1] : (s.icon || "📘");
        const nm = Array.isArray(s) ? s[2] : (s.name || id);
        return `<option value="${escHtml(id)}">${escHtml(ico)} ${escHtml(nm)} (${escHtml(id)})</option>`;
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
          <input type="checkbox" class="sv2f-ch" value="${escHtml(c.id)}">
          <b>${escHtml(c.id)}</b> — ${escHtml(c.name || c.title)} <span style="color:#38bdf8;font-size:11px;">(${escHtml(badge)})</span>
        </label>`;
      }).join("") || "Koi chapter match nahi hua.";
      populateModelSetSubjects();
    }
    document.getElementById("sv2f-search").oninput = (e) => drawChapterList(e.target.value);

    const srcStatus = document.getElementById("sv2f-src-status");
    const srcWarn = document.getElementById("sv2f-src-warn");
    const srcPrevWrap = document.getElementById("sv2f-src-preview-wrap");
    const srcPrev = document.getElementById("sv2f-src-preview");
    const srcFileIn = document.getElementById("sv2f-src-file");
    const srcPagesIn = document.getElementById("sv2f-src-pages");
    const srcOcrSel = document.getElementById("sv2f-ocr-mode");
    const chipsEl = document.getElementById("sv2f-src-chips");
    const NO_SRC = "No source file attached (AI Researcher + BSEB Mind-Hack se generate karega).";

    function renderChips() {
      chipsEl.innerHTML = SOURCE_FILES.map((it) => {
        const ico = it.kind === "pdf" ? "📄" : it.kind === "image" ? "🖼️" : "📝";
        const col = it.status === "ready" ? (it.garbled ? "#fca5a5" : "#86efac") : it.status === "error" || it.status === "empty" ? "#fca5a5" : "#fde68a";
        const pg = it.kind === "pdf"
          ? `<input data-pg="${it.id}" value="${escHtml(it.pages)}" placeholder="pages" style="width:72px;padding:2px 4px;border-radius:4px;border:1px solid #334155;background:#0f172a;color:#fff;font-size:10px;">`
          : "";
        return `<div style="display:flex;align-items:center;gap:6px;background:#1e293b;border-radius:6px;padding:4px 6px;font-size:11px;">
          <span>${ico}</span>
          <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escHtml(it.name)}">${escHtml(it.name)}<br><span style="color:${col};font-size:10px;">${escHtml(it.note || it.status)}</span></span>
          ${pg}
          <button data-rm="${it.id}" style="background:#7f1d1d;color:#fff;border:0;border-radius:4px;padding:2px 7px;cursor:pointer;">✕</button>
        </div>`;
      }).join("");
    }
    function renderStatus() {
      if (!SOURCE_FILES.length) {
        srcStatus.textContent = NO_SRC;
        srcWarn.style.display = "none";
        srcPrevWrap.style.display = "none";
        return;
      }
      const ready = SOURCE_FILES.filter((f) => f.status === "ready");
      const busy = SOURCE_FILES.some((f) => f.status === "pending" || f.status === "reading");
      const chars = ready.reduce((a, f) => a + (f.kind === "image" ? 0 : f.chars), 0);
      const imgs = ready.filter((f) => f.kind === "image").length;
      const bad = SOURCE_FILES.filter((f) => f.status === "error" || f.status === "empty").length;
      const garbled = ready.some((f) => f.garbled);
      srcStatus.textContent = `${busy ? "⏳ " : "✅ "}${SOURCE_FILES.length} file(s) • ${ready.length} ready • ${chars.toLocaleString("en-IN")} chars text • ${imgs} image(s)${bad ? ` • ⚠️ ${bad} problem` : ""}`;
      if (garbled) {
        srcWarn.style.display = "block";
        srcWarn.textContent = "⚠️ Non-Unicode KrutiDev font detected! Text garbled hai — OCR Force chunein ya clear photo/screenshot upload karein.";
      } else {
        srcWarn.style.display = "none";
      }
      const sampleText = ready.filter((f) => f.text).map((f) => `[${f.name}]\n${f.text.slice(0, 600)}`).join("\n\n").slice(0, 1500);
      if (sampleText) {
        srcPrevWrap.style.display = "block";
        srcPrev.textContent = sampleText + (chars > 1500 ? "\n…(truncated preview)" : "");
      } else {
        srcPrevWrap.style.display = "none";
      }
    }
    SRC_UI.refresh = () => { renderChips(); renderStatus(); };

    function addSourceFiles(files) {
      for (const f of files) {
        if (SOURCE_FILES.length >= MAX_FILES) { alert(`Max ${MAX_FILES} files hi jod sakte hain.`); break; }
        if (SOURCE_FILES.some((x) => x.name === f.name && x.file.size === f.size && x.file.lastModified === f.lastModified)) continue;
        SOURCE_FILES.push({ id: ++ITEM_SEQ, file: f, name: f.name || "file", kind: detectKind(f), pages: "", status: "pending", text: "", imageUrl: "", chars: 0, note: "queued", ocrTried: false, garbled: false });
      }
      SRC_UI.refresh(); queueSources(log);
    }
    const requeue = (pred) => {
      SOURCE_FILES.filter(pred).forEach((it) => { it.status = "pending"; it.note = "re-reading..."; });
      SRC_UI.refresh(); queueSources(log);
    };
    srcFileIn.onchange = () => { const files = [...(srcFileIn.files || [])]; srcFileIn.value = ""; addSourceFiles(files); };
    srcPagesIn.onchange = () => requeue((it) => it.kind === "pdf" && !it.pages);
    srcOcrSel.onchange = () => requeue((it) => it.kind === "pdf" || it.kind === "image");
    chipsEl.onclick = (e) => {
      const rm = e.target.closest("[data-rm]");
      if (!rm) return;
      SOURCE_FILES = SOURCE_FILES.filter((x) => String(x.id) !== rm.getAttribute("data-rm"));
      if (!SOURCE_FILES.length) releaseOcr();
      SRC_UI.refresh();
    };
    chipsEl.onchange = (e) => {
      const pg = e.target.closest("[data-pg]");
      if (!pg) return;
      const it = SOURCE_FILES.find((x) => String(x.id) === pg.getAttribute("data-pg"));
      if (!it) return;
      it.pages = pg.value.trim();
      requeue((x) => x === it);
    };
    document.getElementById("sv2f-src-clear").onclick = () => {
      SOURCE_FILES = []; srcFileIn.value = ""; releaseOcr(); SRC_UI.refresh();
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
          if (!remote) log(`ℹ️ ${s} GitHub par nahi mila — built-in syllabus loaded.`);
        }
        drawChapterList(document.getElementById("sv2f-search").value);
        log(`Loaded ${selected.join(", ")} successfully.`);
      } catch (e) { log("Error: " + e.message); }
    };

    /* ---- 1-CLICK FULL 8-12 SYLLABUS SYNC ---- */
    document.getElementById("sv2s-sync-all").onclick = async () => {
      if (!VAULT.ghToken) { alert("Pehle Key Vault tab mein GitHub Token save karein."); switchTab("vault"); return; }
      if (typeof window.SV2_GET_MASTER_CATALOG !== "function") return alert("index.html update hona chahiye (SV2_GET_MASTER_CATALOG missing).");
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
        for (const s of STREAMS) existingMap[s] = await ghReadJson(`catalog/${s}.json`, headSha);

        const sharedPointers = {};
        for (const grp of [C12_ALL, C11_ALL]) {
          for (const s of grp) {
            for (const ch of (existingMap[s]?.chapters || [])) {
              if (ch.sub === "hindi" || ch.sub === "english") {
                const prev = sharedPointers[ch.id] || {};
                if ((ch.mcqCount || 0) >= (prev.mcqCount || 0) && ch.mcqPack) { prev.mcqPack = ch.mcqPack; prev.mcqCount = ch.mcqCount; prev.mcqRev = ch.mcqRev || 1; }
                if ((ch.subjCount || 0) >= (prev.subjCount || 0) && ch.subjPack) { prev.subjPack = ch.subjPack; prev.subjCount = ch.subjCount; prev.subjRev = ch.subjRev || 1; }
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
            for (const k of keepKeys) if (old[k] !== undefined) ch[k] = old[k];
            if ((s.startsWith("c12_") || s.startsWith("c11_")) && (ch.sub === "hindi" || ch.sub === "english") && sharedPointers[ch.id]) {
              const sp = sharedPointers[ch.id];
              if (sp.mcqPack && !(ch.mcqCount > (sp.mcqCount || 0))) { ch.mcqPack = sp.mcqPack; ch.mcqCount = sp.mcqCount; ch.mcqRev = sp.mcqRev || 1; }
              if (sp.subjPack && !(ch.subjCount > (sp.subjCount || 0))) { ch.subjPack = sp.subjPack; ch.subjCount = sp.subjCount; ch.subjRev = sp.subjRev || 1; }
              if (sp.notesPack && !ch.notesPack) { ch.notesPack = sp.notesPack; ch.notesRev = sp.notesRev || 1; }
            }
            return ch;
          });
          if (existing?.modelSets) master.modelSets = existing.modelSets;
          if (existing?.modelSetsSubj) master.modelSetsSubj = existing.modelSetsSubj;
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
        const sha = await ghPushAtomic(filesToCommit, "AI Factory: Sync complete Class 8-12 all-stream syllabus catalogs");
        if (CTX.bump) await CTX.bump("Syllabus updated: Class 8-12 all streams ready");
        slog.textContent += `\n✅ SUCCESS! Commit: ${sha} | Total chapters: ${totalChaps}`;
      } catch (e) { slog.textContent += "\n❌ FAILED: " + e.message; }
      finally { btn.disabled = false; btn.textContent = "🚀 Sync All 9 Class 8–12 Catalogs to GitHub (1 Commit)"; }
    };

    /* ---- MAIN HYBRID RUNNER ---- */
    document.getElementById("sv2f-run").onclick = async () => {
      if (!VAULT.ghToken) { alert("Pehle Key Vault mein GitHub Token save karein."); switchTab("vault"); return; }
      const selectedStreams = [...document.querySelectorAll(".sv2f-st:checked")].map((x) => x.value);
      const kind = document.getElementById("sv2f-kind").value;
      let genMode = document.getElementById("sv2f-gen-mode").value;
      const useResearch = document.getElementById("sv2f-research").checked;
      const useAudit = document.getElementById("sv2f-audit").checked;
      const count = Math.max(1, Math.min(100, parseInt(document.getElementById("sv2f-count").value, 10) || 15));
      const medChoice = document.getElementById("sv2f-med").value;

      if (!selectedStreams.length) return alert("Kam se kam 1 stream select karein.");
      const isMsAny = kind === "model_set" || kind === "model_set_subj";
      const selectedCids = isMsAny ? [] : [...document.querySelectorAll(".sv2f-ch:checked")].map((x) => x.value);
      const msSub = isMsAny ? document.getElementById("sv2f-ms-sub").value : "";
      const msSet = isMsAny ? parseInt(document.getElementById("sv2f-ms-set").value, 10) : 1;

      if (!isMsAny && !selectedCids.length) return alert("Kam se kam 1 chapter tick karein.");
      if (isMsAny && !msSub) return alert("Model Set ke liye Subject select karein.");
      if (count > 30 && kind !== "notes") {
        if (!confirm(`Count ${count} kaafi bada hai — free tier models mein 15–25 ke batches sabse high quality dete hain. Phir bhi ${count} ek saath try karein?`)) return;
      }

      const btn = document.getElementById("sv2f-run");
      btn.disabled = true; btn.textContent = "⏳ Running v2.3 Hybrid Engine...";
      logEl.textContent = `Starting ${kind.toUpperCase()} [mode: ${genMode}]...`;

      try {
        await SRC_BUSY;
        const hasReadySource = SOURCE_FILES.some((f) => f.status === "ready");
        if (SOURCE_FILES.length) {
          const probe = getSourceBundle(true);
          if (!probe.text && !probe.images.length) {
            if (!confirm("Attached source files se usable text/image nahi mila. Bina source ke continue karein?")) {
              log("⛔ Cancel: source se text nahi mila."); return;
            }
          } else {
            if (probe.hasGarbled && !confirm("Warning: Source text mein KrutiDev garbled font mila hai. Phir bhi continue karein? (Cancel karke OCR Force / photo use karna behtar hoga.)")) {
              log("⛔ Cancel: KrutiDev text warning."); return;
            }
            log(`📎 Source: ${SOURCE_FILES.filter((f) => f.status === "ready").length} file(s), ${probe.total.toLocaleString("en-IN")} chars, ${probe.images.length} img(s)`);
          }
        }
        if (genMode === "pyq_extract" && !hasReadySource && kind !== "notes") {
          log("⚠️ Pure PYQ Extractor ke liye source file attached nahi hai — automatically BSEB Mind-Hack Hybrid mode use kar rahe hain.");
          genMode = "hybrid";
        }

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
        const existingCache = {};
        const readPackOnce = async (repoPath) => {
          if (filesToCommit[repoPath]) return { data: filesToCommit[repoPath], onPath: true };
          if (Object.prototype.hasOwnProperty.call(existingCache, repoPath)) return existingCache[repoPath];
          const data = await ghReadJson(repoPath, headSha);
          existingCache[repoPath] = { data, onPath: !!data };
          return existingCache[repoPath];
        };

        let totalAdded = 0, totalDups = 0, totalFuzzy = 0, totalSpam = 0, totalInvalid = 0, structural = 0;
        const touchCat = (skey) => {
          catalogs[skey].rev = (catalogs[skey].rev || 0) + 1;
          catalogs[skey].updatedAt = Date.now();
          filesToCommit[`catalog/${skey}.json`] = catalogs[skey];
        };
        const medListFor = (sub) => LANG_SUBS.has(sub) ? [sub === "english" ? "en" : "hi"] : (medChoice === "both" ? ["hi", "en"] : [medChoice]);

        async function runTwoStepPipeline({ sub, cname, chapMeta, streamHint, med, setNum, existingList }) {
          // 1. Live Researcher AI (skipped for pure PYQ extraction to stay strictly bound to uploaded paper)
          let researchBrief = "";
          if (useResearch && genMode !== "pyq_extract") {
            researchBrief = await runResearcherAI(sub, cname, classNameFor(streamHint), kind, isMsAny, setNum, log, chapMeta);
          }
          // 2. Anti-Repeat context from existing saved pack
          const avoidList = (Array.isArray(existingList) ? existingList : [])
            .slice(-40)
            .map((x) => Array.isArray(x) ? String(x[0] || "").slice(0, 110) : String(x?.question || "").slice(0, 110))
            .filter(Boolean);
          if (avoidList.length) log(`🧠 Anti-repeat context: ${avoidList.length} existing stems bheje ja rahe hain.`);

          // 3. Setter AI call
          const shortN = Math.max(1, Math.round(count * 0.6));
          const longN = Math.max(1, count - shortN);
          const prompt = buildGenerationPrompt({ kind, count, medCode: med, sub, cname, chapMeta, streamHint, setNum, genMode, researchBrief, avoidList, shortN, longN });
          const genRes = await callAIWithRotation(prompt, log, { temperature: kind === "notes" ? 0.25 : (genMode === "pyq_extract" ? 0.1 : 0.3) });
          let outData = genRes.data;

          // 4. Optional AI Examiner Audit Pass (uses a different provider when available)
          const canAudit = useAudit && (kind === "notes" || (Array.isArray(outData) && outData.length > 0 && outData.length <= 32));
          if (canAudit) {
            try {
              log(`🛡️ Examiner Audit Pass chal raha hai (preferring provider ≠ ${genRes.providerName})...`);
              const auditPrompt = buildAuditPrompt(kind, outData, sub, cname, classNameFor(streamHint), med, chapMeta);
              const audRes = await callAIWithRotation(auditPrompt, log, {
                useSource: genMode === "pyq_extract",
                excludeName: genRes.providerName,
                temperature: 0.15,
                system: "You are a strict Bihar Board Chief Examiner. Verify facts, fix errors, drop bad items, clean Unicode, output ONLY valid raw JSON."
              });
              if (kind === "notes" && audRes.data && typeof audRes.data === "object" && !Array.isArray(audRes.data)) {
                outData = audRes.data;
                log(`✅ Notes Audit pass complete via ${audRes.providerName}`);
              } else if (Array.isArray(audRes.data) && audRes.data.length > 0) {
                log(`✅ Audit pass complete via ${audRes.providerName}: ${outData.length} → ${audRes.data.length} verified items`);
                outData = audRes.data;
              } else {
                log("⚠️ Audit ne khali array diya — Setter output keep kiya.");
              }
            } catch (ae) {
              log(`⚠️ Audit skip (${ae.message}) — Setter output programmatic filter se check hoga.`);
            }
          }
          return outData;
        }

        const mergeMcqs = async (existing, aiData, cname, allowPyq, defaultLabel, addSetNum) => {
          const seenExact = new Set(await Promise.all(existing.filter((x) => Array.isArray(x) && x.length >= 2).map((x) => qHash(x[0], x[1]))));
          const fuzzyRecs = existing.filter((x) => Array.isArray(x) && x.length >= 3).map((x) => makeMcqRec(x[0], x[1], x[2]));
          const merged = [...existing];
          let addedHere = 0, spamCount = 0;
          const spamCap = genMode === "pyq_extract" ? 999 : Math.max(1, Math.floor(count * 0.12));
          const maxKeep = genMode === "pyq_extract" ? 999 : count;

          for (const raw of aiData) {
            if (addedHere >= maxKeep) break;
            const clean = validateMcq(raw, cname, { allowPyqLabel: allowPyq, defaultLabel });
            if (!clean) { totalInvalid++; continue; }
            if (clean[1].some((o) => ALL_NONE_RE.test(o))) {
              if (spamCount >= spamCap) { totalSpam++; continue; }
              spamCount++;
            }
            const h = await qHash(clean[0], clean[1]);
            if (seenExact.has(h)) { totalDups++; continue; }
            const rec = makeMcqRec(clean[0], clean[1], clean[2]);
            if (isFuzzyDupMcq(rec, fuzzyRecs)) { totalFuzzy++; continue; }
            seenExact.add(h); fuzzyRecs.push(rec);
            merged.push(addSetNum ? [...clean, addSetNum] : clean);
            totalAdded++; addedHere++;
          }
          return { merged, addedHere };
        };

        const mergeSubj = async (existing, aiData) => {
          const seenExact = new Set(await Promise.all(existing.filter((x) => x?.question || Array.isArray(x)).map((x) => subjHash(Array.isArray(x) ? x[2] : x.question))));
          const fuzzyRecs = existing.map((x) => {
            const q = Array.isArray(x) ? x[2] : (x?.question || "");
            return { tokens: stemTokens(q), bigrams: charBigrams(q) };
          }).filter((r) => r.tokens.size);
          const merged = [...existing];
          let addedHere = 0;
          for (const raw of aiData) {
            const clean = validateSubj(raw);
            if (!clean) { totalInvalid++; continue; }
            const h = await subjHash(clean.question);
            if (seenExact.has(h)) { totalDups++; continue; }
            const fz = isFuzzyDupSubj(clean.question, fuzzyRecs);
            if (fz === true) { totalFuzzy++; continue; }
            seenExact.add(h); fuzzyRecs.push(fz);
            merged.push(clean); totalAdded++; addedHere++;
          }
          return { merged, addedHere };
        };

        if (kind === "model_set_subj" || kind === "model_set") {
          const isSubjMs = kind === "model_set_subj";
          const streamSet = new Set(selectedStreams);
          for (const s of selectedStreams) { const sibs = sharedStreamsFor(s, msSub); if (sibs) sibs.forEach((x) => streamSet.add(x)); }
          const targetStreams = [...streamSet];
          for (const s of targetStreams) await loadCat(s);

          const isLang = LANG_SUBS.has(msSub);
          for (const med of medListFor(msSub)) {
            const byPath = {};
            for (const skey of targetStreams) {
              const p = isSubjMs ? sharedModelSetSubjPath(skey, msSub, msSet, med) : sharedModelSetPath(skey, msSub, msSet, med);
              (byPath[p] = byPath[p] || []).push(skey);
            }
            for (const [repoPath, streamGroup] of Object.entries(byPath)) {
              const { data: exRaw, onPath } = await readPackOnce(repoPath);
              const existing = Array.isArray(exRaw) ? exRaw : [];
              const aiData = await runTwoStepPipeline({ sub: msSub, cname: `Model Set ${msSet}`, streamHint: streamGroup[0], med, setNum: msSet, existingList: existing });
              if (!Array.isArray(aiData)) { log(`⚠️ AI returned non-array for ${msSub} Set ${msSet}`); continue; }

              const { merged, addedHere } = isSubjMs
                ? await mergeSubj(existing, aiData)
                : await mergeMcqs(existing, aiData, msSub, genMode === "pyq_extract", "HIGH YIELD", msSet);

              const slotKey = isLang ? String(msSet) : `${msSet}_${med}`;
              const catField = isSubjMs ? "modelSetsSubj" : "modelSets";
              const ptrOk = (skey) => { const sl = catalogs[skey]?.[catField]?.[msSub]?.[slotKey]; return !!sl && sl.pack === repoPath && sl.count === merged.length; };
              if (addedHere === 0 && (!merged.length || (onPath && streamGroup.every(ptrOk)))) {
                log(`ℹ️ ${msSub} Set ${msSet} [${med}] -> +0 (koi naya unique item nahi) — skip.`); continue;
              }
              if (addedHere > 0 || !onPath) filesToCommit[repoPath] = merged;
              if (addedHere === 0) structural++;
              for (const skey of streamGroup) {
                const cat = catalogs[skey]; if (!cat) continue;
                cat[catField] = cat[catField] || {};
                cat[catField][msSub] = cat[catField][msSub] || {};
                const prevRev = cat[catField][msSub][slotKey]?.rev || 0;
                cat[catField][msSub][slotKey] = { pack: repoPath, count: merged.length, rev: prevRev + 1, updatedAt: Date.now() };
                touchCat(skey);
              }
              log(`✔ ${isSubjMs ? "Subjective " : ""}Model Set ${msSub} Set ${msSet} [${med}] -> +${addedHere} (total ${merged.length}) synced to: ${streamGroup.join(", ")}`);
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
            for (const s of selectedStreams) { const sibs = sharedStreamsFor(s, sub); if (sibs) sibs.forEach((x) => streamSet.add(x)); }
            const targetStreams = [...streamSet];
            for (const s of targetStreams) await loadCat(s);
            if (targetStreams.length > selectedStreams.length) log(`⚡ Auto-syncing ${sub} (${cid}) across: ${targetStreams.join(", ")} (0 extra tokens!)`);

            for (const med of medListFor(sub)) {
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
                let { data: existing, onPath } = await readPackOnce(repoPath);
                if (!existing && kind !== "notes") {
                  for (const { ch } of entries) {
                    const legPath = isLang ? ch[kind + "Pack"] : (ch[`${kind}Pack_${med}`] || (med === "en" ? ch[kind + "Pack"] : null));
                    if (legPath && legPath !== repoPath) {
                      const lp = legPath.startsWith("packs/") ? legPath : `packs/${legPath}`;
                      const leg = await readPackOnce(lp);
                      if (leg.data) { existing = leg.data; break; }
                    }
                  }
                }
                const baseList = Array.isArray(existing) ? existing : [];
                const chapMeta = {
                  name: baseCh.name || baseCh.title || cid,
                  nameHi: baseCh.nameHi || "",
                  alt: baseCh.alt || "",
                  by: baseCh.by || "",
                  grp: baseCh.grp || "",
                  grpHi: baseCh.grpHi || ""
                };
                if (chapMeta.by || chapMeta.alt) {
                  log(`📌 Chapter Lock: ${formatChapMeta(chapMeta, cname)}`);
                }
                const aiData = await runTwoStepPipeline({ sub, cname, chapMeta, streamHint: entries[0].skey, med, setNum: 1, existingList: kind === "notes" ? [] : baseList });

                if (kind === "notes") {
                  const cleanNotes = sanitizeNotes(aiData, sub);
                  if (!cleanNotes) { log(`⚠️ ${cid} [Notes ${med}]: valid topper notes JSON nahi mila — skip.`); continue; }
                  filesToCommit[repoPath] = cleanNotes;
                  totalAdded++;
                  for (const { skey, ch } of entries) {
                    if (isLang) { ch.notesPack = repoPath; ch.notesRev = (ch.notesRev || 0) + 1; }
                    else {
                      ch[`notesPack_${med}`] = repoPath; ch[`notesRev_${med}`] = (ch[`notesRev_${med}`] || 0) + 1;
                      if (!ch.notesPack) { ch.notesPack = repoPath; ch.notesRev = ch[`notesRev_${med}`]; }
                    }
                    touchCat(skey);
                  }
                  log(`✔ ${cid} [Topper Notes ${med}] -> ${cleanNotes.sections.length} clean cards synced to: ${entries.map((e) => e.skey).join(", ")}`);
                } else if (!Array.isArray(aiData)) {
                  log(`⚠️ ${cid} [${kind} ${med}]: AI ne array nahi diya — skip.`);
                } else {
                  const isMcq = kind === "mcq";
                  const { merged, addedHere } = isMcq
                    ? await mergeMcqs(baseList, aiData, cname, genMode === "pyq_extract", "CHAPTER MCQ", 0)
                    : await mergeSubj(baseList, aiData);
                  const P = kind + "Pack", C = kind + "Count", R = kind + "Rev";
                  const ptrOk = ({ ch }) => (isLang ? ch[P] === repoPath && ch[C] === merged.length : ch[`${P}_${med}`] === repoPath && ch[`${C}_${med}`] === merged.length);
                  if (addedHere === 0 && (!merged.length || (onPath && entries.every(ptrOk)))) {
                    log(`ℹ️ ${cid} [${kind} ${med}] -> +0 (valid unique item nahi mila) — skip.`); continue;
                  }
                  if (addedHere > 0 || !onPath) filesToCommit[repoPath] = merged;
                  if (addedHere === 0) structural++;
                  for (const { skey, ch } of entries) {
                    if (isLang) { ch[P] = repoPath; ch[C] = merged.length; ch[R] = (ch[R] || 0) + 1; }
                    else {
                      ch[`${P}_${med}`] = repoPath; ch[`${C}_${med}`] = merged.length; ch[`${R}_${med}`] = (ch[`${R}_${med}`] || 0) + 1;
                      if (!ch[P]) { ch[P] = repoPath; ch[C] = merged.length; ch[R] = ch[`${R}_${med}`]; }
                    }
                    touchCat(skey);
                  }
                  log(`✔ ${cid} [${isMcq ? "MCQ" : "Subj"} ${med}] -> +${addedHere} (total ${merged.length}) synced to: ${entries.map((e) => e.skey).join(", ")}`);
                }
              }
            }
          }
        }

        log(`📊 Added: ${totalAdded} | Exact Dups: ${totalDups} | Fuzzy Dups: ${totalFuzzy} | All/None Spam Dropped: ${totalSpam} | Invalid Dropped: ${totalInvalid}`);
        if (!Object.keys(filesToCommit).length || (totalAdded === 0 && structural === 0)) {
          log("⚠️ Added = 0 — GitHub commit, version bump aur notification SKIP kiye.");
        } else {
          const msgTag = isMsAny ? `${msSub}_set${msSet}${kind === "model_set_subj" ? "_subj" : ""}` : selectedCids.join(",");
          log(`Pushing ${Object.keys(filesToCommit).length} file(s) in 1 atomic commit...`);
          const commitShort = await ghPushAtomic(filesToCommit, `AI Factory v2.3: ${msgTag} (${kind}/${genMode}) +${totalAdded}`);
          log(`✅ GitHub Live Commit: ${commitShort} | Added: ${totalAdded}`);
          if (totalAdded === 0) {
            log("ℹ️ Sirf catalog pointer fix hua — notification skip.");
          } else if (CTX.bump) {
            try {
              await CTX.bump(`New ${kind.toUpperCase()}: ${msgTag} (+${totalAdded} items)`);
              log("🔔 Auto-sync version bumped in Firestore!");
            } catch (be) { log("⚠️ Version bump skipped: " + be.message); }
          }
          CATALOG_CACHE = { ...CATALOG_CACHE, ...catalogs };
          if (!isMsAny) drawChapterList(document.getElementById("sv2f-search").value);
        }
      } catch (e) {
        log("❌ FAILED: " + e.message);
      } finally {
        await releaseOcr();
        btn.disabled = false; btn.textContent = "🚀 Research, Generate, Audit & Push Live";
      }
    };

    populateModelSetSubjects();
    syncKindUI();
  }

  window.openSV2Factory = async function (ctx) {
    if (!ctx?.auth?.currentUser) return alert("Pehle Admin UID se login karein.");
    CTX = ctx;
    try {
      VAULT = (await loadVault()) || { ghOwner: "sahilkumarray1435-cmd", ghRepo: "shiksha-vikas-v2", ghBranch: "main", ghToken: "", tavilyKey: "", providers: DEFAULT_PROVIDERS };
      renderUI();
    } catch (e) { alert("Vault access denied (Admin UID check karein): " + e.message); }
  };
})();
