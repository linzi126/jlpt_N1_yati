/* JLPT N1 压题系统 — 计算引擎 v2
 * 出题概率模型 / 组卷 / 题包导入 / 间隔复习 / 合格概率模拟
 */
(function () {
  const E = {};

  /* ---------- 存储 ---------- */
  const mem = {};
  E.load = (k, d) => {
    try { const v = localStorage.getItem('n1_' + k); return v ? JSON.parse(v) : d; }
    catch (e) { return k in mem ? mem[k] : d; }
  };
  E.save = (k, v) => { try { localStorage.setItem('n1_' + k, JSON.stringify(v)); } catch (e) { mem[k] = v; } };

  /* ---------- 题包导入（电脑端 AI 生成的 JSON） ---------- */
  E.PACK_KEYS = { kanji: 'Q_KANJI', context: 'Q_CONTEXT', para: 'Q_PARA', usage: 'Q_USAGE', grammar: 'Q_GRAMMAR', order: 'Q_ORDER', passage: 'Q_PASSAGE', reading: 'Q_READING', longread: 'Q_LONGREAD', listen: 'Q_LISTEN' };
  /* 按题型校验必填字段：任何一题不合格都整包拒收，避免导入后某个页面报错 */
  E.validatePack = function (p) {
    if (!p || typeof p !== 'object') throw new Error('不是 JSON 对象');
    const str = v => typeof v === 'string' && v.trim().length > 0;
    const opts = (o, a, min, where) => {
      if (!Array.isArray(o) || o.length < min || !o.every(str)) throw new Error(where + `：o 需要至少 ${min} 个非空选项`);
      if (new Set(o).size !== o.length) throw new Error(where + '：选项有重复');
      if (!(Number.isInteger(a) && a >= 0 && a < o.length)) throw new Error(where + '：a（正确答案下标）超出范围');
    };
    let n = 0;
    for (const k of Object.keys(E.PACK_KEYS)) {
      if (!p[k]) continue;
      if (!Array.isArray(p[k])) throw new Error(k + ' 必须是数组');
      p[k].forEach((q, i) => {
        const w = k + '[' + i + ']';
        if (!q || typeof q !== 'object') throw new Error(w + '：不是对象');
        if (k === 'kanji' || k === 'para') { if (!str(q.s) || !/【.+?】/.test(q.s)) throw new Error(w + '：s 必须用【】标出考查的词'); opts(q.o, q.a, 4, w); }
        else if (k === 'context' || k === 'grammar') { if (!str(q.s) || !/（\s*）|\(\s*\)/.test(q.s)) throw new Error(w + '：s 必须包含空格（　）'); opts(q.o, q.a, 4, w); }
        else if (k === 'usage') { if (!str(q.w)) throw new Error(w + '：需要 w（考查词）'); opts(q.o, q.a, 4, w); }
        else if (k === 'order') { if (!str(q.b) || typeof q.f !== 'string' || !Array.isArray(q.p) || q.p.length !== 4 || !q.p.every(str) || !(Number.isInteger(q.star) && q.star >= 0 && q.star < 4)) throw new Error(w + '：需要 b、f，p 为 4 块，star 为 0–3'); }
        else if (k === 'reading') { if (!str(q.text) || !str(q.q)) throw new Error(w + '：需要 text 和 q'); opts(q.o, q.a, 4, w); }
        else if (k === 'passage' || k === 'longread') {
          if (!str(q.text) || !Array.isArray(q.qs) || !q.qs.length) throw new Error(w + '：需要 text 和 qs');
          q.qs.forEach((sq, j) => { if (k === 'longread' && !str(sq.q)) throw new Error(w + '.qs[' + j + ']：需要 q（问题）'); opts(sq.o, sq.a, 4, w + '.qs[' + j + ']'); });
        }
        else if (k === 'listen') { if (!str(q.say)) throw new Error(w + '：需要 say'); opts(q.o, q.a, 3, w); }
        n++;
      });
    }
    if (!n) throw new Error('题包里没有题目');
    return n;
  };
  /* 稳定的题目 key（题包增删后错题记录不会错位） */
  E.qkey = function (sec, q) {
    const s = sec + '|' + (q.s || q.w || q.b || q.say || q.text || '') + '|' + (q.o || q.p || []).join('/');
    let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return sec + ':' + (h >>> 0).toString(36);
  };
  E.applyPacks = function () {
    E.load('packs', []).forEach(p => {
      for (const [k, g] of Object.entries(E.PACK_KEYS)) {
        const have = new Set(window[g].map(q => E.qkey(k, q)));
        (p[k] || []).forEach(q => { const key = E.qkey(k, q); if (have.has(key)) return; have.add(key); window[g].push(Object.assign({ pack: p.name || 'AI题包' }, q)); });
      }
    });
  };
  E.applyPacks();
  E.findByKey = function (key) {
    const sec = key.split(':')[0], src = E.SECMAP[sec];
    if (!src) return null;
    return window[src].find(q => E.qkey(sec, q) === key) || null;
  };

  /* ---------- 文法押题模型 v2：正确项次数 + 贝叶斯平滑 ----------
   * 分数_i = (T_i + κ · base_c) / (N + κ)
   *   T_i    = 考点 i 在资料完整的场次里“作正确项”的次数（按场计）
   *   N      = 资料完整的场数（Bunpro 汇总 2010-07 ～ 2025-12，共 31 场）
   *   base_c = 同类考点（同一 cat）的平均正确项出现率，用来平滑：只出现过一两次的不会被排得过高，没出现过的也不是 0
   *   κ      = 平滑强度，默认 8（相当于 8 场考试的先验）
   * 设计原则：
   *   - 干扰项次数 D 不计入分数，单独显示为“辨析价值”（とはいえ 正2/干7 适合做辨析题，不该和 をもって 正4/干2 同分）。
   *   - 敬语、句末语气、授受、文章语法是宽类别，不和具体句型争清单名额，单独列为 K 层。
   *   - 2024-12 / 2025-07 / 2025-12 已包含在 Bunpro 汇总里，不重复计算；2026-07 回忆只能确认“出现”，不能确认“缺席”，只作展示，不进分数。
   *   - 人工热度、AI 修正、近期回避默认都不进排序（可在“模型说明”里打开做实验）。
   *   - 近期加权（每 8 场减半）和按时间顺序的回测需要逐场数据，现有汇总表做不到，暂不提供。
   * 同分时：先比 T，再比 D（辨析价值），最后比人工热度。
   */
  E.MODEL_VERSION = 2;
  E.DEFAULTS = { model: 'smooth', kappa: 8, ai: 0, r1: 1, r2: 1, r3: 1, r4: 1, k: 2, vSlots: 25, vCoverage: 0.06, v: 2 };
  E.params = (() => { const s = E.load('params', {}); return Object.assign({}, E.DEFAULTS, s && s.v === 2 ? s : {}); })(); // 旧版参数不再沿用
  E.DATA_CUTOFF = '历年统计：2010-07～2025-12（31 场，Bunpro 汇总）；近期回忆：2026-07（仅展示）';

  E.grammarPool = function () {
    const over = E.load('heatOverride', {});
    return window.GRAMMAR_RAW.map(r => ({
      id: r[0], pattern: r[1], meaning: r[2], example: r[3],
      heat: over[r[0]] != null ? over[r[0]] : r[4], baseHeat: r[4], cat: r[5], mult: r[6] || 1,
    }));
  };

  E.predictGrammar = function () {
    const P = E.params, pool = E.grammarPool(), N = window.HIST_SESSIONS || 31;
    const hist = window.HIST || {}, cats = new Set(window.HIST_CATEGORY || []);
    pool.forEach(g => { const h = hist[g.id]; g.T = h ? h[0] : 0; g.D = h ? h[1] : 0; g.recent = h ? h[2] || '' : ''; g.isCat = cats.has(g.id); g.hasData = !!h; });
    // 同类基准出现率（只用具体句型计算；同类少于 3 个时用全体平均）
    const spec = pool.filter(g => !g.isCat), all = spec.reduce((s, g) => s + g.T, 0) / (spec.length * N);
    const byCat = {}; spec.forEach(g => { (byCat[g.cat] = byCat[g.cat] || []).push(g.T / N); });
    const base = c => (byCat[c] && byCat[c].length >= 3) ? byCat[c].reduce((a, b) => a + b, 0) / byCat[c].length : all;
    pool.forEach(g => {
      g.base = base(g.cat);
      g.freq = g.T / N;                                        // 纯频次（对照用）
      g.smooth = (g.T + P.kappa * g.base) / (N + P.kappa);       // 平滑分数
      let s = P.model === 'freq' ? g.freq : g.smooth;
      g.recentFactor = ({ '2607': P.r1, '2512': P.r2, '2507': P.r3, '2412': P.r4 })[g.recent] || 1;
      s *= g.recentFactor;                                       // 默认全为 1（关闭）
      const j = (window.AI_JUDGE || {})[g.id];
      g.aiF = j ? j[0] : 1; g.aiWhy = j ? j[1] : '';
      if (P.ai) s *= g.aiF;                                      // 默认关闭
      g.pData = g.smooth;
      g.p = s;
      g.disc = g.D >= 3 && g.D > g.T;                            // 辨析价值高：常作干扰项
      if (g.isCat) { g.p = 0.7; g.catNote = '几乎每场都有（经验判断，未经统计校准，仅用于显示）'; }
    });
    const cat = pool.filter(g => g.isCat), rest = pool.filter(g => !g.isCat);
    rest.sort((a, b) => b.p - a.p || b.T - a.T || b.D - a.D || b.heat - a.heat);
    const n0 = E.TIERS[1].n, n1 = n0 + E.TIERS[2].n, n2 = n1 + E.TIERS[3].n;
    rest.forEach((g, i) => { g.rank = i + 1; g.tier = i < n0 ? 'S' : i < n1 ? 'A' : i < n2 ? 'B' : 'C'; });
    cat.forEach(g => { g.rank = 0; g.tier = 'K'; });
    return cat.concat(rest);
  };
  /* 12 月总览使用同一版历史汇总。零正确项与宽类别单独展示。 */
  E.decemberForecast = function () {
    const history = window.HIST || {};
    const sessions = window.HIST_SESSIONS || 31;
    const categories = new Set(window.HIST_CATEGORY || []);
    const pool = E.grammarPool().map(g => {
      const [T, D, recent] = history[g.id] || [0, 0, ''];
      return { ...g, T, D, recent, isCategory: categories.has(g.id) };
    });
    const observed = pool.filter(g => !g.isCategory && Object.prototype.hasOwnProperty.call(history, g.id));
    const sum = observed.reduce((total, g) => total + g.T, 0);
    const rank = observed.filter(g => g.T > 0).map(g => {
      const peers = observed.filter(other => other.id !== g.id && other.cat === g.cat);
      const prior = peers.length >= 3
        ? peers.reduce((total, other) => total + other.T, 0) / (peers.length * sessions)
        : (sum - g.T) / (Math.max(1, observed.length - 1) * sessions);
      return { ...g, score: (g.T + 8 * prior) / (sessions + 8) };
    }).sort((a, b) => b.T - a.T || b.score - a.score || a.id.localeCompare(b.id));
    const contrasts = observed.filter(g => g.D >= 3 && g.D > g.T)
      .sort((a, b) => b.D - a.D || b.T - a.T || a.id.localeCompare(b.id));
    return { rank, contrasts, categories: pool.filter(g => g.isCategory), sessions };
  };

  E.buildForecastQuiz = function (ids, qstats, limit = 8) {
    const priority = ({ key }) => {
      const stat = qstats[key];
      return !stat ? 1 : stat.streak === 0 ? 0 : 2;
    };
    const selected = new Set();
    for (const id of ids) {
      const available = E.questionsFor(id).filter(item => !selected.has(item.key));
      available.sort((a, b) => priority(a) - priority(b) || (qstats[a.key]?.n || 0) - (qstats[b.key]?.n || 0));
      if (available.length) selected.add(available[0].key);
      if (selected.size >= limit) break;
    }
    return E.buildRetest([...selected]);
  };

  /* 押题分层：K = 宽类别（单独复习，不占清单名额）；S/A = 必考 32 项具体句型 */
  E.TIERS = [
    { k: 'K', n: 0, name: '宽类别（每场都考）', desc: '敬语、句末语气、授受、文章语法：不是单个句型，每场几乎都有，单独复习' },
    { k: 'S', n: 12, name: '必考核心', desc: '历史正确项次数最高的一组，最优先' },
    { k: 'A', n: 20, name: '高概率', desc: '第二优先，考前过两遍' },
    { k: 'B', n: 30, name: '备选', desc: '有时间再看，至少认得意思' },
    { k: 'C', n: 999, name: '低概率', desc: '考前不必专门花时间' },
  ];

  /* ---------- 答题统计与掌握判定 ----------
   * qstats[key] = { n 作答次数, ok 答对次数, streak 连续答对, last 最近一次日期, g 考点 }
   * 错题追踪：答错进入待重测，重新答对一次后移出
   */
  E.MASTER_STREAK = 1;
  E.record = function (qstats, wrong, fixed, key, ok, g) {
    const s = qstats[key] || { n: 0, ok: 0, streak: 0 };
    s.n++; if (ok) { s.ok++; s.streak++; } else s.streak = 0;
    s.last = E.today(); if (g) s.g = g;
    qstats[key] = s;
    if (!ok) { wrong[key] = (wrong[key] || 0) + 1; delete fixed[key]; }
    else if (wrong[key] && s.streak >= E.MASTER_STREAK) { delete wrong[key]; fixed[key] = E.today(); }
    return s;
  };
  E.trackState = (qstats, key) => { const s = qstats[key]; return !s || s.streak === 0 ? 'retest' : 'done'; };

  /* 指定题目重测：把 key 列表组成一套卷（长文/問題7 会带上整篇） */
  E.buildRetest = function (keys) {
    const want = new Set(keys.map(k => k.split('#')[0]));
    return E.SECTIONS.map(sec => {
      const qs = [];
      window[sec.src].forEach(q => {
        const key = E.qkey(sec.key, q); if (!want.has(key)) return;
        if (sec.key === 'passage' || sec.key === 'longread') q.qs.forEach((sq, j) => { const sh = E.shuffleOpts(sq.o, sq.a); qs.push({ sec: sec.key, key: key + '#' + j, raw: Object.assign({ parent: q, n: j + 1 }, sq), o: sh.o, a: sh.a, first: j === 0 }); });
        else if (sec.key === 'order') { const sh = E.shuffleOpts(q.p, q.star); qs.push({ sec: sec.key, key, raw: q, o: sh.o, a: sh.a }); }
        else { const sh = E.shuffleOpts(q.o, q.a); qs.push({ sec: sec.key, key, raw: q, o: sh.o, a: sh.a }); }
      });
      return Object.assign({}, sec, { qs });
    }).filter(s => s.qs.length);
  };
  /* 考前短测固定覆盖关键题型，同题型优先抽未做过的题。 */
  E.buildFinalDrill = function (mode, qstats) {
    const familiarity = (sec, question) => {
      const key = E.qkey(sec, question);
      if (!question.qs) return qstats[key]?.n || 0;
      return question.qs.reduce((total, _, i) => total + (qstats[key + '#' + i]?.n || 0), 0);
    };
    const selected = new Set();
    const choose = (sec, count, match = () => true) => {
      const pool = window[E.SECMAP[sec]].filter(question => !question.paper && match(question));
      const ordered = E.shuffle(pool).sort((a, b) => familiarity(sec, a) - familiarity(sec, b));
      const keys = [...new Set(ordered.map(question => E.qkey(sec, question)))]
        .filter(key => !selected.has(key)).slice(0, count);
      keys.forEach(key => selected.add(key));
      return keys;
    };
    if (mode === 'reading') {
      const groups = [
        ['情報検索', 'reading', choose('reading', 1, q => q.kind === '情報検索')],
        ['短文', 'reading', choose('reading', 2, q => q.kind === '短文')],
        ['中文', 'longread', choose('longread', 1, q => q.kind === '中文')],
      ];
      const sections = E.buildRetest([...selected]);
      return groups.flatMap(([title, type, keys]) => {
        const section = sections.find(item => item.key === type);
        if (!section || !keys.length) return [];
        const qs = keys.flatMap(key => section.qs.filter(q => q.key.split('#')[0] === key));
        return qs.length ? [{ ...section, title, qs }] : [];
      });
    }
    const clusters = [
      ['keigo', 'jujyu'],
      ['bunmatsu', 'nodewanai', 'monoka', 'youtoshinai'],
      ['yougaanai', 'tsutsuaru', 'zunisumu'],
      ['toatte', 'towaie', 'karaniwa', 'toshitemo'],
    ];
    for (const group of clusters) choose('grammar', 1, q => group.includes(q.g));
    choose('grammar', 6 - selected.size);
    choose('order', 2);
    choose('passage', 1);
    return E.buildRetest([...selected]);
  };

  /* 同考点新题：按错题的考点（或题型）从题库里换别的题，不重复这些错题本身，优先没做过的题
   * 返回 { exam, total, sameG, unseen, short }，short = 找不到新题的错题数（建议让 AI 出类题） */
  E.buildSimilar = function (keys, qstats) {
    const cat = {}; E.grammarPool().forEach(g => cat[g.id] = g.cat);
    const exclude = new Set(keys.map(k => k.split('#')[0]));
    const used = new Set(), picks = [];
    let sameG = 0, unseen = 0, short = 0;
    keys.forEach(k => {
      const base = k.split('#')[0], sec = base.split(':')[0];
      if (sec === 'listen' || !E.SECMAP[sec]) return;
      const q0 = E.findByKey(base); if (!q0) return;
      const g = (sec === 'passage' || sec === 'longread') ? null : q0.g;
      const arr = window[E.SECMAP[sec]].filter(q => !q.paper || (qstats[E.qkey(sec, q)] && qstats[E.qkey(sec, q)].n > 0)); // 押题卷的题做过之后才参与换题
      const key = q => E.qkey(sec, q), seen = q => qstats[key(q)] && qstats[key(q)].n > 0;
      const tiers = [
        q => g && q.g === g && !seen(q),                   // ① 同考点、没做过
        q => g && q.g === g,                               // ② 同考点、做过但不是这些错题
        q => g && cat[q.g] && cat[q.g] === cat[g] && !seen(q), // ③ 同类考点、没做过
        q => !seen(q),                                     // ④ 同题型、没做过
        () => true,                                        // ⑤ 同题型、其他题
      ];
      for (let t = 0; t < tiers.length; t++) {
        const cand = arr.filter(q => !exclude.has(key(q)) && !used.has(key(q)) && tiers[t](q));
        if (!cand.length) continue;
        const q = cand[Math.floor(Math.random() * cand.length)];
        used.add(key(q)); picks.push(key(q));
        if (t <= 1) sameG++; if (!seen(q)) unseen++; if (t >= 3 && g) short++;
        return;
      }
      short++;
    });
    return { exam: E.buildRetest(picks), total: picks.length, sameG, unseen, short };
  };

  /* ---------- 必考考点“过关”判定 ----------
   * 用题目说话，不靠手动打勾：
   *   pass 已过关：做过这个考点的题，而且每道题最近一次都答对了
   *   fail 未过关：这个考点有题最近一次答错了
   *   todo 未检测：还没做过这个考点的题（手动勾了“已掌握”也算过关，但会被做错推翻）
   */
  E.coreStatus = function (id, qstats, mastered) {
    const att = E.questionsFor(id).map(r => r.key).filter(k => qstats[k]);
    if (!att.length) return mastered && mastered[id] ? 'pass' : 'todo';
    return att.some(k => qstats[k].streak === 0) ? 'fail' : 'pass';
  };
  E.coreList = function () { return E.predictGrammar().filter(g => g.tier === 'S' || g.tier === 'A'); };
  /* 过关测验：每个考点出 1 题（优先没做过的，其次最近答错的），only = 'open' 时只测未过关和未检测的 */
  E.buildCoreQuiz = function (qstats, mastered, only) {
    const keys = [];
    E.coreList().forEach(g => {
      if (only === 'open' && E.coreStatus(g.id, qstats, mastered) === 'pass') return;
      const rel = E.questionsFor(g.id).filter(r => r.sec !== 'passage');
      const pool = rel.length ? rel : E.questionsFor(g.id);
      if (!pool.length) return;
      const score = r => { const s = qstats[r.key]; return !s ? 0 : s.streak === 0 ? 1 : 2 + s.n; };
      const best = Math.min(...pool.map(score));
      const cand = pool.filter(r => score(r) === best);
      keys.push(cand[Math.floor(Math.random() * cand.length)].key);
    });
    return { exam: E.buildRetest(keys), n: keys.length };
  };

  /* 某考点相关的题（例题） */
  E.questionsFor = function (gid) {
    const out = [];
    E.SECTIONS.forEach(sec => window[sec.src].forEach(q => { if (q.paper) return; // 押题卷的题不作为考点例题，保证第一次做是新题
      if (sec.key === 'passage') q.qs.forEach((sq, j) => { if (sq.g === gid) out.push({ sec: sec.key, key: E.qkey(sec.key, q) + '#' + j, q, sq }); });
      else if (q.g === gid) out.push({ sec: sec.key, key: E.qkey(sec.key, q), q });
    }));
    return out;
  };

  E.predictVocab = function () {
    const P = E.params, items = [];
    // 任何一道题字段不全都跳过，不让整个页面报错
    const push = (arr, type, word, ans) => arr.forEach(q => { try { const w = word(q); if (w) items.push({ type, word: w, ans: ans(q) || '', h: q.h || 3 }); } catch (e) {} });
    const mark = q => ((q.s || '').match(/【(.+?)】/) || [])[1];
    push(window.Q_KANJI, '漢字読み', mark, q => q.o[q.a]);
    push(window.Q_CONTEXT, '文脈規定', q => q.o[q.a], () => '');
    push(window.Q_PARA, '言い換え', mark, q => '≈ ' + q.o[q.a]);
    push(window.Q_USAGE, '用法', q => q.w, () => '');
    const sumW = items.reduce((s, v) => s + Math.pow(v.h, P.k), 0);
    items.forEach(v => v.p = 1 - Math.exp(-P.vSlots * P.vCoverage * Math.pow(v.h, P.k) / sumW));
    return items.sort((a, b) => b.p - a.p);
  };

  /* ---------- 组卷 ---------- */
  function weightedSample(arr, n, wfn) {
    const pool = arr.map(x => ({ x, w: Math.max(0.001, wfn(x)) })), out = [];
    while (out.length < n && pool.length) {
      const total = pool.reduce((s, p) => s + p.w, 0);
      let r = Math.random() * total, j = 0;
      while (r > pool[j].w && j < pool.length - 1) { r -= pool[j].w; j++; }
      out.push(pool[j].x); pool.splice(j, 1);
    }
    return out;
  }
  /* Fisher–Yates 洗牌（无偏）。旧版用 sort(() => Math.random() - 0.5)，正确项会偏向留在原位 */
  E.shuffle = function (arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  E.shuffleOpts = function (opts, ans) {
    const idx = E.shuffle(opts.map((_, i) => i));
    return { o: idx.map(i => opts[i]), a: idx.indexOf(ans) };
  };

  E.SECTIONS = [
    { key: 'kanji', title: '問題1 漢字読み', n: 6, src: 'Q_KANJI', inst: '＿＿の言葉の読み方として最もよいものを、1・2・3・4から一つ選びなさい。' },
    { key: 'context', title: '問題2 文脈規定', n: 7, src: 'Q_CONTEXT', inst: '（　）に入れるのに最もよいものを、1・2・3・4から一つ選びなさい。' },
    { key: 'para', title: '問題3 言い換え類義', n: 6, src: 'Q_PARA', inst: '＿＿の言葉に意味が最も近いものを、1・2・3・4から一つ選びなさい。' },
    { key: 'usage', title: '問題4 用法', n: 6, src: 'Q_USAGE', inst: '次の言葉の使い方として最もよいものを、1・2・3・4から一つ選びなさい。' },
    { key: 'grammar', title: '問題5 文法形式の判断', n: 10, src: 'Q_GRAMMAR', inst: '次の文の（　）に入れるのに最もよいものを、1・2・3・4から一つ選びなさい。' },
    { key: 'order', title: '問題6 文の組み立て', n: 5, src: 'Q_ORDER', inst: '次の文の ★ に入る最もよいものを、1・2・3・4から一つ選びなさい。' },
    { key: 'passage', title: '問題7 文章の文法', n: 1, src: 'Q_PASSAGE', inst: '次の文章を読んで、文章全体の内容を考えて、（1）から（4）の中に入る最もよいものを選びなさい。' },
    { key: 'reading', title: '読解 短文・情報検索', n: 2, src: 'Q_READING', inst: '次の文章を読んで、後の問いに対する答えとして最もよいものを選びなさい。' },
    { key: 'longread', title: '読解 中文・長文・統合・主張', n: 1, src: 'Q_LONGREAD', inst: '次の文章を読んで、後の問いに対する答えとして最もよいものを、1・2・3・4から一つ選びなさい。' },
  ];
  E.SECMAP = {}; E.SECTIONS.forEach(s => E.SECMAP[s.key] = s.src); E.SECMAP.listen = 'Q_LISTEN';

  /* mode: predict 压题卷 / random 随机卷 / wrong 错题卷 */
  E.buildExam = function (mode, only) {
    const wrong = E.load('wrong', {});
    // 错题卷：直接按错题记录组卷（文章题的子题 key 带 #序号，会带回整篇文章），一道都不漏
    if (mode === 'wrong') {
      const keys = Object.keys(wrong).filter(k => !k.startsWith('listen:'));
      const ex = E.buildRetest(keys);
      return only ? ex.filter(s => only.includes(s.key)) : ex;
    }
    const pmap = {}; E.predictGrammar().forEach(g => pmap[g.id] = g.p);
    const k = E.params.k;
    const secs = only ? E.SECTIONS.filter(s => only.includes(s.key)) : E.SECTIONS;
    const built = secs.map(sec => {
      const arr = window[sec.src].filter(q => !q.paper); // 押题卷的题不进随机卷（做错后由错题卷带回）
      const wfn = q => {
        if (mode === 'random') return 1;
        if (q.g && pmap[q.g] != null) return pmap[q.g];
        return Math.pow(q.h || 3, k) / 100;
      };
      let picked;
      const quota = (sec.key === 'reading' || sec.key === 'longread') && !(only && only.length === 1) ? E.READ_QUOTA[sec.key] : null;
      if (quota) { // 整套模拟：读解按真题结构分配篇数（题库不够时有多少用多少）
        picked = [];
        Object.entries(quota).forEach(([kind, cnt]) => picked.push(...weightedSample(arr.filter(q => q.kind === kind), cnt, wfn)));
      } else {
        const n = only && only.length === 1 ? Math.min(arr.length, sec.n * 3) : sec.n;
        picked = weightedSample(arr, n, wfn);
      }
      const qs = [];
      picked.forEach(q => {
        const key = E.qkey(sec.key, q);
        if (sec.key === 'passage' || sec.key === 'longread') {
          q.qs.forEach((sq, j) => { const sh = E.shuffleOpts(sq.o, sq.a); qs.push({ sec: sec.key, key: key + '#' + j, raw: Object.assign({ parent: q, n: j + 1 }, sq), o: sh.o, a: sh.a, first: j === 0 }); });
        } else if (sec.key === 'order') {
          const sh = E.shuffleOpts(q.p, q.star); qs.push({ sec: sec.key, key, raw: q, o: sh.o, a: sh.a });
        } else {
          const sh = E.shuffleOpts(q.o, q.a); qs.push({ sec: sec.key, key, raw: q, o: sh.o, a: sh.a });
        }
      });
      return Object.assign({}, sec, { qs });
    }).filter(s => s.qs.length);
    return only ? built : E.splitReading(built);
  };
  /* 整套模拟的读解篇数：按真题结构（短文4・中文3・長文1・統合1・主張1・情報検索2） */
  E.READ_QUOTA = { reading: { '短文': 4, '情報検索': 2 }, longread: { '中文': 3, '長文': 1, '統合理解': 1, '主張理解': 1 } };
  /* 把读解拆成問題8–13，顺序与真题一致；并标出 lk（言語知識）/ rd（読解）用于分科估分 */
  E.splitReading = function (secs) {
    const out = [], RD = window.ENGINE.SECTIONS.find(s => s.key === 'reading').inst;
    const kindOf = q => q.raw.kind || (q.raw.parent && q.raw.parent.kind) || '';
    let reading = [], longread = [];
    secs.forEach(s => { if (s.key === 'reading') reading = s.qs; else if (s.key === 'longread') longread = s.qs; else out.push(Object.assign(s, { part: 'lk' })); });
    const add = (title, qs, key) => { if (qs.length) out.push({ key, title, inst: RD, qs, part: 'rd' }); };
    add('問題8 内容理解（短文）', reading.filter(q => kindOf(q) !== '情報検索'), 'reading');
    add('問題9 内容理解（中文）', longread.filter(q => kindOf(q) === '中文'), 'longread');
    add('問題10 内容理解（長文）', longread.filter(q => kindOf(q) === '長文'), 'longread');
    add('問題11 統合理解', longread.filter(q => kindOf(q) === '統合理解'), 'longread');
    add('問題12 主張理解（長文）', longread.filter(q => kindOf(q) === '主張理解'), 'longread');
    add('問題13 情報検索', reading.filter(q => kindOf(q) === '情報検索'), 'reading');
    return out;
  };
  /* 读解题库现状（非押题卷），用于提示“整套模拟的读解是否够量” */
  E.readingStock = function () {
    const c = {};
    window.Q_READING.filter(q => !q.paper).forEach(q => c[q.kind] = (c[q.kind] || 0) + 1);
    window.Q_LONGREAD.filter(q => !q.paper).forEach(q => c[q.kind] = (c[q.kind] || 0) + 1);
    return c;
  };

  /* ---------- 倒计时间隔复习（Leitner，自动压缩到考前一天） ---------- */
  E.today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  E.addDays = (ds, n) => { const d = new Date(ds + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  E.examDay = () => window.EXAM.date.slice(0, 10);
  E.daysLeft = () => Math.max(0, Math.round((new Date(E.examDay() + 'T12:00:00') - new Date(E.today() + 'T12:00:00')) / 864e5));
  const BOX_GAP = [0, 1, 2, 3, 5];
  E.srsGrade = function (srs, key, ok) {
    const c = srs[key] || { box: 0 };
    c.box = ok ? Math.min(4, c.box + 1) : 0;
    let due = ok ? E.addDays(E.today(), BOX_GAP[c.box]) : E.today();
    const last = E.addDays(E.examDay(), -1); // 考前一天全部再过一遍
    if (ok && due > last && E.today() < last) due = last;
    c.due = due; c.seen = (c.seen || 0) + 1; srs[key] = c;
    return c;
  };
  /* 今日队列：到期卡片 + 新卡（高概率未掌握文法 + 错题），新卡数按剩余天数平摊 */
  E.reviewQueue = function (srs, mastered, wrong) {
    const today = E.today(), due = [], fresh = [];
    const grammar = E.predictGrammar().slice(0, 60);
    const add = (k, front) => {
      if (srs[k]) { if (srs[k].due <= today) due.push(k); }
      else if (front) fresh.unshift(k); else fresh.push(k);
    };
    grammar.forEach(g => { if (!mastered[g.id]) add('g:' + g.id); });
    Object.keys(wrong).forEach(k => { if (E.findByKey(k.split('#')[0])) add('w:' + k, true); });
    const days = Math.max(1, E.daysLeft() - 1);
    const newToday = Math.max(10, Math.ceil(fresh.length / days));
    return { due, fresh: fresh.slice(0, newToday), totalFresh: fresh.length };
  };

  /* ---------- 合格概率（蒙特卡洛） ---------- */
  function randn() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  E.simulatePass = function (secs, opt) {
    opt = Object.assign({ trials: 20000, sigma0: 4, adjust: 0 }, opt || {});
    const st = secs.map(s => {
      const p = Math.min(0.999, Math.max(0.001, s.acc));
      return { mean: Math.min(60, Math.max(0, p * 60 + opt.adjust)), sd: Math.sqrt(3600 * p * (1 - p) / Math.max(1, s.n) + opt.sigma0 * opt.sigma0) };
    });
    let pass = 0, totalSum = 0; const secOk = st.map(() => 0), hist = new Array(19).fill(0), failBy = { total: 0, sec: 0 };
    for (let t = 0; t < opt.trials; t++) {
      let total = 0, allOk = true;
      st.forEach((s, j) => { const x = Math.round(Math.min(60, Math.max(0, s.mean + s.sd * randn()))); total += x; if (x >= 19) secOk[j]++; else allOk = false; });
      totalSum += total; hist[Math.min(18, Math.floor(total / 10))]++;
      if (total >= 100 && allOk) pass++; else if (!allOk) failBy.sec++; else failBy.total++;
    }
    const T = opt.trials;
    return { pPass: pass / T, expTotal: totalSum / T, secOk: secOk.map(c => c / T), means: st.map(s => s.mean), sds: st.map(s => s.sd), hist: hist.map(c => c / T), failBy: { total: failBy.total / T, sec: failBy.sec / T } };
  };
  E.marginal = function (secs, opt) {
    const base = E.simulatePass(secs, opt).pPass;
    return secs.map((s, j) => E.simulatePass(secs.map((x, k) => k === j ? Object.assign({}, x, { acc: Math.min(1, x.acc + 0.05) }) : x), Object.assign({}, opt, { trials: 10000 })).pPass - base);
  };

  window.ENGINE = E;
})();

/* 回测：近几场的实际答案里，有多少落在当前的必考清单（S+A）里 */
(function () {
  const E = window.ENGINE;
  /* 注意：这是“旧题覆盖”的描述，不是对下一场的预测——
   *   ① 只有 2025-07 是完整的问题5，其余是部分回忆；
   *   ② 部分近期题目本身参与了考点和权重的调整（样本内）；
   *   ③ “敬语、句末语气”这类大类覆盖面宽，和单个句型分开统计（spec = 具体句型，cat = 类别）。 */
  E.backtest = function () {
    const core = new Set(E.coreList().map(g => g.id)), cats = new Set(window.HIST_CATEGORY || []);
    return (window.RECENT_ANSWERS || []).map(s => {
      const spec = s.items.filter(it => core.has(it[2]) && !cats.has(it[2]));
      const cat = s.items.filter(it => cats.has(it[2])); // 宽类别单独复习，视为覆盖（但和具体句型分开计）
      const by = {}; s.items.forEach(it => by[it[1]] = (by[it[1]] || 0) + 1);
      return { s: s.s, complete: s.complete, n: s.items.length, spec: spec.length, cat: cat.length, hit: spec.length + cat.length, specHits: spec.map(it => it[0]), catHits: cat.map(it => it[0]), by };
    });
  };
})();

/* 押题卷：按固定结构组卷（問題1–13，不打乱题目顺序，只打乱选项） */
(function () {
  const E = window.ENGINE;
  E.buildPaper = function (P) {
    return P.sections.map(sec => {
      const qs = [];
      sec.items.forEach(q => {
        const key = E.qkey(sec.src, q);
        if (sec.src === 'passage' || sec.src === 'longread') q.qs.forEach((sq, j) => { const sh = E.shuffleOpts(sq.o, sq.a); qs.push({ sec: sec.src, key: key + '#' + j, raw: Object.assign({ parent: q, n: j + 1 }, sq), o: sh.o, a: sh.a, first: j === 0 }); });
        else if (sec.src === 'order') { const sh = E.shuffleOpts(q.p, q.star); qs.push({ sec: sec.src, key, raw: q, o: sh.o, a: sh.a }); }
        else { const sh = E.shuffleOpts(q.o, q.a); qs.push({ sec: sec.src, key, raw: q, o: sh.o, a: sh.a }); }
      });
      return { key: sec.src, title: sec.title, inst: sec.inst, qs, part: /問題([1-7])\s/.test(sec.title) ? 'lk' : 'rd' };
    });
  };
})();
