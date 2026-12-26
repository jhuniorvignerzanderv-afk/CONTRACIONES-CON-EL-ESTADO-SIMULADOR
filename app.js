(function () {
  const STORAGE_KEY = 'OECE_CERT_STATE_2026_V1';

  const defaultState = {
    userName: 'JHUNIOR VARGAS GORDON',
    targetLevel: 'Intermedio', // Básico (58%), Intermedio (70%), Avanzado (80%)
    theme: 'dark',
    darkForcedV2: true,
    modulesCompleted: {}, // { M1: true, ... }
    answered: {}, // { [qid]: { selected: 'B', isCorrect: true, attempts: 1 } }
    bookmarks: {}, // { [qid]: true }
    notes: {}, // { [qid]: 'Mi apunte personal' }
    examHistory: [], // [{ id, date, mode, total, correct, scorePct, levelAchieved, durationSec }]
    topesLabScore: { solved: 0, correct: 0 },
    montosStats: {
      solved: 0,
      correct: 0,
      bestStreak: 0,
      byCategory: {
        BIENES: { solved: 0, correct: 0 },
        SERVICIOS: { solved: 0, correct: 0 },
        OBRAS: { solved: 0, correct: 0 },
        DOCS_PAGOS: { solved: 0, correct: 0 },
        SECUENCIA: { solved: 0, correct: 0 }
      }
    },
    montosHistory: [], // [{ id, date, modeLabel, uitYear, total, correct, scorePct }]
    trainerFilter: {
      module: 'ALL',
      status: 'ALL',
      search: '',
      hideDuplicates: false,
      currentIndex: 0
    },
    activeAcademyModule: 'M1',
    flashcardIndex: 0,
    flashcardFlipped: false,
    shuffleTrainerOptions: true,
    shuffleExamOptions: true
  };

  let state = loadState();
  let activeExam = null;
  let examTimerInterval = null;

  function mergeMontosStats(parsedStats) {
    const base = JSON.parse(JSON.stringify(defaultState.montosStats));
    if (!parsedStats || typeof parsedStats !== 'object') return base;
    const merged = Object.assign({}, base, parsedStats);
    merged.byCategory = Object.assign({}, base.byCategory);
    if (parsedStats.byCategory && typeof parsedStats.byCategory === 'object') {
      Object.keys(base.byCategory).forEach(k => {
        if (parsedStats.byCategory[k]) {
          merged.byCategory[k] = Object.assign({}, base.byCategory[k], parsedStats.byCategory[k]);
        }
      });
    }
    return merged;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return JSON.parse(JSON.stringify(defaultState));
      const parsed = JSON.parse(raw);
      if (!parsed.darkForcedV2) {
        parsed.theme = 'dark';
        parsed.darkForcedV2 = true;
      }
      return Object.assign({}, defaultState, parsed, {
        trainerFilter: Object.assign({}, defaultState.trainerFilter, parsed.trainerFilter || {}),
        montosStats: mergeMontosStats(parsed.montosStats),
        montosHistory: Array.isArray(parsed.montosHistory) ? parsed.montosHistory : []
      });
    } catch (e) {
      return JSON.parse(JSON.stringify(defaultState));
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.error('Error guardando estado:', e);
    }
    updateSidebarMetrics();
  }

  function recordTopesStat(categoryKey, isCorrect, currentStreak) {
    state.montosStats = mergeMontosStats(state.montosStats);
    state.montosStats.solved++;
    if (isCorrect) state.montosStats.correct++;
    if (typeof currentStreak === 'number' && currentStreak > (state.montosStats.bestStreak || 0)) {
      state.montosStats.bestStreak = currentStreak;
    }
    if (categoryKey && state.montosStats.byCategory[categoryKey]) {
      state.montosStats.byCategory[categoryKey].solved++;
      if (isCorrect) state.montosStats.byCategory[categoryKey].correct++;
    }
    saveState();
  }

  function getLevelThreshold(level) {
    if (level === 'Básico') return 58;
    if (level === 'Avanzado') return 80;
    return 70; // Intermedio
  }

  function evaluateCertLevel(pct) {
    if (pct >= 80) return 'Avanzado';
    if (pct >= 70) return 'Intermedio';
    if (pct >= 58) return 'Básico';
    return 'En Proceso';
  }

  function computeGlobalStats() {
    const questions = window.OECE_QUESTIONS || [];
    const totalQ = questions.length;
    const answeredIds = Object.keys(state.answered);
    const totalAnswered = answeredIds.length;
    let totalCorrect = 0;
    let totalWrong = 0;

    answeredIds.forEach(id => {
      if (state.answered[id] && state.answered[id].isCorrect) totalCorrect++;
      else totalWrong++;
    });

    const accuracy = totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0;
    const coverage = totalQ > 0 ? Math.round((totalAnswered / totalQ) * 100) : 0;
    const modDoneCount = Object.keys(state.modulesCompleted).filter(k => state.modulesCompleted[k]).length;
    const modPct = Math.round((modDoneCount / 8) * 100);

    // Readiness combines coverage (40%), accuracy (40%), and modules studied (20%)
    const readiness = Math.min(100, Math.round(coverage * 0.4 + accuracy * 0.4 + modPct * 0.2));

    return {
      totalQ,
      totalAnswered,
      totalCorrect,
      totalWrong,
      accuracy,
      coverage,
      modDoneCount,
      readiness,
      bookmarksCount: Object.keys(state.bookmarks).filter(k => state.bookmarks[k]).length
    };
  }

  function updateSidebarMetrics() {
    const stats = computeGlobalStats();
    const pctEl = document.getElementById('sidebarReadinessPct');
    const fillEl = document.getElementById('sidebarReadinessFill');
    const badgeTrainer = document.getElementById('navBadgeTrainer');
    const badgeCert = document.getElementById('navBadgeCert');

    if (pctEl) pctEl.textContent = `${stats.readiness}%`;
    if (fillEl) fillEl.style.width = `${stats.readiness}%`;
    if (badgeTrainer) badgeTrainer.textContent = `${stats.totalAnswered}/${stats.totalQ}`;
    if (badgeCert) badgeCert.textContent = state.examHistory.length;

    const topStatsPill = document.getElementById('topStatsPill');
    if (topStatsPill) {
      topStatsPill.innerHTML = `✅ <strong>${stats.totalCorrect}</strong> dominadas · 🎯 Precisión: <strong>${stats.accuracy}%</strong>`;
    }
  }

  function shuffleArray(arr) {
    const copy = [...(arr || [])];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function getSimpleOptionWhy(q, opt) {
    if (!q || !opt) return '';
    const rawWhy = (opt.why || '').trim();
    const isRight = !!opt.isCorrect || opt.letter === q.correct;
    const correctOpt = (q.options || []).find(o => o.isCorrect || o.letter === q.correct);
    const corT = correctOpt ? (correctOpt.text || '').trim() : '';
    const corL = corT.toLowerCase();
    const optT = (opt.text || '').trim();
    const optL = optT.toLowerCase();

    const isGenericCorrect = rawWhy.includes('cumple exactamente con lo dispuesto en Ley');
    const isGenericDistractor = rawWhy.includes('es un distractor que no guarda correspondencia');
    const isGenericSupplier = rawWhy.includes('Traslada indebidamente al proveedor/contratista');
    const isGenericInvalid = rawWhy.includes('Valida una actuación que en realidad vulnera');
    const isGenericRestrictive = rawWhy.includes('Es una alternativa restrictiva');
    const isGenericPhase = rawWhy.includes('Ubica el acto en una fase equivocada');
    const isGenericMef = rawWhy.includes('Atribuye erróneamente esta función operativa al MEF');
    const isGenericOece = rawWhy.includes('El OECE es el organismo supervisor y administrador del PLADICOP/RNP, pero no sustituye');
    const isGenericCgr = rawWhy.includes('Confunde las competencias del Sistema Nacional de Control');
    const isGenericUsuaria = rawWhy.includes('Confunde el rol del Área Usuaria');

    if (isRight) {
      if (!rawWhy || isGenericCorrect) {
        const tipPart = q.examTip ? ` 💡 En simple: ${q.examTip}` : '';
        return `Esta es la respuesta correcta porque para este caso la norma establece: «${optT}».${tipPart}`;
      }
      return rawWhy;
    }

    if (isGenericSupplier) {
      if (corL.includes('contrato') || optL.includes('firma del contrato') || optL.includes('suscrib')) {
        return `En sencillo: este acto ocurre en otro momento o corresponde a otra parte del proceso; en lo que pregunta este caso aplica «${corT}».`;
      }
      if (optL.includes('multa') || optL.includes('sancion') || optL.includes('paga')) {
        return `En sencillo: la falta o deber aquí es de la Entidad Pública (no se soluciona cobrando esa multa al proveedor). Lo correcto es: «${corT}».`;
      }
      return `En sencillo: esa función le corresponde a la Entidad Pública (DEC, Área Usuaria o Comité), no al proveedor ni a un tercero. La regla es: «${corT}».`;
    }
    if (isGenericInvalid) {
      return `En sencillo: hacer «${optT}» va en contra de la ley (no se puede validar ni saltarse el requisito obligatorio). Lo correcto es: «${corT}».`;
    }
    if (isGenericRestrictive) {
      return `En sencillo: el error está en querer reducir o limitar todo solo a «${optT}». La Ley N° 32069 es más amplia y exige: «${corT}».`;
    }
    if (isGenericPhase) {
      return `En sencillo: confunde la etapa del proceso. «${optT}» pertenece a otra fase distinta (selección o ejecución contractual), no a la que pregunta el enunciado; aquí corresponde: «${corT}».`;
    }
    if (isGenericMef) {
      return `En sencillo: el MEF o la DGA dictan las normas generales del sistema, pero no ejecutan ni autorizan este trámite operativo de cada entidad. Aquí corresponde: «${corT}».`;
    }
    if (isGenericOece) {
      return `En sencillo: el OECE supervisa y administra el PLADICOP/RNP, pero no reemplaza ni resuelve esta decisión interna de la entidad. Lo correcto es: «${corT}».`;
    }
    if (isGenericCgr) {
      return `En sencillo: la Contraloría ejerce control gubernamental (posterior/simultáneo o adicionales >30%), pero no gestiona ni aprueba este trámite ordinario. Lo correcto es: «${corT}».`;
    }
    if (isGenericUsuaria) {
      return `En sencillo: el Área Usuaria define la necesidad técnica y da conformidad, pero no asume las gestiones de compra de la DEC ni aprobaciones de la AGA. Aquí corresponde: «${corT}».`;
    }

    if (!rawWhy || isGenericDistractor) {
      const cleanOptBase = optL.replace(/[.;,]+$/, '');
      if (cleanOptBase && corL.includes(cleanOptBase) && corT.length > optT.length + 12) {
        return `En sencillo: está incompleta. No basta solamente con «${optT}»; la norma exige algo más completo: «${corT}».`;
      }
      if (/\b(evitar|sin requerimiento|sin proceso|a criterio|destruy|no se requiere|sin autorización|sin rnp|anulada automáticamente|se considera válido|sin licitación|a dedo|ignorar)\b/i.test(optL)) {
        return `En sencillo: en contratación pública nunca está permitido saltarse controles ni actuar sin sustento («${optT}»). La regla real es: «${corT}».`;
      }
      if (/\b(adjudicación simplificada|osce|oec|estandarización)\b/i.test(optL)) {
        return `En sencillo: usa una figura o nombre antiguo de la ley derogada (o equivocado) con «${optT}». En la nueva Ley N° 32069 lo correcto es: «${corT}».`;
      }
      if ((optL.includes('calendario') && corL.includes('hábiles')) || (optL.includes('hábiles') && corL.includes('calendario'))) {
        return `En sencillo: ¡cuidado con la trampa de los días! Aquí no se cuenta como dice «${optT}», sino como señala: «${corT}».`;
      }
      if (/\d/.test(optL) && /\d/.test(corL)) {
        return `En sencillo: el monto, plazo o porcentaje de «${optT}» no coincide con la Ley N° 32069. El dato exacto es: «${corT}».`;
      }
      if (/\b(alcalde|ministro|congreso|juez|residente|supervisor|comité|titular|aga|dec|tcp|contraloría)\b/i.test(optL)) {
        return `En sencillo: señala una autoridad o actor equivocado («${optT}»). La regla o competencia correcta es: «${corT}».`;
      }
      if (/\b(contrato|ficha técnica|homologación|resolución|rescisión|nulidad|subasta|comparación|concurso|licitación|suspensión|conformidad|penalidad)\b/i.test(optL)) {
        return `En sencillo: confunde figuras o documentos del proceso («${optT}» tiene otra finalidad distinta). Lo que sí corresponde aquí es: «${corT}».`;
      }
      return `En sencillo: la regla de «${q.concept}» no funciona como dice «${optT}». Lo que realmente aplica según la norma es: «${corT}».`;
    }

    return rawWhy;
  }

  function cleanLegalExplanation(q) {
    if (!q || !q.explanation) return '';
    return String(q.explanation)
      .replace(/\n*¿Por qué se descartan las demás opciones\?[\s\S]*$/i, '')
      .trim();
  }

  // ==========================================
  // GLOSARIO Y AYUDA CONTEXTUAL DE SIGLAS OECE
  // ==========================================
  let _modalSiglasCat = 'ALL';
  let _toolsSiglasCat = 'ALL';

  function getSiglasCatalog() {
    return Array.isArray(window.OECE_SIGLAS) ? window.OECE_SIGLAS : [];
  }

  function extractSiglasFromText(text) {
    const catalog = getSiglasCatalog();
    if (!catalog.length || !text) return [];
    const cleanText = String(text).replace(/<[^>]+>/g, ' ');
    const rawTokens = cleanText.match(/[A-Za-zÁÉÍÓÚÑáéíóúñ0-9]+/g) || [];
    const exactSet = new Set(rawTokens);
    const upperSet = new Set(rawTokens.map(t => t.toUpperCase()));
    const hasBS = /(?:^|[^A-Za-zÁÉÍÓÚÑáéíóúñ0-9])B\/S(?:[^A-Za-zÁÉÍÓÚÑáéíóúñ0-9]|$)/i.test(cleanText);

    return catalog.filter(item => {
      if (item.sigla === 'B/S') return hasBS;
      const keys = [item.sigla].concat(item.aliases || []);
      return keys.some(k => {
        if (exactSet.has(k)) return true;
        // Para siglas cortas de 2 letras (LP, CP, AS, CD), exigimos mayuscula exacta para no cruzar con palabras comunes.
        if (k.length <= 2) return false;
        return upperSet.has(k.toUpperCase());
      });
    });
  }

  function renderSiglaCardsHtml(items) {
    return (items || []).map(item => `
      <div class="sigla-mini-card">
        <div class="sigla-mini-head">
          <span class="sigla-code">${escapeHtml(item.sigla)}</span>
          <span class="sigla-full">${escapeHtml(item.full)}</span>
        </div>
        <div class="sigla-desc">${escapeHtml(item.simple)}</div>
        ${item.trap ? `<div class="sigla-trap">⚠️ <strong>Fija / Ojo:</strong> ${escapeHtml(item.trap)}</div>` : ''}
      </div>
    `).join('');
  }

  function renderSiglasHelperHtml(text, label, openByDefault = false) {
    const found = extractSiglasFromText(text);
    if (!found.length) return '';
    return `
      <details class="siglas-helper-box no-print"${openByDefault ? ' open' : ''}>
        <summary class="siglas-helper-summary">
          <span>${escapeHtml(label || '🔤 ¿No conoces alguna sigla? Toca aquí para ver qué significa')}</span>
          <span class="siglas-chip-row">
            ${found.map(f => `<span class="sigla-chip" title="${escapeHtml(f.full)}">${escapeHtml(f.sigla)}</span>`).join('')}
          </span>
        </summary>
        <div class="siglas-helper-body">
          ${renderSiglaCardsHtml(found)}
        </div>
      </details>
    `;
  }

  function filterSiglasList(searchValue, catValue) {
    const q = String(searchValue || '').trim().toLowerCase();
    const cat = catValue || 'ALL';
    return getSiglasCatalog().filter(item => {
      if (cat !== 'ALL' && item.category !== cat) return false;
      if (!q) return true;
      const hay = `${item.sigla} ${item.full} ${item.simple} ${item.trap || ''} ${(item.aliases || []).join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }

  window.openSiglasModal = function (presetQuery = '') {
    const backdrop = document.getElementById('siglasModalBackdrop');
    if (!backdrop) return;
    const searchEl = document.getElementById('modalSiglasSearch');
    if (searchEl && typeof presetQuery === 'string') {
      searchEl.value = presetQuery;
    }
    backdrop.classList.add('open');
    renderModalSiglasGrid();
    if (searchEl) setTimeout(() => searchEl.focus(), 40);
  };

  window.closeSiglasModal = function () {
    const backdrop = document.getElementById('siglasModalBackdrop');
    if (backdrop) backdrop.classList.remove('open');
  };

  window.setModalSiglasCat = function (cat, btnEl) {
    _modalSiglasCat = cat || 'ALL';
    const row = document.getElementById('modalSiglasCatRow');
    if (row) {
      row.querySelectorAll('button').forEach(b => {
        const active = b.dataset.siglaCat === _modalSiglasCat;
        b.className = `btn btn-sm ${active ? 'btn-primary' : 'btn-outline'}`;
      });
    }
    renderModalSiglasGrid();
  };

  window.renderModalSiglasGrid = function () {
    const grid = document.getElementById('modalSiglasGrid');
    if (!grid) return;
    const searchEl = document.getElementById('modalSiglasSearch');
    const items = filterSiglasList(searchEl ? searchEl.value : '', _modalSiglasCat);
    grid.innerHTML = items.length
      ? renderSiglaCardsHtml(items)
      : `<div style="grid-column:1 / -1; text-align:center; padding:24px; color:var(--text-muted);">No encontramos ninguna sigla con ese filtro. Prueba buscando <strong>AGA</strong>, <strong>DEC</strong>, <strong>TCP</strong>, <strong>JPRD</strong>, <strong>PLADICOP</strong> o <strong>RMV</strong>.</div>`;
  };

  window.setToolsSiglasCat = function (cat) {
    _toolsSiglasCat = cat || 'ALL';
    const row = document.getElementById('toolsSiglasCatRow');
    if (row) {
      row.querySelectorAll('button').forEach(b => {
        const active = b.dataset.toolsSiglaCat === _toolsSiglasCat;
        b.className = `btn btn-sm ${active ? 'btn-primary' : 'btn-outline'}`;
      });
    }
    renderToolsSiglasGrid();
  };

  window.renderToolsSiglasGrid = function () {
    const grid = document.getElementById('toolsSiglasGrid');
    if (!grid) return;
    const searchEl = document.getElementById('toolsSiglasSearch');
    const items = filterSiglasList(searchEl ? searchEl.value : '', _toolsSiglasCat);
    const countEl = document.getElementById('toolsSiglasCount');
    if (countEl) countEl.textContent = `${items.length} sigla(s)`;
    grid.innerHTML = items.length
      ? renderSiglaCardsHtml(items)
      : `<div style="grid-column:1 / -1; text-align:center; padding:20px; color:var(--text-muted);">Sin coincidencias. Borra el texto para ver las ${getSiglasCatalog().length} siglas clave.</div>`;
  };

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeSiglasModal();
  });

  // NAVIGATION
  window.switchView = function (viewId) {
    document.querySelectorAll('.view-section').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.mob-nav-btn').forEach(b => b.classList.remove('active'));

    const target = document.getElementById(`view-${viewId}`);
    if (target) target.classList.add('active');

    const btn = document.querySelector(`.nav-btn[data-view="${viewId}"]`);
    if (btn) btn.classList.add('active');

    const mobBtn = document.querySelector(`.mob-nav-btn[data-mob-view="${viewId}"]`);
    if (mobBtn) mobBtn.classList.add('active');

    // Close mobile sidebar if open
    const sb = document.getElementById('sidebar');
    if (sb) sb.classList.remove('open');

    if (viewId === 'dashboard') renderDashboard();
    if (viewId === 'academy') renderAcademy();
    if (viewId === 'trainer') renderTrainer();
    if (viewId === 'topes') renderTopesSimulator();
    if (viewId === 'tools') renderTools();
    if (viewId === 'flashcards') renderFlashcards();
    if (viewId === 'simulator') renderSimulator();
    if (viewId === 'certificate') renderCertificate();

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // 1. DASHBOARD
  function renderDashboard() {
    const stats = computeGlobalStats();
    const threshold = getLevelThreshold(state.targetLevel);
    const modules = window.OECE_MODULES || [];
    const questions = window.OECE_QUESTIONS || [];

    const container = document.getElementById('dashboardContent');
    if (!container) return;

    let moduleCardsHtml = modules.map(m => {
      const mQuestions = questions.filter(q => q.module === m.id);
      const mAnswered = mQuestions.filter(q => state.answered[q.id]);
      const mCorrect = mQuestions.filter(q => state.answered[q.id] && state.answered[q.id].isCorrect);
      const pct = mQuestions.length > 0 ? Math.round((mCorrect.length / mQuestions.length) * 100) : 0;
      const isRead = !!state.modulesCompleted[m.id];

      return `
        <div class="module-card">
          <div>
            <div class="module-card-top">
              <div class="module-badge-icon" style="background:${m.color}">${m.icon}</div>
              <div>
                <div class="module-code">${m.code} ${isRead ? '· ✅ Teoría Leída' : ''}</div>
                <h3>${m.title}</h3>
              </div>
            </div>
            <p class="module-desc">${m.summary}</p>
          </div>
          <div>
            <div class="module-progress-row">
              <div class="module-progress-meta">
                <span>Dominio: <strong>${mCorrect.length}/${mQuestions.length}</strong> preguntas</span>
                <span><strong>${pct}%</strong></span>
              </div>
              <div class="progress-bar-bg">
                <div class="progress-bar-fill" style="width:${pct}%; background:${m.color}"></div>
              </div>
            </div>
            <div class="module-actions">
              <button class="btn btn-outline btn-sm" style="flex:1" onclick="openAcademyModule('${m.id}')">
                📖 Explicación Teórica
              </button>
              <button class="btn btn-primary btn-sm" style="flex:1" onclick="practiceModule('${m.id}')">
                ✍️ Practicar (${mQuestions.length})
              </button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    container.innerHTML = `
      <div class="hero-banner">
        <div style="display:inline-block; background:rgba(251,191,36,0.2); color:#fde68a; padding:4px 12px; border-radius:99px; font-size:0.78rem; font-weight:700; margin-bottom:10px;">
          🏛️ PLATAFORMA INTEGRAL DE CERTIFICACIÓN OECE 2026 · LEY N° 32069 & D.S. N° 009-2025-EF
        </div>
        <h1>¡Bienvenido, ${escapeHtml(state.userName)}! Prepárate y Certifícate en el OECE</h1>
        <p>
          Aprende paso a paso con <strong>explicaciones normativas didácticas</strong> de los 8 módulos de la nueva Ley General de Contrataciones Públicas, entrena con las <strong>${stats.totalQ} preguntas y casuísticas oficiales del Balotario 2026</strong> y rinde <strong>simulacros cronometrados</strong> para asegurar tu certificación en el nivel <strong>${state.targetLevel} (meta: ≥ ${threshold}%)</strong>.
        </p>
        <div class="hero-actions">
          <button class="btn btn-gold" onclick="switchView('academy')">
            📚 1. Aprender con Explicaciones (8 Módulos)
          </button>
          <button class="btn btn-primary" style="background:#10b981" onclick="switchView('trainer')">
            🧠 2. Entrenar con Preguntas (${stats.totalQ})
          </button>
          <button class="btn btn-primary" style="background:#8b5cf6" onclick="switchView('topes')">
            🎯 3. Simulador de Topes y Casuísticas
          </button>
          <button class="btn btn-primary" style="background:#f59e0b; color:#0f172a; font-weight:800;" onclick="openMontosSimulacro()">
            💰 Simulacro de Montos (Bienes y Servicios)
          </button>
          <button class="btn btn-primary" style="background:#0284c7" onclick="switchView('simulator'); startExam(35, 50, 'EXTERNAL_SIM', '🌐 Simulacro Portales Externos OECE / SICAN 2026')">
            🌐 4. Simulacro Fijas Portales Externos OECE
          </button>
          <button class="btn btn-outline" style="background:rgba(255,255,255,0.12); color:#fff; border-color:rgba(255,255,255,0.3)" onclick="switchView('simulator')">
            ⏱️ 5. Simulacro Oficial OECE (72 preg.)
          </button>
          <button class="btn btn-outline" style="background:rgba(239,68,68,0.22); color:#fca5a5; border-color:rgba(239,68,68,0.45)" onclick="switchView('simulator'); startExam(15, 25, 'ALL', '🔥 Reto Muerte Súbita (15 Sin Errores)', true)">
            🔥 5. Reto Muerte Súbita (Sin Errores)
          </button>
          <button class="btn btn-outline" style="background:rgba(56,189,248,0.2); color:#bae6fd; border-color:rgba(56,189,248,0.45)" onclick="openPocketSummary()">
            📄 6. Mi Resumen PDF de Bolsillo (1 Hoja)
          </button>
        </div>
      </div>

      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-icon" style="background:var(--primary-light); color:var(--primary)">📊</div>
          <div>
            <div class="stat-value">${stats.totalAnswered} <span style="font-size:0.95rem; color:var(--text-muted); font-weight:500">/ ${stats.totalQ}</span></div>
            <div class="stat-label">Preguntas Practicadas (${stats.coverage}% del balotario)</div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon" style="background:var(--success-light); color:var(--success)">🎯</div>
          <div>
            <div class="stat-value">${stats.accuracy}%</div>
            <div class="stat-label">Efectividad Global (${stats.totalCorrect} aciertos / ${stats.totalWrong} por reforzar)</div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon" style="background:var(--accent-light); color:#b45309">📚</div>
          <div>
            <div class="stat-value">${stats.modDoneCount} <span style="font-size:0.95rem; color:var(--text-muted); font-weight:500">/ 8</span></div>
            <div class="stat-label">Módulos Teóricos Estudiados</div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon" style="background:#f3e8ff; color:#7c3aed">🎓</div>
          <div>
            <div class="stat-value">${evaluateCertLevel(stats.accuracy && stats.totalAnswered >= 20 ? stats.accuracy : stats.readiness)}</div>
            <div class="stat-label">Nivel Proyectado OECE (Meta: ${state.targetLevel} ≥ ${threshold}%)</div>
          </div>
        </div>
      </div>

      ${stats.totalWrong > 0 ? (() => {
        const wrongList = (window.OECE_QUESTIONS || []).filter(q => state.answered[q.id] && !state.answered[q.id].isCorrect).slice(0, 6);
        return `
          <div style="background:var(--danger-light); border:1px solid var(--danger); border-radius:var(--radius-md); padding:18px 20px; margin-bottom:26px;">
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; margin-bottom:12px;">
              <div>
                <strong style="color:var(--danger); font-size:1.02rem;">📌 Bitácora «Para Tener en Cuenta la Próxima Vez»: Tienes ${stats.totalWrong} pregunta(s) por reforzar</strong>
                <div style="font-size:0.85rem; color:var(--text-secondary)">Aquí tienes el resumen directo de tus errores recientes (qué marcaste vs. cuál era la respuesta correcta):</div>
              </div>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button class="btn btn-primary btn-sm" style="background:var(--danger)" onclick="practiceMistakes()">
                  🔁 Entrenar mis ${stats.totalWrong} errores →
                </button>
                <button class="btn btn-gold btn-sm" onclick="switchView('simulator'); startExam(Math.min(${stats.totalWrong}, 20), 25, 'MISTAKES_ONLY', 'Simulacro de Refuerzo de Mis Errores')">
                  ⚡ Simulacro de Mis Errores
                </button>
              </div>
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(290px, 1fr)); gap:10px;">
              ${wrongList.map(wq => {
                const uSel = state.answered[wq.id].selected;
                const wOpt = (wq.options || []).find(o => o.letter === uSel);
                const cOpt = (wq.options || []).find(o => o.letter === wq.correct);
                return `
                  <div style="background:var(--bg-surface); border:1px solid var(--border-color); border-left:4px solid #ef4444; border-radius:8px; padding:10px 12px; font-size:0.82rem;">
                    <div style="font-weight:700; color:var(--text-main); margin-bottom:4px;">#${wq.id}: ${escapeHtml(wq.question.slice(0, 95))}${wq.question.length > 95 ? '...' : ''}</div>
                    <div style="color:#f87171; margin-bottom:2px;">❌ <strong>Marcaste (${uSel}):</strong> ${escapeHtml(wOpt ? wOpt.text.slice(0, 70) : '')}</div>
                    <div style="color:#34d399;">✅ <strong>Ten en cuenta (${wq.correct}):</strong> ${escapeHtml(cOpt ? cOpt.text.slice(0, 80) : '')}</div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
      })() : ''}

      <div class="section-header">
        <div>
          <h2 class="section-title">🚦 Semáforo Oficial SICAN: Tu Dominio en las 3 Fases del Examen (72 Preguntas)</h2>
          <p style="font-size:0.88rem; color:var(--text-secondary)">El examen oficial del OECE se divide en 3 fases. Identifica cuál es tu fase más débil y refuérzala con 1 clic:</p>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn btn-outline btn-sm" onclick="exportProgressCode()">
            📲 Copiar Código
          </button>
          <button class="btn btn-outline btn-sm" onclick="importProgressCode()">
            📥 Pegar Código
          </button>
          <button class="btn btn-outline btn-sm" onclick="exportProgressFile()" title="Descarga un archivo .json ligero para enviártelo por WhatsApp entre PC y celular">
            💾 Descargar Respaldo .json
          </button>
          <button class="btn btn-outline btn-sm" onclick="triggerImportProgressFile()" title="Carga tu archivo .json guardado">
            📂 Cargar .json
          </button>
          <input type="file" id="importJsonFileInput" accept=".json,application/json" style="display:none" onchange="importProgressFile(this)" />
        </div>
      </div>

      ${(() => {
        const phases = [
          {
            name: 'Fase 1: Actuaciones Preparatorias y Marco General',
            weight: '25 preguntas en el examen oficial',
            mods: ['M1', 'M2', 'M3'],
            color: '#38bdf8'
          },
          {
            name: 'Fase 2: Procedimientos de Selección e Impugnación',
            weight: '22 preguntas en el examen oficial',
            mods: ['M4', 'M5', 'M6'],
            color: '#fbbf24'
          },
          {
            name: 'Fase 3: Ejecución Contractual, Obras, JPRD y Sanciones',
            weight: '25 preguntas en el examen oficial',
            mods: ['M7', 'M8'],
            color: '#34d399'
          }
        ];

        return `
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:14px; margin-bottom:28px;">
            ${phases.map(ph => {
              const phQs = questions.filter(q => ph.mods.includes(q.module));
              const phAns = phQs.filter(q => state.answered[q.id]);
              const phOk = phQs.filter(q => state.answered[q.id] && state.answered[q.id].isCorrect);
              const phAcc = phAns.length > 0 ? Math.round((phOk.length / phAns.length) * 100) : 0;
              return `
                <div style="background:var(--bg-surface); border:1px solid var(--border-color); border-top:4px solid ${ph.color}; border-radius:12px; padding:16px;">
                  <div style="font-size:0.74rem; font-weight:800; color:${ph.color}; text-transform:uppercase;">${ph.weight}</div>
                  <div style="font-weight:800; font-size:0.98rem; margin:4px 0 8px;">${ph.name}</div>
                  <div style="display:flex; justify-content:space-between; font-size:0.82rem; color:var(--text-secondary); margin-bottom:6px;">
                    <span>Respondidas: <strong>${phAns.length}/${phQs.length}</strong></span>
                    <span>Precisión: <strong style="color:${phAcc >= 70 ? '#34d399' : '#fbbf24'}">${phAcc}%</strong></span>
                  </div>
                  <div class="progress-bar-bg" style="margin-bottom:10px;">
                    <div class="progress-bar-fill" style="width:${phAcc}%; background:${ph.color}"></div>
                  </div>
                  <button class="btn btn-outline btn-sm" style="width:100%" onclick="practiceModule('${ph.mods[0]}')">
                    🎯 Reforzar esta Fase →
                  </button>
                </div>
              `;
            }).join('')}
          </div>
        `;
      })()}

      <div class="section-header">
        <div>
          <h2 class="section-title">📅 Plan Recta Final de 7 Días para Aprobar en SICAN-OECE</h2>
          <p style="font-size:0.88rem; color:var(--text-secondary)">Marca cada día completado. Con 45 a 60 minutos diarios cubres el 100% de la Ley N° 32069 y D.S. N° 009-2025-EF:</p>
        </div>
      </div>

      ${(() => {
        const planDays = [
          { id: 'D1', day: 'Día 1', title: 'Principios, Actores (DEC, Oficial de Compras) y Montos UIT', action: "practiceModule('M1')" },
          { id: 'D2', day: 'Día 2', title: 'Actuaciones Preparatorias, PAC, PLADICOP y Estrategia', action: "practiceModule('M2')" },
          { id: 'D3', day: 'Día 3', title: 'Procedimientos (LP/CP/Abreviadas) y Plazos de Apelación (5d/8d)', action: "switchView('topes')" },
          { id: 'D4', day: 'Día 4', title: 'Contratos, Garantías (10%), Adicionales (25%) y Ampliación (10d)', action: "practiceModule('M4')" },
          { id: 'D5', day: 'Día 5', title: 'Obras (Adicionales 15%/30%/50%) y JPRD Obligatoria (≥240d)', action: "practiceModule('M5')" },
          { id: 'D6', day: 'Día 6', title: 'Tribunal (TCP >50 UIT), Sanciones y Emergencias (20d regularizar)', action: "practiceModule('M6')" },
          { id: 'D7', day: 'Día 7', title: 'Simulacro Oficial Completo (72 Preguntas en 120 min · Meta ≥58 pts)', action: "switchView('simulator')" }
        ];
        const donePlan = state.plan7Days || {};
        return `
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:10px; margin-bottom:28px;">
            ${planDays.map(d => {
              const checked = !!donePlan[d.id];
              return `
                <div style="background:var(--bg-surface); border:1px solid ${checked ? '#10b981' : 'var(--border-color)'}; border-radius:10px; padding:12px; display:flex; flex-direction:column; justify-content:space-between; gap:8px;">
                  <label style="display:flex; align-items:flex-start; gap:8px; cursor:pointer; font-size:0.84rem;">
                    <input type="checkbox" ${checked ? 'checked' : ''} onchange="togglePlanDay('${d.id}', this.checked)" style="margin-top:3px;" />
                    <span><strong style="color:${checked ? '#34d399' : '#38bdf8'}">${d.day}:</strong> ${d.title}</span>
                  </label>
                  <button class="btn btn-outline btn-sm" style="width:100%; font-size:0.76rem;" onclick="${d.action}">
                    Ir a la meta del ${d.day} →
                  </button>
                </div>
              `;
            }).join('')}
          </div>
        `;
      })()}

      <div class="section-header">
        <div>
          <h2 class="section-title">Ruta de Aprendizaje por Módulos (Ley N° 32069 y D.S. N° 009-2025-EF)</h2>
          <p style="font-size:0.88rem; color:var(--text-secondary)">Estudia primero la explicación teórica de cada módulo y luego resuelve sus preguntas oficiales con retroalimentación inmediata.</p>
        </div>
      </div>

      <div class="modules-grid">
        ${moduleCardsHtml}
      </div>
    `;
  }

  window.openAcademyModule = function (modId) {
    state.activeAcademyModule = modId;
    saveState();
    switchView('academy');
  };

  window.practiceModule = function (modId) {
    state.trainerFilter.module = modId;
    state.trainerFilter.status = 'ALL';
    state.trainerFilter.search = '';
    state.trainerFilter.currentIndex = 0;
    saveState();
    switchView('trainer');
  };

  window.practiceMistakes = function () {
    state.trainerFilter.module = 'ALL';
    state.trainerFilter.status = 'WRONG';
    state.trainerFilter.search = '';
    state.trainerFilter.currentIndex = 0;
    saveState();
    switchView('trainer');
  };

  // 2. ACADEMY (THEORETICAL EXPLANATIONS)
  function renderAcademy() {
    const modules = window.OECE_MODULES || [];
    const activeMod = modules.find(m => m.id === state.activeAcademyModule) || modules[0];
    const questions = (window.OECE_QUESTIONS || []).filter(q => q.module === activeMod.id);
    const isCompleted = !!state.modulesCompleted[activeMod.id];

    const tocEl = document.getElementById('academyToc');
    const readerEl = document.getElementById('academyReader');
    if (!tocEl || !readerEl) return;

    tocEl.innerHTML = `
      <div style="font-size:0.75rem; font-weight:800; text-transform:uppercase; color:var(--text-muted); padding:6px 10px 10px;">
        Módulos de Estudio (8)
      </div>
      ${modules.map(m => {
        const done = !!state.modulesCompleted[m.id];
        return `
          <button class="academy-toc-btn ${m.id === activeMod.id ? 'active' : ''}" onclick="openAcademyModule('${m.id}')">
            <span style="font-size:1.1rem">${m.icon}</span>
            <span style="flex:1">${m.code}: ${m.title.split(':')[0]}</span>
            ${done ? '<span title="Módulo completado">✅</span>' : ''}
          </button>
        `;
      }).join('')}
    `;

    readerEl.innerHTML = `
      <div class="reader-header">
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
          <span class="pill-tag" style="background:${activeMod.color}20; color:${activeMod.color}">
            ${activeMod.icon} ${activeMod.code} · ${activeMod.competencia}
          </span>
          <div style="display:flex; gap:8px;">
            <button class="btn ${isCompleted ? 'btn-success' : 'btn-outline'} btn-sm" onclick="toggleModuleCompleted('${activeMod.id}')">
              ${isCompleted ? '✅ Módulo Estudiado' : '☑️ Marcar como Leído'}
            </button>
            <button class="btn btn-primary btn-sm" onclick="practiceModule('${activeMod.id}')">
              ✍️ Practicar las ${questions.length} preguntas de este Módulo →
            </button>
          </div>
        </div>
        <h2>${activeMod.title}</h2>
        <p style="color:var(--text-secondary); font-size:0.95rem;">${activeMod.summary}</p>
      </div>

      <div style="background:linear-gradient(135deg, rgba(16,185,129,0.12), rgba(59,130,246,0.10)); border:2px solid var(--primary); border-radius:14px; padding:18px; margin-bottom:20px;">
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
          <h3 style="margin:0; font-size:1.02rem; color:var(--primary);">🎯 Guía Didáctica para Responder en 10 Segundos (${activeMod.code})</h3>
          <span class="pill-tag green">Fórmula: Si el caso dice [Pista] → Marca [Respuesta]</span>
        </div>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:10px;">
          ${getModuleDidacticRules(activeMod.id).map(r => `
            <div style="background:var(--bg-surface); border:1px solid var(--border-color); border-left:4px solid ${activeMod.color}; border-radius:10px; padding:12px;">
              <div style="font-size:0.78rem; color:var(--text-muted); font-weight:700; margin-bottom:4px;">🔎 SI LA PREGUNTA MENCIONA:</div>
              <div style="font-size:0.88rem; font-weight:800; color:var(--text-primary); margin-bottom:6px;">${r.trigger}</div>
              <div style="font-size:0.78rem; color:#10b981; font-weight:700; margin-bottom:2px;">✅ MARCA SIEMPRE:</div>
              <div style="font-size:0.85rem; color:var(--text-secondary); line-height:1.4;">${r.answer}</div>
            </div>
          `).join('')}
        </div>
      </div>

      ${renderSiglasHelperHtml(`${activeMod.summary} ${activeMod.keyPoints.map(k => `${k.title} ${k.body} ${k.highlight}`).join(' ')}`, `🔤 Siglas abreviadas usadas en ${activeMod.code} (toca para ver significado)`)}

      <div>
        ${activeMod.keyPoints.map((kp, idx) => `
          <div class="keypoint-card">
            <h4><span>${idx + 1}.</span> ${kp.title}</h4>
            <div class="keypoint-body">${kp.body}</div>
            <div class="fija-alert">
              💡 <strong>${kp.highlight}</strong>
            </div>
          </div>
        `).join('')}
      </div>

      <div style="margin-top:24px; background:var(--bg-elevated); border:2px solid #f59e0b; border-radius:14px; padding:18px;">
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
          <div>
            <h3 style="margin:0; font-size:1.05rem; color:#fbbf24;">📋 Casuísticas de Examen Real Resueltas Paso a Paso (${activeMod.code})</h3>
            <p style="margin:4px 0 0; font-size:0.84rem; color:var(--text-secondary);">Así es como vienen planteados los casos largos en el examen SICAN del OECE y cómo debes desarmarlos:</p>
          </div>
          <button class="btn btn-gold btn-sm" onclick="switchView('simulator'); startExam(35, 50, 'EXTERNAL_SIM', '📋 Simulacro Casuísticas Reales SICAN-OECE')">
            ⏱️ Rendir Simulacro de Casuísticas →
          </button>
        </div>
        <div style="display:flex; flex-direction:column; gap:14px;">
          ${questions.filter(q => q.isTopeCasuistica || q.isWebFija).slice(-4).reverse().map(cq => {
            const winOpt = cq.options.find(o => o.letter === cq.correct) || { text: '' };
            return `
              <div style="background:var(--bg-surface); border:1px solid var(--border-color); border-radius:10px; padding:14px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:8px;">
                  <span class="pill-tag gold">Caso Oficial #${cq.id} · ${escapeHtml(cq.concept)}</span>
                  <span style="font-size:0.76rem; color:var(--text-muted); font-weight:700;">📖 ${escapeHtml(cq.legalRef || 'Ley N° 32069 y D.S. N° 009-2025-EF')}</span>
                </div>
                <div style="font-size:0.9rem; font-weight:600; color:var(--text-primary); line-height:1.5; margin-bottom:10px;">
                  ${escapeHtml(cq.question)}
                </div>
                <div style="background:rgba(16,185,129,0.12); border-left:4px solid #10b981; padding:10px 12px; border-radius:6px; margin-bottom:8px; font-size:0.86rem;">
                  <strong style="color:#34d399;">✅ Respuesta Correcta (${cq.correct}):</strong> ${escapeHtml(winOpt.text)}
                </div>
                <div style="font-size:0.82rem; color:var(--text-secondary); line-height:1.45;">
                  🎯 <strong>Cómo detectarla en el examen:</strong> ${escapeHtml(cq.examTip)}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-top:28px; padding-top:20px; border-top:1px solid var(--border-color);">
        <button class="btn btn- ${isCompleted ? 'btn-success' : 'btn-outline'}" onclick="toggleModuleCompleted('${activeMod.id}')">
          ${isCompleted ? '✅ Ya marcaste este módulo como estudiado' : '☑️ Marcar este Módulo como Estudiado'}
        </button>
        <button class="btn btn-primary" onclick="practiceModule('${activeMod.id}')">
          🧠 Poner a prueba lo aprendido (${questions.length} preguntas) →
        </button>
      </div>
    `;
  }

  function getModuleDidacticRules(modId) {
    const map = {
      M1: [
        { trigger: "«Elegir el menor precio sin evaluar soporte, ciclo de vida o calidad»", answer: "Vulneración del Principio de VALOR POR DINERO (Art. 5 Ley 32069: combina calidad + ciclo de vida + sostenibilidad + precio)." },
        { trigger: "«¿Qué hace el OECE?» vs. «¿El OECE firma contratos o da la buena pro?»", answer: "El OECE supervisa según su Plan Anual, administra la PLADICOP y certifica. NUNCA firma contratos ni adjudica procesos de las entidades." },
        { trigger: "«¿Qué fases integran la plataforma digital PLADICOP?»", answer: "Integra SEACE + RNP y cubre las 3 fases: 1) Actuaciones Preparatorias, 2) Selección y 3) Ejecución Contractual." },
        { trigger: "«Enfoque de la Ley N° 32069 frente a meros formalismos»", answer: "Gestión por Resultados y Valor por Dinero: priorizar la finalidad pública sobre formalidades no esenciales." }
      ],
      M2: [
        { trigger: "«Aprobar el PAC, aprobar el expediente, aprobar compatibilización o resolver apelación <= 50 UIT»", answer: "Autoridad de la Gestión Administrativa (AGA - Art. 25): Secretario General (Ministerio), Gerente General (GORE) o Gerente Municipal." },
        { trigger: "«Nivel de certificación exigido al Oficial de Compras vs. al Jefe de la DEC»", answer: "Oficial de Compras (comprador de la DEC) = Nivel Intermedio o Avanzado | Responsable/Jefe titular de la DEC = Nivel Avanzado." },
        { trigger: "«Hospital u obra de alta complejidad técnica al formular el requerimiento»", answer: "Área Técnica Estratégica (ATE): brinda soporte técnico especializado o formula el requerimiento complejo." },
        { trigger: "«¿Quién elabora la Estrategia de Contratación y conduce la Interacción con el Mercado?»", answer: "La Dependencia Encargada de las Contrataciones (DEC)." }
      ],
      M3: [
        { trigger: "«Segmentación de contrataciones: Rutinarias/Operacionales vs. Críticas/Estratégicas» (Art. 42 y 125)", answer: "Bajo riesgo (Rutinarias y Operacionales) = Atención oportuna y reducción de costos | Alto riesgo (Críticas y Estratégicas) = Disminuir riesgos." },
        { trigger: "«¿Cuándo una compra de bienes o servicios es de ALTO RIESGO en la segmentación?»", answer: "Últimos 2 años: 1) Declarada desierta, o 2) Promedio <= 3 postores en bienes o <= 2 en servicios, o 3) Disponibilidad limitada." },
        { trigger: "«Difusión del requerimiento en PLADICOP (Consultas técnicas de proveedores)»", answer: "Mínimo 5 días hábiles para que proveedores formulen consultas y 3 días hábiles para que la entidad las absuelva." },
        { trigger: "«Pedir una marca o modelo específico por tener equipos preexistentes»", answer: "Proceso de COMPATIBILIZACIÓN (Directiva N° 0001-2025-EF/54.01, antes llamado estandarización), aprobado por la AGA." }
      ],
      M4: [
        { trigger: "«Compra igual o menor a 8 UIT (<= S/ 42,800) y el hermano del Alcalde o un proveedor sin RNP»", answer: "Es un CONTRATO MENOR: SÍ le aplican todos los impedimentos del Art. 30 (hasta 2° grado), SÍ exige RNP vigente y SÍ se registra en PLADICOP." },
        { trigger: "«¿Quiénes están impedidos por parentesco según el Art. 30 de la Ley 32069?»", answer: "Cónyuge, conviviente y parientes hasta el SEGUNDO (2°) GRADO de consanguinidad (padres, hijos, hermanos, abuelos, nietos) y de afinidad." },
        { trigger: "«Persona jurídica donde una autoridad impedida tiene acciones o participaciones»", answer: "Impedida cuando la participación directa o indirecta supera el 30% (> 30%) del capital o patrimonio social." },
        { trigger: "«¿Se puede aplicar un impedimento por analogía a un primo hermano (4° grado)?»", answer: "NO. Los impedimentos del Art. 30 tienen reserva de ley y son de interpretación restrictiva (prohibida la analogía)." }
      ],
      M5: [
        { trigger: "«¿Qué procedimiento corresponde según el monto en Bienes vs. Servicios/Consultorías?»", answer: "Bienes > S/ 485,000 = Licitación Pública | Bienes entre S/ 42,800 y S/ 485,000 = LP Abreviada | Servicios/Consultorías > S/ 485,000 = Concurso Público." },
        { trigger: "«Falta de firma o error formal en oferta que NO altera el contenido esencial ni el precio» (Art. 78.4)", answer: "Subsanable por PLADICOP en 2 DÍAS HÁBILES (+ 2 días hábiles adicionales a solicitud del postor). El precio jamás es subsanable." },
        { trigger: "«El proceso se declara DESIERTO (Art. 84): ¿se aprueba otra vez el expediente?»", answer: "SOLO si el informe de causas del desierto determina que debe modificarse algún documento que motivó su aprobación." },
        { trigger: "«Proveedor único con habilitación legal exclusiva, emergencia o desabastecimiento inminente»", answer: "Procedimiento de Selección NO COMPETITIVO (Art. 55 de la Ley N° 32069)." }
      ],
      M6: [
        { trigger: "«Plazo para apelar la buena pro: Licitación/Concurso Público vs. Modalidad Abreviada»", answer: "8 días hábiles en Licitación Pública / Concurso Público | 5 días hábiles en Modalidades Abreviadas." },
        { trigger: "«¿Quién resuelve la apelación según la cuantía?» (Art. 74 Ley 32069)", answer: "Cuantía <= 50 UIT: resuelve la Entidad Contratante (AGA) | Cuantía > 50 UIT: resuelve el Tribunal de Contrataciones Públicas (TCP)." },
        { trigger: "«Garantía por interposición de recurso de apelación» (Art. 73.2 Ley 32069)", answer: "Régimen general = 3% de la cuantía o ítem impugnado (tope 300 UIT) | Si es MYPE acreditada = 0.5% (tope 25 UIT)." },
        { trigger: "«Retención del 10% como Garantía de Fiel Cumplimiento en vez de Carta Fianza» (Art. 114)", answer: "Procede en: 1) Bienes/Servicios <= S/ 480,000; 2) Obras <= S/ 5,000,000; o 3) Contratistas MYPE sin límite de monto." }
      ],
      M7: [
        { trigger: "«Límites porcentuales en Adicionales de Obra (Art. 64 Ley 32069) y Modificaciones»", answer: "Todo adicional ajusta garantía | ≤ 15% aprueba AGA | > 15% a 30% aprueba Titular (sin CGR) | > 30% a 50% con autorización previa de la CGR | > 50% PROHIBIDO." },
        { trigger: "«El contratista pide Ampliación de Plazo por lluvias intensas (atraso ajeno a su voluntad)»", answer: "Debe solicitarla DENTRO del plazo contractual vigente y la Entidad decide con informe técnico previo." },
        { trigger: "«Tres plazos fijos en Ejecución: Supervisión, Pago de Valorización y Silencio en Recepción de Obra»", answer: "Supervisión periódica: máx. cada 30 días | Pago de valorización: máx. 15 días hábiles | Silencio en culminación de obra: 30 días hábiles (se presume conformidad)." },
        { trigger: "«Diferencia entre Resolución, Terminación Anticipada y Nulidad del Contrato»", answer: "Incumplimiento grave o tope 10% de mora = Resolución (se ejecuta garantía) | Cambio de política institucional = Terminación Anticipada | Documentos falsos = Nulidad." }
      ],
      M8: [
        { trigger: "«JPRD (Directiva 002-2025-OECE-CD): Duración mínima y Recomendación vs. Decisión»", answer: "Obligatoria en contratos >= 240 días calendario | Recomendación = 7 días hábiles para pronunciarse | Decisión = 7 días calendario para quedar firme y 10 días calendario para implementarla." },
        { trigger: "«Procedimiento Administrativo Sancionador (PAS) ante el TCP: Fases y Plazos»", answer: "Fase Instructiva (Secretaría Técnica): 10 días hábiles para descargos y máx. 4 meses para informe final | Fase Sancionadora: resuelve el TCP." },
        { trigger: "«Contratación de Emergencia: Plazo de regularización, adelanto y exoneración de fianza»", answer: "Regularización: máx. 20 días hábiles (40 días hábiles si es masiva) | Adelanto Gobierno Nacional: hasta 30 UIT | Exonera fianza en compras de 72 horas." },
        { trigger: "«Mecanismos Diferenciados de Adquisición (MDA en Salud) y Contratos de Contingencia»", answer: "MDA = enfermedades raras/oncológicas de alto costo (exige Registro Sanitario vigente o condicionado en Perú) | Contingencia = evento futuro e incierto (pago por disponibilidad)." }
      ]
    };
    return map[modId] || [];
  }

  window.toggleModuleCompleted = function (modId) {
    state.modulesCompleted[modId] = !state.modulesCompleted[modId];
    saveState();
    renderAcademy();
  };

  // 3. QUESTION TRAINER (405 EXPLAINED QUESTIONS)
  function isTopeOrCasuisticaQuestion(q) {
    if (q.isTopeCasuistica || q.isWebFija) return true;
    const ql = q.question.toLowerCase();
    return /\d/.test(ql) || anyKeyword(ql, [
      's/', 'uit', '%', 'días', 'meses', 'años', 'tope', 'cuantía', 'monto',
      'municipalidad', 'gobierno regional', 'ministerio', 'hospital', 'ugel', 'entidad pública', 'empresa'
    ]);
  }

  function anyKeyword(str, arr) {
    for (let i = 0; i < arr.length; i++) {
      if (str.includes(arr[i])) return true;
    }
    return false;
  }

  function getFilteredTrainerQuestions() {
    const all = window.OECE_QUESTIONS || [];
    const f = state.trainerFilter;
    return all.filter(q => {
      if (f.hideDuplicates && q.isDuplicateOf !== null) return false;
      if (f.module === 'WEB_FIJAS' && !q.isWebFija) return false;
      else if (f.module === 'EXTERNAL_SIM' && !q.isExternalSim && !q.isWebFija) return false;
      else if (f.module === 'TOPES_CASUISTICA' && !isTopeOrCasuisticaQuestion(q)) return false;
      else if (f.module !== 'ALL' && f.module !== 'WEB_FIJAS' && f.module !== 'EXTERNAL_SIM' && f.module !== 'TOPES_CASUISTICA' && q.module !== f.module) return false;

      if (f.status === 'UNANSWERED' && state.answered[q.id]) return false;
      if (f.status === 'WRONG' && (!state.answered[q.id] || state.answered[q.id].isCorrect)) return false;
      if (f.status === 'CORRECT' && (!state.answered[q.id] || !state.answered[q.id].isCorrect)) return false;
      if (f.status === 'BOOKMARKED' && !state.bookmarks[q.id]) return false;
      if (f.status === 'WITH_NOTES' && (!state.notes || !state.notes[q.id])) return false;
      if (f.search.trim() !== '') {
        const term = f.search.trim().toLowerCase();
        const inQ = q.question.toLowerCase().includes(term) || String(q.id) === term;
        const inOpt = q.options.some(o => o.text.toLowerCase().includes(term));
        const inExp = q.explanation.toLowerCase().includes(term) || q.concept.toLowerCase().includes(term);
        if (!inQ && !inOpt && !inExp) return false;
      }
      return true;
    });
  }

  function renderTrainer() {
    const container = document.getElementById('trainerContent');
    if (!container) return;

    const modules = window.OECE_MODULES || [];
    const filtered = getFilteredTrainerQuestions();
    if (state.trainerFilter.currentIndex >= filtered.length) {
      state.trainerFilter.currentIndex = 0;
    }

    const currentQ = filtered[state.trainerFilter.currentIndex] || null;
    const ansRecord = currentQ ? state.answered[currentQ.id] : null;
    const isBookmarked = currentQ ? !!state.bookmarks[currentQ.id] : false;
    const modInfo = currentQ ? modules.find(m => m.id === currentQ.module) : null;

    container.innerHTML = `
      <div class="trainer-controls">
        <select class="control-select" onchange="updateTrainerFilter('module', this.value)">
          <option value="ALL" ${state.trainerFilter.module === 'ALL' ? 'selected' : ''}>📚 Todos los Módulos (${(window.OECE_QUESTIONS || []).length})</option>
          <option value="EXTERNAL_SIM" ${state.trainerFilter.module === 'EXTERNAL_SIM' ? 'selected' : ''}>🌐 Simuladores Externos OECE / SICAN (Fijas 2026)</option>
          <option value="WEB_FIJAS" ${state.trainerFilter.module === 'WEB_FIJAS' ? 'selected' : ''}>🔥 Fijas de Examen Web & Casuística SICAN</option>
          <option value="TOPES_CASUISTICA" ${state.trainerFilter.module === 'TOPES_CASUISTICA' ? 'selected' : ''}>🎯 Solo Topes, Plazos, Montos y Casuísticas</option>
          ${modules.map(m => `<option value="${m.id}" ${state.trainerFilter.module === m.id ? 'selected' : ''}>${m.code}: ${m.title.split(':')[0]}</option>`).join('')}
        </select>

        <select class="control-select" onchange="updateTrainerFilter('status', this.value)">
          <option value="ALL" ${state.trainerFilter.status === 'ALL' ? 'selected' : ''}>🎯 Estado: Todas</option>
          <option value="UNANSWERED" ${state.trainerFilter.status === 'UNANSWERED' ? 'selected' : ''}>⏳ Sin responder aún</option>
          <option value="WRONG" ${state.trainerFilter.status === 'WRONG' ? 'selected' : ''}>❌ Falladas (Para repasar)</option>
          <option value="CORRECT" ${state.trainerFilter.status === 'CORRECT' ? 'selected' : ''}>✅ Dominadas (Correctas)</option>
          <option value="BOOKMARKED" ${state.trainerFilter.status === 'BOOKMARKED' ? 'selected' : ''}>⭐ Favoritas / Difíciles</option>
          <option value="WITH_NOTES" ${state.trainerFilter.status === 'WITH_NOTES' ? 'selected' : ''}>📝 Con mis apuntes personales</option>
        </select>

        <input type="text" class="control-input" placeholder="🔍 Buscar palabra clave o N° de pregunta (ej. JPRD, 485,000, apelación, 145)..." value="${escapeHtml(state.trainerFilter.search)}" oninput="updateTrainerSearch(this.value)" />

        <label style="display:flex; align-items:center; gap:6px; font-size:0.82rem; cursor:pointer; user-select:none;">
          <input type="checkbox" ${state.trainerFilter.hideDuplicates ? 'checked' : ''} onchange="updateTrainerFilter('hideDuplicates', this.checked)" />
          Ocultar repetidas (382 únicas)
        </label>

        <label style="display:flex; align-items:center; gap:6px; font-size:0.82rem; font-weight:700; color:#38bdf8; cursor:pointer; user-select:none;" title="Cambia aleatoriamente el orden A/B/C/D en cada pregunta para no memorizar letras">
          <input type="checkbox" ${state.shuffleTrainerOptions !== false ? 'checked' : ''} onchange="toggleTrainerShuffle(this.checked)" />
          🔀 Mezclar A/B/C/D
        </label>
      </div>

      <div id="trainerQuestionStage">
        ${renderTrainerStageHtml(filtered, currentQ, ansRecord, isBookmarked, modInfo)}
      </div>
    `;
  }

  let trainerShuffledOrder = {};
  function getTrainerPreparedQuestion(q) {
    if (!q) return null;
    if (state.shuffleTrainerOptions === false) return q;
    const letters = ['A', 'B', 'C', 'D'];
    if (!trainerShuffledOrder[q.id] && Array.isArray(q.options)) {
      trainerShuffledOrder[q.id] = shuffleArray(q.options.map(o => o.letter));
    }
    const order = trainerShuffledOrder[q.id] || [];
    const newOpts = order.map((origL, i) => {
      const origOpt = q.options.find(o => o.letter === origL) || q.options[i];
      return Object.assign({}, origOpt, {
        origLetter: origOpt.letter,
        letter: letters[i] || origOpt.letter
      });
    });
    const winOpt = newOpts.find(o => o.isCorrect || o.origLetter === q.correct) || newOpts[0];
    let newExp = q.explanation || '';
    if (q.correct && winOpt) {
      newExp = newExp.replace(new RegExp(`Respuesta Correcta:\\s*${q.correct}\\)`, 'g'), `Respuesta Correcta: ${winOpt.letter})`);
    }
    return Object.assign({}, q, {
      origCorrect: q.correct,
      correct: winOpt ? winOpt.letter : q.correct,
      options: newOpts,
      explanation: newExp
    });
  }

  function renderTrainerStageHtml(filtered, currentQ, ansRecord, isBookmarked, modInfo) {
    if (!currentQ) {
      return `
        <div class="question-box" style="text-align:center; padding:48px 24px;">
          <div style="font-size:2.5rem; margin-bottom:10px;">🎉</div>
          <h3>No hay preguntas con este filtro</h3>
          <p style="color:var(--text-secondary); margin:8px 0 18px;">Cambia el filtro de módulo o estado para seguir practicando.</p>
          <button class="btn btn-primary" onclick="resetTrainerFilters()">Mostrar todas las ${(window.OECE_QUESTIONS || []).length} preguntas</button>
        </div>
      `;
    }

    const dispQ = getTrainerPreparedQuestion(currentQ);
    const dispSelected = ansRecord
      ? ((dispQ.options.find(o => (o.origLetter || o.letter) === ansRecord.selected) || {}).letter || ansRecord.selected)
      : null;
    const idx = state.trainerFilter.currentIndex;
    const total = filtered.length;
    const selectedOptObj = dispSelected ? dispQ.options.find(o => o.letter === dispSelected) : null;
    const correctOptObj = dispQ.options.find(o => o.letter === dispQ.correct);

    return `
      <div class="question-box">
        <div class="question-meta-bar">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span class="pill-tag" style="background:#0f172a; color:#fff;">
              Pregunta Oficial #${dispQ.id} (Pág. ${dispQ.page})
            </span>
            ${modInfo ? `<span class="pill-tag" style="background:${modInfo.color}20; color:${modInfo.color}">${modInfo.icon} ${modInfo.code}: ${dispQ.concept}</span>` : ''}
            ${dispQ.isDuplicateOf ? `<span class="pill-tag gold">🔁 Refuerzo de P#${dispQ.isDuplicateOf}</span>` : ''}
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span style="font-size:0.84rem; color:var(--text-muted); font-weight:600;">
              ${idx + 1} de ${total}
            </span>
            <button class="btn ${state.highlightClues ? 'btn-gold' : 'btn-outline'} btn-sm" onclick="toggleHighlightClues()" title="Subrayar automáticamente montos, plazos y palabras clave del caso">
              🖍️ Pistas Clave
            </button>
            <button class="btn btn-outline btn-sm" onclick="useFiftyFifty(${dispQ.id})" title="Descartar 2 opciones incorrectas (Técnica 50/50)">
              ✂️ 50/50 Descartar 2
            </button>
            <button class="btn ${window._podcastActive ? 'btn-success' : 'btn-outline'} btn-sm" onclick="togglePodcastMode()" title="Modo Podcast Manos Libres: lee automáticamente pregunta tras pregunta con su respuesta">
              ${window._podcastActive ? '🎧 Podcast Activo (Detener)' : '🎧 Modo Podcast'}
            </button>
            <button class="btn btn-outline btn-sm" onclick="speakCurrentQuestion(${dispQ.id})" title="Escuchar pregunta y explicación por voz">
              🔊 Escuchar
            </button>
            <button class="btn btn-outline btn-sm" onclick="stopSpeech()" title="Detener lectura por voz">
              ⏹️
            </button>
            <button class="btn btn-outline btn-sm" onclick="toggleBookmark(${dispQ.id})" title="Guardar en Mis Preguntas Difíciles">
              ${isBookmarked ? '⭐ Guardada' : '☆ Guardar'}
            </button>
          </div>
        </div>

        <div class="question-stem">
          ${dispQ.id}. ${formatQuestionStem(dispQ.question)}
        </div>

        ${renderSiglasHelperHtml(`${dispQ.concept} ${dispQ.question} ${(dispQ.options || []).map(o => o.text).join(' ')} ${dispQ.legalRef || ''}`, '🔤 ¿No conoces una sigla de esta pregunta? Toca aquí')}

        <div class="options-list">
          ${dispQ.options.map(opt => {
            let cls = 'option-btn';
            let inlineFeedbackHtml = '';
            const discardedList = (window._fiftyFiftyMap && window._fiftyFiftyMap[dispQ.id]) || [];
            const isDiscarded = !ansRecord && discardedList.includes(opt.letter);
            if (isDiscarded) {
              cls += ' discarded-5050';
              inlineFeedbackHtml = `
                <div class="option-inline-feedback feedback-other-wrong">
                  <strong>✂️ DESCARTADA POR 50/50 · ¿Por qué NO es esta?:</strong> ${escapeHtml(getSimpleOptionWhy(dispQ, opt))}
                </div>
              `;
            }

            if (ansRecord) {
              const isThisCorrect = opt.letter === dispQ.correct;
              const isUserChoice = opt.letter === dispSelected;
              const simpleReason = getSimpleOptionWhy(dispQ, opt);

              if (isThisCorrect) {
                cls += ' correct';
                inlineFeedbackHtml = `
                  <div class="option-inline-feedback feedback-correct">
                    <strong>${isUserChoice ? '🎉 ¡ACERTASTE! · ¿Por qué SÍ es esta?' : '✅ ESTA ES LA CORRECTA · ¿Por qué SÍ aplica?'}</strong><br/>
                    ${escapeHtml(simpleReason)}
                  </div>
                `;
              } else if (isUserChoice && !ansRecord.isCorrect) {
                cls += ' wrong';
                inlineFeedbackHtml = `
                  <div class="option-inline-feedback feedback-user-wrong">
                    <strong>❌ TE EQUIVOCASTE AQUÍ (TU ELECCIÓN) · ¿Por qué NO es esta?</strong><br/>
                    ${escapeHtml(simpleReason)}
                  </div>
                `;
              } else {
                inlineFeedbackHtml = `
                  <div class="option-inline-feedback feedback-other-wrong">
                    <strong>🚫 ¿Por qué NO es esta (${opt.letter})?:</strong> ${escapeHtml(simpleReason)}
                  </div>
                `;
              }
            }

            const canonicalL = opt.origLetter || opt.letter;
            return `
              <button class="${cls}" style="flex-direction:column; align-items:stretch;" onclick="answerTrainerQuestion(${dispQ.id}, '${canonicalL}')">
                <div style="display:flex; align-items:flex-start; gap:14px; width:100%;">
                  <span class="option-letter">${opt.letter}</span>
                  <span style="flex:1; font-weight:${ansRecord && opt.letter === dispQ.correct ? '700' : '500'}">${escapeHtml(opt.text)}</span>
                  ${ansRecord && opt.letter === dispQ.correct ? '<span style="font-weight:800; color:var(--success)">✓ Correcta</span>' : ''}
                  ${ansRecord && opt.letter === dispSelected && !ansRecord.isCorrect ? '<span style="font-weight:800; color:var(--danger)">✗ Tu elección</span>' : ''}
                </div>
                ${inlineFeedbackHtml}
              </button>
            `;
          }).join('')}
        </div>

        ${ansRecord ? `
          <div class="explanation-panel ${ansRecord.isCorrect ? 'is-correct' : 'is-wrong'}">
            <div class="explanation-status" style="color:${ansRecord.isCorrect ? 'var(--success)' : 'var(--danger)'}">
              ${ansRecord.isCorrect
                ? `🎉 ¡Muy bien, ${escapeHtml(state.userName)}! Acertaste con la alternativa ${dispQ.correct}`
                : `⚠️ Te equivocaste: Elegiste la alternativa ${dispSelected}, pero la correcta es la ${dispQ.correct}`
              }
            </div>

            ${!ansRecord.isCorrect && selectedOptObj && correctOptObj ? `
              <div class="diagnostic-grid">
                <div class="diagnostic-card diag-wrong">
                  <div style="font-weight:800; color:var(--danger); margin-bottom:6px;">
                    ❌ ¿Por qué NO era la ${selectedOptObj.letter}?
                  </div>
                  <div style="font-size:0.88rem; margin-bottom:6px;">
                    <strong>Marcaste:</strong> «${escapeHtml(selectedOptObj.text)}»
                  </div>
                  <div style="font-size:0.86rem; color:var(--text-main);">
                    ${escapeHtml(getSimpleOptionWhy(dispQ, selectedOptObj))}
                  </div>
                </div>

                <div class="diagnostic-card diag-right">
                  <div style="font-weight:800; color:var(--success); margin-bottom:6px;">
                    ✅ ¿Por qué la ${correctOptObj.letter} SÍ es la correcta?
                  </div>
                  <div style="font-size:0.88rem; margin-bottom:6px;">
                    <strong>Debiste marcar:</strong> «${escapeHtml(correctOptObj.text)}»
                  </div>
                  <div style="font-size:0.86rem; color:var(--text-main);">
                    ${escapeHtml(getSimpleOptionWhy(dispQ, correctOptObj))}
                  </div>
                </div>
              </div>
            ` : `
              <div class="diagnostic-card diag-right" style="margin-bottom:16px;">
                <div style="font-weight:800; color:var(--success); margin-bottom:6px;">
                  ✅ En palabras sencillas: ¿Por qué acertaste con la ${correctOptObj ? correctOptObj.letter : dispQ.correct}?
                </div>
                <div style="font-size:0.88rem; margin-bottom:6px;">
                  <strong>Respuesta elegida:</strong> «${escapeHtml(correctOptObj ? correctOptObj.text : '')}»
                </div>
                <div style="font-size:0.86rem; color:var(--text-main);">
                  ${escapeHtml(correctOptObj ? getSimpleOptionWhy(dispQ, correctOptObj) : '')}
                </div>
              </div>
            `}

            <div class="fija-alert" style="margin-top:10px;">
              💡 <strong>Regla de Oro para no fallar en el Examen OECE:</strong> ${escapeHtml(dispQ.examTip)}
            </div>

            <details style="margin-top:10px; background:var(--bg-elevated); padding:10px 14px; border-radius:8px; border:1px solid var(--border-color);">
              <summary style="cursor:pointer; font-weight:700; font-size:0.9rem; color:var(--primary);">
                📚 Ver fundamento legal detallado en la Ley N° 32069 (toca para abrir)
              </summary>
              <div class="explanation-text" style="margin-top:10px;">${escapeHtml(cleanLegalExplanation(dispQ))}</div>
            </details>
            <div class="legal-badge-box">
              <span>⚖️ <strong>Base Legal:</strong> ${escapeHtml(dispQ.legalRef)}</span>
              <button class="btn btn-outline btn-sm" style="margin-left:auto" onclick="openAcademyModule('${dispQ.module}')">
                📖 Ver teoría completa de este tema (${dispQ.module})
              </button>
            </div>
          </div>
        ` : `
          <div style="margin-top:18px; display:flex; align-items:center; justify-content:space-between; color:var(--text-muted); font-size:0.84rem;">
            <span>👆 Haz clic en una alternativa (o presiona las teclas A, B, C, D) para que te explique si está bien o por qué te equivocaste y el análisis de cada opción.</span>
            <button class="btn btn-outline btn-sm" onclick="answerTrainerQuestion(${currentQ.id}, '${currentQ.correct}')">
              👁️ Ver solución explicada
            </button>
          </div>
        `}

        <div style="margin-top:16px; padding:12px 16px; background:var(--bg-elevated); border:1px dashed var(--border-color); border-radius:8px;">
          <div style="font-size:0.8rem; font-weight:700; color:var(--accent); margin-bottom:6px;">
            📝 Mi Apunte Personal / Mnemotecnia para la Pregunta #${currentQ.id} (Se guarda automáticamente):
          </div>
          <input
            type="text"
            class="control-input"
            style="width:100%; background:var(--bg-surface);"
            placeholder="Escribe aquí tu resumen, palabra clave o truco para recordar esta pregunta..."
            value="${escapeHtml((state.notes && state.notes[currentQ.id]) || '')}"
            oninput="saveQuestionNote(${currentQ.id}, this.value)"
          />
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:24px; padding-top:18px; border-top:1px solid var(--border-color); flex-wrap:wrap; gap:10px;">
          <button class="btn btn-outline" ${idx === 0 ? 'disabled' : ''} onclick="stepTrainerQuestion(-1)">
            ← Anterior
          </button>

          <div style="display:flex; align-items:center; gap:6px; font-size:0.84rem;">
            <span>Ir a posición:</span>
            <input type="number" min="1" max="${total}" value="${idx + 1}" style="width:68px; padding:6px; border-radius:6px; border:1px solid var(--border-color); text-align:center;" onchange="jumpTrainerIndex(this.value - 1, ${total})" />
            <span>de ${total}</span>
            ${ansRecord ? `
              <button class="btn btn-outline btn-sm" onclick="clearSingleAnswer(${currentQ.id})" title="Volver a intentar esta pregunta en limpio">
                🔄 Reintentar
              </button>
            ` : ''}
          </div>

          <button class="btn btn-primary" ${idx >= total - 1 ? 'disabled' : ''} onclick="stepTrainerQuestion(1)">
            Siguiente Pregunta →
          </button>
        </div>
      </div>
    `;
  }

  window.updateTrainerFilter = function (key, val) {
    state.trainerFilter[key] = val;
    state.trainerFilter.currentIndex = 0;
    saveState();
    renderTrainer();
  };

  window.updateTrainerSearch = function (val) {
    state.trainerFilter.search = val;
    state.trainerFilter.currentIndex = 0;
    const filtered = getFilteredTrainerQuestions();
    const currentQ = filtered[0] || null;
    const ansRecord = currentQ ? state.answered[currentQ.id] : null;
    const isBookmarked = currentQ ? !!state.bookmarks[currentQ.id] : false;
    const modInfo = currentQ ? (window.OECE_MODULES || []).find(m => m.id === currentQ.module) : null;
    const stage = document.getElementById('trainerQuestionStage');
    if (stage) stage.innerHTML = renderTrainerStageHtml(filtered, currentQ, ansRecord, isBookmarked, modInfo);
  };

  window.resetTrainerFilters = function () {
    state.trainerFilter = { module: 'ALL', status: 'ALL', search: '', hideDuplicates: false, currentIndex: 0 };
    saveState();
    renderTrainer();
  };

  window.answerTrainerQuestion = function (qid, letter) {
    const q = (window.OECE_QUESTIONS || []).find(x => x.id === qid);
    if (!q) return;
    const isCorrect = letter === q.correct;
    const prev = state.answered[qid];
    state.answered[qid] = {
      selected: letter,
      isCorrect: isCorrect,
      attempts: (prev ? prev.attempts : 0) + 1
    };
    saveState();

    const filtered = getFilteredTrainerQuestions();
    const currentQ = filtered[state.trainerFilter.currentIndex] || q;
    const modInfo = (window.OECE_MODULES || []).find(m => m.id === currentQ.module);
    const stage = document.getElementById('trainerQuestionStage');
    if (stage) {
      stage.innerHTML = renderTrainerStageHtml(filtered, currentQ, state.answered[currentQ.id], !!state.bookmarks[currentQ.id], modInfo);
    }
  };

  window.toggleTrainerShuffle = function (checked) {
    state.shuffleTrainerOptions = !!checked;
    trainerShuffledOrder = {};
    window._fiftyFiftyMap = {};
    saveState();
    renderTrainer();
  };

  window.clearSingleAnswer = function (qid) {
    delete state.answered[qid];
    delete trainerShuffledOrder[qid];
    if (window._fiftyFiftyMap) delete window._fiftyFiftyMap[qid];
    saveState();
    renderTrainer();
  };

  window.toggleBookmark = function (qid) {
    state.bookmarks[qid] = !state.bookmarks[qid];
    if (!state.bookmarks[qid]) delete state.bookmarks[qid];
    saveState();
    renderTrainer();
  };

  window.stepTrainerQuestion = function (delta) {
    const filtered = getFilteredTrainerQuestions();
    const next = state.trainerFilter.currentIndex + delta;
    if (next >= 0 && next < filtered.length) {
      state.trainerFilter.currentIndex = next;
      saveState();
      renderTrainer();
    }
  };

  window.jumpTrainerIndex = function (idx, total) {
    const parsed = parseInt(idx, 10);
    if (!isNaN(parsed) && parsed >= 0 && parsed < total) {
      state.trainerFilter.currentIndex = parsed;
      saveState();
      renderTrainer();
    }
  };

  // 4. FLASHCARDS & CHEATSHEET
  // 4. FLASHCARDS & CHEATSHEET
  let flashcardShuffleEnabled = false;
  let flashcardShuffledOrder = [];

  function getActiveFlashcard(cards) {
    if (!cards || cards.length === 0) return { card: null, pos: 0 };
    if (!flashcardShuffleEnabled) {
      if (state.flashcardIndex >= cards.length) state.flashcardIndex = 0;
      return { card: cards[state.flashcardIndex], pos: state.flashcardIndex };
    }
    if (!flashcardShuffledOrder || flashcardShuffledOrder.length !== cards.length) {
      flashcardShuffledOrder = shuffleArray(cards.map((_, i) => i));
      state.flashcardIndex = 0;
    }
    if (state.flashcardIndex >= flashcardShuffledOrder.length) state.flashcardIndex = 0;
    return { card: cards[flashcardShuffledOrder[state.flashcardIndex]], pos: state.flashcardIndex };
  }

  window.toggleFlashcardShuffle = function () {
    const cards = window.OECE_FLASHCARDS || [];
    flashcardShuffleEnabled = !flashcardShuffleEnabled;
    if (flashcardShuffleEnabled) {
      flashcardShuffledOrder = shuffleArray(cards.map((_, i) => i));
      state.flashcardIndex = 0;
    }
    state.flashcardFlipped = false;
    renderFlashcards();
  };

  function renderFlashcards() {
    const container = document.getElementById('flashcardsContent');
    if (!container) return;

    const cards = window.OECE_FLASHCARDS || [];
    const cheats = window.OECE_CHEATSHEET || [];
    const fcData = getActiveFlashcard(cards);
    const card = fcData.card;

    container.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">⚡ Tarjetas de Memoria Rápida (Flashcards) y Tabla Maestra de Plazos</h2>
          <p style="font-size:0.88rem; color:var(--text-secondary)">Haz clic sobre la tarjeta para voltearla y memorizar los plazos, topes en Soles/UIT y reglas fijas del examen OECE.</p>
        </div>
        <button class="btn ${flashcardShuffleEnabled ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="toggleFlashcardShuffle()" title="Barajar tarjetas para evitar memorizar el orden">
          ${flashcardShuffleEnabled ? '🔀 Orden Aleatorio Activo (Re-mezclar)' : '🔀 Activar Orden Aleatorio'}
        </button>
      </div>

      <div class="flashcard-stage">
        <div class="flashcard-inner ${state.flashcardFlipped ? 'flipped' : ''}" onclick="flipFlashcard()">
          <div class="flashcard-cat">
            Tarjeta ${fcData.pos + 1} de ${cards.length}${flashcardShuffleEnabled ? ' (Aleatorio)' : ''} · ${card.category} ${state.flashcardFlipped ? '· RESPUESTA OFICIAL' : '· PREGUNTA CLAVE'}
          </div>
          <div class="flashcard-content">
            ${escapeHtml(state.flashcardFlipped ? card.back : card.front)}
          </div>
          <div class="flashcard-hint">
            🔄 Haz clic en cualquier parte de la tarjeta para ${state.flashcardFlipped ? 'volver a la pregunta' : 'revelar la respuesta'}
          </div>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:16px;">
          <button class="btn btn-outline" onclick="stepFlashcard(-1)">← Anterior Tarjeta</button>
          <button class="btn btn-primary" onclick="flipFlashcard()">🔄 Voltear Tarjeta</button>
          <button class="btn btn-outline" onclick="stepFlashcard(1)">Siguiente Tarjeta →</button>
        </div>
      </div>

      <div class="section-header" style="margin-top:36px;">
        <div>
          <h3 class="section-title">📐 Tabla Maestra de Plazos, Topes y Porcentajes (Ley N° 32069 y D.S. N° 009-2025-EF)</h3>
          <p style="font-size:0.86rem; color:var(--text-secondary)">Resumen ejecutivo de todos los números exactos evaluados en el Balotario Master 2026.</p>
        </div>
      </div>

      <div style="overflow-x:auto;">
        <table class="cheatsheet-table">
          <thead>
            <tr>
              <th>Fase / Materia</th>
              <th>Concepto / Supuesto Normativo</th>
              <th>Plazo / Tope / Regla Exacta</th>
            </tr>
          </thead>
          <tbody>
            ${cheats.map(c => `
              <tr>
                <td><span class="pill-tag">${escapeHtml(c.group)}</span></td>
                <td><strong>${escapeHtml(c.item)}</strong></td>
                <td style="color:var(--primary); font-weight:800;">${escapeHtml(c.value)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  window.flipFlashcard = function () {
    state.flashcardFlipped = !state.flashcardFlipped;
    renderFlashcards();
  };

  window.stepFlashcard = function (delta) {
    const cards = window.OECE_FLASHCARDS || [];
    state.flashcardIndex = (state.flashcardIndex + delta + cards.length) % cards.length;
    state.flashcardFlipped = false;
    renderFlashcards();
  };

  // 5. OFFICIAL EXAM SIMULATOR
  function renderSimulator() {
    const container = document.getElementById('simulatorContent');
    if (!container) return;

    if (!activeExam) {
      const modules = window.OECE_MODULES || [];
      const threshold = getLevelThreshold(state.targetLevel);
      container.innerHTML = `
        <div class="question-box" style="max-width:860px; margin:0 auto;">
          <div style="display:flex; align-items:center; gap:14px; margin-bottom:16px;">
            <div class="stat-icon" style="background:var(--primary-light); color:var(--primary); font-size:1.8rem;">⏱️</div>
            <div>
              <h2 class="section-title">Simulador de Examen de Certificación OECE – Ley N° 32069</h2>
              <p style="font-size:0.9rem; color:var(--text-secondary)">Entrena bajo presión de tiempo real. Al finalizar obtendrás tu calificación por competencias, revisión explicada y tu Certificado Digital de Aprobación.</p>
            </div>
          </div>

          <div style="background:var(--bg-elevated); border:1px solid var(--border-color); border-radius:var(--radius-md); padding:18px; margin-bottom:22px;">
            <h4 style="margin-bottom:8px;">🎯 Escala Oficial OECE (72 preguntas) vs. Meta de Entrenamiento:</h4>
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:10px; font-size:0.85rem;">
              <div style="padding:10px; background:var(--bg-surface); border-radius:8px; border-left:4px solid #3b82f6;">
                <strong>Nivel Básico:</strong> Oficial 30/72 (~42%) · Meta Simulador ≥ 58%
              </div>
              <div style="padding:10px; background:var(--bg-surface); border-radius:8px; border-left:4px solid #10b981;">
                <strong>Nivel Intermedio (Oficial de Compras):</strong> Oficial 43/72 (~60%) · Meta ≥ 70%
              </div>
              <div style="padding:10px; background:var(--bg-surface); border-radius:8px; border-left:4px solid #f59e0b;">
                <strong>Nivel Avanzado (Jefe DEC):</strong> Oficial 58/72 (~81%) · Meta ≥ 80%
              </div>
            </div>
            <label style="display:inline-flex; align-items:center; gap:8px; margin-top:14px; font-size:0.85rem; font-weight:700; color:#38bdf8; cursor:pointer; background:rgba(56,189,248,0.12); padding:8px 12px; border-radius:8px; border:1px solid rgba(56,189,248,0.35);">
              <input type="checkbox" ${state.shuffleExamOptions !== false ? 'checked' : ''} onchange="toggleExamShuffle(this.checked)" />
              🔀 Mezclar automáticamente el orden de alternativas A/B/C/D en cada pregunta (Evita memorizar posiciones)
            </label>
          </div>

          <h4 style="margin-bottom:12px;">Selecciona la modalidad de Simulacro:</h4>
          ${(() => {
            const wrongPoolCount = (window.OECE_QUESTIONS || []).filter(q => state.answered[q.id] && !state.answered[q.id].isCorrect).length;
            return `
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:16px; margin-bottom:24px;">
            <div class="module-card" style="border:2px solid #8b5cf6; background:linear-gradient(135deg, rgba(139,92,246,0.12), transparent);">
              <div>
                <span class="pill-tag" style="background:rgba(139,92,246,0.22); color:#c4b5fd;">🎯 Réplica Real SICAN · Sin Ayudas</span>
                <h3 style="margin-top:8px;">Simulacro Modo SICAN Estricto (72 Preg.)</h3>
                <p class="module-desc" style="margin-top:6px;">Estructura exacta del examen real: <strong>25 Act. Preparatorias + 22 Selección + 25 Ejecución</strong> en <strong>120 min</strong>, <strong>sin 50/50, sin pistas ni corrección inmediata</strong> hasta entregar + control de ritmo (~100s/preg).</p>
              </div>
              <button class="btn btn-primary" style="width:100%; background:#7c3aed" onclick="startExam(72, 120, 'STRICT_SICAN', '🎯 Simulacro Real SICAN Estricto (25-22-25)', false, true)">
                Iniciar Modo SICAN Real (72) →
              </button>
            </div>

            <div class="module-card" style="border:2px solid var(--primary);">
              <div>
                <span class="pill-tag">🏆 Estándar Oficial Guiado</span>
                <h3 style="margin-top:8px;">Simulacro Completo Guiado (72 Preguntas)</h3>
                <p class="module-desc" style="margin-top:6px;">72 preguntas aleatorias con <strong>corrección inmediata opcional, 50/50 y pistas</strong> para estudiar mientras practicas. Duración: <strong>120 minutos</strong>.</p>
              </div>
              <button class="btn btn-primary" style="width:100%" onclick="startExam(72, 120, 'ALL', 'Simulacro Oficial Guiado (72 preg.)')">
                Iniciar Examen Guiado (72) →
              </button>
            </div>

            <div class="module-card" style="border:2px solid #f59e0b;">
              <div>
                <span class="pill-tag gold">🔁 Cierra tus Brechas</span>
                <h3 style="margin-top:8px;">Simulacro Anti-Errores (${wrongPoolCount} Falladas)</h3>
                <p class="module-desc" style="margin-top:6px;">${wrongPoolCount > 0 ? `Rinde un examen cronometrado exclusivo con tus <strong>${wrongPoolCount} preguntas falladas</strong> (y alternativas mezcladas) para dominarlas antes del SICAN.` : 'Cuando registres preguntas falladas en el Entrenador o Simulacro, aparecerán aquí para reintentarlas.'}</p>
              </div>
              <button class="btn btn-gold" style="width:100%" ${wrongPoolCount === 0 ? 'disabled' : ''} onclick="startExam(Math.min(30, ${wrongPoolCount}), Math.max(10, Math.ceil(${wrongPoolCount} * 1.5)), 'MISTAKES_ONLY', '🔁 Simulacro Anti-Errores (Solo Falladas)')">
                ${wrongPoolCount > 0 ? `Repasar Mis ${Math.min(30, wrongPoolCount)} Falladas →` : 'Sin Errores Pendientes ✓'}
              </button>
            </div>

            <div class="module-card">
              <div>
                <span class="pill-tag green">⚡ Práctica Intensiva</span>
                <h3 style="margin-top:8px;">Medio Simulacro (36 Preguntas)</h3>
                <p class="module-desc" style="margin-top:6px;">Ideal para sesiones de estudio de 1 hora cubriendo todas las fases de la Ley N° 32069. Duración: <strong>60 minutos</strong>.</p>
              </div>
              <button class="btn btn-success" style="width:100%" onclick="startExam(36, 60, 'ALL', 'Medio Simulacro OECE (36 preg.)')">
                Iniciar Medio Simulacro (36) →
              </button>
            </div>

            <div class="module-card">
              <div>
                <span class="pill-tag gold">🚀 Evaluación Express</span>
                <h3 style="margin-top:8px;">Simulacro Rápido (20 Preguntas)</h3>
                <p class="module-desc" style="margin-top:6px;">Mide tu velocidad y precisión en <strong>30 minutos</strong> con 20 preguntas aleatorias del Balotario 2026.</p>
              </div>
              <button class="btn btn-gold" style="width:100%" onclick="startExam(20, 30, 'ALL', 'Simulacro Rápido (20 preg.)')">
                Iniciar Simulacro Rápido (20) →
              </button>
            </div>

            <div class="module-card" style="border:2px solid #10b981;">
              <div>
                <span class="pill-tag green">🎯 Especial Casuísticas</span>
                <h3 style="margin-top:8px;">Simulacro de Topes y Casuísticas (25 Preg.)</h3>
                <p class="module-desc" style="margin-top:6px;">Enfocado 100% en <strong>montos en S/, UIT, porcentajes, plazos legales y casos prácticos</strong> de entidades públicas. Duración: <strong>40 minutos</strong>.</p>
              </div>
              <button class="btn btn-primary" style="width:100%; background:#10b981" onclick="startExam(25, 40, 'TOPES_CASUISTICA', 'Simulacro Especial de Topes y Casuísticas')">
                Iniciar Simulacro Topes (25) →
              </button>
            </div>

            <div class="module-card" style="border:2px solid #0284c7;">
              <div>
                <span class="pill-tag" style="background:rgba(2,132,199,0.2); color:#38bdf8;">🌐 Portales Externos OECE / SICAN</span>
                <h3 style="margin-top:8px;">Simulacro Fijas Externas (35 Preguntas)</h3>
                <p class="module-desc" style="margin-top:6px;">Recopilación exclusiva de casuísticas reales extraídas de portales de preparación OECE/SICAN (Segmentación, Subsanación Art. 78, Retención 10% MYPE/480k/5M, Desierto, AGA y Topes). Duración: <strong>50 minutos</strong>.</p>
              </div>
              <button class="btn btn-primary" style="width:100%; background:#0284c7" onclick="startExam(35, 50, 'EXTERNAL_SIM', '🌐 Simulacro Portales Externos OECE / SICAN')">
                Iniciar Simulacro Externo (35) →
              </button>
            </div>

            <div class="module-card" style="border:2px solid #f59e0b; background:linear-gradient(135deg, rgba(245,158,11,0.12), transparent);">
              <div>
                <span class="pill-tag gold">💰 Bienes vs. Servicios</span>
                <h3 style="margin-top:8px;">Simulacro de Montos y Rangos (LP/CP Abreviada)</h3>
                <p class="module-desc" style="margin-top:6px;">Identifica <strong>de qué monto a qué monto</strong> corresponde Licitación Pública Abreviada, Concurso Público Abreviado, Ordinarios, Comparación de Precios, SIE y Contrato Menor.</p>
              </div>
              <button class="btn btn-gold" style="width:100%" onclick="openMontosSimulacro()">
                Practicar Montos Bienes y Serv. →
              </button>
            </div>

            <div class="module-card" style="border:2px solid #ef4444;">
              <div>
                <span class="pill-tag" style="background:rgba(239,68,68,0.2); color:#f87171;">🔥 Modo Muerte Súbita</span>
                <h3 style="margin-top:8px;">Reto Racha Perfecta (15 Sin Fallar)</h3>
                <p class="module-desc" style="margin-top:6px;">Intenta responder <strong>15 preguntas seguidas sin un solo error</strong>. Si fallas una, te corrige al instante explicándote la respuesta y puedes reiniciar la racha. Récord actual: <strong>🏆 ${state.bestSuddenDeathStreak || 0} seguidas</strong>.</p>
              </div>
              <button class="btn btn-primary" style="width:100%; background:#ef4444" onclick="startExam(15, 25, 'ALL', '🔥 Reto Muerte Súbita (15 Sin Errores)', true)">
                Iniciar Muerte Súbita (15) →
              </button>
            </div>
          </div>`;
          })()}

          <div style="border-top:1px solid var(--border-color); padding-top:18px; display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
            <span style="font-weight:700; font-size:0.9rem;">O rinde un Simulacro Especializado por Módulo (20 preguntas / 30 min):</span>
            <select id="simModuleSelect" class="control-select" style="flex:1; min-width:240px;">
              ${modules.map(m => `<option value="${m.id}">${m.code}: ${m.title}</option>`).join('')}
            </select>
            <button class="btn btn-outline" onclick="startModuleExam()">Iniciar por Módulo →</button>
          </div>
        </div>
      `;
      return;
    }

    if (activeExam.finished) {
      renderExamResults(container);
      return;
    }

    // Active Exam in progress
    const q = activeExam.questions[activeExam.currentIndex];
    const selected = activeExam.answers[q.id] || null;
    const isFlagged = !!activeExam.flagged[q.id];
    const answeredCount = Object.keys(activeExam.answers).length;
    const isStrict = !!activeExam.strictSican;
    if (typeof activeExam.instantFeedback === 'undefined') {
      activeExam.instantFeedback = !isStrict;
    }
    const showInstant = !isStrict && !!activeExam.instantFeedback && !!selected;
    const isSelectedCorrect = selected === q.correct;
    const qElapsed = activeExam.questionElapsedSec || 0;
    const paceColor = qElapsed >= 100 ? '#f87171' : (qElapsed >= 80 ? '#fbbf24' : '#38bdf8');
    const paceBg = qElapsed >= 100 ? 'rgba(239,68,68,0.18)' : (qElapsed >= 80 ? 'rgba(245,158,11,0.16)' : 'rgba(56,189,248,0.14)');

    const correctOptObj = q.options.find(o => o.letter === q.correct) || { text: '', why: '' };
    const selectedOptObj = q.options.find(o => o.letter === selected) || { text: '', why: '' };

    let liveCorrectCount = 0;
    let liveWrongCount = 0;
    activeExam.questions.forEach(item => {
      const a = activeExam.answers[item.id];
      if (a) {
        if (a === item.correct) liveCorrectCount++;
        else liveWrongCount++;
      }
    });

    container.innerHTML = `
      <div class="exam-layout">
        <div class="question-box">
          <div class="question-meta-bar">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span class="pill-tag">${escapeHtml(activeExam.title)}</span>
              <span class="pill-tag gold">Pregunta ${activeExam.currentIndex + 1} de ${activeExam.questions.length}</span>
              <span id="examPaceBadge" class="pill-tag" style="background:${paceBg}; color:${paceColor}; font-weight:800;">
                ⏱️ En esta preg.: ${qElapsed}s / ~100s
              </span>
              ${activeExam.suddenDeath ? `
                <span class="pill-tag" style="background:rgba(239,68,68,0.2); color:#f87171; font-weight:800;">
                  🔥 Racha Sin Errores: ${activeExam.currentStreak || 0} · 🏆 Récord: ${state.bestSuddenDeathStreak || 0}
                </span>
              ` : ''}
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              ${isStrict ? `
                <span class="pill-tag" style="background:rgba(139,92,246,0.2); color:#c4b5fd; font-weight:800;">
                  🎯 Modo SICAN Estricto (Sin pistas ni feedback hasta entregar)
                </span>
              ` : `
                <label style="display:inline-flex; align-items:center; gap:6px; font-size:0.8rem; font-weight:700; cursor:pointer; background:rgba(16,185,129,0.15); color:#34d399; padding:6px 10px; border-radius:6px; border:1px solid rgba(16,185,129,0.4);">
                  <input type="checkbox" ${activeExam.instantFeedback ? 'checked' : ''} onchange="toggleExamInstantFeedback(this.checked)" />
                  ⚡ Corrección Inmediata Activa
                </label>
                <button class="btn ${state.highlightClues ? 'btn-gold' : 'btn-outline'} btn-sm" onclick="toggleHighlightClues()" title="Resaltar montos, plazos y palabras gatillo del caso">
                  🖍️ Pistas Clave
                </button>
                <button class="btn btn-outline btn-sm" onclick="useFiftyFifty(${q.id})" title="Descartar 2 opciones trampa (50/50)">
                  ✂️ 50/50 Descartar 2
                </button>
              `}
              <button class="btn btn-outline btn-sm" onclick="speakCurrentQuestion(${q.id})" title="Escuchar pregunta en voz alta">
                🔊 Escuchar
              </button>
              <button class="btn btn-outline btn-sm" onclick="stopSpeech()" title="Detener voz">
                ⏹️
              </button>
              <button class="btn ${isFlagged ? 'btn-gold' : 'btn-outline'} btn-sm" onclick="toggleExamFlag(${q.id})">
                🚩 ${isFlagged ? 'Marcada' : 'Marcar'}
              </button>
            </div>
          </div>

          <div class="question-stem">
            ${activeExam.currentIndex + 1}. ${formatQuestionStem(q.question, isStrict)}
          </div>

          ${!isStrict ? renderSiglasHelperHtml(`${q.concept} ${q.question} ${(q.options || []).map(o => o.text).join(' ')}`, '🔤 ¿Qué significan las siglas de esta pregunta?') : ''}

          ${showInstant ? `
            <div class="option-inline-feedback ${isSelectedCorrect ? 'feedback-correct' : 'feedback-user-wrong'}" style="margin-bottom:16px; padding:14px 16px; font-size:0.95rem;">
              ${isSelectedCorrect ? `
                <div style="font-weight:800; font-size:1.04rem; margin-bottom:4px;">
                  🎉 ¡MUY BIEN, ACERTASTE AL INSTANTE! (Opción ${q.correct}) ${activeExam.suddenDeath ? `· 🔥 ¡Llevas ${activeExam.currentStreak || 1} seguida(s) sin fallar!` : ''}
                </div>
                <div><strong>🗣️ En palabras sencillas:</strong> ${escapeHtml(getSimpleOptionWhy(q, correctOptObj))}</div>
              ` : `
                <div style="font-weight:800; font-size:1.04rem; margin-bottom:6px;">
                  ${activeExam.suddenDeath ? '💥 ¡SE ROMPIÓ LA RACHA EN MUERTE SÚBITA! — ' : ''}❌ TE EQUIVOCASTE (Marcaste la ${selected}, pero la correcta es la ${q.correct})
                </div>
                <div style="margin-bottom:6px;">
                  <strong>🔴 ¿Por qué NO es la Opción ${selected} («${escapeHtml(selectedOptObj.text)}»)?:</strong><br/>
                  ${escapeHtml(getSimpleOptionWhy(q, selectedOptObj))}
                </div>
                <div style="padding-top:6px; border-top:1px dashed rgba(248,113,113,0.4); color:#34d399;">
                  <strong>✅ ¿Por qué SÍ es la Opción ${q.correct} («${escapeHtml(correctOptObj.text)}»)?:</strong><br/>
                  ${escapeHtml(getSimpleOptionWhy(q, correctOptObj))}
                </div>
              `}
              <div style="margin-top:10px; display:flex; justify-content:flex-end; gap:8px; flex-wrap:wrap;">
                ${activeExam.suddenDeath && !isSelectedCorrect ? `
                  <button class="btn btn-primary btn-sm" style="background:#ef4444" onclick="startExam(15, 25, 'ALL', '🔥 Reto Muerte Súbita (15 Sin Errores)', true)">
                    🔥 Reiniciar Racha Muerte Súbita desde 0
                  </button>
                ` : ''}
                ${activeExam.currentIndex < activeExam.questions.length - 1 ? `
                  <button class="btn btn-primary btn-sm" onclick="stepExamQuestion(1)">
                    ➡️ Entendido, Siguiente Pregunta →
                  </button>
                ` : `
                  <button class="btn btn-success btn-sm" onclick="finishExam()">
                    ✅ Entendido, Calificar Simulacro →
                  </button>
                `}
              </div>
            </div>
          ` : ''}

          <div class="options-list">
            ${q.options.map(opt => {
              let cls = 'option-btn';
              let inlineHtml = '';
              const discardedList = (window._fiftyFiftyMap && window._fiftyFiftyMap[q.id]) || [];
              const isDiscarded = !selected && discardedList.includes(opt.letter);
              const simpleOptWhy = getSimpleOptionWhy(q, opt);
              if (isDiscarded) {
                cls += ' discarded-5050';
                inlineHtml = `
                  <div class="option-inline-feedback feedback-other-wrong">
                    <strong>✂️ DESCARTADA POR 50/50 · ¿Por qué NO es esta?:</strong> ${escapeHtml(simpleOptWhy)}
                  </div>
                `;
              }
              if (showInstant) {
                if (opt.letter === q.correct) {
                  cls += ' correct';
                  inlineHtml = `
                    <div class="option-inline-feedback feedback-correct">
                      <strong>${selected === opt.letter ? '🎉 ¡ACERTASTE! · ¿Por qué SÍ es esta?' : '✅ ESTA ES LA CORRECTA · ¿Por qué SÍ aplica?'}</strong><br/>
                      ${escapeHtml(simpleOptWhy)}
                    </div>
                  `;
                } else if (opt.letter === selected) {
                  cls += ' wrong';
                  inlineHtml = `
                    <div class="option-inline-feedback feedback-user-wrong">
                      <strong>❌ TU ELECCIÓN INCORRECTA · ¿Por qué NO es esta?</strong><br/>
                      ${escapeHtml(simpleOptWhy)}
                    </div>
                  `;
                } else {
                  inlineHtml = `
                    <div class="option-inline-feedback feedback-other-wrong">
                      <strong>🚫 ¿Por qué NO es la opción ${opt.letter}?:</strong> ${escapeHtml(simpleOptWhy)}
                    </div>
                  `;
                }
              } else if (selected === opt.letter) {
                cls += ' selected';
              }

              return `
                <button class="${cls}" style="flex-direction:column; align-items:stretch;" onclick="selectExamOption(${q.id}, '${opt.letter}')">
                  <div style="display:flex; align-items:flex-start; gap:14px; width:100%;">
                    <span class="option-letter">${opt.letter}</span>
                    <span style="flex:1">${escapeHtml(opt.text)}</span>
                  </div>
                  ${inlineHtml}
                </button>
              `;
            }).join('')}
          </div>

          ${showInstant ? `
            <div class="explanation-panel ${isSelectedCorrect ? 'is-correct' : 'is-wrong'}">
              <div class="explanation-status" style="color:${isSelectedCorrect ? 'var(--success)' : 'var(--danger)'}">
                ${isSelectedCorrect
                  ? `✅ ¡Respuesta Correcta! Elegiste la opción ${q.correct}`
                  : `📌 Corrección Inmediata: Marcaste la opción ${selected}, pero la respuesta correcta es la ${q.correct}`
                }
              </div>
              <div class="fija-alert">💡 <strong>Regla de Oro para no volver a fallar:</strong> ${escapeHtml(q.examTip)}</div>
              <details style="margin-top:10px; background:var(--bg-elevated); padding:10px 14px; border-radius:8px; border:1px solid var(--border-color);">
                <summary style="cursor:pointer; font-weight:700; font-size:0.88rem; color:var(--primary);">
                  📚 Ver fundamento legal detallado en la Ley N° 32069 (toca para abrir)
                </summary>
                <div class="explanation-text" style="margin-top:10px;">${escapeHtml(cleanLegalExplanation(q))}</div>
              </details>
            </div>
          ` : ''}

          <div style="display:flex; justify-content:space-between; align-items:center; margin-top:28px; padding-top:18px; border-top:1px solid var(--border-color);">
            <button class="btn btn-outline" ${activeExam.currentIndex === 0 ? 'disabled' : ''} onclick="stepExamQuestion(-1)">
              ← Anterior
            </button>
            <span style="font-size:0.85rem; color:var(--text-muted)">
              Respondidas: <strong>${answeredCount} / ${activeExam.questions.length}</strong>
            </span>
            ${activeExam.currentIndex < activeExam.questions.length - 1 ? `
              <button class="btn btn-primary" onclick="stepExamQuestion(1)">
                Siguiente →
              </button>
            ` : `
              <button class="btn btn-success" onclick="finishExam()">
                ✅ Finalizar y Calificar Simulacro
              </button>
            `}
          </div>
        </div>

        <div class="exam-sidebar-panel">
          <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); font-weight:700; margin-bottom:6px; text-align:center;">
            Tiempo Restante
          </div>
          <div class="timer-box" id="examTimerDisplay">${formatSeconds(activeExam.remainingSec)}</div>

          ${activeExam.instantFeedback ? `
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:14px;">
              <div style="background:rgba(16,185,129,0.14); border:1px solid rgba(16,185,129,0.4); border-radius:8px; padding:8px; text-align:center;">
                <div style="font-size:0.7rem; color:#34d399; font-weight:700;">✅ ACIERTOS</div>
                <div style="font-size:1.2rem; font-weight:800; color:#34d399;">${liveCorrectCount}</div>
              </div>
              <div style="background:rgba(239,68,68,0.14); border:1px solid rgba(239,68,68,0.4); border-radius:8px; padding:8px; text-align:center;">
                <div style="font-size:0.7rem; color:#f87171; font-weight:700;">❌ ERRORES</div>
                <div style="font-size:1.2rem; font-weight:800; color:#f87171;">${liveWrongCount}</div>
              </div>
            </div>
          ` : ''}

          <div style="font-size:0.8rem; font-weight:700; margin-bottom:8px; display:flex; justify-content:space-between;">
            <span>Navegador de Preguntas</span>
            <span>${answeredCount}/${activeExam.questions.length}</span>
          </div>
          <div class="question-palette">
            ${activeExam.questions.map((item, i) => {
              let cls = 'palette-btn';
              let customStyle = '';
              if (i === activeExam.currentIndex) cls += ' current';
              const ans = activeExam.answers[item.id];
              if (activeExam.flagged[item.id]) {
                cls += ' flagged';
              } else if (ans) {
                if (activeExam.instantFeedback) {
                  if (ans === item.correct) {
                    customStyle = 'background:#10b981; color:#fff; border-color:#059669;';
                  } else {
                    customStyle = 'background:#ef4444; color:#fff; border-color:#dc2626;';
                  }
                } else {
                  cls += ' answered';
                }
              }
              return `<button class="${cls}" style="${customStyle}" onclick="jumpExamQuestion(${i})">${i + 1}</button>`;
            }).join('')}
          </div>

          <div style="display:flex; flex-direction:column; gap:8px;">
            <button class="btn btn-success" style="width:100%" onclick="finishExam()">
              ✅ Entregar y Calificar Examen
            </button>
            <button class="btn btn-outline btn-sm" style="width:100%; color:var(--danger)" onclick="cancelExam()">
              ✖ Cancelar Simulacro
            </button>
          </div>
        </div>
      </div>
    `;
  }

  window.startModuleExam = function () {
    const sel = document.getElementById('simModuleSelect');
    const modId = sel ? sel.value : 'M1';
    const mod = (window.OECE_MODULES || []).find(m => m.id === modId);
    startExam(20, 30, modId, `Simulacro ${mod ? mod.code : modId}`);
  };

  window.toggleExamShuffle = function (checked) {
    state.shuffleExamOptions = !!checked;
    saveState();
    renderSimulator();
  };

  window.startExam = function (count, durationMin, moduleFilter, title, suddenDeath, strictSican) {
    const isStrict = !!strictSican || moduleFilter === 'STRICT_SICAN';
    let basePool = (window.OECE_QUESTIONS || []).filter(q => q.isDuplicateOf === null);
    let pickedList = [];

    if (moduleFilter === 'STRICT_SICAN') {
      const prep = shuffleArray(basePool.filter(q => ['M1', 'M2', 'M3', 'M4'].includes(q.module))).slice(0, 25);
      const sel = shuffleArray(basePool.filter(q => ['M5', 'M6'].includes(q.module))).slice(0, 22);
      const exec = shuffleArray(basePool.filter(q => ['M7', 'M8'].includes(q.module))).slice(0, 25);
      pickedList = [...prep, ...sel, ...exec];
      if (pickedList.length < 72) {
        const usedIds = new Set(pickedList.map(x => x.id));
        const extra = shuffleArray(basePool.filter(x => !usedIds.has(x.id))).slice(0, 72 - pickedList.length);
        pickedList = [...pickedList, ...extra];
      }
    } else {
      let pool = basePool;
      if (moduleFilter === 'TOPES_CASUISTICA') {
        pool = (window.OECE_QUESTIONS || []).filter(q => isTopeOrCasuisticaQuestion(q));
      } else if (moduleFilter === 'EXTERNAL_SIM') {
        pool = (window.OECE_QUESTIONS || []).filter(q => q.isExternalSim || q.isWebFija);
      } else if (moduleFilter === 'WEB_FIJAS') {
        pool = (window.OECE_QUESTIONS || []).filter(q => q.isWebFija || isTopeOrCasuisticaQuestion(q));
      } else if (moduleFilter === 'MISTAKES_ONLY') {
        const wrongPool = (window.OECE_QUESTIONS || []).filter(q => state.answered[q.id] && !state.answered[q.id].isCorrect);
        if (wrongPool.length > 0) pool = wrongPool;
      } else if (moduleFilter !== 'ALL') {
        pool = (window.OECE_QUESTIONS || []).filter(q => q.module === moduleFilter);
      }
      pickedList = shuffleArray(pool).slice(0, Math.min(count, pool.length));
    }

    const letters = ['A', 'B', 'C', 'D'];
    const chosen = pickedList.map(q => {
      if (state.shuffleExamOptions === false || !Array.isArray(q.options)) return q;
      const mixed = shuffleArray(q.options);
      const newOpts = mixed.map((o, idx) => Object.assign({}, o, {
        origLetter: o.origLetter || o.letter,
        letter: letters[idx] || o.letter
      }));
      const winOpt = newOpts.find(o => o.isCorrect || o.origLetter === q.correct) || newOpts[0];
      let newExp = q.explanation || '';
      if (q.correct && winOpt) {
        newExp = newExp.replace(new RegExp(`Respuesta Correcta:\\s*${q.correct}\\)`, 'g'), `Respuesta Correcta: ${winOpt.letter})`);
      }
      return Object.assign({}, q, {
        origCorrect: q.correct,
        correct: winOpt ? winOpt.letter : q.correct,
        options: newOpts,
        explanation: newExp
      });
    });

    window._fiftyFiftyMap = {};

    activeExam = {
      id: 'OECE-' + Date.now().toString(36).toUpperCase(),
      title,
      questions: chosen,
      answers: {},
      flagged: {},
      currentIndex: 0,
      durationSec: durationMin * 60,
      remainingSec: durationMin * 60,
      questionElapsedSec: 0,
      instantFeedback: !isStrict,
      strictSican: isStrict,
      suddenDeath: !!suddenDeath,
      currentStreak: 0,
      finished: false,
      result: null
    };

    if (examTimerInterval) clearInterval(examTimerInterval);
    examTimerInterval = setInterval(() => {
      if (!activeExam || activeExam.finished) {
        clearInterval(examTimerInterval);
        return;
      }
      activeExam.remainingSec--;
      activeExam.questionElapsedSec = (activeExam.questionElapsedSec || 0) + 1;
      const timerEl = document.getElementById('examTimerDisplay');
      if (timerEl) timerEl.textContent = formatSeconds(activeExam.remainingSec);
      const paceEl = document.getElementById('examPaceBadge');
      if (paceEl) {
        const qe = activeExam.questionElapsedSec;
        paceEl.textContent = `⏱️ En esta preg.: ${qe}s / ~100s${qe >= 100 ? ' (¡Avanza!)' : ''}`;
        if (qe >= 100) {
          paceEl.style.background = 'rgba(239,68,68,0.18)';
          paceEl.style.color = '#f87171';
        } else if (qe >= 80) {
          paceEl.style.background = 'rgba(245,158,11,0.16)';
          paceEl.style.color = '#fbbf24';
        }
      }
      if (activeExam.remainingSec <= 0) {
        clearInterval(examTimerInterval);
        finishExam(true);
      }
    }, 1000);

    renderSimulator();
  };

  window.selectExamOption = function (qid, letter) {
    if (!activeExam || activeExam.finished) return;
    const prevAns = activeExam.answers[qid];
    activeExam.answers[qid] = letter;
    const q = activeExam.questions.find(item => item.id === qid);
    if (q) {
      const isOk = letter === q.correct;
      if (!prevAns && activeExam.suddenDeath) {
        if (isOk) {
          activeExam.currentStreak = (activeExam.currentStreak || 0) + 1;
          if (activeExam.currentStreak > (state.bestSuddenDeathStreak || 0)) {
            state.bestSuddenDeathStreak = activeExam.currentStreak;
          }
        } else {
          activeExam.currentStreak = 0;
        }
      }
      const chosenOpt = (q.options || []).find(o => o.letter === letter);
      const canonicalLetter = (chosenOpt && chosenOpt.origLetter) || letter;
      state.answered[qid] = {
        selected: canonicalLetter,
        isCorrect: isOk,
        attempts: (state.answered[qid] ? state.answered[qid].attempts : 0) + 1
      };
      saveState();
    }
    renderSimulator();
  };

  window.toggleExamInstantFeedback = function (checked) {
    if (!activeExam || activeExam.finished || activeExam.strictSican) return;
    activeExam.instantFeedback = !!checked;
    renderSimulator();
  };

  window.toggleExamFlag = function (qid) {
    if (!activeExam || activeExam.finished) return;
    activeExam.flagged[qid] = !activeExam.flagged[qid];
    renderSimulator();
  };

  window.stepExamQuestion = function (delta) {
    if (!activeExam) return;
    const next = activeExam.currentIndex + delta;
    if (next >= 0 && next < activeExam.questions.length) {
      activeExam.currentIndex = next;
      activeExam.questionElapsedSec = 0;
      renderSimulator();
    }
  };

  window.jumpExamQuestion = function (idx) {
    if (!activeExam) return;
    activeExam.currentIndex = idx;
    activeExam.questionElapsedSec = 0;
    renderSimulator();
  };

  window.cancelExam = function () {
    if (examTimerInterval) clearInterval(examTimerInterval);
    activeExam = null;
    renderSimulator();
  };

  window.finishExam = function (autoByTimeout) {
    if (!activeExam || activeExam.finished) return;
    if (examTimerInterval) clearInterval(examTimerInterval);

    let correctCount = 0;
    activeExam.questions.forEach(q => {
      const sel = activeExam.answers[q.id];
      const isOk = sel === q.correct;
      if (isOk) correctCount++;
      if (sel) {
        const chosenOpt = (q.options || []).find(o => o.letter === sel);
        const canonicalSel = (chosenOpt && chosenOpt.origLetter) || sel;
        state.answered[q.id] = {
          selected: canonicalSel,
          isCorrect: isOk,
          attempts: (state.answered[q.id] ? state.answered[q.id].attempts : 0) + 1
        };
      }
    });

    const total = activeExam.questions.length;
    const scorePct = Math.round((correctCount / total) * 100);
    const levelAchieved = evaluateCertLevel(scorePct);
    const usedSec = activeExam.durationSec - Math.max(0, activeExam.remainingSec);

    const record = {
      id: activeExam.id,
      date: new Date().toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
      mode: activeExam.title,
      total,
      correct: correctCount,
      scorePct,
      levelAchieved,
      durationSec: usedSec
    };

    activeExam.finished = true;
    activeExam.result = record;
    state.examHistory.unshift(record);
    saveState();
    renderSimulator();
  };

  function renderExamResults(container) {
    const res = activeExam.result;
    const passed = res.scorePct >= 58;

    container.innerHTML = `
      <div class="question-box" style="text-align:center; border-top:6px solid ${passed ? 'var(--success)' : 'var(--danger)'}">
        <div style="font-size:3rem; margin-bottom:8px;">${passed ? '🏆' : '📚'}</div>
        <span class="pill-tag ${passed ? 'green' : ''}">Código de Evaluación: ${res.id}</span>
        <h2 style="font-size:1.75rem; margin:10px 0 6px;">
          ${passed ? `¡Felicitaciones, ${escapeHtml(state.userName)}! Simulacro Aprobado` : 'Simulacro Finalizado · Sigue Reforzando'}
        </h2>
        <p style="color:var(--text-secondary); margin-bottom:20px;">
          Obtuviste <strong>${res.correct} de ${res.total}</strong> respuestas correctas (<strong>${res.scorePct}%</strong>) en ${formatSeconds(res.durationSec)}.
          Nivel OECE alcanzado en esta prueba: <strong style="color:var(--primary)">${res.levelAchieved}</strong>.
        </p>

        <div style="display:flex; justify-content:center; gap:12px; flex-wrap:wrap;">
          ${passed ? `
            <button class="btn btn-gold" onclick="switchView('certificate')">
              🎓 Ver e Imprimir mi Certificado OECE →
            </button>
          ` : ''}
          <button class="btn btn-primary" onclick="cancelExam()">
            🔄 Configurar Nuevo Simulacro
          </button>
          <button class="btn btn-outline" onclick="practiceMistakes()">
            🧠 Repasar Preguntas Falladas
          </button>
        </div>
      </div>

      <div class="section-header" style="margin-top:28px;">
        <h3 class="section-title">📋 Revisión Detallada Pregunta por Pregunta con Sustento Legal</h3>
      </div>

      ${activeExam.questions.map((q, idx) => {
        const userAns = activeExam.answers[q.id] || null;
        const isOk = userAns === q.correct;

        return `
          <div class="question-box" style="border-left:5px solid ${isOk ? 'var(--success)' : 'var(--danger)'}">
            <div style="display:flex; justify-content:space-between; margin-bottom:8px; flex-wrap:wrap; gap:8px;">
              <span class="pill-tag">Pregunta ${idx + 1} (Balotario #${q.id}) · ${escapeHtml(q.concept)}</span>
              <span style="font-weight:800; color:${isOk ? 'var(--success)' : 'var(--danger)'}">
                ${isOk
                  ? `✅ ¡Acertaste! Elegiste la opción ${q.correct}`
                  : (userAns ? `❌ Te equivocaste (Elegiste la ${userAns} y la correcta era la ${q.correct})` : `⚪ Sin responder (La correcta era la ${q.correct})`)
                }
              </span>
            </div>
            <div style="font-weight:700; font-size:1.05rem; margin-bottom:14px;">
              ${escapeHtml(q.question)}
            </div>

            ${renderSiglasHelperHtml(`${q.concept} ${q.question} ${(q.options || []).map(o => o.text).join(' ')} ${q.legalRef || ''}`, '🔤 Significado de las siglas en esta pregunta')}

            <div style="display:flex; flex-direction:column; gap:8px; margin-bottom:14px;">
              ${q.options.map(opt => {
                const isThisCorrect = opt.letter === q.correct;
                const isUserChoice = opt.letter === userAns;
                let boxCls = 'feedback-other-wrong';
                let titleBadge = `🚫 Opción ${opt.letter} (Incorrecta):`;

                if (isThisCorrect) {
                  boxCls = 'feedback-correct';
                  titleBadge = isUserChoice
                    ? `🎉 Opción ${opt.letter} (TU RESPUESTA · ¡CORRECTA!):`
                    : `✅ Opción ${opt.letter} (RESPUESTA CORRECTA):`;
                } else if (isUserChoice) {
                  boxCls = 'feedback-user-wrong';
                  titleBadge = `❌ Opción ${opt.letter} (TU ELECCIÓN · ¿Por qué te equivocaste?):`;
                }

                return `
                  <div class="option-inline-feedback ${boxCls}" style="margin-top:0;">
                    <div style="font-weight:700; margin-bottom:3px;">${titleBadge} «${escapeHtml(opt.text)}»</div>
                    <div>${escapeHtml(getSimpleOptionWhy(q, opt))}</div>
                  </div>
                `;
              }).join('')}
            </div>

            ${q.examTip ? `
              <div class="fija-alert" style="margin-bottom:8px;">
                💡 <strong>Regla de Oro:</strong> ${escapeHtml(q.examTip)}
              </div>
            ` : ''}
            <details style="background:var(--bg-elevated); padding:10px 14px; border-radius:8px; font-size:0.86rem;">
              <summary style="cursor:pointer; font-weight:700; color:var(--primary);">📚 Ver sustento normativo completo (toca para abrir)</summary>
              <div style="margin-top:8px; white-space:pre-line;">${escapeHtml(cleanLegalExplanation(q))}</div>
            </details>
          </div>
        `;
      }).join('')}
    `;
  }

  // 6. CERTIFICATE & HISTORY
  function renderCertificate() {
    const container = document.getElementById('certificateContent');
    if (!container) return;

    const stats = computeGlobalStats();
    const bestExam = state.examHistory.reduce((best, cur) => (!best || cur.scorePct > best.scorePct ? cur : best), null);
    const certScore = bestExam ? bestExam.scorePct : (stats.totalAnswered >= 10 ? stats.accuracy : 85);
    const certLevel = evaluateCertLevel(certScore) === 'En Proceso' ? state.targetLevel : evaluateCertLevel(certScore);
    const certCode = bestExam ? bestExam.id : 'OECE-32069-2026-CERT';
    const certDate = bestExam ? bestExam.date : new Date().toLocaleDateString('es-PE', { day: '2-digit', month: 'long', year: 'numeric' });

    container.innerHTML = `
      <div class="section-header no-print">
        <div>
          <h2 class="section-title">🎓 Mi Certificación de Preparación OECE & Historial de Simulacros</h2>
          <p style="font-size:0.88rem; color:var(--text-secondary)">Certificado digital personalizable listo para imprimir o guardar en PDF como constancia de dominio de la Ley N° 32069 y su Reglamento D.S. N° 009-2025-EF.</p>
        </div>
        <button class="btn btn-primary" onclick="window.print()">
          🖨️ Imprimir / Guardar Certificado en PDF
        </button>
      </div>

      <div class="certificate-container">
        <div class="cert-seal">🏛️</div>
        <div class="cert-header">PROGRAMA ESPECIALIZADO DE PREPARACIÓN Y CERTIFICACIÓN PÚBLICA</div>
        <div class="cert-title">CERTIFICADO DE COMPETENCIA OECE</div>
        <div style="font-size:0.95rem; color:#475569;">Se otorga la presente certificación a:</div>
        <div class="cert-recipient">${escapeHtml(state.userName || 'PARTICIPANTE OECE')}</div>
        <div class="cert-body">
          Por haber acreditado satisfactoriamente el dominio teórico y práctico del <strong>Nuevo Marco Normativo de la Ley N° 32069 – Ley General de Contrataciones Públicas</strong> y su <strong>Reglamento aprobado por Decreto Supremo N° 009-2025-EF</strong>, abarcando las competencias de <em>Actuaciones Preparatorias, PLADICOP, Procedimientos de Selección, Ejecución Contractual, JPRD, Arbitraje, Régimen Sancionador (TCP), Contrataciones de Emergencia y Mecanismos Diferenciados de Adquisición (MDA)</em>.
        </div>

        <div style="display:inline-flex; gap:24px; flex-wrap:wrap; justify-content:center; background:#f8fafc; border:1px solid #cbd5e1; padding:14px 28px; border-radius:10px; margin-bottom:10px;">
          <div>
            <div style="font-size:0.72rem; text-transform:uppercase; color:#64748b; font-weight:700;">NIVEL ALCANZADO</div>
            <div style="font-size:1.15rem; font-weight:800; color:#1e3a8a;">NIVEL ${certLevel.toUpperCase()}</div>
          </div>
          <div>
            <div style="font-size:0.72rem; text-transform:uppercase; color:#64748b; font-weight:700;">CALIFICACIÓN OBTENIDA</div>
            <div style="font-size:1.15rem; font-weight:800; color:#059669;">${certScore}% DE EFECTIVIDAD</div>
          </div>
          <div>
            <div style="font-size:0.72rem; text-transform:uppercase; color:#64748b; font-weight:700;">CÓDIGO DE VERIFICACIÓN</div>
            <div style="font-size:1.05rem; font-weight:800; color:#0f172a; font-family:monospace;">${certCode}</div>
          </div>
        </div>

        <div class="cert-signatures">
          <div class="cert-sig-block">
            <strong>Dirección Académica OECE 360°</strong><br/>
            Ley N° 32069 & D.S. N° 009-2025-EF
          </div>
          <div class="cert-sig-block">
            <strong>Fecha de Emisión</strong><br/>
            ${certDate}
          </div>
        </div>
      </div>

      <div class="no-print" style="margin-top:32px;">
        <h3 class="section-title" style="margin-bottom:14px;">📊 Historial de Simulacros Rendidos (${state.examHistory.length})</h3>
        ${state.examHistory.length === 0 ? `
          <div class="question-box" style="text-align:center; padding:28px;">
            <p style="color:var(--text-secondary); margin-bottom:12px;">Aún no has finalizado ningún simulacro cronometrado. ¡Rinde tu primer simulacro para registrar tu puntaje oficial en el certificado!</p>
            <button class="btn btn-primary" onclick="switchView('simulator')">Ir al Simulador de Examen →</button>
          </div>
        ` : `
          <div style="overflow-x:auto;">
            <table class="cheatsheet-table">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Fecha y Hora</th>
                  <th>Modalidad</th>
                  <th>Resultado</th>
                  <th>Puntaje (%)</th>
                  <th>Nivel OECE</th>
                </tr>
              </thead>
              <tbody>
                ${state.examHistory.map(h => `
                  <tr>
                    <td style="font-family:monospace; font-weight:700;">${h.id}</td>
                    <td>${h.date}</td>
                    <td>${escapeHtml(h.mode)}</td>
                    <td><strong>${h.correct} / ${h.total}</strong></td>
                    <td style="font-weight:800; color:${h.scorePct >= 58 ? 'var(--success)' : 'var(--danger)'}">${h.scorePct}%</td>
                    <td><span class="pill-tag ${h.scorePct >= 70 ? 'green' : 'gold'}">${h.levelAchieved}</span></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>

      ${(() => {
        const mStats = mergeMontosStats(state.montosStats);
        const mHist = Array.isArray(state.montosHistory) ? state.montosHistory : [];
        const cats = [
          { key: 'BIENES', label: '📦 Topes Bienes', color: '#38bdf8' },
          { key: 'SERVICIOS', label: '🛠️ Topes Servicios', color: '#10b981' },
          { key: 'OBRAS', label: '🏗️ Obras vs. Consultoría', color: '#a78bfa' },
          { key: 'DOCS_PAGOS', label: '📄 Documentos y Pagos', color: '#f59e0b' },
          { key: 'SECUENCIA', label: '🗓️ Secuencia y Fechas', color: '#ec4899' }
        ];
        const mPct = mStats.solved > 0 ? Math.round((mStats.correct / mStats.solved) * 100) : 0;

        return `
          <div class="no-print" style="margin-top:32px;">
            <div class="section-header" style="margin-bottom:14px;">
              <div>
                <h3 class="section-title">💰 Dominio Permanente: Montos, Obras, Documentos y Secuencia</h3>
                <p style="font-size:0.85rem; color:var(--text-secondary);">Acumulado guardado automáticamente: <strong>${mStats.correct}/${mStats.solved} aciertos (${mPct}%)</strong> · Mejor racha: <strong>🔥 ${mStats.bestStreak}</strong></p>
              </div>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button class="btn btn-outline btn-sm" onclick="exportProgressFile()">💾 Descargar .json</button>
                <button class="btn btn-outline btn-sm" onclick="triggerImportProgressFile()">📂 Cargar .json</button>
                <button class="btn btn-gold btn-sm" onclick="openMontosSimulacro()">🎯 Practicar Montos →</button>
              </div>
            </div>

            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(175px, 1fr)); gap:10px; margin-bottom:18px;">
              ${cats.map(c => {
                const st = mStats.byCategory[c.key] || { solved: 0, correct: 0 };
                const cp = st.solved > 0 ? Math.round((st.correct / st.solved) * 100) : 0;
                return `
                  <div style="background:var(--bg-surface); border:1px solid var(--border-color); border-top:3px solid ${c.color}; border-radius:10px; padding:12px;">
                    <div style="font-size:0.78rem; font-weight:800; color:${c.color};">${c.label}</div>
                    <div style="font-size:1.15rem; font-weight:900; margin:4px 0;">${cp}%</div>
                    <div style="font-size:0.78rem; color:var(--text-secondary);">${st.correct} / ${st.solved} aciertos</div>
                  </div>
                `;
              }).join('')}
            </div>

            ${mHist.length > 0 ? `
              <h4 style="margin-bottom:10px;">📋 Simulacros Evaluados de Montos Guardados (${mHist.length})</h4>
              <div style="overflow-x:auto;">
                <table class="cheatsheet-table">
                  <thead>
                    <tr>
                      <th>Código</th>
                      <th>Fecha</th>
                      <th>Enfoque</th>
                      <th>UIT</th>
                      <th>Resultado</th>
                      <th>Nota (%)</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${mHist.map(mh => `
                      <tr>
                        <td style="font-family:monospace; font-weight:700;">${escapeHtml(mh.id)}</td>
                        <td>${escapeHtml(mh.date)}</td>
                        <td>${escapeHtml(mh.modeLabel)}</td>
                        <td>${escapeHtml(mh.uitYear)}</td>
                        <td><strong>${mh.correct} / ${mh.total}</strong></td>
                        <td style="font-weight:800; color:${mh.scorePct >= 70 ? 'var(--success)' : (mh.scorePct >= 58 ? '#fbbf24' : 'var(--danger)')}">${mh.scorePct}%</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : ''}
          </div>
        `;
      })()}
    `;
  }

  // UTILITIES
  function formatSeconds(sec) {
    const s = Math.max(0, sec);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  window.updateUserName = function (val) {
    state.userName = val.trim() || 'PARTICIPANTE OECE';
    saveState();
  };

  window.updateTargetLevel = function (val) {
    state.targetLevel = val;
    saveState();
    const activeSection = document.querySelector('.view-section.active');
    if (activeSection && activeSection.id === 'view-dashboard') renderDashboard();
  };

  function updateThemeButtonLabel() {
    const btn = document.getElementById('topbarThemeBtn');
    if (btn) {
      btn.innerHTML = state.theme === 'dark' ? '🌙 Modo Oscuro Activo' : '☀️ Modo Claro Activo';
    }
  }

  window.toggleTheme = function () {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', state.theme);
    updateThemeButtonLabel();
    saveState();
  };

  window.resetAllProgress = function () {
    if (!confirm('¿Estás seguro de que deseas reiniciar tus estadísticas de respuestas y simulacros?')) return;
    const name = state.userName;
    state = JSON.parse(JSON.stringify(defaultState));
    state.userName = name;
    saveState();
    renderDashboard();
  };

  window.toggleMobileSidebar = function () {
    const sb = document.getElementById('sidebar');
    if (sb) sb.classList.toggle('open');
  };

  window.togglePlanDay = function (dayId, checked) {
    state.plan7Days = state.plan7Days || {};
    state.plan7Days[dayId] = !!checked;
    saveState();
    renderDashboard();
  };

  window.toggleHighlightClues = function () {
    state.highlightClues = !state.highlightClues;
    saveState();
    const activeSection = document.querySelector('.view-section.active');
    if (activeSection && activeSection.id === 'view-simulator') {
      renderSimulator();
    } else {
      renderTrainer();
    }
  };

  function formatQuestionStem(rawText, forceNoClues) {
    const safe = escapeHtml(rawText || '');
    if (forceNoClues || !state.highlightClues) return safe;
    return safe.replace(
      /(\b\d+\s*(?:UIT|días\s+hábiles|días\s+calendario|años|meses|%)|S\/\s*[\d,.\s]+|\b(?:PLADICOP|JPRD|TCP|DEC|Contrato\s+Menor|Licitación\s+Pública(?:\s+Abreviada)?|Concurso\s+Público(?:\s+Abreviado)?|Situación\s+de\s+Emergencia|Contraloría|fraccionamiento|silencio\s+positivo|aprobación\s+automática|vicios\s+ocultos)\b)/gi,
      '<mark style="background:rgba(251,191,36,0.28); color:#fde68a; padding:1px 5px; border-radius:4px; font-weight:800;">$1</mark>'
    );
  }

  window._fiftyFiftyMap = {};
  window.useFiftyFifty = function (qid) {
    const activeSection = document.querySelector('.view-section.active');
    const inSim = activeSection && activeSection.id === 'view-simulator' && activeExam;
    if (inSim && activeExam.strictSican) return;
    let q = inSim
      ? activeExam.questions.find(item => item.id === qid)
      : getTrainerPreparedQuestion((window.OECE_QUESTIONS || []).find(item => item.id === qid));
    if (!q) return;
    const wrongLetters = q.options.filter(o => o.letter !== q.correct).map(o => o.letter);
    const shuffled = shuffleArray(wrongLetters);
    window._fiftyFiftyMap[qid] = shuffled.slice(0, 2);

    if (inSim) {
      renderSimulator();
    } else {
      renderTrainer();
    }
  };

  window.exportProgressCode = function () {
    try {
      const code = btoa(unescape(encodeURIComponent(JSON.stringify(state))));
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code);
        alert('✅ ¡Código de progreso copiado al portapapeles! Envíatelo por WhatsApp a tu celular y pégalo con el botón «📥 Pegar Progreso».');
      } else {
        prompt('Copia este código y pégalo en tu celular:', code);
      }
    } catch (e) {
      alert('No se pudo generar el código de sincronización.');
    }
  };

  window.importProgressCode = function () {
    const code = prompt('📥 Pega aquí el código de progreso que copiaste desde tu PC o Celular:');
    if (!code || !code.trim()) return;
    try {
      const parsed = JSON.parse(decodeURIComponent(escape(atob(code.trim()))));
      if (parsed && typeof parsed === 'object') {
        state = Object.assign({}, defaultState, parsed, {
          trainerFilter: Object.assign({}, defaultState.trainerFilter, parsed.trainerFilter || {}),
          montosStats: mergeMontosStats(parsed.montosStats),
          montosHistory: Array.isArray(parsed.montosHistory) ? parsed.montosHistory : []
        });
        saveState();
        renderDashboard();
        alert('🎉 ¡Progreso sincronizado con éxito!');
      }
    } catch (e) {
      alert('❌ El código ingresado no es válido.');
    }
  };

  window.exportProgressFile = function () {
    try {
      const payload = JSON.stringify(state, null, 2);
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const d = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `progreso_oece_${d}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      alert('No se pudo generar el archivo de respaldo.');
    }
  };

  window.triggerImportProgressFile = function () {
    const inp = document.getElementById('importJsonFileInput');
    if (inp) {
      inp.value = '';
      inp.click();
    } else {
      const dynamicInp = document.createElement('input');
      dynamicInp.type = 'file';
      dynamicInp.accept = '.json,application/json';
      dynamicInp.onchange = function () { window.importProgressFile(dynamicInp); };
      dynamicInp.click();
    }
  };

  window.importProgressFile = function (inputEl) {
    const file = inputEl && inputEl.files && inputEl.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (evt) {
      try {
        const parsed = JSON.parse(String(evt.target.result || ''));
        if (!parsed || typeof parsed !== 'object' || (!('answered' in parsed) && !('modulesCompleted' in parsed))) {
          alert('❌ El archivo seleccionado no corresponde a un respaldo válido del Simulador OECE.');
          return;
        }
        state = Object.assign({}, defaultState, parsed, {
          trainerFilter: Object.assign({}, defaultState.trainerFilter, parsed.trainerFilter || {}),
          montosStats: mergeMontosStats(parsed.montosStats),
          montosHistory: Array.isArray(parsed.montosHistory) ? parsed.montosHistory : []
        });
        document.documentElement.setAttribute('data-theme', state.theme || 'dark');
        updateThemeButtonLabel();
        saveState();
        renderDashboard();
        renderCertificate();
        alert('🎉 ¡Archivo de progreso restaurado correctamente!');
      } catch (err) {
        alert('❌ Error leyendo el archivo .json.');
      }
    };
    reader.readAsText(file);
  };

  // Keyboard shortcuts in Trainer and Simulator
  document.addEventListener('keydown', function (e) {
    const activeSection = document.querySelector('.view-section.active');
    if (!activeSection) return;
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;

    const key = e.key.toUpperCase();
    if (activeSection.id === 'view-trainer') {
      if (['A', 'B', 'C', 'D'].includes(key)) {
        const filtered = getFilteredTrainerQuestions();
        const q = filtered[state.trainerFilter.currentIndex];
        if (q) {
          const dispQ = getTrainerPreparedQuestion(q);
          const opt = dispQ.options.find(o => o.letter === key);
          answerTrainerQuestion(q.id, (opt && opt.origLetter) || key);
        }
      } else if (e.key === 'ArrowRight') {
        stepTrainerQuestion(1);
      } else if (e.key === 'ArrowLeft') {
        stepTrainerQuestion(-1);
      }
    } else if (activeSection.id === 'view-simulator' && activeExam && !activeExam.finished) {
      const q = activeExam.questions[activeExam.currentIndex];
      if (['A', 'B', 'C', 'D'].includes(key) && q) {
        selectExamOption(q.id, key);
      } else if (e.key === 'ArrowRight') {
        stepExamQuestion(1);
      } else if (e.key === 'ArrowLeft') {
        stepExamQuestion(-1);
      }
    }
  });

  // 7. SIMULADOR INTERACTIVO DE TOPES, PLAZOS Y CASUÍSTICAS (LABORATORIO DINÁMICO)
  let currentDynamicCase = null;
  let lastDynamicCaseType = null;

  const DYNAMIC_ENTITIES = [
    'AGROBANCO', 'el Ministerio de Desarrollo Agrario y Riego (MIDAGRI)', 'el Ministerio de Salud (MINSA)',
    'el Gobierno Regional de Arequipa', 'la Municipalidad Provincial de Cusco', 'el Ministerio de Transportes y Comunicaciones (MTC)',
    'la Autoridad Nacional del Agua (ANA)', 'el Gobierno Regional de Piura', 'el Hospital Nacional Cayetano Heredia'
  ];

  window.generateDynamicCase = function () {
    const entity = DYNAMIC_ENTITIES[Math.floor(Math.random() * DYNAMIC_ENTITIES.length)];
    const allCaseTypes = [
      'BIENES_LP_ABREV', 'BIENES_LP', 'CONSULTORIA_CP', 'OBRA_ADICIONAL', 'OBRA_JPRD',
      'EMERGENCIA_MASIVA', 'SERVICIO_MENOR_FRACC', 'SEGMENTACION_RIESGO', 'APELACION_MYPE',
      'RETENCION_10_MYPE', 'SUBSANACION_DESIERTO', 'IMPEDIMENTOS_ART30', 'TERMINACION_TRIPLE',
      'REEMPLAZO_PERSONAL', 'COMPARACION_VS_SIE_CAT'
    ];
    const poolTypes = lastDynamicCaseType
      ? allCaseTypes.filter(t => t !== lastDynamicCaseType)
      : allCaseTypes;
    const picked = poolTypes[Math.floor(Math.random() * poolTypes.length)];
    lastDynamicCaseType = picked;

    if (picked === 'BIENES_LP_ABREV') {
      const monto = (Math.floor(Math.random() * 35) + 8) * 10000; // 80,000 to 420,000
      const garantia = Math.round(monto * 0.10);
      const dobleGar = garantia * 2;
      const mitadGar = Math.round(garantia / 2);
      currentDynamicCase = {
        badge: 'Caso Práctico: Cuantía y Topes en Bienes',
        scenario: `${entity} requiere adquirir equipos de laboratorio y cómputo especializado (que no se encuentran en Catálogo Electrónico ni cuentan con Ficha Técnica) por una cuantía actualizada de S/ ${monto.toLocaleString('es-PE')}.`,
        q1: {
          label: '1. Según los topes del Reglamento D.S. N° 009-2025-EF, ¿qué procedimiento de selección corresponde convocar?',
          options: [
            { text: 'Licitación Pública Abreviada', why: `En palabras sencillas: estás comprando BIENES y el monto (S/ ${monto.toLocaleString('es-PE')}) cae entre S/ 42,800 y S/ 485,000. En ese tramo siempre va Licitación Pública Abreviada.` },
            { text: 'Licitación Pública Ordinaria', why: `No es LP Ordinaria porque ese proceso grande recién aplica cuando los bienes superan los S/ 485,000 (y aquí el monto es menor).` },
            { text: 'Concurso Público', why: 'No es Concurso Público porque ese procedimiento es solo para SERVICIOS y consultorías; aquí estás comprando bienes (equipos).' },
            { text: 'Contrato Menor (≤ 8 UIT)', why: `No es Contrato Menor porque ese límite termina en S/ 42,800 (8 UIT), y S/ ${monto.toLocaleString('es-PE')} pasa ese tope.` }
          ],
          correct: 'Licitación Pública Abreviada',
          explain: `Como el objeto es BIENES y el monto (S/ ${monto.toLocaleString('es-PE')}) se ubica entre S/ 42,800 y S/ 485,000, corresponde convocar una Licitación Pública Abreviada.`
        },
        q2: {
          label: '2. Una vez otorgada y notificada la buena pro en el PLADICOP, ¿cuál es el plazo máximo que tiene un postor para interponer Recurso de Apelación?',
          options: [
            { text: '5 días hábiles', why: 'En palabras sencillas: en todas las Modalidades Abreviadas (LP o CP Abreviada) el plazo para apelar siempre es el corto: 5 días hábiles.' },
            { text: '8 días hábiles', why: 'No es 8 días hábiles porque el plazo de 8 días solo se usa en procesos ordinarios (> S/ 485,000), no en modalidades abreviadas.' },
            { text: '10 días calendario', why: 'Las apelaciones nunca se cuentan en 10 días calendario; siempre se computan en días hábiles (sin sábados, domingos ni feriados).' },
            { text: '15 días hábiles', why: '15 días hábiles es el plazo para pagar una valorización en obra, no el plazo para apelar una buena pro.' }
          ],
          correct: '5 días hábiles',
          explain: 'En todas las Modalidades / Selecciones Abreviadas, el plazo máximo para interponer recurso de apelación es de 5 días hábiles desde la notificación (en LP/CP ordinaria es 8 días hábiles).'
        },
        q3: {
          label: '3. Al perfeccionar el contrato, ¿a cuánto asciende la Garantía de Fiel Cumplimiento (10%)?',
          options: [
            { text: `S/ ${garantia.toLocaleString('es-PE')}`, why: `En palabras sencillas: la garantía de fiel cumplimiento es el 10% del contrato (el 10% de S/ ${monto.toLocaleString('es-PE')} = S/ ${garantia.toLocaleString('es-PE')}).` },
            { text: `S/ ${dobleGar.toLocaleString('es-PE')}`, why: `Eso representa el 20% del contrato; la norma fija el 10%, no el doble.` },
            { text: `S/ ${mitadGar.toLocaleString('es-PE')}`, why: `Eso representa apenas el 5% del contrato; la regla general de fiel cumplimiento es el 10%.` },
            { text: 'No requiere garantía ni RNP', why: 'Falso: al superar las 8 UIT (S/ 42,800) sí es obligatorio tener RNP vigente y constituir la garantía del 10% (o retención si califica).' }
          ],
          correct: `S/ ${garantia.toLocaleString('es-PE')}`,
          explain: `La garantía de fiel cumplimiento equivale al 10% del monto del contrato original: 10% de S/ ${monto.toLocaleString('es-PE')} = S/ ${garantia.toLocaleString('es-PE')}.`
        },
        userAnswers: {}
      };
    } else if (picked === 'BIENES_LP') {
      const monto = (Math.floor(Math.random() * 40) + 52) * 10000; // 520,000 to 910,000
      currentDynamicCase = {
        badge: 'Caso Práctico: Bienes Mayores a S/ 485,000',
        scenario: `${entity} planifica en su PAC la adquisición de maquinaria pesada e insumos estratégicos por un valor total de S/ ${monto.toLocaleString('es-PE')}.`,
        q1: {
          label: '1. ¿Qué procedimiento competitivo de selección corresponde aplicar por superar el tope de S/ 485,000 en bienes?',
          options: [
            { text: 'Licitación Pública', why: `En palabras sencillas: son BIENES y el monto (S/ ${monto.toLocaleString('es-PE')}) supera los S/ 485,000; pasando ese tope siempre toca Licitación Pública Ordinaria.` },
            { text: 'Licitación Pública Abreviada', why: 'La LP Abreviada solo llega hasta S/ 485,000; al pasarse de esa cifra ya no puedes usar la versión abreviada.' },
            { text: 'Concurso Público', why: 'El Concurso Público es para SERVICIOS y consultorías; aquí estás comprando bienes (maquinaria).' },
            { text: 'Comparación de Precios', why: 'Comparación de Precios es solo para bienes/servicios simples de entrega inmediata y baja cuantía, nunca para S/ ' + monto.toLocaleString('es-PE') + '.' }
          ],
          correct: 'Licitación Pública',
          explain: `Al tratarse de BIENES cuyo monto (S/ ${monto.toLocaleString('es-PE')}) supera el tope de S/ 485,000, el procedimiento obligatorio es la Licitación Pública.`
        },
        q2: {
          label: '2. ¿Cuál es el plazo legal para interponer un Recurso de Apelación contra la buena pro en este procedimiento?',
          options: [
            { text: '8 días hábiles', why: 'En palabras sencillas: como es una Licitación Pública Ordinaria (> S/ 485,000), el plazo para apelar es el largo: 8 días hábiles.' },
            { text: '5 días hábiles', why: '5 días hábiles es solo para modalidades abreviadas o SIE; en una LP Ordinaria el plazo sube a 8 días hábiles.' },
            { text: '3 días hábiles', why: '3 días hábiles es el plazo de la entidad para absolver consultas previas, no para presentar apelaciones.' },
            { text: '20 días hábiles', why: '20 días hábiles es para regularizar emergencias, no para apelar una buena pro.' }
          ],
          correct: '8 días hábiles',
          explain: 'En Licitación Pública y Concurso Público ordinarios, el plazo para interponer recurso de apelación es de 8 días hábiles desde la notificación en el PLADICOP.'
        },
        q3: {
          label: '3. Durante la difusión previa del requerimiento en PLADICOP, ¿cuál es el plazo mínimo para consultas técnicas de proveedores y el plazo de la entidad para absolverlas?',
          options: [
            { text: '5 días hábiles para consultas y 3 días hábiles para absolver', why: 'En palabras sencillas: la regla fija de difusión del requerimiento da 5 días hábiles para que el mercado pregunte y 3 días hábiles para que la entidad responda.' },
            { text: '10 días para consultas y 10 para absolver', why: 'Esos plazos son inventados: la norma no da 10 y 10, sino 5 días hábiles para consultas y 3 para absolver.' },
            { text: '2 días para consultas y 15 para absolver', why: 'Invierte la lógica del proceso: el mercado necesita al menos 5 días para revisar y la entidad responde en 3, no al revés.' },
            { text: 'No se publican en PLADICOP', why: 'Falso: la difusión previa del requerimiento es transparente y se realiza justamente a través del PLADICOP.' }
          ],
          correct: '5 días hábiles para consultas y 3 días hábiles para absolver',
          explain: 'El Reglamento fija como mínimo 5 días hábiles para formular consultas/comentarios técnicos en PLADICOP y 3 días hábiles para que la entidad contratante los absuelva.'
        },
        userAnswers: {}
      };
    } else if (picked === 'CONSULTORIA_CP') {
      const monto = (Math.floor(Math.random() * 30) + 50) * 10000; // 500,000 to 790,000
      currentDynamicCase = {
        badge: 'Caso Práctico: Consultorías y Servicios (> S/ 485,000)',
        scenario: `${entity} requiere contratar la elaboración del Estudio de Impacto Ambiental y Expediente Técnico de un proyecto de inversión por S/ ${monto.toLocaleString('es-PE')}.`,
        q1: {
          label: '1. ¿Qué error cometería la DEC si convoca una Licitación Pública y qué procedimiento es el correcto?',
          options: [
            { text: 'Corresponde Concurso Público por tratarse de una consultoría mayor a S/ 485,000', why: 'En palabras sencillas: hacer un expediente técnico o estudio ambiental es un servicio intelectual (Consultoría), y como pasa de S/ 485,000 siempre va por Concurso Público.' },
            { text: 'Corresponde Licitación Pública porque supera S/ 485,000', why: 'Ese es el error clásico: la Licitación Pública es solo para bienes u obras físicas, no para estudios ni consultorías.' },
            { text: 'Corresponde Subasta Inversa Electrónica', why: 'No puede ir a Subasta Inversa porque solo aplica a bienes/servicios comunes con Ficha Técnica donde gana el menor precio, nunca estudios técnicos complejos.' },
            { text: 'Corresponde Comparación de Precios', why: 'Comparación de Precios es para compras simples y rápidas de baja cuantía, jamás para una consultoría de más de medio millón.' }
          ],
          correct: 'Corresponde Concurso Público por tratarse de una consultoría mayor a S/ 485,000',
          explain: `Toda consultoría (u obra intelectual como expedientes técnicos, supervisión o estudios ambientales) que supera S/ 485,000 se convoca mediante Concurso Público, nunca por Licitación Pública.`
        },
        q2: {
          label: '2. ¿Qué requisito es obligatorio en el expediente de esta consultoría antes de su aprobación?',
          options: [
            { text: 'Incluir los términos de referencia, presupuesto y la definición obligatoria de los entregables', why: 'En palabras sencillas: en todo estudio o consultoría tienes que dejar por escrito qué se pide (TDR), cuánto cuesta y cuáles son los productos/entregables exactos antes de aprobar el expediente.' },
            { text: 'Solo el nombre del consultor elegido a dedo', why: 'Ilegal: en contrataciones competitivas no puedes elegir consultores a dedo antes de convocar ni omitir las reglas técnicas.' },
            { text: 'Omitir los entregables hasta el final del contrato', why: 'Imposible: si no defines los entregables desde el requerimiento, luego no tendrás cómo exigir ni dar conformidad ni pagar avances.' },
            { text: 'Aprobarlo sin participación del área usuaria', why: 'Incorrecto: el área usuaria es quien tiene la necesidad técnica y obligatoriamente formula el requerimiento/TDR.' }
          ],
          correct: 'Incluir los términos de referencia, presupuesto y la definición obligatoria de los entregables',
          explain: 'En toda consultoría es obligatorio definir los entregables dentro del requerimiento/expediente y contar con la participación del área usuaria.'
        },
        q3: {
          label: '3. ¿Por cuántos años como mínimo debe conservar la entidad el expediente de contratación una vez culminado y liquidado el contrato?',
          options: [
            { text: 'Al menos 5 años', why: 'En palabras sencillas: por control posterior y auditoría, la ley obliga a guardar todo expediente de contratación completo por un mínimo de 5 años.' },
            { text: 'Solo 1 año', why: '1 año es muy poco; las auditorías y plazos por vicios ocultos duran mucho más, por eso la ley exige mínimo 5 años.' },
            { text: '6 meses', why: '6 meses no alcanza ni para los controles posteriores básicos del año fiscal.' },
            { text: 'Se destruye al día siguiente del pago', why: 'Prohibido: destruir expedientes públicos impide la fiscalización de la Contraloría y acarrea responsabilidad administrativa/penal.' }
          ],
          correct: 'Al menos 5 años',
          explain: 'El Reglamento exige conservar los expedientes de contratación por un mínimo de 5 años tras la recepción del bien/servicio o liquidación final.'
        },
        userAnswers: {}
      };
    } else if (picked === 'OBRA_ADICIONAL') {
      const montoObra = (Math.floor(Math.random() * 8) + 2) * 1000000; // 2M to 9M
      const pctAdic = 36;
      const montoAdic = Math.round(montoObra * (pctAdic / 100));
      currentDynamicCase = {
        badge: 'Caso Práctico: Adicionales de Obra (Art. 64 Ley 32069) y Pagos',
        scenario: `Durante la ejecución de una obra (sistema solo construcción) de ${entity} contratada por S/ ${montoObra.toLocaleString('es-PE')}, se requiere aprobar prestaciones adicionales acumuladas por S/ ${montoAdic.toLocaleString('es-PE')} (equivalente al ${pctAdic}% del monto original).`,
        q1: {
          label: `1. Al ubicarse en ${pctAdic}% (mayor al 30% y hasta el 50%) según el Art. 64 de la Ley N° 32069, ¿qué autorización exige la ley antes de ejecutarlo y pagarlo?`,
          options: [
            { text: 'Aprobación del Titular de la Entidad previa autorización obligatoria de la Contraloría (CGR)', why: `En palabras sencillas: la escalera de obras de la nueva Ley 32069 (Art. 64) es: hasta 15% AGA, de 15% a 30% Titular solo, y pasando el 30% (como aquí con 36%) recién exige permiso previo de la Contraloría antes de ejecutar y pagar.` },
            { text: 'Lo aprueba directo el residente sin autorización de la Entidad ni CGR', why: 'Error grave: el residente nunca aprueba adicionales por su cuenta y mucho menos pasando el 30% sin autorización previa de la CGR.' },
            { text: 'Está prohibido porque ningún adicional en obra puede superar el 10%', why: 'Falso: 10% es la garantía o tope de penalidad por mora, pero en obras los adicionales pueden llegar hasta el 50% (con CGR si pasan del 30%).' },
            { text: 'Se aprueba en vía de regularización después de pagado', why: 'Incorrecto: salvo emergencias muy puntuales, la autorización de la Contraloría es PREVIA a la ejecución y pago, no después.' }
          ],
          correct: 'Aprobación del Titular de la Entidad previa autorización obligatoria de la Contraloría (CGR)',
          explain: 'Art. 64 de la Ley N° 32069 (solo construcción): ≤ 15% aprueba la AGA; > 15% hasta 30% aprueba el Titular de la Entidad (sin CGR); > 30% hasta 50% requiere Titular + autorización previa de la Contraloría General de la República (CGR); > 50% prohibido.'
        },
        q2: {
          label: '2. Al aprobarse el adicional de obra, ¿qué obligación inmediata tiene el contratista respecto a su garantía de fiel cumplimiento?',
          options: [
            { text: 'Realizar el ajuste (aumento) proporcional de la garantía de fiel cumplimiento', why: 'En palabras sencillas: como la garantía siempre debe cubrir el 10% del monto vigente del contrato, si el contrato sube de precio por el adicional, la fianza también debe subir proporcionalmente.' },
            { text: 'Retirar su garantía antes de terminar la obra', why: 'Prohibido: la garantía se mantiene vigente hasta la liquidación final de la obra, nunca se retira antes.' },
            { text: 'Reemplazar la carta fianza por un correo simple', why: 'Un correo no respalda financieramente al Estado frente a incumplimientos; se exige carta fianza financiera o póliza vigente.' },
            { text: 'Ninguna obligación', why: 'Falso: dejar la garantía desactualizada dejaría sin respaldo el nuevo monto incrementado del contrato.' }
          ],
          correct: 'Realizar el ajuste (aumento) proporcional de la garantía de fiel cumplimiento',
          explain: 'Toda aprobación de prestación adicional que incremente el monto del contrato obliga a actualizar/ajustar proporcionalmente la garantía de fiel cumplimiento (10%).'
        },
        q3: {
          label: '3. Una vez que la entidad otorga la conformidad a una valorización mensual de esta obra, ¿cuál es el plazo máximo legal para efectuar el pago?',
          options: [
            { text: 'Máximo 15 días hábiles', why: 'En palabras sencillas: aprobada la valorización de obra, la entidad tiene como máximo 15 días hábiles para depositar el pago (o sino corren intereses legales).' },
            { text: 'Máximo 60 días calendario', why: '60 días es demasiado largo y retrasaría el flujo de la obra; el reglamento protege al contratista con un tope de 15 días hábiles.' },
            { text: 'Máximo 3 días útiles', why: '3 días es muy corto para el trámite de devengado y giro en Tesorería; el plazo legal es de 15 días hábiles.' },
            { text: 'Al año siguiente', why: 'Totalmente falso: el pago de valorizaciones es mensual/periódico dentro de los 15 días hábiles tras la conformidad.' }
          ],
          correct: 'Máximo 15 días hábiles',
          explain: 'Otorgada la conformidad a una valorización, la entidad debe efectuar el pago en un plazo máximo de 15 días hábiles.'
        },
        userAnswers: {}
      };
    } else if (picked === 'OBRA_JPRD') {
      const dias = 240 + Math.floor(Math.random() * 180); // 240 to 420 days
      currentDynamicCase = {
        badge: 'Caso Práctico: Plazos y Topes de la JPRD (Directiva 002-2025-OECE-CD)',
        scenario: `${entity} suscribe un contrato de obra pública con un plazo de ejecución de ${dias} días calendario, constituyendo una Junta de Prevención y Resolución de Disputas (JPRD).`,
        q1: {
          label: '1. ¿Cuál es el límite mínimo de duración contractual que hace obligatoria la JPRD y mediante qué documento se formaliza?',
          options: [
            { text: 'Mínimo 240 días calendario y se formaliza mediante Contrato Tripartito', why: 'En palabras sencillas: obras largas de al menos 240 días calendario (~8 meses) llevan JPRD obligatoria, y firman 3 partes (Entidad + Contratista/Centro + Adjudicador) en un Contrato Tripartito.' },
            { text: 'Mínimo 30 días calendario y basta un correo electrónico', why: '30 días es una obra muy corta para necesitar una Junta permanente, y un encargo formal requiere Contrato Tripartito, nunca un simple correo.' },
            { text: 'Mínimo 500 días y se firma solo con la Contraloría', why: 'El tope es 240 días (no 500) y la Contraloría no firma el contrato de los adjudicadores de la JPRD.' },
            { text: 'No existe plazo mínimo', why: 'Sí existe un límite exacto fijado en la norma y directiva: 240 días calendario.' }
          ],
          correct: 'Mínimo 240 días calendario y se formaliza mediante Contrato Tripartito',
          explain: 'El límite mínimo de duración contractual para aplicar obligatoriamente la JPRD es de 240 días calendario y se formaliza mediante Contrato Tripartito (Entidad, Centro y Adjudicador).'
        },
        q2: {
          label: '2. Luego de activado el encargo de la JPRD, ¿en qué plazo máximo debe programarse la primera reunión y cuántos días adicionales puede pedir la JPRD ante una consulta de alta complejidad?',
          options: [
            { text: 'Primera reunión en máx. 5 días hábiles; extensión por complejidad hasta 15 días hábiles adicionales', why: 'En palabras sencillas: la JPRD arranca rápido (primera reunión en máximo 5 días hábiles) y si un problema técnico es muy complejo puede pedir hasta 15 días hábiles extra.' },
            { text: 'Primera reunión en 30 días; extensión de 90 días', why: 'Esos plazos harían lenta la solución de controversias y paralizarían la obra; la regla real es 5 y hasta 15 días hábiles.' },
            { text: 'Primera reunión en 1 día; sin extensión posible', why: '1 día es irreal para reunir a todas las partes y sí está prevista una prórroga de hasta 15 días hábiles para casos complejos.' },
            { text: 'Primera reunión al terminar la obra', why: 'Falso: el objetivo de la JPRD es prevenir conflictos DURANTE la obra para que no se paralice, no al final.' }
          ],
          correct: 'Primera reunión en máx. 5 días hábiles; extensión por complejidad hasta 15 días hábiles adicionales',
          explain: 'La primera reunión se programa en un máximo de 5 días hábiles tras activarse el encargo, y ante alta complejidad la JPRD puede solicitar hasta 15 días hábiles adicionales.'
        },
        q3: {
          label: '3. Si la JPRD emite una Recomendación vs. una Decisión, ¿cuáles son los plazos exactos para la Entidad?',
          options: [
            { text: 'Recomendación: 7 días hábiles para pronunciarse | Decisión: firme en 7 días calendario sin objeción y 10 días calendario para iniciar implementación', why: 'En palabras sencillas: la Recomendación da 7 días HÁBILES (es consultiva), pero la Decisión es vinculante y se cuenta en CALENDARIO: 7 días para quedar firme y 10 días para empezar a aplicarla.' },
            { text: 'Recomendación: 30 días | Decisión: 60 días', why: 'Esos plazos están inventados: en la Directiva 002-2025 todo gira en torno a 7 días y 10 días.' },
            { text: 'Ambas son de 2 días útiles', why: '2 días hábiles es el plazo para subsanar ofertas en PLADICOP, no para pronunciarse sobre recomendaciones o decisiones de JPRD.' },
            { text: 'No son vinculantes en ningún caso', why: 'Trampa clásica: la Recomendación es no vinculante, pero la DECISIÓN de la JPRD sí es obligatoria y vinculante para las partes.' }
          ],
          correct: 'Recomendación: 7 días hábiles para pronunciarse | Decisión: firme en 7 días calendario sin objeción y 10 días calendario para iniciar implementación',
          explain: '¡Fija absoluta de examen! Recomendación = 7 días hábiles para aceptar/rechazar. Decisión = 7 días calendario para quedar firme sin objeción y 10 días calendario para iniciar su implementación.'
        },
        userAnswers: {}
      };
    } else if (picked === 'EMERGENCIA_MASIVA') {
      currentDynamicCase = {
        badge: 'Caso Práctico: Emergencias y Contratos de Contingencia (Título VI)',
        scenario: `Ante un sismo de nivel 5 e inundaciones severas, ${entity} activa contratos de contingencia y ejecuta 25 contrataciones no competitivas en un mes para atender la emergencia.`,
        q1: {
          label: '1. ¿Qué condición es indispensable para los Contratos de Contingencia y qué modalidad de pago utilizan para bienes/servicios escasos en emergencias?',
          options: [
            { text: 'Su ejecución está condicionada a un evento futuro e incierto y utilizan Pago por Disponibilidad', why: 'En palabras sencillas: el contrato de contingencia "duerme" hasta que ocurra el desastre (evento futuro e incierto), y mientras el proveedor mantiene stock listo se le paga por esa disponibilidad.' },
            { text: 'Se ejecutan solo para comprar útiles de oficina con pago al contado', why: 'Falso: los contratos de contingencia no son para compras rutinarias de oficina, sino para prevenir desabastecimiento ante emergencias graves.' },
            { text: 'Duran máximo 15 días sin evento futuro', why: 'Incorrecto: al contrario, pueden durar largos periodos (ej. 18 meses o ampliables) justamente porque esperan que ocurra un evento futuro.' },
            { text: 'Solo aplican a consultorías jurídicas', why: 'Falso: están pensados para bienes y servicios esenciales y escasos críticos durante emergencias (alimentos, maquinaria, logística, salud).' }
          ],
          correct: 'Su ejecución está condicionada a un evento futuro e incierto y utilizan Pago por Disponibilidad',
          explain: 'Los Contratos de Contingencia (preparación ante emergencias) están condicionados a un evento futuro e incierto y aplican la modalidad de Pago por Disponibilidad.'
        },
        q2: {
          label: '2. ¿Cuál es el plazo de regularización ordinario para un servicio en emergencia versus el plazo especial cuando se realizan 25 contrataciones directas en un mes?',
          options: [
            { text: 'Ordinario: 20 días hábiles desde el inicio del servicio | Masivo (25 contrataciones en un mes): 40 días hábiles', why: 'En palabras sencillas: en emergencias primero atiendes y luego regularizas papeles en 20 días hábiles; pero si tuviste una avalancha de compras (como 25 en un mes), la ley te da el doble: 40 días hábiles.' },
            { text: 'Ordinario: 5 días | Masivo: 10 días', why: '10 días era de la norma anterior derogada y 5 es aún menor; con la Ley 32069 es 20 días hábiles (y 40 en masivas).' },
            { text: 'No se regularizan nunca', why: 'Falso: actuar por emergencia no exime de rendir cuentas; toda contratación de emergencia debe regularizarse obligatoriamente en PLADICOP.' },
            { text: 'Ordinario: 60 días | Masivo: 120 días', why: 'Plazos excesivos inventados: el reglamento pone el tope en 20 días hábiles (ordinaria) y 40 días hábiles (masiva).' }
          ],
          correct: 'Ordinario: 20 días hábiles desde el inicio del servicio | Masivo (25 contrataciones en un mes): 40 días hábiles',
          explain: 'El plazo máximo ordinario para regularizar una contratación directa de emergencia es de 20 días hábiles, ampliándose a 40 días hábiles ante contrataciones masivas en un mes.'
        },
        q3: {
          label: '3. ¿En qué supuesto se exonera la carta fianza de fiel cumplimiento en emergencia y cuál es el tope de pago adelantado para el Gobierno Nacional?',
          options: [
            { text: 'Se exonera fianza en contrataciones no competitivas de emergencia realizadas en 72 horas (y tras conformidad en consultoría); adelanto máx. de 30 UIT en Gobierno Nacional', why: 'En palabras sencillas: si la emergencia se atiende de golpe en 72 horas no te van a trabar pidiendo carta fianza antes de entregar, y el Gobierno Nacional puede adelantar hasta 30 UIT.' },
            { text: 'Nunca se exonera la fianza y está prohibido el pago adelantado', why: 'Falso: en emergencias rápidas (72 horas) sí se exonera la fianza y sí se permiten adelantos tope para responder rápido al desastre.' },
            { text: 'Se exonera en todos los contratos de 5 años y el adelanto es de 500 UIT', why: 'Falso: la exoneración por 72h no cubre cualquier contrato ordinario de 5 años y el tope de adelanto para Gobierno Nacional es 30 UIT, no 500.' },
            { text: 'Solo lo decide el proveedor', why: 'Incorrecto: los supuestos de exoneración y los topes de pago adelantado los fija estrictamente el Reglamento, no la voluntad del proveedor.' }
          ],
          correct: 'Se exonera fianza en contrataciones no competitivas de emergencia realizadas en 72 horas (y tras conformidad en consultoría); adelanto máx. de 30 UIT en Gobierno Nacional',
          explain: 'En emergencias realizadas en 72 horas se exonera la carta fianza de fiel cumplimiento, y el Gobierno Nacional puede otorgar pagos adelantados de hasta 30 UIT.'
        },
        userAnswers: {}
      };
    } else if (picked === 'SEGMENTACION_RIESGO') {
      const montoOp = (Math.floor(Math.random() * 4) + 5) * 100000;
      const montoCrit = (Math.floor(Math.random() * 5) + 6) * 10000;
      currentDynamicCase = {
        badge: 'Caso Práctico: Segmentación Cuantía vs. Riesgo (Art. 42 y 125 D.S. 009-2025-EF)',
        scenario: `La DEC de ${entity} analiza dos necesidades del PAC: Compra A (papel e insumos de oficina por S/ ${montoOp.toLocaleString('es-PE')}, con 11 postores en promedio los últimos 2 años y cero desiertos) y Compra B (repuestos biomédicos por S/ ${montoCrit.toLocaleString('es-PE')}, declarado desierto hace un año con solo 2 postores en promedio).`,
        q1: {
          label: '1. Según el artículo 125 del Reglamento D.S. N° 009-2025-EF, ¿cómo se clasifican la Compra A y la Compra B?',
          options: [
            { text: 'Compra A: Operacional (alta cuantía, bajo riesgo) | Compra B: Crítica (baja cuantía, alto riesgo)', why: 'En palabras sencillas: Compra A cuesta bastante pero hay 11 proveedores (fácil de comprar = Operacional); Compra B cuesta poco pero antes quedó desierta y casi nadie postula (difícil = Crítica).' },
            { text: 'Compra A: Crítica | Compra B: Rutinaria', why: 'Las invierte al revés: Compra A tiene mucha competencia (bajo riesgo, no crítica) y Compra B quedó desierta (alto riesgo, no rutinaria).' },
            { text: 'Ambas son Estratégicas por ser bienes del PAC', why: 'Estratégica es únicamente cuando juntas ALTA cuantía y ALTO riesgo al mismo tiempo, cosa que no ocurre en ninguna de las dos.' },
            { text: 'Ambas son Contratos Menores excluidos', why: 'Falso: S/ ' + montoOp.toLocaleString('es-PE') + ' y S/ ' + montoCrit.toLocaleString('es-PE') + ' superan las 8 UIT (S/ 42,800), así que sí se segmentan.' }
          ],
          correct: 'Compra A: Operacional (alta cuantía, bajo riesgo) | Compra B: Crítica (baja cuantía, alto riesgo)',
          explain: 'Art. 125 D.S. 009-2025-EF: Compra A tiene alta cuantía (> S/ 485k) pero bajo riesgo (11 postores) = OPERACIONAL. Compra B tiene baja cuantía pero alto riesgo (desierto previo y <= 3 postores en bienes) = CRÍTICA.'
        },
        q2: {
          label: '2. ¿Qué finalidad orienta la estrategia en las categorías de Alto Riesgo (Críticas y Estratégicas) vs. Bajo Riesgo (Rutinarias y Operacionales)?',
          options: [
            { text: 'Bajo riesgo: atención oportuna y reducción de costos | Alto riesgo: disminuir los riesgos en la contratación', why: 'En palabras sencillas: en compras fáciles buscas rapidez y ahorrar costos; en compras riesgosas tu prioridad es evitar que el proceso fracase o se quede sin proveedor.' },
            { text: 'Bajo riesgo: cancelar el proceso | Alto riesgo: comprar solo al precio más bajo sin evaluar calidad', why: 'Todo lo contrario: en alto riesgo priorizar solo el precio barato empeoraría el riesgo de falla o desierto; y nunca buscas cancelar compras fáciles.' },
            { text: 'Ambas buscan omitir el RNP', why: 'Falso: la segmentación ordena la estrategia de compra, jamás sirve para saltarse la inscripción en el RNP.' },
            { text: 'No orientan ninguna estrategia', why: 'Incorrecto: la segmentación existe justamente para decidir qué tanta interacción con el mercado y estrategia necesita cada compra.' }
          ],
          correct: 'Bajo riesgo: atención oportuna y reducción de costos | Alto riesgo: disminuir los riesgos en la contratación',
          explain: 'Rutinarios y Operacionales buscan atención oportuna y reducción de costos; Críticos y Estratégicos buscan mitigar/disminuir los riesgos del proceso.'
        },
        q3: {
          label: '3. ¿Qué regla numérica objetiva de los últimos 2 años determina "Alto Riesgo" en bienes y servicios (además de desierto o escasez)?',
          options: [
            { text: 'Promedio de postores <= 3 en bienes o <= 2 en servicios', why: 'En palabras sencillas: si en los últimos 2 años se presentaron poquitos postores (3 o menos en bienes, o 2 o menos en servicios), el mercado es riesgoso y sube a Alto Riesgo.' },
            { text: 'Promedio de postores >= 15 en bienes y >= 10 en servicios', why: 'Al revés: tener 15 o 10 postores significa muchísima competencia y por tanto BAJO riesgo.' },
            { text: 'Únicamente cuando el monto sea menor a 8 UIT', why: 'Falso: los contratos menores de hasta 8 UIT ni siquiera pasan por esta matriz de segmentación obligatoria.' },
            { text: 'Cuando exista más de 20 competidores en el mercado', why: 'Si hay más de 20 competidores es una compra súper segura y competitiva (bajo riesgo), jamás alto riesgo.' }
          ],
          correct: 'Promedio de postores <= 3 en bienes o <= 2 en servicios',
          explain: 'Art. 125 D.S. 009-2025-EF: En los últimos 2 años, un proceso desierto, baja concurrencia (<= 3 postores en bienes o <= 2 en servicios) o disponibilidad limitada califican Alto Riesgo.'
        },
        userAnswers: {}
      };
    } else if (picked === 'APELACION_MYPE') {
      const monto = (Math.floor(Math.random() * 5) + 6) * 100000; // 600k to 1M (> 50 UIT)
      const gMype = Math.round(monto * 0.005);
      const gGen = Math.round(monto * 0.03);
      currentDynamicCase = {
        badge: 'Caso Práctico: Apelación, 50 UIT y Garantía MYPE (Arts. 73.2 y 74 Ley 32069)',
        scenario: `En una Licitación Pública convocada por ${entity} por S/ ${monto.toLocaleString('es-PE')} (mayor a 50 UIT), un postor acreditado como MYPE decide apelar la buena pro dentro del plazo legal.`,
        q1: {
          label: '1. ¿Cuál es el plazo máximo en días hábiles para interponer este recurso de apelación y qué autoridad lo resuelve según el Art. 74?',
          options: [
            { text: '8 días hábiles, y resuelve el Tribunal de Contrataciones Públicas (TCP) por superar las 50 UIT', why: 'En palabras sencillas: 1) Es LP Ordinaria → 8 días hábiles para apelar; 2) Cuesta más de 50 UIT (S/ 267,500) → sube directo al Tribunal (TCP).' },
            { text: '5 días hábiles, y resuelve la propia Entidad Contratante (AGA)', why: 'Doble error: 5 días y la AGA son solo para procesos chicos (abreviados y ≤ 50 UIT); aquí es LP Ordinaria y pasa de 50 UIT.' },
            { text: '15 días calendario, y resuelve el Comité de Selección', why: 'Doble error: la apelación no dura 15 días calendario y el Comité jamás resuelve impugnaciones contra sus propios fallos.' },
            { text: '3 días hábiles, y resuelve la Contraloría', why: 'Falso: la Contraloría ejerce control gubernamental, no resuelve recursos de apelación de licitaciones.' }
          ],
          correct: '8 días hábiles, y resuelve el Tribunal de Contrataciones Públicas (TCP) por superar las 50 UIT',
          explain: 'Por ser Licitación Pública ordinaria el plazo es 8 días hábiles; por superar las 50 UIT (S/ 267,500), resuelve el Tribunal de Contrataciones Públicas (TCP).'
        },
        q2: {
          label: '2. Por su condición de MYPE acreditada (Art. 73.2 de la Ley N° 32069), ¿a cuánto asciende su garantía por interposición del recurso de apelación?',
          options: [
            { text: `0.5% de la cuantía = S/ ${gMype.toLocaleString('es-PE')} (tope 25 UIT)`, why: `En palabras sencillas: la nueva ley da un descuento gigante a las MYPE para que puedan defenderse: pagan solo 0.5% (S/ ${gMype.toLocaleString('es-PE')}) en vez del 3% normal.` },
            { text: `3% de la cuantía = S/ ${gGen.toLocaleString('es-PE')} (tope 300 UIT)`, why: `El 3% (S/ ${gGen.toLocaleString('es-PE')}) corresponde a empresas grandes/generales; como aquí el postor es MYPE, paga solo 0.5%.` },
            { text: '10% del contrato por concepto de fiel cumplimiento', why: 'Confunde garantías: 10% es para firmar y ejecutar el contrato ganado, no para presentar un recurso de apelación.' },
            { text: 'Está totalmente exonerada de garantía en todo monto', why: 'Falso: la MYPE tiene rebaja al 0.5% (tope 25 UIT), pero no está exonerada al 0%; debe presentar su garantía para que admitan la apelación.' }
          ],
          correct: `0.5% de la cuantía = S/ ${gMype.toLocaleString('es-PE')} (tope 25 UIT)`,
          explain: `Art. 73.2 Ley N° 32069: El postor general paga 3% (tope 300 UIT = S/ ${gGen.toLocaleString('es-PE')} aquí), pero la MYPE acreditada paga solo el 0.5% (tope 25 UIT) = S/ ${gMype.toLocaleString('es-PE')}.`
        },
        q3: {
          label: '3. ¿Qué porcentaje pagaría en cambio un postor No-MYPE del régimen general al interponer esa misma apelación?',
          options: [
            { text: '3% de la cuantía o ítem impugnado, con un tope de 300 UIT', why: 'En palabras sencillas: si NO es MYPE, se aplica la tarifa estándar del Art. 73.2: el 3% del monto impugnado, con techo máximo de 300 UIT.' },
            { text: '10% sin límite de UIT', why: '10% es el porcentaje de la garantía de fiel cumplimiento al ganar el contrato, no la garantía para apelar.' },
            { text: '0.5% con tope de 25 UIT igual que la MYPE', why: 'Ese descuento especial del 0.5% es exclusivo para MYPE acreditadas en el REMYPE, no aplica a empresas grandes.' },
            { text: '15% en efectivo', why: 'Totalmente inventado: ni es 15% ni se entrega dinero en efectivo.' }
          ],
          correct: '3% de la cuantía o ítem impugnado, con un tope de 300 UIT',
          explain: 'Para postores regulares (No MYPE), el Art. 73.2 fija la garantía por apelación en el 3% con un límite máximo de 300 UIT.'
        },
        userAnswers: {}
      };
    } else if (picked === 'RETENCION_10_MYPE') {
      const montoObra = (Math.floor(Math.random() * 4) + 6) * 1000000; // 6M to 9M (> 5M)
      currentDynamicCase = {
        badge: 'Caso Práctico: Retención del 10% Garantía Fiel Cumplimiento (Art. 114)',
        scenario: `${entity} adjudica una obra por S/ ${montoObra.toLocaleString('es-PE')} (superior a S/ 5,000,000) a una empresa acreditada como MYPE, y paralelamente adjudica una compra de bienes por S/ 320,000 a una Gran Empresa (No MYPE). Ambas piden retención del 10% en vez de carta fianza.`,
        q1: {
          label: '1. Conforme al Art. 114 del Reglamento D.S. N° 009-2025-EF, ¿la empresa MYPE que ganó la obra de más de S/ 5 millones puede acogerse a la retención del 10%?',
          options: [
            { text: 'Sí procede, porque para las MYPE aplica la retención con independencia del monto del contrato', why: 'En palabras sencillas: si la empresa es MYPE acreditada, puede pedir que le retengan el 10% de sus pagos en lugar de sacar carta fianza, SIN importar si la obra cuesta más de 5 millones.' },
            { text: 'No procede, porque el tope para MYPE en obras es S/ 480,000', why: 'Mezcla dos reglas: S/ 480,000 es el tope en bienes/servicios para empresas NO-MYPE; las MYPE no tienen límite de monto.' },
            { text: 'No procede, en obras está prohibida la retención del 10%', why: 'Falso: el Art. 114 permite expresamente la retención en obras (hasta 5M en general, y sin tope si es MYPE).' },
            { text: 'Solo procede si presenta doble carta fianza', why: 'Ilógico: pedir retención sirve justamente para NO tener que emitir carta fianza bancaria.' }
          ],
          correct: 'Sí procede, porque para las MYPE aplica la retención con independencia del monto del contrato',
          explain: 'Art. 114 D.S. N° 009-2025-EF: Cuando el contratista califica como MYPE, la retención de pago del 10% procede SIN LÍMITE DE MONTO.'
        },
        q2: {
          label: '2. Respecto a la Gran Empresa (No MYPE) que ganó bienes por S/ 320,000, ¿hasta qué montos procede la retención para proveedores No MYPE?',
          options: [
            { text: 'Sí procede, porque bienes y servicios ≤ S/ 480,000 (y obras ≤ S/ 5,000,000) admiten retención aunque no sea MYPE', why: 'En palabras sencillas: incluso una empresa grande (No MYPE) puede pedir retención del 10% si la compra no supera S/ 480,000 en bienes/servicios (S/ 320,000 sí entra) o S/ 5,000,000 en obras.' },
            { text: 'No procede, porque el tope en bienes es S/ 42,800', why: 'S/ 42,800 (8 UIT) es el tope de Contrato Menor donde ni siquiera se exige garantía; para pedir retención en B/S el tope es S/ 480,000.' },
            { text: 'Solo las MYPE pueden acogerse a retención, nadie más', why: 'Falso: esa era una restricción común antes, pero el Art. 114 del D.S. 009-2025-EF amplió la retención a todos hasta S/ 480k (B/S) y S/ 5M (Obras).' },
            { text: 'En bienes el tope es S/ 5,000,000 igual que en obras', why: 'Error de objetos: S/ 5,000,000 es solo para ejecución de obras; en bienes y servicios el tope para No-MYPE es S/ 480,000.' }
          ],
          correct: 'Sí procede, porque bienes y servicios ≤ S/ 480,000 (y obras ≤ S/ 5,000,000) admiten retención aunque no sea MYPE',
          explain: 'Art. 114 D.S. N° 009-2025-EF: Para proveedores No MYPE procede la retención en bienes/servicios ≤ S/ 480,000 (S/ 320,000 cumple) y en obras ≤ S/ 5,000,000.'
        },
        q3: {
          label: '3. ¿Cómo se descuenta operativamente esta retención del 10% durante los pagos del contrato?',
          options: [
            { text: 'De forma prorrateada durante la primera mitad del número total de pagos previstos', why: 'En palabras sencillas: para no ahogar al contratista quitándole todo en el primer pago, el 10% total se reparte de a pocos entre la primera mitad de sus pagos/valorizaciones.' },
            { text: 'Se retiene el 100% de la primera factura', why: 'Si le quitaran el 100% de su primer pago no tendría capital para avanzar; la norma manda prorratearlo en la primera mitad de pagos.' },
            { text: 'Se descuenta recién en el último pago', why: 'Dejar la garantía para el final no protegería a la entidad si el contratista incumple a mitad del contrato.' },
            { text: 'La retiene el banco del proveedor', why: 'El banco no retiene pagos del Estado; es la propia Tesorería de la Entidad Contratante quien retiene ese porcentaje al pagar.' }
          ],
          correct: 'De forma prorrateada durante la primera mitad del número total de pagos previstos',
          explain: 'La retención del 10% se realiza de manera prorrateada en cada pago durante la primera mitad del número total de pagos programados y se devuelve al concluir con conformidad.'
        },
        userAnswers: {}
      };
    } else if (picked === 'SUBSANACION_DESIERTO') {
      currentDynamicCase = {
        badge: 'Caso Práctico: Subsanación (Art. 78.4) y Proceso Desierto (Art. 84)',
        scenario: `En un procedimiento convocado por ${entity}, un postor omitió foliar 3 páginas y le falta la firma en un anexo formal que no altera el contenido esencial ni el precio. Al mismo tiempo, en otro ítem del mismo proceso ninguna oferta resultó válida y se declaró DESIERTO.`,
        q1: {
          label: '1. Según el artículo 78.4 del Reglamento D.S. N° 009-2025-EF y Comunicado 021-2025-OECE, ¿cuál es el plazo para subsanar en PLADICOP y qué prórroga cabe?',
          options: [
            { text: '2 días hábiles desde el día siguiente de la notificación, prorrogable por 2 días hábiles adicionales a solicitud', why: 'En palabras sencillas: la nueva norma fijó una regla clara de "2 + 2 días hábiles": tienes 2 días hábiles para subsanar y puedes pedir 2 días hábiles más de prórroga.' },
            { text: 'De 1 a 3 días hábiles sin prórroga según el D.S. 344-2018-EF', why: '¡Trampa de ley antigua! Ese "1 a 3 días" era del reglamento derogado (Ley 30225); hoy es exactamente 2 + 2 días hábiles.' },
            { text: '15 días calendario para cambiar el monto de la oferta económica', why: 'Doble error: ni son 15 días ni se permite jamás cambiar el precio/oferta económica mediante subsanación.' },
            { text: 'No existe subsanación en el D.S. 009-2025-EF', why: 'Falso: por errores formales que no cambian lo esencial (como falta de foliado o firma en un anexo), sí procede subsanar.' }
          ],
          correct: '2 días hábiles desde el día siguiente de la notificación, prorrogable por 2 días hábiles adicionales a solicitud',
          explain: '¡Ojo con simuladores viejos! "1 a 3 días" era de la derogada Ley 30225. El Art. 78.4 vigente fija 2 días hábiles (+ 2 días hábiles adicionales a pedido del postor; silencio positivo en 2 días hábiles).'
        },
        q2: {
          label: '2. ¿Qué pasa si el postor solicita la prórroga adicional de 2 días hábiles y la Entidad guarda silencio durante 2 días hábiles?',
          options: [
            { text: 'La prórroga se considera autorizada automáticamente', why: 'En palabras sencillas: si pediste los 2 días hábiles extra y la Entidad se demora más de 2 días hábiles en contestar, la ley te da la razón por silencio positivo (se aprueba automáticamente).' },
            { text: 'Se declara improcedente y se descalifica la oferta', why: 'Falso: el silencio administrativo aquí juega a favor del postor (aprobación automática), nunca en su contra.' },
            { text: 'Se anula el procedimiento completo', why: 'Incorrecto: el silencio ante un pedido de prórroga no anula la licitación, simplemente habilita los 2 días adicionales.' },
            { text: 'El TCP asume la subsanación', why: 'El Tribunal (TCP) solo ve apelaciones o sanciones; la subsanación de ofertas la gestionan la Entidad/evaluadores en PLADICOP.' }
          ],
          correct: 'La prórroga se considera autorizada automáticamente',
          explain: 'Art. 78.4 D.S. N° 009-2025-EF: La solicitud de ampliación de 2 días hábiles se atiende en máx. 2 días hábiles; si no hay pronunciamiento, se considera autorizada automáticamente.'
        },
        q3: {
          label: '3. En el ítem declarado DESIERTO (Art. 84), antes de volver a convocar, ¿cuándo es obligatorio aprobar nuevamente el Expediente de Contratación?',
          options: [
            { text: 'Únicamente cuando el informe de causas del desierto determine que debe modificarse algún documento que motivó su aprobación', why: 'En palabras sencillas: si todo el expediente sigue igual y no cambiaste nada, no repites papeleo; solo vuelves a aprobarlo si el informe del desierto obliga a corregir algún documento (ej. precio o TDR).' },
            { text: 'Siempre sin excepción aunque no cambie ningún documento', why: 'Falso: aprobar de nuevo un expediente sin cambios haría perder tiempo innecesario; por eso el Art. 84 solo lo exige si hubo modificaciones.' },
            { text: 'Solo cuando lo ordene la Municipalidad al Congreso', why: 'Totalmente absurdo: el Congreso no interviene en la gestión administrativa interna de un procedimiento desierto.' },
            { text: 'Nunca puede convocarse por segunda vez en el año', why: 'Falso: tras evaluar las causas del desierto, la entidad puede y debe volver a convocar para cubrir la necesidad pública.' }
          ],
          correct: 'Únicamente cuando el informe de causas del desierto determine que debe modificarse algún documento que motivó su aprobación',
          explain: 'Art. 84 D.S. N° 009-2025-EF: Solo si el informe sobre las causas del desierto modifica documentos que sustentaron la aprobación inicial se vuelve a aprobar el expediente.'
        },
        userAnswers: {}
      };
    } else if (picked === 'IMPEDIMENTOS_ART30') {
      currentDynamicCase = {
        badge: 'Caso Práctico: Impedimentos del Art. 30 y Contratos Menores',
        scenario: `En ${entity}, se adjudica un servicio menor de S/ 24,000 (≤ 8 UIT) a la empresa "Inversiones Andinas S.A.C.", donde el hermano del Gerente General de ${entity} posee el 35% de las acciones y no presentó inscripción vigente en el RNP alegando que "por ser compra menor no aplica la ley".`,
        q1: {
          label: '1. Conforme al Art. 30 de la Ley N° 32069, ¿existe impedimento por parentesco y porcentaje societario en esta empresa?',
          options: [
            { text: 'Sí existe impedimento: hermano es 2.º grado de consanguinidad y supera el 30% de participación en la empresa', why: 'En sencillo: el Art. 30 prohíbe contratar a parientes hasta el 2.º grado (el hermano lo es) y a empresas donde participen con más del 30% (aquí tiene 35%).' },
            { text: 'No existe impedimento porque los hermanos son 4.º grado', why: 'Error clásico de parentesco: padres e hijos son 1.º grado; hermanos y abuelos son 2.º grado (y el impedimento abarca hasta el 2.º grado).' },
            { text: 'Solo hay impedimento si tuviera más del 80% de acciones', why: 'Falso: la valla societaria en el Art. 30 es tener más del 30% de acciones o participación, no 80%.' },
            { text: 'Los familiares solo están impedidos en el Poder Judicial, no en entidades del Ejecutivo', why: 'Falso: el impedimento del titular/directivos aplica dentro del ámbito de la entidad contratante donde ejercen cargo.' }
          ],
          correct: 'Sí existe impedimento: hermano es 2.º grado de consanguinidad y supera el 30% de participación en la empresa',
          explain: 'Art. 30 Ley N° 32069: Alcanza a cónyuge, conviviente y parientes hasta el 2.º grado de consanguinidad/afinidad, y personas jurídicas con participación superior al 30%.'
        },
        q2: {
          label: '2. ¿Es cierto el argumento de que en Contratos Menores (≤ 8 UIT = S/ 24,000) no aplican el RNP ni los impedimentos del Art. 30?',
          options: [
            { text: 'Falso: los Contratos Menores SÍ exigen RNP vigente, SÍ se registran en PLADICOP y SÍ aplican todos los impedimentos del Art. 30', why: 'En sencillo: con la Ley N° 32069 los contratos menores ya no están "sueltos"; desde 1 sol en adelante piden RNP vigente, registro en PLADICOP y respeto total al Art. 30.' },
            { text: 'Cierto: hasta 8 UIT cualquier familiar puede contratar sin RNP', why: '¡Trampa peligrosa! La Ley N° 32069 reguló expresamente los Contratos Menores para evitar favoritismos en órdenes menores a S/ 42,800.' },
            { text: 'Solo piden RNP cuando la compra supera los S/ 485,000', why: 'Falso: todo contrato menor o procedimiento competitivo exige inscripción vigente en el RNP.' },
            { text: 'Solo los consorcios internacionales requieren RNP', why: 'Falso: cualquier proveedor nacional o extranjero que contrate con el Estado peruano debe estar inscrito en el RNP.' }
          ],
          correct: 'Falso: los Contratos Menores SÍ exigen RNP vigente, SÍ se registran en PLADICOP y SÍ aplican todos los impedimentos del Art. 30',
          explain: 'En la Ley N° 32069 los Contratos Menores (≤ 8 UIT) exigen RNP vigente, publicación en PLADICOP y cumplimiento estricto de los impedimentos del Art. 30.'
        },
        q3: {
          label: '3. ¿Pueden aplicarse los impedimentos del Art. 30 por "analogía" o interpretación extensiva a casos no escritos en la ley?',
          options: [
            { text: 'No: los impedimentos son taxativos y de interpretación estricta (no cabe analogía)', why: 'En sencillo: al restringir derechos a contratar, los impedimentos solo son los que están escritos letra por letra en el Art. 30; nadie puede inventar nuevos por parecido.' },
            { text: 'Sí: cada jefe de logística puede crear nuevos impedimentos por analogía', why: 'Prohibido: por principio constitucional y legal, las restricciones de derechos nunca se extienden por analogía.' },
            { text: 'Sí, si lo aprueba el Área Usuaria por correo', why: 'El Área Usuaria no tiene facultad legislativa para ampliar prohibiciones legales.' },
            { text: 'Solo aplican por analogía a empresas nuevas', why: 'Falso: en ningún supuesto cabe aplicar impedimentos del Art. 30 por analogía.' }
          ],
          correct: 'No: los impedimentos son taxativos y de interpretación estricta (no cabe analogía)',
          explain: 'Principio de taxatividad: los impedimentos del Art. 30 se aplican estrictamente a los supuestos previstos en la norma, nunca por analogía.'
        },
        userAnswers: {}
      };
    } else if (picked === 'TERMINACION_TRIPLE') {
      currentDynamicCase = {
        badge: 'Caso Práctico: Resolución vs. Terminación Anticipada vs. Nulidad',
        scenario: `La Oficina de Asesoría Jurídica de ${entity} revisa 3 contratos vigentes: A) El proveedor acumuló 10% de penalidad por mora e incumple; B) Cambió una ley sectorial y desapareció la necesidad institucional sin culpa del proveedor; C) Se comprobó por control posterior que el contratista ganó con una constancia falsa.`,
        q1: {
          label: '1. En el Contrato A (acumuló tope de 10% de mora por incumplimiento), ¿qué figura procede y qué ocurre con su garantía?',
          options: [
            { text: 'Resolución del contrato por incumplimiento (previos informes técnico/legal) y se ejecuta la garantía de fiel cumplimiento', why: 'En sencillo: si el contratista falla y llega al tope del 10% de mora, la entidad resuelve el contrato por su culpa y cobra su garantía del 10%.' },
            { text: 'Terminación anticipada con devolución de la garantía', why: 'No es terminación anticipada porque aquí sí hubo culpa e incumplimiento grave del contratista.' },
            { text: 'Ampliación automática de 60 días de premio', why: 'Absurdo: el retraso injustificado hasta el tope del 10% faculta a resolver, jamás a premiar con más plazo.' },
            { text: 'Se perdona la mora sin informe alguno', why: 'Ilegal: renunciar a cobrar penalidades ya devengadas genera responsabilidad civil y administrativa.' }
          ],
          correct: 'Resolución del contrato por incumplimiento (previos informes técnico/legal) y se ejecuta la garantía de fiel cumplimiento',
          explain: 'Acumulado el 10% de penalidad por mora o ante incumplimiento irreversible, procede la Resolución del Contrato y se ejecuta la garantía de fiel cumplimiento.'
        },
        q2: {
          label: '2. En el Contrato B (una nueva ley hizo desaparecer la necesidad sin culpa del contratista), ¿qué figura se aplica?',
          options: [
            { text: 'Terminación anticipada del contrato por desaparición de la necesidad o cambio institucional', why: 'En sencillo: cuando ya no necesitas el servicio por razones ajenas al proveedor (como cambio de ley o política), no lo castigas con resolución ni nulidad: aplicas Terminación Anticipada.' },
            { text: 'Resolución culpable sancionando al proveedor ante el TCP', why: 'Injusto e ilegal: el proveedor no cometió ninguna infracción ni incumplió su trabajo.' },
            { text: 'Nulidad del contrato por vicio oculto', why: 'La nulidad es por ilegalidad grave en el origen (ej. documento falso o impedido), no porque cambie la política institucional después.' },
            { text: 'Multa del 50% al proveedor', why: 'No corresponde multa alguna cuando el término del contrato ocurre sin culpa del contratista.' }
          ],
          correct: 'Terminación anticipada del contrato por desaparición de la necesidad o cambio institucional',
          explain: 'Cuando desaparece la necesidad pública por cambio institucional o normativo sin culpa del contratista, corresponde la Terminación Anticipada.'
        },
        q3: {
          label: '3. En el Contrato C (se probó presentación de documento falsificado para ganar), ¿qué medida jurídica corresponde?',
          options: [
            { text: 'Declaratoria de Nulidad del contrato y comunicación al TCP para sanción', why: 'En sencillo: si el contrato nació con trampa (documento falso), está podrido desde su origen; por eso corresponde declarar la NULIDAD y denunciar ante el TCP.' },
            { text: 'Simple amonestación verbal manteniendo vigente el contrato', why: 'Prohibido: la falsedad documentaria rompe el principio de integridad y vicia de nulidad el contrato.' },
            { text: 'Subsanación en 2 días hábiles para cambiar el certificado falso por otro', why: 'Imposible: la subsanación es solo antes de adjudicar para omisiones formales, jamás para tapar documentos falsos.' },
            { text: 'Terminación anticipada pagando lucro cesante al infractor', why: 'Absurdo: jamás se indemniza o premia a quien presentó documentación falsa.' }
          ],
          correct: 'Declaratoria de Nulidad del contrato y comunicación al TCP para sanción',
          explain: 'La presentación de documentación falsa o inexacta en el procedimiento es causal expresa de Nulidad del Contrato e infracción sancionable por el TCP.'
        },
        userAnswers: {}
      };
    } else if (picked === 'REEMPLAZO_PERSONAL') {
      currentDynamicCase = {
        badge: 'Caso Práctico: Cuaderno de Obra, Personal Clave y Subcontratación',
        scenario: `Durante la ejecución de una obra de ${entity}, el contratista solicita cambiar al Residente de Obra por motivos de salud proponiendo a un ingeniero con menos experiencia que las bases; además el supervisor pretende llevar el control sin Cuaderno de Obra usando solo actas semanales en Word.`,
        q1: {
          label: '1. ¿Qué condición obligatoria debe cumplir el nuevo Residente de Obra para que la entidad apruebe su reemplazo?',
          options: [
            { text: 'Contar con igual o mejor calificación profesional y experiencia que la exigida en las bases / perfil evaluado', why: 'En sencillo: si cambias a un profesional clave ofertado, no puedes bajar el nivel técnico; el reemplazo debe ser igual o mejor que el original.' },
            { text: 'Basta cualquier bachiller mientras el contratista firme una carta simple', why: 'Falso: bajar el perfil del personal clave tras ganar la buena pro burlaría la competencia y calidad.' },
            { text: 'No requiere aprobación de la entidad para cambiar de residente', why: 'Error: todo cambio de personal clave debe ser evaluado y aprobado por la entidad verificando sus credenciales.' },
            { text: 'Debe tener menos años de experiencia para ahorrar costos', why: 'Totalmente al revés: la regla fija es "igual o mejor calificación", nunca inferior.' }
          ],
          correct: 'Contar con igual o mejor calificación profesional y experiencia que la exigida en las bases / perfil evaluado',
          explain: 'El reemplazo de personal clave únicamente procede si el nuevo profesional acredita calificaciones iguales o superiores a las del profesional reemplazado.'
        },
        q2: {
          label: '2. ¿Es válido que el supervisor reemplace el Cuaderno de Obra por informes o actas semanales en Word?',
          options: [
            { text: 'No es válido: el Cuaderno de Obra (digital/PLADICOP) es obligatorio y no puede sustituirse por simples informes', why: 'En sencillo: en ejecución de obras el Cuaderno de Obra es la bitácora legal obligatoria del proyecto; ningún informe suelto lo reemplaza.' },
            { text: 'Sí es válido mientras los firme el residente cada fin de mes', why: 'Incorrecto: el reglamento exige llevar obligatoriamente el Cuaderno de Obra durante toda la ejecución.' },
            { text: 'Solo es obligatorio en obras mayores a S/ 50,000,000', why: 'Falso: el Cuaderno de Obra es obligatorio en ejecución de obras independientemente de ese umbral.' },
            { text: 'Lo lleva el postor que quedó en segundo lugar', why: 'El segundo lugar no participa en la ejecución contractual; registran anotaciones el Residente y el Inspector/Supervisor.' }
          ],
          correct: 'No es válido: el Cuaderno de Obra (digital/PLADICOP) es obligatorio y no puede sustituirse por simples informes',
          explain: 'El Cuaderno de Obra es el instrumento legal obligatorio donde se anotan las ocurrencias relevantes de la obra y no se reemplaza por informes.'
        },
        q3: {
          label: '3. Si el contratista subcontrata parte permitida de las prestaciones a un tercero, ¿quién responde ante la entidad si ese subcontratista falla?',
          options: [
            { text: 'El contratista principal mantiene la responsabilidad total por los actos u omisiones de sus subcontratistas', why: 'En sencillo: para el Estado el único responsable es quien firmó el contrato principal; nunca puede lavarse las manos echándole la culpa a su subcontratista.' },
            { text: 'Queda exonerado el contratista y la entidad solo demanda al subcontratista', why: 'Falso: la entidad tiene vínculo contractual con el contratista ganador, no con sus terceros.' },
            { text: 'La responsabilidad pasa al Área Usuaria', why: 'El Área Usuaria verifica calidad y da conformidad, jamás asume responsabilidad por fallas del contratista.' },
            { text: 'La responsabilidad la asume la DEC automáticamente', why: 'Falso: la responsabilidad de ejecutar bien el contrato siempre es íntegra del contratista.' }
          ],
          correct: 'El contratista principal mantiene la responsabilidad total por los actos u omisiones de sus subcontratistas',
          explain: 'La subcontratación autorizada no libera ni reduce jamás la responsabilidad total del contratista frente a la entidad.'
        },
        userAnswers: {}
      };
    } else if (picked === 'COMPARACION_VS_SIE_CAT') {
      currentDynamicCase = {
        badge: 'Caso Práctico: Catálogo Electrónico vs. Subasta Inversa vs. Comparación',
        scenario: `La DEC de ${entity} recibe 3 pedidos: 1) Tóner de impresora que figura en el Catálogo Electrónico de Perú Compras (S/ 55,000); 2) Combustible diésel con Ficha Técnica común aprobada (S/ 180,000); y 3) Mobiliario de oficina estándar NO catalogado, disponible de entrega inmediata (S/ 70,000).`,
        q1: {
          label: '1. ¿Qué mecanismo obligatorio corresponde al Pedido 1 (Tóner incluido en Catálogo Electrónico de Acuerdo Marco)?',
          options: [
            { text: 'Contratar obligatoriamente a través del Catálogo Electrónico de Acuerdo Marco (Perú Compras)', why: 'En sencillo: si el bien o servicio ya está dentro de un Catálogo Electrónico vigente y supera 8 UIT (o según reglas de Perú Compras), la entidad está obligada a comprar ahí antes de convocar otro proceso.' },
            { text: 'Convocar una Licitación Pública Ordinaria desde cero', why: 'Innecesario e incorrecto: teniendo Catálogo Electrónico vigente, no corresponde armar una licitación ordinaria desde cero.' },
            { text: 'Usar Comparación de Precios buscando 3 cotizaciones en la calle', why: 'Falso: la Comparación de Precios solo aplica cuando el bien/servicio NO está en Catálogo Electrónico.' },
            { text: 'Declararlo desierto sin consultar el catálogo', why: 'Sin sentido: aún no existe ningún procedimiento convocado.' }
          ],
          correct: 'Contratar obligatoriamente a través del Catálogo Electrónico de Acuerdo Marco (Perú Compras)',
          explain: 'Cuando un bien o servicio forma parte del Catálogo Electrónico de Acuerdos Marco vigente, su contratación se efectúa por dicha herramienta conforme a las directivas de Perú Compras.'
        },
        q2: {
          label: '2. ¿Qué procedimiento corresponde al Pedido 2 (Combustible con Ficha Técnica común vigente por S/ 180,000) y bajo qué criterio se adjudica?',
          options: [
            { text: 'Subasta Inversa Electrónica (SIE), donde los postores pujan en línea y gana el menor precio', why: 'En sencillo: cada vez que veas "Ficha Técnica común aprobada" (ej. combustible, cemento, azúcar), el producto es estándar y se compra por Subasta Inversa Electrónica al menor precio.' },
            { text: 'Concurso Público con evaluación de proyecto arquitectónico', why: 'Falso: el Concurso Público con evaluación técnica compleja es para servicios o consultorías, nunca para combustible con Ficha Técnica.' },
            { text: 'Diálogo Competitivo con desarrollo tecnológico', why: 'El Diálogo Competitivo es para soluciones complejas que aún no están definidas en el mercado, no para combustible común.' },
            { text: 'Compra por Innovación', why: 'Absurdo: el combustible común es un bien estandarizado existente, no una innovación tecnológica.' }
          ],
          correct: 'Subasta Inversa Electrónica (SIE), donde los postores pujan en línea y gana el menor precio',
          explain: 'Los bienes y servicios comunes incluidos en el Listado de Bienes y Servicios Comunes (con Ficha Técnica) se contratan por Subasta Inversa Electrónica (SIE).'
        },
        q3: {
          label: '3. En el Pedido 3 (Mobiliario estándar sin catálogo ni ficha técnica, disponibilidad inmediata por S/ 70,000), ¿por qué encaja Comparación de Precios?',
          options: [
            { text: 'Porque es un bien o servicio estándar, fácil de obtener de disponibilidad inmediata en el mercado y de menor cuantía (ej. S/ 70,000)', why: 'En sencillo: Comparación de Precios sirve para compras simples y rápidas ya listas para vender en el mercado (sin catálogo ni ficha técnica), como el caso clásico de S/ 70,000 del balotario.' },
            { text: 'Porque cuesta menos de 1 UIT y no requiere cotizaciones', why: 'Falso: S/ 70,000 equivale a ~13 UIT (supera 8 UIT), por eso sí requiere procedimiento y comparación de cotizaciones.' },
            { text: 'Porque es una obra de alta complejidad hospitalaria', why: 'Jamás: en obras o servicios especializados complejos está prohibida la Comparación de Precios.' },
            { text: 'Porque dura 10 años de fabricación a medida', why: 'Si requiere fabricación larga a medida NO es de disponibilidad inmediata, así que no procede Comparación de Precios.' }
          ],
          correct: 'Porque es un bien o servicio estándar, fácil de obtener de disponibilidad inmediata en el mercado y de menor cuantía (ej. S/ 70,000)',
          explain: 'Comparación de Precios aplica para bienes o servicios de disponibilidad inmediata, fáciles de obtener en el mercado y que no se fabriquen bajo especificaciones complejas.'
        },
        userAnswers: {}
      };
    } else {
      currentDynamicCase = {
        badge: 'Caso Práctico: Prohibición de Fraccionamiento y Contratos Menores',
        scenario: `${entity} intenta emitir en el mismo trimestre 6 órdenes de servicio separadas por S/ 35,000 cada una (acumulando S/ 210,000) con el mismo objeto de mantenimiento preventivo de sus sedes regionales, sin haber consolidado el requerimiento.`,
        q1: {
          label: '1. ¿Qué infracción normativa se configura al dividir artificialmente esta necesidad previsible?',
          options: [
            { text: 'Fraccionamiento ilegal por desagregación artificial para evadir un procedimiento competitivo más riguroso', why: 'En palabras sencillas: partir una misma necesidad previsible de S/ 210,000 en 6 órdenes chiquitas menores a 8 UIT para evitar hacer un Concurso Público Abreviado es fraccionamiento prohibido.' },
            { text: 'Es válido porque cada orden es menor a 8 UIT', why: 'Esa es exactamente la trampa del fraccionamiento: el hecho de que cada papelito sea menor a S/ 42,800 no lo vuelve legal si todo forma parte de una misma necesidad.' },
            { text: 'Es una Compra Pública de Innovación', why: 'La Compra Pública de Innovación es para desarrollar soluciones tecnológicas que no existen en el mercado, no para dividir mantenimientos de rutina.' },
            { text: 'Es un Acuerdo Marco automático', why: 'Los Catálogos Electrónicos de Acuerdo Marco los gestiona Perú Compras para bienes/servicios catalogados, no tienen nada que ver con partir órdenes directas.' }
          ],
          correct: 'Fraccionamiento ilegal por desagregación artificial para evadir un procedimiento competitivo más riguroso',
          explain: 'Cuando existe identidad técnica y oportunidad dentro del mismo ejercicio fiscal, la entidad debe consolidar la contratación. Dividirla en compras menores para evadir el procedimiento competitivo (S/ 210,000 correspondía a Concurso Público Abreviado) constituye fraccionamiento ilegal.'
        },
        q2: {
          label: '2. Antes de realizar una contratación menor legítima (ej. limpieza por S/ 38,000 para una sede recién creada), ¿qué debe verificar obligatoriamente la DEC?',
          options: [
            { text: 'Que no exista una contratación similar previa dentro del mismo ejercicio fiscal y si está cubierta en almacén/PAC', why: 'En palabras sencillas: antes de sacar una compra directa menor a 8 UIT, la DEC revisa si este año ya compraron lo mismo (para no caer en fraccionamiento) o si hay stock.' },
            { text: 'Solo que el proveedor tenga redes sociales', why: 'Irrelevante: la ley pide RNP vigente y verificar ausencia de impedimentos y fraccionamiento, no redes sociales.' },
            { text: 'Pedir permiso al Congreso de la República', why: 'Falso: cada entidad ejecuta sus contratos menores internamente a través de su DEC sin consultar al Congreso.' },
            { text: 'No verificar nada', why: 'Peligroso: contratar sin verificar RNP vigente, impedimentos del Art. 30 o fraccionamiento genera nulidad y responsabilidad administrativa.' }
          ],
          correct: 'Que no exista una contratación similar previa dentro del mismo ejercicio fiscal y si está cubierta en almacén/PAC',
          explain: 'Para no incurrir en fraccionamiento, la DEC debe verificar los antecedentes de contrataciones similares realizadas en los últimos meses dentro del mismo ejercicio fiscal.'
        },
        q3: {
          label: '3. En caso se inicie un Procedimiento Administrativo Sancionador (PAS) ante el TCP por una infracción de un proveedor, ¿cuál es el plazo para presentar descargos y el plazo de la Fase Instructiva?',
          options: [
            { text: '10 días hábiles para descargos y máximo 4 meses para que la Fase Instructiva emita su informe final', why: 'En palabras sencillas: en un PAS ante el Tribunal, al proveedor le dan 10 días hábiles para defenderse (descargos) y el órgano instructor tiene hasta 4 meses para emitir su informe.' },
            { text: '2 días para descargos y 12 meses de fase instructiva', why: 'Plazos cambiados: 2 días es para subsanar ofertas, no para defenderse en un proceso sancionador; y la instrucción dura máximo 4 meses, no 1 año.' },
            { text: '30 días para descargos y 2 años de fase instructiva', why: 'Plazos excesivos falsos: el PAS actual acortó plazos a 10 días hábiles para descargos y máximo 4 meses para instruir.' },
            { text: 'No existe derecho a descargos', why: 'Falso: todo procedimiento sancionador respeta el debido proceso, por eso siempre notifican para presentar descargos en 10 días hábiles.' }
          ],
          correct: '10 días hábiles para descargos y máximo 4 meses para que la Fase Instructiva emita su informe final',
          explain: 'En el PAS del TCP, la Secretaría Técnica (órgano instructor) otorga 10 días hábiles para descargos y cuenta con un máximo de 4 meses para emitir el informe final.'
        },
        userAnswers: {}
      };
    }

    ['q1', 'q2', 'q3'].forEach(k => {
      if (currentDynamicCase[k] && Array.isArray(currentDynamicCase[k].options)) {
        currentDynamicCase[k].options = shuffleArray(currentDynamicCase[k].options);
      }
    });

    renderTopesSimulator();
  };

  window.reshuffleCurrentDynamicCase = function () {
    if (!currentDynamicCase) return;
    currentDynamicCase.userAnswers = {};
    ['q1', 'q2', 'q3'].forEach(k => {
      if (currentDynamicCase[k] && Array.isArray(currentDynamicCase[k].options)) {
        currentDynamicCase[k].options = shuffleArray(currentDynamicCase[k].options);
      }
    });
    renderTopesSimulator();
  };

  window.answerDynamicSubQ = function (subKey, optIdx) {
    if (!currentDynamicCase || !currentDynamicCase[subKey]) return;
    const rawOpt = typeof optIdx === 'number'
      ? currentDynamicCase[subKey].options[optIdx]
      : optIdx;
    const selectedVal = typeof rawOpt === 'string' ? rawOpt : (rawOpt && rawOpt.text);
    if (typeof selectedVal === 'undefined') return;
    const prev = currentDynamicCase.userAnswers[subKey];
    currentDynamicCase.userAnswers[subKey] = selectedVal;
    if (!prev) {
      state.topesLabScore = state.topesLabScore || { solved: 0, correct: 0 };
      state.topesLabScore.solved++;
      if (selectedVal === currentDynamicCase[subKey].correct) {
        state.topesLabScore.correct++;
      }
      saveState();
    }
    renderTopesSimulator();
  };

  let topesActiveTab = 'SLIDER'; // 'SLIDER' | 'GAME' | 'LADDERS' | 'LAB'
  let topesSliderState = {
    monto: 180000,
    objeto: 'BIENES',
    plazoObraDias: 180,
    pctAdicional: 15
  };

  const TOPES_QUICK_GAME_ITEMS = [
    {
      badge: '💰 TOPE EN UIT / SOLES',
      prompt: 'Una entidad necesita comprar repuestos por S/ 36,000 (equivale a ~6.7 UIT). ¿Qué figura aplica?',
      options: [
        { text: 'Contrato Menor (≤ 8 UIT)', why: 'En sencillo: todo lo que cuesta hasta 8 UIT (S/ 42,800) se maneja como Contrato Menor (con RNP y registro en PLADICOP).' },
        { text: 'LP Abreviada (> 8 UIT)', why: 'No es LP Abreviada porque ese procedimiento recién empieza cuando superas S/ 42,800 (8 UIT), y aquí es S/ 36,000.' },
        { text: 'Comparación de Precios Ordinaria', why: 'La Comparación de Precios aplica encima de 8 UIT para bienes/servicios simples de entrega inmediata, no por debajo de 8 UIT.' },
        { text: 'Subasta Inversa Electrónica obligatoria', why: 'Tampoco va a SIE obligatoria cuando el monto es igual o menor a 8 UIT (S/ 42,800).' }
      ],
      correct: 'Contrato Menor (≤ 8 UIT)',
      mnemonic: '🧠 Truco «El 8 Mágico»: Todo lo que sea menor o igual a 8 UIT (S/ 42,800) es SIEMPRE Contrato Menor (con RNP vigente, registro PLADICOP e impedimentos Art. 30).'
    },
    {
      badge: '🏛️ COMPETENCIA DE APELACIÓN (ART. 74)',
      prompt: 'El proceso de selección tiene una cuantía de S/ 310,000 (~58 UIT) y un postor apela la buena pro. ¿Quién resuelve?',
      options: [
        { text: 'El Tribunal de Contrataciones Públicas - TCP (> 50 UIT)', why: 'En sencillo: la línea divisoria es 50 UIT (S/ 267,500). Como S/ 310,000 supera 50 UIT, sube directo al Tribunal (TCP).' },
        { text: 'La Entidad Contratante / AGA (≤ 50 UIT)', why: 'La Entidad (AGA) solo resuelve apelaciones hasta 50 UIT (S/ 267,500); S/ 310,000 ya superó ese tope.' },
        { text: 'El Juez Contencioso Administrativo', why: 'Al Poder Judicial recién vas después de agotar la vía administrativa (cuando el TCP o AGA ya resolvió).' },
        { text: 'La JPRD', why: 'La JPRD solo ve controversias técnicas durante la ejecución de una obra ya contratada, no apelaciones de licitación.' }
      ],
      correct: 'El Tribunal de Contrataciones Públicas - TCP (> 50 UIT)',
      mnemonic: '🧠 Truco «Media Centena = 50 UIT»: Hasta 50 UIT (S/ 267,500) resuelve la Entidad (AGA). Si pasa 1 sol de 50 UIT, sube directo al Tribunal (TCP).'
    },
    {
      badge: '⏱️ PLAZO DE APELACIÓN',
      prompt: 'Se otorgó la buena pro en una Licitación Pública Abreviada (S/ 190,000). ¿Cuántos días hábiles hay para apelar?',
      options: [
        { text: '5 días hábiles', why: 'En sencillo: todas las modalidades abreviadas (LP/CP Abreviada), SIE y Comparación de Precios tienen el plazo corto: 5 días hábiles.' },
        { text: '8 días hábiles', why: '8 días hábiles es solo para procesos ordinarios grandes (> S/ 485,000), no para una LP Abreviada.' },
        { text: '3 días hábiles', why: '3 días hábiles es el plazo para absolver consultas técnicas previas, no el plazo para presentar una apelación.' },
        { text: '10 días hábiles', why: '10 días hábiles es el plazo de la entidad para resolver ampliaciones contractuales o descargos PAS, no para apelar buena pro.' }
      ],
      correct: '5 días hábiles',
      mnemonic: '🧠 Truco «Mano Chica (5) vs. Mano Grande (8)»: Modalidades Abreviadas / SIE / Comparación de Precios = 5 días hábiles. LP y CP Ordinarias = 8 días hábiles.'
    },
    {
      badge: '⏱️ PLAZO DE APELACIÓN',
      prompt: 'Se otorgó la buena pro en una Licitación Pública Ordinaria (S/ 850,000). ¿Cuántos días hábiles hay para apelar?',
      options: [
        { text: '8 días hábiles', why: 'En sencillo: al superar S/ 485,000 es una Licitación Pública Ordinaria (proceso grande), así que el plazo para apelar sube a 8 días hábiles.' },
        { text: '5 días hábiles', why: '5 días hábiles es únicamente para modalidades abreviadas, no para procesos ordinarios de más de S/ 485,000.' },
        { text: '10 días hábiles', why: 'La ley solo prevé 5 u 8 días hábiles para apelar; 10 días hábiles es para ampliaciones contractuales o descargos.' },
        { text: '15 días hábiles', why: '15 días hábiles es el tope para pagar valorizaciones de obra, nunca para apelar una buena pro.' }
      ],
      correct: '8 días hábiles',
      mnemonic: '🧠 Truco «Mano Chica (5) vs. Mano Grande (8)»: Como supera S/ 485,000 es LP Ordinaria (proceso grande) -> Plazo grande de 8 días hábiles.'
    },
    {
      badge: '📊 ESCALERA DE PORCENTAJES',
      prompt: '¿Cuál es el porcentaje que se retiene como Garantía de Fiel Cumplimiento y también el tope máximo de penalidad por mora?',
      options: [
        { text: '10% del monto del contrato vigente', why: 'En sencillo: recuerda el 10% doble — la garantía de fiel cumplimiento vale 10% y el tope de penalidad por mora también llega hasta 10%.' },
        { text: '15% del monto del contrato', why: '15% es el límite hasta donde la AGA aprueba adicionales en obras, no la garantía ni el tope de penalidades.' },
        { text: '25% del monto del contrato', why: '25% es el límite de adicionales/reducciones en bienes, servicios y consultoría, no el porcentaje de garantía o mora.' },
        { text: '5% del monto del contrato', why: '5% está muy por debajo del porcentaje oficial fijado por la norma (que es 10%).' }
      ],
      correct: '10% del monto del contrato vigente',
      mnemonic: '🧠 Truco «El 10% Doble»: Tanto la Garantía de Fiel Cumplimiento como el tope máximo de Penalidades (mora u otras) son exactamente el 10%.'
    },
    {
      badge: '📊 ESCALERA DE PORCENTAJES',
      prompt: 'En un contrato de Bienes, Servicios o Consultoría de Obra, ¿hasta qué porcentaje puede ordenar la Entidad prestaciones adicionales o reducciones?',
      options: [
        { text: 'Hasta el 25% del monto del contrato original', why: 'En sencillo: en bienes, servicios y consultorías la regla es siempre un cuarto del contrato = hasta el 25%.' },
        { text: 'Hasta el 15% del monto del contrato', why: '15% es el primer escalón de adicionales en ejecución de OBRAS (cuando aprueba la AGA), no en bienes o servicios.' },
        { text: 'Hasta el 30% del monto del contrato', why: '30% es un umbral de OBRAS (Art. 64) y también tope societario Art. 30, pero en bienes/servicios/consultorías el techo es 25%.' },
        { text: 'Hasta el 50% del monto del contrato', why: '50% es el techo absoluto prohibido únicamente en ejecución de OBRAS; en bienes y servicios el tope máximo es 25%.' }
      ],
      correct: 'Hasta el 25% del monto del contrato original',
      mnemonic: '🧠 Truco «Un Cuarto de Queso (25%)»: Para bienes, servicios y consultorías, el límite de adicionales y reducciones es siempre 1/4 del contrato = 25%.'
    },
    {
      badge: '🏗️ ADICIONALES DE OBRA (ART. 64 LEY 32069)',
      prompt: 'En obras (solo construcción) bajo el Art. 64 de la Ley N° 32069, ¿a partir de qué porcentaje acumulado se exige autorización previa obligatoria de la Contraloría (CGR)?',
      options: [
        { text: 'Cuando supera el 30% y hasta el 50% del monto original', why: 'En sencillo: la Ley 32069 subió el umbral de la CGR del antiguo 15% al 30%. Hoy hasta 15% aprueba AGA, hasta 30% el Titular solo, y pasando el 30% (hasta 50%) interviene la CGR.' },
        { text: 'A partir del 15.1% inmediatamente', why: '¡Trampa de la ley derogada! En la vieja Ley 30225 desde >15% iba a CGR, pero con la nueva Ley 32069 del 15% al 30% lo aprueba solo el Titular.' },
        { text: 'Desde el 5% hasta el 15%', why: 'Entre 0% y 15% ni siquiera sube al Titular ni a CGR: lo aprueba directamente la AGA de la entidad.' },
        { text: 'En la Ley 32069 nunca interviene la CGR ni al 45%', why: 'Falso: cuando el adicional acumulado de obra pasa del 30% (ej. 45%) sí es obligatoria la autorización previa de la Contraloría.' }
      ],
      correct: 'Cuando supera el 30% y hasta el 50% del monto original',
      mnemonic: '🧠 Truco Art. 64 Ley 32069: ≤15% aprueba AGA | >15% a 30% aprueba el Titular (sin CGR) | >30% a 50% exige autorización previa de la CGR | >50% prohibido.'
    },
    {
      badge: '🏗️ ESCALERA DE PORCENTAJES EN OBRAS',
      prompt: 'En una obra pública, ¿qué ocurre si las prestaciones adicionales acumuladas superan el 50% del monto original del contrato?',
      options: [
        { text: 'Se resuelve el contrato (límite máximo absoluto prohibido)', why: 'En sencillo: 50% es la línea roja infranqueable en obras; si necesitas más del 50%, la ley prohíbe seguir modificando ese contrato y toca resolverlo.' },
        { text: 'Se pide permiso al MEF para llegar al 80%', why: 'Ni el MEF ni la Contraloría pueden autorizar adicionales por encima del 50% en un contrato de obra.' },
        { text: 'Se firma una adenda indefinida', why: 'Ilegal: no existen adendas sin tope ni ilimitadas para ampliar obras por encima del 50%.' },
        { text: 'Se somete a Comparación de Precios', why: 'Comparación de Precios es un procedimiento competitivo para bienes/servicios simples, jamás sirve para ampliar adicionales de obra > 50%.' }
      ],
      correct: 'Se resuelve el contrato (límite máximo absoluto prohibido)',
      mnemonic: '🧠 Truco «Mitad = Muerte del Contrato (50%)»: Ninguna obra soporta más de 50% de adicionales; pasando el 50% se resuelve.'
    },
    {
      badge: '⚖️ JPRD EN OBRAS',
      prompt: '¿A partir de qué plazo de ejecución es OBLIGATORIO incluir la Junta de Prevención y Resolución de Disputas (JPRD) en contratos de obra?',
      options: [
        { text: 'Obras con plazo igual o mayor a 240 días calendario (~8 meses)', why: 'En sencillo: si una obra va a durar 8 meses o más (240 días calendario), obligatoriamente debe tener JPRD desde el arranque.' },
        { text: 'Obras mayores a 60 días calendario', why: '60 días es una obra corta de dos meses donde no resulta obligatorio montar toda una JPRD.' },
        { text: 'Todas las obras sin excepción', why: 'Falso: las obras de corta duración (< 240 días calendario) no están obligadas a llevar JPRD.' },
        { text: 'Solo obras mayores a 365 días', why: 'El umbral fijado por la normativa actual es 240 días calendario (~8 meses), no 365 días (1 año).' }
      ],
      correct: 'Obras con plazo igual o mayor a 240 días calendario (~8 meses)',
      mnemonic: '🧠 Truco «8 Meses x 30 días = 240 días»: Obra larga (≥ 240 días calendario) lleva JPRD obligatoria desde el inicio.'
    },
    {
      badge: '🚨 SITUACIÓN DE EMERGENCIA',
      prompt: 'Realizada la entrega del bien o primera entrega en Situación de Emergencia, ¿cuál es el plazo máximo ordinario para regularizar la documentación?',
      options: [
        { text: 'Máximo 20 días hábiles (40 días hábiles en masivas)', why: 'En sencillo: primero atiendes la urgencia y luego regularizas papeles en 20 días hábiles (o 40 días hábiles si fueron muchas compras de emergencia en un mes).' },
        { text: 'Máximo 10 días hábiles', why: '¡Trampa de ley antigua! 10 días hábiles era el plazo de la derogada Ley 30225; la Ley 32069 lo amplió a 20 días hábiles.' },
        { text: 'Máximo 30 días calendario', why: 'La regularización de emergencias no se mide en 30 días calendario, sino en 20 días hábiles (o 40 en masivas).' },
        { text: 'Máximo 15 días hábiles', why: '15 días hábiles es el plazo para pagar valorizaciones tras conformidad, no para regularizar una emergencia.' }
      ],
      correct: 'Máximo 20 días hábiles (40 días hábiles en masivas)',
      mnemonic: '🧠 Truco «Emergencia 20 / 40»: En la nueva Ley 32069 tienes hasta 20 días hábiles para regularizar (y 40 días hábiles en emergencias masivas).'
    },
    {
      badge: '⏱️ MODIFICACIÓN DE CONTRATO',
      prompt: 'Presentada una solicitud de ampliación de plazo o modificación contractual por el contratista, ¿en cuántos días hábiles resuelve y notifica la Entidad (bienes/servicios)?',
      options: [
        { text: '10 días hábiles (si no responde, opera silencio positivo)', why: 'En sencillo: la entidad tiene 10 días hábiles para responder y notificar en PLADICOP; si se duerme y no responde, se aprueba automáticamente.' },
        { text: '5 días hábiles', why: '5 días hábiles es para apelar abreviadas o hacer consultas previas, pero para resolver una ampliación la entidad dispone de 10 días hábiles.' },
        { text: '15 días calendario', why: 'El plazo para resolver ampliaciones en B/S se cuenta en días HÁBILES y es de 10 días, no 15 calendario.' },
        { text: '30 días hábiles', why: '30 días hábiles es el silencio de culminación/recepción de obra, no el plazo para aprobar ampliaciones de B/S.' }
      ],
      correct: '10 días hábiles (si no responde, opera silencio positivo)',
      mnemonic: '🧠 Truco «10 Días o Gana el Contratista»: Si la Entidad no notifica su decisión en 10 días hábiles, se tiene por APROBADA automáticamente.'
    },
    {
      badge: '🎓 CERTIFICACIÓN SICAN - OECE',
      prompt: 'En el examen oficial de 72 preguntas del OECE, ¿cuáles son los puntajes mínimos para Básico, Intermedio y Avanzado?',
      options: [
        { text: 'Básico: 30 pts | Intermedio: 43 pts | Avanzado: 58 pts', why: 'En sencillo: en el SICAN oficial de 72 preguntas exigen 30 pts (42% Básico), 43 pts (60% Intermedio - Oficial de Compras) y 58 pts (81% Avanzado - Jefe DEC).' },
        { text: 'Básico: 25 pts | Intermedio: 40 pts | Avanzado: 50 pts', why: 'Esos puntajes están por debajo del mínimo real aprobado por OECE (con 40 no alcanzas Intermedio y con 50 no alcanzas Avanzado).' },
        { text: 'Básico: 36 pts | Intermedio: 50 pts | Avanzado: 65 pts', why: 'Exagera los mínimos: en realidad para Intermedio basta 43 pts (y 58 para Avanzado) sobre las 72 preguntas.' },
        { text: 'Básico: 20 pts | Intermedio: 35 pts | Avanzado: 55 pts', why: 'Puntajes incorrectos: 20 puntos de 72 es apenas 28% y no certifica en ningún nivel del OECE.' }
      ],
      correct: 'Básico: 30 pts | Intermedio: 43 pts | Avanzado: 58 pts',
      mnemonic: '🧠 Truco «30 - 43 - 58 (Vigencia 2 años)»: Oficial de Compras requiere Intermedio (43 pts) y Jefe DEC requiere Avanzado (58 pts).'
    },
    {
      badge: '📝 SUBSANACIÓN OFERTAS (ART. 78.4)',
      prompt: 'Según el Art. 78.4 del D.S. N° 009-2025-EF, ¿cuál es el plazo exacto para subsanar omisiones formales en la PLADICOP y su prórroga?',
      options: [
        { text: '2 días hábiles + 2 días hábiles adicionales a solicitud del postor', why: 'En sencillo: la nueva regla del Art. 78.4 es "2 + 2 días hábiles" (y si el postor pide la prórroga y no le contestan en 2 días, se aprueba sola).' },
        { text: '1 a 3 días hábiles sin prórroga alguna', why: '¡Trampa clásica de la ley vieja! "1 a 3 días hábiles" pertenecía al derogado D.S. 344-2018-EF (Ley 30225).' },
        { text: '10 días calendario', why: 'Demasiado largo y en días equivocados: la subsanación de ofertas siempre es corta y en días hábiles (2+2).' },
        { text: '30 días hábiles', why: '30 días hábiles paralizaría el proceso de selección; ese plazo es para silencio en recepción de obra, no subsanación.' }
      ],
      correct: '2 días hábiles + 2 días hábiles adicionales a solicitud del postor',
      mnemonic: '🧠 Truco «2 + 2 Hábiles (Art. 78.4)»: Olvida el antiguo "1 a 3 días" de la Ley 30225. Ahora son 2 días hábiles prorrogables +2 días más.'
    },
    {
      badge: '🛡️ RETENCIÓN 10% (ART. 114)',
      prompt: '¿En qué casos procede la RETENCIÓN de pago (10%) como Garantía de Fiel Cumplimiento en lugar de Carta Fianza?',
      options: [
        { text: 'B/S ≤ S/ 480,000, Obras ≤ S/ 5,000,000 o contratista MYPE sin tope de monto', why: 'En sencillo: para cualquiera hay tope (Bienes/Servicios hasta 480k y Obras hasta 5 millones), pero si eres MYPE acreditada puedes pedir retención ¡sin importar el monto!' },
        { text: 'Únicamente contratos menores ≤ 8 UIT', why: 'Falso: en contratos menores (≤ 8 UIT) ni siquiera se exige garantía de fiel cumplimiento.' },
        { text: 'Solo empresas extranjeras en obras > S/ 50,000,000', why: 'Totalmente al revés: el beneficio busca facilitar el acceso sin carta fianza a contratos menores a 480k/5M y especialmente a las MYPE nacionales.' },
        { text: 'Nunca procede en obras públicas', why: 'Falso: el Art. 114 del D.S. N° 009-2025-EF sí permite retención en obras (hasta 5M para todos, y sin límite para MYPE).' }
      ],
      correct: 'B/S ≤ S/ 480,000, Obras ≤ S/ 5,000,000 o contratista MYPE sin tope de monto',
      mnemonic: '🧠 Truco Art. 114: 480k en Bienes/Servicios · 5 Millones en Obras · MYPE ¡SIN TOPE DE MONTO!'
    },
    {
      badge: '⚖️ GARANTÍA APELACIÓN MYPE (ART. 73.2)',
      prompt: '¿Cuál es el porcentaje de la Garantía por Recurso de Apelación para una MYPE acreditada vs. un postor general?',
      options: [
        { text: 'MYPE: 0.5% (tope 25 UIT) | General: 3% (tope 300 UIT)', why: 'En sencillo: para que una MYPE pueda apelar sin quedar fuera por plata, la Ley 32069 le cobra solo 0.5% (máx 25 UIT), frente al 3% (máx 300 UIT) normal.' },
        { text: 'Ambos pagan el 10% del valor del contrato', why: '10% es la garantía de fiel cumplimiento al ganar y firmar contrato, nunca la tasa para presentar una apelación.' },
        { text: 'MYPE: 5% | General: 1%', why: 'Absurdo e invertido: la MYPE tiene descuento (0.5%, menor que el 3% general), jamás pagaría más que la gran empresa.' },
        { text: 'No se exige garantía para apelar ante el TCP', why: 'Falso: sin presentar la garantía por interposición del recurso de apelación (0.5% MYPE o 3% general), el recurso se declara inadmisible.' }
      ],
      correct: 'MYPE: 0.5% (tope 25 UIT) | General: 3% (tope 300 UIT)',
      mnemonic: '🧠 Truco Art. 73.2 Ley 32069: La MYPE tiene un súper descuento para apelar: solo 0.5% (máx. 25 UIT), frente al 3% (máx. 300 UIT) del régimen general.'
    },
    {
      badge: '📊 SEGMENTACIÓN ALTO RIESGO (ART. 125)',
      prompt: 'En la segmentación del Art. 125, ¿qué promedio de postores en los últimos 2 años califica una compra como de ALTO RIESGO?',
      options: [
        { text: '≤ 3 postores en bienes o ≤ 2 postores en servicios (o desierto previo)', why: 'En sencillo: si en los últimos 2 años casi nadie postula (3 o menos en bienes, o 2 o menos en servicios) o ya quedó desierto, es compra riesgosa (Alto Riesgo).' },
        { text: '≥ 10 postores en bienes y servicios', why: 'Al contrario: si postulan 10 o más proveedores hay mucha competencia, por lo que es una compra segura de BAJO riesgo.' },
        { text: 'Solo los contratos menores ≤ 8 UIT', why: 'Falso: los contratos menores (≤ 8 UIT) ni siquiera forman parte de la segmentación del Art. 125.' },
        { text: 'Exactamente 25 postores', why: 'Con 25 postores hay competencia altísima (bajo riesgo); la alerta salta cuando hay escasez de postores (≤ 3 bienes / ≤ 2 servicios).' }
      ],
      correct: '≤ 3 postores en bienes o ≤ 2 postores en servicios (o desierto previo)',
      mnemonic: '🧠 Truco «3 Bienes / 2 Servicios»: Poca competencia histórica (≤3 bienes / ≤2 servicios) o proceso desierto en los últimos 2 años = Alto Riesgo (Crítica / Estratégica).'
    }
  ];

  let topesQuickGameState = {
    deckOrder: [],
    deckPos: 0,
    currentOptions: null,
    streak: 0,
    bestStreak: 0,
    selected: null
  };

  function getQuickGameCurrentData() {
    if (!topesQuickGameState.deckOrder || topesQuickGameState.deckOrder.length !== TOPES_QUICK_GAME_ITEMS.length) {
      topesQuickGameState.deckOrder = shuffleArray(TOPES_QUICK_GAME_ITEMS.map((_, i) => i));
      topesQuickGameState.deckPos = 0;
      topesQuickGameState.currentOptions = null;
      topesQuickGameState.selected = null;
    }
    const realIdx = topesQuickGameState.deckOrder[topesQuickGameState.deckPos];
    const item = TOPES_QUICK_GAME_ITEMS[realIdx];
    if (!topesQuickGameState.currentOptions) {
      topesQuickGameState.currentOptions = shuffleArray(item.options);
    }
    return { item, options: topesQuickGameState.currentOptions, pos: topesQuickGameState.deckPos, total: TOPES_QUICK_GAME_ITEMS.length };
  }

  const TOPES_TRAP_ITEMS = [
    {
      topic: 'Modalidad de Selección',
      statement: '«Para comprar bienes por S/ 150,000 en el año 2026 se convoca una Adjudicación Simplificada (AS).»',
      isTrue: false,
      why: '🚨 ¡ES UNA TRAMPA CLÁSICA! La "Adjudicación Simplificada" pertenecía a la derogada Ley 30225. En la nueva Ley N° 32069 se denomina Licitación Pública Abreviada (para bienes/obras) o Concurso Público Abreviado (para servicios/consultorías).'
    },
    {
      topic: 'Competencia de Apelación (Art. 74)',
      statement: '«Si un procedimiento de selección tiene una cuantía de 48 UIT (S/ 256,800), el recurso de apelación lo resuelve la propia Entidad Contratante (AGA).»',
      isTrue: true,
      why: '✅ ¡VERDADERO! El tope de competencia del Art. 74 es 50 UIT (S/ 267,500). Como 48 UIT no supera las 50 UIT, resuelve la Entidad. Solo cuando es mayor a 50 UIT (> 50 UIT) pasa al Tribunal (TCP).'
    },
    {
      topic: 'Plazo para Regularizar Emergencia',
      statement: '«En una contratación no competitiva por Situación de Emergencia, el plazo máximo ordinario para regularizar la documentación es de 10 días hábiles desde la entrega.»',
      isTrue: false,
      why: '🚨 ¡ES UNA TRAMPA! El plazo de 10 días era de la norma anterior. Con el Reglamento D.S. N° 009-2025-EF (Ley 32069), el plazo máximo para regularizar una emergencia se amplió hasta 20 días hábiles (y 40 días hábiles en masivas).'
    },
    {
      topic: 'Ampliación de Plazo Contractual',
      statement: '«Si el contratista solicita una ampliación de plazo en bienes o servicios y la Entidad no notifica su decisión en 10 días hábiles, la solicitud queda aprobada automáticamente (silencio positivo).»',
      isTrue: true,
      why: '✅ ¡VERDADERO! La Entidad tiene 10 días hábiles para resolver y notificar a través de la PLADICOP; si no lo hace dentro de ese plazo, opera la aprobación automática.'
    },
    {
      topic: 'JPRD Obligatoria en Obras',
      statement: '«Toda obra pública con plazo de ejecución igual o mayor a 240 días calendario debe incluir obligatoriamente una Junta de Prevención y Resolución de Disputas (JPRD).»',
      isTrue: true,
      why: '✅ ¡VERDADERO! Recuerda el truco: 8 meses x 30 días = 240 días calendario. Si el plazo de la obra es ≥ 240 días calendario, la JPRD es obligatoria.'
    },
    {
      topic: 'Tope de Adicionales en Obras (Art. 64 Ley 32069)',
      statement: '«Bajo el artículo 64 de la Ley N° 32069, si una obra (solo construcción) requiere un adicional acumulado del 22%, es obligatorio pedir autorización previa a la Contraloría General de la República (CGR).»',
      isTrue: false,
      why: '🚨 ¡ES UNA TRAMPA DE LA LEY ANTIGUA! En la Ley 30225 desde 15% iba a Contraloría, pero en el Art. 64 de la NUEVA Ley N° 32069 hasta el 15% aprueba la AGA, y del >15% hasta el 30% aprueba el Titular SIN ir a la CGR. La CGR solo interviene cuando el adicional SUPERA EL 30% hasta el 50%.'
    },
    {
      topic: 'Garantía en Contrato Menor',
      statement: '«En un Contrato Menor de S/ 38,000 (≤ 8 UIT), el proveedor está obligado a presentar carta fianza por el 10% de garantía de fiel cumplimiento.»',
      isTrue: false,
      why: '🚨 ¡ES UNA TRAMPA! Los Contratos Menores (≤ 8 UIT = S/ 42,800) están EXONERADOS de presentar garantía de fiel cumplimiento (aunque SÍ exigen RNP y aplicación del Art. 30).'
    },
    {
      topic: 'Plazo de Apelación en LP Abreviada',
      statement: '«El plazo para apelar el otorgamiento de la buena pro en una Licitación Pública Abreviada es de 5 días hábiles.»',
      isTrue: true,
      why: '✅ ¡VERDADERO! En modalidades abreviadas (LP Abreviada, CP Abreviado), Subasta Inversa Electrónica y Comparación de Precios el plazo es 5 días hábiles (y 8 días hábiles en LP/CP Ordinarias).'
    },
    {
      topic: 'Subsanación de Ofertas (Art. 78.4 D.S. 009-2025-EF)',
      statement: '«En la Ley N° 32069, el plazo para subsanar omisiones formales en la PLADICOP es de 2 días hábiles, prorrogables por 2 días hábiles adicionales a solicitud del postor.»',
      isTrue: true,
      why: '✅ ¡VERDADERO! El Art. 78.4 del D.S. N° 009-2025-EF fijó el plazo en 2 días hábiles + 2 días hábiles de prórroga a pedido del postor (con silencio positivo en 2 días hábiles).'
    },
    {
      topic: 'Compatibilización vs. Estandarización',
      statement: '«Para hacer referencia a una marca específica por existir equipos preexistentes bajo el D.S. N° 009-2025-EF se aprueba un Proceso de Estandarización.»',
      isTrue: false,
      why: '🚨 ¡ES UNA TRAMPA DE NOMBRE DEROGADO! En la Ley N° 32069 y la Directiva N° 0001-2025-EF/54.01 ya no se llama "estandarización", sino COMPATIBILIZACIÓN DEL REQUERIMIENTO (aprobada por la AGA).'
    },
    {
      topic: 'Retención 10% para MYPE (Art. 114)',
      statement: '«Si una empresa acreditada como MYPE gana una obra por S/ 12,000,000, puede solicitar la retención de pago del 10% como garantía de fiel cumplimiento sin importar el monto.»',
      isTrue: true,
      why: '✅ ¡VERDADERO! Según el Art. 114 del D.S. N° 009-2025-EF, para los No MYPE el tope en obras es S/ 5,000,000, pero para las MYPE acreditadas procede con independencia del monto.'
    },
    {
      topic: 'Declaratoria de Desierto (Art. 84)',
      statement: '«Cuando un procedimiento se declara desierto, siempre es obligatorio aprobar un nuevo Expediente de Contratación antes de la segunda convocatoria aunque no cambie ningún documento.»',
      isTrue: false,
      why: '🚨 ¡ES UNA TRAMPA! Conforme al Art. 84 del D.S. N° 009-2025-EF, SOLO se vuelve a aprobar el expediente cuando el informe de causas del desierto determine modificar algún documento que motivó su aprobación.'
    }
  ];

  let topesTrapState = {
    deckOrder: [],
    deckPos: 0,
    streak: 0,
    selected: null // true | false
  };

  function getTrapCurrentItem() {
    if (!topesTrapState.deckOrder || topesTrapState.deckOrder.length !== TOPES_TRAP_ITEMS.length) {
      topesTrapState.deckOrder = shuffleArray(TOPES_TRAP_ITEMS.map((_, i) => i));
      topesTrapState.deckPos = 0;
      topesTrapState.selected = null;
    }
    return {
      item: TOPES_TRAP_ITEMS[topesTrapState.deckOrder[topesTrapState.deckPos]],
      pos: topesTrapState.deckPos,
      total: TOPES_TRAP_ITEMS.length
    };
  }

  window.answerTopesTrap = function (choiceBool) {
    if (topesTrapState.selected !== null) return;
    topesTrapState.selected = choiceBool;
    const { item } = getTrapCurrentItem();
    if (choiceBool === item.isTrue) {
      topesTrapState.streak++;
    } else {
      topesTrapState.streak = 0;
    }
    renderTopesSimulator();
  };

  window.nextTopesTrap = function () {
    const nextPos = topesTrapState.deckPos + 1;
    if (nextPos >= TOPES_TRAP_ITEMS.length) {
      topesTrapState.deckOrder = shuffleArray(TOPES_TRAP_ITEMS.map((_, i) => i));
      topesTrapState.deckPos = 0;
    } else {
      topesTrapState.deckPos = nextPos;
    }
    topesTrapState.selected = null;
    renderTopesSimulator();
  };

  const TOPES_DECISION_TREES = [
    {
      id: 'AMPLIACION',
      title: '⏱️ Árbol 1: Solicitud de Ampliación de Plazo / Modificación Contractual',
      subtitle: '¿Qué hacer cuando el contratista pide más plazo por atrasos o paralizaciones?',
      steps: [
        {
          step: 'PASO 1 · Hecho Generador',
          question: '¿Finalizó el hecho generador del atraso o paralización ajeno a la voluntad del contratista?',
          yes: 'El contratista presenta su solicitud sustentada dentro del plazo contractual vigente.',
          no: 'Si el evento aún no termina, puede solicitar ampliación parcial si es indispensable.'
        },
        {
          step: 'PASO 2 · Plazo de la Entidad para Resolver y Notificar',
          question: '¿En cuántos días hábiles debe resolver la Entidad y notificar su decisión a través de la PLADICOP (bienes y servicios)?',
          yes: '✅ En un máximo de 10 DÍAS HÁBILES contados desde el día siguiente de recibida la solicitud.',
          no: '🚨 ¡CUIDADO CON EL SILENCIO POSITIVO! Si la Entidad NO notifica en esos 10 días hábiles, se tiene por APROBADA automáticamente.'
        },
        {
          step: 'PASO 3 · Efecto sobre Garantías y Gastos Generales',
          question: '¿Qué pasa una vez aprobada la ampliación de plazo?',
          yes: 'Se actualiza el cronograma contractual y se reconocen los costos directos y gastos generales variables debidamente acreditados.',
          no: 'Recuerda: Nunca confundas los 10 días hábiles para resolver ampliación con los 5 u 8 días hábiles de apelación.'
        }
      ]
    },
    {
      id: 'ADICIONALES',
      title: '🏗️ Árbol 2: Prestaciones Adicionales (Art. 64 Ley N° 32069)',
      subtitle: 'Ruta exacta según el objeto contractual y el porcentaje acumulado',
      steps: [
        {
          step: 'PASO 1 · Identifica el Objeto del Contrato',
          question: '¿El contrato es de Bienes, Servicios o Consultoría de Obra?',
          yes: '✅ Tope máximo de adicionales o reducciones = HASTA EL 25% del monto del contrato original (siempre ajustando la garantía proporcionalmente).',
          no: 'Si es EJECUCIÓN DE OBRA (solo construcción, Art. 64), pasa al Paso 2 (Escalera 15% → 30% → 50%).'
        },
        {
          step: 'PASO 2 · Escalera Art. 64 Ley 32069 en Obras (15% y 30%)',
          question: 'En Ejecución de Obra, ¿el adicional acumulado supera el 15% o supera el 30% del monto original?',
          yes: '🔶 De >15% hasta 30%: aprueba el Titular de la Entidad SIN ir a CGR. | 🔴 De >30% hasta 50%: exige aprobación del Titular + AUTORIZACIÓN PREVIA de la Contraloría (CGR).',
          no: '🟢 Si es ≤ 15%: Lo aprueba directamente la Autoridad de la Gestión Administrativa (AGA) sin ir al Titular ni a la Contraloría.'
        },
        {
          step: 'PASO 3 · Límite Absoluto del 50% en Obras',
          question: '¿Qué ocurre si los adicionales acumulados en una obra superan el 50% del monto original?',
          yes: '🛑 LÍMITE PROHIBIDO (> 50%): Ninguna modificación en obras puede superar el 50% del valor original (se resuelve el contrato).',
          no: 'Todo adicional en ejecución exige ajustar proporcionalmente la garantía del 10%.'
        }
      ]
    },
    {
      id: 'APELACION',
      title: '⚖️ Árbol 3: Recurso de Apelación (Arts. 73.2 y 74 Ley N° 32069)',
      subtitle: 'Cómo determinar en 5 segundos el plazo, competencia (50 UIT) y garantía (3% vs. 0.5% MYPE)',
      steps: [
        {
          step: 'PASO 1 · ¿Cuál es el plazo para interponer la apelación?',
          question: '¿El procedimiento es una Modalidad Abreviada (LP/CP Abreviada), Subasta Inversa Electrónica o Comparación de Precios?',
          yes: '✅ Plazo = 5 DÍAS HÁBILES siguientes de notificado el otorgamiento de la buena pro en la PLADICOP.',
          no: '🔵 Si es Licitación Pública (LP) o Concurso Público (CP) Ordinario → Plazo = 8 DÍAS HÁBILES.'
        },
        {
          step: 'PASO 2 · ¿Quién es competente para resolver la apelación? (Frontera 50 UIT - Art. 74)',
          question: '¿La cuantía del procedimiento de selección es menor o igual a 50 UIT (≤ S/ 267,500)?',
          yes: '🏛️ Resuelve la propia ENTIDAD CONTRATANTE a través de la Autoridad de la Gestión Administrativa (AGA). Nunca el Comité.',
          no: '⚖️ Si supera las 50 UIT (> S/ 267,500) o es Acuerdo Marco, resuelve el TRIBUNAL DE CONTRATACIONES PÚBLICAS (TCP) del OECE.'
        },
        {
          step: 'PASO 3 · Garantía de Apelación (Art. 73.2) y Subsanación de Admisibilidad',
          question: '¿Qué porcentaje de garantía se exige al apelar y qué pasa si falta un requisito subsanable?',
          yes: '💰 Postor general: 3% (tope 300 UIT) | Postor MYPE acreditado: 0.5% (tope 25 UIT).',
          no: '⏱️ Si falta algún requisito de admisibilidad subsanable, se otorgan 2 DÍAS HÁBILES para subsanar.'
        }
      ]
    },
    {
      id: 'INCUMPLIMIENTO',
      title: '🚨 Árbol 4: Penalidades, Mora (10%) y Resolución del Contrato',
      subtitle: 'Cuándo requerir cumplimiento y cuándo resolver directamente',
      steps: [
        {
          step: 'PASO 1 · Cálculo y Tope de Penalidades',
          question: '¿El contratista incurrió en retraso injustificado o en otras penalidades previstas en el contrato?',
          yes: 'Se aplica la penalidad diaria por mora: (0.10 x Monto) / (F x Plazo). El TOPE MÁXIMO acumulable es el 10% del monto del contrato vigente.',
          no: 'Si el retraso es justificado y cuenta con ampliación aprobada, no se aplica penalidad por mora.'
        },
        {
          step: 'PASO 2 · ¿Se requiere carta previa de apercibimiento?',
          question: '¿El contratista ya acumuló el monto máximo de penalidad por mora (10%) o la situación de incumplimiento es irreversible?',
          yes: '⚡ NO se requiere requerimiento previo: La Entidad puede RESOLVER EL CONTRATO directamente notificando su decisión.',
          no: 'Si es un incumplimiento subsanable y aún no llega al 10% de mora, se le apercibe otorgándole plazo para subsanar bajo apercibimiento de resolver.'
        },
        {
          step: 'PASO 3 · Consecuencias de la Resolución por Culpa del Contratista',
          question: '¿Qué acciones ejecuta la Entidad tras quedar consentida la resolución contractual?',
          yes: '1) Ejecuta el 10% de la Garantía de Fiel Cumplimiento y 2) Comunica la infracción al Tribunal (TCP) para el procedimiento sancionador.',
          no: 'El saldo pendiente de la prestación puede contratarse mediante el mecanismo previsto en el Reglamento.'
        }
      ]
    }
  ];

  let activeTreeId = 'AMPLIACION';

  window.selectDecisionTree = function (treeId) {
    activeTreeId = treeId;
    renderTopesSimulator();
  };

  window.openPocketSummary = function () {
    switchView('topes');
    topesActiveTab = 'POCKET';
    renderTopesSimulator();
  };

  window.openExpress5Min = function () {
    switchView('topes');
    topesActiveTab = 'EXPRESS5';
    renderTopesSimulator();
  };

  const DAYS_GAME_ITEMS = [
    { prompt: "Subsanación de ofertas en la PLADICOP (plazo principal de 2 días + 2 de prórroga, Art. 78.4 D.S. 009-2025-EF)", num: "2 (+2) días", correct: "HABILES", why: "Art. 78.4 D.S. 009-2025-EF: El postor cuenta con 2 DÍAS HÁBILES desde el día siguiente de la notificación en la PLADICOP (+ 2 días hábiles adicionales a solicitud)." },
    { prompt: "Firmeza de una DECISIÓN emitida por la JPRD si ninguna parte la objeta (Directiva 002-2025-OECE-CD)", num: "7 días", correct: "CALENDARIO", why: "¡Trampa clásica de JPRD! La DECISIÓN queda firme en 7 DÍAS CALENDARIO (mientras que el pronunciamiento sobre una Recomendación es en 7 días hábiles)." },
    { prompt: "Pronunciamiento de la Entidad sobre una RECOMENDACIÓN de la JPRD (Directiva 002-2025-OECE-CD)", num: "7 días", correct: "HABILES", why: "En JPRD: Recomendación = 7 DÍAS HÁBILES para pronunciarse. Decisión = 7 días calendario para quedar firme." },
    { prompt: "Plazo de la Entidad para iniciar la implementación de una DECISIÓN firme de la JPRD", num: "10 días", correct: "CALENDARIO", why: "Directiva N° 002-2025-OECE-CD: Una vez firme la decisión de la JPRD, la Entidad tiene 10 DÍAS CALENDARIO para iniciar su implementación." },
    { prompt: "Duración mínima del contrato para que sea OBLIGATORIA la JPRD", num: ">= 240 días", correct: "CALENDARIO", why: "El umbral mínimo de duración contractual para la obligatoriedad de la JPRD es de 240 DÍAS CALENDARIO (~8 meses)." },
    { prompt: "Plazo máximo para pagar una valorización luego de otorgada la conformidad", num: "15 días", correct: "HABILES", why: "El pago de valorizaciones tras su conformidad tiene un plazo máximo de 15 DÍAS HÁBILES." },
    { prompt: "Silencio de la Entidad tras el aviso de culminación de obra (presunción de conformidad)", num: "30 días", correct: "HABILES", why: "Comunicada la culminación de la obra, si la Entidad no se pronuncia en 30 DÍAS HÁBILES se presume legalmente la conformidad." },
    { prompt: "Plazo para interponer Recurso de Apelación (8 en LP/CP y 5 en Modalidad Abreviada)", num: "8 o 5 días", correct: "HABILES", why: "Todos los plazos de impugnación (8 días en LP/CP y 5 días en abreviadas) se computan en DÍAS HÁBILES." },
    { prompt: "Consultas técnicas en la difusión del requerimiento en PLADICOP (5 para proveedores y 3 para absolver)", num: "5 y 3 días", correct: "HABILES", why: "En la difusión del requerimiento por PLADICOP son mínimo 5 DÍAS HÁBILES para consultas y 3 DÍAS HÁBILES para absolución." },
    { prompt: "Regularización de contratación no competitiva por Situación de Emergencia (20 ordinaria / 40 masiva)", num: "20 o 40 días", correct: "HABILES", why: "La regularización en emergencia es de máximo 20 DÍAS HÁBILES (o 40 DÍAS HÁBILES cuando son contrataciones masivas en un mes)." }
  ];

  let daysGameState = { deckOrder: [], deckPos: 0, selected: null, streak: 0, best: 0 };

  function getDaysCurrentItem() {
    if (!daysGameState.deckOrder || daysGameState.deckOrder.length !== DAYS_GAME_ITEMS.length) {
      daysGameState.deckOrder = shuffleArray(DAYS_GAME_ITEMS.map((_, i) => i));
      daysGameState.deckPos = 0;
      daysGameState.selected = null;
    }
    return {
      item: DAYS_GAME_ITEMS[daysGameState.deckOrder[daysGameState.deckPos]],
      pos: daysGameState.deckPos,
      total: DAYS_GAME_ITEMS.length
    };
  }

  window.answerDaysGame = function (choice) {
    if (daysGameState.selected) return;
    daysGameState.selected = choice;
    const { item } = getDaysCurrentItem();
    if (choice === item.correct) {
      daysGameState.streak++;
      if (daysGameState.streak > daysGameState.best) daysGameState.best = daysGameState.streak;
    } else {
      daysGameState.streak = 0;
    }
    renderTopesSimulator();
  };

  window.nextDaysGame = function () {
    const nextPos = daysGameState.deckPos + 1;
    if (nextPos >= DAYS_GAME_ITEMS.length) {
      daysGameState.deckOrder = shuffleArray(DAYS_GAME_ITEMS.map((_, i) => i));
      daysGameState.deckPos = 0;
    } else {
      daysGameState.deckPos = nextPos;
    }
    daysGameState.selected = null;
    renderTopesSimulator();
  };

  const ACTORS_GAME_ITEMS = [
    { task: "Aprobar el Expediente de Contratación, el PAC y el proceso de Compatibilización (Directiva 0001-2025-EF/54.01)", correct: "AGA", why: "Art. 25 de la Ley N° 32069: La Autoridad de la Gestión Administrativa (AGA: Secretario General, Gerente General o Gerente Municipal) aprueba el PAC, expedientes y compatibilización." },
    { task: "Evaluar y aprobar el informe para exceptuar el uso de la Subasta Inversa Electrónica (SIE) por riesgo de mercado", correct: "AGA", why: "La Autoridad de la Gestión Administrativa (AGA) evalúa y aprueba exceptuar la SIE previo informe sustentado de la DEC." },
    { task: "Resolver un Recurso de Apelación cuando la cuantía del procedimiento es igual o menor a 50 UIT (<= S/ 267,500)", correct: "AGA", why: "Art. 74 de la Ley N° 32069: En procedimientos de cuantía <= 50 UIT resuelve la Entidad Contratante a través de la Autoridad de la Gestión Administrativa (AGA)." },
    { task: "Resolver un Recurso de Apelación cuando la cuantía del procedimiento SUPERA las 50 UIT (> S/ 267,500)", correct: "TCP", why: "Art. 74 de la Ley N° 32069: Cuando la cuantía supera las 50 UIT (o en Acuerdos Marco), la competencia resolutiva corresponde al Tribunal de Contrataciones Públicas (TCP del OECE)." },
    { task: "Elaborar la Estrategia de Contratación, realizar la Segmentación (Art. 42 y 125) y conducir la Interacción con el Mercado", correct: "DEC", why: "La Dependencia Encargada de las Contrataciones (DEC), a través de sus Oficiales de Compras certificados, elabora la Estrategia de Contratación y realiza la segmentación." },
    { task: "Brindar soporte técnico especializado o formular el requerimiento en proyectos u hospitales de alta complejidad", correct: "ATE", why: "Art. 25 de la Ley N° 32069: El Área Técnica Estratégica (ATE) interviene cuando el requerimiento exige alto nivel de especialización técnica que supera al área usuaria." },
    { task: "Verificar el cumplimiento de las especificaciones técnicas de los bienes entregados y emitir la CONFORMIDAD de recepción", correct: "USUARIA", why: "El Área Usuaria es la responsable de verificar la calidad/cumplimiento de los bienes o servicios y emitir la conformidad (o solicitar su rectificación)." },
    { task: "Imponer sanciones de multa o inhabilitación a proveedores en la Fase Sancionadora del PAS", correct: "TCP", why: "El Tribunal de Contrataciones Públicas (TCP) es el órgano colegiado encargado de la Fase Sancionadora del PAS (mientras la Secretaría Técnica lleva la Fase Instructiva)." }
  ];

  const ACTORS_BASE_BTNS = [
    { code: 'AGA', label: '🏛️ AGA (Autoridad Gestión Administrativa)' },
    { code: 'DEC', label: '🛒 DEC (Oficiales de Compras)' },
    { code: 'USUARIA', label: '📋 Área Usuaria' },
    { code: 'ATE', label: '🔬 ATE (Área Técnica Estratégica)' },
    { code: 'TCP', label: '⚖️ TCP (Tribunal de Contrataciones)' }
  ];

  let actorsGameState = { deckOrder: [], deckPos: 0, currentBtns: null, selected: null, streak: 0, best: 0 };

  function getActorsCurrentData() {
    if (!actorsGameState.deckOrder || actorsGameState.deckOrder.length !== ACTORS_GAME_ITEMS.length) {
      actorsGameState.deckOrder = shuffleArray(ACTORS_GAME_ITEMS.map((_, i) => i));
      actorsGameState.deckPos = 0;
      actorsGameState.currentBtns = null;
      actorsGameState.selected = null;
    }
    if (!actorsGameState.currentBtns) {
      actorsGameState.currentBtns = shuffleArray(ACTORS_BASE_BTNS);
    }
    return {
      item: ACTORS_GAME_ITEMS[actorsGameState.deckOrder[actorsGameState.deckPos]],
      btns: actorsGameState.currentBtns,
      pos: actorsGameState.deckPos,
      total: ACTORS_GAME_ITEMS.length
    };
  }

  window.answerActorsGame = function (choice) {
    if (actorsGameState.selected) return;
    actorsGameState.selected = choice;
    const { item } = getActorsCurrentData();
    if (choice === item.correct) {
      actorsGameState.streak++;
      if (actorsGameState.streak > actorsGameState.best) actorsGameState.best = actorsGameState.streak;
    } else {
      actorsGameState.streak = 0;
    }
    renderTopesSimulator();
  };

  window.nextActorsGame = function () {
    const nextPos = actorsGameState.deckPos + 1;
    if (nextPos >= ACTORS_GAME_ITEMS.length) {
      actorsGameState.deckOrder = shuffleArray(ACTORS_GAME_ITEMS.map((_, i) => i));
      actorsGameState.deckPos = 0;
    } else {
      actorsGameState.deckPos = nextPos;
    }
    actorsGameState.currentBtns = shuffleArray(ACTORS_BASE_BTNS);
    actorsGameState.selected = null;
    renderTopesSimulator();
  };

  // ==========================================
  // 7B. SIMULACRO INTERACTIVO DE MONTOS Y RANGOS (BIENES Y SERVICIOS)
  // ==========================================
  let montosSimState = {
    uitYear: '2025',      // '2025' (UIT S/ 5,350 -> 8 UIT = S/ 42,800) | '2026' (UIT S/ 5,500 -> 8 UIT = S/ 44,000)
    objFilter: 'BOTH',    // 'BOTH' | 'BIENES' | 'SERVICIOS'
    qTypeFilter: 'MIXED', // 'MIXED' | 'RANGES' | 'CASES'
    mode: 'PRACTICE',     // 'PRACTICE' | 'EXAM'
    deck: [],
    pos: 0,
    selected: null,
    solved: 0,
    correctCount: 0,
    streak: 0,
    bestStreak: 0,
    examResults: [],
    finishedExam: false
  };

  function getMontosUitCfg(year) {
    if (year === '2026') {
      return {
        year: '2026',
        uit: 5500,
        uitStr: '5,500',
        eightUit: 44000,
        eightUitStr: '44,000',
        fiftyUit: 275000,
        fiftyUitStr: '275,000',
        ordBs: 485000,
        ordBsStr: '485,000',
        cpMax: 100000,
        cpMaxStr: '100,000',
        label: 'Ley N° 32513 · Año 2026 (UIT S/ 5,500 → 8 UIT = S/ 44,000)'
      };
    }
    return {
      year: '2025',
      uit: 5350,
      uitStr: '5,350',
      eightUit: 42800,
      eightUitStr: '42,800',
      fiftyUit: 267500,
      fiftyUitStr: '267,500',
      ordBs: 485000,
      ordBsStr: '485,000',
      cpMax: 100000,
      cpMaxStr: '100,000',
      label: 'Balotario OECE · Año 2025 (UIT S/ 5,350 → 8 UIT = S/ 42,800)'
    };
  }

  function resolveMontosProc(obj, monto, cfg, specialFlag) {
    const isServ = obj === 'SERVICIOS' || obj === 'CONSULTORIA';
    const isObra = obj === 'OBRAS';
    const limitOrd = isObra ? 5000000 : cfg.ordBs;
    const limitOrdStr = isObra ? '5,000,000' : cfg.ordBsStr;
    const apelOrg = monto <= cfg.fiftyUit
      ? `Entidad Contratante (AGA, por ser ≤ 50 UIT = S/ ${cfg.fiftyUitStr})`
      : `Tribunal de Contrataciones Públicas - TCP (por superar 50 UIT = S/ ${cfg.fiftyUitStr})`;
    const retCap = isObra ? 5000000 : 480000;
    const retCapStr = isObra ? '5,000,000' : '480,000';
    const retNote = monto <= retCap
      ? `Retención 10% (Art. 114): SÍ procede en ${isObra ? 'Obras' : 'B/S'} (≤ S/ ${retCapStr}) y para MYPE sin tope.`
      : `Retención 10% (Art. 114): NO procede para empresas No-MYPE (> S/ ${retCapStr}); solo MYPE en REMYPE puede pedirla sin tope.`;
    const supNote = isObra
      ? (monto >= 4300000
        ? ' Supervisor externo OBLIGATORIO (≥ S/ 4,300,000).'
        : ' Permite Inspector de obra interno o Supervisor (< S/ 4,300,000).')
      : '';

    if (monto <= cfg.eightUit) {
      return {
        proc: 'Contrato Menor',
        rangeText: `≤ 8 UIT (Hasta S/ ${cfg.eightUitStr})`,
        appealDays: 'No aplica apelación de selección competitiva',
        apelOrg: 'Gestión directa por la DEC (RNP vigente, PLADICOP e impedimentos Art. 30 obligatorios)',
        retNote: 'Exonerado de Garantía de Fiel Cumplimiento por ser ≤ 8 UIT.'
      };
    }

    if (specialFlag === 'FICHA_SIE') {
      const sieAppeal = monto >= cfg.ordBs ? '8 días hábiles (por cuantía ≥ S/ 485,000, Art. 304 D.S. 009-2025-EF)' : '5 días hábiles (regla general SIE)';
      return {
        proc: 'Subasta Inversa Electrónica (SIE)',
        rangeText: `> 8 UIT (> S/ ${cfg.eightUitStr}) en adelante para bienes/servicios comunes con Ficha Técnica`,
        appealDays: sieAppeal,
        apelOrg,
        retNote
      };
    }

    if (specialFlag === 'INMEDIATO_CP' && !isObra && obj !== 'CONSULTORIA' && monto <= cfg.cpMax) {
      return {
        proc: 'Comparación de Precios',
        rangeText: `> 8 UIT (> S/ ${cfg.eightUitStr}) hasta S/ ${cfg.cpMaxStr} (disponibilidad inmediata ≤ 5 días hábiles)`,
        appealDays: '5 días hábiles desde notificación en PLADICOP',
        apelOrg,
        retNote
      };
    }

    if (monto < limitOrd) {
      const procName = isServ ? 'Concurso Público Abreviado' : 'Licitación Pública Abreviada';
      return {
        proc: procName,
        rangeText: `> 8 UIT (> S/ ${cfg.eightUitStr}) y menor a S/ ${limitOrdStr}`,
        appealDays: '5 días hábiles desde notificación en PLADICOP',
        apelOrg,
        retNote: retNote + supNote
      };
    }

    return {
      proc: isServ ? 'Concurso Público (Ordinario)' : 'Licitación Pública (Ordinaria)',
      rangeText: `Igual o mayor a S/ ${limitOrdStr} (≥ S/ ${limitOrdStr})${isObra && monto >= 79000000 ? ' — sujeto a Precalificación ≥ S/ 79M' : ''}`,
      appealDays: '8 días hábiles desde notificación en PLADICOP',
      apelOrg,
      retNote: retNote + supNote
    };
  }

  function formatSolesNum(n) {
    return 'S/ ' + Number(n).toLocaleString('es-PE');
  }

  function buildMontosQuestionPool(cfg, objFilter, qTypeFilter) {
    const eStr = cfg.eightUitStr;
    const fStr = cfg.fiftyUitStr;
    const oStr = cfg.ordBsStr;
    const cStr = cfg.cpMaxStr;
    const uStr = cfg.uitStr;

    const curatedRanges = [
      {
        id: 'R_LP_ABREV',
        objKind: 'BIENES',
        qKind: 'RANGES',
        badge: '📏 RANGO EXACTO · BIENES',
        prompt: `En compras de BIENES (régimen UIT S/ ${uStr}), ¿de qué monto a qué monto corresponde convocar una Licitación Pública Abreviada?`,
        correct: `Mayor a S/ ${eStr} (> 8 UIT) y menor a S/ ${oStr}`,
        options: [
          { text: `Mayor a S/ ${eStr} (> 8 UIT) y menor a S/ ${oStr}`, why: `¡Exacto! En BIENES, apenas superas las 8 UIT (S/ ${eStr}) y mientras el monto sea menor a S/ ${oStr} (hasta S/ 484,999.99), corresponde Licitación Pública Abreviada.` },
          { text: `Desde S/ 1 hasta S/ ${eStr} (≤ 8 UIT)`, why: `Incorrecto: hasta S/ ${eStr} (≤ 8 UIT) no hay licitación competitiva; se tramita como Contrato Menor.` },
          { text: `Igual o mayor a S/ ${oStr} (≥ S/ ${oStr})`, why: `Incorrecto: desde S/ ${oStr} hacia arriba ya pasa al régimen grande → Licitación Pública Ordinaria.` },
          { text: `Mayor a S/ ${eStr} y hasta S/ ${cStr} únicamente`, why: `Incorrecto: el tope de S/ ${cStr} es para Comparación de Precios (entrega ≤ 5d hábiles); la Licitación Pública Abreviada sube hasta menos de S/ ${oStr}.` }
        ],
        ruleSummary: `Bienes > 8 UIT (> S/ ${eStr}) y < S/ ${oStr} = Licitación Pública Abreviada.`,
        appealNote: `Apelación: 5 días hábiles · Si ≤ S/ ${fStr} (50 UIT) resuelve Entidad (AGA); si > S/ ${fStr} resuelve el TCP.`
      },
      {
        id: 'R_LP_ORD',
        objKind: 'BIENES',
        qKind: 'RANGES',
        badge: '📏 RANGO EXACTO · BIENES',
        prompt: `¿A partir de qué monto es obligatorio convocar una Licitación Pública Ordinaria (clásica) para adquirir BIENES?`,
        correct: `Desde igual o mayor a S/ ${oStr} (≥ S/ ${oStr}) en adelante`,
        options: [
          { text: `Desde igual o mayor a S/ ${oStr} (≥ S/ ${oStr}) en adelante`, why: `¡Correcto! Conforme al Art. 14 de la Ley de Presupuesto y la Ley N° 32069, las compras de bienes ≥ S/ ${oStr} van por Licitación Pública Ordinaria.` },
          { text: `Desde mayor a S/ ${eStr} (> 8 UIT)`, why: `Incorrecto: al pasar S/ ${eStr} primero entras a Licitación Pública Abreviada, hasta antes de llegar a S/ ${oStr}.` },
          { text: `Únicamente cuando supera S/ 5,000,000`, why: `¡Trampa clásica! S/ 5,000,000 es la frontera entre LP Abreviada y LP Ordinaria para EJECUCIÓN DE OBRAS, no para Bienes.` },
          { text: `Desde mayor a S/ ${cStr}`, why: `Incorrecto: S/ ${cStr} es el techo de Comparación de Precios; entre S/ ${cStr} y S/ 484,999 sigue siendo LP Abreviada.` }
        ],
        ruleSummary: `Bienes ≥ S/ ${oStr} = Licitación Pública Ordinaria.`,
        appealNote: `Apelación: 8 días hábiles · Resuelve siempre el TCP del OECE (porque ≥ S/ ${oStr} supera ampliamente las 50 UIT = S/ ${fStr}).`
      },
      {
        id: 'R_BIENES_485_EXACTO',
        objKind: 'BIENES',
        qKind: 'RANGES',
        badge: '⚠️ FRONTERA EXACTA S/ 485,000 · BIENES',
        prompt: `Si una entidad va a comprar bienes por exactamente S/ ${oStr}, ¿a qué procedimiento pertenece ese monto exacto según el Art. 14 de la Ley de Presupuesto?`,
        correct: `Licitación Pública Ordinaria (porque rige desde igual o mayor a S/ ${oStr})`,
        options: [
          { text: `Licitación Pública Ordinaria (porque rige desde igual o mayor a S/ ${oStr})`, why: `¡Correcto! La norma fija Licitación Pública Ordinaria para montos IGUALES o mayores a S/ ${oStr}; la Abreviada llega solo hasta menos de S/ ${oStr}.` },
          { text: `Licitación Pública Abreviada (hasta S/ 500,000)`, why: `Incorrecto: la Abreviada NO llega a S/ 500,000 sino hasta menor a S/ ${oStr} (S/ 484,999.99).` },
          { text: `Concurso Público Ordinario`, why: `Incorrecto: el Concurso Público es para Servicios o Consultorías, jamás para compra de Bienes.` },
          { text: `Comparación de Precios`, why: `Incorrecto: Comparación de Precios tiene tope máximo de S/ ${cStr}.` }
        ],
        ruleSummary: `Frontera exacta: < S/ ${oStr} = Abreviada | ≥ S/ ${oStr} = Ordinaria.`,
        appealNote: `Al entrar a Licitación Pública Ordinaria, el plazo para apelar sube de 5 a 8 días hábiles.`
      },
      {
        id: 'R_CP_ABREV',
        objKind: 'SERVICIOS',
        qKind: 'RANGES',
        badge: '📏 RANGO EXACTO · SERVICIOS Y CONSULTORÍAS',
        prompt: `En SERVICIOS en general y CONSULTORÍAS (régimen UIT S/ ${uStr}), ¿de qué monto a qué monto corresponde un Concurso Público Abreviado?`,
        correct: `Mayor a S/ ${eStr} (> 8 UIT) y menor a S/ ${oStr}`,
        options: [
          { text: `Mayor a S/ ${eStr} (> 8 UIT) y menor a S/ ${oStr}`, why: `¡Exacto! Servicios y consultorías que superan 8 UIT (S/ ${eStr}) y están por debajo de S/ ${oStr} van por Concurso Público Abreviado.` },
          { text: `Igual o mayor a S/ ${oStr} (≥ S/ ${oStr})`, why: `Incorrecto: de S/ ${oStr} a más corresponde Concurso Público Ordinario, no Abreviado.` },
          { text: `Hasta S/ ${eStr} (≤ 8 UIT)`, why: `Incorrecto: hasta S/ ${eStr} es Contrato Menor (adquisición directa por DEC, sin concurso competitivo).` },
          { text: `Mayor a S/ ${oStr} y hasta S/ 5,000,000`, why: `Incorrecto: el tramo hasta S/ 5,000,000 aplica solo a Licitación Pública Abreviada de Obras.` }
        ],
        ruleSummary: `Servicios / Consultorías > 8 UIT (> S/ ${eStr}) y < S/ ${oStr} = Concurso Público Abreviado.`,
        appealNote: `Apelación: 5 días hábiles · Si ≤ S/ ${fStr} resuelve la Entidad (AGA); si > S/ ${fStr} resuelve el TCP.`
      },
      {
        id: 'R_CP_ORD',
        objKind: 'SERVICIOS',
        qKind: 'RANGES',
        badge: '📏 RANGO EXACTO · SERVICIOS Y CONSULTORÍAS',
        prompt: `¿Desde qué monto corresponde convocar un Concurso Público Ordinario para SERVICIOS en general o CONSULTORÍAS?`,
        correct: `Igual o mayor a S/ ${oStr} (≥ S/ ${oStr})`,
        options: [
          { text: `Igual o mayor a S/ ${oStr} (≥ S/ ${oStr})`, why: `¡Correcto! Para servicios y consultorías, el tope ordinario empieza en igual o mayor a S/ ${oStr}.` },
          { text: `Mayor a S/ ${cStr}`, why: `Incorrecto: pasando S/ ${cStr} (hasta S/ 484,999.99) todavía estás en Concurso Público Abreviado.` },
          { text: `Igual o mayor a S/ 5,000,000`, why: `Incorrecto: S/ 5,000,000 es el tope de ejecución de OBRAS, nunca de servicios o consultorías.` },
          { text: `Entre S/ ${eStr} y S/ ${oStr}`, why: `Incorrecto: ese rango intermedio pertenece al Concurso Público Abreviado, con apelación de 5 días hábiles.` }
        ],
        ruleSummary: `Servicios / Consultorías ≥ S/ ${oStr} = Concurso Público Ordinario.`,
        appealNote: `Apelación: 8 días hábiles ante el Tribunal de Contrataciones Públicas (TCP del OECE).`
      },
      {
        id: 'R_DIF_BS',
        objKind: 'BOTH',
        qKind: 'RANGES',
        badge: '⚖️ CLAVE ANTI-CONFUSIÓN · BIENES VS. SERVICIOS',
        prompt: `Ambos procedimientos cubren el rango «> S/ ${eStr} y < S/ ${oStr}». ¿Cuál es la regla para no confundir Licitación Pública Abreviada con Concurso Público Abreviado?`,
        correct: `Licitación Pública Abreviada = BIENES | Concurso Público Abreviado = SERVICIOS y CONSULTORÍAS`,
        options: [
          { text: `Licitación Pública Abreviada = BIENES | Concurso Público Abreviado = SERVICIOS y CONSULTORÍAS`, why: `¡Regla de oro! En la Ley N° 32069 toda Licitación (ordinaria o abreviada) es para BIENES (u Obras) y todo Concurso (ordinario o abreviado) es para SERVICIOS o Consultorías.` },
          { text: `Licitación Pública Abreviada = Servicios de limpieza | Concurso Público Abreviado = Compra de autos`, why: `Está exactamente al revés: los autos (bienes) van por Licitación y la limpieza (servicio) va por Concurso.` },
          { text: `No existe Concurso Público Abreviado; todo entre S/ ${eStr} y S/ ${oStr} se llama Adjudicación Simplificada`, why: `¡Trampa de norma antigua! 'Adjudicación Simplificada' era de la derogada Ley 30225.` },
          { text: `Se elige libremente cualquiera de los dos nombres según prefiera la DEC`, why: `Incorrecto: el nombre depende obligatoriamente del objeto (bienes vs. servicios/consultoría).` }
        ],
        ruleSummary: `Mismo rango (> 8 UIT a < S/ ${oStr}): Bienes → LP Abreviada | Servicios/Consultorías → CP Abreviado.`,
        appealNote: `En ambos procedimientos abreviados, el plazo de apelación es de 5 días hábiles.`
      },
      {
        id: 'R_CONTRATO_MENOR',
        objKind: 'BOTH',
        qKind: 'RANGES',
        badge: '📏 RANGO EXACTO · CONTRATO MENOR',
        prompt: `¿De qué monto a qué monto aplica el Contrato Menor en Bienes y Servicios bajo la UIT de S/ ${uStr}?`,
        correct: `Desde S/ 1 hasta igual o menor a 8 UIT (≤ S/ ${eStr})`,
        options: [
          { text: `Desde S/ 1 hasta igual o menor a 8 UIT (≤ S/ ${eStr})`, why: `¡Exacto! 8 × S/ ${uStr} = S/ ${eStr}. Todo bien o servicio ≤ S/ ${eStr} califica como Contrato Menor (con RNP, PLADICOP e impedimentos Art. 30).` },
          { text: `Hasta 50 UIT (≤ S/ ${fStr})`, why: `Incorrecto: 50 UIT (S/ ${fStr}) es la frontera para saber quién resuelve la APELACIÓN (AGA vs. TCP), nunca el tope de Contrato Menor.` },
          { text: `Hasta S/ ${cStr}`, why: `Incorrecto: S/ ${cStr} es el techo de Comparación de Precios, que sí es un procedimiento competitivo.` },
          { text: `Solo hasta 1 UIT (S/ ${uStr})`, why: `Incorrecto: el límite legal del Contrato Menor en la Ley N° 32069 es 8 UIT.` }
        ],
        ruleSummary: `Contrato Menor (Bienes y Servicios) = ≤ 8 UIT (≤ S/ ${eStr} con UIT S/ ${uStr}).`,
        appealNote: `En Contratos Menores NO hay apelación competitiva ni garantía de fiel cumplimiento, pero SÍ RNP vigente y registro en PLADICOP.`
      },
      {
        id: 'R_COMPARACION_PRECIOS',
        objKind: 'BOTH',
        qKind: 'RANGES',
        badge: '📏 RANGO Y REQUISITO · COMPARACIÓN DE PRECIOS',
        prompt: `¿De qué monto a qué monto aplica Comparación de Precios en Bienes y Servicios, y qué condición técnica es obligatoria?`,
        correct: `Mayor a 8 UIT (> S/ ${eStr}) hasta S/ ${cStr}, solo si son estándar y de entrega/disponibilidad ≤ 5 días hábiles`,
        options: [
          { text: `Mayor a 8 UIT (> S/ ${eStr}) hasta S/ ${cStr}, solo si son estándar y de entrega/disponibilidad ≤ 5 días hábiles`, why: `¡Correcto! Además su único factor es el menor precio y nunca aplica para bienes a medida ni para consultorías.` },
          { text: `De S/ 0 hasta S/ ${oStr} para cualquier obra o consultoría`, why: `Incorrecto: no aplica ni ≤ 8 UIT, ni por encima de S/ ${cStr}, ni tampoco para consultorías u obras.` },
          { text: `Desde S/ ${cStr} hasta S/ ${oStr}`, why: `Incorrecto: S/ ${cStr} es su TOPE MÁXIMO, no su piso mínimo.` },
          { text: `Sin límite de monto siempre que haya 3 cotizaciones`, why: `Incorrecto: tiene techo estricto de S/ ${cStr} y requiere entrega/ejecución ≤ 5 días hábiles.` }
        ],
        ruleSummary: `Comparación de Precios = > S/ ${eStr} hasta S/ ${cStr} (Bienes/Servicios estándar, entrega ≤ 5d hábiles).`,
        appealNote: `Apelación: 5 días hábiles (resuelve la Entidad / AGA por ser ≤ 50 UIT).`
      },
      {
        id: 'R_CONSULTORIA_NO_CP_PRECIOS',
        objKind: 'SERVICIOS',
        qKind: 'RANGES',
        badge: '⚠️ TRAMPA DE CONSULTORÍAS VS. COMPARACIÓN DE PRECIOS',
        prompt: `Una Entidad necesita contratar una CONSULTORÍA por S/ 80,000. ¿En qué rango cae y por qué NO puede usar Comparación de Precios aunque no supere S/ ${cStr}?`,
        correct: `Va por Concurso Público Abreviado (> S/ ${eStr} a < S/ ${oStr}), porque las consultorías requieren evaluación técnica y no van por Comparación de Precios`,
        options: [
          { text: `Va por Concurso Público Abreviado (> S/ ${eStr} a < S/ ${oStr}), porque las consultorías requieren evaluación técnica y no van por Comparación de Precios`, why: `¡Exacto! Comparación de Precios evalúa solo precio para bienes/servicios estándar inmediatos (≤ 5d); las consultorías entre > 8 UIT y < S/ ${oStr} van por Concurso Público Abreviado.` },
          { text: `Va por Comparación de Precios obligatoriamente por ser menor a S/ ${cStr}`, why: `Trampa frecuente: tener ≤ S/ ${cStr} no basta; Comparación de Precios excluye consultorías especializadas.` },
          { text: `Va por Licitación Pública Abreviada por ser menor a S/ ${oStr}`, why: `Incorrecto: las consultorías jamás van por Licitación (que es para Bienes/Obras); van por Concurso Público Abreviado.` },
          { text: `Va por Contrato Menor por costar menos de S/ 100,000`, why: `Incorrecto: el tope del Contrato Menor es 8 UIT (S/ ${eStr}), no S/ 100,000.` }
        ],
        ruleSummary: `Consultorías > S/ ${eStr} y < S/ ${oStr} = siempre Concurso Público Abreviado (no Comparación de Precios).`,
        appealNote: `Apelación: 5 días hábiles ante la propia Entidad (AGA, porque S/ 80,000 ≤ S/ ${fStr}).`
      },
      {
        id: 'R_SIE_RANGE',
        objKind: 'BOTH',
        qKind: 'RANGES',
        badge: '📏 RANGO · SUBASTA INVERSA ELECTRÓNICA (SIE)',
        prompt: `Cuando un BIEN o SERVICIO común cuenta con Ficha Técnica aprobada por Perú Compras (ej. combustible, cemento, SOAT), ¿desde qué monto y hasta qué monto se usa la Subasta Inversa Electrónica (SIE)?`,
        correct: `Desde mayor a 8 UIT (> S/ ${eStr}) en adelante, sin límite máximo de S/ ${oStr}`,
        options: [
          { text: `Desde mayor a 8 UIT (> S/ ${eStr}) en adelante, sin límite máximo de S/ ${oStr}`, why: `¡Correcto! Si supera 8 UIT y tiene Ficha Técnica común aprobada, aplica SIE sin importar si cuesta S/ 120,000 o S/ 900,000 (salvo excepción sustentada por AGA).` },
          { text: `Solo entre S/ ${eStr} y S/ ${cStr}`, why: `Incorrecto: el techo de S/ ${cStr} es de Comparación de Precios, no de la Subasta Inversa Electrónica.` },
          { text: `Únicamente cuando supera S/ ${oStr}`, why: `Incorrecto: también se usa por debajo de S/ ${oStr}, desde que supera las 8 UIT (S/ ${eStr}).` },
          { text: `Solo para montos menores a 8 UIT (≤ S/ ${eStr})`, why: `Incorrecto: hasta 8 UIT corresponde Contrato Menor.` }
        ],
        ruleSummary: `SIE (Ficha Técnica común) = > 8 UIT (> S/ ${eStr}) en adelante, sin tope de S/ ${oStr}.`,
        appealNote: `Art. 304 D.S. 009-2025-EF: Apelación en SIE = 5 días hábiles (u 8 días hábiles si la cuantía corresponde a LP/CP ≥ S/ ${oStr}).`
      },
      {
        id: 'R_RETENCION_BS',
        objKind: 'BOTH',
        qKind: 'RANGES',
        badge: '📏 TOPE COMPLEMENTARIO · GARANTÍA Y RETENCIÓN EN BIENES Y SERVICIOS',
        prompt: `En contratos de BIENES y SERVICIOS (Art. 114 D.S. N° 009-2025-EF), ¿hasta qué monto una empresa No-MYPE puede pedir retención del 10% en vez de carta fianza (y qué cambia si es MYPE)?`,
        correct: `Hasta S/ 480,000 para No-MYPE; si el contratista es MYPE acreditada (REMYPE) aplica sin tope de monto`,
        options: [
          { text: `Hasta S/ 480,000 para No-MYPE; si el contratista es MYPE acreditada (REMYPE) aplica sin tope de monto`, why: `¡Ojo con ese dato de examen! El tope de LP/CP Abreviada es < S/ 485,000, pero el tope de retención 10% en B/S para No-MYPE es ≤ S/ 480,000 (y para MYPE es ilimitado).` },
          { text: `Hasta S/ 5,000,000 para Bienes y Servicios No-MYPE`, why: `Incorrecto: S/ 5,000,000 es el límite de retención para OBRAS No-MYPE, no para Bienes y Servicios.` },
          { text: `Solo hasta S/ ${eStr} (8 UIT)`, why: `Incorrecto: ≤ 8 UIT ni siquiera exige garantía de fiel cumplimiento.` },
          { text: `Hasta S/ 100,000 únicamente`, why: `Incorrecto: S/ 100,000 es el tope de Comparación de Precios.` }
        ],
        ruleSummary: `Retención 10% en B/S: ≤ S/ 480,000 (No-MYPE) | Sin límite de monto (MYPE en REMYPE).`,
        appealNote: `¡No confundas S/ 480,000 (tope retención 10% B/S) con S/ 485,000 (tope LP/CP Abreviada)!`
      },
      {
        id: 'R_50_UIT_APELA',
        objKind: 'BOTH',
        qKind: 'RANGES',
        badge: '📏 FRONTERA 50 UIT · ¿QUIÉN RESUELVE LA APELACIÓN?',
        prompt: `Si apelan un proceso de Bienes o Servicios (régimen UIT S/ ${uStr}), ¿en qué rango resuelve la propia Entidad (AGA) y desde qué monto resuelve el Tribunal (TCP)?`,
        correct: `Hasta S/ ${fStr} (≤ 50 UIT) resuelve la Entidad (AGA); mayor a S/ ${fStr} (> 50 UIT) resuelve el TCP`,
        options: [
          { text: `Hasta S/ ${fStr} (≤ 50 UIT) resuelve la Entidad (AGA); mayor a S/ ${fStr} (> 50 UIT) resuelve el TCP`, why: `¡Exacto! Recuerda Art. 74 Ley N° 32069: la frontera es 50 UIT (S/ ${fStr}). De 50 UIT para abajo resuelve la Entidad (AGA); pasando S/ ${fStr} sube al TCP.` },
          { text: `Hasta S/ ${oStr} resuelve la Entidad y pasando S/ ${oStr} resuelve el TCP`, why: `¡Trampa clásica! S/ ${oStr} divide Abreviada vs. Ordinaria, pero el salto al TCP ocurre mucho antes: al pasar 50 UIT (S/ ${fStr}).` },
          { text: `Todas las apelaciones sin importar el monto las resuelve el TCP`, why: `Incorrecto: los procesos ≤ 50 UIT se quedan en la propia Entidad (resuelve la AGA).` },
          { text: `Todas las apelaciones las resuelve el Comité de Selección`, why: `Prohibido: el Comité jamás resuelve apelaciones sobre sus propias decisiones.` }
        ],
        ruleSummary: `Competencia Apelación (Art. 74): ≤ 50 UIT (≤ S/ ${fStr}) = AGA | > 50 UIT (> S/ ${fStr}) = TCP.`,
        appealNote: `Por ejemplo, una LP Abreviada de S/ 320,000 es Abreviada (apelas en 5 días hábiles), pero como pasa de 50 UIT, ¡la resuelve el TCP!`
      },
      {
        id: 'D_DUEL_250K',
        objKind: 'BOTH',
        qKind: 'DUEL_BS',
        amountDisplay: 'S/ 250,000 (Bienes vs. Servicios)',
        badge: '🆚 DUELO BIENES VS. SERVICIOS · MISMO MONTO',
        prompt: `Una Entidad tiene dos compras por EXACTAMENTE S/ 250,000 cada una: 1) Compra de computadoras (Bienes), y 2) Servicio de vigilancia (Servicios). ¿Qué procedimiento va en cada una?`,
        correct: `1) Computadoras = Licitación Pública Abreviada | 2) Vigilancia = Concurso Público Abreviado`,
        options: [
          { text: `1) Computadoras = Licitación Pública Abreviada | 2) Vigilancia = Concurso Público Abreviado`, why: `¡Exacto! Recuerda la regla de oro: los montos son los mismos (> S/ ${eStr} y < S/ ${oStr}), pero BIENES siempre lleva «Licitación» y SERVICIOS siempre lleva «Concurso».` },
          { text: `1) Computadoras = Concurso Público Abreviado | 2) Vigilancia = Licitación Pública Abreviada`, why: `¡Trampa clásica! Invertiste los nombres: Licitación es para Bienes y Concurso es para Servicios.` },
          { text: `Ambos van por Licitación Pública Abreviada porque tienen el mismo monto`, why: `Incorrecto: solo comparten el tramo de monto; el nombre cambia obligatoriamente porque uno es Bien y el otro es Servicio.` },
          { text: `Ambos van por Comparación de Precios`, why: `Incorrecto: Comparación de Precios tiene tope máximo de S/ ${cStr}, y aquí ambos cuestan S/ 250,000.` }
        ],
        ruleSummary: `Mismo monto (S/ 250,000): Bienes → Licitación Pública Abreviada | Servicios → Concurso Público Abreviado.`,
        appealNote: `En los dos casos se apela en 5 días hábiles y, como S/ 250,000 es ≤ 50 UIT (S/ ${fStr}), en ambos resuelve la Entidad (AGA).`
      },
      {
        id: 'D_DUEL_600K',
        objKind: 'BOTH',
        qKind: 'DUEL_BS',
        amountDisplay: 'S/ 600,000 (Bienes vs. Servicios)',
        badge: '🆚 DUELO BIENES VS. SERVICIOS · ≥ S/ 485,000',
        prompt: `Compara dos requerimientos de S/ 600,000 cada uno: A) Compra de camionetas (Bienes) vs. B) Servicio de limpieza hospitalaria (Servicios). ¿En qué coinciden y en qué se diferencian?`,
        correct: `Coinciden en que ≥ S/ ${oStr} va al régimen ordinario (8d háb. para apelar ante el TCP), pero Bienes = Licitación Pública y Servicios = Concurso Público`,
        options: [
          { text: `Coinciden en que ≥ S/ ${oStr} va al régimen ordinario (8d háb. para apelar ante el TCP), pero Bienes = Licitación Pública y Servicios = Concurso Público`, why: `¡Perfecto! Mismo umbral (≥ S/ ${oStr}), mismo plazo de apelación (8d hábiles) y mismo TCP; lo único que cambia es Licitación (Bienes) vs. Concurso (Servicios).` },
          { text: `A) Camionetas va por Concurso Público y B) Limpieza va por Licitación Pública`, why: `Invertido: Camionetas son Bienes (Licitación) y Limpieza es Servicio (Concurso).` },
          { text: `Ninguno es ordinario porque para Servicios el régimen ordinario recién empieza en S/ 5,000,000`, why: `¡Trampa! El umbral de S/ 5,000,000 es solo para OBRAS. Tanto Bienes como Servicios saltan a ordinario desde S/ ${oStr}.` },
          { text: `A) Camionetas es Licitación Pública Ordinaria, pero B) Limpieza es Concurso Público Abreviado hasta S/ 1,000,000`, why: `Incorrecto: tanto Bienes como Servicios dejan de ser abreviados exactamente en S/ ${oStr}.` }
        ],
        ruleSummary: `S/ 600,000 (≥ S/ ${oStr}): Bienes = Licitación Pública Ordinaria | Servicios = Concurso Público Ordinario.`,
        appealNote: `En ambos: 8 días hábiles para apelar y resuelve el TCP del OECE (porque > 50 UIT = S/ ${fStr}).`
      },
      {
        id: 'D_DUEL_ERROR_LIMPIEZA',
        objKind: 'BOTH',
        qKind: 'DUEL_BS',
        amountDisplay: 'S/ 160,000 (Servicio mal tipificado)',
        badge: '⚠️ ERROR TÍPICO · BIENES VS. SERVICIOS',
        prompt: `Un comprador convocó una «Licitación Pública Abreviada» para contratar el servicio de seguridad y limpieza de oficinas por S/ 160,000. ¿Qué error cometió?`,
        correct: `Confundió el objeto: S/ 160,000 es un servicio (> S/ ${eStr} y < S/ ${oStr}), por lo que debía convocar un Concurso Público Abreviado`,
        options: [
          { text: `Confundió el objeto: S/ 160,000 es un servicio (> S/ ${eStr} y < S/ ${oStr}), por lo que debía convocar un Concurso Público Abreviado`, why: `¡Exacto! El monto (S/ 160,000) sí está en el tramo abreviado, pero como es un SERVICIO corresponde Concurso Público Abreviado, nunca Licitación Pública Abreviada.` },
          { text: `El error fue no usar Contrato Menor por ser menor a S/ 485,000`, why: `Incorrecto: Contrato Menor es solo hasta 8 UIT (S/ ${eStr}), no hasta S/ 485,000.` },
          { text: `No hay error: Licitación Pública Abreviada aplica tanto a Bienes como a Servicios`, why: `¡Cuidado! Ese es el error más común: Licitación es exclusivamente para Bienes y Obras; Servicios va por Concurso.` },
          { text: `Debió convocar Concurso Público Ordinario porque supera S/ 100,000`, why: `Incorrecto: entre > S/ ${eStr} y < S/ ${oStr} es modalidad ABREVIADA (Concurso Público Abreviado).` }
        ],
        ruleSummary: `Servicio por S/ 160,000 → Concurso Público Abreviado (jamás Licitación Pública Abreviada).`,
        appealNote: `Apelación: 5 días hábiles · Por ser ≤ 50 UIT (S/ ${fStr}), resuelve la propia Entidad (AGA).`
      },
      {
        id: 'D_DUEL_MISMO_NOMBRE',
        objKind: 'BOTH',
        qKind: 'DUEL_BS',
        amountDisplay: '¿Cuándo llevan el mismo nombre?',
        badge: '🆚 DUELO BIENES VS. SERVICIOS · EXCEPCIONES',
        prompt: `¿En cuáles casos una adquisición de BIENES y una contratación de SERVICIOS sí llevan EXACTAMENTE el mismo nombre de procedimiento?`,
        correct: `Cuando son ≤ 8 UIT (Contrato Menor), cuando son estándar inmediatos ≤ S/ ${cStr} (Comparación de Precios) o con Ficha Técnica común (SIE)`,
        options: [
          { text: `Cuando son ≤ 8 UIT (Contrato Menor), cuando son estándar inmediatos ≤ S/ ${cStr} (Comparación de Precios) o con Ficha Técnica común (SIE)`, why: `¡Excelente síntesis! Contrato Menor (≤ 8 UIT), Comparación de Precios (> 8 UIT a ≤ S/ ${cStr}) y SIE (> 8 UIT) usan el mismo nombre para Bienes y Servicios.` },
          { text: `Siempre se llaman Licitación Pública Abreviada desde S/ ${eStr} hasta S/ ${oStr}`, why: `Incorrecto: en el tramo general entre > 8 UIT y < S/ ${oStr} sí se separan en Licitación Pública Abreviada (Bienes) vs. Concurso Público Abreviado (Servicios).` },
          { text: `Nunca comparten nombre ni siquiera por debajo de 8 UIT`, why: `Incorrecto: por debajo de 8 UIT (≤ S/ ${eStr}) ambos se llaman Contrato Menor.` },
          { text: `Solo cuando superan S/ 5,000,000`, why: `Incorrecto: S/ 5,000,000 es el tope de Obras; Bienes (LP) y Servicios (CP) siguen llamándose distinto desde S/ ${oStr}.` }
        ],
        ruleSummary: `Mismo nombre para Bienes y Servicios: Contrato Menor (≤ 8 UIT), Comparación de Precios (≤ S/ ${cStr} inmediato) y SIE (Ficha Técnica).`,
        appealNote: `Fuera de esas 3 figuras: Bienes = Licitación (LP / LP Abreviada) | Servicios = Concurso (CP / CP Abreviado).`
      },
      {
        id: 'D_DUEL_485_EXACTO',
        objKind: 'BOTH',
        qKind: 'DUEL_BS',
        amountDisplay: 'S/ 485,000 exactos (Bienes vs. Consultoría)',
        badge: '🆚 FRONTERA EXACTA · BIENES VS. CONSULTORÍA',
        prompt: `En la frontera exacta de S/ ${oStr}: 1) Compra de mobiliario escolar por S/ ${oStr}, y 2) Consultoría de supervisión por S/ ${oStr}. ¿Qué corresponde?`,
        correct: `1) Mobiliario = Licitación Pública Ordinaria | 2) Consultoría = Concurso Público Ordinario`,
        options: [
          { text: `1) Mobiliario = Licitación Pública Ordinaria | 2) Consultoría = Concurso Público Ordinario`, why: `¡Brillante! Desde S/ ${oStr} inclusive (≥ S/ ${oStr}) ambos entran al régimen ordinario: Bienes como Licitación Pública y Consultoría como Concurso Público.` },
          { text: `1) Mobiliario = Licitación Pública Abreviada | 2) Consultoría = Concurso Público Abreviado`, why: `¡Trampa de límite! El Art. 14 fija la modalidad abreviada para montos MENORES a S/ ${oStr}; exactamente S/ ${oStr} ya pasa a Ordinario.` },
          { text: `1) Concurso Público | 2) Licitación Pública`, why: `Invertiste Bienes (Licitación) con Consultoría (Concurso).` },
          { text: `Ambos son Abreviados hasta S/ 500,000`, why: `Incorrecto: el tope legal no es S/ 500,000 sino S/ ${oStr}.` }
        ],
        ruleSummary: `Desde S/ ${oStr} exactos (≥ S/ ${oStr}): Bienes = LP Ordinaria | Servicios/Consultorías = CP Ordinario.`,
        appealNote: `En ambos: apelación en 8 días hábiles directamente ante el Tribunal (TCP).`
      },
      {
        id: 'D_DUEL_85K_CP_VS_CONS',
        objKind: 'BOTH',
        qKind: 'DUEL_BS',
        amountDisplay: 'S/ 85,000 (Papel en stock vs. Consultoría)',
        badge: '🆚 DUELO S/ 85,000 · BIEN INMEDIATO VS. CONSULTORÍA',
        prompt: `Ambas compras cuestan S/ 85,000: 1) Papel bond estándar en stock con entrega en 3 días hábiles, y 2) Consultoría técnica entregada en 4 días hábiles. ¿Por qué NO usan el mismo procedimiento?`,
        correct: `1) Papel = Comparación de Precios (bien estándar inmediato ≤ S/ ${cStr}) | 2) Consultoría = Concurso Público Abreviado (consultorías excluidas de Comparación de Precios)`,
        options: [
          { text: `1) Papel = Comparación de Precios (bien estándar inmediato ≤ S/ ${cStr}) | 2) Consultoría = Concurso Público Abreviado (consultorías excluidas de Comparación de Precios)`, why: `¡Exacto! Las consultorías jamás van por Comparación de Precios (requieren evaluación técnica); en ese rango (> 8 UIT y < S/ ${oStr}) van por Concurso Público Abreviado.` },
          { text: `Ambos van por Comparación de Precios porque cuestan menos de S/ ${cStr} y demoran ≤ 5 días`, why: `¡Trampa clásica! Aunque la consultoría cueste S/ 85,000 y entregue rápido, Comparación de Precios solo aplica a bienes y servicios estándar, nunca a consultorías.` },
          { text: `1) Licitación Pública Abreviada obligatoria | 2) Contrato Menor`, why: `Incorrecto: S/ 85,000 supera ampliamente las 8 UIT (no es Contrato Menor), y el papel estándar con entrega ≤ 5 días sí puede usar Comparación de Precios.` },
          { text: `1) Concurso Público Abreviado | 2) Licitación Pública Abreviada`, why: `Invertiste los objetos y pasaste por alto que el papel estándar inmediato ≤ S/ ${cStr} califica a Comparación de Precios.` }
        ],
        ruleSummary: `≤ S/ ${cStr} inmediato: Bien/Servicio estándar → Comparación de Precios | Consultoría → Concurso Público Abreviado.`,
        appealNote: `En ambos casos apelas en 5 días hábiles ante la Entidad (AGA, porque S/ 85,000 ≤ 50 UIT).`
      },
      {
        id: 'O_LP_ABREV',
        objKind: 'OBRAS',
        qKind: 'RANGES',
        badge: '🏗️ RANGO EXACTO · EJECUCIÓN DE OBRAS',
        prompt: `En EJECUCIÓN DE OBRAS (régimen UIT S/ ${uStr}), ¿de qué monto a qué monto corresponde una Licitación Pública Abreviada de Obra?`,
        correct: `Mayor a 8 UIT (> S/ ${eStr}) y menor a S/ 5,000,000`,
        options: [
          { text: `Mayor a 8 UIT (> S/ ${eStr}) y menor a S/ 5,000,000`, why: `¡Exacto! En Ejecución de Obras el techo abreviado no es S/ 485,000 sino hasta menos de S/ 5,000,000.` },
          { text: `Mayor a 8 UIT (> S/ ${eStr}) y menor a S/ 485,000`, why: `¡Trampa clásica! S/ 485,000 aplica a Bienes, Servicios y Consultorías de Obra, pero en Ejecución Física de Obra sube hasta < S/ 5,000,000.` },
          { text: `Desde S/ 5,000,000 hasta S/ 79,000,000`, why: `Incorrecto: desde S/ 5,000,000 en adelante ya corresponde Licitación Pública Ordinaria de Obra.` },
          { text: `Hasta S/ ${eStr} (≤ 8 UIT)`, why: `Incorrecto: hasta S/ ${eStr} es Contrato Menor.` }
        ],
        ruleSummary: `Ejecución de Obra > S/ ${eStr} y < S/ 5,000,000 = Licitación Pública Abreviada.`,
        appealNote: `Apelación: 5 días hábiles · Por superar 50 UIT (> S/ ${fStr}) casi todas las obras abreviadas van ante el TCP.`
      },
      {
        id: 'O_LP_ORD',
        objKind: 'OBRAS',
        qKind: 'RANGES',
        badge: '🏗️ RANGO EXACTO · OBRA ORDINARIA Y PRECALIFICACIÓN',
        prompt: `¿Desde qué monto se convoca una Licitación Pública Ordinaria en EJECUCIÓN DE OBRAS, y qué ocurre desde S/ 79,000,000?`,
        correct: `LP Ordinaria desde ≥ S/ 5,000,000 (y desde S/ 79,000,000 requiere modalidad con Precalificación)`,
        options: [
          { text: `LP Ordinaria desde ≥ S/ 5,000,000 (y desde S/ 79,000,000 requiere modalidad con Precalificación)`, why: `¡Correcto! Art. 14 de la Ley de Presupuesto: ejecución de obra ≥ S/ 5,000,000 es LP Ordinaria (y megaobras ≥ S/ 79M exigen Precalificación).` },
          { text: `Desde ≥ S/ 485,000 igual que los bienes`, why: `Incorrecto: el umbral de S/ 485,000 es para Bienes/Servicios/Consultorías, NO para Ejecución Física de Obras.` },
          { text: `Desde ≥ S/ 4,300,000`, why: `¡Trampa sutil! S/ 4,300,000 es el tope desde donde es OBLIGATORIO contratar Supervisor de Obra externo, mientras la LP Ordinaria empieza en S/ 5,000,000.` },
          { text: `Mediante Concurso Público Ordinario de Obra`, why: `Incorrecto: la ejecución física de obra siempre va por Licitación Pública, nunca Concurso Público.` }
        ],
        ruleSummary: `Ejecución Obra: ≥ S/ 5,000,000 = LP Ordinaria | ≥ S/ 4,300,000 = Supervisor obligatorio | ≥ S/ 79,000,000 = Precalificación.`,
        appealNote: `En LP Ordinaria de Obra: plazo de apelación = 8 días hábiles ante el TCP del OECE.`
      },
      {
        id: 'O_DUEL_620K',
        objKind: 'OBRAS',
        qKind: 'DUEL_OBRAS',
        amountDisplay: 'S/ 620,000 (Obra física vs. Supervisión / Expediente)',
        badge: '🆚 DUELO CLÁSICO · OBRA VS. CONSULTORÍA DE OBRA',
        prompt: `Dos procesos vinculados al mismo puente cuestan S/ 620,000 cada uno: 1) Construcción física del puente (Obra), y 2) Supervisión o Expediente Técnico (Consultoría de Obra). ¿Qué procedimiento toca a cada uno?`,
        correct: `1) Construcción = Licitación Pública Abreviada (< S/ 5M) | 2) Supervisión/Expediente = Concurso Público Ordinario (≥ S/ 485k)`,
        options: [
          { text: `1) Construcción = Licitación Pública Abreviada (< S/ 5M) | 2) Supervisión/Expediente = Concurso Público Ordinario (≥ S/ 485k)`, why: `¡Clave de oro! Aunque ambos cuestan S/ 620,000, la Obra física tiene techo de S/ 5,000,000 (así que S/ 620k es Abreviada, apelas en 5d), mientras la Consultoría de Obra tiene techo de S/ 485,000 (así que S/ 620k ya es Concurso Público Ordinario, apelas en 8d).` },
          { text: `Ambos son Licitación Pública Abreviada por estar debajo de S/ 5,000,000`, why: `¡Error más común en obras! El expediente técnico y la supervisión NO son ejecución de obra, son Consultoría de Obra y su tope ordinario es S/ 485,000.` },
          { text: `1) Concurso Público Ordinario | 2) Licitación Pública Ordinaria`, why: `Invertido: la obra física es Licitación y la consultoría es Concurso.` },
          { text: `Ambos van por Licitación Pública Ordinaria por superar S/ 485,000`, why: `Incorrecto: la obra física recién pasa a Ordinaria en S/ 5,000,000, y la consultoría va por Concurso Público.` }
        ],
        ruleSummary: `S/ 620,000: Obra física (< S/ 5M) = LP Abreviada (5d apelar) | Consultoría de Obra (≥ S/ 485k) = CP Ordinario (8d apelar).`,
        appealNote: `Como ambos superan 50 UIT (S/ ${fStr}), si apelan resuelve el Tribunal (TCP).`
      },
      {
        id: 'O_DUEL_280K',
        objKind: 'OBRAS',
        qKind: 'DUEL_OBRAS',
        amountDisplay: 'S/ 280,000 (Obra menor a 5M vs. Expediente técnico)',
        badge: '🆚 DUELO · OBRA VS. CONSULTORÍA (< S/ 485,000)',
        prompt: `Para mejorar una posta médica por S/ 280,000: A) Refacción/ejecución de obra por S/ 280,000 vs. B) Elaboración del expediente técnico por S/ 280,000. ¿Qué corresponde?`,
        correct: `A) Ejecución de obra = Licitación Pública Abreviada | B) Expediente técnico = Concurso Público Abreviado`,
        options: [
          { text: `A) Ejecución de obra = Licitación Pública Abreviada | B) Expediente técnico = Concurso Público Abreviado`, why: `¡Exacto! Por debajo de S/ 485,000 (y encima de 8 UIT), la Obra va por Licitación Pública Abreviada y el Expediente (Consultoría de Obra) va por Concurso Público Abreviado.` },
          { text: `Ambos se convocan como Concurso Público Abreviado`, why: `Incorrecto: la ejecución física de obra va por Licitación Pública Abreviada, nunca Concurso.` },
          { text: `A) Contrato Menor | B) Comparación de Precios`, why: `Dos errores: S/ 280,000 supera ampliamente las 8 UIT y las consultorías están excluidas de Comparación de Precios.` },
          { text: `Ambos van por Licitación Pública Ordinaria`, why: `Incorrecto: ninguno alcanza los umbrales ordinarios (S/ 485k en consultoría ni S/ 5M en obra).` }
        ],
        ruleSummary: `S/ 280,000: Ejecución de Obra → LP Abreviada | Expediente Técnico / Supervisión → CP Abreviado.`,
        appealNote: `En ambos: 5 días hábiles para apelar y resuelve el TCP (por superar 50 UIT = S/ ${fStr}).`
      },
      {
        id: 'O_SUPERVISOR_43M',
        objKind: 'OBRAS',
        qKind: 'RANGES',
        badge: '👷 UMBRAL S/ 4,300,000 · INSPECTOR VS. SUPERVISOR',
        prompt: `Una municipalidad ejecutará una obra pública por S/ 4,600,000 (menos de S/ 5,000,000 pero más de S/ 4,300,000). ¿Qué procedimiento de obra corresponde y qué exige la ley para su control?`,
        correct: `Licitación Pública Abreviada de Obra (< S/ 5M), pero con Supervisor externo OBLIGATORIO por ser ≥ S/ 4,300,000`,
        options: [
          { text: `Licitación Pública Abreviada de Obra (< S/ 5M), pero con Supervisor externo OBLIGATORIO por ser ≥ S/ 4,300,000`, why: `¡Brillante! Cuidado con mezclar las dos cifras: S/ 5,000,000 define el procedimiento (S/ 4.6M sigue siendo LP Abreviada), pero desde S/ 4,300,000 ya NO basta Inspector interno, exige Supervisor externo.` },
          { text: `Licitación Pública Ordinaria porque pasó S/ 4,300,000 y puede usar Inspector interno`, why: `Exactamente al revés en ambos puntos: sigue siendo LP Abreviada (< S/ 5M) y ya exige Supervisor obligatorio (≥ S/ 4.3M).` },
          { text: `Licitación Pública Abreviada y basta un Inspector de la entidad hasta S/ 10,000,000`, why: `Falso: el límite para poder usar Inspector interno es < S/ 4,300,000.` },
          { text: `Comparación de Precios de Obra`, why: `Inexistente: Comparación de Precios jamás aplica para ejecutar obras.` }
        ],
        ruleSummary: `En Obras: < S/ 4.3M = Inspector o Supervisor | ≥ S/ 4.3M = Supervisor obligatorio | < S/ 5M = LP Abreviada | ≥ S/ 5M = LP Ordinaria.`,
        appealNote: `Además, si la obra dura ≥ 240 días calendario es obligatoria la JPRD.`
      },
      {
        id: 'O_RETENCION_5M',
        objKind: 'OBRAS',
        qKind: 'RANGES',
        badge: '🛡️ RETENCIÓN 10% EN OBRAS (ART. 114)',
        prompt: `En Ejecución de Obras (Art. 114 D.S. N° 009-2025-EF), ¿hasta qué monto puede acogerse una empresa No-MYPE a la retención del 10% como garantía de fiel cumplimiento (y qué pasa si es MYPE)?`,
        correct: `Hasta S/ 5,000,000 para No-MYPE; si el contratista es MYPE en REMYPE aplica sin tope de monto`,
        options: [
          { text: `Hasta S/ 5,000,000 para No-MYPE; si el contratista es MYPE en REMYPE aplica sin tope de monto`, why: `¡Exacto! En Bienes y Servicios el tope No-MYPE es ≤ S/ 480,000, pero en Obras sube a ≤ S/ 5,000,000 (y para MYPE acreditada no tiene límite).` },
          { text: `Hasta S/ 480,000 igual que Bienes y Servicios`, why: `Incorrecto: S/ 480,000 es solo para Bienes y Servicios; en Obras el tope No-MYPE es ≤ S/ 5,000,000.` },
          { text: `Prohibida la retención de pagos en todo contrato de obra pública`, why: `Falso: el Art. 114 permite expresamente la retención del 10% en obras.` },
          { text: `Solo para contratos ≤ 8 UIT`, why: `Falso: los contratos ≤ 8 UIT no exigen garantía de fiel cumplimiento.` }
        ],
        ruleSummary: `Retención 10% (Art. 114): Obras No-MYPE ≤ S/ 5,000,000 | B/S No-MYPE ≤ S/ 480,000 | MYPE sin tope.`,
        appealNote: `La retención se descuenta de forma prorrateada durante la primera mitad de los pagos del contrato.`
      }
    ];

    const pickRand = arr => arr[Math.floor(Math.random() * arr.length)];
    const nearEightPlus = cfg.year === '2026' ? 45200 : 43600;
    const exactEight = cfg.eightUit;

    const dynamicCaseSpecs = [
      // BIENES
      { obj: 'BIENES', flag: 'NORMAL', amount: pickRand([22500, 31800, 38900]), item: 'compra de tóner y repuestos de impresora para almacén' },
      { obj: 'BIENES', flag: 'NORMAL', amount: exactEight, item: `adquisición de sillas ergonómicas (monto límite exacto de 8 UIT en ${cfg.year})` },
      { obj: 'BIENES', flag: 'NORMAL', amount: nearEightPlus, item: 'compra de módulos de escritorio fabricados a medida (entrega en 20 días hábiles)' },
      { obj: 'BIENES', flag: 'INMEDIATO_CP', amount: pickRand([64000, 79000, 96000]), item: 'adquisición de papel bond comercial estándar disponible en stock con entrega inmediata en 3 días hábiles' },
      { obj: 'BIENES', flag: 'NO_CP_ESPECIAL', amount: pickRand([72000, 89000, 95000]), item: 'confección de uniformes institucionales a medida con bordado y entrega en 30 días hábiles' },
      { obj: 'BIENES', flag: 'NORMAL', amount: pickRand([135000, 195000, 245000]), item: 'compra de laptops corporativas con soporte técnico de 3 años' },
      { obj: 'BIENES', flag: 'NORMAL', amount: pickRand([310000, 395000]), item: 'adquisición de equipos biomédicos de laboratorio' },
      { obj: 'BIENES', flag: 'NORMAL', amount: 484000, item: 'compra de servidores y almacenamiento para el centro de datos (justo por debajo de S/ 485,000)' },
      { obj: 'BIENES', flag: 'NORMAL', amount: 485000, item: 'adquisición de camionetas 4x4 (monto exacto en la frontera de S/ 485,000)' },
      { obj: 'BIENES', flag: 'NORMAL', amount: pickRand([540000, 760000, 1250000]), item: 'compra de ambulancias urbanas equipadas' },
      { obj: 'BIENES', flag: 'FICHA_SIE', amount: pickRand([145000, 320000, 610000]), item: 'suministro de combustible Diésel B5 S-50 que cuenta con Ficha Técnica aprobada en el listado de Perú Compras' },
      // SERVICIOS Y CONSULTORÍAS
      { obj: 'SERVICIOS', flag: 'NORMAL', amount: pickRand([18500, 29000, 39500]), item: 'servicio puntual de mantenimiento preventivo de equipos de aire acondicionado' },
      { obj: 'SERVICIOS', flag: 'NORMAL', amount: exactEight, item: `servicio de fumigación y desinfección general (monto exacto de 8 UIT en ${cfg.year})` },
      { obj: 'SERVICIOS', flag: 'NORMAL', amount: nearEightPlus + 1200, item: 'servicio especializado de auditoría financiera por 45 días calendario' },
      { obj: 'SERVICIOS', flag: 'INMEDIATO_CP', amount: pickRand([58000, 74000, 98000]), item: 'servicio estándar de alquiler de toldos y audio comercial con disponibilidad inmediata en 2 días hábiles' },
      { obj: 'SERVICIOS', flag: 'NO_CP_ESPECIAL', amount: pickRand([69000, 84000]), item: 'servicio continuo de mantenimiento especializado de ascensores durante 12 meses' },
      { obj: 'CONSULTORIA', flag: 'NO_CP_ESPECIAL', amount: pickRand([75000, 92000]), item: 'consultoría de estudio técnico especializado y plan de gestión' },
      { obj: 'SERVICIOS', flag: 'NORMAL', amount: pickRand([165000, 230000]), item: 'servicio anual de limpieza integral de sedes administrativas' },
      { obj: 'SERVICIOS', flag: 'NORMAL', amount: pickRand([340000, 410000]), item: 'servicio de seguridad y vigilancia institucional por 12 meses' },
      { obj: 'SERVICIOS', flag: 'NORMAL', amount: 482000, item: 'servicio de soporte TI y mesa de ayuda anual (justo debajo de S/ 485,000)' },
      { obj: 'SERVICIOS', flag: 'NORMAL', amount: 485000, item: 'servicio integral de mensajería y courier nacional (monto exacto S/ 485,000)' },
      { obj: 'CONSULTORIA', flag: 'NORMAL', amount: pickRand([560000, 840000]), item: 'consultoría para la elaboración de expediente técnico y supervisión de obra' },
      { obj: 'SERVICIOS', flag: 'FICHA_SIE', amount: pickRand([125000, 280000]), item: 'contratación de póliza SOAT que cuenta con Ficha Técnica común aprobada por Perú Compras' },
      // OBRAS Y CONSULTORÍAS DE OBRA
      { obj: 'OBRAS', flag: 'NORMAL', amount: pickRand([28000, 39000]), item: 'ejecución de obra menor de mantenimiento vial (≤ 8 UIT)' },
      { obj: 'OBRAS', flag: 'NORMAL', amount: pickRand([1800000, 3200000]), item: 'ejecución física de pavimentación urbana (< S/ 4,300,000)' },
      { obj: 'OBRAS', flag: 'NORMAL', amount: pickRand([4450000, 4850000]), item: 'construcción de colegio público (≥ S/ 4,300,000 y < S/ 5,000,000)' },
      { obj: 'OBRAS', flag: 'NORMAL', amount: 5000000, item: 'ejecución de obra de agua y saneamiento (frontera exacta S/ 5,000,000)' },
      { obj: 'OBRAS', flag: 'NORMAL', amount: pickRand([6400000, 9200000]), item: 'construcción de carretera regional (> S/ 5,000,000)' },
      { obj: 'CONSULTORIA', flag: 'NORMAL', amount: pickRand([190000, 360000]), item: 'consultoría para elaborar expediente técnico de obra (< S/ 485,000)' },
      { obj: 'CONSULTORIA', flag: 'NORMAL', amount: pickRand([510000, 740000]), item: 'consultoría para supervisión externa de obra (≥ S/ 485,000)' }
    ];

    const dynamicQuestions = dynamicCaseSpecs.map((spec, i) => {
      const res = resolveMontosProc(spec.obj, spec.amount, cfg, spec.flag);
      const isServSide = spec.obj === 'SERVICIOS' || spec.obj === 'CONSULTORIA';
      const isObraSide = spec.obj === 'OBRAS';
      const limitOrd = isObraSide ? 5000000 : cfg.ordBs;
      const limitOrdStr = isObraSide ? '5,000,000' : oStr;
      const amtStr = formatSolesNum(spec.amount);
      const objLabel = isObraSide ? 'OBRA' : (spec.obj === 'CONSULTORIA' ? 'CONSULTORÍA DE OBRA' : (spec.obj === 'BIENES' ? 'BIENES' : 'SERVICIOS'));

      // Construye 4 opciones específicas y explicaciones sencillas adaptadas al monto exacto
      const candidateOptions = [
        {
          text: 'Contrato Menor',
          why: res.proc === 'Contrato Menor'
            ? `¡Correcto! ${amtStr} es menor o igual a 8 UIT (S/ ${eStr}), por lo que se gestiona directamente por la DEC como Contrato Menor.`
            : `No es Contrato Menor porque ${amtStr} supera el tope de 8 UIT (S/ ${eStr}).`
        },
        {
          text: 'Licitación Pública Abreviada',
          why: res.proc === 'Licitación Pública Abreviada'
            ? `¡Correcto! Es ${isObraSide ? 'EJECUCIÓN DE OBRA' : 'compra de BIENES'} de ${amtStr} (> S/ ${eStr} y < S/ ${limitOrdStr})${spec.flag === 'NO_CP_ESPECIAL' ? ' que NO califica a Comparación de Precios porque no es entrega estándar en ≤ 5 días hábiles' : ''}.`
            : (isServSide
              ? `¡Trampa de objeto! Licitación Pública Abreviada aplica SOLO a Bienes u Obras; para ${objLabel} nunca se convoca Licitación.`
              : (spec.amount <= cfg.eightUit
                ? `No aplica porque ${amtStr} no supera las 8 UIT (S/ ${eStr}).`
                : (spec.amount >= limitOrd
                  ? `No es Abreviada porque ${amtStr} es igual o mayor a S/ ${limitOrdStr}, así que ya corresponde Licitación Pública Ordinaria.`
                  : (spec.flag === 'INMEDIATO_CP'
                    ? `Al ser bien estándar disponible con entrega en ≤ 5 días hábiles y ≤ S/ ${cStr}, corresponde Comparación de Precios por menor precio.`
                    : `Al contar con Ficha Técnica común aprobada por Perú Compras (> 8 UIT), corresponde Subasta Inversa Electrónica (SIE).`))))
        },
        {
          text: 'Licitación Pública (Ordinaria)',
          why: res.proc === 'Licitación Pública (Ordinaria)'
            ? `¡Correcto! Es ${isObraSide ? 'EJECUCIÓN DE OBRA' : 'compra de BIENES'} de ${amtStr}, que es igual o mayor a S/ ${limitOrdStr} (límite donde inicia la Licitación Pública Ordinaria).`
            : (isServSide
              ? `Incorrecto: Licitación Pública es solo para Bienes u Obras; en ${objLabel} aplica Concurso Público.`
              : (spec.flag === 'FICHA_SIE'
                ? `Aunque supere S/ ${eStr}, al tener Ficha Técnica común de Perú Compras va por Subasta Inversa Electrónica (SIE).`
                : `No es Ordinaria porque ${amtStr} es menor a S/ ${limitOrdStr} (${isObraSide ? 'en Obras la Ordinaria recién empieza en S/ 5,000,000' : 'debió quedar por debajo del tope ordinario'}).`))
        },
        {
          text: 'Concurso Público Abreviado',
          why: res.proc === 'Concurso Público Abreviado'
            ? `¡Correcto! Es ${objLabel} por ${amtStr} (> S/ ${eStr} y < S/ ${oStr})${spec.obj === 'CONSULTORIA' ? ' — y al ser consultoría no va a Comparación de Precios' : (spec.flag === 'NO_CP_ESPECIAL' ? ' — y al requerir ejecución continua > 5 días hábiles no cabe Comparación de Precios' : '')}.`
            : (!isServSide
              ? `¡Trampa de objeto! Concurso Público Abreviado es SOLO para Servicios o Consultorías; para ${objLabel} corresponde Licitación.`
              : (spec.amount <= cfg.eightUit
                ? `No es Concurso Abreviado porque ${amtStr} no supera las 8 UIT (S/ ${eStr}).`
                : (spec.amount >= cfg.ordBs
                  ? `No es Abreviado porque ${amtStr} es igual o mayor a S/ ${oStr}, así que pasa a Concurso Público Ordinario.`
                  : (spec.flag === 'INMEDIATO_CP'
                    ? `Al ser un servicio estándar de disponibilidad inmediata en ≤ 5 días hábiles y ≤ S/ ${cStr}, corresponde Comparación de Precios.`
                    : `Al contar con Ficha Técnica común aprobada por Perú Compras, corresponde Subasta Inversa Electrónica (SIE).`))))
        },
        {
          text: 'Concurso Público (Ordinario)',
          why: res.proc === 'Concurso Público (Ordinario)'
            ? `¡Correcto! Es ${objLabel} por ${amtStr} (≥ S/ ${oStr}), por lo que corresponde Concurso Público Ordinario.`
            : (!isServSide
              ? `Incorrecto: Concurso Público aplica a Servicios/Consultorías, nunca a ${objLabel}.`
              : (spec.flag === 'FICHA_SIE'
                ? `Al contar con Ficha Técnica aprobada por Perú Compras, corresponde Subasta Inversa Electrónica (SIE).`
                : `No corresponde Ordinario porque ${amtStr} no alcanza los S/ ${oStr}.`))
        },
        {
          text: 'Comparación de Precios',
          why: res.proc === 'Comparación de Precios'
            ? `¡Correcto! Cumple las 3 condiciones: supera 8 UIT (S/ ${eStr}), no excede S/ ${cStr} (${amtStr}), y es un bien/servicio estándar con entrega inmediata ≤ 5 días hábiles.`
            : (isObraSide
              ? `Incorrecto: Comparación de Precios jamás aplica para Ejecución de Obras.`
              : (spec.obj === 'CONSULTORIA'
                ? `Incorrecto: las consultorías requieren evaluación técnica y están excluidas de Comparación de Precios.`
                : (spec.amount > cfg.cpMax
                  ? `No aplica porque ${amtStr} supera el tope máximo de S/ ${cStr} fijado para Comparación de Precios.`
                  : (spec.amount <= cfg.eightUit
                    ? `No aplica porque ${amtStr} es Contrato Menor (≤ 8 UIT = S/ ${eStr}).`
                    : (spec.flag === 'FICHA_SIE'
                      ? `Tiene Ficha Técnica común aprobada: va por Subasta Inversa Electrónica (SIE).`
                      : `¡Trampa clásica! Aunque cuesta ≤ S/ ${cStr}, NO cumple el requisito de disponibilidad/entrega estándar ≤ 5 días hábiles.`)))))
        },
        {
          text: 'Subasta Inversa Electrónica (SIE)',
          why: res.proc === 'Subasta Inversa Electrónica (SIE)'
            ? `¡Correcto! Todo bien o servicio común > 8 UIT (${amtStr} > S/ ${eStr}) que posea Ficha Técnica aprobada por Perú Compras se contrata mediante SIE.`
            : `No corresponde SIE porque ${isObraSide ? 'en ejecución física de obras no existe Subasta Inversa Electrónica' : 'el enunciado no señala Ficha Técnica común aprobada en Perú Compras'}.`
        }
      ];

      // Garantizar 4 opciones distintas incluyendo la correcta y los distractores más educativos del objeto
      const correctOpt = candidateOptions.find(o => o.text === res.proc);
      const preferredOrder = isObraSide
        ? ['Licitación Pública Abreviada', 'Licitación Pública (Ordinaria)', 'Concurso Público Ordinario', 'Concurso Público Abreviado', 'Contrato Menor']
        : (isServSide
          ? ['Concurso Público Abreviado', 'Concurso Público (Ordinario)', 'Licitación Pública Abreviada', 'Comparación de Precios', 'Contrato Menor', 'Subasta Inversa Electrónica (SIE)']
          : ['Licitación Pública Abreviada', 'Licitación Pública (Ordinaria)', 'Concurso Público Abreviado', 'Comparación de Precios', 'Contrato Menor', 'Subasta Inversa Electrónica (SIE)']);
      const distractors = [];
      for (const name of preferredOrder) {
        if (name !== res.proc && distractors.length < 3) {
          const opt = candidateOptions.find(o => o.text === name);
          if (opt) distractors.push(opt);
        }
      }

      return {
        id: `C_MONTO_${i + 1}`,
        objKind: (isObraSide || spec.item.includes('obra')) ? 'OBRAS' : (isServSide ? 'SERVICIOS' : 'BIENES'),
        qKind: 'CASES',
        amountDisplay: amtStr,
        badge: `🧾 CASO PRÁCTICO · ${objLabel}`,
        prompt: `Una entidad pública necesita contratar ${spec.item} por un valor estimado de ${amtStr} (régimen UIT ${cfg.year}: 8 UIT = S/ ${eStr}). ¿Qué procedimiento corresponde según el monto y el objeto?`,
        correct: res.proc,
        options: [correctOpt].concat(distractors),
        ruleSummary: `${objLabel} · ${amtStr} → ${res.proc} (${res.rangeText}).`,
        appealNote: `Apelación: ${res.appealDays} · Resuelve: ${res.apelOrg} · ${res.retNote}`
      };
    });

    const all = curatedRanges.concat(dynamicQuestions);
    return all.filter(q => {
      if (qTypeFilter === 'DUEL_BS') return q.qKind === 'DUEL_BS';
      if (qTypeFilter === 'DUEL_OBRAS') return q.qKind === 'DUEL_OBRAS' || (q.objKind === 'OBRAS' && q.qKind === 'RANGES');
      if (qTypeFilter !== 'MIXED' && q.qKind !== qTypeFilter) return false;
      if (objFilter === 'BIENES' && q.objKind !== 'BIENES' && !(qTypeFilter !== 'CASES' && q.objKind === 'BOTH')) return false;
      if (objFilter === 'SERVICIOS' && q.objKind !== 'SERVICIOS' && !(qTypeFilter !== 'CASES' && q.objKind === 'BOTH')) return false;
      if (objFilter === 'OBRAS' && q.objKind !== 'OBRAS') return false;
      if (objFilter === 'BOTH' && q.objKind === 'OBRAS') return false;
      return true;
    });
  }

  function initMontosDeck(customQuestions) {
    const cfg = getMontosUitCfg(montosSimState.uitYear);
    const basePool = Array.isArray(customQuestions) && customQuestions.length
      ? customQuestions
      : buildMontosQuestionPool(cfg, montosSimState.objFilter, montosSimState.qTypeFilter);
    const shuffled = shuffleArray(basePool).map(q => Object.assign({}, q, {
      options: shuffleArray(q.options || [])
    }));
    montosSimState.deck = shuffled;
    montosSimState.pos = 0;
    montosSimState.selected = null;
  }

  window.openMontosSimulacro = function () {
    switchView('topes');
    topesActiveTab = 'MONTOS_SIM';
    initMontosDeck();
    renderTopesSimulator();
  };

  window.setMontosOption = function (field, val) {
    montosSimState[field] = val;
    montosSimState.mode = 'PRACTICE';
    montosSimState.finishedExam = false;
    montosSimState.examResults = [];
    initMontosDeck();
    renderTopesSimulator();
  };

  window.startMontosExam = function () {
    const cfg = getMontosUitCfg(montosSimState.uitYear);
    const pool = buildMontosQuestionPool(cfg, montosSimState.objFilter, montosSimState.qTypeFilter);
    const count = Math.min(15, pool.length);
    const picked = shuffleArray(pool).slice(0, count).map(q => Object.assign({}, q, {
      options: shuffleArray(q.options || [])
    }));
    montosSimState.mode = 'EXAM';
    montosSimState.deck = picked;
    montosSimState.pos = 0;
    montosSimState.selected = null;
    montosSimState.solved = 0;
    montosSimState.correctCount = 0;
    montosSimState.streak = 0;
    montosSimState.examResults = [];
    montosSimState.finishedExam = false;
    renderTopesSimulator();
  };

  window.stopMontosExam = function () {
    montosSimState.mode = 'PRACTICE';
    montosSimState.finishedExam = false;
    montosSimState.examResults = [];
    initMontosDeck();
    renderTopesSimulator();
  };

  window.resetMontosPractice = function () {
    montosSimState.mode = 'PRACTICE';
    montosSimState.finishedExam = false;
    montosSimState.examResults = [];
    initMontosDeck();
    renderTopesSimulator();
  };

  window.answerMontosSim = function (optIdx) {
    if (montosSimState.selected !== null) return;
    const q = montosSimState.deck[montosSimState.pos];
    if (!q || !q.options || !q.options[optIdx]) return;
    const chosen = q.options[optIdx].text;
    const isOk = chosen === q.correct;
    montosSimState.selected = chosen;
    montosSimState.solved++;
    if (isOk) {
      montosSimState.correctCount++;
      montosSimState.streak++;
      if (montosSimState.streak > montosSimState.bestStreak) montosSimState.bestStreak = montosSimState.streak;
    } else {
      montosSimState.streak = 0;
    }
    const statCat = q.objKind === 'OBRAS' ? 'OBRAS' : (q.objKind === 'SERVICIOS' ? 'SERVICIOS' : 'BIENES');
    recordTopesStat(statCat, isOk, montosSimState.streak);
    if (montosSimState.mode === 'EXAM') {
      montosSimState.examResults.push({ q, chosen, isCorrect: isOk });
    }
    renderTopesSimulator();
  };

  window.nextMontosSim = function () {
    if (montosSimState.mode === 'EXAM') {
      if (montosSimState.pos + 1 >= montosSimState.deck.length) {
        montosSimState.finishedExam = true;
        const results = montosSimState.examResults || [];
        const total = results.length;
        const correct = results.filter(r => r.isCorrect).length;
        const scorePct = total > 0 ? Math.round((correct / total) * 100) : 0;
        const objNames = { BOTH: 'Bienes y Servicios', BIENES: 'Solo Bienes', SERVICIOS: 'Solo Servicios', OBRAS: 'Obras vs. Consultoría', ALL_OBJS: 'Todo (B/S/Obras)' };
        state.montosHistory = Array.isArray(state.montosHistory) ? state.montosHistory : [];
        state.montosHistory.unshift({
          id: `MNT-${String(Date.now()).slice(-5)}`,
          date: new Date().toLocaleString('es-PE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
          modeLabel: objNames[montosSimState.objFilter] || montosSimState.objFilter,
          uitYear: montosSimState.uitYear,
          total,
          correct,
          scorePct
        });
        state.montosHistory = state.montosHistory.slice(0, 30);
        saveState();
      } else {
        montosSimState.pos++;
        montosSimState.selected = null;
      }
      renderTopesSimulator();
      return;
    }
    if (montosSimState.pos + 1 >= montosSimState.deck.length) {
      initMontosDeck();
    } else {
      montosSimState.pos++;
      montosSimState.selected = null;
    }
    renderTopesSimulator();
  };

  window.retryMontosMistakes = function () {
    const failed = (montosSimState.examResults || []).filter(r => !r.isCorrect).map(r => r.q);
    if (!failed.length) {
      window.startMontosExam();
      return;
    }
    montosSimState.mode = 'EXAM';
    montosSimState.deck = shuffleArray(failed).map(q => Object.assign({}, q, {
      options: shuffleArray(q.options || [])
    }));
    montosSimState.pos = 0;
    montosSimState.selected = null;
    montosSimState.solved = 0;
    montosSimState.correctCount = 0;
    montosSimState.streak = 0;
    montosSimState.examResults = [];
    montosSimState.finishedExam = false;
    renderTopesSimulator();
  };

  // ==========================================
  // 7C. MINI-SIMULACRO DE DOCUMENTOS Y MODALIDADES DE PAGO
  // ==========================================
  const DOCS_PAY_ITEMS = [
    {
      kind: 'DOCS',
      badge: '📄 DOCUMENTOS TÉCNICOS · BIENES',
      prompt: 'Una Entidad va a comprar 80 computadoras de escritorio y monitores. ¿Cómo se llama el documento del requerimiento que elabora el Área Usuaria para describir características físicas y técnicas?',
      correct: 'Especificaciones Técnicas (EETT)',
      options: [
        { text: 'Especificaciones Técnicas (EETT)', why: '¡Exacto! Regla fija: Bienes = Especificaciones Técnicas (EETT); Servicios/Consultorías = TDR; Obras = Expediente Técnico.' },
        { text: 'Términos de Referencia (TDR)', why: 'Incorrecto: los Términos de Referencia (TDR) se utilizan únicamente para Servicios y Consultorías.' },
        { text: 'Expediente Técnico de Obra', why: 'Incorrecto: el Expediente Técnico (planos, memoria descriptiva, metrados) corresponde a Ejecución de Obras.' },
        { text: 'Ficha Técnica de Perú Compras obligatoria', why: 'Incorrecto: solo existen Fichas Técnicas en el listado de Subasta Inversa Electrónica para bienes comunes.' }
      ],
      rule: 'Bienes = EETT | Servicios y Consultorías = TDR | Obras = Expediente Técnico.'
    },
    {
      kind: 'DOCS',
      badge: '📄 DOCUMENTOS TÉCNICOS · SERVICIOS',
      prompt: 'El Área Usuaria solicita contratar el servicio de vigilancia institucional o una consultoría de diagnóstico. ¿Qué documento técnico define las actividades, entregables y perfil?',
      correct: 'Términos de Referencia (TDR)',
      options: [
        { text: 'Términos de Referencia (TDR)', why: '¡Correcto! Para Servicios en general y Consultorías el requerimiento se plasma en Términos de Referencia (TDR).' },
        { text: 'Especificaciones Técnicas (EETT)', why: 'Incorrecto: EETT es el nombre del documento técnico cuando se adquieren BIENES.' },
        { text: 'Cuaderno de Obra Digital', why: 'Incorrecto: el Cuaderno de Obra solo registra ocurrencias durante la ejecución física de una obra.' },
        { text: 'Acta de Compatibilización', why: 'Incorrecto: la compatibilización solo sirve para justificar marcas cuando existe equipamiento preexistente.' }
      ],
      rule: 'Servicios y Consultorías = Términos de Referencia (TDR).'
    },
    {
      kind: 'DOCS',
      badge: '📄 MARCAS Y COMPATIBILIZACIÓN',
      prompt: 'El Área de TI necesita adquirir licencias y módulos de una marca específica porque ya posee la plataforma matriz. Bajo la Ley N° 32069 y Directiva 0001-2025-EF/54.01, ¿qué documento debe aprobar la AGA?',
      correct: 'Proceso de Compatibilización del Requerimiento (ex-Estandarización)',
      options: [
        { text: 'Proceso de Compatibilización del Requerimiento (ex-Estandarización)', why: '¡Exacto! En la Ley 32069 la antigua "Estandarización" pasó a llamarse Compatibilización del Requerimiento y la aprueba la AGA.' },
        { text: 'Contrato Menor por marca libre', why: 'Incorrecto: está prohibido pedir marcas en cualquier requerimiento sin compatibilización previa aprobada.' },
        { text: 'Ficha Técnica de Comparación de Precios', why: 'Incorrecto: la Ficha Técnica es de Subasta Inversa Electrónica, no autoriza marcas privadas.' },
        { text: 'Resolución del Tribunal (TCP)', why: 'Incorrecto: el TCP no aprueba compatibilizaciones internas ni requerimientos de marca.' }
      ],
      rule: 'Para mencionar marca específica por equipamiento preexistente = Compatibilización (aprueba AGA).'
    },
    {
      kind: 'DOCS',
      badge: '📄 FICHA TÉCNICA VS. EETT',
      prompt: 'Si un bien o servicio se compra por Subasta Inversa Electrónica (SIE), ¿por qué el postor no compite con puntaje técnico adicional y qué documento define la calidad estándar?',
      correct: 'La calidad ya está estandarizada en la Ficha Técnica aprobada por Perú Compras',
      options: [
        { text: 'La calidad ya está estandarizada en la Ficha Técnica aprobada por Perú Compras', why: '¡Correcto! Al contar con Ficha Técnica común aprobada por Perú Compras, el único criterio de competencia en la SIE es el menor precio.' },
        { text: 'Porque en la SIE el postor redacta sus propios TDR después de ganar', why: 'Falso: nadie puede cambiar las condiciones después de adjudicar; manda la Ficha Técnica.' },
        { text: 'Porque la CGR fija el precio en el Cuaderno de Obra', why: 'Totalmente ajeno: la Contraloría no redacta especificaciones ni actúa en una SIE común.' },
        { text: 'Porque no se verifica ningún requisito técnico', why: 'Falso: los bienes/servicios deben cumplir exactamente con todas las especificaciones de la Ficha Técnica.' }
      ],
      rule: 'SIE = Bienes y servicios comunes con Ficha Técnica Perú Compras (compite solo precio).'
    },
    {
      kind: 'DOCS',
      badge: '📄 DOCUMENTOS DE OBRA',
      prompt: '¿Qué documento técnico sustituye a las EETT y TDR cuando la entidad va a convocar la EJECUCIÓN FÍSICA de una obra pública (bajo sistema solo construcción)?',
      correct: 'Expediente Técnico de Obra (planos, especificaciones, presupuesto y cronograma)',
      options: [
        { text: 'Expediente Técnico de Obra (planos, especificaciones, presupuesto y cronograma)', why: '¡Correcto! Toda ejecución física de obra parte de un Expediente Técnico de Obra completo y aprobado.' },
        { text: 'Únicamente Términos de Referencia (TDR)', why: 'Incorrecto: los TDR se usan para elaborar o supervisar el expediente (Consultoría), pero la obra física usa Expediente Técnico.' },
        { text: 'Plan Anual de Contrataciones (PAC)', why: 'Incorrecto: el PAC es el listado anual programado de compras, no el diseño técnico de ingeniería.' },
        { text: 'Informe Final de Instrucción del PAS', why: 'Incorrecto: ese informe corresponde a un procedimiento sancionador ante el TCP.' }
      ],
      rule: 'Ejecución de Obra = Expediente Técnico | Elaborarlo o supervisarlo (Consultoría de Obra) = TDR.'
    },
    {
      kind: 'DOCS',
      badge: '📄 ACTUACIONES PREPARATORIAS',
      prompt: 'En la Ley N° 32069, ¿cómo se llama el documento elaborado por la DEC que integra el resultado de la Interacción con el Mercado, segmentación, riesgos y modalidad de pago?',
      correct: 'Estrategia de Contratación',
      options: [
        { text: 'Estrategia de Contratación', why: '¡Correcto! La Estrategia de Contratación elaborada por la DEC reemplaza la lógica antigua del simple estudio de mercado e integra riesgos, segmentación y modalidad de pago.' },
        { text: 'Laudo Arbitral Definitivo', why: 'Incorrecto: el laudo arbitral resuelve controversias contractuales al final.' },
        { text: 'Certificado REMYPE', why: 'Incorrecto: el REMYPE acredita la condición de micro o pequeña empresa de un proveedor.' },
        { text: 'Informe de Conformidad Final', why: 'Incorrecto: la conformidad la da el Área Usuaria tras recibir el bien o servicio.' }
      ],
      rule: 'DEC elabora la Estrategia de Contratación (integra Interacción con el Mercado + Segmentación + Modalidad de Pago).'
    },
    {
      kind: 'PAY',
      badge: '💳 MODALIDADES DE PAGO · SUMA ALZADA',
      prompt: 'Se construirá un cerco perimétrico o se comprará mobiliario donde las cantidades, magnitudes y calidades están 100% definidas en planos y EETT. ¿Qué modalidad de pago corresponde?',
      correct: 'Suma Alzada (monto total fijo e integral)',
      options: [
        { text: 'Suma Alzada (monto total fijo e integral)', why: '¡Exacto! Cuando cantidades y calidades están totalmente definidas desde el inicio, aplica Suma Alzada y el proveedor asume las variaciones menores dentro del precio fijo.' },
        { text: 'Precios Unitarios', why: 'Incorrecto: Precios Unitarios aplica cuando NO se conocen con exactitud las cantidades finales (ej. carreteras, movimiento de tierras).' },
        { text: 'Tarifas por hora/mes', why: 'Incorrecto: Tarifas aplica cuando pagas según tiempo dedicado (como supervisión de obras).' },
        { text: 'Costo Reembolsable', why: 'Incorrecto: Costo Reembolsable devuelve gastos reales acreditados + utilidad en casos especiales.' }
      ],
      rule: 'Cantidades y calidades totalmente definidas = Suma Alzada (monto fijo integral).'
    },
    {
      kind: 'PAY',
      badge: '💳 MODALIDADES DE PAGO · PRECIOS UNITARIOS',
      prompt: 'Una entidad contrata combustible diésel o excavación de zanjas en terreno rocoso donde resulta imposible conocer de antemano el metrado exacto final. ¿Qué modalidad de pago aplica?',
      correct: 'Precios Unitarios (se paga según la cantidad realmente ejecutada o consumida)',
      options: [
        { text: 'Precios Unitarios (se paga según la cantidad realmente ejecutada o consumida)', why: '¡Correcto! Cuando la cantidad real se conoce recién durante la ejecución, el postor oferta precio por unidad/galón/m³ y se valoriza lo realmente ejecutado.' },
        { text: 'Suma Alzada cerrada', why: 'Incorrecto: en Suma Alzada las cantidades deben estar definidas exactamente desde las bases.' },
        { text: 'Pago único por penalidad', why: 'Absurdo: las penalidades son descuentos por atraso, no una modalidad de pago.' },
        { text: 'Exclusivamente Contrato Menor', why: 'Incorrecto: el Contrato Menor es un régimen por monto ≤ 8 UIT, no una modalidad técnica de pago para metrados variables.' }
      ],
      rule: 'Cantidades no conocibles con exactitud al inicio = Precios Unitarios (según ejecución real).'
    },
    {
      kind: 'PAY',
      badge: '💳 MODALIDADES DE PAGO · TARIFAS',
      prompt: '¿Qué modalidad de pago se aplica típicamente para la SUPERVISIÓN DE OBRAS o asesorías donde no se sabe cuánto durará exactamente la presencia del equipo y se paga por día/mes trabajado?',
      correct: 'Tarifas (monto fijo por unidad de tiempo: hora, día o mes)',
      options: [
        { text: 'Tarifas (monto fijo por unidad de tiempo: hora, día o mes)', why: '¡Correcto! En Tarifas se fija una tarifa unitaria por tiempo (día/mes) que incluye costos directos, cargas sociales, tributos y utilidad.' },
        { text: 'Suma Alzada sin variación', why: 'Incorrecto: si la obra se amplía en días, la supervisión suele requerir retribución proporcional al tiempo adicional bajo Tarifas.' },
        { text: 'Subasta Inversa Electrónica', why: 'Incorrecto: la SIE es un procedimiento de selección, no una modalidad de pago.' },
        { text: 'Precios Unitarios por metro cúbico de concreto', why: 'Incorrecto: el supervisor no ejecuta concreto; brinda tiempo profesional de control técnico.' }
      ],
      rule: 'Supervisión de obra / servicios según unidad de tiempo = Tarifas.'
    },
    {
      kind: 'PAY',
      badge: '💳 MODALIDADES DE PAGO · PAGO MIXTO',
      prompt: '¿En qué consiste la modalidad de Pago / Esquema Mixto (por ejemplo, cuando hay costos de instalación > 10% del contrato o componentes heterogéneos)?',
      correct: 'Combina dos o más modalidades de pago (ej. Suma Alzada + Precios Unitarios o Tarifas) delimitando cada componente en el contrato',
      options: [
        { text: 'Combina dos o más modalidades de pago (ej. Suma Alzada + Precios Unitarios o Tarifas) delimitando cada componente en el contrato', why: '¡Exacto! Permite aplicar reglas distintas dentro del mismo contrato (y según el balotario, se emplea Pago Mixto cuando costos de instalación superan el 10% del contrato).' },
        { text: 'Se paga mitad en efectivo sin factura y mitad en bienes usados', why: 'Totalmente ilegal: todo pago público se registra presupuestalmente y en PLADICOP con comprobante.' },
        { text: 'Es pagar antes de recibir nada sin garantía alguna', why: 'Incorrecto: eso sería un adelanto sin respaldo.' },
        { text: 'Aplica únicamente a Contratos Menores de 1 UIT', why: 'Incorrecto: se diseña en la Estrategia de Contratación según la complejidad del objeto.' }
      ],
      rule: 'Pago / Esquema Mixto = combina modalidades distintas por componente (o instalación > 10%).'
    },
    {
      kind: 'PAY',
      badge: '💳 MODALIDADES DE PAGO · COSTO REEMBOLSABLE',
      prompt: 'En un contrato bajo la modalidad de Costo Reembolsable (D.S. N° 009-2025-EF), ¿qué le paga la Entidad al contratista?',
      correct: 'Los costos reales debidamente acreditados en ejecución más una utilidad fijada en el contrato (pudiendo incluir ganancia/pérdida compartida)',
      options: [
        { text: 'Los costos reales debidamente acreditados en ejecución más una utilidad fijada en el contrato (pudiendo incluir ganancia/pérdida compartida)', why: '¡Correcto! Se reconocen costos reales documentados tras sinceramiento + margen de utilidad, y en regímenes especiales permite esquemas de ganancia/pérdida compartida.' },
        { text: 'Un monto fijo donde nunca presenta comprobantes de costo', why: 'Incorrecto: ese es el modelo de Suma Alzada, mientras el Costo Reembolsable exige acreditar costos reales.' },
        { text: 'El 50% de multa por cada adicional aprobado', why: 'Absurdo: no existe tal concepto.' },
        { text: 'Únicamente la retención del 10% de garantía', why: 'Incorrecto: la retención del 10% es garantía de fiel cumplimiento, no pago por el avance.' }
      ],
      rule: 'Costo Reembolsable = costos reales acreditados + utilidad (admite gainshare/painshare).'
    },
    {
      kind: 'DOCS',
      badge: '📄 EXPEDIENTE DE CONTRATACIÓN · ARCHIVO',
      prompt: '¿Durante cuánto tiempo mínimo debe conservar la Entidad el expediente de contratación completo (físico o digital) tras la recepción final o liquidación?',
      correct: 'Al menos 5 años tras la recepción o liquidación final',
      options: [
        { text: 'Al menos 5 años tras la recepción o liquidación final', why: '¡Correcto! Regla evaluada en el balotario: conservación mínima de 5 años posteriores a la culminación/liquidación.' },
        { text: 'Solo 30 días hábiles después del último pago', why: 'Incorrecto: 30 días hábiles es el plazo de silencio en recepción de obra, no de archivo.' },
        { text: 'Se destruye al día siguiente de consentida la buena pro', why: 'Ilegal: destruir el expediente impide auditorías y control posterior.' },
        { text: 'Máximo 6 meses en la oficina del Área Usuaria', why: 'Incorrecto: debe custodiarse por un mínimo de 5 años.' }
      ],
      rule: 'Conservación del expediente de contratación = mínimo 5 años.'
    }
  ];

  let docsPayState = { filter: 'MIXED', deck: [], pos: 0, selected: null, streak: 0, solved: 0, correct: 0 };

  function initDocsPayDeck() {
    const filtered = DOCS_PAY_ITEMS.filter(it => docsPayState.filter === 'MIXED' || it.kind === docsPayState.filter);
    docsPayState.deck = shuffleArray(filtered).map(q => Object.assign({}, q, {
      options: shuffleArray(q.options)
    }));
    docsPayState.pos = 0;
    docsPayState.selected = null;
  }

  window.setDocsPayFilter = function (f) {
    docsPayState.filter = f;
    initDocsPayDeck();
    renderTopesSimulator();
  };

  window.answerDocsPay = function (optIdx) {
    if (docsPayState.selected !== null) return;
    const q = docsPayState.deck[docsPayState.pos];
    if (!q || !q.options[optIdx]) return;
    const chosen = q.options[optIdx].text;
    const isOk = chosen === q.correct;
    docsPayState.selected = chosen;
    docsPayState.solved++;
    if (isOk) {
      docsPayState.correct++;
      docsPayState.streak++;
    } else {
      docsPayState.streak = 0;
    }
    recordTopesStat('DOCS_PAGOS', isOk, docsPayState.streak);
    renderTopesSimulator();
  };

  window.nextDocsPay = function () {
    if (docsPayState.pos + 1 >= docsPayState.deck.length) {
      initDocsPayDeck();
    } else {
      docsPayState.pos++;
      docsPayState.selected = null;
    }
    renderTopesSimulator();
  };

  // ==========================================
  // 7D. SECUENCIA DEL PROCESO & CALCULADOR DE FECHAS HÁBILES
  // ==========================================
  const PROCESS_SEQUENCES = [
    {
      id: 'PREP',
      title: 'Fase 1: Actuaciones Preparatorias (6 pasos)',
      subtitle: 'Ordena desde la planificación inicial hasta dejar el expediente listo para convocar:',
      steps: [
        '1. Programación Multianual (CMN) + PIA → Plan Anual de Contrataciones (PAC)',
        '2. Área Usuaria formula Requerimiento (EETT / TDR / Expediente Técnico)',
        '3. Interacción con el Mercado y Difusión en PLADICOP (5d consultas / 3d absolución)',
        '4. DEC elabora Estrategia de Contratación y Segmentación (Art. 42 y 125)',
        '5. Certificación Presupuestal o Previsión Presupuestal aprobada',
        '6. Aprobación del Expediente de Contratación por la AGA y designación de evaluadores'
      ]
    },
    {
      id: 'SEL',
      title: 'Fase 2: Selección e Impugnación (6 pasos)',
      subtitle: 'Ordena desde que sale el aviso público hasta la firma del contrato:',
      steps: [
        '1. Convocatoria pública y publicación de bases en la PLADICOP / SEACE',
        '2. Etapa de Consultas, Observaciones e Integración de Bases',
        '3. Presentación de ofertas electrónicas y Evaluación (+ Subsanación 2+2d hábiles)',
        '4. Otorgamiento y notificación de la Buena Pro en PLADICOP',
        '5. Plazo para Recurso de Apelación (5d hábiles Abreviada / 8d hábiles LP-CP)',
        '6. Consentimiento de Buena Pro y Perfeccionamiento (firma) del Contrato'
      ]
    },
    {
      id: 'EXEC',
      title: 'Fase 3: Ejecución Contractual y Cierre (5 pasos)',
      subtitle: 'Ordena desde que se firma el contrato hasta su archivo final:',
      steps: [
        '1. Perfeccionamiento del contrato e inicio de plazo (con garantía / retención 10%)',
        '2. Supervisión del contrato (y activación JPRD si obra dura ≥ 240 días calendario)',
        '3. Ejecución, valorizaciones (pago máx. 15d hábiles) o modificaciones (adicionales/plazo)',
        '4. Recepción, verificación técnica y Conformidad (silencio fin de obra: 30d hábiles)',
        '5. Liquidación Final del contrato y conservación del expediente (mínimo 5 años)'
      ]
    }
  ];

  const DATE_CALC_RULES = [
    { id: 'SUBS_2', label: 'Subsanación de oferta en PLADICOP (2 días hábiles)', days: 2, isBusiness: true },
    { id: 'APEL_5', label: 'Apelación en LP/CP Abreviada, SIE o Comp. Precios (5 días hábiles)', days: 5, isBusiness: true },
    { id: 'APEL_8', label: 'Apelación en LP / CP Ordinario (8 días hábiles)', days: 8, isBusiness: true },
    { id: 'JPRD_REC', label: 'Pronunciamiento Entidad sobre Recomendación JPRD (7 días hábiles)', days: 7, isBusiness: true },
    { id: 'JPRD_DEC', label: 'Firmeza de Decisión de la JPRD (7 días calendario)', days: 7, isBusiness: false },
    { id: 'AMP_10', label: 'Resolver ampliación de plazo B/S o descargos PAS (10 días hábiles)', days: 10, isBusiness: true },
    { id: 'JPRD_IMP', label: 'Iniciar implementación de Decisión firme JPRD (10 días calendario)', days: 10, isBusiness: false },
    { id: 'VAL_15', label: 'Pago de valorización tras conformidad (15 días hábiles)', days: 15, isBusiness: true },
    { id: 'EMERG_20', label: 'Regularizar Emergencia ordinaria (20 días hábiles)', days: 20, isBusiness: true },
    { id: 'OBRA_30', label: 'Silencio en culminación/recepción de obra (30 días hábiles)', days: 30, isBusiness: true }
  ];

  const DATE_CHALLENGES = [
    {
      badge: '📅 5 DÍAS HÁBILES · LP ABREVIADA',
      prompt: 'Se notifica la buena pro de una Licitación Pública Abreviada en PLADICOP el JUEVES 7 de mayo de 2026 (sin feriados). ¿Qué día hábil exacto vence el plazo de 5 días hábiles para apelar?',
      correct: 'Jueves 14 de mayo de 2026',
      options: [
        { text: 'Jueves 14 de mayo de 2026', why: '¡Exacto! Empiezas al día siguiente: Vie 8 (1), saltas Sáb 9 y Dom 10, Lun 11 (2), Mar 12 (3), Mié 13 (4), Jue 14 (Día 5).' },
        { text: 'Martes 12 de mayo de 2026', why: 'Error clásico: contaste Sábado 9 y Domingo 10 como si fueran días calendario, pero la apelación se cuenta en DÍAS HÁBILES.' },
        { text: 'Lunes 18 de mayo de 2026', why: 'Incorrecto: ese sería el vencimiento aproximado si el plazo fuera de 8 días hábiles, no de 5.' },
        { text: 'Miércoles 13 de mayo de 2026', why: 'Incorrecto: contaste el mismo jueves 7 de la notificación como Día 1, cuando el cómputo inicia al DÍA SIGUIENTE.' }
      ],
      rule: 'El cómputo inicia al día hábil siguiente de notificar; se saltan sábados, domingos y feriados.'
    },
    {
      badge: '📅 8 DÍAS HÁBILES · LP ORDINARIA',
      prompt: 'Notifican la buena pro de una Licitación Pública Ordinaria (S/ 650,000) el LUNES 4 de mayo de 2026 (sin feriados). ¿Cuándo vence el plazo de 8 días hábiles para apelar?',
      correct: 'Jueves 14 de mayo de 2026',
      options: [
        { text: 'Jueves 14 de mayo de 2026', why: '¡Correcto! Mar 5 (1), Mié 6 (2), Jue 7 (3), Vie 8 (4), salta Sáb 9 y Dom 10, Lun 11 (5), Mar 12 (6), Mié 13 (7), Jue 14 (Día 8).' },
        { text: 'Martes 12 de mayo de 2026', why: 'Incorrecto: 12 de mayo sería contando días calendario (8 días corridos), error fatal en apelaciones.' },
        { text: 'Lunes 11 de mayo de 2026', why: 'Incorrecto: el lunes 11 apenas vence si fuera plazo de 5 días hábiles (Abreviada), pero aquí es LP Ordinaria (8 días).' },
        { text: 'Martes 5 de mayo de 2026', why: 'Incorrecto: apenas es el día 1 del plazo.' }
      ],
      rule: 'LP Ordinaria = 8 días hábiles contados desde el día siguiente hábil de la notificación en PLADICOP.'
    },
    {
      badge: '📅 2 DÍAS HÁBILES · SUBSANACIÓN ART. 78.4',
      prompt: 'Los evaluadores notifican vía PLADICOP una subsanación formal (Art. 78.4: 2 días hábiles) el VIERNES 15 de mayo de 2026 (sin feriados). ¿Hasta qué día puede subsanar el postor (sin prórroga)?',
      correct: 'Martes 19 de mayo de 2026',
      options: [
        { text: 'Martes 19 de mayo de 2026', why: '¡Exacto! Salta Sáb 16 y Dom 17 porque no son hábiles; Lun 18 (Día 1 hábil) y Mar 19 (Día 2 hábil).' },
        { text: 'Domingo 17 de mayo de 2026', why: 'Incorrecto: los plazos en PLADICOP de subsanación se cuentan en días HÁBILES (no corren sábado ni domingo).' },
        { text: 'Jueves 21 de mayo de 2026', why: 'Incorrecto: ese sería si ya se hubiera otorgado la prórroga adicional de +2 días hábiles (4 días hábiles en total).' },
        { text: 'Lunes 18 de mayo de 2026', why: 'Incorrecto: el lunes 18 es apenas el Día 1 hábil.' }
      ],
      rule: 'Si notifican un viernes un plazo en días hábiles, el Día 1 recién empieza el lunes siguiente (salvo feriado).'
    },
    {
      badge: '🗓️ 7 DÍAS CALENDARIO VS. HÁBILES · DECISIÓN JPRD',
      prompt: 'La JPRD notifica una DECISIÓN técnica el VIERNES 8 de mayo de 2026. Sabiendo que la Decisión queda firme en 7 DÍAS CALENDARIO si nadie la objeta, ¿qué día vence ese plazo?',
      correct: 'Viernes 15 de mayo de 2026',
      options: [
        { text: 'Viernes 15 de mayo de 2026', why: '¡Exacto! Como la firmeza de una Decisión JPRD es en días CALENDARIO, SÍ corren sábado 9 y domingo 10: Sáb 9 (1) ... Vie 15 (Día 7).' },
        { text: 'Martes 19 de mayo de 2026', why: '¡Trampa clásica de JPRD! Martes 19 sería si se contaran 7 días HÁBILES (regla de la RECOMENDACIÓN, no de la DECISIÓN).' },
        { text: 'Lunes 18 de mayo de 2026', why: 'Incorrecto: la Decisión JPRD queda firme en 7 días calendario, mientras 10 días calendario es para iniciar su implementación.' },
        { text: 'Jueves 14 de mayo de 2026', why: 'Incorrecto: contaste el mismo viernes 8 de notificación como Día 1.' }
      ],
      rule: 'JPRD: Recomendación = 7 días HÁBILES | Firmeza de Decisión = 7 días CALENDARIO.'
    },
    {
      badge: '📅 10 DÍAS HÁBILES · AMPLIACIÓN B/S SILENCIO POSITIVO',
      prompt: 'Un proveedor de servicios presenta solicitud de ampliación de plazo el LUNES 4 de mayo de 2026 (sin feriados). ¿Cuál es el último día hábil de los 10 días hábiles para notificar antes de que opere silencio positivo?',
      correct: 'Lunes 18 de mayo de 2026',
      options: [
        { text: 'Lunes 18 de mayo de 2026', why: '¡Exacto! Mar 5 al Vie 8 (4 días), Lun 11 al Vie 15 (5 días → van 9) y Lun 18 (Día 10 hábil).' },
        { text: 'Jueves 14 de mayo de 2026', why: 'Incorrecto: el 14 de mayo apenas van 10 días CALENDARIO, pero el plazo para resolver ampliación es en días HÁBILES.' },
        { text: 'Viernes 15 de mayo de 2026', why: 'Incorrecto: hasta el viernes 15 solo transcurrieron 9 días hábiles.' },
        { text: 'Lunes 25 de mayo de 2026', why: 'Incorrecto: el 25 de mayo ya van 15 días hábiles (plazo para pagar valorizaciones, no para resolver ampliaciones).' }
      ],
      rule: '10 días hábiles desde día siguiente de recibida la solicitud; si no responde, se aprueba sola.'
    },
    {
      badge: '🗓️ 10 DÍAS CALENDARIO · IMPLEMENTAR DECISIÓN JPRD',
      prompt: 'Una Decisión de la JPRD quedó firme el LUNES 11 de mayo de 2026. ¿En qué fecha vence el plazo de 10 DÍAS CALENDARIO para que la Entidad inicie su implementación?',
      correct: 'Jueves 21 de mayo de 2026',
      options: [
        { text: 'Jueves 21 de mayo de 2026', why: '¡Correcto! Al contarse en días CALENDARIO, corren los 10 días seguidos desde el martes 12: 11 + 10 = Jueves 21 de mayo.' },
        { text: 'Lunes 25 de mayo de 2026', why: 'Incorrecto: 25 de mayo serían 10 días HÁBILES, pero la implementación de Decisión firme JPRD es en 10 días CALENDARIO.' },
        { text: 'Lunes 18 de mayo de 2026', why: 'Incorrecto: 18 de mayo serían apenas 7 días calendario.' },
        { text: 'Miércoles 20 de mayo de 2026', why: 'Incorrecto: contaste el mismo lunes 11 como día 1.' }
      ],
      rule: 'Iniciar implementación de Decisión firme JPRD = 10 días CALENDARIO.'
    }
  ];

  let timelineDaysState = {
    subTab: 'SEQ', // 'SEQ' | 'DATES'
    seqId: 'PREP',
    poolOrder: [],
    placedIndices: [],
    seqChecked: false,
    calcDate: '2026-05-07',
    calcRuleId: 'APEL_5',
    dateDeck: [],
    datePos: 0,
    dateSelected: null
  };

  function getSeqObj() {
    return PROCESS_SEQUENCES.find(s => s.id === timelineDaysState.seqId) || PROCESS_SEQUENCES[0];
  }

  function initSeqPuzzle(seqId) {
    if (seqId) timelineDaysState.seqId = seqId;
    const seq = getSeqObj();
    timelineDaysState.poolOrder = shuffleArray(seq.steps.map((_, idx) => idx));
    timelineDaysState.placedIndices = [];
    timelineDaysState.seqChecked = false;
  }

  function initDateChallengesDeck() {
    timelineDaysState.dateDeck = shuffleArray(DATE_CHALLENGES).map(q => Object.assign({}, q, {
      options: shuffleArray(q.options)
    }));
    timelineDaysState.datePos = 0;
    timelineDaysState.dateSelected = null;
  }

  function computeBusinessOrCalDeadline(isoStr, days, isBusiness) {
    const parts = String(isoStr || '2026-05-07').split('-').map(n => parseInt(n, 10));
    if (parts.length !== 3 || parts.some(isNaN)) return null;
    const start = new Date(parts[0], parts[1] - 1, parts[2]);
    const dayNames = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const fmt = d => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    const timeline = [];
    let counted = 0;
    let cursor = new Date(start.getTime());
    let guard = 0;

    while (counted < days && guard < 120) {
      guard++;
      cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1);
      const dow = cursor.getDay();
      const isWeekend = dow === 0 || dow === 6;
      if (!isBusiness || !isWeekend) {
        counted++;
        timeline.push({
          label: `${dayNames[dow]} ${cursor.getDate()}/${cursor.getMonth() + 1}`,
          tag: `Día ${counted}`,
          skipped: false,
          isEnd: counted === days
        });
      } else {
        timeline.push({
          label: `${dayNames[dow]} ${cursor.getDate()}/${cursor.getMonth() + 1}`,
          tag: 'No cuenta',
          skipped: true,
          isEnd: false
        });
      }
    }
    return {
      startStr: `${dayNames[start.getDay()]} ${fmt(start)}`,
      endStr: `${dayNames[cursor.getDay()]} ${fmt(cursor)}`,
      timeline
    };
  }

  window.setTimelineSubTab = function (sub) {
    timelineDaysState.subTab = sub;
    if (sub === 'SEQ' && !timelineDaysState.poolOrder.length) initSeqPuzzle();
    if (sub === 'DATES' && !timelineDaysState.dateDeck.length) initDateChallengesDeck();
    renderTopesSimulator();
  };

  window.selectSeqPhase = function (seqId) {
    initSeqPuzzle(seqId);
    renderTopesSimulator();
  };

  window.pickSeqStep = function (stepIdx) {
    if (timelineDaysState.seqChecked) return;
    if (!timelineDaysState.placedIndices.includes(stepIdx)) {
      timelineDaysState.placedIndices.push(stepIdx);
      renderTopesSimulator();
    }
  };

  window.removePlacedSeqStep = function (posIdx) {
    if (timelineDaysState.seqChecked) return;
    timelineDaysState.placedIndices.splice(posIdx, 1);
    renderTopesSimulator();
  };

  window.checkSeqOrder = function () {
    const seq = getSeqObj();
    if (timelineDaysState.placedIndices.length < seq.steps.length) return;
    timelineDaysState.seqChecked = true;
    const allOk = seq.steps.every((_, i) => timelineDaysState.placedIndices[i] === i);
    recordTopesStat('SECUENCIA', allOk);
    renderTopesSimulator();
  };

  window.updatePlazoCalc = function (field, val) {
    timelineDaysState[field] = val;
    renderTopesSimulator();
  };

  window.answerDateChallenge = function (optIdx) {
    if (timelineDaysState.dateSelected !== null) return;
    const q = timelineDaysState.dateDeck[timelineDaysState.datePos];
    if (!q || !q.options[optIdx]) return;
    const chosen = q.options[optIdx].text;
    timelineDaysState.dateSelected = chosen;
    recordTopesStat('SECUENCIA', chosen === q.correct);
    renderTopesSimulator();
  };

  window.nextDateChallenge = function () {
    if (timelineDaysState.datePos + 1 >= timelineDaysState.dateDeck.length) {
      initDateChallengesDeck();
    } else {
      timelineDaysState.datePos++;
      timelineDaysState.dateSelected = null;
    }
    renderTopesSimulator();
  };

  window.setTopesTab = function (tab) {
    topesActiveTab = tab;
    if (tab === 'MONTOS_SIM' && (!montosSimState.deck || !montosSimState.deck.length)) {
      initMontosDeck();
    }
    if (tab === 'DOCS_PAY' && (!docsPayState.deck || !docsPayState.deck.length)) {
      initDocsPayDeck();
    }
    if (tab === 'TIMELINE_DAYS') {
      if (!timelineDaysState.poolOrder.length) initSeqPuzzle();
      if (!timelineDaysState.dateDeck.length) initDateChallengesDeck();
    }
    renderTopesSimulator();
  };

  window.updateTopesSlider = function (field, val) {
    if (field === 'monto' || field === 'plazoObraDias' || field === 'pctAdicional') {
      topesSliderState[field] = Number(val);
    } else {
      topesSliderState[field] = val;
    }
    renderTopesSimulator();
  };

  window.answerTopesQuickGame = function (optIdx) {
    if (topesQuickGameState.selected) return;
    const { item, options } = getQuickGameCurrentData();
    const rawOpt = typeof optIdx === 'number' ? options[optIdx] : optIdx;
    const chosenText = typeof rawOpt === 'string' ? rawOpt : (rawOpt && rawOpt.text);
    if (typeof chosenText === 'undefined') return;
    topesQuickGameState.selected = chosenText;
    if (chosenText === item.correct) {
      topesQuickGameState.streak++;
      if (topesQuickGameState.streak > topesQuickGameState.bestStreak) {
        topesQuickGameState.bestStreak = topesQuickGameState.streak;
      }
    } else {
      topesQuickGameState.streak = 0;
    }
    renderTopesSimulator();
  };

  window.nextTopesQuickGame = function () {
    const nextPos = topesQuickGameState.deckPos + 1;
    if (nextPos >= TOPES_QUICK_GAME_ITEMS.length) {
      topesQuickGameState.deckOrder = shuffleArray(TOPES_QUICK_GAME_ITEMS.map((_, i) => i));
      topesQuickGameState.deckPos = 0;
    } else {
      topesQuickGameState.deckPos = nextPos;
    }
    topesQuickGameState.currentOptions = null;
    topesQuickGameState.selected = null;
    renderTopesSimulator();
  };

  function renderTopesSimulator() {
    const container = document.getElementById('topesContent');
    if (!container) return;

    if (!currentDynamicCase) {
      generateDynamicCase();
      return;
    }

    const labStats = state.topesLabScore || { solved: 0, correct: 0 };
    const labPct = labStats.solved > 0 ? Math.round((labStats.correct / labStats.solved) * 100) : 0;
    const topesPoolCount = (window.OECE_QUESTIONS || []).filter(q => isTopeOrCasuisticaQuestion(q)).length;

    // Cálculos en vivo para Tab 1 (Regla Visual & Termómetro)
    const activeUitCfg = getMontosUitCfg(montosSimState.uitYear);
    const UIT = activeUitCfg.uit;
    const TOPE_8_UIT = activeUitCfg.eightUit;
    const TOPE_50_UIT = activeUitCfg.fiftyUit;
    const TOPE_ORD_BS = activeUitCfg.ordBs;
    const TOPE_ORD_OBRA = 5000000;

    const m = topesSliderState.monto;
    const obj = topesSliderState.objeto;
    const topeOrd = obj === 'OBRAS' ? TOPE_ORD_OBRA : TOPE_ORD_BS;
    const topeOrdLabel = obj === 'OBRAS' ? 'S/ 5,000,000' : 'S/ 485,000';

    let tramoNum = 1;
    let procNombre = '';
    let plazoApelacion = '';
    let explicacionTramo = '';

    if (m <= TOPE_8_UIT) {
      tramoNum = 1;
      procNombre = `🟢 Contrato Menor (≤ 8 UIT = S/ ${activeUitCfg.eightUitStr})`;
      plazoApelacion = 'No aplica apelación de procedimiento competitivo (adquisición directa por DEC)';
      explicacionTramo = `Cualquier contratación menor o igual a 8 UIT (S/ ${activeUitCfg.eightUitStr} con UIT S/ ${activeUitCfg.uitStr}) se gestiona directamente por la DEC como Contrato Menor (sí exige RNP vigente, registro PLADICOP e impedimentos Art. 30).`;
    } else if (m < topeOrd) {
      tramoNum = 2;
      const compPreciosExtra = (obj === 'BIENES' || obj === 'SERVICIOS') && m <= 100000
        ? ' · También cabe Comparación de Precios (si es estándar con entrega inmediata ≤ 5 días hábiles)'
        : '';
      procNombre = obj === 'SERVICIOS' || obj === 'CONSULTORIA'
        ? '🟡 Concurso Público Abreviado (CP Abreviado)'
        : '🟡 Licitación Pública Abreviada (LP Abreviada)';
      plazoApelacion = '⏱️ 5 días hábiles siguientes de notificada la buena pro en SEACE/PLADICOP';
      explicacionTramo = `Supera 8 UIT (S/ ${activeUitCfg.eightUitStr}) y es menor a ${topeOrdLabel} (< ${topeOrdLabel}, hasta S/ ${(topeOrd - 1).toLocaleString('es-PE')}).${compPreciosExtra} Recuerda: ya NO se llama Adjudicación Simplificada.`;
    } else {
      tramoNum = 3;
      procNombre = obj === 'SERVICIOS' || obj === 'CONSULTORIA'
        ? '🔵 Concurso Público Ordinario (CP)'
        : '🔵 Licitación Pública Ordinaria (LP)';
      plazoApelacion = '⏱️ 8 días hábiles siguientes de notificada la buena pro en SEACE/PLADICOP';
      explicacionTramo = `Es igual o mayor a ${topeOrdLabel} (≥ ${topeOrdLabel}, Art. 14 Ley de Presupuesto), por lo que corresponde procedimiento ordinario con plazo de apelación de 8 días hábiles.`;
    }

    const organoApela = m <= TOPE_50_UIT
      ? `🏛️ Entidad Contratante / AGA (porque es ≤ 50 UIT = S/ ${activeUitCfg.fiftyUitStr})`
      : `⚖️ Tribunal de Contrataciones Públicas - TCP del OECE (porque supera 50 UIT = S/ ${activeUitCfg.fiftyUitStr})`;

    const garantiaMonto = Math.round(m * 0.10);
    const aplicaGarantia = m > TOPE_8_UIT;

    let tabBodyHtml = '';

    if (topesActiveTab === 'SLIDER') {
      tabBodyHtml = `
        <div class="question-box" style="border-top:5px solid #38bdf8;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:14px;">
            <div>
              <span class="pill-tag" style="background:rgba(56,189,248,0.18); color:#38bdf8;">🎚️ REGLA VISUAL EN TIEMPO REAL</span>
              <h3 style="margin-top:6px; font-size:1.15rem;">Mueve el deslizador o haz clic en un monto clave para ver cómo cambian las reglas</h3>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button class="btn ${montosSimState.uitYear === '2025' ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="setMontosOption('uitYear', '2025'); topesActiveTab='SLIDER'; renderTopesSimulator();">
                📘 UIT 2025: S/ 5,350 (8 UIT = S/ 42,800)
              </button>
              <button class="btn ${montosSimState.uitYear === '2026' ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="setMontosOption('uitYear', '2026'); topesActiveTab='SLIDER'; renderTopesSimulator();">
                📅 UIT 2026: S/ 5,500 (8 UIT = S/ 44,000)
              </button>
              <button class="btn btn-gold btn-sm" onclick="openMontosSimulacro()">
                💰 Ir al Simulacro de Montos →
              </button>
            </div>
          </div>

          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:14px;">
            <button class="btn btn-outline btn-sm" onclick="updateTopesSlider('monto', 35000)">S/ 35,000 (Menor)</button>
            <button class="btn btn-outline btn-sm" onclick="updateTopesSlider('monto', ${TOPE_8_UIT})">S/ ${activeUitCfg.eightUitStr} (8 UIT exactas)</button>
            <button class="btn btn-outline btn-sm" onclick="updateTopesSlider('monto', 95000)">S/ 95,000 (≤ 100k Comp. Precios)</button>
            <button class="btn btn-outline btn-sm" onclick="updateTopesSlider('monto', 180000)">S/ 180,000 (Abreviado)</button>
            <button class="btn btn-outline btn-sm" onclick="updateTopesSlider('monto', ${TOPE_50_UIT})">S/ ${activeUitCfg.fiftyUitStr} (50 UIT exactas)</button>
            <button class="btn btn-outline btn-sm" onclick="updateTopesSlider('monto', 484000)">S/ 484,000 (&lt; 485k Abreviado)</button>
            <button class="btn btn-outline btn-sm" onclick="updateTopesSlider('monto', 485000)">S/ 485,000 (≥ 485k Ordinario)</button>
            <button class="btn btn-outline btn-sm" onclick="updateTopesSlider('monto', 650000)">S/ 650,000 (Ordinario)</button>
          </div>

          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:16px; background:var(--bg-elevated); padding:18px; border-radius:12px; border:1px solid var(--border-color);">
            <div>
              <label style="font-size:0.8rem; font-weight:700; color:var(--text-secondary);">1. OBJETO DE CONTRATACIÓN</label>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:8px;">
                ${[
                  { id: 'BIENES', label: '📦 Bienes' },
                  { id: 'SERVICIOS', label: '🛠️ Servicios' },
                  { id: 'CONSULTORIA', label: '📐 Consultoría Obra' },
                  { id: 'OBRAS', label: '🏗️ Ejecución Obra' }
                ].map(item => `
                  <button class="btn ${obj === item.id ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="updateTopesSlider('objeto', '${item.id}')">
                    ${item.label}
                  </button>
                `).join('')}
              </div>
            </div>

            <div>
              <label style="font-size:0.8rem; font-weight:700; color:var(--text-secondary);">
                2. MONTO ESTIMADO: <span style="color:#38bdf8; font-size:1.1rem;">S/ ${m.toLocaleString('es-PE')}</span> (${(m / UIT).toFixed(1)} UIT)
              </label>
              <input type="range" class="range-slider" min="10000" max="1000000" step="2500" value="${Math.min(m, 1000000)}" oninput="updateTopesSlider('monto', this.value)" style="margin-top:14px;" />
              <div style="display:flex; justify-content:space-between; font-size:0.74rem; color:var(--text-muted); margin-top:6px;">
                <span>S/ 10,000</span>
                <span>8 UIT (S/ ${(TOPE_8_UIT / 1000).toFixed(1)}k)</span>
                <span>50 UIT (S/ ${(TOPE_50_UIT / 1000).toFixed(1)}k)</span>
                <span>Tope (S/ 485k)</span>
                <span>S/ 1,000,000+</span>
              </div>
            </div>
          </div>

          <!-- Termómetro visual de 3 Zonas -->
          <div style="margin-top:18px;">
            <div style="font-size:0.82rem; font-weight:700; color:var(--text-secondary); margin-bottom:6px;">
              🌡️ TERMÓMETRO VISUAL DE PROCEDIMIENTOS (SE ILUMINA EL TRAMO ACTIVO):
            </div>
            <div class="ruler-track">
              <div class="ruler-zone zone-green ${tramoNum === 1 ? 'active-zone' : ''}">
                <div style="font-size:0.78rem; font-weight:800; color:#34d399;">TRAMO 1 · HASTA 8 UIT</div>
                <div style="font-size:0.95rem; font-weight:800; margin:4px 0;">Contrato Menor</div>
                <div style="font-size:0.76rem; color:var(--text-secondary);">≤ S/ ${activeUitCfg.eightUitStr} · Directo por DEC</div>
              </div>
              <div class="ruler-zone zone-amber ${tramoNum === 2 ? 'active-zone' : ''}">
                <div style="font-size:0.78rem; font-weight:800; color:#fbbf24;">TRAMO 2 · MODALIDAD ABREVIADA</div>
                <div style="font-size:0.95rem; font-weight:800; margin:4px 0;">${obj === 'SERVICIOS' || obj === 'CONSULTORIA' ? 'Concurso Público Abreviado' : 'Licitación Pública Abreviada'}</div>
                <div style="font-size:0.76rem; color:var(--text-secondary);">&gt; S/ ${activeUitCfg.eightUitStr} y &lt; ${topeOrdLabel} · Apelación: 5 días</div>
              </div>
              <div class="ruler-zone zone-blue ${tramoNum === 3 ? 'active-zone' : ''}">
                <div style="font-size:0.78rem; font-weight:800; color:#38bdf8;">TRAMO 3 · RÉGIMEN ORDINARIO</div>
                <div style="font-size:0.95rem; font-weight:800; margin:4px 0;">${obj === 'SERVICIOS' || obj === 'CONSULTORIA' ? 'Concurso Público Ordinario' : 'Licitación Pública Ordinaria'}</div>
                <div style="font-size:0.76rem; color:var(--text-secondary);">≥ ${topeOrdLabel} · Apelación: 8 días</div>
              </div>
            </div>
          </div>

          <!-- Tarjetas de diagnóstico en vivo -->
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(250px, 1fr)); gap:14px; margin-top:16px;">
            <div style="background:var(--bg-elevated); padding:14px; border-radius:10px; border-left:4px solid #38bdf8;">
              <div style="font-size:0.75rem; color:var(--text-muted); font-weight:700;">PROCEDIMIENTO QUE CORRESPONDE</div>
              <div style="font-size:1rem; font-weight:800; margin:6px 0; color:var(--text-main);">${procNombre}</div>
              <div style="font-size:0.8rem; color:var(--text-secondary);">${explicacionTramo}</div>
            </div>

            <div style="background:var(--bg-elevated); padding:14px; border-radius:10px; border-left:4px solid #f59e0b;">
              <div style="font-size:0.75rem; color:var(--text-muted); font-weight:700;">¿QUIÉN RESUELVE LA APELACIÓN? (TOPE 50 UIT)</div>
              <div style="font-size:0.96rem; font-weight:800; margin:6px 0; color:var(--text-main);">${organoApela}</div>
              <div style="font-size:0.8rem; color:var(--text-secondary);">Plazo para apelar: <strong>${plazoApelacion}</strong></div>
            </div>

            <div style="background:var(--bg-elevated); padding:14px; border-radius:10px; border-left:4px solid #10b981;">
              <div style="font-size:0.75rem; color:var(--text-muted); font-weight:700;">GARANTÍA (10%) Y ADICIONALES PERMITIDOS</div>
              <div style="font-size:0.95rem; font-weight:800; margin:6px 0; color:var(--text-main);">
                ${aplicaGarantia ? `Garantía 10%: S/ ${garantiaMonto.toLocaleString('es-PE')}` : 'Exonerado de Garantía de Fiel Cumplimiento (≤ 8 UIT)'}
              </div>
              <div style="font-size:0.8rem; color:var(--text-secondary);">
                ${obj === 'OBRAS'
                  ? 'Adicionales Obras (Art. 64 Ley 32069): ≤15% AGA | >15% a 30% Titular (sin CGR) | >30% a 50% Titular + CGR | >50% prohibido.'
                  : 'Adicionales/Reducciones en Bienes, Servicios y Consultoría: Hasta 25% (S/ ' + Math.round(m * 0.25).toLocaleString('es-PE') + ').'}
              </div>
            </div>
          </div>
        </div>
      `;
    } else if (topesActiveTab === 'MONTOS_SIM') {
      const mCfg = getMontosUitCfg(montosSimState.uitYear);
      if (!montosSimState.deck || !montosSimState.deck.length) {
        initMontosDeck();
      }
      const totalPoolCount = buildMontosQuestionPool(mCfg, montosSimState.objFilter, montosSimState.qTypeFilter).length;
      const examTargetCount = Math.min(15, totalPoolCount);
      const isExam = montosSimState.mode === 'EXAM';
      const isFinished = isExam && montosSimState.finishedExam;
      const curQ = montosSimState.deck[montosSimState.pos] || null;
      const curSel = montosSimState.selected;
      const isCurRight = curQ && curSel === curQ.correct;
      const letters = ['A', 'B', 'C', 'D'];

      const guideBlockHtml = !isExam ? `
        <details class="siglas-helper-box" style="border-color:rgba(245,158,11,0.45); background:rgba(245,158,11,0.08);" open>
          <summary class="siglas-helper-summary" style="color:#fbbf24;">
            <span>📊 Cuadro Comparativo Visual: ¿De qué monto a qué monto va cada procedimiento? (${escapeHtml(mCfg.label)})</span>
            <span class="pill-tag gold">Bienes vs. Servicios</span>
          </summary>
          <div class="montos-guide-grid">
            <div class="montos-guide-card" style="border-left:4px solid #38bdf8;">
              <h4 style="color:#38bdf8; margin-bottom:6px;">📦 PARA BIENES (Adquisición / Suministros)</h4>
              <div>🟢 <strong>Contrato Menor:</strong> Desde S/ 1 hasta <strong>≤ S/ ${mCfg.eightUitStr}</strong> (≤ 8 UIT). Directo por DEC (exige RNP, PLADICOP e Art. 30).</div>
              <div style="margin-top:5px;">🟡 <strong>Licitación Pública Abreviada:</strong> <strong>&gt; S/ ${mCfg.eightUitStr} hasta &lt; S/ 485,000</strong> (hasta S/ 484,999.99). Apelas en 5 días hábiles.</div>
              <div style="margin-top:5px;">🔵 <strong>Licitación Pública (Ordinaria):</strong> <strong>≥ S/ 485,000 a más</strong> (desde S/ 485,000 exactos). Apelas en 8 días hábiles ante el TCP.</div>
            </div>

            <div class="montos-guide-card" style="border-left:4px solid #10b981;">
              <h4 style="color:#34d399; margin-bottom:6px;">🛠️ PARA SERVICIOS Y CONSULTORÍAS</h4>
              <div>🟢 <strong>Contrato Menor:</strong> Desde S/ 1 hasta <strong>≤ S/ ${mCfg.eightUitStr}</strong> (≤ 8 UIT). Directo por DEC (exige RNP y PLADICOP).</div>
              <div style="margin-top:5px;">🟡 <strong>Concurso Público Abreviado:</strong> <strong>&gt; S/ ${mCfg.eightUitStr} hasta &lt; S/ 485,000</strong> (servicios en general y consultorías). Apelas en 5 días hábiles.</div>
              <div style="margin-top:5px;">🔵 <strong>Concurso Público (Ordinario):</strong> <strong>≥ S/ 485,000 a más</strong>. Apelas en 8 días hábiles ante el TCP.</div>
            </div>

            <div class="montos-guide-card" style="border-left:4px solid #f59e0b;">
              <h4 style="color:#fbbf24; margin-bottom:6px;">⚡ OTROS PROCEDIMIENTOS Y TOPES CLAVE</h4>
              <div>🏷️ <strong>Comparación de Precios:</strong> <strong>&gt; S/ ${mCfg.eightUitStr} hasta ≤ S/ 100,000</strong>. Solo para <em>bienes/servicios estándar</em> con entrega inmediata ≤ 5 días hábiles (<strong>NO consultorías</strong>).</div>
              <div style="margin-top:5px;">💻 <strong>Subasta Inversa Electrónica (SIE):</strong> <strong>&gt; S/ ${mCfg.eightUitStr} en adelante</strong> (sin techo de S/ 485k) si cuenta con <em>Ficha Técnica común</em>.</div>
              <div style="margin-top:5px;">🏛️ <strong>Apelación (50 UIT):</strong> ≤ S/ ${mCfg.fiftyUitStr} resuelve Entidad (AGA) · &gt; S/ ${mCfg.fiftyUitStr} resuelve TCP · Retención 10% B/S: ≤ S/ 480,000 (MYPE sin tope).</div>
            </div>

            <div class="montos-guide-card" style="border-left:4px solid #a78bfa;">
              <h4 style="color:#a78bfa; margin-bottom:6px;">🏗️ OBRAS VS. CONSULTORÍAS DE OBRA</h4>
              <div>🏗️ <strong>Ejecución Física de Obra:</strong> ≤ S/ ${mCfg.eightUitStr} Menor | <strong>&gt; S/ ${mCfg.eightUitStr} y &lt; S/ 5,000,000 = LP Abreviada</strong> | <strong>≥ S/ 5,000,000 = LP Ordinaria</strong> (≥ S/ 79M Precalificación).</div>
              <div style="margin-top:5px;">📐 <strong>Consultoría de Obra (Expediente / Supervisión):</strong> NO usa 5 millones; usa <strong>S/ 485,000</strong> (<strong>CP Abreviado</strong> &lt; 485k | <strong>CP Ordinario</strong> ≥ 485k).</div>
              <div style="margin-top:5px;">👷 <strong>Control y Garantía:</strong> Obra &lt; S/ 4.3M permite Inspector o Supervisor | <strong>≥ S/ 4.3M exige Supervisor externo obligatorio</strong> · Retención 10% Obras No-MYPE ≤ S/ 5M.</div>
            </div>
          </div>
        </details>
      ` : '';

      let mainCardHtml = '';
      if (isFinished) {
        const results = montosSimState.examResults || [];
        const totalDone = results.length;
        const okCount = results.filter(r => r.isCorrect).length;
        const pct = totalDone > 0 ? Math.round((okCount / totalDone) * 100) : 0;
        const wrongItems = results.filter(r => !r.isCorrect);
        const bienesRes = results.filter(r => r.q.objKind === 'BIENES');
        const servRes = results.filter(r => r.q.objKind === 'SERVICIOS');
        const obrasRes = results.filter(r => r.q.objKind === 'OBRAS');
        const rangesRes = results.filter(r => r.q.qKind === 'RANGES' || r.q.qKind === 'DUEL_BS' || r.q.qKind === 'DUEL_OBRAS');

        const verdictMsg = pct >= 80
          ? '🏆 ¡EXCELENTE DOMINIO! Ya distingues con precisión cuándo corresponde LP Abreviada, CP Abreviado, Ordinarios y especiales.'
          : (pct >= 60
            ? '👍 ¡VAS MUY BIEN! Repasa las preguntas falladas abajo para no caer en las fronteras de S/ 100,000 o S/ 485,000.'
            : '📘 ¡SIGUE PRACTICANDO! Revisa el cuadro comparativo de Bienes vs. Servicios y vuelve a rendir tu simulacro de 15 preguntas.');

        mainCardHtml = `
          <div style="background:var(--bg-elevated); border:2px solid ${pct >= 80 ? '#10b981' : (pct >= 60 ? '#f59e0b' : '#ef4444')}; border-radius:14px; padding:20px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:14px;">
              <div>
                <span class="pill-tag ${pct >= 80 ? 'green' : 'gold'}">📊 RESULTADO DEL SIMULACRO DE MONTOS</span>
                <h3 style="margin-top:6px; font-size:1.3rem;">Obtuviste ${okCount} de ${totalDone} aciertos (${pct}%)</h3>
                <p style="font-size:0.88rem; color:var(--text-secondary); margin-top:4px;">${verdictMsg}</p>
              </div>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                ${wrongItems.length > 0 ? `
                  <button class="btn btn-primary" style="background:#ef4444" onclick="retryMontosMistakes()">
                    🔁 Practicar Solo mis ${wrongItems.length} Falladas →
                  </button>
                ` : ''}
                <button class="btn btn-gold" onclick="startMontosExam()">
                  🎲 Nuevo Simulacro Evaluado (${examTargetCount} preg.)
                </button>
                <button class="btn btn-outline" onclick="stopMontosExam()">
                  📏 Volver a Práctica Libre con Tabla
                </button>
              </div>
            </div>

            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(190px, 1fr)); gap:10px; margin-bottom:18px;">
              <div style="background:var(--bg-surface); padding:12px; border-radius:10px; border-left:4px solid #38bdf8;">
                <div style="font-size:0.75rem; color:var(--text-muted); font-weight:700;">📦 BIENES</div>
                <div style="font-size:1.05rem; font-weight:800;">${bienesRes.filter(r => r.isCorrect).length} / ${bienesRes.length || 0} aciertos</div>
              </div>
              <div style="background:var(--bg-surface); padding:12px; border-radius:10px; border-left:4px solid #10b981;">
                <div style="font-size:0.75rem; color:var(--text-muted); font-weight:700;">🛠️ SERVICIOS / CONSULT.</div>
                <div style="font-size:1.05rem; font-weight:800;">${servRes.filter(r => r.isCorrect).length} / ${servRes.length || 0} aciertos</div>
              </div>
              <div style="background:var(--bg-surface); padding:12px; border-radius:10px; border-left:4px solid #a78bfa;">
                <div style="font-size:0.75rem; color:var(--text-muted); font-weight:700;">🏗️ OBRAS / CONSULT. OBRA</div>
                <div style="font-size:1.05rem; font-weight:800;">${obrasRes.filter(r => r.isCorrect).length} / ${obrasRes.length || 0} aciertos</div>
              </div>
              <div style="background:var(--bg-surface); padding:12px; border-radius:10px; border-left:4px solid #f59e0b;">
                <div style="font-size:0.75rem; color:var(--text-muted); font-weight:700;">📏 RANGOS Y DUELOS</div>
                <div style="font-size:1.05rem; font-weight:800;">${rangesRes.filter(r => r.isCorrect).length} / ${rangesRes.length || 0} aciertos</div>
              </div>
            </div>

            ${wrongItems.length > 0 ? `
              <div>
                <h4 style="color:#f87171; margin-bottom:10px;">📌 Revisión de tus ${wrongItems.length} errores (para fijarlos antes del examen):</h4>
                <div style="display:flex; flex-direction:column; gap:10px;">
                  ${wrongItems.map(item => `
                    <div style="background:var(--bg-surface); border:1px solid var(--border-color); border-left:4px solid #ef4444; border-radius:8px; padding:12px; font-size:0.86rem;">
                      <div style="font-weight:700; margin-bottom:4px;">${escapeHtml(item.q.prompt)}</div>
                      <div style="color:#f87171;">❌ <strong>Marcaste:</strong> ${escapeHtml(item.chosen)}</div>
                      <div style="color:#34d399; margin-top:3px;">✅ <strong>Correcta:</strong> ${escapeHtml(item.q.correct)}</div>
                      <div style="color:var(--text-secondary); margin-top:4px; font-size:0.82rem;">📏 ${escapeHtml(item.q.ruleSummary)}</div>
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : `
              <div style="background:rgba(16,185,129,0.14); border:1px solid rgba(16,185,129,0.4); border-radius:10px; padding:14px; color:#34d399; font-weight:700;">
                🎉 ¡100% perfecto sin un solo error en este simulacro de montos!
              </div>
            `}
          </div>
        `;
      } else if (curQ) {
        const chosenOptObj = curSel ? curQ.options.find(o => o.text === curSel) : null;
        const winOptObj = curQ.options.find(o => o.text === curQ.correct) || null;
        const progressPct = Math.round(((montosSimState.pos + (curSel ? 1 : 0)) / Math.max(1, montosSimState.deck.length)) * 100);

        mainCardHtml = `
          <div>
            ${isExam ? `
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; font-size:0.86rem;">
                <span class="pill-tag" style="background:rgba(239,68,68,0.2); color:#f87171; font-weight:800;">
                  ⏱️ MODO SIMULACRO EVALUADO (TABLA OCULTA) · PREGUNTA ${montosSimState.pos + 1} DE ${montosSimState.deck.length}
                </span>
                <span style="font-weight:800; color:#34d399;">✅ Aciertos: ${montosSimState.correctCount}/${montosSimState.solved} · 🔥 Racha: ${montosSimState.streak}</span>
              </div>
              <div class="montos-progress-track"><div class="montos-progress-fill" style="width:${progressPct}%"></div></div>
            ` : `
              <div class="question-meta-bar">
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                  <span class="pill-tag" style="background:rgba(16,185,129,0.18); color:#34d399;">
                    📏 PRÁCTICA GUIADA · PREGUNTA ${montosSimState.pos + 1} DE ${montosSimState.deck.length}
                  </span>
                  <span class="pill-tag gold">${escapeHtml(curQ.badge)}</span>
                </div>
                <div style="display:flex; gap:12px; align-items:center;">
                  <span style="font-weight:800; color:#f59e0b;">🔥 Racha: ${montosSimState.streak}</span>
                  <span style="font-size:0.82rem; color:var(--text-secondary);">✅ Global: ${montosSimState.correctCount}/${montosSimState.solved}</span>
                </div>
              </div>
            `}

            ${curQ.amountDisplay ? `<div class="montos-amount-hero">💰 Monto del caso: ${escapeHtml(curQ.amountDisplay)}</div>` : ''}

            <div class="question-stem" style="font-size:1.08rem; margin-bottom:12px;">
              ${escapeHtml(curQ.prompt)}
            </div>

            ${renderSiglasHelperHtml(`${curQ.prompt} ${curQ.ruleSummary} ${curQ.appealNote} ${curQ.options.map(o => o.text).join(' ')}`, '🔤 ¿No conoces una sigla (LP, CP, SIE, DEC, AGA, TCP)? Toca aquí')}

            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:12px;">
              ${curQ.options.map((optItem, optIdx) => {
                let cls = 'option-btn';
                let subMsg = '';
                const badgeL = letters[optIdx] || String(optIdx + 1);
                if (curSel !== null) {
                  if (optItem.text === curQ.correct) {
                    cls += ' correct';
                    subMsg = `
                      <div class="option-inline-feedback feedback-correct" style="margin-top:8px;">
                        <strong>${curSel === optItem.text ? '🎉 ¡ACERTASTE! · ¿Por qué SÍ es esta?' : '✅ ESTA ES LA CORRECTA · ¿Por qué SÍ aplica?'}</strong><br/>
                        ${escapeHtml(optItem.why)}
                      </div>
                    `;
                  } else if (optItem.text === curSel && !isCurRight) {
                    cls += ' wrong';
                    subMsg = `
                      <div class="option-inline-feedback feedback-user-wrong" style="margin-top:8px;">
                        <strong>❌ TU ELECCIÓN (INCORRECTA) · ¿Por qué NO es esta?</strong><br/>
                        ${escapeHtml(optItem.why)}
                      </div>
                    `;
                  } else {
                    subMsg = `
                      <div class="option-inline-feedback feedback-other-wrong" style="margin-top:8px;">
                        <strong>🚫 ¿Por qué NO es esta?:</strong> ${escapeHtml(optItem.why)}
                      </div>
                    `;
                  }
                }
                return `
                  <button class="${cls}" style="flex-direction:column; align-items:stretch;" onclick="answerMontosSim(${optIdx})">
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; width:100%;">
                      <span class="option-letter">${badgeL}</span>
                      <span style="flex:1; font-weight:700; text-align:left;">${escapeHtml(optItem.text)}</span>
                      ${curSel !== null && optItem.text === curQ.correct ? '<span>✅</span>' : ''}
                      ${curSel !== null && optItem.text === curSel && !isCurRight ? '<span>❌</span>' : ''}
                    </div>
                    ${subMsg}
                  </button>
                `;
              }).join('')}
            </div>

            ${curSel !== null ? `
              <div class="explanation-box" style="margin-top:16px; border-left:5px solid ${isCurRight ? '#10b981' : '#ef4444'};">
                <div style="font-weight:800; font-size:1.02rem; margin-bottom:6px; color:${isCurRight ? '#34d399' : '#f87171'};">
                  ${isCurRight
                    ? `🎉 ¡RESPUESTA CORRECTA! (${escapeHtml(curQ.correct)})`
                    : `❌ TE EQUIVOCASTE: Marcaste «${escapeHtml(curSel)}», pero correspondía «${escapeHtml(curQ.correct)}».`}
                </div>
                ${!isCurRight && chosenOptObj ? `<div style="margin-bottom:5px;"><strong>🔴 ¿Por qué NO era «${escapeHtml(curSel)}»?:</strong> ${escapeHtml(chosenOptObj.why)}</div>` : ''}
                ${winOptObj ? `<div style="margin-bottom:5px;"><strong>🟢 ¿Por qué SÍ es «${escapeHtml(curQ.correct)}»?:</strong> ${escapeHtml(winOptObj.why)}</div>` : ''}
                <div style="margin-bottom:4px;"><strong>📏 Regla exacta de monto ("de cuánto a cuánto"):</strong> ${escapeHtml(curQ.ruleSummary)}</div>
                <div style="font-size:0.86rem; color:var(--text-secondary);"><strong>⏱️ Plazo de Apelación y Competencia:</strong> ${escapeHtml(curQ.appealNote)}</div>
                <div style="margin-top:12px; display:flex; justify-content:flex-end;">
                  <button class="btn btn-primary" onclick="nextMontosSim()">
                    ${isExam && montosSimState.pos + 1 >= montosSimState.deck.length ? 'Ver Resultado Final del Simulacro 🎓 →' : 'Siguiente Pregunta →'}
                  </button>
                </div>
              </div>
            ` : ''}
          </div>
        `;
      }

      tabBodyHtml = `
        <div class="question-box" style="border-top:5px solid #f59e0b;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
            <div>
              <span class="pill-tag gold">💰 SIMULACRO DE MONTOS Y RANGOS · BIENES Y SERVICIOS</span>
              <h3 style="margin-top:6px; font-size:1.15rem;">Aprende de qué monto a qué monto va Licitación Pública Abreviada, Concurso Abreviado, Ordinarios, Comparación de Precios, SIE y Contrato Menor</h3>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              ${isExam ? `
                <button class="btn btn-outline btn-sm" onclick="stopMontosExam()">✖ Salir a Práctica Libre</button>
              ` : `
                <button class="btn btn-outline btn-sm" onclick="resetMontosPractice()" title="Barajar nuevas cifras y preguntas">🔀 Re-mezclar Preguntas</button>
                <button class="btn btn-primary btn-sm" style="background:#ef4444; font-weight:800;" onclick="startMontosExam()">⏱️ Iniciar Simulacro Evaluado (${examTargetCount} preg.)</button>
              `}
            </div>
          </div>

          <div class="montos-control-bar">
            <div style="background:rgba(56,189,248,0.1); border:1px solid rgba(56,189,248,0.35); border-radius:8px; padding:9px 12px; font-size:0.84rem; line-height:1.45;">
              🧠 <strong>Regla de Oro:</strong> En <strong>Bienes y Servicios</strong> los montos son <strong>LOS MISMOS</strong> (&lt; S/ 485k Abreviado | ≥ S/ 485k Ordinario): 📦 <strong>Bienes = Licitación</strong> · 🛠️ <strong>Servicios/Consultorías = Concurso</strong>. En <strong>🏗️ Ejecución de Obras</strong> el tope sube a <strong>S/ 5,000,000</strong> (y Supervisor desde S/ 4,300,000), mientras Expediente/Supervisión de Obra usa S/ 485,000.
            </div>
            <div class="montos-control-row">
              <div class="montos-pill-group">
                <strong style="font-size:0.8rem; color:var(--text-secondary);">📅 UIT / Año:</strong>
                <button class="btn ${montosSimState.uitYear === '2025' ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="setMontosOption('uitYear', '2025')">
                  Balotario 2025 (UIT S/ 5,350 · 8 UIT = S/ 42,800)
                </button>
                <button class="btn ${montosSimState.uitYear === '2026' ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="setMontosOption('uitYear', '2026')">
                  Ley 32513 · 2026 (UIT S/ 5,500 · 8 UIT = S/ 44,000)
                </button>
              </div>
              <div class="montos-pill-group">
                <strong style="font-size:0.8rem; color:var(--text-secondary);">🎯 Objeto:</strong>
                <button class="btn ${montosSimState.objFilter === 'BOTH' ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="setMontosOption('objFilter', 'BOTH')">📦🛠️ Bienes y Serv.</button>
                <button class="btn ${montosSimState.objFilter === 'BIENES' ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="setMontosOption('objFilter', 'BIENES')">📦 Solo Bienes</button>
                <button class="btn ${montosSimState.objFilter === 'SERVICIOS' ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="setMontosOption('objFilter', 'SERVICIOS')">🛠️ Solo Serv./Consult.</button>
                <button class="btn ${montosSimState.objFilter === 'OBRAS' ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="setMontosOption('objFilter', 'OBRAS')">🏗️ Obras vs. Consult.</button>
                <button class="btn ${montosSimState.objFilter === 'ALL_OBJS' ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="setMontosOption('objFilter', 'ALL_OBJS')">🌐 Todo</button>
              </div>
            </div>
            <div class="montos-control-row">
              <div class="montos-pill-group">
                <strong style="font-size:0.8rem; color:var(--text-secondary);">🧩 Tipo de reto:</strong>
                <button class="btn ${montosSimState.qTypeFilter === 'MIXED' ? 'btn-gold' : 'btn-outline'} btn-sm" onclick="setMontosOption('qTypeFilter', 'MIXED')">🎲 Mixto</button>
                <button class="btn ${montosSimState.qTypeFilter === 'DUEL_BS' ? 'btn-gold' : 'btn-outline'} btn-sm" onclick="setMontosOption('qTypeFilter', 'DUEL_BS')">🆚 Bienes vs. Servicios</button>
                <button class="btn ${montosSimState.qTypeFilter === 'DUEL_OBRAS' ? 'btn-gold' : 'btn-outline'} btn-sm" onclick="setMontosOption('qTypeFilter', 'DUEL_OBRAS')">🏗️🆚 Obras vs. Consultoría</button>
                <button class="btn ${montosSimState.qTypeFilter === 'RANGES' ? 'btn-gold' : 'btn-outline'} btn-sm" onclick="setMontosOption('qTypeFilter', 'RANGES')">📏 Rangos Exactos</button>
                <button class="btn ${montosSimState.qTypeFilter === 'CASES' ? 'btn-gold' : 'btn-outline'} btn-sm" onclick="setMontosOption('qTypeFilter', 'CASES')">🧾 Casos en S/</button>
              </div>
              <span style="font-size:0.8rem; color:var(--text-muted); font-weight:700;">
                ${totalPoolCount} preg. · 💾 Hist. guardado: ${(state.montosStats && state.montosStats.correct) || 0}/${(state.montosStats && state.montosStats.solved) || 0}
              </span>
            </div>
          </div>

          ${guideBlockHtml}
          ${mainCardHtml}
        </div>
      `;
    } else if (topesActiveTab === 'DOCS_PAY') {
      if (!docsPayState.deck || !docsPayState.deck.length) initDocsPayDeck();
      const dq = docsPayState.deck[docsPayState.pos] || null;
      const dSel = docsPayState.selected;
      const dOk = dq && dSel === dq.correct;
      const dLetters = ['A', 'B', 'C', 'D'];
      const dChosenObj = dq && dSel ? dq.options.find(o => o.text === dSel) : null;
      const dWinObj = dq ? dq.options.find(o => o.text === dq.correct) : null;

      tabBodyHtml = `
        <div class="question-box" style="border-top:5px solid #ec4899;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
            <div>
              <span class="pill-tag" style="background:rgba(236,72,153,0.18); color:#f472b6;">📄 SIMULACRO DE DOCUMENTOS Y MODALIDADES DE PAGO</span>
              <h3 style="margin-top:6px; font-size:1.15rem;">EETT vs. TDR vs. Expediente Técnico · Suma Alzada, Precios Unitarios, Tarifas, Mixto y Costo Reembolsable</h3>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button class="btn ${docsPayState.filter === 'MIXED' ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="setDocsPayFilter('MIXED')">🎲 Todo (${DOCS_PAY_ITEMS.length})</button>
              <button class="btn ${docsPayState.filter === 'DOCS' ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="setDocsPayFilter('DOCS')">📄 Solo Documentos</button>
              <button class="btn ${docsPayState.filter === 'PAY' ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="setDocsPayFilter('PAY')">💳 Solo Pagos</button>
            </div>
          </div>

          <details class="siglas-helper-box" style="border-color:rgba(236,72,153,0.35); background:rgba(236,72,153,0.06);">
            <summary class="siglas-helper-summary" style="color:#f472b6;">
              <span>📚 Guía Rápida: Documentos Técnicos vs. Modalidades de Pago (Ley N° 32069)</span>
              <span class="pill-tag" style="background:rgba(236,72,153,0.2); color:#f472b6;">Toca para ver / ocultar</span>
            </summary>
            <div class="montos-guide-grid">
              <div class="montos-guide-card" style="border-left:4px solid #38bdf8;">
                <h4 style="color:#38bdf8; margin-bottom:6px;">📄 DOCUMENTO SEGÚN EL OBJETO</h4>
                <div>• <strong>Bienes:</strong> <strong>EETT</strong> (Especificaciones Técnicas).</div>
                <div>• <strong>Servicios y Consultorías:</strong> <strong>TDR</strong> (Términos de Referencia).</div>
                <div>• <strong>Ejecución de Obras:</strong> <strong>Expediente Técnico de Obra</strong>.</div>
                <div>• <strong>SIE:</strong> <strong>Ficha Técnica</strong> (Perú Compras) · <strong>Marca preexistente:</strong> <strong>Compatibilización (AGA)</strong>.</div>
              </div>
              <div class="montos-guide-card" style="border-left:4px solid #f59e0b;">
                <h4 style="color:#fbbf24; margin-bottom:6px;">💳 MODALIDADES DE PAGO (D.S. 009-2025-EF)</h4>
                <div>• <strong>Suma Alzada:</strong> Cantidades y calidades 100% definidas (monto fijo).</div>
                <div>• <strong>Precios Unitarios:</strong> Cantidades exactas desconocidas (pago según ejecución real).</div>
                <div>• <strong>Tarifas:</strong> Por hora/día/mes (típico en Supervisión de Obras).</div>
                <div>• <strong>Pago Mixto:</strong> Combina modalidades (o instalación &gt; 10%) · <strong>Costo Reembolsable:</strong> Costo real acreditado + utilidad.</div>
              </div>
            </div>
          </details>

          ${dq ? `
            <div class="question-meta-bar">
              <div>
                <span class="pill-tag" style="background:rgba(236,72,153,0.2); color:#f472b6;">RETO ${docsPayState.pos + 1} DE ${docsPayState.deck.length}</span>
                <span class="pill-tag gold" style="margin-left:6px;">${escapeHtml(dq.badge)}</span>
              </div>
              <div style="font-weight:800; color:#f59e0b;">🔥 Racha: ${docsPayState.streak} · ✅ Aciertos: ${docsPayState.correct}/${docsPayState.solved}</div>
            </div>
            <div class="question-stem" style="font-size:1.08rem; margin-bottom:12px;">${escapeHtml(dq.prompt)}</div>
            ${renderSiglasHelperHtml(`${dq.prompt} ${dq.rule}`, '🔤 Siglas en esta pregunta')}
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:12px;">
              ${dq.options.map((optItem, idx) => {
                let cls = 'option-btn';
                let msg = '';
                if (dSel !== null) {
                  if (optItem.text === dq.correct) {
                    cls += ' correct';
                    msg = `<div class="option-inline-feedback feedback-correct" style="margin-top:8px;"><strong>${dSel === optItem.text ? '🎉 ¡ACERTASTE!' : '✅ CORRECTA'}</strong><br/>${escapeHtml(optItem.why)}</div>`;
                  } else if (optItem.text === dSel && !dOk) {
                    cls += ' wrong';
                    msg = `<div class="option-inline-feedback feedback-user-wrong" style="margin-top:8px;"><strong>❌ TU ELECCIÓN · ¿Por qué NO?</strong><br/>${escapeHtml(optItem.why)}</div>`;
                  } else {
                    msg = `<div class="option-inline-feedback feedback-other-wrong" style="margin-top:8px;"><strong>🚫 ¿Por qué NO?:</strong> ${escapeHtml(optItem.why)}</div>`;
                  }
                }
                return `
                  <button class="${cls}" style="flex-direction:column; align-items:stretch;" onclick="answerDocsPay(${idx})">
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; width:100%;">
                      <span class="option-letter">${dLetters[idx] || idx + 1}</span>
                      <span style="flex:1; font-weight:700; text-align:left;">${escapeHtml(optItem.text)}</span>
                    </div>
                    ${msg}
                  </button>
                `;
              }).join('')}
            </div>
            ${dSel !== null ? `
              <div class="explanation-box" style="margin-top:16px; border-left:5px solid ${dOk ? '#10b981' : '#ef4444'};">
                <div style="font-weight:800; color:${dOk ? '#34d399' : '#f87171'}; margin-bottom:6px;">
                  ${dOk ? '🎉 ¡CORRECTO!' : `❌ CORRECCIÓN: La respuesta correcta es «${escapeHtml(dq.correct)}».`}
                </div>
                ${!dOk && dChosenObj ? `<div style="margin-bottom:4px;"><strong>🔴 Tu elección:</strong> ${escapeHtml(dChosenObj.why)}</div>` : ''}
                ${dWinObj ? `<div style="margin-bottom:4px;"><strong>🟢 Motivo:</strong> ${escapeHtml(dWinObj.why)}</div>` : ''}
                <div><strong>📌 Regla clave:</strong> ${escapeHtml(dq.rule)}</div>
                <div style="margin-top:12px; display:flex; justify-content:flex-end;">
                  <button class="btn btn-primary" onclick="nextDocsPay()">Siguiente Reto →</button>
                </div>
              </div>
            ` : ''}
          ` : ''}
        </div>
      `;
    } else if (topesActiveTab === 'TIMELINE_DAYS') {
      if (!timelineDaysState.poolOrder.length) initSeqPuzzle();
      if (!timelineDaysState.dateDeck.length) initDateChallengesDeck();
      const curSeq = getSeqObj();
      const availablePool = timelineDaysState.poolOrder.filter(idx => !timelineDaysState.placedIndices.includes(idx));
      const allPlaced = timelineDaysState.placedIndices.length === curSeq.steps.length;
      const seqRightCount = timelineDaysState.seqChecked
        ? curSeq.steps.filter((_, i) => timelineDaysState.placedIndices[i] === i).length
        : 0;

      const selectedRule = DATE_CALC_RULES.find(r => r.id === timelineDaysState.calcRuleId) || DATE_CALC_RULES[0];
      const calcOut = computeBusinessOrCalDeadline(timelineDaysState.calcDate, selectedRule.days, selectedRule.isBusiness);
      const dcQ = timelineDaysState.dateDeck[timelineDaysState.datePos] || null;
      const dcSel = timelineDaysState.dateSelected;
      const dcOk = dcQ && dcSel === dcQ.correct;
      const dcLetters = ['A', 'B', 'C', 'D'];

      tabBodyHtml = `
        <div class="question-box" style="border-top:5px solid #06b6d4;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
            <div>
              <span class="pill-tag" style="background:rgba(6,182,212,0.18); color:#22d3ee;">🗓️ SECUENCIA DEL PROCESO & CALCULADOR DE FECHAS HÁBILES</span>
              <h3 style="margin-top:6px; font-size:1.15rem;">Domina el orden exacto de cada fase y aprende a contar días hábiles vs. calendario sobre fechas reales</h3>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button class="btn ${timelineDaysState.subTab === 'SEQ' ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="setTimelineSubTab('SEQ')">
                🧩 A. Ordenar Secuencia del Proceso
              </button>
              <button class="btn ${timelineDaysState.subTab === 'DATES' ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="setTimelineSubTab('DATES')">
                📅 B. Calculador y Retos de Fechas
              </button>
            </div>
          </div>

          ${timelineDaysState.subTab === 'SEQ' ? `
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:14px;">
              ${PROCESS_SEQUENCES.map(s => `
                <button class="btn ${s.id === curSeq.id ? 'btn-gold' : 'btn-outline'} btn-sm" onclick="selectSeqPhase('${s.id}')">
                  ${escapeHtml(s.title.split(':')[0])}
                </button>
              `).join('')}
              <button class="btn btn-outline btn-sm" onclick="selectSeqPhase('${curSeq.id}')">🔀 Reiniciar y Mezclar</button>
            </div>

            <div style="background:var(--bg-elevated); padding:14px; border-radius:10px; border-left:4px solid #22d3ee; margin-bottom:16px;">
              <div style="font-weight:800; font-size:1.02rem;">${escapeHtml(curSeq.title)}</div>
              <div style="font-size:0.85rem; color:var(--text-secondary);">${escapeHtml(curSeq.subtitle)} Toca cada paso en el orden correcto (1 → ${curSeq.steps.length}).</div>
            </div>

            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:16px;">
              <div>
                <h4 style="margin-bottom:8px; color:#fbbf24;">1️⃣ Pasos disponibles (toca para ordenar):</h4>
                <div class="seq-step-pool">
                  ${availablePool.length ? availablePool.map(stepIdx => `
                    <button class="seq-chip-btn" onclick="pickSeqStep(${stepIdx})">
                      <span class="seq-order-badge">+</span>
                      <span>${escapeHtml(curSeq.steps[stepIdx].replace(/^\d+\.\s*/, ''))}</span>
                    </button>
                  `).join('') : `<div style="padding:14px; border:1px dashed var(--border-color); border-radius:10px; color:var(--text-muted); font-size:0.85rem;">Todos los pasos fueron colocados. ${timelineDaysState.seqChecked ? 'Revisa tu resultado a la derecha.' : 'Presiona «Verificar Secuencia».'}</div>`}
                </div>
              </div>

              <div>
                <h4 style="margin-bottom:8px; color:#34d399;">2️⃣ Tu secuencia armada (${timelineDaysState.placedIndices.length}/${curSeq.steps.length}):</h4>
                <div class="seq-answer-slot">
                  ${timelineDaysState.placedIndices.length ? timelineDaysState.placedIndices.map((stepIdx, pos) => {
                    const isSlotRight = timelineDaysState.seqChecked && stepIdx === pos;
                    const clsExtra = timelineDaysState.seqChecked ? (isSlotRight ? ' seq-ok' : ' seq-bad') : '';
                    return `
                      <button class="seq-chip-btn${clsExtra}" onclick="removePlacedSeqStep(${pos})" title="${timelineDaysState.seqChecked ? '' : 'Toca para devolver paso'}">
                        <span class="seq-order-badge">${pos + 1}°</span>
                        <span style="flex:1;">${escapeHtml(curSeq.steps[stepIdx].replace(/^\d+\.\s*/, ''))}</span>
                        <span>${timelineDaysState.seqChecked ? (isSlotRight ? '✅' : `❌ (era ${stepIdx + 1}°)`) : '↩️'}</span>
                      </button>
                    `;
                  }).join('') : `<div style="padding:14px; border:1px dashed var(--border-color); border-radius:10px; color:var(--text-muted); font-size:0.85rem;">Aún no colocas pasos. Toca primero el paso inicial de la izquierda.</div>`}
                </div>
                <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">
                  <button class="btn btn-primary" ${!allPlaced || timelineDaysState.seqChecked ? 'disabled' : ''} onclick="checkSeqOrder()">
                    ✅ Verificar Secuencia
                  </button>
                  <button class="btn btn-outline" onclick="selectSeqPhase('${curSeq.id}')">🔄 Volver a Intentar</button>
                </div>
              </div>
            </div>

            ${timelineDaysState.seqChecked ? `
              <div class="explanation-box" style="margin-top:16px; border-left:5px solid ${seqRightCount === curSeq.steps.length ? '#10b981' : '#f59e0b'};">
                <div style="font-weight:800; font-size:1.02rem; margin-bottom:8px; color:${seqRightCount === curSeq.steps.length ? '#34d399' : '#fbbf24'};">
                  ${seqRightCount === curSeq.steps.length ? '🎉 ¡SECUENCIA PERFECTA!' : `📊 Obtuviste ${seqRightCount} de ${curSeq.steps.length} posiciones correctas.`}
                </div>
                <div style="font-size:0.86rem; line-height:1.6;">
                  <strong>Orden oficial completo:</strong><br/>
                  ${curSeq.steps.map(st => `<div>• ${escapeHtml(st)}</div>`).join('')}
                </div>
              </div>
            ` : ''}
          ` : `
            <div style="background:var(--bg-elevated); border:1px solid var(--border-color); border-radius:12px; padding:16px; margin-bottom:20px;">
              <h4 style="color:#22d3ee; margin-bottom:10px;">📆 Calculador Visual de Vencimiento de Plazos (sin contar feriados)</h4>
              <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:12px;">
                <div>
                  <label style="font-size:0.8rem; font-weight:700; color:var(--text-secondary);">Fecha de notificación / acto:</label>
                  <input type="date" class="control-input" style="width:100%; margin-top:4px;" value="${escapeHtml(timelineDaysState.calcDate)}" onchange="updatePlazoCalc('calcDate', this.value)" />
                </div>
                <div>
                  <label style="font-size:0.8rem; font-weight:700; color:var(--text-secondary);">Acto / Plazo legal OECE:</label>
                  <select class="control-select" style="width:100%; margin-top:4px;" onchange="updatePlazoCalc('calcRuleId', this.value)">
                    ${DATE_CALC_RULES.map(r => `<option value="${r.id}" ${r.id === timelineDaysState.calcRuleId ? 'selected' : ''}>${escapeHtml(r.label)}</option>`).join('')}
                  </select>
                </div>
              </div>
              ${calcOut ? `
                <div style="margin-top:14px; padding:12px; border-radius:10px; background:var(--bg-surface); border:1px solid var(--border-color);">
                  <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px; font-size:0.9rem;">
                    <span>📌 Acto notificado: <strong>${escapeHtml(calcOut.startStr)}</strong></span>
                    <span style="color:#34d399; font-weight:900;">🎯 Vence el: ${escapeHtml(calcOut.endStr)} (${selectedRule.days} días ${selectedRule.isBusiness ? 'HÁBILES' : 'CALENDARIO'})</span>
                  </div>
                  <div class="cal-day-strip">
                    ${calcOut.timeline.map(d => `
                      <div class="cal-day-pill ${d.isEnd ? 'is-end' : (d.skipped ? 'is-skip' : 'is-count')}">
                        <span>${escapeHtml(d.label)}</span>
                        <span style="font-size:0.68rem; color:${d.isEnd ? '#34d399' : (d.skipped ? 'var(--text-muted)' : '#38bdf8')}">${escapeHtml(d.tag)}</span>
                      </div>
                    `).join('')}
                  </div>
                  <div style="font-size:0.76rem; color:var(--text-muted); margin-top:8px;">
                    ℹ️ El cómputo inicia al día siguiente. Si hubiera feriados oficiales o días no laborables declarados en medio, recórrelo 1 día hábil adicional por cada feriado.
                  </div>
                </div>
              ` : ''}
            </div>

            ${dcQ ? `
              <div class="question-meta-bar">
                <div>
                  <span class="pill-tag" style="background:rgba(6,182,212,0.2); color:#22d3ee;">RETO DE FECHAS ${timelineDaysState.datePos + 1} DE ${timelineDaysState.dateDeck.length}</span>
                  <span class="pill-tag gold" style="margin-left:6px;">${escapeHtml(dcQ.badge)}</span>
                </div>
              </div>
              <div class="question-stem" style="font-size:1.08rem; margin-bottom:12px;">${escapeHtml(dcQ.prompt)}</div>
              ${renderSiglasHelperHtml(`${dcQ.prompt} ${dcQ.rule}`, '🔤 Siglas en este reto')}
              <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:12px;">
                ${dcQ.options.map((optItem, idx) => {
                  let cls = 'option-btn';
                  let msg = '';
                  if (dcSel !== null) {
                    if (optItem.text === dcQ.correct) {
                      cls += ' correct';
                      msg = `<div class="option-inline-feedback feedback-correct" style="margin-top:8px;"><strong>${dcSel === optItem.text ? '🎉 ¡EXACTO!' : '✅ FECHA CORRECTA'}</strong><br/>${escapeHtml(optItem.why)}</div>`;
                    } else if (optItem.text === dcSel && !dcOk) {
                      cls += ' wrong';
                      msg = `<div class="option-inline-feedback feedback-user-wrong" style="margin-top:8px;"><strong>❌ NO ES ESTA · ¿Por qué?</strong><br/>${escapeHtml(optItem.why)}</div>`;
                    } else {
                      msg = `<div class="option-inline-feedback feedback-other-wrong" style="margin-top:8px;"><strong>🚫 ¿Por qué NO?:</strong> ${escapeHtml(optItem.why)}</div>`;
                    }
                  }
                  return `
                    <button class="${cls}" style="flex-direction:column; align-items:stretch;" onclick="answerDateChallenge(${idx})">
                      <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; width:100%;">
                        <span class="option-letter">${dcLetters[idx] || idx + 1}</span>
                        <span style="flex:1; font-weight:700; text-align:left;">${escapeHtml(optItem.text)}</span>
                      </div>
                      ${msg}
                    </button>
                  `;
                }).join('')}
              </div>
              ${dcSel !== null ? `
                <div class="explanation-box" style="margin-top:14px; border-left:5px solid ${dcOk ? '#10b981' : '#ef4444'};">
                  <div><strong>📌 Regla de cómputo:</strong> ${escapeHtml(dcQ.rule)}</div>
                  <div style="margin-top:10px; display:flex; justify-content:flex-end;">
                    <button class="btn btn-primary btn-sm" onclick="nextDateChallenge()">Siguiente Caso de Fecha →</button>
                  </div>
                </div>
              ` : ''}
            ` : ''}
          `}
        </div>
      `;
    } else if (topesActiveTab === 'GAME') {
      const qgData = getQuickGameCurrentData();
      const gItem = qgData.item;
      const qgOptions = qgData.options;
      const sel = topesQuickGameState.selected;
      const isRight = sel === gItem.correct;
      const qgLetters = ['A', 'B', 'C', 'D'];
      const getQgText = o => (typeof o === 'string' ? o : (o && o.text) || '');
      const getQgWhy = o => (typeof o === 'string' ? '' : (o && o.why) || '');
      const selObj = sel ? qgOptions.find(o => getQgText(o) === sel) : null;
      const winObj = qgOptions.find(o => getQgText(o) === gItem.correct) || null;
      const selWhy = selObj ? getQgWhy(selObj) : '';
      const winWhy = winObj ? getQgWhy(winObj) : '';

      tabBodyHtml = `
        <div class="question-box" style="border-top:5px solid #10b981;">
          <div class="question-meta-bar">
            <div>
              <span class="pill-tag" style="background:rgba(16,185,129,0.2); color:#34d399;">
                🎮 RETO RELÁMPAGO DE MEMORIA (ORDEN ALEATORIO) · TARJETA ${qgData.pos + 1} DE ${qgData.total}
              </span>
              <span class="pill-tag" style="background:rgba(56,189,248,0.16); color:#38bdf8; margin-left:6px;">
                ${escapeHtml(gItem.badge)}
              </span>
            </div>
            <div style="display:flex; gap:14px; align-items:center;">
              <span style="font-weight:800; color:#f59e0b;">🔥 Racha actual: ${topesQuickGameState.streak}</span>
              <span style="font-size:0.82rem; color:var(--text-secondary);">🏆 Mejor racha: ${topesQuickGameState.bestStreak}</span>
            </div>
          </div>

          <div class="question-stem" style="font-size:1.12rem; margin-bottom:12px;">
            ${escapeHtml(gItem.prompt)}
          </div>

          ${renderSiglasHelperHtml(`${gItem.prompt} ${gItem.badge} ${qgOptions.map(getQgText).join(' ')}`, '🔤 ¿No conoces una sigla de este reto? Toca aquí')}

          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:12px;">
            ${qgOptions.map((optItem, optIdx) => {
              const opt = getQgText(optItem);
              const optWhy = getQgWhy(optItem);
              let cls = 'option-btn';
              let subFeedback = '';
              const badgeL = qgLetters[optIdx] || String(optIdx + 1);
              if (sel) {
                if (opt === gItem.correct) {
                  cls += ' correct';
                  subFeedback = `
                    <div class="option-inline-feedback feedback-correct" style="margin-top:8px;">
                      <strong>${sel === opt ? '🎉 ¡ACERTASTE AL INSTANTE! · ¿Por qué SÍ es esta?' : '✅ ESTA ES LA CORRECTA · ¿Por qué SÍ aplica?'}</strong><br/>
                      ${escapeHtml(optWhy || gItem.mnemonic)}
                    </div>
                  `;
                } else if (opt === sel && !isRight) {
                  cls += ' wrong';
                  subFeedback = `
                    <div class="option-inline-feedback feedback-user-wrong" style="margin-top:8px;">
                      <strong>❌ TE EQUIVOCASTE AQUÍ · ¿Por qué NO es esta?</strong><br/>
                      ${escapeHtml(optWhy || 'No coincide con la regla de la Ley N° 32069 y D.S. N° 009-2025-EF para este caso.')}
                    </div>
                  `;
                } else {
                  subFeedback = `
                    <div class="option-inline-feedback feedback-other-wrong" style="margin-top:8px;">
                      <strong>🚫 ¿Por qué NO es esta?:</strong> ${escapeHtml(optWhy || 'Se descarta frente a la respuesta correcta.')}
                    </div>
                  `;
                }
              }
              return `
                <button class="${cls}" style="flex-direction:column; align-items:stretch;" onclick="answerTopesQuickGame(${optIdx})">
                  <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; width:100%;">
                    <span class="option-letter">${badgeL}</span>
                    <span style="flex:1; font-weight:600;">${escapeHtml(opt)}</span>
                    ${sel && opt === gItem.correct ? '<span>✅</span>' : ''}
                    ${sel && opt === sel && !isRight ? '<span>❌</span>' : ''}
                  </div>
                  ${subFeedback}
                </button>
              `;
            }).join('')}
          </div>

          ${sel ? `
            <div class="explanation-box" style="margin-top:18px; border-left:5px solid ${isRight ? '#10b981' : '#ef4444'};">
              <div style="font-weight:800; font-size:1.02rem; margin-bottom:8px; color:${isRight ? '#34d399' : '#f87171'};">
                ${isRight
                  ? `🎉 ¡CORRECTO! Elegiste «${escapeHtml(gItem.correct)}».`
                  : `❌ CORRECCIÓN INMEDIATA: Elegiste «${escapeHtml(sel)}», pero la correcta es «${escapeHtml(gItem.correct)}».`}
              </div>
              ${!isRight && selWhy ? `
                <div style="font-size:0.93rem; color:var(--text-main); margin-bottom:6px;">
                  <strong>🔴 ¿Por qué NO era «${escapeHtml(sel)}»?:</strong> ${escapeHtml(selWhy)}
                </div>
              ` : ''}
              ${winWhy ? `
                <div style="font-size:0.93rem; color:var(--text-main); margin-bottom:6px;">
                  <strong>🟢 ¿Por qué SÍ es «${escapeHtml(gItem.correct)}»?:</strong> ${escapeHtml(winWhy)}
                </div>
              ` : ''}
              <div style="font-size:0.93rem; color:var(--text-main); margin-bottom:8px;">
                <strong>📌 Truco para memorizar:</strong> ${escapeHtml(gItem.mnemonic)}
              </div>
              <div style="margin-top:12px; display:flex; justify-content:flex-end;">
                <button class="btn btn-primary" onclick="nextTopesQuickGame()">Siguiente Tarjeta Relámpago →</button>
              </div>
            </div>
          ` : ''}
        </div>
      `;
    } else if (topesActiveTab === 'LADDERS') {
      tabBodyHtml = `
        <div class="question-box" style="border-top:5px solid #f59e0b;">
          <h3 style="font-size:1.15rem; margin-bottom:6px;">🗺️ El Método de las 4 Escaleras Visuales (Ley N° 32069 · De menor a mayor)</h3>
          <p style="font-size:0.88rem; color:var(--text-secondary); margin-bottom:18px;">
            En lugar de memorizar datos sueltos, memoriza estas <strong>4 escaleras ordenadas de menor a mayor</strong>. El 95% de preguntas de números del examen OECE sale de aquí:
          </p>

          <div class="ladder-grid">
            <!-- Escalera 1: UIT y Soles -->
            <div style="background:var(--bg-elevated); padding:16px; border-radius:12px; border:1px solid var(--border-color);">
              <h4 style="color:#38bdf8; margin-bottom:10px;">💰 1. Escalera de Montos y UIT (1 UIT = S/ 5,350)</h4>
              <div class="ladder-step">
                <span class="ladder-badge" style="background:rgba(16,185,129,0.2); color:#34d399;">≤ 8 UIT</span>
                <div><strong>Contrato Menor (≤ S/ 42,800):</strong> Directo por DEC; SÍ exige RNP, PLADICOP e impedimentos Art. 30 (sin garantía).</div>
              </div>
              <div class="ladder-step">
                <span class="ladder-badge" style="background:rgba(245,158,11,0.2); color:#fbbf24;">≤ 50 UIT</span>
                <div><strong>Apelación ante Entidad (Art. 74 · ≤ S/ 267,500):</strong> Resuelve la Entidad (AGA). Si pasa de 50 UIT -> resuelve el TCP.</div>
              </div>
              <div class="ladder-step">
                <span class="ladder-badge" style="background:rgba(56,189,248,0.2); color:#38bdf8;">S/ 485,000</span>
                <div><strong>Frontera Abreviada vs. Ordinaria (Bienes/Servicios):</strong> &gt; 8 UIT y <strong>&lt; S/ 485,000</strong> es LP/CP Abreviada; <strong>≥ S/ 485,000</strong> es LP/CP Ordinaria (Art. 14).</div>
              </div>
              <div class="ladder-step">
                <span class="ladder-badge" style="background:rgba(139,92,246,0.2); color:#a78bfa;">S/ 5,000,000</span>
                <div><strong>Frontera en Obras / Retención No-MYPE:</strong> Hasta S/ 5M es LP Abreviada de Obra (y retención 10% en Obras No-MYPE; Bienes y Servicios ≤ S/ 480k; MYPE sin tope).</div>
              </div>
            </div>

            <!-- Escalera 2: Porcentajes -->
            <div style="background:var(--bg-elevated); padding:16px; border-radius:12px; border:1px solid var(--border-color);">
              <h4 style="color:#34d399; margin-bottom:10px;">📊 2. Escalera de Porcentajes (0.5%/3% → 10% → 15% → 25% → 30% → 50%)</h4>
              <div class="ladder-step">
                <span class="ladder-badge" style="background:rgba(56,189,248,0.2); color:#38bdf8;">0.5% / 3%</span>
                <div><strong>Garantía de Apelación (Art. 73.2):</strong> 0.5% para MYPE (tope 25 UIT) | 3% régimen general (tope 300 UIT).</div>
              </div>
              <div class="ladder-step">
                <span class="ladder-badge" style="background:rgba(16,185,129,0.2); color:#34d399;">10%</span>
                <div><strong>El 10% Doble:</strong> Garantía de Fiel Cumplimiento (10%) y Tope máximo de Penalidades por mora u otras (10%).</div>
              </div>
              <div class="ladder-step">
                <span class="ladder-badge" style="background:rgba(245,158,11,0.2); color:#fbbf24;">15% / 30%</span>
                <div><strong>Adicional Obra (Art. 64 Ley 32069):</strong> ≤15% aprueba AGA | >15% a 30% aprueba el Titular <strong>SIN</strong> ir a CGR (25% es tope en Bienes/Servicios).</div>
              </div>
              <div class="ladder-step">
                <span class="ladder-badge" style="background:rgba(249,115,22,0.2); color:#fb923c;">>30% a 50%</span>
                <div><strong>Adicional de Obra con Contraloría (CGR):</strong> Requiere Titular + autorización previa obligatoria de la CGR.</div>
              </div>
              <div class="ladder-step">
                <span class="ladder-badge" style="background:rgba(239,68,68,0.2); color:#f87171;">> 50%</span>
                <div><strong>Tope Absoluto en Obras:</strong> Prohibido superar el 50% del contrato original.</div>
              </div>
            </div>

            <!-- Escalera 3: Plazos en Días Hábiles -->
            <div style="background:var(--bg-elevated); padding:16px; border-radius:12px; border:1px solid var(--border-color);">
              <h4 style="color:#fbbf24; margin-bottom:10px;">⏱️ 3. Escalera de Plazos en Días Hábiles (2d → 5d → 8d → 15d → 20d/40d)</h4>
              <div class="ladder-step">
                <span class="ladder-badge" style="background:rgba(16,185,129,0.2); color:#34d399;">2 + 2 días háb.</span>
                <div>Subsanar ofertas en PLADICOP (<strong>Art. 78.4</strong>: 2d hábiles + 2d hábiles de prórroga a pedido) y subsanar apelación (2d).</div>
              </div>
              <div class="ladder-step">
                <span class="ladder-badge" style="background:rgba(56,189,248,0.2); color:#38bdf8;">5 días háb.</span>
                <div>Apelar <strong>Modalidades Abreviadas / SIE / Comparación de Precios</strong> y consultas en PLADICOP (5d consultas / 3d absolución).</div>
              </div>
              <div class="ladder-step">
                <span class="ladder-badge" style="background:rgba(245,158,11,0.2); color:#fbbf24;">8 días háb.</span>
                <div>Plazo para apelar <strong>Licitación Pública (LP) y Concurso Público (CP) Ordinarios</strong>.</div>
              </div>
              <div class="ladder-step">
                <span class="ladder-badge" style="background:rgba(139,92,246,0.2); color:#a78bfa;">10 / 15 días háb.</span>
                <div>Descargos PAS (10d háb.) · Resolver ampliación (10d háb.) · Pagar valorización de obra tras conformidad (<strong>15 días hábiles</strong>).</div>
              </div>
              <div class="ladder-step">
                <span class="ladder-badge" style="background:rgba(239,68,68,0.2); color:#f87171;">20 / 40 días háb.</span>
                <div>Regularizar Emergencias (20d hábiles ordinaria / 40d hábiles masiva) · Silencio en culminación de obra (30d hábiles).</div>
              </div>
            </div>

            <!-- Escalera 4: Plazos Largos y Certificación -->
            <div style="background:var(--bg-elevated); padding:16px; border-radius:12px; border:1px solid var(--border-color);">
              <h4 style="color:#a78bfa; margin-bottom:10px;">🏛️ 4. Escalera de Ejecución, JPRD y Examen OECE</h4>
              <div class="ladder-step">
                <span class="ladder-badge" style="background:rgba(56,189,248,0.2); color:#38bdf8;">7d háb / 7d-10d cal</span>
                <div>JPRD: Recomendación = <strong>7d hábiles</strong> | Decisión = firme en <strong>7d calendario</strong> e implementar en <strong>10d calendario</strong>.</div>
              </div>
              <div class="ladder-step">
                <span class="ladder-badge" style="background:rgba(56,189,248,0.2); color:#38bdf8;">≥ 240 días cal.</span>
                <div>Contratos de obra con plazo igual o mayor a <strong>240 días calendario</strong> llevan <strong>JPRD obligatoria</strong> (Contrato Tripartito).</div>
              </div>
              <div class="ladder-step">
                <span class="ladder-badge" style="background:rgba(16,185,129,0.2); color:#34d399;">30 / 43 / 58</span>
                <div>Puntajes mínimos examen OECE (72 preg.): <strong>Básico = 30 | Intermedio = 43 | Avanzado = 58</strong> (Vigencia: 2 años).</div>
              </div>
              <div class="ladder-step">
                <span class="ladder-badge" style="background:rgba(239,68,68,0.2); color:#f87171;">≤3 Bienes / ≤2 Serv.</span>
                <div>Segmentación Alto Riesgo (Art. 125): Desierto en últimos 2 años o promedio <strong>≤3 postores en bienes / ≤2 en servicios</strong>.</div>
              </div>
            </div>
          </div>

          ${renderSiglasHelperHtml('OECE DEC RNP PLADICOP AGA TCP CGR LP CP SIE PAS JPRD B/S UIT MYPE', '🔤 Significado de todas las siglas usadas en las 4 Escaleras (UIT, DEC, AGA, TCP, CGR, JPRD...)')}
        </div>
      `;
    } else if (topesActiveTab === 'LAB') {
      const labLetters = ['A', 'B', 'C', 'D'];
      tabBodyHtml = `
        <div class="question-box" style="border-top:5px solid #8b5cf6;">
          <div class="question-meta-bar">
            <div>
              <span class="pill-tag" style="background:rgba(139,92,246,0.2); color:#a78bfa;">
                🧪 LABORATORIO DINÁMICO (OPCIONES MEZCLADAS ALEATORIAMENTE) · ${escapeHtml(currentDynamicCase.badge)}
              </span>
            </div>
            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
              <span style="font-size:0.84rem; color:var(--text-secondary)">
                Sub-preguntas resueltas: <strong>${labStats.correct}/${labStats.solved}</strong> (${labPct}% acierto)
              </span>
              <button class="btn btn-outline btn-sm" onclick="reshuffleCurrentDynamicCase()" title="Volver a intentar este mismo caso mezclando las opciones">
                🔀 Re-mezclar Opciones
              </button>
              <button class="btn btn-primary btn-sm" onclick="generateDynamicCase()">
                🎲 Generar Nuevo Caso Práctico Aleatorio
              </button>
            </div>
          </div>

          <div style="background:var(--bg-elevated); border-left:4px solid #8b5cf6; padding:16px 20px; border-radius:8px; font-size:1.05rem; font-weight:700; margin-bottom:14px;">
            📋 PLANTEAMIENTO DEL CASO:<br/>
            <span style="font-weight:500; color:var(--text-main);">${escapeHtml(currentDynamicCase.scenario)}</span>
          </div>

          ${renderSiglasHelperHtml(`${currentDynamicCase.scenario} ${currentDynamicCase.q1.label} ${currentDynamicCase.q2.label} ${currentDynamicCase.q3.label} ${(currentDynamicCase.q1.options||[]).map(o => o.text||o).join(' ')} ${(currentDynamicCase.q2.options||[]).map(o => o.text||o).join(' ')} ${(currentDynamicCase.q3.options||[]).map(o => o.text||o).join(' ')}`, '🔤 ¿Hay una sigla que no conoces en este caso práctico? Toca aquí')}

          ${['q1', 'q2', 'q3'].map(subKey => {
            const sq = currentDynamicCase[subKey];
            const uAns = currentDynamicCase.userAnswers[subKey] || null;
            const isOk = uAns === sq.correct;
            const getOptText = o => (typeof o === 'string' ? o : (o && o.text) || '');
            const getOptWhy = o => (typeof o === 'string' ? '' : (o && o.why) || '');
            const chosenObj = uAns ? sq.options.find(o => getOptText(o) === uAns) : null;
            const correctObj = sq.options.find(o => getOptText(o) === sq.correct) || null;
            const chosenWhy = chosenObj ? getOptWhy(chosenObj) : '';
            const correctWhy = correctObj ? getOptWhy(correctObj) : '';

            return `
              <div style="margin-bottom:22px; padding-bottom:18px; border-bottom:1px solid var(--border-color);">
                <div style="font-weight:700; font-size:0.98rem; margin-bottom:10px; color:var(--primary);">
                  ${escapeHtml(sq.label)}
                </div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:10px;">
                  ${sq.options.map((optItem, optIdx) => {
                    const optText = getOptText(optItem);
                    const optWhy = getOptWhy(optItem);
                    let cls = 'option-btn';
                    let badgeMsg = '';
                    const optL = labLetters[optIdx] || String(optIdx + 1);
                    if (uAns) {
                      if (optText === sq.correct) {
                        cls += ' correct';
                        badgeMsg = `
                          <div class="option-inline-feedback feedback-correct" style="margin-top:8px;">
                            <strong>${uAns === optText ? '🎉 ¡ACERTASTE! · ¿Por qué SÍ es correcta?' : '✅ ESTA ES LA CORRECTA · ¿Por qué SÍ aplica?'}</strong><br/>
                            ${escapeHtml(optWhy || sq.explain)}
                          </div>
                        `;
                      } else if (optText === uAns && !isOk) {
                        cls += ' wrong';
                        badgeMsg = `
                          <div class="option-inline-feedback feedback-user-wrong" style="margin-top:8px;">
                            <strong>❌ TU ELECCIÓN (INCORRECTA) · ¿Por qué NO es esta?</strong><br/>
                            ${escapeHtml(optWhy || 'No cumple los requisitos de este caso según la Ley N° 32069.')}
                          </div>
                        `;
                      } else {
                        badgeMsg = `
                          <div class="option-inline-feedback feedback-other-wrong" style="margin-top:8px;">
                            <strong>🚫 ¿Por qué NO es esta?:</strong> ${escapeHtml(optWhy || 'Se descarta frente a la regla legal aplicable.')}
                          </div>
                        `;
                      }
                    }
                    return `
                      <button class="${cls}" style="padding:12px 14px; font-size:0.88rem; flex-direction:column; align-items:stretch;" onclick="answerDynamicSubQ('${subKey}', ${optIdx})">
                        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; width:100%;">
                          <span class="option-letter">${optL}</span>
                          <span style="flex:1; font-weight:600;">${escapeHtml(optText)}</span>
                          ${uAns && optText === sq.correct ? '<span>✅</span>' : ''}
                          ${uAns && optText === uAns && !isOk ? '<span>❌</span>' : ''}
                        </div>
                        ${badgeMsg}
                      </button>
                    `;
                  }).join('')}
                </div>
                ${uAns ? `
                  <div class="option-inline-feedback ${isOk ? 'feedback-correct' : 'feedback-user-wrong'}" style="margin-top:12px; padding:14px 16px;">
                    ${isOk ? `
                      <div style="font-weight:800; margin-bottom:6px;">🎉 ¡ACERTASTE AL INSTANTE! («${escapeHtml(sq.correct)}»)</div>
                      <div style="margin-bottom:4px;"><strong>🗣️ En sencillo, ¿por qué esta es la correcta?:</strong> ${escapeHtml(correctWhy || sq.explain)}</div>
                      <div style="font-size:0.84rem; opacity:0.95;"><strong>📚 Base legal del caso:</strong> ${escapeHtml(sq.explain)}</div>
                    ` : `
                      <div style="font-weight:800; margin-bottom:6px;">❌ TE EQUIVOCASTE: Marcaste «${escapeHtml(uAns)}», pero la correcta es «${escapeHtml(sq.correct)}»</div>
                      ${chosenWhy ? `<div style="margin-bottom:6px;"><strong>🔴 ¿Por qué NO era «${escapeHtml(uAns)}»?:</strong> ${escapeHtml(chosenWhy)}</div>` : ''}
                      <div style="margin-bottom:6px;"><strong>🟢 ¿Por qué SÍ es «${escapeHtml(sq.correct)}»?:</strong> ${escapeHtml(correctWhy || sq.explain)}</div>
                      <div style="font-size:0.84rem; opacity:0.95;"><strong>📌 Tenlo en cuenta para la próxima vez:</strong> ${escapeHtml(sq.explain)}</div>
                    `}
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}

          <div style="display:flex; justify-content:flex-end;">
            <button class="btn btn-primary" onclick="generateDynamicCase()">
              🎲 Siguiente Caso Práctico Dinámico →
            </button>
          </div>
        </div>
      `;
    } else if (topesActiveTab === 'TRAPS') {
      const trapData = getTrapCurrentItem();
      const tItem = trapData.item;
      const tSel = topesTrapState.selected;
      const tOk = tSel === tItem.isTrue;

      tabBodyHtml = `
        <div class="question-box" style="border-top:5px solid #ef4444;">
          <div class="question-meta-bar">
            <div>
              <span class="pill-tag" style="background:rgba(239,68,68,0.2); color:#f87171;">
                🕵️ CAZA-TRAMPAS LEY 32069 vs. LEY 30225 · RETO ${trapData.pos + 1} DE ${trapData.total}
              </span>
              <span class="pill-tag gold" style="margin-left:6px;">${escapeHtml(tItem.topic)}</span>
            </div>
            <div style="font-weight:800; color:#f59e0b;">🔥 Racha sin caer en trampas: ${topesTrapState.streak}</div>
          </div>

          <div style="background:var(--bg-elevated); padding:20px; border-radius:10px; border-left:4px solid #f59e0b; font-size:1.12rem; font-weight:700; margin-bottom:14px;">
            🔍 Analiza esta afirmación de examen:<br/>
            <span style="color:var(--text-main); font-weight:600;">${escapeHtml(tItem.statement)}</span>
          </div>

          ${renderSiglasHelperHtml(`${tItem.topic} ${tItem.statement} ${tItem.why || ''}`, '🔤 ¿No conoces una sigla de esta afirmación? Toca aquí')}

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px;">
            <button class="option-btn ${tSel !== null ? (tItem.isTrue ? 'correct' : (tSel === true ? 'wrong' : '')) : ''}" style="justify-content:center; font-size:1rem; font-weight:800; padding:16px;" onclick="answerTopesTrap(true)">
              ✅ VERDADERO (Es correcto según Ley 32069)
            </button>
            <button class="option-btn ${tSel !== null ? (!tItem.isTrue ? 'correct' : (tSel === false ? 'wrong' : '')) : ''}" style="justify-content:center; font-size:1rem; font-weight:800; padding:16px;" onclick="answerTopesTrap(false)">
              🚨 ¡ES UNA TRAMPA! (Falso / Ley derogada)
            </button>
          </div>

          ${tSel !== null ? `
            <div class="option-inline-feedback ${tOk ? 'feedback-correct' : 'feedback-user-wrong'}" style="margin-top:18px; padding:16px; font-size:0.95rem;">
              <div style="font-weight:800; font-size:1.05rem; margin-bottom:6px;">
                ${tOk ? '🎉 ¡EXCELENTE! No caíste en la trampa.' : `❌ CAÍSTE EN LA TRAMPA (Elegiste «${tSel ? 'VERDADERO' : 'ES UNA TRAMPA'}», pero era «${tItem.isTrue ? 'VERDADERO' : 'UNA TRAMPA'}»)`}
              </div>
              <div><strong>📌 Tenlo en cuenta para la próxima vez:</strong> ${escapeHtml(tItem.why)}</div>
              <div style="margin-top:12px; display:flex; justify-content:flex-end;">
                <button class="btn btn-primary" onclick="nextTopesTrap()">Siguiente Afirmación Caza-Trampas →</button>
              </div>
            </div>
          ` : ''}
        </div>
      `;
    } else if (topesActiveTab === 'TREES') {
      const curTree = TOPES_DECISION_TREES.find(t => t.id === activeTreeId) || TOPES_DECISION_TREES[0];

      tabBodyHtml = `
        <div class="question-box" style="border-top:5px solid #10b981;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
            <div>
              <span class="pill-tag green">🌳 ÁRBOLES DE DECISIÓN PASO A PASO</span>
              <h3 style="margin-top:6px; font-size:1.15rem;">Selecciona la situación del expediente para ver la ruta legal paso a paso</h3>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              ${TOPES_DECISION_TREES.map(t => `
                <button class="btn ${t.id === curTree.id ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="selectDecisionTree('${t.id}')">
                  ${escapeHtml(t.title.split(':')[0])}
                </button>
              `).join('')}
            </div>
          </div>

          <div style="background:var(--bg-elevated); padding:16px; border-radius:10px; border-left:4px solid #10b981; margin-bottom:14px;">
            <div style="font-size:1.08rem; font-weight:800; color:var(--text-main);">${escapeHtml(curTree.title)}</div>
            <div style="font-size:0.86rem; color:var(--text-secondary);">${escapeHtml(curTree.subtitle)}</div>
          </div>

          ${renderSiglasHelperHtml(`${curTree.title} ${curTree.subtitle} ${curTree.steps.map(s => `${s.question} ${s.yes} ${s.no}`).join(' ')}`, '🔤 Siglas utilizadas en este Árbol de Decisión')}

          <div style="display:flex; flex-direction:column; gap:14px;">
            ${curTree.steps.map((st, idx) => `
              <div style="background:var(--bg-elevated); border:1px solid var(--border-color); border-radius:12px; padding:16px;">
                <div style="display:flex; align-items:center; gap:10px; margin-bottom:8px;">
                  <span class="pill-tag" style="background:rgba(56,189,248,0.2); color:#38bdf8; font-weight:800;">${escapeHtml(st.step)}</span>
                  <span style="font-weight:800; font-size:0.98rem;">${escapeHtml(st.question)}</span>
                </div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:12px; margin-top:10px;">
                  <div style="background:rgba(16,185,129,0.12); border:1px solid rgba(16,185,129,0.35); border-radius:8px; padding:12px; font-size:0.86rem;">
                    <div style="font-weight:800; color:#34d399; margin-bottom:4px;">👉 RUTA PRINCIPAL / SÍ:</div>
                    <div>${escapeHtml(st.yes)}</div>
                  </div>
                  <div style="background:rgba(245,158,11,0.12); border:1px solid rgba(245,158,11,0.35); border-radius:8px; padding:12px; font-size:0.86rem;">
                    <div style="font-weight:800; color:#fbbf24; margin-bottom:4px;">⚠️ EXCEPCIÓN / REGLA CLAVE:</div>
                    <div>${escapeHtml(st.no)}</div>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    } else if (topesActiveTab === 'POCKET') {
      const wrongList = (window.OECE_QUESTIONS || []).filter(q => state.answered[q.id] && !state.answered[q.id].isCorrect);

      tabBodyHtml = `
        <div class="question-box" style="border-top:5px solid #38bdf8;">
          <div class="no-print" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:18px;">
            <div>
              <span class="pill-tag" style="background:rgba(56,189,248,0.2); color:#38bdf8;">📄 HOJA DE REPASO DE BOLSILLO (1 PÁGINA PDF)</span>
              <h3 style="margin-top:6px; font-size:1.15rem;">Resumen de Bolsillo + Tus Errores Personales Corregidos</h3>
            </div>
            <button class="btn btn-primary" onclick="window.print()">
              🖨️ Imprimir / Guardar en PDF (1 Hoja)
            </button>
          </div>

          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:14px; margin-bottom:18px;">
            <div style="background:var(--bg-elevated); padding:14px; border-radius:10px; border-left:4px solid #38bdf8; font-size:0.84rem;">
              <h4 style="color:#38bdf8; margin-bottom:8px;">💰 1. Topes en UIT y Soles (1 UIT = S/ 5,350)</h4>
              <div>• <strong>≤ 8 UIT (S/ 42,800):</strong> Contrato Menor (SÍ RNP, PLADICOP y Art. 30; sin garantía).</div>
              <div>• <strong>≤ 50 UIT (S/ 267,500):</strong> Apelación resuelve Entidad Contratante (AGA).</div>
              <div>• <strong>> 50 UIT (> S/ 267,500):</strong> Apelación resuelve Tribunal (TCP del OECE).</div>
              <div>• <strong>&lt; S/ 485,000 / ≥ S/ 485,000:</strong> Menor a S/ 485k = LP/CP Abreviado | ≥ S/ 485k = LP/CP Ordinario (Art. 14).</div>
              <div>• <strong>Retención 10% (Art. 114):</strong> Bienes y Servicios (B/S) ≤ S/ 480k | Obras ≤ S/ 5M | MYPE sin tope.</div>
            </div>

            <div style="background:var(--bg-elevated); padding:14px; border-radius:10px; border-left:4px solid #34d399; font-size:0.84rem;">
              <h4 style="color:#34d399; margin-bottom:8px;">📊 2. Porcentajes Fijos (Ley N° 32069)</h4>
              <div>• <strong>0.5% / 3% (Art. 73.2):</strong> Garantía Apelación MYPE (0.5%, máx 25 UIT) vs. General (3%, máx 300 UIT).</div>
              <div>• <strong>10%:</strong> Garantía Fiel Cumplimiento y Tope de Penalidades por mora/otras.</div>
              <div>• <strong>≤ 15% / >15%–30% (Art. 64):</strong> Adicional Obra: ≤15% aprueba AGA; >15%–30% Titular (sin CGR).</div>
              <div>• <strong>25%:</strong> Tope de adicionales/reducciones en Bienes, Servicios y Consultoría.</div>
              <div>• <strong>> 30%–50% / > 50% (Art. 64):</strong> >30%–50% Obra exige CGR previa; >50% prohibido.</div>
            </div>

            <div style="background:var(--bg-elevated); padding:14px; border-radius:10px; border-left:4px solid #fbbf24; font-size:0.84rem;">
              <h4 style="color:#fbbf24; margin-bottom:8px;">⏱️ 3. Plazos Clave y Puntajes SICAN</h4>
              <div>• <strong>2 + 2 días háb. (Art. 78.4):</strong> Subsanar ofertas en PLADICOP (+2d de prórroga a pedido).</div>
              <div>• <strong>5 días / 8 días háb.:</strong> Apelar Abreviadas (5d) vs. LP/CP Ordinarios (8d).</div>
              <div>• <strong>15 días háb. / 30 días háb.:</strong> Pago valorización (15d) · Silencio fin obra (30d).</div>
              <div>• <strong>20 días / 40 días háb.:</strong> Regularizar Emergencia (20d ordinaria / 40d masiva).</div>
              <div>• <strong>JPRD (≥ 240d cal.):</strong> Recomendación 7d hábiles · Decisión 7d y 10d calendario.</div>
              <div>• <strong>30 / 43 / 58 pts (72 preg.):</strong> Básico (30) · Intermedio (43) · Avanzado (58).</div>
            </div>

            <div style="background:var(--bg-elevated); padding:14px; border-radius:10px; border-left:4px solid #8b5cf6; font-size:0.82rem;">
              <h4 style="color:#a78bfa; margin-bottom:8px;">🔤 4. Diccionario Exprés de Siglas Clave</h4>
              <div>• <strong>OECE:</strong> Org. Especializado Contrataciones Públicas (antes OSCE).</div>
              <div>• <strong>AGA:</strong> Autoridad de la Gestión Administrativa (Gerente Gral./Admin.).</div>
              <div>• <strong>DEC:</strong> Dependencia Encargada de Contrataciones (antes OEC/Logística).</div>
              <div>• <strong>TCP / CGR:</strong> Tribunal de Contrataciones Públicas / Contraloría General.</div>
              <div>• <strong>JPRD / PAS:</strong> Junta Prevención y Resol. Disputas / Proc. Sancionador.</div>
              <div>• <strong>PLADICOP / RNP / MDA:</strong> Plataforma Digital Única / Reg. Proveedores / Mod. Diferenciada.</div>
              <div>• <strong>MYPE / RMV / B/S:</strong> Micro y Pequeña Empresa / Sueldo Mínimo / Bienes y Servicios.</div>
            </div>
          </div>

          <div style="background:var(--bg-elevated); padding:16px; border-radius:10px; border:1px solid var(--border-color);">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
              <h4 style="color:#f87171; margin:0;">
                📌 Mis Errores Personales Corregidos — «Lo que debo tener en cuenta el día del examen» (${wrongList.length})
              </h4>
              ${wrongList.length > 0 ? `
                <button class="btn btn-primary btn-sm no-print" onclick="switchView('simulator'); startExam(Math.min(30, ${wrongList.length}), Math.max(10, Math.ceil(${wrongList.length} * 1.5)), 'MISTAKES_ONLY', '🔁 Simulacro Anti-Errores (Solo Falladas)')">
                  🔁 Practicar estos ${wrongList.length} errores en Simulacro →
                </button>
              ` : ''}
            </div>
            ${wrongList.length === 0 ? `
              <p style="font-size:0.85rem; color:var(--text-secondary);">¡Aún no tienes preguntas falladas registradas o ya corregiste todas! A medida que practiques, cualquier error aparecerá resumido aquí con su respuesta correcta.</p>
            ` : `
              <div style="display:flex; flex-direction:column; gap:8px;">
                ${wrongList.slice(0, 15).map(wq => {
                  const uSel = state.answered[wq.id].selected;
                  const uOpt = (wq.options || []).find(o => o.letter === uSel);
                  const cOpt = (wq.options || []).find(o => o.letter === wq.correct);
                  return `
                    <div style="padding:10px 12px; background:var(--bg-surface); border-left:4px solid #10b981; border-radius:6px; font-size:0.82rem;">
                      <div><strong>Pregunta #${wq.id} (${escapeHtml(wq.concept)}):</strong> ${escapeHtml(wq.question)}</div>
                      ${uOpt ? `
                        <div style="color:#f87171; margin-top:4px;">
                          ❌ <strong>Lo que marcaste (${uSel}):</strong> «${escapeHtml(uOpt.text)}» — ${escapeHtml(getSimpleOptionWhy(wq, uOpt))}
                        </div>
                      ` : ''}
                      <div style="color:#34d399; margin-top:4px;">
                        ✅ <strong>Respuesta Correcta (${wq.correct}):</strong> «${escapeHtml(cOpt ? cOpt.text : '')}» — <em>${escapeHtml(cOpt ? getSimpleOptionWhy(wq, cOpt) : (wq.examTip || ''))}</em>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            `}
          </div>
        </div>
      `;
    } else if (topesActiveTab === 'DAYS') {
      const daysData = getDaysCurrentItem();
      const dgItem = daysData.item;
      const dgSel = daysGameState.selected;
      const dgOk = dgSel === dgItem.correct;
      tabBodyHtml = `
        <div class="question-box" style="border-top:5px solid #3b82f6;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
            <div>
              <span class="pill-tag" style="background:rgba(59,130,246,0.2); color:#60a5fa;">📅 ENTRENADOR VISUAL: HÁBILES VS. CALENDARIO</span>
              <h3 style="margin-top:6px;">No caigas en la trampa #1 del examen: ¿Se cuenta en Días Hábiles o Días Calendario?</h3>
            </div>
            <div style="font-weight:800; color:#fbbf24;">🔥 Racha: ${daysGameState.streak} · 🏆 Récord: ${daysGameState.best}</div>
          </div>

          <div style="background:var(--bg-elevated); border:2px solid var(--primary); border-radius:12px; padding:18px; margin-bottom:22px;">
            <div style="font-size:0.8rem; color:var(--text-muted); font-weight:700; margin-bottom:6px;">
              RETO RÁPIDO ALEATORIO (${daysData.pos + 1} de ${daysData.total}) · Plazo: <strong style="color:#fbbf24;">${escapeHtml(dgItem.num)}</strong>
            </div>
            <div style="font-size:1.05rem; font-weight:800; margin-bottom:14px;">${escapeHtml(dgItem.prompt)}</div>
            ${renderSiglasHelperHtml(`${dgItem.prompt} ${dgItem.why || ''} PLADICOP JPRD PAS TCP LP CP SIE`, '🔤 Significado de siglas en estos plazos')}
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
              <button class="btn ${dgSel ? (dgItem.correct === 'HABILES' ? 'btn-success' : (dgSel === 'HABILES' ? 'btn-danger' : 'btn-outline')) : 'btn-primary'}" style="padding:14px; font-size:0.95rem; font-weight:800;" onclick="answerDaysGame('HABILES')">
                💼 DÍAS HÁBILES (${dgItem.num})
              </button>
              <button class="btn ${dgSel ? (dgItem.correct === 'CALENDARIO' ? 'btn-success' : (dgSel === 'CALENDARIO' ? 'btn-danger' : 'btn-outline')) : 'btn-gold'}" style="padding:14px; font-size:0.95rem; font-weight:800;" onclick="answerDaysGame('CALENDARIO')">
                🗓️ DÍAS CALENDARIO (${dgItem.num})
              </button>
            </div>
            ${dgSel ? `
              <div style="margin-top:14px; padding:12px; border-radius:8px; background:${dgOk ? 'rgba(16,185,129,0.14)' : 'rgba(239,68,68,0.14)'}; border-left:4px solid ${dgOk ? '#10b981' : '#ef4444'};">
                <div style="font-weight:800; color:${dgOk ? '#34d399' : '#f87171'}; margin-bottom:4px;">
                  ${dgOk ? '✅ ¡Correcto!' : `❌ Cuidado con la trampa: La respuesta correcta es DÍAS ${dgItem.correct}`}
                </div>
                <div style="font-size:0.86rem; color:var(--text-secondary);">${escapeHtml(dgItem.why)}</div>
                <button class="btn btn-primary btn-sm" style="margin-top:10px;" onclick="nextDaysGame()">Siguiente Plazo →</button>
              </div>
            ` : ''}
          </div>

          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(300px, 1fr)); gap:16px;">
            <div style="background:var(--bg-elevated); border:1px solid rgba(59,130,246,0.4); border-top:4px solid #3b82f6; border-radius:12px; padding:16px;">
              <h4 style="color:#60a5fa; margin-bottom:10px;">💼 SIEMPRE EN DÍAS HÁBILES (Sin sábados, domingos ni feriados)</h4>
              <ul style="font-size:0.85rem; line-height:1.6; padding-left:18px; color:var(--text-secondary);">
                <li><strong>2 días hábiles (+2 de prórroga):</strong> Subsanación de ofertas en PLADICOP (Art. 78.4 D.S. 009-2025-EF).</li>
                <li><strong>5 y 3 días hábiles:</strong> Consultas técnicas en difusión del requerimiento (5d) y absolución (3d).</li>
                <li><strong>5 días hábiles:</strong> Apelar Modalidades Abreviadas (LP/CP Abreviada) y 1ra reunión de JPRD.</li>
                <li><strong>7 días hábiles:</strong> Pronunciamiento de la Entidad sobre una <em>Recomendación</em> de la JPRD.</li>
                <li><strong>8 días hábiles:</strong> Apelar Licitación Pública y Concurso Público ordinarios.</li>
                <li><strong>10 días hábiles:</strong> Descargos del proveedor en el PAS ante el TCP.</li>
                <li><strong>15 días hábiles:</strong> Plazo máximo para pagar una valorización tras su conformidad.</li>
                <li><strong>20 / 40 días hábiles:</strong> Regularizar contratación de emergencia (20d ordinaria / 40d masiva).</li>
                <li><strong>30 días hábiles:</strong> Silencio en culminación de obra (se presume conformidad) y suspensión JPRD por impago.</li>
              </ul>
            </div>

            <div style="background:var(--bg-elevated); border:1px solid rgba(245,158,11,0.4); border-top:4px solid #f59e0b; border-radius:12px; padding:16px;">
              <h4 style="color:#fbbf24; margin-bottom:10px;">🗓️ SIEMPRE EN DÍAS CALENDARIO (Todos los días corridos)</h4>
              <ul style="font-size:0.85rem; line-height:1.6; padding-left:18px; color:var(--text-secondary);">
                <li><strong>7 días calendario:</strong> Plazo para que una <em>Decisión</em> de la JPRD quede firme y obligatoria si no se objeta.</li>
                <li><strong>10 días calendario:</strong> Plazo de la Entidad para iniciar la implementación de una <em>Decisión</em> firme de la JPRD.</li>
                <li><strong>Cada 30 días:</strong> Frecuencia máxima de supervisión periódica durante la ejecución contractual.</li>
                <li><strong>>= 240 días calendario:</strong> Duración mínima del contrato para obligatoriedad de la JPRD.</li>
                <li><strong>Plazos de ejecución contractual:</strong> Los plazos de ejecución de contratos y cálculo de penalidad diaria por mora se computan en días calendario.</li>
              </ul>
            </div>
          </div>
        </div>
      `;
    } else if (topesActiveTab === 'ACTORS') {
      const actorsData = getActorsCurrentData();
      const agItem = actorsData.item;
      const actorBtns = actorsData.btns;
      const agSel = actorsGameState.selected;
      const agOk = agSel === agItem.correct;
      tabBodyHtml = `
        <div class="question-box" style="border-top:5px solid #10b981;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
            <div>
              <span class="pill-tag green">🏛️ SIMULADOR DE AUTORIDADES (ART. 25 Y 74 LEY N° 32069)</span>
              <h3 style="margin-top:6px;">¿Qué órgano o autoridad es competente para aprobar o resolver este acto? (Botones aleatorios)</h3>
            </div>
            <div style="font-weight:800; color:#34d399;">🔥 Racha: ${actorsGameState.streak} · 🏆 Récord: ${actorsGameState.best}</div>
          </div>

          <div style="background:var(--bg-elevated); border:2px solid #10b981; border-radius:12px; padding:18px; margin-bottom:22px;">
            <div style="font-size:0.8rem; color:var(--text-muted); font-weight:700; margin-bottom:6px;">
              CASO DE COMPETENCIA ALEATORIO (${actorsData.pos + 1} de ${actorsData.total}):
            </div>
            <div style="font-size:1.05rem; font-weight:800; margin-bottom:14px;">«${escapeHtml(agItem.task)}»</div>
            ${renderSiglasHelperHtml(`${agItem.task} ${actorBtns.map(b => `${b.code} ${b.label}`).join(' ')}`, '🔤 Significado de las siglas de estas autoridades (AGA, DEC, TCP, CGR...)')}
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:10px;">
              ${actorBtns.map(b => `
                <button class="btn ${agSel ? (agItem.correct === b.code ? 'btn-success' : (agSel === b.code ? 'btn-danger' : 'btn-outline')) : 'btn-outline'}" style="padding:12px; font-weight:700;" onclick="answerActorsGame('${b.code}')">
                  ${b.label}
                </button>
              `).join('')}
            </div>
            ${agSel ? `
              <div style="margin-top:14px; padding:12px; border-radius:8px; background:${agOk ? 'rgba(16,185,129,0.14)' : 'rgba(239,68,68,0.14)'}; border-left:4px solid ${agOk ? '#10b981' : '#ef4444'};">
                <div style="font-weight:800; color:${agOk ? '#34d399' : '#f87171'}; margin-bottom:4px;">
                  ${agOk ? '✅ ¡Exacto! Competencia correcta.' : `❌ Incorrecto: La autoridad competente es ${agItem.correct}`}
                </div>
                <div style="font-size:0.86rem; color:var(--text-secondary);">${escapeHtml(agItem.why)}</div>
                <button class="btn btn-primary btn-sm" style="margin-top:10px;" onclick="nextActorsGame()">Siguiente Trámite →</button>
              </div>
            ` : ''}
          </div>
        </div>
      `;
    } else if (topesActiveTab === 'EXPRESS5') {
      tabBodyHtml = `
        <div class="question-box" style="border-top:5px solid #ef4444;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
            <div>
              <span class="pill-tag" style="background:rgba(239,68,68,0.2); color:#f87171;">🚨 REPASO DE EMERGENCIA EN 5 MINUTOS (PUERTA DEL EXAMEN SICAN)</span>
              <h3 style="margin-top:6px;">Las 25 Reglas, Cifras y Palabras Clave que te dan el Aprobado Directo</h3>
            </div>
            <button class="btn btn-primary btn-sm" onclick="window.print()">🖨️ Imprimir / Guardar PDF</button>
          </div>

          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(290px, 1fr)); gap:14px;">
            <div style="background:var(--bg-elevated); padding:14px; border-radius:10px; border-left:4px solid #38bdf8; font-size:0.84rem; line-height:1.55;">
              <h4 style="color:#38bdf8; margin-bottom:8px;">💰 1. Topes en Soles y UIT (2026)</h4>
              <div>• <strong><= 8 UIT (S/ 42,800 en 2025 / S/ 44,000 en 2026):</strong> Contrato Menor (SÍ exige RNP, SÍ registra en PLADICOP, SÍ aplica Art. 30).</div>
              <div>• <strong>Mayor a 8 UIT y &lt; S/ 485,000:</strong> LP Abreviada (Bienes) / CP Abreviado (Servicios). Comparación de Precios: &gt; 8 UIT hasta S/ 100,000.</div>
              <div>• <strong>≥ S/ 485,000:</strong> Licitación Pública (Bienes) / Concurso Público (Servicios/Consultoría).</div>
              <div>• <strong><= 50 UIT vs. > 50 UIT (Art. 74):</strong> Apelación <= 50 UIT resuelve la Entidad (AGA); > 50 UIT resuelve el TCP.</div>
              <div>• <strong>Retención 10% Fiel Cumplimiento (Art. 114):</strong> Bienes/Servicios <= S/ 480,000 | Obras <= S/ 5,000,000 | <strong>MYPE: sin límite de monto</strong>.</div>
            </div>

            <div style="background:var(--bg-elevated); padding:14px; border-radius:10px; border-left:4px solid #34d399; font-size:0.84rem; line-height:1.55;">
              <h4 style="color:#34d399; margin-bottom:8px;">📊 2. Porcentajes y Segmentación (Ley 32069)</h4>
              <div>• <strong>0.5% MYPE vs. 3% General (Art. 73.2):</strong> Garantía por apelación = 3% (tope 300 UIT) general; <strong>0.5% (tope 25 UIT) para MYPE</strong>.</div>
              <div>• <strong>10%:</strong> Garantía de Fiel Cumplimiento, Tope de Penalidad por Mora y umbral de instalación para Pago Mixto (>10%).</div>
              <div>• <strong>> 30% en Persona Jurídica (Art. 30):</strong> Impedimento societario para autoridad o pariente hasta 2° grado.</div>
              <div>• <strong>Adicionales Obra (Art. 64 Ley 32069):</strong> ≤15% AGA | >15%–30% Titular (sin CGR) | >30%–50% Titular + Contraloría (CGR) | >50% <strong>PROHIBIDO</strong>.</div>
              <div>• <strong>Segmentación (Art. 125):</strong> Rutinarias/Operacionales (bajo riesgo = reducir costos y oportunidad) | Críticas/Estratégicas (alto riesgo = disminuir riesgos; desierto o <=3 postores bienes / <=2 servicios en últimos 2 años).</div>
            </div>

            <div style="background:var(--bg-elevated); padding:14px; border-radius:10px; border-left:4px solid #fbbf24; font-size:0.84rem; line-height:1.55;">
              <h4 style="color:#fbbf24; margin-bottom:8px;">⏱️ 3. Plazos Fijos Anti-Trampas</h4>
              <div>• <strong>2 + 2 días hábiles (Art. 78.4):</strong> Subsanar ofertas en PLADICOP (2d hábiles + 2d de prórroga; silencio aprueba prórroga).</div>
              <div>• <strong>5 y 3 días hábiles:</strong> Consultas en difusión del requerimiento (5d) y absolución (3d).</div>
              <div>• <strong>8 y 5 días hábiles:</strong> Apelar LP/CP (8d) vs. Modalidad Abreviada (5d).</div>
              <div>• <strong>15 y 30 días hábiles:</strong> Pago de valorización (15d háb.) y silencio en recepción de obra (30d háb. = conformidad).</div>
              <div>• <strong>JPRD (Directiva 002-2025):</strong> >= 240d cal. obligatoria | Recomendación = <strong>7d hábiles</strong> | Decisión = <strong>7d calendario</strong> firme y <strong>10d calendario</strong> implementar.</div>
              <div>• <strong>Emergencia y PAS:</strong> Regularizar emergencia = <strong>20d hábiles</strong> (<strong>40d hábiles</strong> masiva) | PAS: <strong>10d hábiles</strong> descargos y <strong>4 meses</strong> fase instructiva.</div>
            </div>

            <div style="background:var(--bg-elevated); padding:14px; border-radius:10px; border-left:4px solid #8b5cf6; font-size:0.82rem; line-height:1.5;">
              <h4 style="color:#a78bfa; margin-bottom:8px;">🔤 4. Glosario Exprés de Siglas Clave</h4>
              <div>• <strong>OECE:</strong> Org. Especializado Contrataciones Públicas (reemplazó a OSCE).</div>
              <div>• <strong>AGA:</strong> Autoridad de la Gestión Administrativa (Gerente Gral./Admin.).</div>
              <div>• <strong>DEC:</strong> Dependencia Encargada de Contrataciones (antes OEC / Logística).</div>
              <div>• <strong>TCP / CGR:</strong> Tribunal Contrataciones Públicas / Contraloría General.</div>
              <div>• <strong>JPRD / PAS:</strong> Junta Prevención Disputas / Proc. Admin. Sancionador.</div>
              <div>• <strong>PLADICOP / RNP / MDA:</strong> Plataforma Digital / Reg. Proveedores / Mod. Diferenciada.</div>
              <div>• <strong>LP / CP / SIE:</strong> Licitación Pública / Concurso Público / Subasta Inversa.</div>
              <div>• <strong>MYPE / RMV / B/S:</strong> Micro-Pequeña Empresa / Sueldo Mínimo / Bienes y Servicios.</div>
            </div>
          </div>
        </div>
      `;
    }

    container.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">🎯 Simulador Didáctico de Topes, Plazos y Casuísticas OECE</h2>
          <p style="font-size:0.88rem; color:var(--text-secondary)">Aprende visualmente los topes de la Ley N° 32069 con el Termómetro en Vivo, entrena reflejos con el Reto Relámpago, repasa las 4 Escaleras de Memoria o resuelve casos de 3 pasos.</p>
        </div>
        <div style="display:flex; gap:10px; flex-wrap:wrap;">
          <button class="btn btn-primary" style="background:#f59e0b; color:#0f172a; font-weight:800;" onclick="setTopesTab('MONTOS_SIM')">
            💰 Montos (Bienes, Serv. y Obras)
          </button>
          <button class="btn btn-primary" style="background:#ec4899; font-weight:800;" onclick="setTopesTab('DOCS_PAY')">
            📄 Documentos y Pagos
          </button>
          <button class="btn btn-primary" style="background:#06b6d4; color:#0f172a; font-weight:800;" onclick="setTopesTab('TIMELINE_DAYS')">
            🗓️ Secuencia y Fechas
          </button>
          <button class="btn btn-primary" style="background:#ef4444" onclick="setTopesTab('EXPRESS5')">
            🚨 Repaso 5 Min Pre-Examen
          </button>
          <button class="btn btn-outline" onclick="setTopesTab('POCKET')">
            🖨️ Resumen PDF
          </button>
          <button class="btn btn-primary" style="background:#10b981" onclick="practiceTopesBank()">
            🧠 Practicar las ${topesPoolCount} Preguntas de Topes →
          </button>
        </div>
      </div>

      <div class="topes-subtabs">
        <button class="topes-tab-btn ${topesActiveTab === 'SLIDER' ? 'active' : ''}" onclick="setTopesTab('SLIDER')">
          🎚️ 1. Regla Visual y Termómetro
        </button>
        <button class="topes-tab-btn ${topesActiveTab === 'MONTOS_SIM' ? 'active' : ''}" onclick="setTopesTab('MONTOS_SIM')">
          💰 2. Simulacro Montos (B/S y Obras)
        </button>
        <button class="topes-tab-btn ${topesActiveTab === 'DOCS_PAY' ? 'active' : ''}" onclick="setTopesTab('DOCS_PAY')">
          📄 3. Documentos y Pagos
        </button>
        <button class="topes-tab-btn ${topesActiveTab === 'TIMELINE_DAYS' ? 'active' : ''}" onclick="setTopesTab('TIMELINE_DAYS')">
          🗓️ 4. Secuencia y Fechas Hábiles
        </button>
        <button class="topes-tab-btn ${topesActiveTab === 'GAME' ? 'active' : ''}" onclick="setTopesTab('GAME')">
          🎮 5. Juego Relámpago
        </button>
        <button class="topes-tab-btn ${topesActiveTab === 'LADDERS' ? 'active' : ''}" onclick="setTopesTab('LADDERS')">
          🗺️ 6. Las 4 Escaleras Visuales
        </button>
        <button class="topes-tab-btn ${topesActiveTab === 'LAB' ? 'active' : ''}" onclick="setTopesTab('LAB')">
          🧪 7. Laboratorio (3 Pasos)
        </button>
        <button class="topes-tab-btn ${topesActiveTab === 'TRAPS' ? 'active' : ''}" onclick="setTopesTab('TRAPS')">
          🕵️ 8. Caza-Trampas
        </button>
        <button class="topes-tab-btn ${topesActiveTab === 'TREES' ? 'active' : ''}" onclick="setTopesTab('TREES')">
          🌳 9. Árboles de Decisión
        </button>
        <button class="topes-tab-btn ${topesActiveTab === 'POCKET' ? 'active' : ''}" onclick="setTopesTab('POCKET')">
          📄 10. Resumen PDF de Bolsillo
        </button>
        <button class="topes-tab-btn ${topesActiveTab === 'DAYS' ? 'active' : ''}" onclick="setTopesTab('DAYS')">
          📅 11. ¿Hábiles o Calendario?
        </button>
        <button class="topes-tab-btn ${topesActiveTab === 'ACTORS' ? 'active' : ''}" onclick="setTopesTab('ACTORS')">
          🏛️ 12. ¿Quién Aprueba Qué?
        </button>
        <button class="topes-tab-btn ${topesActiveTab === 'EXPRESS5' ? 'active' : ''}" onclick="setTopesTab('EXPRESS5')">
          🚨 13. Repaso 5 Minutos
        </button>
      </div>

      ${tabBodyHtml}
    `;
  }

  window.practiceTopesBank = function () {
    state.trainerFilter.module = 'TOPES_CASUISTICA';
    state.trainerFilter.status = 'ALL';
    state.trainerFilter.search = '';
    state.trainerFilter.currentIndex = 0;
    saveState();
    switchView('trainer');
  };

  window.startDailyChallenge = function () {
    switchView('simulator');
    startExam(10, 15, 'WEB_FIJAS', '⚡ Reto Diario: 10 Fijas de Examen y Casuística');
  };

  // 8. CALCULADORA LEY 32069, EVALUADOR SICAN, COMPARADOR ANTI-TRAMPAS Y ARTÍCULOS CLAVE
  function renderTools() {
    const container = document.getElementById('toolsContent');
    if (!container) return;

    const comparativo = window.OECE_COMPARATIVO || [];
    const articles = window.OECE_ARTICLES || [];

    container.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">🧮 Calculadora Interactiva Ley N° 32069, Evaluador SICAN y Cuadro Anti-Trampas</h2>
          <p style="font-size:0.88rem; color:var(--text-secondary)">Calcula en tiempo real qué procedimiento, plazos de apelación, garantías y límites de adicionales corresponden según el monto, y revisa las diferencias entre la Ley 30225 y la Ley 32069.</p>
        </div>
      </div>

      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(380px, 1fr)); gap:20px; margin-bottom:28px;">
        <!-- CALCULADORA DE PROCEDIMIENTOS, PLAZOS Y GARANTÍAS -->
        <div class="question-box" style="margin-bottom:0;">
          <h3 style="margin-bottom:12px; color:var(--primary);">🧮 1. Calculadora de Procedimientos, Topes y Garantías</h3>
          <div style="display:flex; flex-direction:column; gap:12px;">
            <div>
              <label style="font-size:0.82rem; font-weight:700;">Objeto de la Contratación:</label>
              <select id="calcObjeto" class="control-select" style="width:100%; margin-top:4px;" onchange="runLiveCalculator()">
                <option value="BIENES">Bienes (Adquisición / Suministro)</option>
                <option value="SERVICIOS">Servicios en General</option>
                <option value="CONSULTORIA">Consultoría de Obra (Expediente / Supervisión)</option>
                <option value="OBRA">Ejecución de Obra Pública</option>
              </select>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
              <div>
                <label style="font-size:0.82rem; font-weight:700;">Cuantía / Monto (S/):</label>
                <input type="number" id="calcMonto" class="control-input" style="width:100%; margin-top:4px;" value="350000" min="1000" step="5000" oninput="runLiveCalculator()" />
              </div>
              <div>
                <label style="font-size:0.82rem; font-weight:700;">Duración del Contrato (días):</label>
                <input type="number" id="calcDias" class="control-input" style="width:100%; margin-top:4px;" value="260" min="1" step="10" oninput="runLiveCalculator()" />
              </div>
            </div>
            <div id="calcOutputBox" style="background:var(--bg-elevated); border:1px solid var(--border-color); border-radius:10px; padding:16px; font-size:0.88rem;"></div>
          </div>
        </div>

        <!-- EVALUADOR DE PUNTAJE Y NIVEL SICAN - OECE -->
        <div class="question-box" style="margin-bottom:0;">
          <h3 style="margin-bottom:12px; color:var(--accent);">🏆 2. Evaluador Oficial de Nivel SICAN-OECE (Sobre 72 Preguntas)</h3>
          <div style="display:flex; flex-direction:column; gap:12px;">
            <div>
              <label style="font-size:0.82rem; font-weight:700;">Puntaje obtenido o proyectado en el Examen SICAN (0 a 72 puntos):</label>
              <input type="number" id="sicanPts" class="control-input" style="width:100%; margin-top:4px;" value="50" min="0" max="72" oninput="runSicanEvaluator()" />
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
              <div>
                <label style="font-size:0.82rem; font-weight:700;">Experiencia General (años):</label>
                <input type="number" id="sicanExpGen" class="control-input" style="width:100%; margin-top:4px;" value="6" min="0" max="40" oninput="runSicanEvaluator()" />
              </div>
              <div>
                <label style="font-size:0.82rem; font-weight:700;">Exp. en Contrataciones (años):</label>
                <input type="number" id="sicanExpEsp" class="control-input" style="width:100%; margin-top:4px;" value="3" min="0" max="40" oninput="runSicanEvaluator()" />
              </div>
            </div>
            <div id="sicanOutputBox" style="background:var(--bg-elevated); border:1px solid var(--border-color); border-radius:10px; padding:16px; font-size:0.88rem;"></div>
          </div>
        </div>

        <!-- CALCULADORA DE PENALIDAD DIARIA POR MORA (FACTOR F Y TOPE 10%) -->
        <div class="question-box" style="margin-bottom:0; border-top:4px solid #ef4444;">
          <h3 style="margin-bottom:12px; color:#f87171;">⏱️ 3. Calculadora de Penalidad Diaria por Mora (Factor F y Tope 10%)</h3>
          <div style="display:flex; flex-direction:column; gap:12px;">
            <div>
              <label style="font-size:0.82rem; font-weight:700;">Objeto del Contrato:</label>
              <select id="moraObjeto" class="control-select" style="width:100%; margin-top:4px;" onchange="runMoraCalculator()">
                <option value="BS">Bienes, Servicios o Consultoría de Obra</option>
                <option value="OBRA">Ejecución de Obra Pública</option>
              </select>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px;">
              <div>
                <label style="font-size:0.78rem; font-weight:700;">Monto Vigente (S/):</label>
                <input type="number" id="moraMonto" class="control-input" style="width:100%; margin-top:4px;" value="200000" min="1000" step="5000" oninput="runMoraCalculator()" />
              </div>
              <div>
                <label style="font-size:0.78rem; font-weight:700;">Plazo Contrato (días):</label>
                <input type="number" id="moraPlazo" class="control-input" style="width:100%; margin-top:4px;" value="50" min="1" step="5" oninput="runMoraCalculator()" />
              </div>
              <div>
                <label style="font-size:0.78rem; font-weight:700;">Días de Atraso:</label>
                <input type="number" id="moraAtraso" class="control-input" style="width:100%; margin-top:4px;" value="8" min="1" step="1" oninput="runMoraCalculator()" />
              </div>
            </div>
            <div id="moraOutputBox" style="background:var(--bg-elevated); border:1px solid var(--border-color); border-radius:10px; padding:16px; font-size:0.88rem;"></div>
          </div>
        </div>
      </div>

      <!-- CUADRO COMPARATIVO LEY 30225 VS LEY 32069 -->
      <div class="section-header">
        <div>
          <h3 class="section-title">⚖️ 3. Cuadro Comparativo Anti-Trampas: Ley N° 30225 (Antigua) vs. Nueva Ley N° 32069 (OECE)</h3>
          <p style="font-size:0.86rem; color:var(--text-secondary)">El examen del OECE coloca alternativas con términos derogados para confundirte. Domina aquí el cambio exacto.</p>
        </div>
      </div>

      <div style="overflow-x:auto; margin-bottom:32px;">
        <table class="cheatsheet-table">
          <thead>
            <tr>
              <th>Institución / Concepto</th>
              <th>Ley Antigua (Ley 30225)</th>
              <th>Nueva Ley N° 32069 y D.S. 009-2025-EF</th>
              <th>⚠️ Trampa de Examen a Evitar</th>
            </tr>
          </thead>
          <tbody>
            ${comparativo.map(c => `
              <tr>
                <td><strong>${escapeHtml(c.topic)}</strong></td>
                <td style="color:var(--text-muted); text-decoration:line-through;">${escapeHtml(c.oldLaw)}</td>
                <td style="color:var(--success); font-weight:700;">${escapeHtml(c.newLaw)}</td>
                <td style="font-size:0.84rem;">${escapeHtml(c.trap)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <!-- VISOR DE ARTÍCULOS CLAVE -->
      <div class="section-header">
        <div>
          <h3 class="section-title">📖 4. Artículos y Directivas más Preguntados en el Examen OECE</h3>
        </div>
      </div>
      <div class="modules-grid">
        ${articles.map(a => `
          <div class="module-card">
            <div>
              <span class="pill-tag gold">${escapeHtml(a.art)}</span>
              <h3 style="margin:8px 0;">${escapeHtml(a.title)}</h3>
              <p class="module-desc">${escapeHtml(a.body)}</p>
            </div>
          </div>
        `).join('')}
      </div>

      <!-- 5. DICCIONARIO COMPLETO DE SIGLAS Y ABREVIATURAS OECE -->
      <div id="glosarioSiglasSection" class="section-header" style="margin-top:32px;">
        <div>
          <h3 class="section-title">🔤 5. Diccionario Completo de Siglas y Abreviaturas OECE</h3>
          <p style="font-size:0.86rem; color:var(--text-secondary);">Busca cualquier abreviatura del balotario o casuísticas (AGA, DEC, TCP, JPRD, PLADICOP, PAS, MDA, RMV, B/S...) para ver su significado sencillo y qué trampa cuidarte en el examen.</p>
        </div>
        <span class="pill-tag green" id="toolsSiglasCount">${getSiglasCatalog().length} sigla(s)</span>
      </div>

      <div class="question-box" style="margin-bottom:28px;">
        <div style="display:flex; flex-wrap:wrap; gap:10px; align-items:center; margin-bottom:14px;">
          <input id="toolsSiglasSearch" class="siglas-search-input" type="search" placeholder="Buscar sigla o significado (ej. AGA, DEC, TCP, JPRD, MYPE, RMV...)" oninput="renderToolsSiglasGrid()" />
          <div style="display:flex; gap:6px; flex-wrap:wrap;" id="toolsSiglasCatRow">
            <button class="btn btn-sm btn-primary" data-tools-sigla-cat="ALL" onclick="setToolsSiglasCat('ALL')">Todas</button>
            <button class="btn btn-sm btn-outline" data-tools-sigla-cat="ORGANOS" onclick="setToolsSiglasCat('ORGANOS')">Órganos (AGA, DEC, TCP)</button>
            <button class="btn btn-sm btn-outline" data-tools-sigla-cat="SISTEMA" onclick="setToolsSiglasCat('SISTEMA')">Plataformas (OECE, RNP)</button>
            <button class="btn btn-sm btn-outline" data-tools-sigla-cat="PROCEDIMIENTOS" onclick="setToolsSiglasCat('PROCEDIMIENTOS')">Métodos (LP, CP, SIE)</button>
            <button class="btn btn-sm btn-outline" data-tools-sigla-cat="CONTRATOS" onclick="setToolsSiglasCat('CONTRATOS')">Contratos (JPRD, PAS)</button>
            <button class="btn btn-sm btn-outline" data-tools-sigla-cat="ECONOMIA" onclick="setToolsSiglasCat('ECONOMIA')">Montos (UIT, MYPE, B/S)</button>
          </div>
        </div>
        <div id="toolsSiglasGrid" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:12px;"></div>
      </div>
    `;

    runLiveCalculator();
    runSicanEvaluator();
    runMoraCalculator();
    renderToolsSiglasGrid();
  }

  window.runMoraCalculator = function () {
    const objEl = document.getElementById('moraObjeto');
    const montoEl = document.getElementById('moraMonto');
    const plazoEl = document.getElementById('moraPlazo');
    const atrasoEl = document.getElementById('moraAtraso');
    const outEl = document.getElementById('moraOutputBox');
    if (!objEl || !montoEl || !plazoEl || !atrasoEl || !outEl) return;

    const obj = objEl.value;
    const monto = parseFloat(montoEl.value) || 0;
    const plazo = Math.max(1, parseInt(plazoEl.value, 10) || 1);
    const atraso = Math.max(0, parseInt(atrasoEl.value, 10) || 0);

    let factorF = 0.40;
    let reglaF = 'Plazo ≤ 60 días (para cualquier objeto) → F = 0.40';
    if (plazo > 60) {
      if (obj === 'OBRA') {
        factorF = 0.15;
        reglaF = 'Plazo > 60 días en Ejecución de Obras → F = 0.15';
      } else {
        factorF = 0.25;
        reglaF = 'Plazo > 60 días en Bienes, Servicios o Consultoría → F = 0.25';
      }
    }

    const penalidadDiaria = (0.10 * monto) / (factorF * plazo);
    const penalidadAcumulada = penalidadDiaria * atraso;
    const topeDiezPct = monto * 0.10;
    const superaTope = penalidadAcumulada >= topeDiezPct;
    const penalidadAplicable = Math.min(penalidadAcumulada, topeDiezPct);

    outEl.innerHTML = `
      <div style="margin-bottom:6px;">📐 <strong>Fórmula Oficial:</strong> <code>(0.10 × Monto) / (F × Plazo)</code></div>
      <div style="margin-bottom:6px;">🔢 <strong>Factor F aplicable:</strong> <span style="color:#38bdf8; font-weight:800;">${factorF.toFixed(2)}</span> <span style="font-size:0.78rem; color:var(--text-secondary);">(${reglaF})</span></div>
      <div style="margin-bottom:6px;">📅 <strong>Penalidad Diaria por Mora:</strong> <strong>S/ ${penalidadDiaria.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong> por día</div>
      <div style="margin-bottom:6px;">💰 <strong>Mora calculada (${atraso} días):</strong> S/ ${penalidadAcumulada.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
      <div style="margin-bottom:8px;">🛡️ <strong>Tope Máximo Legal (10% del contrato):</strong> <strong style="color:#fbbf24;">S/ ${topeDiezPct.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong> (Monto a cobrar: <strong>S/ ${penalidadAplicable.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>)</div>
      <div style="padding:8px 10px; border-radius:6px; background:${superaTope ? 'rgba(239,68,68,0.18)' : 'rgba(16,185,129,0.15)'}; color:${superaTope ? '#f87171' : '#34d399'}; font-weight:700; font-size:0.82rem;">
        ${superaTope
          ? '🚨 ¡ALCANZÓ O SUPERÓ EL TOPE DEL 10%! La Entidad puede RESOLVER EL CONTRATO directamente sin necesidad de requerimiento previo (apercibimiento).'
          : '✅ Aún no supera el tope del 10% de mora máxima. Se descuenta de los pagos a cuenta o de la liquidación final.'}
      </div>
    `;
  };

  window.runLiveCalculator = function () {
    const objEl = document.getElementById('calcObjeto');
    const montoEl = document.getElementById('calcMonto');
    const diasEl = document.getElementById('calcDias');
    const outEl = document.getElementById('calcOutputBox');
    if (!objEl || !montoEl || !diasEl || !outEl) return;

    const obj = objEl.value;
    const monto = parseFloat(montoEl.value) || 0;
    const dias = parseInt(diasEl.value, 10) || 0;

    let proc = '';
    let plazoApel = '';
    let garantia = Math.round(monto * 0.10);
    let tope40 = Math.round(monto * 0.40);
    let tope50 = Math.round(monto * 0.50);
    const limitOrd = obj === 'OBRA' ? 5000000 : 485000;
    const limitOrdStr = obj === 'OBRA' ? 'S/ 5,000,000' : 'S/ 485,000';
    const eightUitMax = getMontosUitCfg(montosSimState.uitYear).eightUit;
    const eightUitStr = getMontosUitCfg(montosSimState.uitYear).eightUitStr;
    const fiftyUitMax = getMontosUitCfg(montosSimState.uitYear).fiftyUit;
    const fiftyUitStr = getMontosUitCfg(montosSimState.uitYear).fiftyUitStr;

    if (monto <= eightUitMax) {
      proc = `Contrato Menor (≤ 8 UIT = S/ ${eightUitStr}) · Registro obligatorio en PLADICOP y RNP vigente`;
      plazoApel = 'No aplica apelación de procedimiento competitivo (es Contrato Menor)';
    } else if (monto < limitOrd) {
      if (obj === 'BIENES' || obj === 'OBRA') {
        proc = `Licitación Pública Abreviada (> S/ ${eightUitStr} y < ${limitOrdStr})` + (obj === 'BIENES' && monto <= 100000 ? ' — o Comparación de Precios si es entrega inmediata ≤ 5 días hábiles' : '');
      } else {
        proc = `Concurso Público Abreviado (> S/ ${eightUitStr} y < ${limitOrdStr})` + (obj === 'SERVICIOS' && monto <= 100000 ? ' — o Comparación de Precios si es servicio estándar entrega ≤ 5 días hábiles' : '');
      }
      plazoApel = '5 días hábiles desde la notificación en PLADICOP';
    } else {
      if (obj === 'BIENES' || obj === 'OBRA') {
        proc = `Licitación Pública Ordinaria (≥ ${limitOrdStr})`;
      } else {
        proc = `Concurso Público Ordinario (≥ ${limitOrdStr})`;
      }
      plazoApel = '8 días hábiles desde la notificación en PLADICOP';
    }

    const resuelveApel = monto <= fiftyUitMax
      ? `La propia Entidad Contratante (Autoridad de la Gestión Administrativa - AGA, ≤ 50 UIT = S/ ${fiftyUitStr}, Art. 74 Ley 32069)`
      : `El Tribunal de Contrataciones Públicas (TCP del OECE) por superar 50 UIT (> S/ ${fiftyUitStr})`;

    const jprdStatus = dias >= 240
      ? `✅ Duración ≥ 240 días calendario (${dias} días): Cumple el límite mínimo de duración para JPRD obligatoria en obras (según cuantía).`
      : `ℹ️ Duración < 240 días calendario (${dias} días): No alcanza el mínimo de 240 días para obligatoriedad de JPRD.`;

    const tope15 = Math.round(monto * 0.15);
    const tope30 = Math.round(monto * 0.30);

    outEl.innerHTML = `
      <div style="margin-bottom:8px;">📌 <strong>Procedimiento que corresponde:</strong> <span style="color:var(--primary); font-weight:800;">${proc}</span></div>
      <div style="margin-bottom:8px;">⏱️ <strong>Plazo máximo para Apelar:</strong> <strong>${plazoApel}</strong></div>
      <div style="margin-bottom:8px;">🏛️ <strong>Órgano que resuelve Apelación:</strong> ${resuelveApel}</div>
      <div style="margin-bottom:8px;">🛡️ <strong>Garantía de Fiel Cumplimiento (10%):</strong> <span style="color:var(--success); font-weight:800;">S/ ${garantia.toLocaleString('es-PE')}</span></div>
      <div style="margin-bottom:8px;">🏗️ <strong>Adicionales Obra (Art. 64 Ley 32069):</strong> ≤15% AGA (S/ ${tope15.toLocaleString('es-PE')}) | >15%–30% Titular (S/ ${tope30.toLocaleString('es-PE')}, sin CGR) | >30%–50% Titular + CGR (máx. S/ ${tope50.toLocaleString('es-PE')})</div>
      <div>⚖️ <strong>Regla JPRD por duración:</strong> ${jprdStatus}</div>
    `;
  };

  window.runSicanEvaluator = function () {
    const ptsEl = document.getElementById('sicanPts');
    const genEl = document.getElementById('sicanExpGen');
    const espEl = document.getElementById('sicanExpEsp');
    const outEl = document.getElementById('sicanOutputBox');
    if (!ptsEl || !genEl || !espEl || !outEl) return;

    const pts = parseInt(ptsEl.value, 10) || 0;
    const gen = parseFloat(genEl.value) || 0;
    const esp = parseFloat(espEl.value) || 0;
    const pct = Math.round((pts / 72) * 100);

    let examLevel = 'No alcanza puntaje mínimo (< 30 pts)';
    if (pts >= 58) examLevel = 'Puntaje de Examen para NIVEL AVANZADO (≥ 58 pts)';
    else if (pts >= 43) examLevel = 'Puntaje de Examen para NIVEL INTERMEDIO (≥ 43 pts)';
    else if (pts >= 30) examLevel = 'Puntaje de Examen para NIVEL BÁSICO (≥ 30 pts)';

    let finalCert = 'Aún no certifica';
    let roleAllowed = 'Requiere al menos 30 puntos, 3 años de exp. general y 1 año de exp. específica.';

    if (pts >= 58 && gen >= 7 && esp >= 4) {
      finalCert = '🏅 CERTIFICA EN NIVEL AVANZADO (Vigencia: 2 años)';
      roleAllowed = 'Habilitado para ser Responsable Titular / Jefe de la DEC, Oficial de Compras e integrar Comités de Selección.';
    } else if (pts >= 43 && gen >= 5 && esp >= 2) {
      finalCert = '🥈 CERTIFICA EN NIVEL INTERMEDIO (Vigencia: 2 años)';
      roleAllowed = 'Habilitado para ser designado Oficial de Compras e integrar Comités de Selección.';
    } else if (pts >= 30 && gen >= 3 && esp >= 1) {
      finalCert = '🥉 CERTIFICA EN NIVEL BÁSICO (Vigencia: 2 años)';
      roleAllowed = 'Habilitado como operador en la DEC (para ser Oficial de Compras necesitas subir a Nivel Intermedio: ≥43 pts, 5a gen, 2a esp).';
    }

    outEl.innerHTML = `
      <div style="margin-bottom:8px;">📊 <strong>Resultado en Examen SICAN:</strong> <strong>${pts}/72 puntos (${pct}%)</strong> → ${examLevel}</div>
      <div style="margin-bottom:8px; color:var(--accent); font-weight:800; font-size:0.95rem;">${finalCert}</div>
      <div style="margin-bottom:8px;">💼 <strong>Cargos que puedes ejercer:</strong> ${roleAllowed}</div>
      <div style="font-size:0.78rem; color:var(--text-muted);">Nota oficial OECE: El examen tiene 72 preguntas (25 Act. Preparatorias + 22 Selección + 25 Ejecución Contractual) en 120 minutos.</div>
    `;
  };

  // AUDIO (TEXT-TO-SPEECH), PODCAST MODE & PERSONAL NOTES
  window._podcastActive = false;

  window.speakCurrentQuestion = function (qid, onEndCallback) {
    if (!('speechSynthesis' in window)) {
      alert('Tu navegador no soporta lectura por voz.');
      return;
    }
    window.speechSynthesis.cancel();
    const activeSection = document.querySelector('.view-section.active');
    const inSim = activeSection && activeSection.id === 'view-simulator' && activeExam;
    const q = inSim
      ? activeExam.questions.find(x => x.id === qid)
      : getTrainerPreparedQuestion((window.OECE_QUESTIONS || []).find(x => x.id === qid));
    if (!q) return;

    const inStrictMode = !!(inSim && activeExam && activeExam.strictSican);
    const correctOpt = q.options.find(o => o.letter === q.correct);
    const simpleSpeakWhy = correctOpt ? getSimpleOptionWhy(q, correctOpt) : '';
    const optsVoice = q.options.map(o => `Opción ${o.letter}: ${o.text}`).join('. ');
    const ansText = inStrictMode
      ? `${optsVoice}.`
      : `La respuesta correcta es la opción ${q.correct}: ${correctOpt ? correctOpt.text : ''}. ${simpleSpeakWhy}`;
    const utter = new SpeechSynthesisUtterance(`Pregunta ${q.id}. ${q.question}. ${ansText}`);
    utter.lang = 'es-PE';
    utter.rate = 1.03;
    if (typeof onEndCallback === 'function') {
      utter.onend = onEndCallback;
    }
    window.speechSynthesis.speak(utter);
  };

  window.togglePodcastMode = function () {
    if (!('speechSynthesis' in window)) {
      alert('Tu navegador no soporta lectura por voz.');
      return;
    }
    window._podcastActive = !window._podcastActive;
    if (!window._podcastActive) {
      window.speechSynthesis.cancel();
      renderTrainer();
      return;
    }
    runPodcastStep();
  };

  function runPodcastStep() {
    if (!window._podcastActive) return;
    const filtered = getFilteredTrainerQuestions();
    const q = filtered[state.trainerFilter.currentIndex];
    if (!q) {
      window._podcastActive = false;
      renderTrainer();
      return;
    }
    renderTrainer();
    window.speakCurrentQuestion(q.id, function () {
      if (!window._podcastActive) return;
      setTimeout(function () {
        if (!window._podcastActive) return;
        if (state.trainerFilter.currentIndex < filtered.length - 1) {
          state.trainerFilter.currentIndex++;
          saveState();
          runPodcastStep();
        } else {
          window._podcastActive = false;
          renderTrainer();
        }
      }, 1500);
    });
  }

  window.stopSpeech = function () {
    window._podcastActive = false;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    const activeSection = document.querySelector('.view-section.active');
    if (activeSection && activeSection.id === 'view-trainer') renderTrainer();
  };

  window.saveQuestionNote = function (qid, text) {
    state.notes = state.notes || {};
    if (text && text.trim()) {
      state.notes[qid] = text;
    } else {
      delete state.notes[qid];
    }
    saveState();
  };

  // PWA INSTALL HANDLER
  let deferredInstallPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredInstallPrompt = e;
    const btn = document.getElementById('pwaInstallBtn');
    if (btn) btn.style.display = 'inline-flex';
  });

  window.installPWAApp = function () {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      deferredInstallPrompt.userChoice.finally(function () {
        deferredInstallPrompt = null;
        const btn = document.getElementById('pwaInstallBtn');
        if (btn) btn.style.display = 'none';
      });
    } else {
      alert('📱 Para instalar en tu Celular:\n• En Android (Chrome): Toca el menú ⋮ (arriba a la derecha) → «Añadir a pantalla de inicio» o «Instalar aplicación».\n• En iPhone (Safari): Toca el botón Compartir → «Agregar a inicio».');
    }
  };

  // INIT
  document.addEventListener('DOMContentLoaded', function () {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
    if (window.OECE_TOPES_QUESTIONS && window.OECE_QUESTIONS) {
      const existingIds = new Set(window.OECE_QUESTIONS.map(q => q.id));
      window.OECE_TOPES_QUESTIONS.forEach(tq => {
        if (!existingIds.has(tq.id)) {
          window.OECE_QUESTIONS.push(tq);
        }
      });
    }
    document.documentElement.setAttribute('data-theme', state.theme);
    updateThemeButtonLabel();
    saveState();
    const nameInput = document.getElementById('userNameInput');
    if (nameInput) nameInput.value = state.userName;
    const levelSelect = document.getElementById('targetLevelSelect');
    if (levelSelect) levelSelect.value = state.targetLevel;

    updateSidebarMetrics();
    renderDashboard();
  });
})();
