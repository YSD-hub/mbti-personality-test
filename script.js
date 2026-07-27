(function () {
  "use strict";

  const DATA = window.MBTIData;
  if (!DATA) throw new Error("MBTI data failed to load.");

  const KEYS = {
    test: "MBTI_TEST_STATE_V1",
    history: "MBTI_HISTORY_V1",
    theme: "MBTI_THEME_V1"
  };

  const DIMENSION_NAMES = {
    EI: "能量倾向",
    SN: "信息偏好",
    TF: "决策方式",
    JP: "生活方式"
  };

  const GROUP_NAMES = {
    NT: ["分析家", "Analysts"],
    NF: ["外交家", "Diplomats"],
    SJ: ["守护者", "Sentinels"],
    SP: ["探险家", "Explorers"]
  };

  const state = {
    answers: {},
    currentIndex: 0,
    result: null,
    questionTimer: null,
    radarFrame: null,
    ambientFrame: null,
    toastTimer: null
  };

  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));

  const Storage = {
    read(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return fallback;
        return JSON.parse(raw);
      } catch (error) {
        console.warn(`Unable to read ${key}:`, error);
        return fallback;
      }
    },
    write(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch (error) {
        console.warn(`Unable to save ${key}:`, error);
        showToast("设备存储空间不足，当前进度可能无法保存");
        return false;
      }
    },
    remove(key) {
      try { localStorage.removeItem(key); } catch (error) { console.warn(error); }
    },
    getTest() {
      const saved = this.read(KEYS.test, null);
      if (!saved || saved.version !== 1 || typeof saved.answers !== "object") return null;
      const cleanAnswers = {};
      DATA.questions.forEach((question) => {
        const value = saved.answers[question.id];
        if (question.choices.some((choice) => choice.value === value)) cleanAnswers[question.id] = value;
      });
      const currentIndex = Math.max(0, Math.min(DATA.questions.length - 1, Number(saved.currentIndex) || 0));
      return { version: 1, answers: cleanAnswers, currentIndex };
    },
    saveTest() {
      return this.write(KEYS.test, { version: 1, answers: state.answers, currentIndex: state.currentIndex, updatedAt: new Date().toISOString() });
    },
    getHistory() {
      const saved = this.read(KEYS.history, []);
      if (!Array.isArray(saved)) return [];
      return saved.filter((item) => item && item.id && DATA.personalities[item.type] && item.ratios && item.answers).slice(0, 20);
    },
    saveHistory(items) { return this.write(KEYS.history, items.slice(0, 20)); }
  };

  function escapeHTML(value) {
    return String(value).replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char]));
  }

  function formatDate(iso, withTime = true) {
    try {
      return new Intl.DateTimeFormat("zh-CN", {
        year: "numeric", month: "long", day: "numeric",
        ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {})
      }).format(new Date(iso));
    } catch (_) { return iso; }
  }

  function getTemperament(type) {
    return type.includes("N") ? (type.includes("T") ? "NT" : "NF") : (type.includes("J") ? "SJ" : "SP");
  }

  function showToast(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2800);
  }

  function applyTheme(theme) {
    const resolved = theme === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = resolved;
    $("meta[name='theme-color']").setAttribute("content", resolved === "dark" ? "#101413" : "#f5f6f2");
    $("#themeToggle").setAttribute("aria-label", resolved === "dark" ? "切换浅色模式" : "切换深色模式");
    if (state.result && location.hash === "#result") drawRadar(state.result, false);
  }

  function initTheme() {
    const saved = Storage.read(KEYS.theme, null);
    const preferred = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    applyTheme(saved === "dark" || saved === "light" ? saved : preferred);
  }

  const TestEngine = {
    start(fresh = false) {
      clearTimeout(state.questionTimer);
      const saved = fresh ? null : Storage.getTest();
      state.answers = saved ? saved.answers : {};
      state.currentIndex = saved ? saved.currentIndex : 0;
      if (fresh) Storage.remove(KEYS.test);
      Storage.saveTest();
      location.hash = "test";
    },

    renderQuestion(animate = false) {
      const question = DATA.questions[state.currentIndex];
      if (!question) return;
      const card = $("#questionCard");
      const render = () => {
        $("#questionCounter").textContent = `第 ${state.currentIndex + 1} / ${DATA.questions.length} 题`;
        const percent = Math.round(((state.currentIndex + 1) / DATA.questions.length) * 100);
        $("#progressPercent").textContent = `${percent}%`;
        $("#progressBar").style.width = `${percent}%`;
        $(".progress-track").setAttribute("aria-valuenow", String(state.currentIndex + 1));
        $("#questionDimension").textContent = DIMENSION_NAMES[question.dimension];
        $("#questionText").textContent = question.text;
        $("#choiceList").innerHTML = question.choices.map((choice, index) => {
          const selected = state.answers[question.id] === choice.value;
          return `<button class="choice-button${selected ? " is-selected" : ""}" type="button" data-choice="${choice.value}" aria-pressed="${selected}">
            <span class="choice-letter">${index === 0 ? "A" : "B"}</span>
            <span>${escapeHTML(choice.label)}</span>
            <svg class="icon choice-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>
          </button>`;
        }).join("");
        $("#previousQuestionButton").disabled = state.currentIndex === 0;
        if (animate) {
          card.classList.remove("is-leaving");
          card.classList.add("is-entering");
          setTimeout(() => card.classList.remove("is-entering"), 450);
        }
        $("#questionText").focus({ preventScroll: true });
      };
      if (animate) {
        card.classList.add("is-leaving");
        setTimeout(render, 180);
      } else render();
    },

    select(value) {
      clearTimeout(state.questionTimer);
      const question = DATA.questions[state.currentIndex];
      if (!question || !question.choices.some((choice) => choice.value === value)) return;
      state.answers[question.id] = value;
      Storage.saveTest();
      $$(".choice-button", $("#choiceList")).forEach((button) => {
        const selected = button.dataset.choice === value;
        button.classList.toggle("is-selected", selected);
        button.setAttribute("aria-pressed", String(selected));
      });
      state.questionTimer = setTimeout(() => {
        if (state.currentIndex < DATA.questions.length - 1) {
          state.currentIndex += 1;
          Storage.saveTest();
          this.renderQuestion(true);
        } else if (Object.keys(state.answers).length === DATA.questions.length) {
          this.complete();
        }
      }, 360);
    },

    previous() {
      clearTimeout(state.questionTimer);
      if (state.currentIndex > 0) {
        state.currentIndex -= 1;
        Storage.saveTest();
        this.renderQuestion(true);
      }
    },

    calculate(answers) {
      const counts = { E: 0, I: 0, S: 0, N: 0, T: 0, F: 0, J: 0, P: 0 };
      const tagCounts = {};
      const signals = [];
      DATA.questions.forEach((question) => {
        const answer = answers[question.id];
        if (!answer) return;
        counts[answer] += 1;
        question.tags.forEach((tag) => { tagCounts[tag] = (tagCounts[tag] || 0) + 1; });
        const selected = question.choices.find((choice) => choice.value === answer);
        if (selected) signals.push(selected.signal);
      });

      const ratios = {};
      const dimensions = DATA.dimensions.map((dimension) => {
        const leftScore = counts[dimension.left];
        const rightScore = counts[dimension.right];
        const total = leftScore + rightScore || 1;
        const leftPercent = Math.round((leftScore / total) * 100);
        const rightPercent = 100 - leftPercent;
        let winner;
        let tieBroken = false;
        if (leftScore === rightScore) {
          const core = DATA.questions.find((question) => question.dimension === dimension.key && question.core);
          winner = answers[core.id] || dimension.right;
          tieBroken = true;
        } else winner = leftScore > rightScore ? dimension.left : dimension.right;
        ratios[dimension.left] = leftPercent;
        ratios[dimension.right] = rightPercent;
        return { ...dimension, leftScore, rightScore, leftPercent, rightPercent, winner, tieBroken, strength: Math.max(leftPercent, rightPercent) };
      });
      const type = dimensions.map((dimension) => dimension.winner).join("");
      return { type, counts, ratios, dimensions, signals, tagCounts };
    },

    complete() {
      const calculation = this.calculate(state.answers);
      const result = {
        id: `mbti-${Date.now()}-${Math.random().toString(16).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
        ...calculation,
        answers: { ...state.answers }
      };
      const history = Storage.getHistory();
      history.unshift(result);
      Storage.saveHistory(history);
      Storage.remove(KEYS.test);
      state.result = result;
      state.answers = {};
      state.currentIndex = 0;
      location.hash = "result";
    }
  };

  async function aiReportGenerator(context) {
    // Replace this body with a secure backend call while keeping the same input/output contract.
    const { result, profile } = context;
    const sorted = [...result.dimensions].sort((a, b) => b.strength - a.strength);
    const strongest = sorted[0];
    const balanced = result.dimensions.filter((dimension) => Math.abs(dimension.leftPercent - dimension.rightPercent) <= 20);
    const topTags = Object.entries(result.tagCounts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([tag]) => tag);
    const strengthName = strongest.winner === strongest.left ? strongest.leftName : strongest.rightName;
    const balanceText = balanced.length
      ? `同时，你在${balanced.map((item) => `${item.leftName}/${item.rightName}`).join("、")}之间较为平衡，这让你能根据情境切换策略，而不是只依赖一种固定反应。`
      : "四个维度都呈现出较清晰的偏好，你通常能较快判断什么方式更符合自己。";
    const nuance = profile.type.includes("T") && result.ratios.F >= 40
      ? "虽然结果偏向理性判断，你的情感维度并不弱；在追求清晰结论之外，你仍会认真考虑关系质量。"
      : profile.type.includes("F") && result.ratios.T >= 40
        ? "虽然结果偏向价值与感受，你也保留了可观的分析倾向；关键时刻并不会只凭情绪行动。"
        : profile.type.includes("J") && result.ratios.P >= 40
          ? "你重视结构，但并非僵化执行者；计划更像稳定方向的工具，而不是限制变化的围栏。"
          : profile.type.includes("P") && result.ratios.J >= 40
            ? "你喜欢保留空间，同时也具备建立秩序的能力；当目标足够重要时，你能够进入稳定推进状态。"
            : `你的${strengthName}倾向最清晰，它很可能是你面对压力和复杂任务时最先调用的心理路径。`;
    await Promise.resolve();
    return {
      headline: `你呈现出 ${profile.type}「${profile.name}」的核心轮廓，但并不是模板化的 ${profile.type}。`,
      paragraphs: [nuance, balanceText, `从本次选择看，你尤其关注${topTags.join("、") || "思考与行动的一致性"}。更适合你的成长方式，不是改变人格，而是让优势在不同场景下拥有更多表达方式。`]
    };
  }

  const ReportEngine = {
    async render(result) {
      const profile = DATA.personalities[result.type];
      if (!profile) return;
      state.result = result;
      $("#resultDate").textContent = formatDate(result.createdAt);
      const temperament = getTemperament(result.type);
      $("#cardGroup").textContent = GROUP_NAMES[temperament][1].toUpperCase();
      $("#cardSymbol").textContent = result.type[0];
      $("#cardTitle").textContent = profile.title;
      $("#cardType").textContent = profile.type;
      $("#cardName").textContent = profile.name;
      $("#cardKeywords").innerHTML = profile.keywords.map((word) => `<span>${escapeHTML(word)}</span>`).join("");
      $("#personalityCard").style.setProperty("--card-color", profile.visual.color);
      $("#personalityCard").style.setProperty("--card-accent", profile.visual.accent);
      const balancedCount = result.dimensions.filter((dimension) => Math.abs(dimension.leftPercent - dimension.rightPercent) <= 20).length;
      $("#balanceBadge").textContent = balancedCount ? `${balancedCount} 个平衡维度` : "偏好清晰";

      this.renderDimensions(result);
      this.renderReport(profile);
      this.renderMatches(result.type);
      drawRadar(result, true);
      $("#aiReport").innerHTML = '<div class="loading-line"></div><div class="loading-line short"></div>';
      const ai = await aiReportGenerator({ result, profile });
      if (!state.result || state.result.id !== result.id) return;
      $("#aiReport").innerHTML = `<p><strong>${escapeHTML(ai.headline)}</strong></p>${ai.paragraphs.map((paragraph) => `<p>${escapeHTML(paragraph)}</p>`).join("")}`;
    },

    renderDimensions(result) {
      $("#dimensionList").innerHTML = result.dimensions.map((dimension) => {
        const leftDominant = dimension.winner === dimension.left;
        return `<div class="dimension-row">
          <div class="dimension-label${leftDominant ? " is-dominant" : ""}"><strong>${dimension.left}</strong><span>${dimension.leftName} ${dimension.leftPercent}%</span></div>
          <div class="spectrum" style="--ratio:${dimension.leftPercent}%"><i></i><span class="dimension-percent left">${dimension.leftPercent}%</span><span class="dimension-percent right">${dimension.rightPercent}%</span></div>
          <div class="dimension-label right${leftDominant ? "" : " is-dominant"}"><span>${dimension.rightName} ${dimension.rightPercent}%</span><strong>${dimension.right}</strong></div>
        </div>`;
      }).join("");
    },

    renderReport(profile) {
      const blocks = [
        ["人格简介", profile.description],
        ["核心优势", profile.strengths],
        ["潜在挑战", profile.challenges],
        ["思维模式", profile.thinking],
        ["工作方式", profile.work],
        ["社交关系", `${profile.social} ${profile.relationship}`],
        ["成长建议", profile.growth],
        ["适合领域", profile.careers]
      ];
      $("#reportGrid").innerHTML = blocks.map(([title, content], index) => `<article class="report-block">
        <span class="report-index">${String(index + 1).padStart(2, "0")}</span><h3>${title}</h3>
        ${Array.isArray(content) ? `<ul>${content.map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>` : `<p>${escapeHTML(content)}</p>`}
      </article>`).join("");
    },

    renderMatches(type) {
      const match = DATA.matches[type];
      const roles = [["最佳朋友", "friend"], ["默契伴侣", "partner"], ["高效合作", "work"]];
      $("#matchGrid").innerHTML = roles.map(([role, key]) => {
        const [matchType, score, reason] = match[key];
        const profile = DATA.personalities[matchType];
        return `<article class="match-card" style="--match-color:${profile.visual.color}">
          <span class="match-role">${role}</span><div class="match-pair"><strong>${type}</strong><span>×</span><strong>${matchType}</strong></div>
          <div class="match-score">${score}<small>%</small></div><p>${escapeHTML(reason)}</p>
        </article>`;
      }).join("");
    }
  };

  function drawRadar(result, animate = true) {
    cancelAnimationFrame(state.radarFrame);
    const canvas = $("#radarCanvas");
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const width = rect.width;
    const height = rect.height;
    const center = { x: width / 2, y: height / 2 + 12 };
    const radius = Math.min(width, height) * .34;
    const dark = document.documentElement.dataset.theme === "dark";
    const colors = { line: dark ? "rgba(242,244,239,.14)" : "rgba(23,26,26,.13)", text: dark ? "#d9ded9" : "#555d5b", fill: dark ? "rgba(100,200,184,.28)" : "rgba(8,127,115,.22)", accent: dark ? "#64c8b8" : "#087f73" };
    const values = result.dimensions.map((dimension) => Math.max(dimension.leftPercent, dimension.rightPercent) / 100);
    const labels = result.dimensions.map((dimension) => `${dimension.left}/${dimension.right} · ${dimension.winner} ${Math.max(dimension.leftPercent, dimension.rightPercent)}%`);
    const start = performance.now();
    const duration = animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 900 : 0;

    function point(index, value) {
      const angle = -Math.PI / 2 + index * (Math.PI * 2 / 4);
      return { x: center.x + Math.cos(angle) * radius * value, y: center.y + Math.sin(angle) * radius * value };
    }
    function frame(now) {
      const progress = duration ? Math.min(1, (now - start) / duration) : 1;
      const eased = 1 - Math.pow(1 - progress, 3);
      ctx.clearRect(0, 0, width, height);
      for (let level = 1; level <= 5; level += 1) {
        ctx.beginPath();
        for (let index = 0; index < 4; index += 1) {
          const p = point(index, level / 5);
          index ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
        }
        ctx.closePath(); ctx.strokeStyle = colors.line; ctx.lineWidth = 1; ctx.stroke();
      }
      for (let index = 0; index < 4; index += 1) {
        const p = point(index, 1);
        ctx.beginPath(); ctx.moveTo(center.x, center.y); ctx.lineTo(p.x, p.y); ctx.strokeStyle = colors.line; ctx.stroke();
        const labelPoint = point(index, 1.25);
        ctx.fillStyle = colors.text; ctx.font = "600 12px system-ui, sans-serif"; ctx.textAlign = index === 1 ? "left" : index === 3 ? "right" : "center"; ctx.textBaseline = index === 0 ? "bottom" : index === 2 ? "top" : "middle"; ctx.fillText(labels[index], labelPoint.x, labelPoint.y);
      }
      ctx.beginPath();
      values.forEach((value, index) => {
        const p = point(index, value * eased);
        index ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
      });
      ctx.closePath(); ctx.fillStyle = colors.fill; ctx.fill(); ctx.strokeStyle = colors.accent; ctx.lineWidth = 2.5; ctx.stroke();
      values.forEach((value, index) => {
        const p = point(index, value * eased); ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fillStyle = colors.accent; ctx.fill();
      });
      if (progress < 1) state.radarFrame = requestAnimationFrame(frame);
    }
    state.radarFrame = requestAnimationFrame(frame);
  }

  const ShareCard = {
    download(result) {
      const profile = DATA.personalities[result.type];
      const canvas = $("#shareCanvas");
      const ctx = canvas.getContext("2d");
      const w = canvas.width, h = canvas.height;
      const gradient = ctx.createLinearGradient(0, 0, w, h);
      gradient.addColorStop(0, profile.visual.color);
      gradient.addColorStop(.52, "#183535");
      gradient.addColorStop(1, "#161b24");
      ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h);
      const glow = ctx.createRadialGradient(850, 190, 10, 850, 190, 520);
      glow.addColorStop(0, profile.visual.accent + "cc"); glow.addColorStop(1, "transparent");
      ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 28; i += 1) {
        const angle = i * .78; const radius = 100 + i * 19;
        ctx.beginPath(); ctx.arc(820 + Math.cos(angle) * radius, 350 + Math.sin(angle) * radius * .5, 3 + i % 5, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${.08 + (i % 4) * .03})`; ctx.fill();
      }
      ctx.strokeStyle = "rgba(255,255,255,.28)"; ctx.lineWidth = 2; ctx.strokeRect(58, 58, w - 116, h - 116);
      ctx.fillStyle = "rgba(255,255,255,.72)"; ctx.font = "700 26px system-ui, sans-serif"; ctx.fillText("MIND ATLAS / PERSONALITY PORTRAIT", 96, 118);
      ctx.fillStyle = "rgba(255,255,255,.1)"; ctx.font = "800 620px system-ui, sans-serif"; ctx.fillText(result.type[0], 490, 660);
      ctx.fillStyle = "#fff"; ctx.font = "800 188px system-ui, sans-serif"; ctx.fillText(result.type, 90, 580);
      ctx.font = "700 62px system-ui, sans-serif"; ctx.fillText(profile.name, 98, 675);
      ctx.fillStyle = "rgba(255,255,255,.72)"; ctx.font = "600 31px system-ui, sans-serif"; ctx.fillText(profile.title.toUpperCase(), 100, 730);
      profile.keywords.forEach((word, index) => {
        const x = 100 + index * 190;
        ctx.fillStyle = "rgba(255,255,255,.1)"; ctx.fillRect(x, 790, 160, 55);
        ctx.fillStyle = "rgba(255,255,255,.88)"; ctx.font = "600 26px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillText(word, x + 80, 827); ctx.textAlign = "left";
      });
      const barY = 945;
      result.dimensions.forEach((dimension, index) => {
        const y = barY + index * 70;
        ctx.fillStyle = "rgba(255,255,255,.74)"; ctx.font = "700 25px system-ui, sans-serif"; ctx.fillText(dimension.left, 100, y); ctx.fillText(dimension.right, 925, y);
        ctx.fillStyle = "rgba(255,255,255,.16)"; ctx.fillRect(150, y - 18, 720, 10);
        ctx.fillStyle = profile.visual.accent; ctx.fillRect(150, y - 18, 720 * dimension.leftPercent / 100, 10);
        ctx.fillStyle = "rgba(255,255,255,.7)"; ctx.font = "500 20px system-ui, sans-serif"; ctx.fillText(`${dimension.leftPercent}%`, 150, y + 20); ctx.textAlign = "right"; ctx.fillText(`${dimension.rightPercent}%`, 870, y + 20); ctx.textAlign = "left";
      });
      ctx.fillStyle = "rgba(255,255,255,.56)"; ctx.font = "500 21px system-ui, sans-serif"; ctx.fillText("探索偏好，而非定义边界", 96, 1282);
      try {
        canvas.toBlob((blob) => {
          if (!blob) return showToast("图片生成失败，请稍后重试");
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a"); link.href = url; link.download = `MBTI-${result.type}-人格卡.png`; link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000); showToast("人格卡已生成");
        }, "image/png");
      } catch (error) { console.error(error); showToast("当前浏览器无法下载图片"); }
    }
  };

  const Library = {
    render(query = "") {
      const normalized = query.trim().toLowerCase();
      const grouped = { NT: [], NF: [], SJ: [], SP: [] };
      Object.values(DATA.personalities).forEach((profile) => {
        const haystack = [profile.type, profile.name, profile.title, ...profile.keywords].join(" ").toLowerCase();
        if (!normalized || haystack.includes(normalized)) grouped[getTemperament(profile.type)].push(profile);
      });
      const count = Object.values(grouped).reduce((sum, group) => sum + group.length, 0);
      $("#typeCount").textContent = `${count} 种人格`;
      $("#typeGroups").innerHTML = Object.entries(grouped).filter(([, profiles]) => profiles.length).map(([key, profiles]) => `<section>
        <div class="type-group-heading"><h2>${GROUP_NAMES[key][0]}</h2><span>${GROUP_NAMES[key][1]}</span></div>
        <div class="type-card-grid">${profiles.map((profile) => `<button class="type-card" type="button" data-type="${profile.type}" data-letter="${profile.type[0]}" style="--type-color:${profile.visual.color}">
          <span class="type-group-pill">${GROUP_NAMES[key][0]}</span><strong>${profile.type}</strong><h3>${profile.name}</h3><span>${profile.title} · ${profile.keywords.join(" / ")}</span>
        </button>`).join("")}</div>
      </section>`).join("") || '<div class="ranking-empty"><strong>没有找到匹配的人格</strong><p>尝试搜索类型字母、中文名称或关键词。</p></div>';
      this.renderRanking();
    },

    renderRanking() {
      const history = Storage.getHistory();
      if (!history.length) {
        $("#rankingContent").innerHTML = `<div class="ranking-empty"><span class="empty-icon"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3v18h18M7 16l4-5 4 3 5-7"/></svg></span><strong>还没有可统计的结果</strong><p>完成测试后，这里会显示当前设备的类型分布。</p><button class="primary-button" type="button" data-start-test>开始测试</button></div>`;
        return;
      }
      const counts = {};
      history.forEach((item) => { counts[item.type] = (counts[item.type] || 0) + 1; });
      const rows = Object.entries(counts).sort((a, b) => b[1] - a[1]);
      const max = rows[0][1];
      $("#rankingContent").innerHTML = `<div class="ranking-list">${rows.map(([type, count], index) => {
        const profile = DATA.personalities[type];
        return `<div class="ranking-row"><strong>${String(index + 1).padStart(2, "0")}</strong><strong>${type}</strong><div class="ranking-bar"><i style="--rank:${count / max * 100}%;--rank-color:${profile.visual.color}"></i></div><span>${count} 次</span></div>`;
      }).join("")}</div>`;
    },

    open(type) {
      const profile = DATA.personalities[type];
      if (!profile) return;
      $("#typeDialogContent").innerHTML = `<div class="dialog-hero" style="--dialog-color:${profile.visual.color}">
        <div class="dialog-keywords">${profile.keywords.map((word) => `<span>${word}</span>`).join("")}</div><strong>${profile.type}</strong><h2 id="dialogTitle">${profile.name}</h2><span>${profile.title}</span><p>${profile.description}</p>
      </div><div class="dialog-body"><div><h3>核心优势</h3><ul>${profile.strengths.map((item) => `<li>${item}</li>`).join("")}</ul></div><div><h3>潜在挑战</h3><ul>${profile.challenges.map((item) => `<li>${item}</li>`).join("")}</ul></div><div><h3>成长建议</h3><ul>${profile.growth.map((item) => `<li>${item}</li>`).join("")}</ul></div><div><h3>适合领域</h3><ul>${profile.careers.map((item) => `<li>${item}</li>`).join("")}</ul></div></div>`;
      const dialog = $("#typeDialog");
      if (typeof dialog.showModal === "function") dialog.showModal(); else dialog.setAttribute("open", "");
      document.body.classList.add("is-dialog-open");
    }
  };

  const History = {
    render() {
      const history = Storage.getHistory();
      $("#historyCount").textContent = `${history.length} 次记录`;
      $("#clearHistoryButton").classList.toggle("hidden", !history.length);
      if (!history.length) {
        $("#historyList").innerHTML = `<div class="history-empty"><span class="empty-icon"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span><strong>你的探索记录会出现在这里</strong><p>完成一次测试，开始观察不同阶段的自己。</p><button class="primary-button" type="button" data-start-test>开始测试</button></div>`;
        return;
      }
      $("#historyList").innerHTML = history.map((item) => {
        const profile = DATA.personalities[item.type];
        return `<article class="history-entry" style="--history-color:${profile.visual.color}"><div class="history-type">${item.type}</div><div><h2>${profile.name} <small>· ${profile.title}</small></h2><p>${formatDate(item.createdAt)}</p><div class="history-mini-ratios">${item.dimensions.map((dimension) => `<span>${dimension.winner} ${Math.max(dimension.leftPercent, dimension.rightPercent)}%</span>`).join("")}</div></div><div class="history-actions"><button class="secondary-button" type="button" data-view-result="${item.id}">查看报告</button><button class="secondary-button" type="button" data-delete-result="${item.id}">删除</button></div></article>`;
      }).join("");
    },
    view(id) {
      const found = Storage.getHistory().find((item) => item.id === id);
      if (!found) return showToast("这条记录已不存在");
      state.result = found; location.hash = "result";
    },
    remove(id) {
      const history = Storage.getHistory().filter((item) => item.id !== id);
      Storage.saveHistory(history); this.render(); Library.render($("#typeSearch").value); showToast("记录已删除");
    },
    clear() {
      if (!window.confirm("确定清空当前设备上的全部测试历史吗？此操作无法撤销。")) return;
      Storage.saveHistory([]); this.render(); Library.render($("#typeSearch").value); showToast("历史记录已清空");
    }
  };

  function updateHomeState() {
    const saved = Storage.getTest();
    $("#startButtonLabel").textContent = saved && Object.keys(saved.answers).length ? `继续测试 · ${Object.keys(saved.answers).length}/40` : "开始测试";
    $("#restartHomeButton").classList.toggle("hidden", !(saved && Object.keys(saved.answers).length));
  }

  const Router = {
    show() {
      let route = location.hash.replace("#", "") || "home";
      if (!["home", "test", "result", "types", "history"].includes(route)) route = "home";
      if (route === "test" && !Storage.getTest() && !Object.keys(state.answers).length) {
        route = "home"; history.replaceState(null, "", "#home");
      }
      if (route === "result" && !state.result) {
        const latest = Storage.getHistory()[0];
        if (latest) state.result = latest;
        else { route = "home"; history.replaceState(null, "", "#home"); showToast("完成测试后即可查看报告"); }
      }
      $$(".view").forEach((view) => view.classList.toggle("is-active", view.dataset.view === route));
      $$('[data-nav]').forEach((link) => link.classList.toggle("is-active", link.dataset.nav === route));
      document.body.dataset.route = route;
      window.scrollTo(0, 0);
      if (route === "home") updateHomeState();
      if (route === "test") {
        const saved = Storage.getTest();
        if (saved) { state.answers = saved.answers; state.currentIndex = saved.currentIndex; }
        TestEngine.renderQuestion(false);
      }
      if (route === "result") {
        ReportEngine.render(state.result);
        setTimeout(() => Effects.celebrate(), 350);
      }
      if (route === "types") Library.render($("#typeSearch").value);
      if (route === "history") History.render();
    }
  };

  const Effects = {
    ambient() {
      const canvas = $("#ambientCanvas");
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      let particles = [];
      function resize() {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = rect.width * dpr; canvas.height = rect.height * dpr;
        canvas.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
        particles = Array.from({ length: Math.max(12, Math.floor(rect.width / 70)) }, (_, index) => ({ x: Math.random() * rect.width, y: Math.random() * rect.height, r: 1 + Math.random() * 2.5, vx: (Math.random() - .5) * .12, vy: -.05 - Math.random() * .12, hue: [8, 42, 171, 210, 260][index % 5] }));
      }
      function draw() {
        const ctx = canvas.getContext("2d"); const rect = canvas.getBoundingClientRect(); ctx.clearRect(0, 0, rect.width, rect.height);
        particles.forEach((p) => { p.x += p.vx; p.y += p.vy; if (p.y < -10) p.y = rect.height + 10; if (p.x < -10) p.x = rect.width + 10; if (p.x > rect.width + 10) p.x = -10; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fillStyle = `hsla(${p.hue},65%,55%,.18)`; ctx.fill(); });
        if (!reduced) state.ambientFrame = requestAnimationFrame(draw);
      }
      resize(); draw(); window.addEventListener("resize", resize, { passive: true });
    },
    celebrate() {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || sessionStorage.getItem(`celebrated-${state.result.id}`)) return;
      sessionStorage.setItem(`celebrated-${state.result.id}`, "1");
      const canvas = $("#celebrationCanvas"); const ctx = canvas.getContext("2d"); const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const colors = ["#64c8b8", "#e96f66", "#eeb94e", "#4c81c6", "#765ad6"];
      const pieces = Array.from({ length: 90 }, (_, i) => ({ x: innerWidth * (.5 + (Math.random() - .5) * .2), y: innerHeight * .42, vx: (Math.random() - .5) * 12, vy: -4 - Math.random() * 8, g: .17 + Math.random() * .08, r: Math.random() * 6, s: 3 + Math.random() * 5, color: colors[i % colors.length], life: 1 }));
      const start = performance.now();
      function frame(now) {
        ctx.clearRect(0, 0, innerWidth, innerHeight); const elapsed = now - start;
        pieces.forEach((p) => { p.vy += p.g; p.x += p.vx; p.y += p.vy; p.r += .16; p.life = Math.max(0, 1 - elapsed / 2200); ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.globalAlpha = p.life; ctx.fillStyle = p.color; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore(); });
        if (elapsed < 2200) requestAnimationFrame(frame); else ctx.clearRect(0, 0, innerWidth, innerHeight);
      }
      requestAnimationFrame(frame);
    }
  };

  function bindEvents() {
    window.addEventListener("hashchange", () => Router.show());
    window.addEventListener("scroll", () => $(".site-header").classList.toggle("is-scrolled", window.scrollY > 8), { passive: true });
    window.addEventListener("resize", () => { if (state.result && location.hash === "#result") drawRadar(state.result, false); }, { passive: true });
    $("#themeToggle").addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      Storage.write(KEYS.theme, next); applyTheme(next);
    });
    $("#startTestButton").addEventListener("click", () => TestEngine.start(false));
    $("#restartHomeButton").addEventListener("click", () => { if (confirm("重新开始会清除当前未完成的答案，确定继续吗？")) TestEngine.start(true); });
    $("#exitTestButton").addEventListener("click", () => { Storage.saveTest(); location.hash = "home"; });
    $("#previousQuestionButton").addEventListener("click", () => TestEngine.previous());
    $("#choiceList").addEventListener("click", (event) => { const button = event.target.closest("[data-choice]"); if (button) TestEngine.select(button.dataset.choice); });
    $("#restartResultButton").addEventListener("click", () => { if (confirm("开始一轮新的测试吗？当前结果已保存在历史记录中。")) TestEngine.start(true); });
    $("#printReportButton").addEventListener("click", () => window.print());
    $("#shareCardButton").addEventListener("click", () => state.result && ShareCard.download(state.result));
    $("#typeSearch").addEventListener("input", (event) => Library.render(event.target.value));
    $("#typeGroups").addEventListener("click", (event) => { const card = event.target.closest("[data-type]"); if (card) Library.open(card.dataset.type); });
    $("#closeTypeDialog").addEventListener("click", () => $("#typeDialog").close());
    $("#typeDialog").addEventListener("close", () => document.body.classList.remove("is-dialog-open"));
    $("#typeDialog").addEventListener("click", (event) => { if (event.target === $("#typeDialog")) $("#typeDialog").close(); });
    $("#historyList").addEventListener("click", (event) => {
      const view = event.target.closest("[data-view-result]"); const remove = event.target.closest("[data-delete-result]");
      if (view) History.view(view.dataset.viewResult); if (remove) History.remove(remove.dataset.deleteResult);
    });
    $("#clearHistoryButton").addEventListener("click", () => History.clear());
    document.addEventListener("click", (event) => { const start = event.target.closest("[data-start-test]"); if (start) TestEngine.start(false); });
    document.addEventListener("keydown", (event) => {
      if (location.hash !== "#test" || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key.toLowerCase() === "a" || event.key === "1") TestEngine.select(DATA.questions[state.currentIndex].choices[0].value);
      if (event.key.toLowerCase() === "b" || event.key === "2") TestEngine.select(DATA.questions[state.currentIndex].choices[1].value);
      if (event.key === "ArrowLeft") TestEngine.previous();
    });
  }

  function init() {
    initTheme();
    bindEvents();
    Effects.ambient();
    Router.show();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  // Kept intentionally small and stable so a secure API adapter can replace the local generator later.
  window.aiReportGenerator = aiReportGenerator;
})();
