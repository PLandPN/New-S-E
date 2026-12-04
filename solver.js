(() => {
  const HOST_ID = "qureo-auto-solver-host";
  const existing = document.getElementById(HOST_ID);
  if (existing) {
    existing.style.display = "block";
    existing.dispatchEvent(new CustomEvent("qs-expand"));
    return;
  }

  const CURRENT_SRC = document.currentScript?.src || "";
  const BASE_URL = CURRENT_SRC ? new URL("./", CURRENT_SRC).href : "";

  const ANSWER_FILES = {
    python: "answers_python.json",
    js: "answers_js.json",
    fin: "answers_fin.json"
  };

  const PROG_TRACKS = {
    python: { name: "بايثون", sectionId: 106, max: 25 },
    js: { name: "جافاسكريبت", sectionId: 5, max: 54 }
  };

  const state = {
    mode: "detecting",
    running: false,
    stopped: false,
    cache: {}
  };

  const delay = (ms) => new Promise((r) => setTimeout(r, ms));

  async function api(url, method = "GET", body = null, attempt = 0) {
    const opts = { method, credentials: "include", headers: {} };
    if (body !== null) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(url, opts);
    if ((res.status === 429 || res.status >= 500) && attempt < 2) {
      await delay(1500);
      return api(url, method, body, attempt + 1);
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch {}
    return { ok: res.ok, status: res.status, data };
  }

  async function loadAnswers(key) {
    if (state.cache[key]) return state.cache[key];
    if (!BASE_URL) throw new Error("يجب تشغيل الأداة عبر رابط الـ Bookmarklet لتحميل ملف الإجابات.");
    const url = `${BASE_URL}${ANSWER_FILES[key]}?v=${Date.now()}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`تعذّر تحميل ${ANSWER_FILES[key]} (كود ${res.status})`);
    const json = await res.json();
    state.cache[key] = json;
    return json;
  }

  const host = document.createElement("div");
  host.id = HOST_ID;
  host.style.cssText = "position:fixed;bottom:14px;left:14px;z-index:2147483647;font-family:system-ui,-apple-system,Segoe UI,Tahoma,sans-serif;";
  const shadow = host.attachShadow({ mode: "open" });

  shadow.innerHTML = `
    <style>
      * { box-sizing: border-box; font-family: inherit; }
      .panel {
        width: min(92vw, 360px);
        background: #12151c;
        color: #f1f5f9;
        border: 1px solid #2a3142;
        border-radius: 16px;
        box-shadow: 0 14px 40px rgba(0,0,0,0.55);
        direction: rtl;
        overflow: hidden;
      }
      .header {
        display: flex; align-items: center; justify-content: space-between;
        padding: 12px 14px; background: #1a1f2b; border-bottom: 1px solid #2a3142;
      }
      .title { font-size: 14px; font-weight: 700; display: flex; align-items: center; gap: 8px; }
      .dot { width: 9px; height: 9px; border-radius: 50%; background: #22c55e; }
      .dot.busy { background: #f59e0b; animation: pulse 1s infinite; }
      @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: .35; } }
      .h-btns { display: flex; gap: 6px; }
      .icon-btn {
        background: #262e3f; color: #cbd5e1; border: none; border-radius: 8px;
        width: 28px; height: 28px; cursor: pointer; font-size: 14px; line-height: 1;
      }
      .icon-btn:hover { background: #333e54; color: #fff; }
      .body { padding: 14px; display: flex; flex-direction: column; gap: 11px; }
      .row { display: flex; gap: 8px; align-items: center; }
      .field { display: flex; flex-direction: column; gap: 4px; flex: 1; }
      label { font-size: 11.5px; color: #94a3b8; }
      select {
        width: 100%; padding: 8px 10px; border-radius: 10px;
        border: 1px solid #2f384d; background: #0d1016; color: #f8fafc;
        font-size: 13px; outline: none; cursor: pointer;
      }
      select:focus { border-color: #3b82f6; }
      .actions { display: flex; gap: 8px; }
      button.primary, button.danger, button.secondary {
        flex: 1; padding: 10px; border: none; border-radius: 10px;
        font-size: 13.5px; font-weight: 700; cursor: pointer; transition: .15s;
      }
      button.primary { background: #2563eb; color: #fff; }
      button.primary:hover { background: #1d4ed8; }
      button.primary:disabled { opacity: .45; cursor: not-allowed; }
      button.danger { background: #dc2626; color: #fff; display: none; }
      button.secondary { background: #1f2937; color: #e2e8f0; border: 1px solid #334155; display: none; }
      .progress-wrap { display: flex; flex-direction: column; gap: 5px; }
      .progress-meta { display: flex; justify-content: space-between; font-size: 12px; color: #cbd5e1; }
      .bar-bg { width: 100%; height: 8px; background: #1f2533; border-radius: 99px; overflow: hidden; }
      .bar-fill { width: 0%; height: 100%; background: linear-gradient(90deg, #3b82f6, #22c55e); transition: width .25s; }
      .log {
        background: #0b0d12; border: 1px solid #222938; border-radius: 10px;
        padding: 8px 10px; height: 135px; overflow-y: auto;
        font-size: 11.5px; line-height: 1.65; color: #cbd5e1;
      }
      .log-line.ok { color: #4ade80; }
      .log-line.warn { color: #fbbf24; }
      .log-line.err { color: #f87171; }
      .log-line.info { color: #60a5fa; }
      .mini-fab {
        display: none; padding: 10px 14px; border-radius: 99px;
        background: #2563eb; color: #fff; border: 1px solid #60a5fa;
        font-size: 13px; font-weight: 700; cursor: pointer;
        box-shadow: 0 8px 24px rgba(37,99,235,0.45);
      }
      .hidden { display: none !important; }
    </style>

    <button class="mini-fab" id="fab">⚡ أداة الحل</button>

    <div class="panel" id="panel">
      <div class="header">
        <div class="title"><span class="dot" id="dot"></span> <span id="title-text">أداة الحل السريع</span></div>
        <div class="h-btns">
          <button class="icon-btn" id="btn-min" title="تصغير">—</button>
          <button class="icon-btn" id="btn-close" title="إغلاق">×</button>
        </div>
      </div>

      <div class="body">
        <div class="row">
          <div class="field">
            <label>المسار</label>
            <select id="track"></select>
          </div>
          <div class="field" style="max-width: 115px;">
            <label>السرعة</label>
            <select id="speed">
              <option value="120">سريعة</option>
              <option value="220" selected>متوازنة</option>
              <option value="400">آمنة (بطيء)</option>
            </select>
          </div>
        </div>

        <div class="row" id="range-row">
          <div class="field">
            <label id="lbl-from">من فصل</label>
            <select id="from-num"></select>
          </div>
          <div class="field">
            <label id="lbl-to">إلى فصل</label>
            <select id="to-num"></select>
          </div>
        </div>

        <div class="actions">
          <button class="primary" id="btn-start" disabled>جاري الكشف...</button>
          <button class="danger" id="btn-stop">■ إيقاف</button>
          <button class="secondary" id="btn-reload">↻ تحديث الصفحة</button>
        </div>

        <div class="progress-wrap">
          <div class="progress-meta">
            <span id="status-text">جاري التعرف على المنصة...</span>
            <span id="pct-text">0%</span>
          </div>
          <div class="bar-bg"><div class="bar-fill" id="bar"></div></div>
        </div>

        <div class="log" id="log"></div>
      </div>
    </div>
  `;

  document.body.appendChild(host);

  const $ = (id) => shadow.getElementById(id);
  const elTitle = $("title-text");
  const elTrack = $("track");
  const elSpeed = $("speed");
  const elRangeRow = $("range-row");
  const elLblFrom = $("lbl-from");
  const elLblTo = $("lbl-to");
  const elFrom = $("from-num");
  const elTo = $("to-num");
  const elStart = $("btn-start");
  const elStop = $("btn-stop");
  const elReload = $("btn-reload");
  const elStatus = $("status-text");
  const elPct = $("pct-text");
  const elBar = $("bar");
  const elLog = $("log");
  const elDot = $("dot");
  const elPanel = $("panel");
  const elFab = $("fab");

  function log(msg, type = "") {
    const line = document.createElement("div");
    line.className = `log-line ${type}`;
    line.textContent = msg;
    elLog.appendChild(line);
    elLog.scrollTop = elLog.scrollHeight;
  }

  function setProgress(done, total, text) {
    const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
    elBar.style.width = `${pct}%`;
    elPct.textContent = `${pct}%`;
    if (text) elStatus.textContent = text;
  }

  function fillSelect(sel, max, selectedVal) {
    sel.innerHTML = "";
    for (let i = 1; i <= max; i++) {
      const opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = String(i);
      if (i === selectedVal) opt.selected = true;
      sel.appendChild(opt);
    }
  }

  function syncRange() {
    const val = elTrack.value;
    if (state.mode === "fin") {
      elRangeRow.classList.remove("hidden");
      elLblFrom.textContent = "من وحدة";
      elLblTo.textContent = "إلى وحدة";
      fillSelect(elFrom, 6, 1);
      fillSelect(elTo, 6, 6);
      return;
    }
    elLblFrom.textContent = "من فصل";
    elLblTo.textContent = "إلى فصل";
    if (!val || val === "both") {
      elRangeRow.classList.add("hidden");
    } else {
      elRangeRow.classList.remove("hidden");
      const max = PROG_TRACKS[val].max;
      fillSelect(elFrom, max, 1);
      fillSelect(elTo, max, max);
    }
  }

  elTrack.addEventListener("change", syncRange);
  elFrom.addEventListener("change", () => {
    if (Number(elFrom.value) > Number(elTo.value)) elTo.value = elFrom.value;
  });
  elTo.addEventListener("change", () => {
    if (Number(elTo.value) < Number(elFrom.value)) elFrom.value = elTo.value;
  });

  $("btn-min").onclick = () => { elPanel.style.display = "none"; elFab.style.display = "block"; };
  elFab.onclick = () => { elFab.style.display = "none"; elPanel.style.display = "block"; };
  host.addEventListener("qs-expand", () => elFab.onclick());
  $("btn-close").onclick = () => {
    if (state.running && !confirm("الحل ما زال شغالاً، هل تريد إيقافه وإغلاق النافذة؟")) return;
    state.stopped = true;
    host.remove();
  };
  elReload.onclick = () => location.reload();
  elStop.onclick = () => {
    state.stopped = true;
    elStop.disabled = true;
    log("جاري الإيقاف...", "warn");
  };

  function checkStop() {
    if (state.stopped) throw new Error("STOPPED");
  }

  async function solveProgTrack(trackKey, fromSeq, toSeq, waitMs, stats, progressCtx) {
    const track = PROG_TRACKS[trackKey];
    log(`--- جاري تجهيز مسار ${track.name} ---`, "info");

    const answers = await loadAnswers(trackKey);
    const sec = await api(`/api/study/sections/${track.sectionId}`);
    if (!sec.ok || !Array.isArray(sec.data?.chapters)) {
      log(`تعذّر فتح مسار ${track.name} على هذه الجلسة (كود ${sec.status})`, "warn");
      return;
    }

    const chapters = sec.data.chapters
      .filter((c) => c.seq >= fromSeq && c.seq <= toSeq)
      .sort((a, b) => a.seq - b.seq);

    progressCtx.total += chapters.length;

    for (const ch of chapters) {
      checkStop();
      const isTest = ch.test_type === "test";
      setProgress(progressCtx.done, progressCtx.total, `${track.name}: فصل ${ch.seq} (${ch.name})`);

      const chInfo = await api(`/api/study/chapters/${ch.id}`);
      const lectures = (chInfo.data?.lectures || []).sort((a, b) => a.seq - b.seq);

      if (lectures.length > 0) {
        const doneRes = await api(`/api/study/students/chapters/${ch.id}/lectures`);
        const prog = Array.isArray(doneRes.data) ? doneRes.data : [];
        const doneIds = new Set(prog.filter((l) => l.completed_at).map((l) => l.lecture_id));
        const startedIds = new Set(prog.filter((l) => l.started_at).map((l) => l.lecture_id));

        for (const lec of lectures) {
          checkStop();
          if (doneIds.has(lec.id)) continue;
          if (!startedIds.has(lec.id)) {
            await api(`/api/study/students/lectures/${lec.id}`, "PUT");
            await delay(Math.max(100, Math.round(waitMs * 0.7)));
          }
          await api(`/api/study/students/lectures/${lec.id}/complete`, "PUT");
          await delay(waitMs);
        }
      }

      const resultUrl = `/api/study/students/chapters/${ch.id}/${isTest ? "test" : "review"}/result`;
      const prevRes = await api(resultUrl);
      const prevData = isTest ? (prevRes.data?.result || prevRes.data) : prevRes.data;
      const totalQ = ch.question_count || 0;

      if (prevRes.ok && prevData?.completed_at && prevData?.correct_count >= totalQ && totalQ > 0) {
        stats.skipped++;
        log(`↷ فصل ${ch.seq}: مكتمل مسبقاً (${prevData.correct_count}/${totalQ})`);
        progressCtx.done++;
        setProgress(progressCtx.done, progressCtx.total);
        continue;
      }

      const qRes = await api(`/api/study/chapters/${ch.id}/test`);
      if (!qRes.ok || !Array.isArray(qRes.data)) {
        stats.errors++;
        log(`✗ فصل ${ch.seq}: فشل جلب الأسئلة (${qRes.status})`, "err");
        progressCtx.done++;
        continue;
      }

      const startRes = await api(`/api/study/students/chapters/${ch.id}/test`, "PUT");
      if (!startRes.ok) {
        stats.errors++;
        log(`✗ فصل ${ch.seq}: فشل بدء الاختبار (${startRes.status})`, "err");
        progressCtx.done++;
        continue;
      }
      await delay(waitMs);

      const endpointType = isTest ? "test-questions" : "review-questions";
      const questions = qRes.data.sort((a, b) => a.question.seq - b.question.seq);

      for (const item of questions) {
        checkStop();
        const q = item.question;
        if (q.type === "choice") {
          const choiceId =
            answers.choices?.[q.id] ??
            item.choices?.find((c) => String(c.id).endsWith("1"))?.id ??
            item.choices?.[0]?.id;
          await api(`/api/study/students/${endpointType}/${q.id}/answer/choice`, "PUT", { choice_id: choiceId });
        } else {
          const code = answers.descriptions?.[q.id];
          if (code == null) {
            log(`! لا توجد إجابة للسؤال ${q.id}`, "warn");
            continue;
          }
          await api(`/api/study/students/${endpointType}/${q.id}/answer/description`, "PUT", { answer_code: code });
        }
        await delay(waitMs);
      }

      const finalRes = await api(resultUrl);
      const finalData = isTest ? (finalRes.data?.result || finalRes.data) : finalRes.data;
      stats.solved++;
      log(`✓ فصل ${ch.seq} (${ch.name}): ${finalData?.correct_count ?? "?"}/${totalQ} | 💎 ${finalData?.diamond ?? "?"}`, "ok");

      progressCtx.done++;
      setProgress(progressCtx.done, progressCtx.total);
      await delay(waitMs);
    }
  }

  async function openFinTest(id, isCompleted) {
    const hasQ = (r) => r.ok && Array.isArray(r.data?.data?.test_questions) && r.data.data.test_questions.length > 0;
    const first = isCompleted ? "retry" : "start";
    const second = isCompleted ? "start" : "retry";
    let res = await api(`/api/v1/tests/${id}/${first}`, "POST", {});
    if (hasQ(res)) return res;
    res = await api(`/api/v1/tests/${id}/${second}`, "POST", {});
    if (hasQ(res)) return res;
    await api(`/api/v1/tests/${id}/abandon`, "POST", {});
    await delay(180);
    res = await api(`/api/v1/tests/${id}/${first}`, "POST", {});
    if (hasQ(res)) return res;
    return await api(`/api/v1/tests/${id}/${second}`, "POST", {});
  }

  async function solveFinancial(fromUnit, toUnit, waitMs, stats, progressCtx) {
    log("--- جاري تحميل إجابات ومنهج الثقافة المالية ---", "info");
    const answers = await loadAnswers("fin");
    if (!answers?.chapters || !answers?.tests) {
      throw new Error("ملف answers_fin.json غير سليم.");
    }

    const cur = await api("/api/v1/subjects/7/curriculum");
    if (!cur.ok || !Array.isArray(cur.data?.data)) {
      throw new Error(`فشل جلب منهج الثقافة المالية (كود ${cur.status})`);
    }

    const units = cur.data.data
      .filter((u) => u.unit_order >= fromUnit && u.unit_order <= toUnit)
      .sort((a, b) => a.unit_order - b.unit_order);

    const queue = [];
    for (const u of units) {
      const sections = (u.sections || []).sort((a, b) => a.sort_order - b.sort_order);
      for (const sec of sections) {
        const items = (sec.items || []).sort((a, b) => a.item_order - b.item_order);
        for (const it of items) queue.push({ unit: u.unit_order, ...it });
      }
    }

    progressCtx.total = queue.length;

    for (const item of queue) {
      checkStop();
      setProgress(progressCtx.done, progressCtx.total, `وحدة ${item.unit}: ${item.title}`);

      const alreadyPerfect =
        item.item_type === "test"
          ? item.is_completed && item.test_result === "perfect"
          : item.is_completed;

      if (alreadyPerfect) {
        stats.skipped++;
        progressCtx.done++;
        setProgress(progressCtx.done, progressCtx.total);
        continue;
      }

      if (item.item_type === "chapter") {
        const bRes = await api(`/api/v1/chapters/${item.id}/blocks`);
        if (!bRes.ok) throw new Error(`فشل فتح درس ${item.id} (${bRes.status})`);

        const blocks = bRes.data?.data?.blocks || [];
        const cleared = new Set(bRes.data?.data?.chapter?.cleared_block_ids || []);
        const qBlocks = blocks.filter((b) => b.type === "question" && !cleared.has(b.id));

        for (const qb of qBlocks) {
          if (answers.chapters[String(qb.id)] == null) {
            throw new Error(`⛔ توقف آمن: لا توجد إجابة محفوظة لسؤال الدرس block_id=${qb.id}`);
          }
        }

        for (const qb of qBlocks) {
          checkStop();
          const optId = answers.chapters[String(qb.id)];
          const res = await api(`/api/v1/chapters/${item.id}/answer`, "POST", {
            block_id: qb.id,
            selected_option_id: optId,
            hint_used: 0
          });
          if (!res.ok || !res.data?.data?.is_correct) {
            throw new Error(`⛔ توقف آمن: السيرفر رفض إجابة block_id=${qb.id}`);
          }
          await delay(waitMs);
        }

        const comp = await api(`/api/v1/chapters/${item.id}/complete`, "POST", {});
        if (!comp.ok) throw new Error(`فشل إنهاء درس (${item.title}): ${comp.status}`);
        stats.solved++;
        log(`✓ درس: ${item.title} (${qBlocks.length} أسئلة)`, "ok");

      } else if (item.item_type === "review") {
        await api(`/api/v1/reviews/${item.id}/items`);
        await delay(Math.max(100, Math.round(waitMs * 0.6)));
        const comp = await api(`/api/v1/reviews/${item.id}/complete`, "POST", {});
        if (!comp.ok) throw new Error(`فشل إنهاء مراجعة (${item.title}): ${comp.status}`);
        stats.solved++;
        log(`✓ مراجعة: ${item.title}`, "ok");

      } else if (item.item_type === "test") {
        const start = await openFinTest(item.id, item.is_completed);
        if (!start.ok || !Array.isArray(start.data?.data?.test_questions)) {
          throw new Error(`فشل بدء اختبار (${item.title}): ${start.status}`);
        }

        const tqList = start.data.data.test_questions;
        for (const tq of tqList) {
          if (answers.tests[String(tq.question_id)] == null) {
            await api(`/api/v1/tests/${item.id}/abandon`, "POST", {});
            throw new Error(`⛔ توقف آمن: لا توجد إجابة لسؤال الاختبار question_id=${tq.question_id}`);
          }
        }

        const qWait = Math.max(90, Math.round(waitMs * 0.55));
        for (const tq of tqList) {
          checkStop();
          const optId = answers.tests[String(tq.question_id)];
          const ans = await api(`/api/v1/tests/${item.id}/questions/${tq.id}/answer`, "PUT", {
            selected_option_id: optId
          });
          if (!ans.ok) throw new Error(`فشل حفظ إجابة سؤال ${tq.id} (${ans.status})`);
          await delay(qWait);
        }

        const sub = await api(`/api/v1/tests/${item.id}/submit`, "POST", {});
        const score = sub.data?.data?.response?.total_score ?? "?";
        stats.solved++;
        log(`✓ اختبار: ${item.title} — ${score}%`, "ok");
      }

      progressCtx.done++;
      setProgress(progressCtx.done, progressCtx.total);
      await delay(waitMs);
    }
  }

  elStart.onclick = async () => {
    if (state.running || (state.mode === "prog" && !elTrack.value)) return;
    state.running = true;
    state.stopped = false;
    elLog.innerHTML = "";
    elStart.disabled = true;
    elStop.style.display = "block";
    elStop.disabled = false;
    elReload.style.display = "none";
    elTrack.disabled = true;
    elSpeed.disabled = true;
    elFrom.disabled = true;
    elTo.disabled = true;
    elDot.classList.add("busy");

    const waitMs = Number(elSpeed.value) || 220;
    const stats = { solved: 0, skipped: 0, errors: 0 };
    const progressCtx = { done: 0, total: 0 };

    try {
      if (state.mode === "fin") {
        let f = Math.min(6, Math.max(1, parseInt(elFrom.value, 10) || 1));
        let t = Math.min(6, Math.max(1, parseInt(elTo.value, 10) || 6));
        if (f > t) [f, t] = [t, f];
        await solveFinancial(f, t, waitMs, stats, progressCtx);
      } else {
        const selected = elTrack.value;
        if (selected === "both") {
          await solveProgTrack("python", 1, PROG_TRACKS.python.max, waitMs, stats, progressCtx);
          await solveProgTrack("js", 1, PROG_TRACKS.js.max, waitMs, stats, progressCtx);
        } else {
          const max = PROG_TRACKS[selected].max;
          let f = Math.min(max, Math.max(1, parseInt(elFrom.value, 10) || 1));
          let t = Math.min(max, Math.max(1, parseInt(elTo.value, 10) || max));
          if (f > t) [f, t] = [t, f];
          await solveProgTrack(selected, f, t, waitMs, stats, progressCtx);
        }
      }

      setProgress(1, 1, "اكتمل الحل بنجاح!");
      log(`=== انتهى! محلول: ${stats.solved} | متخطّى: ${stats.skipped} | أخطاء: ${stats.errors} ===`, "info");
      elReload.style.display = "block";
    } catch (err) {
      if (err.message === "STOPPED") {
        elStatus.textContent = "تم الإيقاف";
        log("تم إيقاف العملية.", "warn");
      } else {
        elStatus.textContent = "توقف";
        log(err.message, "err");
      }
      elReload.style.display = "block";
    } finally {
      state.running = false;
      elStart.disabled = false;
      elStop.style.display = "none";
      elTrack.disabled = false;
      elSpeed.disabled = false;
      elFrom.disabled = false;
      elTo.disabled = false;
      elDot.classList.remove("busy");
    }
  };

  (async () => {
    const finCheck = await api("/api/v1/subjects/7/units");
    if (finCheck.ok && finCheck.data?.success) {
      state.mode = "fin";
      elTitle.textContent = "أداة الحل — الثقافة المالية";
      elTrack.innerHTML = `<option value="fin">الثقافة المالية (6 وحدات)</option>`;
      log("تم اكتشاف موقع الثقافة المالية! اختر الوحدات واضغط (ابدأ الحل).", "info");
      syncRange();
      elStart.textContent = "▶ ابدأ الحل";
      elStart.disabled = false;
      elStatus.textContent = "جاهز للتشغيل";
      return;
    }

    state.mode = "prog";
    const [pyCheck, jsCheck] = await Promise.all([
      api(`/api/study/sections/${PROG_TRACKS.python.sectionId}`),
      api(`/api/study/sections/${PROG_TRACKS.js.sectionId}`)
    ]);

    const hasPy = pyCheck.ok && Array.isArray(pyCheck.data?.chapters) && pyCheck.data.chapters.length > 0;
    const hasJs = jsCheck.ok && Array.isArray(jsCheck.data?.chapters) && jsCheck.data.chapters.length > 0;

    if (!hasPy && !hasJs) {
      elTitle.textContent = "أداة الحل — ادخل للغة أولاً";
      elTrack.innerHTML = `<option value="">أنت في صفحة البوابة</option>`;
      elTrack.disabled = true;
      elRangeRow.classList.add("hidden");
      elStart.textContent = "ادخل لمسار أولاً";
      elStart.disabled = true;
      elStatus.textContent = "مطلوب الدخول للغة";
      log("⚠ لا يمكن الحل من صفحة اختيار اللغة (البوابة).", "warn");
      log("اضغط على كارت Python أو JavaScript أولاً، ثم شغّل الأداة من الداخل.", "info");
      return;
    }

    elTitle.textContent = "أداة الحل — البرمجة";
    let opts = "";
    if (hasPy) opts += `<option value="python">بايثون (25 فصل)</option>`;
    if (hasJs) opts += `<option value="js">جافاسكريبت (54 فصل)</option>`;
    if (hasPy && hasJs) opts += `<option value="both">الاتنين معاً (بايثون + JS)</option>`;
    elTrack.innerHTML = opts;

    if (hasPy && !hasJs) {
      log("تم اكتشاف مسار بايثون! اضغط (ابدأ الحل).", "info");
      log("لحَل جافاسكريبت: ارجع للبوابة وادخل كارت JavaScript ثم شغّل الأداة.", "warn");
    } else if (hasJs && !hasPy) {
      log("تم اكتشاف مسار جافاسكريبت! اضغط (ابدأ الحل).", "info");
      log("لحَل بايثون: ارجع للبوابة وادخل كارت Python ثم شغّل الأداة.", "warn");
    } else {
      elTrack.value = /\/900\d+/.test(location.pathname) ? "js" : "python";
      log("تم اكتشاف المسارين! اختر المسار واضغط (ابدأ الحل).", "info");
    }

    syncRange();
    elStart.textContent = "▶ ابدأ الحل";
    elStart.disabled = false;
    elStatus.textContent = "جاهز للتشغيل";
  })();
})();
