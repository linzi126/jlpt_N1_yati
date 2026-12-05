/* JLPT N1 压题系统 — 界面 v3
 * 学习记录（localStorage，键名前缀 n1_）：
 *   history 成绩 / wrong 错题 / srs 复习进度 / mastered 已掌握考点 / passIn 合格计算输入 / packs 题包
 *   qstats 每题作答统计（v3 新增）/ fixed 已攻克错题（v3 新增）/ sprint 冲刺打卡（v3 新增）/ aiNotes AI 分析笔记（v3 新增）
 * 版本更新只会新增键，不会改写或删除已有记录。
 */
(function () {
  const E = window.ENGINE;
  const $ = s => document.querySelector(s);
  const $$ = s => document.querySelectorAll(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pct = (p, d = 0) => (p * 100).toFixed(d) + '%';
  const ul = s => esc(s).replace(/【(.+?)】/g, '<u>$1</u>');
  const GMAP = {}; E.grammarPool().forEach(g => GMAP[g.id] = g);
  const L = window.LIBRARY, ST = window.STRATEGY;
  const SECNAME = { kanji: '漢字読み', context: '文脈規定', para: '言い換え', usage: '用法', grammar: '文法形式', order: '並べ替え', passage: '文章の文法', reading: '読解（短文）', longread: '読解（中長文）', listen: '聴解' };

  let mastered = E.load('mastered', {});
  let history = E.load('history', []);
  let wrong = E.load('wrong', {});
  let srs = E.load('srs', {});
  let qstats = E.load('qstats', {});
  let fixed = E.load('fixed', {});
  let wrongLog = E.load('wrongLog', []);
  let passIn = E.load('passIn', { lk: null, lkN: 40, rd: 60, rdN: 30, ls: 60, lsN: 30, adjust: 0, sigma0: 4 });
  const saveProgress = () => { E.save('wrong', wrong); E.save('qstats', qstats); E.save('fixed', fixed); E.save('srs', srs); };
  const record = (key, ok, g) => {
    E.record(qstats, wrong, fixed, key, ok, g);
    if (ok) delete srs['w:' + key];
  };
  function logWrong(k, p, a, label) {
    wrongLog.push({ k, p, a, label, t: Date.now() });
    E.save('wrongLog', wrongLog);
  }
  // 旧版答对一次后仍在错题本里的题，也按新规则移出。
  let migrated = false;
  for (const key of Object.keys(wrong)) {
    const stat = qstats[key];
    if (!stat || !(stat.streak > 0)) continue;
    delete wrong[key];
    delete srs['w:' + key];
    fixed[key] = stat.last || E.today();
    migrated = true;
  }
  if (migrated) saveProgress();

  /* ---------- 顶部、导航 ---------- */
  $('#examName').textContent = '2026年12月6日（日）· 第2回';
  function tick() {
    const ms = new Date(window.EXAM.date) - new Date();
    if (ms <= 0) { $('#countdown').textContent = '考试日，加油！'; return; }
    const d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.floor(ms % 36e5 / 6e4);
    $('#countdown').textContent = `距开考 ${d}天${h}时${m}分`;
  }
  tick(); setInterval(tick, 30000);

  const TABS = { home: renderHome, predict: renderPredict, exam: renderExamTab, review: renderReview, guide: renderGuide };
  const OLD = { tips: 'guide', strategy: 'guide', library: 'guide:lib', more: 'guide' }; // 旧链接兼容
  $$('#tabs [data-tab]').forEach(b => b.onclick = () => show(b.dataset.tab));
  function show(t, sub) {
    if (OLD[t]) t = OLD[t];
    if (t && t.includes(':')) [t, sub] = t.split(':');
    if (!TABS[t]) t = 'home';
    Player.stop(); closeSheet();
    if (sub) ({ predict: () => pSub = sub, exam: () => eSub = sub, review: () => rSub = sub, guide: () => gSub = sub })[t]?.();
    const nav = t;
    $$('#tabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === nav));
    $$('.tab').forEach(s => s.classList.toggle('on', s.id === 'tab-' + t));
    TABS[t](); window.scrollTo(0, 0);
    try { localStorage.setItem('n1_tab', t); } catch (e) {}
  }
  const subtabs = (cur, list) => `<div class="subtabs">${list.map(([k, t]) => `<button data-sub="${k}" class="${cur === k ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  const bindSub = (root, cb) => $$(root + ' [data-sub]').forEach(b => b.onclick = () => cb(b.dataset.sub));
  const bindGo = root => $$(root + ' [data-go]').forEach(a => a.onclick = e => { e.preventDefault(); e.stopPropagation(); if (a.dataset.go) show(a.dataset.go); });
  const bindG = root => $$(root + ' [data-g]').forEach(r => r.onclick = e => { const c = e.target.closest('input,select,a,button'); if (c && c !== r) return; openGrammar(r.dataset.g); });
  function runAct(act) {
    const [k, v] = act.split(':');
    if (k === 'exam') { show('exam'); startExam(v, null, { predict: '压题卷', random: '随机卷', wrong: '错题卷' }[v]); }
    else if (k === 'only') { show('exam'); startExam('predict', v.split(','), { grammar: '文法专项', 'grammar,order,passage': '文法专项', 'reading,longread': '读解专项', longread: '中文・長文・統合・主張' }[v] || '文字词汇专项'); }
    else if (k === 'final') {
      const reading = v === 'reading';
      const exam = E.buildFinalDrill(v, qstats);
      startExam('core', null, reading ? '读解 25 分钟限时短测' : '文法 15 分钟排查', exam, { limit: reading ? 25 : 15, drill: v });
    }
    else if (k === 'listen') { eSub = 'listen'; lsState = null; show('exam'); }
    else if (k === 'vocab') { show('predict', 'vocab'); vQuiz('open'); }
    else if (k === 'paper') {
      const P = window.PAPER_2612; if (!P) return;
      show('exam'); startExam('paper', null, P.title, E.buildPaper(P), { limit: P.minutes });
    }
    else if (k === 'core') {
      const r = E.buildCoreQuiz(qstats, mastered, v);
      if (!r.n) { alert('必考考点已经全部过关了 🎉'); return; }
      show('exam'); startExam('core', null, v === 'open' ? `必考过关测验（${r.n} 个考点）` : `必考 ${r.n} 考点总复测`, r.exam);
    }
  }

  /* ---------- 底部弹出详情页 ---------- */
  function openSheet(html) {
    const s = $('#sheet'); $('#sheetBody').innerHTML = html; s.classList.add('on'); document.body.classList.add('noscroll'); $('#sheetBody').scrollTop = 0;
  }
  function closeSheet() { const s = $('#sheet'); if (s) { s.classList.remove('on'); document.body.classList.remove('noscroll'); } }
  $('#sheet').onclick = e => { if (e.target.id === 'sheet' || e.target.closest('[data-close]')) closeSheet(); };

  /* ---------- 统计工具 ---------- */
  function lkAcc() {
    if (passIn.lk != null) return { acc: passIn.lk / 100, n: passIn.lkN };
    const recent = history.filter(h => h.lk !== false).slice(-3);
    if (!recent.length) return null;
    const c = recent.reduce((s, h) => s + h.correct, 0), n = recent.reduce((s, h) => s + h.total, 0);
    return { acc: c / n, n };
  }
  function passSecs() {
    const lk = lkAcc() || { acc: 0.6, n: 40 };
    return [{ name: '言語知識', acc: lk.acc, n: lk.n }, { name: '読解', acc: passIn.rd / 100, n: passIn.rdN }, { name: '聴解', acc: passIn.ls / 100, n: passIn.lsN }];
  }
  const trackCounts = () => { const c = { retest: 0, done: Object.keys(fixed).length }; Object.keys(wrong).forEach(k => c[E.trackState(qstats, k)]++); return c; };

  /* ================= 冲刺（首页） ================= */
  function renderHome() {
    const diagnostic = E.load('sprintDiagnostic', null);
    const labels = [['词汇', 25], ['文法', 19], ['读解', 22]];
    $('#tab-home').innerHTML = `
      <div class="card">
        <h2>考前半天 · 笔试冲刺</h2>
        <p><b>先补文法，再稳读解，最后回收词汇错题。</b>今天练能迁移到新题的判断方法：接续、原文证据、固定搭配。</p>
        ${Array.isArray(diagnostic) && diagnostic.length === 3 ? `<div class="row">${labels.map(([label, total], i) => `<span class="tag ${i === 1 ? 'warn' : ''}">${label} ${esc(diagnostic[i])}/${total}</span>`).join('')}</div><p class="muted sm">12 月 5 日 · 2025 年 7 月练习结果</p>` : ''}
        <div class="row"><button type="button" class="btn" data-act="final:grammar">开始 15 分钟文法排查</button><button type="button" class="btn ghost" data-go="predict:rapid">考点速背</button><button type="button" class="btn ghost" data-go="guide:sprint110">考场时间表</button></div>
      </div>
      <div class="card">
        <h2>剩余 150 分钟这样用</h2>
        <div class="tip"><h3>70 分钟 · 文法</h3><p>先做 15 分钟排查，到时自动交卷，分清是句型填空、排序还是篇章接续拖分。再用 20 分钟订正，20 分钟速背易混搭配，15 分钟重做错题。</p><button type="button" class="btn ghost sm" data-go="predict:rapid">打开文法速背</button></div>
        <div class="tip"><h3>40 分钟 · 读解</h3><p>用 25 分钟限时短测，依次做信息检索、短文、中文，到时自动交卷。剩下 15 分钟只回看误选项：是哪句证据、哪个主体、哪条条件不对。</p><button type="button" class="btn ghost sm" data-act="final:reading">开始 25 分钟读解短测</button></div>
        <div class="tip"><h3>25 分钟 · 词汇</h3><p>先重做词汇错题，再背「词＋动词或助词」，例如 見込みがある、暗礁に乗り上げる。读音只复盘曾混淆的长音、促音和浊音。</p><button type="button" class="btn ghost sm" data-go="review:track">打开错题追踪</button></div>
        <div class="tip"><h3>15 分钟 · 收尾</h3><p>遮住答案回忆易混句型和三条读解提醒；确认准考证和路线。今晚留足睡眠。只剩 90 分钟就按文法 45、读解 25、词汇 15、收尾 5 分钟走。</p></div>
      </div>
      <div class="card">
        <h2>明天记住三个节点</h2>
        <p><b>35 分钟切读解 · 100 分钟开始查漏 · 110 分钟交卷。</b>词汇文法卡住就标记，别挤掉读解时间；读解先拿信息检索和有明确证据的题。</p>
        <a href="#" data-go="guide:sprint110">查看完整对策与读解分布 →</a>
      </div>`;
    bindGo('#tab-home');
    $$('#tab-home [data-act]').forEach(button => button.onclick = () => runAct(button.dataset.act));
  }

  /* ---------- 必考 32 考点过关 ---------- */
  const CORE_ST = { fail: ['未过关', 'critical'], todo: ['未检测', 'warning'], pass: ['已过关', 'good'] };
  function coreStats() {
    const list = E.coreList().map(g => Object.assign(g, { st: E.coreStatus(g.id, qstats, mastered) }));
    const c = { list, total: list.length, pass: 0, fail: 0, todo: 0 };
    list.forEach(g => c[g.st]++);
    return c;
  }
  function coreCard(cs) {
    const fails = cs.list.filter(g => g.st === 'fail');
    return `<div class="card core">
      <div class="row between"><h2>必考 ${cs.total} 考点 · 过关进度</h2><a href="#" data-go="predict:core">清单 →</a></div>
      <p class="muted sm">必考核心 + 高概率这 ${cs.total} 个考点，覆盖了押题概率的大头。<b>做对相关题目才算过关</b>，做错会自动退回“未过关”。目标：考前全部过关。</p>
      ${(() => { const bt = E.backtest ? E.backtest() : []; const c = bt.find(b => b.complete); if (!c) return ''; return `<p class="muted sm">旧题对照：唯一完整的一场（${c.s} 问题5，${c.n} 题）中，具体句型命中 ${c.spec} 题，类别（敬语、句末语气等）覆盖 ${c.cat} 题。这只描述旧题，不代表 12 月的命中率，请把清单当作复习优先级。<a href="#" data-go="predict:model">依据</a></p>`; })()}
      <div class="stack" role="img" aria-label="已过关 ${cs.pass}，未过关 ${cs.fail}，未检测 ${cs.todo}">${['pass', 'fail', 'todo'].map(k => cs[k] ? `<i class="st-${CORE_ST[k][1]}" style="flex:${cs[k]}"></i>` : '').join('')}</div>
      <div class="legend">${['pass', 'fail', 'todo'].map(k => `<span><span class="dot st-${CORE_ST[k][1]}"></span>${CORE_ST[k][0]} <b>${cs[k]}</b></span>`).join('')}</div>
      <div class="bigbtns two" style="margin-top:12px">
        <button class="bigbtn" data-core="open" ${cs.fail + cs.todo ? '' : 'disabled'}><b>测未过关的 ${cs.fail + cs.todo} 个</b><span>每个考点 1 题，优先没做过的题</span></button>
        <button class="bigbtn" data-core="all"><b>全部 ${cs.total} 个再测一遍</b><span>考前一天用来最后确认</span></button>
      </div>
      ${fails.length ? `<h3>未过关的考点（点开看讲解）</h3><div class="chips jp">${fails.map(g => `<span class="clk" data-g="${g.id}">${esc(g.pattern)}</span>`).join('')}</div>` : ''}
    </div>`;
  }
  function bindCoreBtns(root) {
    $$(root + ' [data-core]').forEach(b => b.onclick = () => runAct('core:' + b.dataset.core));
    bindG(root);
  }

  /* 考点行（点击打开详情） */
  function grow(g, opts = {}) {
    const ai = !E.params.ai ? '' : g.aiF > 1.001 ? `<span class="ai up" title="${esc(g.aiWhy)}">AI↑</span>` : g.aiF < 0.999 ? `<span class="ai down" title="${esc(g.aiWhy)}">AI↓</span>` : '';
    const RC = { '2607': '26/7出现', '2512': '25/12出现', '2507': '25/7出现', '2412': '24/12出现' };
    return `<div class="grow ${mastered[g.id] ? 'done' : ''}" data-g="${g.id}">
      <div class="grow-main"><b class="jp">${esc(g.pattern)}</b> ${ai}${g.disc ? ' <span class="tag">辨析</span>' : ''}${g.recent ? ` <span class="tag warn">${RC[g.recent] || ''}</span>` : ''}<div class="muted">${esc(g.meaning)}${g.isCat ? '' : ` · <span title="2010–2025 年作正确项 / 作干扰项的次数">正${g.T} 干${g.D}</span>`}</div></div>
      <div class="grow-p">${g.isCat ? '<span class="pval">类别</span>' : `<span class="pval" title="平滑后的“每场作正确项”出现率">${pct(g.p, 1)}</span><div class="pbar"><i style="width:${Math.min(100, g.p / 0.15 * 100)}%"></i></div>`}</div>
      ${opts.heat ? `<select data-heat="${g.id}" title="热度">${[1, 2, 3, 4, 5].map(h => `<option ${h === g.heat ? 'selected' : ''}>${h}</option>`).join('')}</select>` : ''}
      <input type="checkbox" class="mk" data-m="${g.id}" ${mastered[g.id] ? 'checked' : ''} title="已掌握">
    </div>`;
  }
  function bindMastered(root) {
    $$(root + ' [data-m]').forEach(c => { c.onclick = e => e.stopPropagation(); c.onchange = () => {
      if (c.checked) mastered[c.dataset.m] = 1; else delete mastered[c.dataset.m];
      E.save('mastered', mastered); const r = c.closest('.grow,tr'); if (r) r.classList.toggle('done', c.checked);
    }; });
  }

  /* ================= 押题 ================= */
  let pSub = 'rapid', pFilter = { q: '', hideDone: false };
  function renderPredict() {
    $('#tab-predict').innerHTML = subtabs(pSub, [['rapid', '考前速背'], ['forecast', '12月预测'], ['core', '考点清单'], ['vocab', '文字词汇'], ['reading', '读解'], ['onomatope', '拟声拟态词'], ['grammar', '文法分层'], ['listening', '听解'], ['model', '模型说明']]) + '<div id="pbody"></div>';
    bindSub('#tab-predict', s => { pSub = s; renderPredict(); });
    ({ rapid: pRapid, forecast: pForecast, core: pCore, grammar: pGrammar, vocab: pVocab, onomatope: pOnomatope, reading: pReading, listening: pListening, model: pModel })[pSub]();
  }
  function pRapid() {
    const f = E.decemberForecast();
    const picks = f.rank.slice(0, 6);
    const focus = ['bunmatsu', 'keigo', 'jujyu', 'bunmyaku']
      .map(id => f.categories.find(g => g.id === id)).filter(Boolean);
    const contrast = [
      ['原因・转折', 'とあって＝因为特殊情况；とはいえ＝虽说如此；としても＝即使。', 'とあって 后常接实际结果，とはいえ 后要有转折。'],
      ['否定的方向', 'ようがない＝没办法做；わけがない＝不可能；わけではない＝并非。', '没联系方式 → 連絡しようがない。证据表明不可能 → わけがない。'],
      ['授受的方向', 'くださる＝对方为我方做；いただく＝我方承蒙对方做。', '先圈动作是谁做的，再确认主语。'],
    ];
    const card = g => {
      const d = (window.GDETAIL || {})[g.id] || {};
      return `<details class="fc-topic"><summary><b class="jp">${esc(g.pattern)}</b><span>${g.isCategory ? '文法题型方向' : '历史正确项 ' + g.T + ' 次'}</span></summary>
        <div class="fc-body"><p>${esc(g.meaning)}</p>${d.jx ? `<p><b>接续</b> ${esc(d.jx)}</p>` : ''}
          <p class="jp">${esc(g.example)}</p>${d.pit ? `<p><b>易错点</b> ${esc(d.pit)}</p>` : ''}
          <div class="row"><button type="button" class="btn ghost sm" data-gl="${esc(g.id)}">看讲解与例题</button>${E.questionsFor(g.id).length ? `<button type="button" class="btn sm" data-rapid="${esc(g.id)}">测这个考点</button>` : ''}</div>
        </div></details>`;
    };
    $('#pbody').innerHTML = `
      <div class="card"><h2>文法速背 · 先背，再遮答案测</h2>
        <p>每条先回忆「意思＋接续」，再展开核对。历史次数用于排顺序，具体题目以考场为准。</p>
        <div class="row"><button type="button" class="btn" data-rapid="all">测 6 个候选</button><button type="button" class="btn ghost" data-rapid="skills">测敬语与语气</button></div></div>
      <div class="card"><h2>6 个历史高频候选</h2>${picks.map(card).join('')}</div>
      <div class="card"><h2>3 组临场辨析</h2>${contrast.map(([name, meaning, clue]) => `<details class="fc-topic"><summary><b>${name}</b></summary><div class="fc-body"><p>${meaning}</p><p>${clue}</p></div></details>`).join('')}</div>
      <div class="card"><h2>再补常见考法</h2>${focus.map(card).join('')}<p><a href="#" data-go="predict:forecast">查看完整 12 月预测与依据 →</a></p></div>`;
    bindGo('#pbody');
    $$('#pbody [data-rapid]').forEach(button => button.onclick = () => {
      const id = button.dataset.rapid;
      const ids = id === 'all' ? picks.map(g => g.id) : id === 'skills' ? focus.map(g => g.id) : [id];
      const exam = E.buildForecastQuiz(ids, qstats);
      if (exam.length) startExam('core', null, '考前文法速测', exam);
    });
  }

  const ONOMATOPE_GROUPS = [
  [
    "情绪与心理",
    "分清紧张、烦躁和失望。题干出现「落ち着かない」时先想そわそわ，担心挨骂时先想びくびく。",
    [
      [
        "そわそわ",
        "坐立不安、心神不定",
        "発表前からそわそわする",
        "心理不安，不要求真的来回走。"
      ],
      [
        "いらいら",
        "烦躁、焦躁",
        "渋滞でいらいらする",
        "强调烦躁不耐烦。"
      ],
      [
        "びくびく",
        "战战兢兢",
        "叱られないかとびくびくする",
        "担心某种不好的事。"
      ],
      [
        "がっかり",
        "失望、泄气",
        "結果にがっかりする",
        "带「か」并非「ぱ」。常拿来跟下面的「ぐったり」一起区分。"
      ],
      [
        "うんざり",
        "腻烦、受够了",
        "同じ言い訳にうんざりする",
        "强调反复或过量之后的厌烦；「いらいら」强调当下烦躁。"
      ],
      [
        "ほっと",
        "松了一口气",
        "無事だと聞いてほっとする",
        "担忧解除；「はっとする」表示惊觉。"
      ],
      [
        "はっと",
        "猛然一惊、突然意识到",
        "名前を呼ばれてはっとする",
        "侧重人的惊觉；「ぱっと」可描写外部的突然变化。"
      ],
      [
        "ひやり",
        "凉了一下；吓出一身冷汗",
        "車が近づいてひやりとした",
        "经常是短暂的惊险感。"
      ],
      [
        "にこにこ",
        "笑眯眯的",
        "にこにこしながら話す",
        "笑容持续。"
      ]
    ]
  ],
  [
    "态度与动作方式",
    "先圈动词。断る看态度是否明确，やめる看是否彻底停止，閉める看动作是否放轻。",
    [
      [
        "きっぱり",
        "断然、明确地",
        "誘いをきっぱり断る／きっぱりと言い切る",
        "侧重态度明确。和「すっぱりやめる」按动作对象记。"
      ],
      [
        "すっぱり",
        "干脆断掉、彻底停止",
        "たばこをすっぱりやめる",
        "侧重切断或终止，常搭配「やめる」「断つ」。"
      ],
      [
        "あっさり",
        "清淡；轻易；干脆",
        "あっさりした味／申し出をあっさり断る",
        "接「断る」时强调没费周折；「きっぱり」强调态度明确。"
      ],
      [
        "しっかり",
        "牢靠、确实；认真地",
        "ひもをしっかり結ぶ／しっかり確認する",
        "重点是可靠、扎实。"
      ],
      [
        "うっかり",
        "一时疏忽",
        "うっかり約束を忘れる",
        "无意的失误，对照「わざと」。"
      ],
      [
        "こっそり",
        "悄悄地、背着人",
        "こっそり部屋を出る",
        "行为要避人耳目。"
      ],
      [
        "そっと",
        "轻轻地、悄悄地",
        "ドアをそっと閉める",
        "强调动作轻；「こっそり」强调不让人发现。"
      ],
      [
        "じろじろ",
        "盯着反复看",
        "人をじろじろ見る",
        "目光让对方不自在。"
      ],
      [
        "うろうろ",
        "徘徊、转来转去",
        "駅前をうろうろする",
        "有来回移动的动作。"
      ],
      [
        "じっくり",
        "花时间仔细做",
        "じっくり考える",
        "关注时间和深入程度；「しっかり」强调可靠或认真。"
      ],
      [
        "すらすら",
        "顺畅无阻地",
        "英文をすらすら読む",
        "强调过程流畅，常接読む・話す・書く。"
      ],
      [
        "もたもた",
        "磨蹭、动作慢",
        "準備にもたもたする",
        "强调因拖拉而耽搁，和「じっくり」的主动花时间不同。"
      ]
    ]
  ],
  [
    "身体与感受",
    "眠る、疲れる、気分、味等词是主要线索。身体没力是ぐったり，心情失望是がっかり。",
    [
      [
        "ぐっすり",
        "睡得很沉",
        "朝までぐっすり眠る",
        "看到「眠る」时可先想到这个搭配。"
      ],
      [
        "ぐったり",
        "疲惫无力",
        "暑さでぐったりする",
        "身体没力。不要和「がっかり」的心理失望混淆。"
      ],
      [
        "すっきり",
        "清爽；清楚利落",
        "気分がすっきりする／すっきりした説明",
        "困扰被清掉或表达清晰。"
      ],
      [
        "さっぱり",
        "清爽；和否定连用表示完全不",
        "さっぱりした味／さっぱり分からない",
        "有「分からない」等否定线索时，优先理解为完全不懂。"
      ],
      [
        "ぼんやり",
        "模糊；发呆",
        "ぼんやり見える／ぼんやり窓の外を見る",
        "视野不清或注意力不集中，词形没有小「っ」。"
      ],
      [
        "ぱくぱく",
        "大口不停地吃；嘴一张一合",
        "ぱくぱく食べる／口をぱくぱくさせる",
        "记嘴巴反复开合的画面。"
      ]
    ]
  ],
  [
    "密度、分散与变化",
    "先看是塞满、散开还是突然变化。ぎっしり强调密度，ぱんぱん强调撑紧。",
    [
      [
        "ぎっしり",
        "挤得密密实实",
        "棚に本がぎっしり詰まっている",
        "强调密度和空间填满；「ぱんぱん」强调被撑得紧。"
      ],
      [
        "ぱんぱん",
        "绷得很紧；塞得满满的",
        "荷物でかばんがぱんぱんだ",
        "抓容器或身体部位被撑紧的状态。"
      ],
      [
        "ばらばら",
        "分散；不一致",
        "意見がばらばらだ／紙がばらばらになる",
        "侧重各不相同或散成一片；区别「ぱらぱら」的稀疏连续动作。"
      ],
      [
        "ぱっと",
        "一下子、突然；豁然",
        "ぱっと目を開ける／顔がぱっと明るくなる",
        "抓瞬间变化。ぱっとしない则表示不起眼、不怎么样。"
      ],
      [
        "どっと",
        "一下子涌来、爆发",
        "観客がどっと笑う／人がどっと押し寄せる",
        "强调一阵集中爆发或大量涌入。"
      ],
      [
        "きらきら",
        "闪闪发亮",
        "星がきらきら光る",
        "描写视觉上的细小亮光。"
      ]
    ]
  ],
  [
    "声音与天气",
    "看声源、雨势和是否反复。小雨可说ぱらぱら，大雨的连续响声常用ざあざあ。",
    [
      [
        "ぱらぱら",
        "稀疏散落；随手翻阅",
        "雨がぱらぱら降る／本をぱらぱらめくる",
        "少量、零零散散。对照「ざあざあ降る」的大雨。"
      ],
      [
        "ざあざあ",
        "哗哗声",
        "雨がざあざあ降る",
        "声音大且连续，和小雨「ぱらぱら」形成对照。"
      ],
      [
        "ぱちぱち",
        "噼啪声；啪啪拍手",
        "ぱちぱちと拍手する／火がぱちぱちとはぜる",
        "抓反复的短声，既可以是掌声，也可以是火星声。"
      ]
    ]
  ]
];
  const ONOMATOPE_QUIZ = [
  [
    "この説明を読んでも、使い方が（　）分からない。",
    "さっぱり",
    "きっぱり",
    "ぱくぱく",
    "ぱらぱら",
    "「さっぱり＋否定」表示完全不懂。きっぱり常说态度或拒绝。"
  ],
  [
    "彼女は曖昧な返事をせず、その誘いを（　）断った。",
    "きっぱり",
    "さっぱり",
    "ぐっすり",
    "ぱちぱち",
    "「誘いをきっぱり断る」表示态度明确、断然拒绝。"
  ],
  [
    "健康のため、彼はたばこを（　）やめた。",
    "すっぱり",
    "ぱくぱく",
    "そわそわ",
    "ぱんぱん",
    "「すっぱりやめる」强调彻底中止。"
  ],
  [
    "雨が（　）降り始めたが、まだ傘を差すほどではない。",
    "ぱらぱら",
    "ざあざあ",
    "ぱちぱち",
    "にこにこ",
    "「まだ傘を差すほどではない」说明雨量小，ぱらぱら是零散地落。"
  ],
  [
    "面接の順番が近づき、落ち着かなくて（　）している。",
    "そわそわ",
    "ぐっすり",
    "ぱんぱん",
    "さっぱり",
    "「落ち着かない」对应坐立不安。"
  ],
  [
    "子どもは疲れていたらしく、朝まで（　）眠った。",
    "ぐっすり",
    "じろじろ",
    "ぱくぱく",
    "うろうろ",
    "「ぐっすり眠る」表示睡得沉。"
  ],
  [
    "間違って別の資料を送ったことに気づき、（　）とした。",
    "はっ",
    "ぱくぱく",
    "ざあざあ",
    "ぱらぱら",
    "「はっとする」表示猛然意识到或吃惊。这里空格后的「と」已经写在题干。"
  ],
  [
    "赤ちゃんを起こさないように、ドアを（　）閉めた。",
    "そっと",
    "どっと",
    "じろじろ",
    "ぱんぱん",
    "「起こさないように」说明动作要轻，和「そっと閉める」搭配。"
  ]
];

  function pOnomatope() {
    const questions = ONOMATOPE_QUIZ.map(([stem, answer, ...rest]) => {
      const reason = rest.pop();
      return { stem, answer, reason, options: E.shuffle([answer, ...rest]) };
    });
    let correct = 0, answered = 0;
    $('#pbody').innerHTML = `
      <div class="card">
        <h2>拟声拟态词</h2>
        <p>按常见语境归类。做文脈規定时，先看空格修饰哪个动作或状态，再用搭配排除。</p>
        <p class="muted sm">这份词表按 N1 语境与用法练习整理。目前没有完整逐年词汇统计可用来排名。</p>
        <div class="row"><a class="btn" href="#onomatope-quiz">做 8 道语境题</a></div>
      </div>
      <div class="card">
        <h2>按语境与搭配记</h2>
        ${ONOMATOPE_GROUPS.map(([title, rule, words], i) => `<details class="fc-topic" ${i === 0 ? 'open' : ''}>
          <summary><b>${esc(title)}</b><span>${words.length} 个词</span></summary>
          <div class="fc-body"><p>${esc(rule)}</p>
            ${words.map(([word, meaning, example, clue]) => `<div class="tip">
              <h3 class="jp">${esc(word)} <small>${esc(meaning)}</small></h3>
              <p class="jp">${esc(example)}</p><p class="muted sm">${esc(clue)}</p>
            </div>`).join('')}
          </div>
        </details>`).join('')}
        <p class="muted sm"><a href="https://kotoba.ninjal.ac.jp/digest/02/d-02-06/" target="_blank" rel="noopener">国立国语研究所：拟声拟态词的构成</a> · <a href="https://www2.ninjal.ac.jp/Onomatope/50_on/sappari.html" target="_blank" rel="noopener">さっぱり用例</a></p>
      </div>
      <div class="card" id="onomatope-quiz">
        <div class="row between"><h2>语境自测</h2><span id="ono-score" class="muted" role="status">已答 0 / ${questions.length}</span></div>
        ${questions.map((q, i) => `<div class="q" data-ono-question="${i}">
          <p class="jp"><b>${i + 1}.</b> ${esc(q.stem)}</p>
          <div class="row">${q.options.map((option, j) => `<button class="btn ghost sm jp" type="button" data-ono-option="${j}">${esc(option)}</button>`).join('')}</div>
          <p data-ono-result class="muted" aria-live="polite" hidden></p>
        </div>`).join('')}
        <button id="ono-reset" type="button" class="btn ghost">重新测</button>
      </div>`;
    $$('#pbody [data-ono-question]').forEach(box => {
      const q = questions[Number(box.dataset.onoQuestion)];
      const buttons = box.querySelectorAll('[data-ono-option]');
      buttons.forEach(button => button.onclick = () => {
        const selected = q.options[Number(button.dataset.onoOption)];
        const ok = selected === q.answer;
        answered++;
        if (ok) correct++;
        buttons.forEach(b => { b.disabled = true; });
        const result = box.querySelector('[data-ono-result]');
        result.textContent = (ok ? '答对。' : '答案：' + q.answer + '。') + q.reason;
        result.hidden = false;
        $('#ono-score').textContent = `已答 ${answered} / ${questions.length} · 对 ${correct}`;
      });
    });
    $('#ono-reset').onclick = () => { pOnomatope(); $('#onomatope-quiz').scrollIntoView(); };
  }

  /* 12 月出题预测：出题者视角，按大题 */
  function pForecast() {
    const forecast = E.decemberForecast(), paper = window.PAPER_2612;
    const first = forecast.rank.slice(0, 6);
    const more = forecast.rank.slice(6, 18);
    const status = { fail: '最近答错', todo: '未测', pass: '已掌握' };
    const topic = g => {
      const d = (window.GDETAIL || {})[g.id] || {};
      const st = E.coreStatus(g.id, qstats, mastered);
      return `<details class="fc-topic">
        <summary><b class="jp">${esc(g.pattern)}</b><span>${g.isCategory ? '题型方向' : '正确项 ' + g.T + ' 次'} · ${status[st]}</span></summary>
        <div class="fc-body">
          <p>${esc(g.meaning)}</p>
          ${d.jx ? `<p><b>接续</b> <span class="jp">${esc(d.jx)}</span></p>` : ''}
          <p class="jp">${esc(g.example)}</p>
          ${d.pit ? `<p><b>易错点</b> ${esc(d.pit)}</p>` : ''}
          ${!g.isCategory ? `<p class="muted sm">2010–2025 年文法汇总 · 正确项 ${g.T} 次 · 干扰项 ${g.D} 次</p>` : ''}
          <div class="row"><button type="button" class="btn ghost sm" data-gl="${esc(g.id)}">学这个考点</button>${E.questionsFor(g.id).length ? `<button type="button" class="btn sm" data-fc-test="${esc(g.id)}">测这个考点</button>` : ''}</div>
        </div>
      </details>`;
    };
    const skills = [
      { name: '文法・問題5–7', leads: '高频句型 · 敬语授受 · 句末语气 · 篇章接续', detail: '問題5 看接续和句末语气；問題6 先拼固定句型再排修饰语；問題7 判断前后句的转折、补充和因果。', go: 'predict:grammar', act: 'only:grammar,order,passage' },
      { name: '文字词汇・問題1–4', leads: '读音长短 · 固定搭配 · 近义辨析', detail: '练「暗礁に乗り上げる」「歯止めをかける」，区分「見込み／見通し／見積もり」。读音留意长音、促音和浊音。', go: 'predict:vocab', act: 'only:kanji,context,para,usage' },
      { name: '读解・問題8–13', leads: '作者主张 · A/B 观点对照 · 例外条件', detail: '主旨题标出让步后的结论；对照题核对两文各自的立场；信息检索按资格、期限和例外逐项筛选。', go: 'predict:reading', act: 'only:reading,longread' },
      { name: '听解', leads: '最终决定 · 条件变更 · 即時応答', detail: '任务理解先抓谁做什么；听到提案被否决时更新选择。即時応答留意请求、婉拒、反问和敬语方向。站内专项为即時応答。', go: 'predict:listening', act: 'listen' },
    ];
    const sections = (window.PREDICT_2612 || []).filter(item => !item.part.startsWith('問題5'));
    $('#pbody').innerHTML = `
      <div class="card fc-head">
        <h2>2026年12月 N1 出题预测</h2>
        <p class="muted sm">先练下面的高频句型，再按薄弱题型测试。候选依据是历史统计与近期回忆，具体题目以考场为准。</p>
        <div class="fc-chips">${first.map(g => `<button type="button" class="btn ghost sm jp" data-gl="${esc(g.id)}">${esc(g.pattern)}</button>`).join('')}</div>
        <div class="row fc-actions">
          ${first.length ? '<button type="button" class="btn" data-fc-test="first">测高频候选</button>' : ''}
          ${paper ? '<button type="button" class="btn ghost" data-act="paper">做 110 分钟押题卷</button>' : ''}
        </div>
      </div>
      <div class="card">
        <h2>各科先练什么</h2>
        ${skills.map(skill => `<details class="fc-topic"><summary><b>${esc(skill.name)}</b><span>${esc(skill.leads)}</span></summary>
          <div class="fc-body"><p>${esc(skill.detail)}</p><div class="row"><a class="btn ghost sm" href="#" data-go="${skill.go}">学习与例题</a><button type="button" class="btn sm" data-act="${skill.act}">开始专项测试</button></div></div></details>`).join('')}
      </div>
      <div class="card">
        <h2>文法候选详解</h2>
        ${first.map(topic).join('')}
        <details class="fc-topic"><summary><b>展开更多候选</b><span>${more.length} 项</span></summary><div class="fc-body">${more.map(topic).join('')}</div></details>
        <details class="fc-topic"><summary><b>敬语、句末语气与篇章接续</b><span>题型方向</span></summary><div class="fc-body">${forecast.categories.map(topic).join('')}</div></details>
        <details class="fc-topic"><summary><b>高频干扰项</b><span>练近义辨析</span></summary><div class="fc-body">${forecast.contrasts.slice(0, 8).map(topic).join('')}</div></details>
      </div>
      <div class="card">
        <details class="fc-topic"><summary><b>更多大题的考法与候选</b></summary><div class="fc-body">
          ${sections.map(item => `<details class="fc-topic"><summary><b class="jp">${esc(item.part)}</b></summary><div class="fc-body"><p>${esc(item.how.replaceAll('一定是', '常见练法是').replaceAll('几乎都是', '常见的是'))}</p>${item.cand ? `<p><b>候选练习</b> ${esc(item.cand.replace('（概率最高）',''))}</p>` : ''}</div></details>`).join('')}
        </div></details>
        <details class="fc-topic"><summary><b>预测依据</b></summary><div class="fc-body">
          <p>按 ${forecast.sessions} 场文法汇总的正确项次数排序。同次数用同类考点平滑分打破并列，统计未列出的考点不参与本页排序。干扰项单独列作辨析，近期考过的考点保留。题库测试优先选最近答错或没做过的题。</p>
          <p>历史数据来自社区汇总，缺少完整的逐场对照，暂无法验证下一场的命中率。</p>
          <a href="#" data-go="predict:model">模型说明与数据来源</a>
        </div></details>
      </div>`;
    $$('#pbody [data-act]').forEach(button => button.onclick = () => runAct(button.dataset.act));
    $$('#pbody [data-fc-test]').forEach(button => button.onclick = () => {
      const id = button.dataset.fcTest;
      const ids = id === 'first' ? first.map(g => g.id).sort((a, b) => {
        const priority = { fail: 0, todo: 1, pass: 2 };
        return priority[E.coreStatus(a, qstats, mastered)] - priority[E.coreStatus(b, qstats, mastered)];
      }) : [id];
      const exam = E.buildForecastQuiz(ids, qstats);
      if (!exam.length) return;
      show('exam');
      startExam('core', null, id === 'first' ? '12 月高频候选测试' : '考点测试：' + GMAP[id].pattern, exam);
    });
    bindGo('#pbody');
  }

  /* 必考清单：32 个考点，按“未过关 → 未检测 → 已过关”排列，点开就是背诵卡 */
  function pCore() {
    const cs = coreStats();
    const order = { fail: 0, todo: 1, pass: 2 };
    const list = cs.list.slice().sort((a, b) => order[a.st] - order[b.st] || b.p - a.p);
    $('#pbody').innerHTML = coreCard(cs) + list.map(g => {
      const d = (window.GDETAIL || {})[g.id] || {}, n = E.questionsFor(g.id).length;
      return `<details class="card cz cz-${g.st}">
        <summary><div class="cz-h"><span class="tier-badge sm t-${g.tier}">${g.tier}</span><b class="jp">${esc(g.pattern)}</b><span class="pill st-${CORE_ST[g.st][1]}">${CORE_ST[g.st][0]}</span></div>
          <div class="muted sm">${esc(g.meaning)} · 概率 ${pct(g.p, 1)}</div></summary>
        <div class="cz-b">
          ${d.jx ? `<div><span class="muted">接续</span> <span class="jp">${esc(d.jx)}</span></div>` : ''}
          ${d.note ? `<div><span class="muted">要点</span> ${esc(d.note)}</div>` : ''}
          ${d.pit ? `<div><span class="muted">易错</span> ${esc(d.pit)}</div>` : ''}
          <div class="ex jp">${esc(g.example)}</div>
          <div class="row"><button class="btn sm" data-g="${g.id}">做例题（${n}）</button></div>
        </div></details>`;
    }).join('');
    bindCoreBtns('#pbody');
  }
  function pGrammar() {
    const all = E.predictGrammar();
    const list = all.filter(g => (!pFilter.q || (g.pattern + g.meaning + g.example).includes(pFilter.q)) && (!pFilter.hideDone || !mastered[g.id]));
    const open = JSON.parse(JSON.stringify(E.load('tierOpen', { K: 1, S: 1, A: 1 })));
    $('#pbody').innerHTML = `
    <div class="card">
      <h2>文法押题 · 分层</h2>
      <p class="muted">按模型给出的押题分分成 4 层，复习时从上往下推进。押题分综合了历年次数、近期回忆、人工热度和 AI 修正，<b>没有经过统计校准</b>，请当作复习优先级，不要当作命中率。概率综合了 2010–2025 年 31 场的出题次数、近两场回忆版，再加上 AI 对出题规律的判断（<span class="ai up">AI↑</span>/<span class="ai down">AI↓</span> 表示 AI 上调或下调，点开考点可以看理由）。<b>点任意考点</b>可以看讲解、例句和例题。</p>
      <div class="row" style="margin-top:8px"><input type="text" id="pq" placeholder="搜索句型/意思" value="${esc(pFilter.q)}"><label class="muted"><input type="checkbox" id="phide" ${pFilter.hideDone ? 'checked' : ''}> 隐藏已掌握</label></div>
    </div>
    ${E.TIERS.map(t => { const items = list.filter(g => g.tier === t.k), all_t = all.filter(g => g.tier === t.k), dn = all_t.filter(g => mastered[g.id]).length;
      return `<details class="card tier tier-${t.k}" data-tier="${t.k}" ${open[t.k] || pFilter.q ? 'open' : ''}>
        <summary><span class="tier-badge">${t.k}</span><div><b>${t.name}</b> <span class="muted">${all_t.length} 个 · 已掌握 ${dn}</span><div class="muted">${t.desc}${all_t.length ? ` · 概率 ${pct(all_t[all_t.length - 1].p)}–${pct(all_t[0].p)}` : ''}</div></div></summary>
        <div class="glist">${items.map(g => grow(g, { heat: true })).join('') || '<p class="muted">没有匹配的考点</p>'}</div></details>`; }).join('')}
    <div class="row"><button class="btn ghost sm" id="presetheat">恢复默认热度</button><span class="muted">热度（1–5）是先验估计，可以按自己的判断调整。</span></div>`;
    $$('#pbody details[data-tier]').forEach(d => d.ontoggle = () => { const o = E.load('tierOpen', { K: 1, S: 1, A: 1 }); o[d.dataset.tier] = d.open ? 1 : 0; E.save('tierOpen', o); });
    $('#pq').oninput = e => { pFilter.q = e.target.value; clearTimeout(pGrammar._t); pGrammar._t = setTimeout(() => { pGrammar(); const i = $('#pq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 300); };
    $('#phide').onchange = e => { pFilter.hideDone = e.target.checked; pGrammar(); };
    $('#presetheat').onclick = () => { E.save('heatOverride', {}); pGrammar(); };
    $$('#pbody [data-heat]').forEach(s => { s.onclick = e => e.stopPropagation(); s.onchange = () => { const o = E.load('heatOverride', {}); o[s.dataset.heat] = +s.value; E.save('heatOverride', o); pGrammar(); }; });
    bindMastered('#pbody'); bindG('#pbody');
  }

  /* ---------- 考点详情 ---------- */
  function openGrammar(id) {
    const g = E.predictGrammar().find(x => x.id === id); if (!g) return;
    const d = (window.GDETAIL || {})[id] || {};
    const tier = E.TIERS.find(t => t.k === g.tier);
    const conf = L.confusing.filter(c => c[0].split(/[\/／]/).some(p => g.pattern.includes(p.trim().replace(/^～/, ''))));
    const rel = E.questionsFor(id);
    const mine = rel.map(r => qstats[r.key]).filter(Boolean);
    const myN = mine.reduce((s, x) => s + x.n, 0), myOk = mine.reduce((s, x) => s + x.ok, 0);
    openSheet(`
      <div class="sheet-h"><div><span class="tier-badge sm t-${g.tier}">${g.tier}</span> <span class="muted">${tier.name} · ${esc(g.cat)}</span></div><button class="x" data-close>✕</button></div>
      <h2 class="jp big">${esc(g.pattern)}</h2>
      <p class="lead">${esc(g.meaning)}</p>
      <div class="grid3">
        <div class="kpi s"><span>${g.isCat ? '宽类别' : `排名 第 ${g.rank} 位`}</span><b>${g.isCat ? '每场都考' : pct(g.p, 1)}</b><small>${g.isCat ? '经验判断' : '平滑后的每场正确项率'}</small></div>
        <div class="kpi s"><span>历年（31场）</span><b>${g.isCat ? '—' : `${g.T}<small>正确项</small> ${g.D}<small>干扰项</small>`}</b>${g.disc ? '<small>常作干扰项：适合做辨析</small>' : ''}</div>
        <div class="kpi s"><span>我的正确率</span><b>${myN ? pct(myOk / myN) : '—'}</b><small>${myN ? myN + ' 次作答' : '还没做过'}</small></div>
      </div>
      ${d.jx ? `<h3>接续</h3><p class="jp">${esc(d.jx)}</p>` : ''}
      ${d.note ? `<h3>讲解</h3><p>${esc(d.note)}</p>` : ''}
      <h3>例句</h3><p class="jp ex">${esc(g.example)}</p>
      ${d.pit ? `<h3>易错点</h3><p class="note">${esc(d.pit)}</p>` : ''}
      ${conf.length ? `<h3>易混辨析</h3>${conf.map(c => `<p><b class="jp">${esc(c[0])}</b>：${esc(c[1])}</p>`).join('')}` : ''}
      <h3>排名是怎么算的</h3>
      ${g.isCat ? `<p class="muted sm">宽类别不是单个句型，没有逐题的历史次数，不和具体句型争清单名额。${esc(g.catNote || '')}</p>` : `<table class="mini"><tbody>
        <tr><td>作正确项</td><td>${g.hasData ? `${g.T} 次 / 31 场（纯频次 ${pct(g.freq, 1)}）` : '历年统计表里没有这个考点的记录：可能是没考过，也可能是统计表没有收录。暂按 0 次计，分数主要来自同类平均。'}</td></tr>
        <tr><td>作干扰项</td><td>${g.D} 次${g.disc ? '（干扰项比正确项多 → 更适合当辨析题练）' : ''}（不计入分数）</td></tr>
        <tr><td>同类基准</td><td>「${esc(g.cat)}」类平均每场 ${pct(g.base, 1)}</td></tr>
        <tr><td>平滑分数</td><td>(${g.T} + ${E.params.kappa} × ${(g.base * 100).toFixed(1)}%) ÷ (31 + ${E.params.kappa}) = <b>${pct(g.smooth, 1)}</b></td></tr>
        ${g.recent ? `<tr><td>近期回忆</td><td>${({ '2607': '2026年7月', '2512': '2025年12月', '2507': '2025年7月', '2412': '2024年12月' })[g.recent]} 出现过（只作参考，不计入分数）</td></tr>` : ''}
        ${E.params.ai && g.aiF !== 1 ? `<tr><td>AI 修正（实验）</td><td>×${g.aiF} — ${esc(g.aiWhy)}</td></tr>` : ''}
        <tr><td><b>排名</b></td><td><b>第 ${g.rank} 位</b>（${E.params.model === 'freq' ? '纯频次' : '平滑'}模型）</td></tr>
      </tbody></table>`}
      <h3>例题（${rel.length}）</h3>
      ${rel.length ? `<div id="gq">${rel.slice(0, 8).map((r, i) => miniQ(r, i)).join('')}</div>` : '<p class="muted">题库里暂时没有这个考点的例题。可以在「做题 → AI 题包」里让电脑上的 AI 出题。</p>'}
      <h3>真题</h3>
      <p class="muted">官方真题有版权，本应用不收录。上面的例题都是按真题风格写的原创题。官方公开的样题和《公式問題集》可以在 <a href="https://www.jlpt.jp/samples/forlearners.html" target="_blank" rel="noopener">JLPT 官网</a> 获取。</p>
      <div class="row sticky-b"><label class="chk"><input type="checkbox" id="gm" ${mastered[id] ? 'checked' : ''}> 我已掌握这个考点</label><button class="btn ghost" data-close>关闭</button></div>`);
    $('#gm').onchange = e => { if (e.target.checked) mastered[id] = 1; else delete mastered[id]; E.save('mastered', mastered); };
    bindMiniQ('#gq', rel);
  }
  function miniQ(r, i) {
    const q = r.sq || r.q, sec = r.sec;
    let stem, opts, a;
    if (sec === 'order') { stem = `${esc(q.b)} ＿ ＿ ★ ＿ ${esc(q.f)}`; opts = q.p; a = q.star; }
    else if (sec === 'passage') { stem = `<span class="muted">（文章の文法）</span>${esc(r.q.text.slice(0, 60))}…（${+r.key.split('#')[1] + 1}）`; opts = q.o; a = q.a; }
    else { stem = ul(q.s).replace('（　）', '<span class="blank">（　）</span>'); opts = q.o; a = q.a; }
    const sh = E.shuffleOpts(opts, a); r._o = sh.o; r._a = sh.a;
    const st = qstats[r.key];
    return `<div class="q mq" data-i="${i}"><div class="stem">${i + 1}. ${stem}${st ? ` <span class="muted sm">（做过 ${st.n} 次，对 ${st.ok}）</span>` : ''}</div>
      <div class="opts">${sh.o.map((o, j) => `<label data-j="${j}">${j + 1}. ${esc(o)}</label>`).join('')}</div><div class="exp"></div></div>`;
  }
  function bindMiniQ(root, rel) {
    $$(root + ' .mq').forEach(box => {
      const r = rel[+box.dataset.i]; let done = false;
      box.querySelectorAll('label').forEach(l => l.onclick = () => {
        if (done) return; done = true;
        const j = +l.dataset.j, ok = j === r._a;
        box.querySelectorAll('label').forEach(x => { const k = +x.dataset.j; if (k === r._a) x.classList.add('right'); else if (k === j) x.classList.add('bad'); });
        record(r.key, ok, (r.sq || r.q).g); saveProgress();
        if (!ok) logWrong(r.key, r._o[j], r._o[r._a], '考点例题');
        const q = r.sq || r.q;
        box.querySelector('.exp').innerHTML = (ok ? '✔ 正确。' : `✘ 正确答案：${esc(r._o[r._a])}。`) + (q.exp ? ' ' + esc(q.exp) : '') + (r.sec === 'order' ? ` 完整句子：<span class="jp">${esc(q.b + q.p.join('') + q.f)}</span>` : '');
      });
    });
  }

  /* ---------- 必背词汇 120：过关测验 + 卡片背诵 ---------- */
  let vstats = E.load('vstats', {});
  const VL = () => (window.VOCAB || []).map(v => ({ w: v[0], r: v[1], m: v[2], cat: v[3], eq: v[4] }));
  const vStatus = w => { const s = vstats[w]; return !s ? 'todo' : s.streak > 0 ? 'pass' : 'fail'; };
  const vRecord = (w, ok) => { const s = vstats[w] || { n: 0, ok: 0, streak: 0 }; s.n++; if (ok) { s.ok++; s.streak++; } else s.streak = 0; s.last = E.today(); vstats[w] = s; E.save('vstats', vstats); };
  function vocabStats() { const c = { total: 0, pass: 0, fail: 0, todo: 0 }; VL().forEach(v => { c.total++; c[vStatus(v.w)]++; }); return c; }
  /* 读音陷阱：长音、促音、浊音（和真题 漢字読み 的干扰项一样） */
  function readingTraps(r, others) {
    const V = 'かがきぎくぐけげこごさざしじすずせぜそぞただちぢつづてでとどはばひびふぶへべほぼ', vm = {};
    for (let i = 0; i < V.length; i += 2) { vm[V[i]] = V[i + 1]; vm[V[i + 1]] = V[i]; }
    const O = 'おこごそぞとどのほぼもよろょゅうくぐすずつぬふぶむゆる', K = 'かきくけこさしすせそたちつてとぱぴぷぺぽ';
    const out = new Set(), s = [...r];
    s.forEach((c, i) => {
      if (vm[c]) out.add(s.slice(0, i).concat(vm[c], s.slice(i + 1)).join(''));           // 清浊互换
      if (c === 'う' && i > 0) out.add(s.slice(0, i).concat(s.slice(i + 1)).join(''));      // 去掉长音
      if (O.includes(c) && i < s.length - 1 && !'うんっゃゅょぁぃぅぇぉ'.includes(s[i + 1]) && !'ゃゅょ'.includes(c) && (i === 0 || !'う'.includes(s[i - 1]))) out.add(s.slice(0, i + 1).concat('う', s.slice(i + 1)).join('')); // 加长音
      if (c === 'っ') { out.add(s.slice(0, i).concat(s.slice(i + 1)).join('')); out.add(s.slice(0, i).concat('つ', s.slice(i + 1)).join('')); } // 去掉促音
      if (i > 0 && K.includes(c) && s[i - 1] !== 'っ' && s[i - 1] !== 'ん') out.add(s.slice(0, i).concat('っ', s.slice(i)).join('')); // 加促音
    });
    out.delete(r);
    let arr = E.shuffle([...out]).slice(0, 3);
    if (arr.length < 3) E.shuffle(others.filter(x => x !== r && !arr.includes(x))).slice(0, 3 - arr.length).forEach(x => arr.push(x));
    return arr;
  }
  function vQuestion(v, all) {
    const same = E.shuffle(all.filter(x => x.cat === v.cat && x.w !== v.w));
    let type, ans, wrongs;
    if (v.cat === 'kanji') { type = '读音是？'; ans = v.r; wrongs = readingTraps(v.r, all.filter(x => x.r).map(x => x.r)); }
    else if (v.eq && Math.random() < 0.6) { type = '意思最接近的是？（言い換え）'; ans = v.eq; wrongs = E.shuffle(all.filter(x => x.eq && x.eq !== v.eq)).slice(0, 3).map(x => x.eq); }
    else { type = '意思是？'; ans = v.m; wrongs = same.slice(0, 3).map(x => x.m); }
    const sh = E.shuffleOpts([ans].concat(wrongs), 0);
    return { v, type, o: sh.o, a: sh.a };
  }
  let vq = null;
  function vQuiz(mode) {
    const all = VL(), order = { fail: 0, todo: 1, pass: 2 };
    let pool = mode === 'all' ? E.shuffle(all) : E.shuffle(all.filter(v => vStatus(v.w) !== 'pass')).sort((a, b) => order[vStatus(a.w)] - order[vStatus(b.w)]);
    if (!pool.length) { alert('必背词汇已经全部过关了 🎉'); return; }
    vq = { list: pool.slice(0, 20).map(v => vQuestion(v, all)), i: 0, ok: 0, mode };
    vqRender();
  }
  function vqRender() {
    const q = vq.list[vq.i];
    if (!q) {
      const c = vocabStats();
      openSheet(`<div class="sheet-h"><b>必背词汇 · 本轮结果</b><button class="x" data-close>✕</button></div>
        <div class="result-h"><div class="stat">${vq.ok}<small> / ${vq.list.length}</small></div><div class="ring" style="--p:${vq.ok / vq.list.length}"><span>${pct(vq.ok / vq.list.length)}</span></div></div>
        <p>词汇过关：<b>${c.pass}</b> / ${c.total}，未过关 ${c.fail}，未测 ${c.todo}。</p>
        <div class="row sticky-b"><button class="btn" id="vqAgain">${c.fail + c.todo ? '再测未过关的' : '全部再测一轮'}</button><button class="btn ghost" data-close>关闭</button></div>`);
      $('#vqAgain').onclick = () => vQuiz(c.fail + c.todo ? 'open' : 'all');
      if (pSub === 'vocab' && $('#tab-predict').classList.contains('on')) pVocab();
      return;
    }
    openSheet(`<div class="sheet-h"><b>必背词汇</b><span class="muted">${vq.i + 1} / ${vq.list.length} · 对 ${vq.ok}</span><button class="x" data-close>✕</button></div>
      <div class="prog"><i style="width:${vq.i / vq.list.length * 100}%"></i></div>
      <div class="vq-w jp">${esc(q.v.w)}</div><div class="muted center">${esc(window.VOCAB_CAT[q.v.cat])} · ${q.type}</div>
      <div class="opts col" id="vqOpts" style="margin-top:14px">${q.o.map((o, j) => `<label data-j="${j}">${j + 1}. ${esc(o)}</label>`).join('')}</div>
      <div class="exp" id="vqExp"></div><div style="height:16px"></div>`);
    let done = false;
    $$('#vqOpts label').forEach(l => l.onclick = () => {
      if (done) return; done = true;
      const j = +l.dataset.j, ok = j === q.a; if (ok) vq.ok++;
      vRecord(q.v.w, ok);
      $$('#vqOpts label').forEach(x => { const k = +x.dataset.j; if (k === q.a) x.classList.add('right'); else if (k === j) x.classList.add('bad'); });
      $('#vqExp').innerHTML = `${ok ? '✔' : '✘'} <b class="jp">${esc(q.v.w)}</b>${q.v.r ? `（${esc(q.v.r)}）` : ''}：${esc(q.v.m)}${q.v.eq ? `　≈ <span class="jp">${esc(q.v.eq)}</span>` : ''}
        ${q.v.cat === 'kanji' && !ok ? '<div class="muted sm">漢字読み 的干扰项就是长音、促音、浊音的变化，记读音时要特别注意这几处。</div>' : ''}
        <div class="row"><button class="btn wide" id="vqNext">下一题 ▶</button></div>`;
      $('#vqNext').onclick = () => { vq.i++; vqRender(); };
    });
  }
  function vFlash() {
    const list = VL().filter(v => vStatus(v.w) !== 'pass');
    if (!list.length) { alert('必背词汇已经全部过关了 🎉'); return; }
    let i = 0;
    const draw = () => {
      const v = list[i];
      if (!v) { closeSheet(); if (pSub === 'vocab') pVocab(); return; }
      openSheet(`<div class="sheet-h"><b>卡片背诵（未过关 ${list.length}）</b><span class="muted">${i + 1} / ${list.length}</span><button class="x" data-close>✕</button></div>
        <div class="vq-w jp">${esc(v.w)}</div><div class="muted center">${esc(window.VOCAB_CAT[v.cat])}</div>
        <div class="flash"><div class="back" id="vfB" style="display:none"><b class="jp">${esc(v.r || v.w)}</b>　${esc(v.m)}${v.eq ? `<br>≈ <span class="jp">${esc(v.eq)}</span>` : ''}</div></div>
        <div class="row" id="vfBtns"><button class="btn wide" id="vfShow">看答案</button></div><div style="height:16px"></div>`);
      $('#vfShow').onclick = () => { $('#vfB').style.display = ''; $('#vfBtns').innerHTML = '<button class="btn ghost wide" id="vfNo">没记住</button><button class="btn wide" id="vfYes">记住了</button>'; $('#vfNo').onclick = () => { vRecord(v.w, false); i++; draw(); }; $('#vfYes').onclick = () => { vRecord(v.w, true); i++; draw(); }; };
    };
    draw();
  }
  function vocabCard() {
    const c = vocabStats(), all = VL();
    return `<div class="card core">
      <div class="row between"><h2>必背词汇 ${c.total} · 过关进度</h2></div>
      <p class="muted sm">问题1–4 高频词：训读动词、特殊读音、副词和拟态语、片假名、汉语名词。读音题的干扰项按真题出法，<b>专考长音、促音、浊音</b>。答对算过关，答错退回。</p>
      <div class="stack">${['pass', 'fail', 'todo'].map(k => c[k] ? `<i class="st-${CORE_ST[k][1]}" style="flex:${c[k]}"></i>` : '').join('')}</div>
      <div class="legend">${['pass', 'fail', 'todo'].map(k => `<span><span class="dot st-${CORE_ST[k][1]}"></span>${CORE_ST[k][0]} <b>${c[k]}</b></span>`).join('')}</div>
      <div class="bigbtns two" style="margin-top:12px">
        <button class="bigbtn" data-vq="open" ${c.fail + c.todo ? '' : 'disabled'}><b>快速测 20 题</b><span>只测未过关的，答错的优先</span></button>
        <button class="bigbtn" data-vq="flash"><b>卡片背诵</b><span>未过关的词，自己判断记没记住</span></button>
      </div>
      <details style="margin-top:10px"><summary class="muted">查看全部 ${c.total} 个词</summary>
        ${Object.entries(window.VOCAB_CAT).map(([k, name]) => `<h3>${name}</h3><div class="vlist">${all.filter(v => v.cat === k).map(v => `<div class="vrow"><span class="dot st-${CORE_ST[vStatus(v.w)][1]}"></span><b class="jp">${esc(v.w)}</b><span class="jp muted">${esc(v.r)}</span><span>${esc(v.m)}${v.eq ? ` ≈ <span class="jp">${esc(v.eq)}</span>` : ''}</span></div>`).join('')}</div>`).join('')}
      </details>
    </div>`;
  }

  const VOCAB_TYPES = [
    ['問題1 漢字読み', '训读动词/形容词 ≥2 题（～う・～む・～しい）', 0.85, '賄う・阻む・潔い・煩わしい・損なう'],
    ['問題1 漢字読み', '促音/长音/浊音陷阱 ≥1 题', 0.90, '発足（ほっそく）・会釈（えしゃく）・頓挫'],
    ['問題2 文脈規定', '拟声拟态词/副词 ≥1 题', 0.80, 'そわそわ・いちいち・いたって・あたふた'],
    ['問題2 文脈規定', '片假名外来语 ≥1 题', 0.65, 'ノルマ・ニーズ・モチーフ・ブランク'],
    ['問題2 文脈規定', '惯用句/复合动词 ≥1 题', 0.75, '押し切る・実を結ぶ・耳を傾ける'],
    ['問題3 言い換え', '副词替换 ≥2 题', 0.75, 'ことごとく＝すべて・おおむね＝だいたい・とっさに＝瞬間的に'],
    ['問題3 言い換え', '形容词/心理状态词 ≥1 题', 0.70, 'うろたえる＝慌てる・ありきたり＝平凡'],
    ['問題4 用法', '汉语名词（二字熟语）≥2 题', 0.85, '打開・携わる・一環・運用・緻密'],
  ];
  function typeTable(rows) {
    return `<div class="tbl-wrap"><table><thead><tr><th>大题</th><th>预测</th><th>概率</th><th class="hide-sm">例</th></tr></thead><tbody>
      ${rows.map(t => `<tr><td class="jp">${esc(t[0])}</td><td>${esc(t[1])}</td><td><span class="pval">${pct(t[2])}</span><div class="pbar"><i style="width:${t[2] * 100}%"></i></div></td><td class="hide-sm jp muted">${esc(t[3])}</td></tr>`).join('')}
    </tbody></table></div>`;
  }
  function pVocab() {
    const v = E.predictVocab();
    $('#pbody').innerHTML = vocabCard() + `
    <div class="card"><h2>文字词汇：题型押题</h2><p class="muted">N1 词汇量太大，押单个词意义不大；押“会怎么考”更划算。以下是根据近年出题风格的估计。</p>${typeTable(VOCAB_TYPES)}</div>
    <div class="card"><h2>近两场已考词汇（回忆版）</h2><p class="muted">同一个词连续两场都考的情况很少见，但同一系列的词经常考，比如 ～やか 系（すみやか・しなやか・ささやか）、承 系（承諾・承認・継承）。</p>
      ${Object.entries(window.RECENT_VOCAB).map(([k, arr]) => `<h3>${k}</h3><div class="chips jp">${arr.map(w => `<span>${esc(w)}</span>`).join('')}</div>`).join('')}</div>
    <details class="card"><summary><b>本系统词汇题库的出题概率</b> <span class="muted">（${v.length} 个，单个词 1–3%）</span></summary>
      <div class="tbl-wrap" style="margin-top:10px"><table><thead><tr><th>#</th><th>题型</th><th>词</th><th>答案</th><th>概率</th></tr></thead><tbody>
      ${v.map((x, i) => `<tr><td>${i + 1}</td><td><span class="tag">${x.type}</span></td><td class="jp"><b>${esc(x.word)}</b></td><td class="jp">${esc(x.ans)}</td><td>${pct(x.p, 1)}</td></tr>`).join('')}
      </tbody></table></div></details>`;
    $$('#pbody [data-vq]').forEach(b => b.onclick = () => b.dataset.vq === 'flash' ? vFlash() : vQuiz(b.dataset.vq));
  }
  const READ_THEMES = [
    ['科技与人（AI、数字化、信息社会）', 0.70, '2025–2026 年最热的话题，论点通常是“技术本身无罪，关键在人怎么用”'],
    ['语言与沟通（敬语、表达、误解）', 0.55, '日本读解的常见主题'],
    ['学习、教育与成长', 0.55, '“失败的价值”“自主学习”“兴趣与专业”'],
    ['工作方式与社会（老龄化、劳动、地方）', 0.50, '常出现在統合理解（A/B 两篇对比）'],
    ['艺术、创作、读书', 0.45, '长文常见，写作者的感受和价值观'],
    ['科学研究方法与常识的反思', 0.40, '“常识不一定对”“研究需要耐心”'],
    ['环境、自然与人类', 0.35, '比较常规'],
  ];
  const READ_TYPES = [
    ['問題13 情報検索', '公告/广告/规定，问“谁可以/要花多少钱/哪天”', 0.95, '先读题，逐条核对条件'],
    ['問題11 統合理解', 'A、B 两篇对同一话题的观点比较', 0.95, '找“共同点/不同点”，看每篇最后一句'],
    ['問題12 主張理解', '作者最想说的是什么', 0.95, '答案多在最后一段，注意「のではないか」「べきだ」'],
    ['問題8–10', '“下划线部分指的是什么”', 0.85, '往前找指示词指代的内容'],
    ['問題8–10', '“作者为什么这么说”（理由题）', 0.85, '找「から・ため・のは～からだ」'],
  ];
  function pReading() {
    $('#pbody').innerHTML = `
    <div class="card"><h2>读解：主题押题</h2><p class="muted">读解文章押不中原文，但押中话题能帮你熟悉背景词汇和论证套路。概率是“至少有一篇涉及该话题”的主观估计。</p>
      <div class="tbl-wrap"><table><tbody>${READ_THEMES.map(t => `<tr><td>${t[0]}<div class="muted sm">${t[2]}</div></td><td><span class="pval">${pct(t[1])}</span><div class="pbar"><i style="width:${t[1] * 100}%"></i></div></td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><h2>读解：题型押题</h2>${typeTable(READ_TYPES)}<p><a href="#" data-go="guide:read">读解速解法 →</a>　<a href="#" data-act="only:longread">做长篇读解 →</a></p></div>`;
    bindGo('#pbody'); $$('#pbody [data-act]').forEach(a => a.onclick = e => { e.preventDefault(); runAct(a.dataset.act); });
  }
  const LISTEN_TYPES = [
    ['問題1 課題理解', '“接下来先做什么”，最后的决定会推翻前面的提议', 0.95, '听到「やっぱり」「それより」要注意'],
    ['問題2 ポイント理解', '问理由/原因/最在意的点', 0.95, '先看选项，听到“でも/実は”后面是重点'],
    ['問題4 即時応答', '敬语、客套话、反语（「～ばよかったのに」）', 0.90, '本系统的听解练习专门练这个'],
    ['問題4 即時応答', '近两场出现过：～だけある、聞くに聞けない、～を機に', 0.40, '同类表达：～ずにはいられない、～てしかるべき'],
    ['問題5 統合理解', '3 人讨论 + 2 人各自选哪个', 0.95, '必须做笔记，选项 1–4 各写关键词'],
  ];
  function pListening() {
    $('#pbody').innerHTML = `<div class="card"><h2>听解：题型押题</h2>${typeTable(LISTEN_TYPES)}
      <h3>听解技巧</h3><ul>${ST.listen.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <p><a href="#" data-act="listen">去做即時応答练习 →</a></p></div>`;
    $$('#pbody [data-act]').forEach(a => a.onclick = e => { e.preventDefault(); runAct(a.dataset.act); });
  }
  function pModel() {
    const P = E.params;
    const FZ = window.FROZEN_2612, post = E.load('postcheck', {});
    const pool = E.predictGrammar(), cur = pool.filter(g => !g.isCat), byId = {}; pool.forEach(g => byId[g.id] = g);
    $('#pbody').innerHTML = `
    <div class="card">
      <h2>押题排名是怎么算的（v2：正确项次数 + 贝叶斯平滑）</h2>
      <p class="mono">分数 = (作正确项的次数 + κ × 同类基准) ÷ (完整场数 + κ)</p>
      <ul>
        <li><b>只按“作正确项”的次数排名。</b>干扰项次数不进分数，单独标成“辨析”：例如 とはいえ 正 2 / 干 7，适合练辨析；をもって 正 4 / 干 2，正确项候选排得更高。</li>
        <li><b>贝叶斯平滑：</b>用同类考点的平均出现率平滑，只出现过一两次的不会被排得过高，没出现过的也不是 0。κ=8 相当于 8 场考试的先验。</li>
        <li><b>宽类别单独列：</b>敬语、句末语气、授受、文章语法每场几乎都有，但不是单个句型，不占 32 项清单的名额。</li>
        <li><b>不重复计算：</b>2024-12、2025-07、2025-12 已经包含在 2010–2025 汇总里；2026-07 回忆只能确认“出现过”，不能确认“没出现”，所以只作展示，不进分数。</li>
        <li><b>默认关闭：</b>人工热度、AI 修正、近期回避、12 月效应。它们没有经过历史回测验证，只能作为实验选项打开。</li>
        <li><b>暂时做不到：</b>近期加权（每 8 场减半）和按时间顺序的回测（用早期场次预测下一场）都需要<b>逐场</b>数据，现在只有汇总表，所以不提供看起来像、实际上没有意义的版本。</li>
      </ul>
      <div class="row">
        <label>模型 <select id="mModel"><option value="smooth" ${P.model === 'smooth' ? 'selected' : ''}>平滑（默认）</option><option value="freq" ${P.model === 'freq' ? 'selected' : ''}>纯频次（对照）</option></select></label>
        <label>κ <input type="number" id="mKappa" value="${P.kappa}" step="1" min="0"></label>
      </div>
      <details style="margin-top:8px"><summary class="muted">实验选项（未经验证，默认关闭）</summary>
        <div class="row"><label class="chk"><input type="checkbox" id="mAI" ${P.ai ? 'checked' : ''}> AI 修正</label>
        <label>近期回避 26/7 <input type="number" id="mR1" value="${P.r1}" step="0.05"></label><label>25/12 <input type="number" id="mR2" value="${P.r2}" step="0.05"></label>
        <label>25/7 <input type="number" id="mR3" value="${P.r3}" step="0.05"></label><label>24/12 <input type="number" id="mR4" value="${P.r4}" step="0.05"></label></div>
        <p class="muted sm">近期回避填 1 表示关闭。AI 修正的理由见下表。</p>
        <div class="tbl-wrap"><table class="mini"><tbody>${Object.entries(window.AI_JUDGE).sort((a, b) => b[1][0] - a[1][0]).map(([id, [f, why]]) => GMAP[id] ? `<tr data-g="${id}" class="clk"><td class="jp"><b>${esc(GMAP[id].pattern)}</b></td><td><span class="ai ${f >= 1 ? 'up' : 'down'}">×${f}</span></td><td class="muted">${esc(why)}</td></tr>` : '').join('')}</tbody></table></div>
      </details>
      <div class="row" style="margin-top:8px"><button class="btn" id="mSave">保存并重算</button><button class="btn ghost" id="mReset">恢复默认</button></div>
      <p class="muted sm">数据截止：${esc(E.DATA_CUTOFF)}</p>
    </div>
    ${FZ ? `<div class="card">
      <h2>冻结清单（考前固定，考后核对）</h2>
      <p class="muted sm">冻结于 ${esc(FZ.date)} · ${esc(FZ.params)} · ${esc(FZ.cutoff)}。考后照原清单核对，不再改动，这样才能真实检验押题效果。</p>
      <p class="muted sm">考完后，把问题5–7 里实际考到的句型勾上：</p>
      <div class="fz">${FZ.list.map((x, i) => `<label class="fz-row"><input type="checkbox" data-pc="${x.id}" ${post[x.id] ? 'checked' : ''}><span class="muted">${i + 1}</span><span class="jp">${esc(x.pattern)}</span><span class="muted sm">正${x.T} 干${x.D} · ${(x.score * 100).toFixed(1)}%</span></label>`).join('')}</div>
      <div class="row"><label>问题5–7 文法题总数 <input type="number" id="pcTotal" value="${post._total || 19}"></label><label>其中被清单覆盖的题数 <input type="number" id="pcCov" value="${post._cov != null ? post._cov : ''}"></label></div>
      <div id="pcOut" class="muted"></div>
    </div>` : ''}
    <div class="card">
      <h3>近几场问题5 的答案是什么构成（这是押题方向调整的依据）</h3>
      ${(() => { const RA = window.RECENT_ANSWERS || [], bt = E.backtest(), B = ['N1', 'N2N3', '文末', '敬语', '接续'], BN = { N1: '经典 N1 句型', N2N3: 'N2–N3 句型', '文末': '句末语气', '敬语': '敬语・授受', '接续': '接续词' };
        return `<div class="tbl-wrap"><table class="mini"><thead><tr><th>场次</th>${B.map(b => `<th>${BN[b]}</th>`).join('')}<th>具体句型命中</th><th>类别覆盖</th></tr></thead><tbody>${RA.map((s, i) => `<tr><td>${s.s}${s.complete ? '' : '<span class="muted">（部分回忆）</span>'}</td>${B.map(b => `<td class="num">${s.items.filter(it => it[1] === b).length || ''}</td>`).join('')}<td class="num">${bt[i].spec}/${bt[i].n}</td><td class="num">${bt[i].cat}</td></tr>`).join('')}</tbody></table></div>
        <ul class="muted sm"><li>2025年7月 问题5 的 10 个答案里，经典 N1 句型只有 2 个；其余是 N2–N3 句型、句末语气和敬语。2024年12月考生分析也说“N1 文法只出现 2 个”。所以清单加入了“句末语气”类别和近几场实际考过的 N2–N3 句型。</li>
        <li>を受けて 在 2024年12月和2026年7月都出现过，说明刚考过的也会再考，所以“近期回避”已经调弱。</li></ul>
        <div class="note sm"><b>这张表不能用来估计 12 月的命中率：</b>① 只有 2025年7月 是完整的问题5，其余三场是部分回忆；② 这些近期题目本身就参与了考点和权重的调整（样本内）；③ “敬语、句末语气”是覆盖面很宽的大类，和具体句型分开统计。要真正检验押题效果，需要完整的逐场数据，用早期场次去预测下一场，现在的数据还做不到。所以这里的分层和概率请当作<b>复习优先级</b>，不是命中保证。</div>`; })()}
      <h3>数据来源</h3>
      <ul class="muted">
        <li>历年次数：<a href="https://community.bunpro.jp/t/jlpt-n1-past-grammar-points-sorted-by-frequency/198100" target="_blank" rel="noopener">Bunpro 社区 N1 文法频次统计</a>（基于网传真题，非官方）</li>
        <li>2026年7月：<a href="https://johnysenseijp.com/self_view.php?id=332" target="_blank" rel="noopener">抓尼先生回忆版</a>；2025年12月：<a href="https://m.mojidict.com/article/oneFMiIVJu" target="_blank" rel="noopener">MOJi 老师回忆版</a></li>
      </ul>
      <h3>局限</h3><ul class="muted"><li>样本只有 31 场，单个考点的统计误差很大；回忆版不一定准确。</li><li>AI 判断是基于规律的推断，不是内部消息。</li><li>没有人能提前知道真题。分层的用处是决定复习顺序。</li></ul>
    </div>`;
    const pcUpd = () => { const n = FZ.list.filter(x => post[x.id]).length, tot = +$('#pcTotal').value || 0, cov = $('#pcCov').value === '' ? null : +$('#pcCov').value;
      $('#pcOut').innerHTML = `清单命中率：推荐的 ${FZ.list.length} 项里实际出现了 <b>${n}</b> 项（${pct(n / FZ.list.length)}）${cov != null && tot ? `　·　试卷覆盖率：${tot} 道文法题里被清单覆盖 <b>${cov}</b> 道（${pct(cov / tot)}）` : ''}`; };
    if (FZ) { pcUpd(); $$('#pbody [data-pc]').forEach(c => c.onchange = () => { if (c.checked) post[c.dataset.pc] = 1; else delete post[c.dataset.pc]; E.save('postcheck', post); pcUpd(); });
      ['#pcTotal', '#pcCov'].forEach(s => $(s).oninput = () => { post._total = +$('#pcTotal').value; post._cov = $('#pcCov').value === '' ? null : +$('#pcCov').value; E.save('postcheck', post); pcUpd(); }); }
    $('#mSave').onclick = () => { Object.assign(E.params, { model: $('#mModel').value, kappa: Math.max(0, +$('#mKappa').value || 0), r1: +$('#mR1').value || 1, r2: +$('#mR2').value || 1, r3: +$('#mR3').value || 1, r4: +$('#mR4').value || 1, ai: $('#mAI').checked ? 1 : 0, v: 2 }); E.save('params', E.params); pSub = 'grammar'; renderPredict(); };
    $('#mReset').onclick = () => { Object.assign(E.params, E.DEFAULTS); E.save('params', E.DEFAULTS); pModel(); };
    bindG('#pbody');
  }

  /* ================= 做题 ================= */
  let exam = null, examMode = '', examStart = 0, eSub = 'mock';
  function renderExamTab() {
    if (exam) return renderExam(exam.graded);
    $('#tab-exam').innerHTML = subtabs(eSub, [['mock', '模拟卷'], ['listen', '听解练习'], ['pack', 'AI 题包']]) + '<div id="ebody"></div>';
    bindSub('#tab-exam', s => { eSub = s; Player.stop(); renderExamTab(); });
    ({ mock: eMock, listen: eListen, pack: ePack })[eSub]();
  }
  function eMock() {
    const wc = Object.keys(wrong).filter(k => !k.startsWith('listen:')).length;
    const P = window.PAPER_2612, pDone = history.filter(h => h.mode === 'paper');
    $('#ebody').innerHTML = `
    ${P ? `<div class="card paper-card">
      <div class="row between"><h2>${esc(P.title)}</h2><span class="tag accent">110 分钟</span></div>
      <p class="muted sm">按「押题 → 12月预测」组的一整套卷：言語知識 + 読解，問題1–13 共 ${P.sections.reduce((s, x) => s + x.items.reduce((a, q) => a + (q.qs ? q.qs.length : 1), 0), 0)} 题，题型和题量都按真题结构安排，不含听解。建议找一段完整的 110 分钟一口气做完。</p>
      <button class="act-btn primary" id="startPaper"><b>开始押题卷（倒计时 110 分钟）</b><span>${pDone.length ? `已做过 ${pDone.length} 次，最近一次 ${pDone[pDone.length - 1].correct}/${pDone[pDone.length - 1].total}` : '还没做过。做完会分别估算言語知識和読解的分数'}</span></button>
      <p class="muted sm"><a href="#" data-go="predict:forecast">先看出题预测 →</a></p>
    </div>` : ''}
    <div class="card">
      <h2>其他整套模拟</h2>
      <p class="muted">問題1–7（约 44 题）+ 读解按真题结构（問題8–13），每次从题库里重新抽题。</p>
      ${(() => { const st = E.readingStock(), Q = Object.assign({}, E.READ_QUOTA.reading, E.READ_QUOTA.longread), lack = Object.entries(Q).filter(([k, n]) => (st[k] || 0) < n); return lack.length ? `<div class="note sm">读解题库还不够一整套：${lack.map(([k, n]) => `${k} ${st[k] || 0}/${n}`).join('、')}（篇）。整套模拟的读解会偏少，容易低估真实的时间压力。<b>读解的限时练习请用官方题或「押题卷」</b>，也可以在「AI 题包」里补充长文。</div>` : ''; })()}
      <div class="bigbtns">
        <button class="bigbtn" data-mode="predict"><b>概率抽题卷</b><span>按出题概率抽题</span></button>
        <button class="bigbtn" data-mode="random"><b>随机卷</b><span>均匀抽题</span></button>
        <button class="bigbtn" data-mode="wrong" ${wc ? '' : 'disabled'}><b>错题卷</b><span>${wc} 道错题</span></button>
      </div>
    </div>
    <div class="card"><h2>专项练习</h2>
      <div class="bigbtns">
        <button class="bigbtn" data-only="grammar"><b>文法</b><span>問題5 · 30 题</span></button>
        <button class="bigbtn" data-only="kanji,context,para,usage"><b>文字词汇</b><span>問題1–4</span></button>
        <button class="bigbtn" data-only="order"><b>並べ替え</b><span>問題6</span></button>
        <button class="bigbtn" data-only="passage"><b>文章の文法</b><span>問題7</span></button>
        <button class="bigbtn" data-only="reading"><b>短文・情報検索</b><span>読解</span></button>
        <button class="bigbtn" data-only="longread"><b>中文・長文</b><span>統合・主張</span></button>
      </div>
    </div>
    <p class="muted center">做完的成绩、错题和解析都在「复习 → 成绩分析」。</p>`;
    $$('#ebody [data-mode]').forEach(b => b.onclick = () => startExam(b.dataset.mode, null, b.querySelector('b').textContent));
    const sp = $('#startPaper'); if (sp) sp.onclick = () => runAct('paper');
    bindGo('#ebody');
    $$('#ebody [data-only]').forEach(b => b.onclick = () => startExam('predict', b.dataset.only.split(','), b.querySelector('b').textContent + '专项'));
  }
  function startExam(mode, only, label, prebuilt, options = {}) {
    examMode = mode; exam = prebuilt || E.buildExam(mode, only); exam.label = label; exam.only = only;
    exam.limit = options.limit ? options.limit * 60 : 0;
    exam.drill = options.drill;
    examStart = Date.now();
    if (!exam.length) { alert('没有可出的题'); exam = null; return; }
    eSub = 'mock'; $$('.tab').forEach(s => s.classList.toggle('on', s.id === 'tab-exam')); $$('#tabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === 'exam'));
    renderExam(); window.scrollTo(0, 0);
  }
  function stemHTML(q) {
    const r = q.raw;
    if (q.sec === 'usage') return `<b class="jp">${esc(r.w)}</b>`;
    if (q.sec === 'order') return `${esc(r.b)} ${[0, 1, 2, 3].map(k => `<span class="blank">${k === r.star ? '★' : '&nbsp;'}</span>`).join('')} ${esc(r.f)}`;
    if (q.sec === 'passage') return `（${r.n}）`;
    if (q.sec === 'longread') return `問${r.n}　${esc(r.q)}`;
    if (q.sec === 'reading') return esc(r.q);
    return ul(r.s).replace('（　）', '<span class="blank">（　）</span>');
  }
  function preHTML(q) {
    if (q.sec === 'passage' && q.first) return `<div class="passage jp">${esc(q.raw.parent.text)}</div>`;
    if (q.sec === 'longread' && q.first) { const p = q.raw.parent; return `<div class="passage jp"><span class="tag">${esc(p.kind)}</span> <b>${esc(p.title || '')}</b>${p.mins ? ` <span class="muted">· 建议 ${p.mins} 分钟</span>` : ''}<br>${esc(p.text).replace(/\n/g, '<br>')}</div>`; }
    if (q.sec === 'reading') return `<div class="passage jp"><span class="tag">${esc(q.raw.kind)}</span><br>${esc(q.raw.text).replace(/\n/g, '<br>')}</div>`;
    return '';
  }
  function renderExam(graded) {
    let no = 0;
    const total = exam.reduce((s, x) => s + x.qs.length, 0);
    $('#tab-exam').innerHTML = `<div class="examtop"><b>${esc(exam.label)}</b><span class="muted" id="answered">0/${total}</span><span class="muted" id="timer">${exam.limit && !graded ? '剩余 ' + (exam.limit / 60) + ':00' : ''}</span></div>` + exam.map((sec, si) => `
      <div class="card"><h2 class="jp">${sec.title}</h2><p class="muted jp">${sec.inst}</p>
      ${sec.qs.map((q, qi) => { no++; return `${preHTML(q)}
        <div class="q" id="q${no}">
          <div class="stem">${no}. ${stemHTML(q)}</div>
          <div class="opts ${['usage', 'reading', 'longread'].includes(q.sec) ? 'col' : ''}">
            ${q.o.map((o, oi) => { const cls = graded ? (oi === q.a ? 'right' : oi === q.pick ? 'bad' : '') : '';
              return `<label class="${cls}"><input type="radio" name="r-${si}-${qi}" value="${oi}" ${q.pick === oi ? 'checked' : ''} ${graded ? 'disabled' : ''}> ${oi + 1}. ${esc(o)}</label>`; }).join('')}
          </div>
          ${graded ? `<div class="exp">${explain(q)}</div>` : ''}
        </div>`; }).join('')}
      </div>`).join('') + (graded ? `<div class="row"><button class="btn" id="again">返回</button></div>` : `<div class="row"><button class="btn" id="submitExam">交卷</button><button class="btn ghost" id="quitExam">放弃</button></div>`);
    if (graded) { $('#again').onclick = () => { exam = null; renderExamTab(); }; return; }
    const upd = () => { const n = exam.reduce((s, x) => s + x.qs.filter(q => q.pick != null).length, 0); $('#answered').textContent = `已答 ${n}/${total}`; };
    $$('#tab-exam input[type=radio]').forEach(r => r.onchange = () => { const [, si, qi] = r.name.split('-'); exam[si].qs[qi].pick = +r.value; upd(); });
    $('#submitExam').onclick = () => { const left = exam.reduce((s, x) => s + x.qs.filter(q => q.pick == null).length, 0); if (left && !confirm(`还有 ${left} 题没做，确定交卷吗？（考场上一定不要空着）`)) return; gradeExam(); };
    $('#quitExam').onclick = () => { if (confirm('放弃这套题？')) { exam = null; renderExamTab(); } };
    clearInterval(renderExam._t);
    renderExam._t = setInterval(() => {
      const el = $('#timer'); if (!el || !exam) return clearInterval(renderExam._t);
      const s = Math.floor((Date.now() - examStart) / 1000);
      if (exam.limit) {
        const left = exam.limit - s, m = Math.floor(Math.abs(left) / 60), ss = String(Math.abs(left) % 60).padStart(2, '0');
        el.textContent = left >= 0 ? `剩余 ${m}:${ss}` : `超时 ${m}:${ss}`;
        el.classList.toggle('late', left < 600);
        if (left <= 0 && !exam.timeUp) {
          exam.timeUp = true;
          if (exam.drill) { gradeExam(); return; }
          alert('110 分钟到了。考场上这时会收卷，可以交卷看结果，也可以继续做完。');
        }
      } else el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }, 1000);
  }
  function explain(q) {
    const r = q.raw, ok = q.pick === q.a;
    let s = ok ? '✔ 正确。' : `✘ ${q.pick == null ? '未作答。' : ''}正确答案：${q.a + 1}. ${esc(q.o[q.a])}。`;
    if (q.sec === 'order') s += ` 完整句子：<span class="jp">${esc(r.b + r.p.join('') + r.f)}</span>`;
    const g = r.g && GMAP[r.g];
    if (g) s += ` 考点：<a href="#" class="jp" data-gl="${g.id}">${esc(g.pattern)}</a> — ${esc(g.meaning)}。`;
    if (r.exp) s += ' ' + esc(r.exp);
    if (r.tip) s += ' ' + esc(r.tip);
    if (q.sec === 'usage' && !r.exp) s += ' 其他三句都有搭配或语义错误。';
    return s;
  }
  document.addEventListener('click', e => { const a = e.target.closest('[data-gl]'); if (a) { e.preventDefault(); openGrammar(a.dataset.gl); } });
  function gradeExam() {
    if (!exam || exam.graded) return;
    exam.graded = true;
    clearInterval(renderExam._t);
    let correct = 0, total = 0; const per = {}, items = [];
    exam.forEach(sec => {
      per[sec.title] = [0, sec.qs.length];
      sec.qs.forEach(q => {
        total++; const ok = q.pick === q.a;
        if (ok) { correct++; per[sec.title][0]++; }
        record(q.key, ok, q.raw.g); delete srs['w:' + q.key];
        items.push({ k: q.key, ok: ok ? 1 : 0, p: q.pick == null ? '' : q.o[q.pick], a: q.o[q.a] });
      });
    });
    saveProgress();
    const isFull = !exam.only && !['retest', 'similar', 'core'].includes(examMode);
    history.push({ t: Date.now(), mode: examMode, label: exam.label, correct, total, per, lk: isFull, sec: Math.round((Date.now() - examStart) / 1000), items });
    E.save('history', history);
    renderExam(true);
    const wrongN = total - correct;
    // 押题卷：分别估算言語知識（問題1–7）和読解（問題8–13）的得分
    let partHTML = '';
    if (exam.some(s => s.part === 'rd') && exam.some(s => s.part === 'lk')) {
      const part = k => { const ss = exam.filter(s => s.part === k), c = ss.reduce((a, s) => a + s.qs.filter(q => q.pick === q.a).length, 0), n = ss.reduce((a, s) => a + s.qs.length, 0); return { c, n, sc: Math.round(c / n * 60) }; };
      const lk = part('lk'), rd = part('rd');
      const row = (name, p) => `<div class="secrow"><span><b>${name}</b></span><div class="pbar"><i style="width:${p.sc / 60 * 100}%"></i></div><span><b>${p.sc}</b>/60 ${p.sc >= 19 ? '<span class="tag ok">≥19</span>' : '<span class="tag warn">&lt;19</span>'}</span></div>`;
      partHTML = `<h3>估算得分</h3>${row('言語知識', lk)}${row('読解', rd)}
        <p class="muted sm">按正确率线性折算（官方用等化计分，这里只是参考）。两科合计 ${lk.sc + rd.sc}/120；要达到总分 100，聴解还需要约 ${Math.max(19, 100 - lk.sc - rd.sc)} 分。${exam.timeUp ? '<br>⚠ 这次超时了，考场上超时的部分不计分。' : ''}</p>`;
    }
    let drillHTML = '';
    if (exam.drill) {
      const unanswered = items.filter(item => !item.p).length;
      const [reviewFirst] = exam.slice().sort((a, b) => (per[b.title][1] - per[b.title][0]) - (per[a.title][1] - per[a.title][0]));
      const nextStep = {
        grammar: '回看空格前的词形、授受动作的主语，以及句末是在推测还是否定。',
        order: '先找必连的两个词块，再把整句排好并数到 ★。',
        passage: '并读空格前后句，把转折、因果或补充关系说出来。',
        情報検索: '逐项核对资格、日期、费用和例外。',
        短文: '找一句原文证据，核对选项是否偷换主体或把范围说大。',
        中文: '每个错误选项标出和原文冲突的那一处，再换下一题。',
      };
      const advice = unanswered > 0
        ? '先看哪些题来不及做。明天遇到卡住的题先标记，别让它挤掉后面能拿的分。'
        : wrongN && reviewFirst
          ? '优先订正「' + reviewFirst.title + '」。' + (nextStep[reviewFirst.title] || nextStep[reviewFirst.key] || '')
          : '这轮全对。合上解析回忆关键搭配，再去练下一项。';
      drillHTML = `<p><b>${exam.timeUp ? '时间到，已交卷' : '短测结果'}</b> · 答错 ${wrongN - unanswered} · 漏答 ${unanswered}</p><p class="muted">${esc(advice)}</p>`;
    }
    const box = document.createElement('div'); box.className = 'card result';
    box.innerHTML = `<div class="result-h"><div><div class="muted">${esc(exam.label)}</div><div class="stat">${correct}<small> / ${total}</small></div></div><div class="ring" style="--p:${correct / total}"><span>${pct(correct / total)}</span></div></div>
      ${partHTML}
      ${drillHTML}
      ${Object.entries(per).map(([k, v]) => `<div class="secrow"><span class="jp">${k}</span><div class="pbar"><i style="width:${v[0] / v[1] * 100}%"></i></div><span>${v[0]}/${v[1]}</span></div>`).join('')}
      <p class="muted">用时 ${Math.floor((Date.now() - examStart) / 60000)} 分钟。错题已加入「错题追踪」，重做答对后会从待重测移出。</p>
      <div class="row"><button class="btn" id="toPaper">回看试卷和解析</button>${wrongN ? `<button class="btn ghost" id="rtNow">重做 ${wrongN} 道错题</button>` : ''}</div>`;
    $('#tab-exam').prepend(box);
    if ($('#tab-exam').classList.contains('on')) window.scrollTo(0, 0);
    const wk = items.filter(x => !x.ok).map(x => x.k);
    if (wrongN) $('#rtNow').onclick = () => startRetest(wk, '重测：' + exam.label);
    $('#toPaper').onclick = () => { exam = null; openHistory(history.length - 1); };
  }
  function startRetest(keys, label) {
    const paperKeys = keys.filter(k => !k.startsWith('listen:')), listenKeys = keys.filter(k => k.startsWith('listen:'));
    if (paperKeys.length) { show('exam'); startExam('retest', null, label, E.buildRetest(paperKeys)); }
    else if (listenKeys.length) { lsState = null; lsOnly = listenKeys; eSub = 'listen'; show('exam'); }
  }

  /* ---- 听解练习 ----
   * 优先播放预生成音频（男女声、题目+3个回答，和真题一样；数据在 js/listen-audio-data.js）；
   * 没有音频的题（例如新导入的 AI 题包）用手机朗读兜底。 */
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const Player = {
    audio: null, urls: {}, token: 0,
    stop() { this.token++; if (this.audio) { try { this.audio.pause(); } catch (e) {} this.audio = null; } try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (e) {} },
    loadData() {
      if (window.LISTEN_AUDIO_DATA) return Promise.resolve();
      if (!this._loading) this._loading = new Promise((res, rej) => {
        const s = document.createElement('script'); s.src = 'js/listen-audio-data.js';
        s.onload = () => window.LISTEN_AUDIO_DATA ? res() : rej(new Error('音频数据为空'));
        s.onerror = () => { this._loading = null; rej(new Error('音频数据加载失败，请检查网络后重试')); };
        document.head.appendChild(s);
      });
      return this._loading;
    },
    async file(f, rate, onState) {
      this.stop(); const my = this.token;
      try {
        onState('loading');
        if (!this.urls[f]) {
          await this.loadData();
          const b64 = window.LISTEN_AUDIO_DATA[f]; if (!b64) throw new Error('找不到这道题的音频');
          const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
          this.urls[f] = URL.createObjectURL(new Blob([u8], { type: 'audio/mpeg' }));
        }
        if (my !== this.token) return;
        const a = new Audio(this.urls[f]); a.playbackRate = rate || 1; this.audio = a;
        a.onended = () => { if (my === this.token) onState('ended'); };
        a.onerror = () => { if (my === this.token) onState('error', '音频无法播放'); };
        await a.play(); onState('playing');
      } catch (e) {
        if (my !== this.token) return;
        onState('error', e && e.name === 'NotAllowedError' ? '浏览器拦截了自动播放，请再点一次“播放”。' : (e && e.message) || '播放失败');
      }
    },
    voices() {
      return new Promise(res => {
        const vs = speechSynthesis.getVoices(); if (vs.length) return res(vs);
        const t = setTimeout(() => res(speechSynthesis.getVoices()), 1500);
        speechSynthesis.addEventListener('voiceschanged', () => { clearTimeout(t); res(speechSynthesis.getVoices()); }, { once: true });
      });
    },
    async tts(texts, rate, onState) {
      this.stop(); const my = this.token;
      if (!('speechSynthesis' in window)) return onState('error', '这个浏览器不支持语音朗读。');
      const vs = await this.voices();
      const v = vs.find(x => /ja[-_]JP/i.test(x.lang)) || vs.find(x => /^ja/i.test(x.lang));
      if (!v) onState('warn', '手机上没有日语语音，可能读不出来。安卓可以在“设置 → 文字转语音”里安装日语语音数据。');
      await sleep(150); // Chrome 的已知问题：cancel() 后立刻 speak() 会被丢弃
      onState('playing');
      for (let i = 0; i < texts.length; i++) {
        if (my !== this.token) return;
        try {
          await new Promise((res, rej) => {
            const u = new SpeechSynthesisUtterance(texts[i]); Player._u = u; // 保留引用，防止被回收后不播放
            u.lang = 'ja-JP'; u.rate = rate || 1; if (v) u.voice = v;
            let started = false; u.onstart = () => { started = true; };
            u.onend = res; u.onerror = e => rej(new Error(e.error || 'error'));
            speechSynthesis.speak(u); if (speechSynthesis.paused) speechSynthesis.resume();
            setTimeout(() => { if (!started && !speechSynthesis.speaking) rej(new Error('no-start')); }, 4000);
          });
        } catch (e) {
          if (my !== this.token) return;
          return onState('error', e.message === 'not-allowed' ? '浏览器拦截了朗读，请再点一次“播放”。' : '手机无法朗读日语（' + e.message + '）。已显示文字，可以先看文字练习。');
        }
        await sleep(i === 0 ? 900 : 600);
      }
      if (my === this.token) onState('ended');
    },
  };

  let lsState = null, lsOnly = null;
  function eListen(autoplay) {
    if (!lsState) {
      let arr = window.Q_LISTEN.slice();
      if (lsOnly) { const want = new Set(lsOnly); arr = arr.filter(q => want.has(E.qkey('listen', q))); }
      arr = E.shuffle(arr).slice(0, 10);
      lsState = { i: 0, score: 0, retest: !!lsOnly, qs: arr.map(q => {
        const key = E.qkey('listen', q), m = (window.LISTEN_AUDIO || {})[key];
        if (m && m.order && m.order.length === q.o.length) return { raw: q, key, audio: m.f, o: m.order.map(i => q.o[i]), a: m.order.indexOf(q.a) };
        const sh = E.shuffleOpts(q.o, q.a); return { raw: q, key, audio: null, o: sh.o, a: sh.a };
      }) };
      lsOnly = null;
    }
    const st = lsState, q = st.qs[st.i];
    const lw = Object.keys(wrong).filter(k => k.startsWith('listen:')).length;
    if (!q) {
      Player.stop();
      if (st.qs.length) history.push({ t: Date.now(), mode: 'listen', wrongLogged: true, label: st.retest ? '听解错题重测' : '听解 即時応答', correct: st.score, total: st.qs.length, lk: false, items: st.qs.map(x => ({ k: x.key, ok: x.ok ? 1 : 0, p: x.pickText || '', a: x.o[x.a] })) }), E.save('history', history);
      $('#ebody').innerHTML = `<div class="card"><h2>即時応答：${st.score} / ${st.qs.length}</h2><p class="muted">考试中的即時応答有 11–14 题，每题只放一遍。成绩已记入「成绩分析」。</p><div class="row"><button class="btn" id="lsAgain">再来一轮</button>${lw ? `<button class="btn ghost" id="lsWrong">重测听力错题（${lw}）</button>` : ''}</div></div>`;
      $('#lsAgain').onclick = () => { lsState = null; eListen(true); };
      if (lw) $('#lsWrong').onclick = () => { lsState = null; lsOnly = Object.keys(wrong).filter(k => k.startsWith('listen:')); eListen(true); };
      return;
    }
    $('#ebody').innerHTML = `
    <div class="card">
      <div class="row between"><h2>問題4 即時応答</h2><span class="muted">${st.i + 1} / ${st.qs.length}${st.retest ? ' · 错题重测' : ''}</span></div>
      <p class="muted">和真题一样：先听一句话，再听 1–3 三个回答，选出最合适的一个。回答的文字默认隐藏，尽量只靠耳朵作答。${q.audio ? '' : '<br>这道题没有预生成音频，会用手机朗读。'}</p>
      <div class="player"><button class="play" id="lsPlay" aria-label="播放">▶</button><div><div id="lsStatus" class="muted">点 ▶ 开始播放</div><div class="row" style="margin-top:6px"><button class="btn ghost sm" id="lsSlow">慢速</button><button class="btn ghost sm" id="lsStop">停止</button><button class="btn ghost sm" id="lsShow">显示文字</button></div></div></div>
      <div class="stem jp" id="lsText" style="display:none;margin-top:10px">${esc(q.raw.say)}</div>
      <div class="opts col" style="margin-top:12px" id="lsOpts">${q.o.map((o, i) => `<label data-i="${i}"><span class="opt-num">${i + 1}.</span> <span class="lsopt" style="display:none">${esc(o)}</span><span class="lshide muted">（听音频作答）</span></label>`).join('')}</div>
      <div class="exp" id="lsExp"></div>
    </div>
    ${lw && !st.retest ? `<p class="muted center"><a href="#" id="lsWrongLink">只练听力错题（${lw}）</a></p>` : ''}`;
    const reveal = () => { $('#lsText').style.display = ''; $$('#lsOpts .lsopt').forEach(x => x.style.display = ''); $$('#lsOpts .lshide').forEach(x => x.remove()); };
    const onState = (s, msg) => {
      const el = $('#lsStatus'); if (!el) return;
      el.textContent = { loading: '加载音频…', playing: '♪ 播放中…', ended: '播放完毕，请选择答案。', warn: '⚠ ' + msg, error: '⚠ ' + msg }[s] || '点 ▶ 开始播放';
      el.style.color = s === 'error' || s === 'warn' ? 'var(--accent)' : '';
      $('#lsPlay').classList.toggle('on', s === 'playing' || s === 'loading');
      if (s === 'error') reveal();
    };
    const play = rate => q.audio ? Player.file(q.audio, rate, onState) : Player.tts([q.raw.say].concat(q.o.map((o, i) => ['いち。', 'に。', 'さん。'][i] + o)), rate, onState);
    $('#lsPlay').onclick = () => play(1);
    $('#lsSlow').onclick = () => play(q.audio ? 0.8 : 0.75);
    $('#lsStop').onclick = () => { Player.stop(); onState(''); };
    $('#lsShow').onclick = reveal;
    const wl = $('#lsWrongLink'); if (wl) wl.onclick = e => { e.preventDefault(); lsState = null; lsOnly = Object.keys(wrong).filter(k => k.startsWith('listen:')); eListen(true); };
    let answered = false;
    $$('#lsOpts label').forEach(l => l.onclick = () => {
      if (answered) return; answered = true;
      const i = +l.dataset.i, ok = i === q.a; q.ok = ok; q.pickText = q.o[i];
      if (ok) st.score++;
      record(q.key, ok); saveProgress();
      if (!ok) logWrong(q.key, q.pickText, q.o[q.a], st.retest ? '听解错题重测' : '听解 即時応答');
      $$('#lsOpts label').forEach(x => { const j = +x.dataset.i; if (j === q.a) x.classList.add('right'); else if (j === i) x.classList.add('bad'); });
      reveal();
      $('#lsExp').innerHTML = (ok ? '✔ ' : '✘ ') + esc(q.raw.tip) + '<div class="row" style="margin-top:8px"><button class="btn sm" id="lsNext">下一题 ▶</button></div>';
      $('#lsNext').onclick = () => { st.i++; eListen(true); };
    });
    if (autoplay) play(1); // 只在用户点击（下一题/再来一轮）之后自动播放，避免被浏览器拦截
  }

  /* ---- AI 题包 ---- */
  function aiPrompt() {
    const all = E.predictGrammar().filter(g => !g.isCat);
    const weak = weakPoints().slice(0, 8).map(w => w.g.pattern);
    return `请为 2026 年 12 月 JLPT N1 出一套原创练习题，严格按真题风格，只输出 JSON，不要任何解释。
重点考查以下高概率文法（必考核心 + 高概率）：${all.filter(g => g.tier === 'S' || g.tier === 'A').slice(0, 30).map(g => g.pattern).join('、')}；以及敬语、授受、文章语法。${weak.length ? '\n我的薄弱考点（请多出几题）：' + weak.join('、') : ''}
JSON 格式：
{
  "name": "题包名称",
  "grammar": [{"s":"含（　）的句子","o":["选项1","选项2","选项3","选项4"],"a":0,"exp":"中文解析"}],
  "kanji":   [{"s":"用【】标出考词的句子","o":["读音1","读音2","读音3","读音4"],"a":0}],
  "context": [{"s":"含（　）的句子","o":["…","…","…","…"],"a":0}],
  "para":    [{"s":"用【】标出词","o":["…","…","…","…"],"a":0}],
  "usage":   [{"w":"考查词","o":["例句1","例句2","例句3","例句4"],"a":0}],
  "order":   [{"b":"前半句","p":["块1","块2","块3","块4"],"f":"后半句","star":2}],
  "reading": [{"kind":"短文","text":"文章","q":"问题","o":["…","…","…","…"],"a":0,"tip":"解析"}],
  "longread":[{"kind":"中文/長文/統合理解/主張理解","title":"标题","mins":6,"text":"文章（段落用\\n\\n分隔，下划线处用①②标记）","qs":[{"q":"问题","o":["…","…","…","…"],"a":0,"tip":"解析：答案在原文哪里"}]}],
  "listen":  [{"say":"一句口语","o":["回答1","回答2","回答3"],"a":0,"tip":"解析"}]
}
要求：a 为正确选项下标（0 起）；order 的 p 按正确顺序排列，star 为★所在格（0–3）；每题只有一个正确答案；干扰项要像真题一样有迷惑性（绝对化、过度推论、张冠李戴、主体对调）。文法 20 题，其余各 6–8 题；longread 出 3 篇：中文（约500字，3问）、長文或主張理解（约1000字，4问）、統合理解（A/B 各约300字，2问）。`;
  }
  function ePack() {
    const packs = E.load('packs', []);
    $('#ebody').innerHTML = `
    <div class="card">
      <h2>用电脑上的 AI 出新题</h2>
      <ol><li>点“复制出题提示词”（已带上当前高概率考点和你的薄弱考点）。</li><li>粘贴到电脑上的 Claude 或 Codex，让它生成 JSON。</li><li>把 JSON 发到手机，粘贴到下面，点“导入”。</li></ol>
      <div class="row"><button class="btn" id="cpPrompt">复制出题提示词</button></div>
      <textarea id="packIn" rows="7" placeholder="把 AI 生成的 JSON 粘贴到这里，或者选择 .json 文件"></textarea>
      <div class="row"><input type="file" id="packFile" accept=".json,application/json"><button class="btn" id="packImport">导入</button></div>
      <p class="muted" id="packMsg"></p>
    </div>
    <div class="card"><h2>已导入的题包（${packs.length}）</h2>
      ${packs.length ? packs.map((p, i) => `<div class="secscore"><span>${esc(p.name || 'AI题包')} · ${Object.keys(E.PACK_KEYS).reduce((s, k) => s + (p[k] || []).length, 0)} 题</span><button class="btn ghost sm" data-del="${i}">删除</button></div>`).join('') : '<p class="muted">还没有导入题包。</p>'}
      <p class="muted">导入的题会混进模拟卷和专项练习，和内置题重复的会自动去重。听力题没有预生成音频，会用手机朗读。</p>
    </div>`;
    $('#cpPrompt').onclick = () => copyText(aiPrompt(), '提示词已复制');
    $('#packFile').onchange = e => { const f = e.target.files[0]; if (f) f.text().then(t => $('#packIn').value = t); };
    $('#packImport').onclick = () => {
      try {
        const txt = $('#packIn').value.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
        const p = JSON.parse(txt), n = E.validatePack(p);
        packs.push(p); E.save('packs', packs);
        $('#packMsg').textContent = `导入成功：${n} 题。页面会刷新，让新题生效。`;
        setTimeout(() => location.reload(), 900);
      } catch (err) { $('#packMsg').textContent = '导入失败：' + err.message; }
    };
    $$('[data-del]').forEach(b => b.onclick = () => { if (confirm('删除这个题包？（已有的成绩和错题记录不受影响）')) { packs.splice(+b.dataset.del, 1); E.save('packs', packs); location.reload(); } });
  }
  function copyText(t, msg) {
    const done = () => alert(msg);
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(done, fallback); else fallback();
    function fallback() { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { prompt('请手动复制：', t); } ta.remove(); }
  }

  /* ================= 复习 ================= */
  let rSub = 'today', rState = null, trackF = 'retest';
  function renderReview() {
    $('#tab-review').innerHTML = subtabs(rSub, [['today', '今日复习'], ['papers', '历次试卷'], ['track', '错题追踪'], ['wrongLog', '错题记录'], ['stats', '成绩分析'], ['cheat', '速查表']]) + '<div id="rbody"></div>';
    bindSub('#tab-review', s => { rSub = s; rState = null; paperIdx = null; renderReview(); });
    ({ today: rToday, papers: rPapers, track: rTrack, wrongLog: rWrongLog, stats: rStats, cheat: rCheat, wrong: rTrack })[rSub]();
  }
  function cardFront(k) {
    if (k.startsWith('g:')) { const g = GMAP[k.slice(2)]; return g ? `<div class="jp big">${esc(g.pattern)}</div><div class="muted">这个句型是什么意思？</div>` : ''; }
    const key = k.slice(2), q = E.findByKey(key.split('#')[0]); if (!q) return '';
    const sec = key.split(':')[0], sub = key.split('#')[1];
    if (sec === 'passage') return `<details class="muted"><summary>文章の文法 原文</summary><div class="passage jp">${esc(q.text)}</div></details><div>（${+sub + 1}）${q.qs[+sub].o.map(esc).join(' / ')}</div>`;
    if (sec === 'longread') { const sq = q.qs[+sub]; return `<details class="muted"><summary>${esc(q.kind)}「${esc(q.title || '')}」原文</summary><div class="passage jp">${esc(q.text).replace(/\n/g, '<br>')}</div></details><div class="jp">${esc(sq.q)}</div><div class="jp muted">${sq.o.map(esc).join(' / ')}</div>`; }
    if (sec === 'order') return `<div class="jp">${esc(q.b)} ＿ ＿ ★ ＿ ${esc(q.f)}</div><div class="jp muted">${q.p.map(esc).join(' / ')}</div>`;
    if (sec === 'usage') return `<div class="jp big">${esc(q.w)}</div><div class="muted">哪句用法正确？</div>`;
    if (sec === 'listen') return `<div class="jp">🎧 ${esc(q.say)}</div><div class="jp muted">${q.o.map(esc).join(' / ')}</div>`;
    if (sec === 'reading') return `<div class="jp">${esc(q.q)}</div>`;
    return `<div class="jp">${ul(q.s)}</div><div class="jp muted">${q.o.map(esc).join(' / ')}</div>`;
  }
  function cardBack(k) {
    if (k.startsWith('g:')) { const g = GMAP[k.slice(2)]; return `<b>${esc(g.meaning)}</b><br><span class="jp">${esc(g.example)}</span>`; }
    const key = k.slice(2), q = E.findByKey(key.split('#')[0]), sec = key.split(':')[0], sub = key.split('#')[1];
    if (sec === 'longread') { const sq = q.qs[+sub]; return `答案：<b class="jp">${esc(sq.o[sq.a])}</b>${sq.tip ? '<br>' + esc(sq.tip) : ''}`; }
    let ans, gid;
    if (sec === 'passage') { const sq = q.qs[+sub]; ans = sq.o[sq.a]; gid = sq.g; }
    else if (sec === 'order') { ans = q.p[q.star] + '（' + q.b + q.p.join('') + q.f + '）'; gid = q.g; }
    else { ans = q.o[q.a]; gid = q.g; }
    const g = gid && GMAP[gid];
    return `答案：<b class="jp">${esc(ans)}</b>${g ? `<br>考点 <a href="#" class="jp" data-gl="${g.id}">${esc(g.pattern)}</a>：${esc(g.meaning)}` : ''}${q.tip ? '<br>' + esc(q.tip) : ''}${q.exp ? '<br>' + esc(q.exp) : ''}`;
  }
  function rToday() {
    if (!rState) { const q = E.reviewQueue(srs, mastered, wrong); rState = { list: q.due.concat(q.fresh).filter(k => cardFront(k)), i: 0, ok: 0, totalFresh: q.totalFresh }; }
    const st = rState, k = st.list[st.i];
    if (!k) {
      $('#rbody').innerHTML = `<div class="card"><h2>今天的复习完成了 🎉</h2><p>${st.list.length ? `记住 ${st.ok} / ${st.list.length}。` : '今天没有到期的卡片。'}还没开始复习的卡片还有 ${Math.max(0, st.totalFresh - st.list.length)} 张，会自动分配到后面几天。</p>
        <p class="muted">答对的卡片会隔 1 → 2 → 3 天再出现，但最晚都排到 12/5（考前一天）再过一遍；答错的当天会再出现。</p>
        <div class="row"><button class="btn ghost" id="rMore">再加 10 张新卡</button></div></div>`;
      $('#rMore').onclick = () => { const q = E.reviewQueue(srs, mastered, wrong); rState = { list: q.fresh.slice(0, 10).filter(k => cardFront(k)), i: 0, ok: 0, totalFresh: q.totalFresh }; rToday(); };
      return;
    }
    $('#rbody').innerHTML = `<div class="card flash">
      <div class="row between"><span class="muted">${k.startsWith('g:') ? '高频文法' : '错题'}${srs[k] ? ' · 第 ' + (srs[k].seen || 0) + ' 次' : ' · 新卡'}</span><span class="muted">${st.i + 1} / ${st.list.length}</span></div>
      <div class="prog"><i style="width:${st.i / st.list.length * 100}%"></i></div>
      <div class="front">${cardFront(k)}</div>
      <div class="back" id="back" style="display:none">${cardBack(k)}</div>
      <div class="row" id="rBtns"><button class="btn wide" id="rShow">看答案</button></div>
    </div>`;
    $('#rShow').onclick = () => {
      $('#back').style.display = '';
      $('#rBtns').innerHTML = `<button class="btn ghost wide" id="rNo">没记住</button><button class="btn wide" id="rYes">记住了</button>`;
      $('#rNo').onclick = () => grade(false); $('#rYes').onclick = () => grade(true);
    };
    function grade(ok) { E.srsGrade(srs, k, ok); E.save('srs', srs); if (ok) st.ok++; else st.list.push(k); st.i++; rToday(); }
  }

  /* ---- 错题追踪 ---- */
  const STATE = { retest: ['待重测', 'critical', '答错后还没重新做对'], done: ['已掌握', 'good', `连续答对 ${E.MASTER_STREAK} 次，已移出错题本`] };
  let trackSec = '';
  function rTrack() {
    const tc = trackCounts(), picks = lastPicks(), totals = wrongTotals(wrongAttempts());
    const keys = trackF === 'done' ? Object.keys(fixed).sort((a, b) => (fixed[b] || '').localeCompare(fixed[a] || '')) : Object.keys(wrong).filter(k => E.trackState(qstats, k) === trackF).sort((a, b) => (totals.get(b) || 0) - (totals.get(a) || 0));
    const all = keys.map(k => ({ k, A: analyze(k, picks[k]) })).filter(x => x.A);
    const secs = [...new Set(all.map(x => x.A.sec))];
    const list = trackSec ? all.filter(x => x.A.sec === trackSec) : all;
    // 错因分布（只统计“你选错的那个选项”属于哪类陷阱）
    const dist = {}; all.forEach(x => { if (x.A.err) dist[x.A.err.tag] = (dist[x.A.err.tag] || 0) + 1; });
    const distArr = Object.entries(dist).sort((a, b) => b[1] - a[1]), distMax = distArr.length ? distArr[0][1] : 1;
    $('#rbody').innerHTML = `
    <div class="card">
      <h2>错题追踪</h2>
      <p class="muted">展开完整分析查看答案与选项解析。重做答对一次就会移出待重测，历史答错仍可在「错题记录」回看。</p>
      ${masteryBar(tc)}
      <div class="seg">${Object.entries(STATE).map(([k, s]) => `<button data-tf="${k}" class="${trackF === k ? 'on' : ''}"><span class="dot st-${s[1]}"></span>${s[0]} ${tc[k]}</button>`).join('')}</div>
      ${secs.length > 1 ? `<div class="chips filt">${['', ...secs].map(s => `<span class="clk ${trackSec === s ? 'on' : ''}" data-ts="${s}">${s ? SECNAME[s] : '全部题型'}</span>`).join('')}</div>` : ''}
      ${distArr.length ? `<h3>你的错因分布</h3><p class="muted sm">统计的是你选错的那个选项属于哪类陷阱。排在最上面的，就是最该针对练的。</p>
        ${distArr.map(([t, n]) => `<div class="secrow"><span>${esc(t)}</span><div class="pbar"><i style="width:${n / distMax * 100}%"></i></div><span>${n} 题</span></div>`).join('')}` : ''}
      ${trackF !== 'done' && list.length ? `<div class="row"><button class="btn" id="rtAll">重测这 ${list.length} 道题</button><button class="btn ghost" id="rtSim">按这些考点出新题</button></div>` : ''}
    </div>
    ${list.length ? list.map(({ k, A }, i) => { const s = qstats[k], pick = picks[k], v = qView(k, pick, i + 1); if (!v) return '';
      return `<div class="card q pq tq is-bad">
        <div class="row between"><span><span class="tag">${SECNAME[A.sec] || ''}</span>${A.err ? ` <span class="tag warn">${esc(A.err.tag)}</span>` : ''}</span><span><span class="pill st-${STATE[trackF][1]}">${STATE[trackF][0]}</span></span></div>
        ${v.html}
        ${A.err ? `<div class="tq-err"><b>错因：</b>${pick ? `你选了「<span class="jp">${esc(pick)}</span>」—— ` : ''}${esc(A.err.text)}</div>` : ''}
        <details class="xp"><summary>完整分析：答案与选项解析</summary>${analysisHTML(A)}</details>
        <div class="row tq-act"><span class="muted sm">${totals.has(k) ? `累计错 ${totals.get(k)} 次` : '累计次数未记录'}${s ? ` · 作答 ${s.n} 次 · 对 ${s.ok} 次` : ''}${trackF === 'done' ? ` · ${fixed[k]} 掌握` : ''}</span>
          <span><button class="btn ghost sm" data-redo="${k}">重做这题</button>${A.sec !== 'listen' ? ` <button class="btn ghost sm" data-sim="${k}">同考点新题</button>` : ''}</span></div>
      </div>`; }).join('') : `<div class="card"><p class="muted">${trackF === 'retest' ? '没有待重测的题。' : '还没有攻克的错题，去重测吧。'}</p></div>`}`;
    $$('#rbody [data-tf]').forEach(b => b.onclick = () => { trackF = b.dataset.tf; rTrack(); });
    $$('#rbody [data-ts]').forEach(b => b.onclick = () => { trackSec = b.dataset.ts; rTrack(); });
    $$('#rbody .xp').forEach(d => d.ontoggle = () => { if (d.open) d.closest('.pq').classList.add('reveal'); });
    $$('#rbody [data-redo]').forEach(b => b.onclick = () => startRetest([b.dataset.redo], '重做错题'));
    $$('#rbody [data-sim]').forEach(b => b.onclick = () => { const r = E.buildSimilar([b.dataset.sim], qstats); if (!r.total) return alert('题库里暂时没有同考点的新题，可以在「练习 → AI 题包」让电脑上的 AI 出类题。'); startExam('similar', null, '同考点新题', r.exam); });
    const ra = $('#rtAll'); if (ra) ra.onclick = () => startRetest(list.map(x => x.k), '错题重测（' + STATE[trackF][0] + '）');
    const rs = $('#rtSim'); if (rs) rs.onclick = () => { const r = E.buildSimilar(list.map(x => x.k), qstats); if (!r.total) return alert('题库里暂时没有同考点的新题。'); startExam('similar', null, '同考点新题（错题追踪）', r.exam); };
  }
  function masteryBar(tc) {
    const tot = tc.retest + tc.done;
    if (!tot) return '<p class="muted">还没有错题记录。</p>';
    return `<div class="stack" role="img" aria-label="待重测 ${tc.retest}，已掌握 ${tc.done}">${['retest', 'done'].map(k => tc[k] ? `<i class="st-${STATE[k][1]}" style="flex:${tc[k]}" title="${STATE[k][0]} ${tc[k]}"></i>` : '').join('')}</div>
      <div class="legend">${['retest', 'done'].map(k => `<span><span class="dot st-${STATE[k][1]}"></span>${STATE[k][0]} <b>${tc[k]}</b></span>`).join('')}<span class="muted">攻克率 ${pct(tc.done / tot)}</span></div>`;
  }

  /* ---- 成绩分析 ---- */
  function secStats() {
    const m = {};
    Object.entries(qstats).forEach(([k, s]) => { const sec = k.split(':')[0]; m[sec] = m[sec] || { n: 0, ok: 0 }; m[sec].n += s.n; m[sec].ok += s.ok; });
    return Object.entries(m).map(([sec, v]) => ({ sec, name: SECNAME[sec] || sec, n: v.n, ok: v.ok, acc: v.ok / v.n })).sort((a, b) => a.acc - b.acc);
  }
  function weakPoints() {
    const m = {};
    Object.values(qstats).forEach(s => { if (!s.g || !GMAP[s.g]) return; m[s.g] = m[s.g] || { n: 0, ok: 0 }; m[s.g].n += s.n; m[s.g].ok += s.ok; });
    return Object.entries(m).filter(([, v]) => v.ok < v.n).map(([g, v]) => ({ g: GMAP[g], n: v.n, ok: v.ok, acc: v.ok / v.n })).sort((a, b) => a.acc - b.acc || b.n - a.n);
  }
  function trendSVG(hs) {
    const W = 340, H = 150, pl = 30, pr = 10, pt = 12, pb = 22, n = hs.length;
    const x = i => pl + (n === 1 ? (W - pl - pr) / 2 : i * (W - pl - pr) / (n - 1)), y = v => pt + (1 - v) * (H - pt - pb);
    const pts = hs.map((h, i) => [x(i), y(h.correct / h.total)]);
    return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="正确率走势">
      ${[0, .5, 1].map(v => `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${pl - 4}" y="${y(v) + 3}" class="ax" text-anchor="end">${v * 100}%</text>`).join('')}
      <line x1="${pl}" x2="${W - pr}" y1="${y(.6)}" y2="${y(.6)}" class="ref"/><text x="${W - pr}" y="${y(.6) - 4}" class="ax" text-anchor="end">60% 参考线</text>
      ${n > 1 ? `<polyline points="${pts.map(p => p.join(',')).join(' ')}" class="line"/>` : ''}
      ${pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="4" class="pt ${hs[i].lk ? 'full' : ''}"/><circle cx="${p[0]}" cy="${p[1]}" r="14" class="hit" data-hi="${i}"/>`).join('')}
      <text x="${pl}" y="${H - 6}" class="ax">较早</text><text x="${W - pr}" y="${H - 6}" class="ax" text-anchor="end">最近</text>
    </svg>`;
  }
  function rStats() {
    const hs = history.slice(-20), all = Object.values(qstats);
    const N = all.reduce((s, x) => s + x.n, 0), OK = all.reduce((s, x) => s + x.ok, 0);
    const ss = secStats(), wp = weakPoints().slice(0, 8), tc = trackCounts();
    const fmtT = t => new Date(t).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const notes = E.load('aiNotes', []);
    $('#rbody').innerHTML = `
    <div class="grid4">
      <div class="kpi"><span>累计作答</span><b>${N}</b><small>题</small></div>
      <div class="kpi"><span>总正确率</span><b>${N ? pct(OK / N) : '—'}</b><small>&nbsp;</small></div>
      <div class="kpi"><span>待重测</span><b>${tc.retest}</b><small>已移出 ${tc.done}</small></div>
      <div class="kpi"><span>已攻克错题</span><b>${tc.done}</b><small>重做答对</small></div>
    </div>
    <div class="card"><h2>正确率走势</h2>${hs.length ? trendSVG(hs) + `<div class="muted sm" id="trendTip">实心点是整套模拟，空心点是专项、重测或听解。点一个点可以看那次的详情。</div>` : '<p class="muted">还没有做题记录。</p>'}</div>
    <div class="card"><h2>各题型正确率</h2><p class="muted sm">从低到高排列，最上面的就是最该补的。</p>
      ${ss.length ? ss.map(s => `<div class="secrow"><span>${esc(s.name)}</span><div class="pbar"><i style="width:${s.acc * 100}%"></i></div><span>${pct(s.acc)} <small class="muted">${s.ok}/${s.n}</small></span></div>`).join('') : '<p class="muted">还没有数据。</p>'}</div>
    <div class="card"><h2>薄弱考点</h2><p class="muted sm">做错过的文法考点，按正确率从低到高排列。点开可以看讲解和例题，再练一遍。</p>
      ${wp.length ? wp.map(w => `<div class="secrow clk" data-g="${w.g.id}"><span class="jp">${esc(w.g.pattern)}</span><div class="pbar"><i style="width:${w.acc * 100}%"></i></div><span>${pct(w.acc)} <small class="muted">${w.ok}/${w.n}</small></span></div>`).join('') : '<p class="muted">暂时没有薄弱考点。</p>'}</div>
    <div class="card"><h2>错题攻克进度</h2>${masteryBar(tc)}<p><a href="#" data-go="review:track">去重测 →</a></p></div>
    <div class="card"><h2>诊断</h2>${diagnose(ss, wp, tc)}
      <h3>让 AI 分析怎么改</h3>
      <p class="muted">复制下面的提示词，粘贴到电脑上的 Claude 或 Codex。它会根据你的错题找出错误规律，逐题讲解，给出考前几天的改正计划，还会针对薄弱点出一套能直接导入的新题包。</p>
      <div class="row"><button class="btn" id="cpDiag">复制 AI 分析提示词</button></div>
      <textarea id="aiNote" rows="4" placeholder="把 AI 的分析结果粘贴到这里保存，方便在手机上随时看"></textarea>
      <div class="row"><button class="btn ghost sm" id="saveNote">保存分析</button></div>
      ${notes.length ? notes.slice().reverse().map((n, i) => `<details class="note-item"><summary>${esc(n.d)} 的 AI 分析</summary><div class="pre">${esc(n.t)}</div><button class="btn ghost sm" data-dn="${notes.length - 1 - i}">删除</button></details>`).join('') : ''}
    </div>
    <div class="card"><h2>历次记录</h2><p class="muted sm">点一条可以回看原题和自己的答案、逐题查看解析，并生成同考点新题。</p>
      ${history.length ? `<div class="hlist">${history.slice().reverse().map((h, ri) => { const i = history.length - 1 - ri; return `<div class="hrow clk" data-h="${i}"><div><b>${esc(h.label || h.mode)}</b><div class="muted sm">${fmtT(h.t)}</div></div><div class="pbar"><i style="width:${h.correct / h.total * 100}%"></i></div><span>${h.correct}/${h.total}</span></div>`; }).join('')}</div>` : '<p class="muted">还没有记录。</p>'}</div>`;
    $$('#rbody [data-hi]').forEach(c => c.onclick = () => openHistory(history.length - hs.length + +c.dataset.hi));
    $$('#rbody [data-h]').forEach(r => r.onclick = () => openHistory(+r.dataset.h));
    bindG('#rbody'); bindGo('#rbody');
    $('#cpDiag').onclick = () => copyText(diagPrompt(ss, wp, tc), 'AI 分析提示词已复制');
    $('#saveNote').onclick = () => { const t = $('#aiNote').value.trim(); if (!t) return; const n = E.load('aiNotes', []); n.push({ d: E.today(), t }); E.save('aiNotes', n); rStats(); };
    $$('#rbody [data-dn]').forEach(b => b.onclick = () => { if (!confirm('删除这条分析？')) return; const n = E.load('aiNotes', []); n.splice(+b.dataset.dn, 1); E.save('aiNotes', n); rStats(); });
  }
  function diagnose(ss, wp, tc) {
    if (!ss.length) return '<p class="muted">做几套题之后，这里会自动给出诊断。</p>';
    const tips = [];
    const worst = ss.filter(s => s.n >= 3)[0];
    if (worst && worst.acc < 0.7) tips.push(`<b>${worst.name}</b> 是目前最弱的题型（正确率 ${pct(worst.acc)}）。用「做题 → 专项练习」集中练一轮。`);
    const rep = Object.entries(wrong).filter(([, c]) => c >= 2);
    if (rep.length) tips.push(`有 <b>${rep.length}</b> 道题错了 2 次以上，说明没有真正理解。先点开对应考点看讲解，再去「错题追踪」重测。`);
    if (wp.length) tips.push(`薄弱考点集中在：${wp.slice(0, 4).map(w => `<a href="#" class="jp" data-gl="${w.g.id}">${esc(w.g.pattern)}</a>`).join('、')}。`);
    const tot = tc.retest + tc.done;
    if (tot && tc.done / tot < 0.5) tips.push(`错题攻克率只有 ${pct(tc.done / tot)}。考前每天至少重测一轮“待重测”的题。`);
    const core = E.predictGrammar().filter(g => g.tier === 'S'), cd = core.filter(g => mastered[g.id]).length;
    if (cd < core.length) tips.push(`必考核心还有 <b>${core.length - cd}</b> 个没标记掌握，优先过完它们。`);
    return tips.length ? `<ul>${tips.map(t => `<li>${t}</li>`).join('')}</ul>` : '<p>目前状态不错，保持节奏，继续做整套模拟。</p>';
  }
  function diagPrompt(ss, wp, tc) {
    const lines = Object.keys(wrong).slice(0, 30).map((k, i) => {
      const q = E.findByKey(k.split('#')[0]); if (!q) return '';
      const sec = k.split(':')[0], sub = k.split('#')[1]; let stem, ans, g;
      if (sec === 'passage' || sec === 'longread') { const sq = q.qs[+sub]; stem = (sq.q || '（' + (+sub + 1) + '）') + ' 选项：' + sq.o.join(' / '); ans = sq.o[sq.a]; g = sq.g; }
      else if (sec === 'order') { stem = q.b + '＿＿★＿＿' + q.f + ' 选项：' + q.p.join(' / '); ans = q.p[q.star]; g = q.g; }
      else if (sec === 'usage') { stem = '用法：' + q.w; ans = q.o[q.a]; }
      else if (sec === 'listen') { stem = '（听解）' + q.say + ' 选项：' + q.o.join(' / '); ans = q.o[q.a]; }
      else { stem = (q.s || q.q) + ' 选项：' + q.o.join(' / '); ans = q.o[q.a]; g = q.g; }
      const mine = [...history].reverse().flatMap(h => h.items || []).find(x => x.k === k);
      return `${i + 1}. [${SECNAME[sec]}] ${stem}\n   我的答案：${mine && mine.p ? mine.p : '（未记录）'}　正确答案：${ans}${g && GMAP[g] ? '　考点：' + GMAP[g].pattern : ''}　累计错 ${wrong[k]} 次`;
    }).filter(Boolean).join('\n');
    return `我在准备 2026 年 12 月 6 日的 JLPT N1，离考试还有 ${E.daysLeft()} 天。下面是我在练习系统里的做题数据，请帮我分析：
1）找出我的错误规律（知识点没掌握、混淆了相似句型、被哪类干扰项骗了、读题方法问题等），按影响大小排序；
2）逐题讲清楚为什么错、正确答案为什么对、以后怎么快速判断；
3）给出到考试为止每天的改正计划（每天 1–2 小时）；
4）针对我的薄弱考点，按下面的 JSON 格式出一套新题（文法 15 题，其余题型按需要），我会导入手机练习。

【各题型正确率】
${ss.map(s => `${s.name}：${pct(s.acc)}（${s.ok}/${s.n}）`).join('\n')}

【薄弱文法考点】
${wp.slice(0, 10).map(w => `${w.g.pattern}（${w.g.meaning}）：${pct(w.acc)}（${w.ok}/${w.n}）`).join('\n') || '无'}

【错题攻克】待重测 ${tc.retest}，已攻克 ${tc.done}

【错题明细（最多 30 道）】
${lines || '无'}

【新题 JSON 格式】
${aiPrompt().split('JSON 格式：')[1]}`;
  }
  /* ================= 错题分析：逐项解析与错因 ================= */
  /* 读音陷阱分类：把错误读音和正确读音比较 */
  function kanaTrap(ans, o) {
    const V = 'かがきぎくぐけげこごさざしじすずせぜそぞただちぢつづてでとどはばひびふぶへべほぼぱば', dv = {};
    for (let i = 0; i < V.length; i += 2) { dv[V[i + 1]] = V[i]; }
    const plain = s => [...s].map(c => dv[c] || c).join('');
    if (o.length === ans.length && plain(o) === plain(ans)) {
      const i = [...o].findIndex((c, k) => c !== [...ans][k]);
      return ['浊音陷阱', `把「${[...ans][i]}」换成了「${[...o][i]}」（清音、浊音互换）。`];
    }
    if (o.replace(/[うい]/g, '') === ans.replace(/[うい]/g, '')) return ['长音陷阱', o.length > ans.length ? '多加了长音「う」。' : '少了长音「う」。'];
    if (o.replace(/[っつ]/g, '') === ans.replace(/[っつ]/g, '')) return ['促音陷阱', o.includes('っ') && !ans.includes('っ') ? '多加了促音「っ」。' : '少了促音「っ」（或写成了「つ」）。'];
    if (o.replace(/[ゃゅょ]/g, m => ({ ゃ: 'や', ゅ: 'ゆ', ょ: 'よ' })[m]) === ans.replace(/[ゃゅょ]/g, m => ({ ゃ: 'や', ゅ: 'ゆ', ょ: 'よ' })[m])) return ['拗音陷阱', '大小写的「ゃゅょ」搞混了。'];
    return ['读音混淆', '这是另一种读法（或别的词的读音）。'];
  }
  function analyze(key, pick) {
    const base = key.split('#')[0], sec = base.split(':')[0], sub = key.split('#')[1], q = E.findByKey(base);
    if (!q) return null;
    const sq = sub != null && q.qs ? q.qs[+sub] : q;
    const orig = sec === 'order' ? q.p : sq.o, ans = sec === 'order' ? q.p[q.star] : sq.o[sq.a];
    const g = sq.g && GMAP[sq.g], d = g ? ((window.GDETAIL || {})[g.id] || {}) : {};
    const A = { sec, opts: [], g, d, basis: sq.tip || sq.exp || '' };
    const opt = (t, note, tag) => A.opts.push({ t, note, tag: tag || '', ans: t === ans, pick: t === pick });
    if (sec === 'kanji') {
      const w = (q.s.match(/【(.+?)】/) || [])[1];
      orig.forEach(o => { if (o === ans) opt(o, `正确读音：${w}（${ans}）。`); else { const [t, n] = kanaTrap(ans, o); opt(o, n, t); } });
    } else if (sec === 'para') {
      const w = (q.s.match(/【(.+?)】/) || [])[1];
      orig.forEach(o => o === ans ? opt(o, `「${w}」≈「${ans}」，代入原句意思不变。`) : opt(o, `意思和「${w}」不同，代入后句子意思变了。`, '近义辨析'));
    } else if (sec === 'context') {
      orig.forEach(o => {
        const v = VL().find(x => x.w === o);
        opt(o, o === ans ? `代入：${q.s.replace(/（\s*）/, '【' + ans + '】')}` : '');
        if (v) A.opts[A.opts.length - 1].meaning = v.m;
      });
    } else if (sec === 'usage') {
      const W = (window.WHY_USAGE || {})[q.w] || [];
      orig.forEach((o, i) => o === ans ? opt(o, '用法正确。') : opt(o, W[i] || '搭配或语义不对。', /形近|同音/.test(W[i] || '') ? '形近词混淆' : '用法搭配'));
    } else if (sec === 'grammar' || sec === 'passage') {
      const C = window.CONN || {}, isConn = sec === 'passage' && orig.some(o => C[o]);
      orig.forEach(o => {
        const pg = optMeaning(o);
        if (o === ans) opt(o, isConn ? `${C[o]}，和前后文的关系一致。` : g ? `「${g.pattern}」：${g.meaning}，放进句子意思通顺。` : '放进句子语法和意思都通顺。');
        else if (isConn && C[o]) opt(o, `「${o}」表示${C[o]}，和这里前后文的关系不符。`, '逻辑关系判断错');
        else if (pg) opt(o, `「${o}」是 ${pg.pattern}，意思是“${pg.meaning}”，放在这里意思不通。`, '句型意思混淆');
        else if ((window.EXPR || {})[o]) opt(o, `「${o}」意思是“${window.EXPR[o]}”，和这里前后文的关系或语气不符。`, '句型意思混淆');
        else opt(o, `「${o}」放进句子后，语法或意思不通。`, g && (g.id === 'keigo' || g.id === 'jujyu') ? '敬语・授受方向错' : '形式不熟');
      });
    } else if (sec === 'order') {
      A.basis = `完整句子：「${q.b}${q.p.join('')}${q.f}」${A.basis ? '。' + A.basis : ''}`;
      orig.forEach((o, i) => o === ans ? opt(o, `在第 ${i + 1} 格，正好是★的位置。`) : opt(o, `在第 ${i + 1} 格，不在★的位置。`, '语序判断错'));
    } else if (sec === 'reading' || sec === 'longread') {
      const W = (window.WHY_READ || {})[ans] || [];
      orig.forEach((o, i) => { if (o === ans) opt(o, '与原文一致。'); else { const n = W[i] || '与原文不符。', m = n.match(/【(.+?)】/); opt(o, n.replace(/【.+?】/, '').trim() || '与原文不符。', m ? m[1] : '与原文不符'); } });
    } else if (sec === 'listen') {
      orig.forEach(o => o === ans ? opt(o, sq.tip || '回应了说话人的意图。') : opt(o, '和说话人的意图对不上（常见的是重复了原句里的词，但意思不对）。', '没听出意图'));
    }
    const details = Array.isArray(sq.analysis) && sq.analysis.length === orig.length &&
      sq.analysis.every(item => item && typeof item.meaning === 'string' && item.meaning.trim() &&
        typeof item.reason === 'string' && item.reason.trim());
    if (details) {
      A.opts.forEach((option, index) => {
        option.meaning = sq.analysis[index].meaning;
        option.usage = typeof sq.analysis[index].usage === 'string' ? sq.analysis[index].usage : '';
        option.note = sq.analysis[index].reason;
      });
    }
    A.incomplete = !details || A.opts.some(option => !option.usage);
    A.key = key;
    A.pick = pick || '';
    const p = A.opts.find(x => x.pick && !x.ans);
    A.err = !pick ? { tag: '未作答', text: '这道题没有作答。考场上任何一题都要猜一个，答错不扣分。' } : p ? { tag: p.tag || '错误', text: p.note } : null;
    return A;
  }
  document.addEventListener('click', event => {
    const button = event.target.closest('button[data-copy-analysis]');
    if (!button) return;
    const [base, sub] = button.dataset.copyAnalysis.split('#');
    const sec = base.split(':')[0], q = E.findByKey(base);
    const sq = sub == null ? q : q?.qs?.[Number(sub)];
    if (!sq) return;
    const stem = sec === 'order'
      ? q.b + q.p.map((_, i) => i === q.star ? ' ★ ' : ' ＿＿ ').join('') + q.f
      : sec === 'usage' ? '选择「' + sq.w + '」的正确用法'
      : sq.s || sq.q || sq.say || `文章空格（${Number(sub) + 1}）`;
    const options = sec === 'order' ? q.p : sq.o;
    const answer = options[sec === 'order' ? q.star : sq.a];
    const prompt = [
      '请用中文讲解这道 JLPT N1 题。请逐个引用日语选项，分别说明中文意思、固定搭配或语法接续（附日语例句），以及本题为什么选或排除。请引用决定答案的题干或原文，指出我的选择错在哪里。遇到整句选项，请翻译整句并说明关键表达；如题目存在多解，请指出依据。',
      q.text ? '原文：' + q.text : '',
      '题目：' + stem,
      ...options.map((option, index) => `${index + 1}. ${option}`),
      '题库答案：' + answer,
      '我的选择：' + (button.dataset.analysisPick || '未作答'),
    ].filter(Boolean).join('\n');
    copyText(prompt, 'AI 提示词已复制');
  });
  function analysisHTML(A) {
    if (!A) return '<p class="muted">找不到这道题的数据。</p>';
    return `<div class="an">
      ${A.basis ? `<div class="an-sec"><h4>答案依据</h4><p>${esc(A.basis)}</p></div>` : ''}
      <div class="an-sec"><h4>答案与选项解析</h4>${A.opts.map(o => `<div class="an-opt ${o.ans ? 'ok' : 'ng'} ${o.pick ? 'mine' : ''}">
        <div class="an-o"><b>${o.ans ? '✔' : '✘'}</b> <span class="jp">${esc(o.t)}</span>${o.pick ? ' <span class="tag warn">你的选择</span>' : ''}${!o.ans && o.tag ? ` <span class="tag">${esc(o.tag)}</span>` : ''}</div>
        <div class="an-n">${o.meaning ? `<div><b>中文意思</b> ${esc(o.meaning)}</div>` : ''}
        ${o.usage ? `<div><b>常见搭配或接续</b> <span class="jp">${esc(o.usage)}</span></div>` : ''}
        ${o.note ? `<div>${o.meaning && o.usage ? `<b>${o.ans ? '为什么选' : '为什么排除'}</b> ` : ''}${esc(o.note)}</div>` : ''}</div></div>`).join('')}</div>
      ${A.incomplete ? '<p class="muted sm">本题部分选项暂缺详细释义、搭配或接续。</p>' : ''}
      <div class="an-sec"><button type="button" class="btn ghost sm" data-copy-analysis="${esc(A.key)}" data-analysis-pick="${esc(A.pick)}">复制 AI 提示词</button></div>
      ${A.g ? `<div class="an-sec"><h4>考点讲解</h4><div class="xg"><div><a href="#" class="jp" data-gl="${A.g.id}">${esc(A.g.pattern)}</a> — ${esc(A.g.meaning)}</div>
        ${A.d.jx ? `<div><span class="muted">接续</span> <span class="jp">${esc(A.d.jx)}</span></div>` : ''}${A.d.note ? `<div><span class="muted">要点</span> ${esc(A.d.note)}</div>` : ''}
        ${A.d.pit ? `<div><span class="muted">易错</span> ${esc(A.d.pit)}</div>` : ''}<div><span class="muted">例句</span> <span class="jp">${esc(A.g.example)}</span></div></div></div>` : ''}
    </div>`;
  }
  /* 每道题最近一次选的答案（从历次记录里找） */
  function lastPicks() { const m = {}; history.forEach(h => (h.items || []).forEach(x => { m[x.k] = x.p; })); return m; }

  /* ---- 历次试卷：原题回看 + 我的答案 + 点开解析 + 同考点新题 ---- */
  let paperIdx = null, paperFilter = 'wrong';
  function openHistory(i) { closeSheet(); paperIdx = i; paperFilter = 'wrong'; rSub = 'papers'; show('review'); }

  /* 选项文字 → 对应的文法考点（用来解释“你选的这个是什么意思”） */
  function optMeaning(text) {
    if (!text) return null;
    const t = text.replace(/[（）()\s]/g, '');
    let best = null;
    E.grammarPool().forEach(g => g.pattern.replace(/（.*?）/g, '').split(/[\/／]/).forEach(p => {
      const core = p.replace(/^～|～$/g, '').replace(/～/g, '').trim();
      if (core.length >= 2 && (t === core || t.startsWith(core) || core.startsWith(t) && t.length >= 2)) { if (!best || core.length > best.len) best = { g, len: core.length }; }
    }));
    return best && best.g;
  }
  /* 原题（选项按题库顺序显示，标出我的选择） */
  function qView(key, pick, n) {
    const base = key.split('#')[0], sec = base.split(':')[0], sub = key.split('#')[1], q = E.findByKey(base);
    if (!q) return null;
    let pre = '', stem, opts, ans;
    if (sec === 'passage' || sec === 'longread') {
      const sq = q.qs[+sub];
      pre = `<details class="ptext"><summary>${sec === 'passage' ? '文章の文法' : esc(q.kind) + '「' + esc(q.title || '') + '」'} 原文（点开）</summary><div class="passage jp">${esc(q.text).replace(/\n/g, '<br>')}</div></details>`;
      stem = sec === 'passage' ? `文章中的（${+sub + 1}）` : esc(sq.q); opts = sq.o; ans = sq.o[sq.a];
    } else if (sec === 'reading') { pre = `<details class="ptext"><summary>${esc(q.kind)} 原文（点开）</summary><div class="passage jp">${esc(q.text).replace(/\n/g, '<br>')}</div></details>`; stem = esc(q.q); opts = q.o; ans = q.o[q.a]; }
    else if (sec === 'order') { stem = `${esc(q.b)} ＿＿ ＿＿ ★ ＿＿ ${esc(q.f)}`; opts = q.p; ans = q.p[q.star]; }
    else if (sec === 'usage') { stem = `「<b>${esc(q.w)}</b>」的用法最恰当的是：`; opts = q.o; ans = q.o[q.a]; }
    else if (sec === 'listen') { stem = `🎧 ${esc(q.say)} ${(window.LISTEN_AUDIO || {})[key] ? `<button class="btn ghost sm" data-play="${key}">▶ 再听一遍</button>` : ''}`; opts = q.o; ans = q.o[q.a]; }
    else { stem = ul(q.s).replace('（　）', '<span class="blank">（　）</span>'); opts = q.o; ans = q.o[q.a]; }
    const ok = pick === ans;
    // 回看时选项按“题目 key 固定”的随机顺序显示，避免正确答案总在第 1 个（每次打开顺序一致）
    { let h = 0; for (const c of key) h = (Math.imul(h, 131) + c.charCodeAt(0)) >>> 0; opts = opts.slice(); for (let i = opts.length - 1; i > 0; i--) { h = (Math.imul(h, 1103515245) + 12345) >>> 0; const j = (h >>> 16) % (i + 1); [opts[i], opts[j]] = [opts[j], opts[i]]; } }
    return { sec, q, ok, ans, html: `${pre}<div class="stem">${n}. ${stem}</div>
      <div class="opts ${['usage', 'reading', 'longread', 'listen'].includes(sec) ? 'col' : ''} pv">${opts.map((o, j) => `<div class="po ${o === pick ? (ok ? 'right' : 'bad') : ''} ${o === ans ? 'ans' : ''}">${j + 1}. ${esc(o)}${o === pick ? `<span class="mine">${ok ? '✔ 我的答案' : '✘ 我的答案'}</span>` : ''}</div>`).join('')}</div>` };
  }
  /* 解析与讲解 */
  function explainKey(key, pick) {
    const base = key.split('#')[0], sec = base.split(':')[0], sub = key.split('#')[1], q = E.findByKey(base);
    const sq = (sec === 'passage' || sec === 'longread') ? q.qs[+sub] : q;
    const ans = sec === 'order' ? q.p[q.star] : sq.o[sq.a];
    const out = [`<div class="xa">正确答案：<b class="jp">${esc(ans)}</b></div>`];
    if (pick && pick !== ans) out.push(`<div>你的答案：<span class="jp bad-t">${esc(pick)}</span></div>`); else if (!pick) out.push('<div class="muted">你没有作答。考场上一定要猜一个答案。</div>');
    if (sec === 'order') out.push(`<div>完整句子：<span class="jp">${esc(q.b + q.p.join('') + q.f)}</span>（★ 是第 ${q.star + 1} 格）</div>`);
    if (sec === 'kanji') out.push(`<div>「${esc((q.s.match(/【(.+?)】/) || [])[1])}」读作 <b class="jp">${esc(ans)}</b>。漢字読み注意长音、促音、浊音。</div>`);
    if (sec === 'para') out.push(`<div>「${esc((q.s.match(/【(.+?)】/) || [])[1])}」≈「${esc(ans)}」。</div>`);
    if (sec === 'usage') out.push(`<div>其他三句都是搭配或语义不对。用法题先看词性和搭配。</div>`);
    if (sec === 'context') out.push(`<div>把选项分别代入句子，看搭配是否自然：「${esc(q.s.replace('（　）', ans))}」</div>`);
    const g = sq.g && GMAP[sq.g];
    if (['grammar', 'passage', 'order'].includes(sec) && pick && pick !== ans) {
      const pg = optMeaning(pick);
      if (pg && (!g || pg.id !== g.id)) out.push(`<div>你选的「${esc(pick)}」是 <a href="#" class="jp" data-gl="${pg.id}">${esc(pg.pattern)}</a>，意思是“${esc(pg.meaning)}”，放在这里不合适。</div>`);
    }
    if (sq.exp) out.push(`<div>${esc(sq.exp)}</div>`);
    if (sq.tip) out.push(`<div>${esc(sq.tip)}</div>`);
    if (g) {
      const d = (window.GDETAIL || {})[g.id] || {};
      out.push(`<div class="xg"><div><b>考点讲解：</b><a href="#" class="jp" data-gl="${g.id}">${esc(g.pattern)}</a> — ${esc(g.meaning)}</div>
        ${d.jx ? `<div><span class="muted">接续</span> <span class="jp">${esc(d.jx)}</span></div>` : ''}
        ${d.note ? `<div><span class="muted">要点</span> ${esc(d.note)}</div>` : ''}
        ${d.pit ? `<div><span class="muted">易错</span> ${esc(d.pit)}</div>` : ''}
        <div><span class="muted">例句</span> <span class="jp">${esc(g.example)}</span></div></div>`);
    }
    return out.join('');
  }
  function similarPrompt(items) {
    const lines = items.map((x, i) => {
      const base = x.k.split('#')[0], sec = base.split(':')[0], sub = x.k.split('#')[1], q = E.findByKey(base); if (!q) return '';
      const sq = (sec === 'passage' || sec === 'longread') ? q.qs[+sub] : q;
      const g = sq.g && GMAP[sq.g];
      const stem = sec === 'order' ? q.b + '＿＿★＿＿' + q.f : sec === 'usage' ? '用法：' + q.w : sec === 'listen' ? '（听解）' + q.say : (sq.s || sq.q || q.text.slice(0, 40) + '…');
      return `${i + 1}. [${SECNAME[sec]}] ${stem}　正确：${sec === 'order' ? q.p[q.star] : sq.o[sq.a]}　我选：${x.p || '未作答'}${g ? '　考点：' + g.pattern : ''}`;
    }).filter(Boolean).join('\n');
    return `我在准备 2026 年 12 月 JLPT N1。下面是我做错的题。请针对每道题的同一个考点，各出 2 道新的原创题：句子和场景要换掉，不能和原题相同，难度和真题一致，干扰项要包含我选错的那种混淆。只输出 JSON，不要任何解释。

【我的错题】
${lines}

【JSON 格式】${aiPrompt().split('JSON 格式：')[1]}`;
  }
  function wrongAttempts() {
    const entries = wrongLog.slice();
    for (const session of history) {
      if (session.wrongLogged) continue;
      for (const item of session.items || []) {
        if (!item.ok) entries.push({ ...item, t: session.t, label: session.label || session.mode });
      }
    }
    return entries;
  }
  function wrongTotals(entries) {
    const totals = new Map();
    for (const { k } of entries) totals.set(k, (totals.get(k) || 0) + 1);
    // 旧记录可能只有总次数，或只有逐题明细。取较大值，避免重复统计同一次作答。
    for (const [k, stat] of Object.entries(qstats)) {
      totals.set(k, Math.max(totals.get(k) || 0, (stat.n - stat.ok) || 0));
    }
    for (const [k, count] of Object.entries(wrong)) {
      totals.set(k, Math.max(totals.get(k) || 0, count));
    }
    return totals;
  }
  function rWrongLog() {
    const entries = wrongAttempts().sort((a, b) => b.t - a.t);
    const totals = wrongTotals(entries);
    const dates = new Map();
    for (const entry of entries) {
      const day = new Date(entry.t).toLocaleDateString('zh-CN');
      if (!dates.has(day)) dates.set(day, []);
      dates.get(day).push(entry);
    }
    const time = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
    $('#rbody').innerHTML = `<div class="card"><h2>错题记录</h2>
      <p class="muted">${entries.length ? `共 ${entries.length} 次错答或漏答。累计错题次数包含漏答。点开记录查看当时选的答案和讲解。` : '还没有可回看的逐题错答记录。'}</p></div>
      ${Array.from(dates, ([day, list], index) => `<details class="card" ${index === 0 ? 'open' : ''}>
        <summary><b>${esc(day)}</b> · ${list.length} 次错答或漏答</summary>
        ${list.map(entry => {
          const view = qView(entry.k, entry.p, 1);
          const when = Number.isFinite(entry.t) ? time.format(entry.t) : '';
          return `<details class="xp pq reveal">
            <summary>${esc(when)} ${esc(entry.label || '')} · ${esc(SECNAME[entry.k.split(':')[0]] || '')} · ${entry.p ? '答错' : '未作答'} · 本题累计错 ${totals.get(entry.k)} 次</summary>
            <p><b>当时的选择</b> ${esc(entry.p || '未作答')}<br><b>当时的正确答案</b> ${esc(entry.a || view?.ans || '未记录')}</p>
            ${view ? view.html + analysisHTML(analyze(entry.k, entry.p)) : '<p class="muted">原题已不在当前题库。</p>'}
          </details>`;
        }).join('')}
      </details>`).join('')}`;
    $$('#rbody [data-play]').forEach(button => button.onclick = () => {
      const audio = (window.LISTEN_AUDIO || {})[button.dataset.play];
      if (audio) Player.file(audio.f, 1, () => {});
    });
  }
  function rPapers() {
    if (paperIdx != null && history[paperIdx]) return rPaper(paperIdx);
    const fmtT = t => new Date(t).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    $('#rbody').innerHTML = `<div class="card"><h2>历次试卷（${history.length}）</h2><p class="muted sm">点开任何一次，可以回看原题和自己选的答案，逐题查看解析，并按错题的考点生成新题。</p>
      ${history.length ? `<div class="hlist">${history.slice().reverse().map((h, ri) => { const i = history.length - 1 - ri, w = (h.items || []).filter(x => !x.ok).length; return `<div class="hrow clk" data-h="${i}"><div><b>${esc(h.label || h.mode)}</b><div class="muted sm">${fmtT(h.t)}${h.items ? ` · 错 ${w} 题` : ' · 旧记录'}</div></div><div class="pbar"><i style="width:${h.correct / h.total * 100}%"></i></div><span>${h.correct}/${h.total}</span></div>`; }).join('')}</div>` : '<p class="muted">还没有做题记录。去「练习」做一套吧。</p>'}</div>`;
    $$('#rbody [data-h]').forEach(r => r.onclick = () => { paperIdx = +r.dataset.h; paperFilter = 'wrong'; rPaper(paperIdx); window.scrollTo(0, 0); });
  }
  function rPaper(i) {
    const h = history[i], items = h.items || [], wrongItems = items.filter(x => !x.ok);
    const list = (paperFilter === 'wrong' ? wrongItems : items);
    const sim = wrongItems.length ? E.buildSimilar(wrongItems.map(x => x.k), qstats) : null;
    let n = 0;
    $('#rbody').innerHTML = `
    <div class="backbar"><a href="#" id="pBack">‹ 历次试卷</a></div>
    <div class="card">
      <div class="result-h"><div><b>${esc(h.label || h.mode)}</b><div class="muted sm">${new Date(h.t).toLocaleString('zh-CN')}</div><div class="stat">${h.correct}<small> / ${h.total}</small></div></div><div class="ring" style="--p:${h.correct / h.total}"><span>${pct(h.correct / h.total)}</span></div></div>
      ${h.per ? Object.entries(h.per).map(([k, v]) => `<div class="secrow"><span class="jp">${k}</span><div class="pbar"><i style="width:${v[0] / v[1] * 100}%"></i></div><span>${v[0]}/${v[1]}</span></div>`).join('') : ''}
    </div>
    ${items.length ? `
    <div class="card actions">
      <h2>接下来怎么练</h2>
      ${wrongItems.length ? `
      <button class="act-btn primary" id="pSimilar" ${sim && sim.total ? '' : 'disabled'}><b>生成同考点新题 ${sim ? sim.total : 0} 道</b><span>${sim && sim.total ? `换题不换考点，不重复这些错题；其中 ${sim.unseen} 道是没做过的新题${sim.short ? `，有 ${sim.short} 道题库里找不到同考点新题` : ''}` : '题库里没有可替换的新题，请用下面的 AI 出类题'}</span></button>
      <button class="act-btn" id="pAI"><b>复制给 AI 出类题</b><span>把错题和考点发给电脑上的 AI，每个考点出 2 道全新的题，再导入手机</span></button>
      <button class="act-btn" id="pRetest"><b>重做原错题 ${wrongItems.length} 道</b><span>答对即可移出待重测</span></button>` : '<p><span class="tag ok">这次全对 🎉</span></p>'}
    </div>
    <div class="seg"><button data-pf="wrong" class="${paperFilter === 'wrong' ? 'on' : ''}">只看错题 ${wrongItems.length}</button><button data-pf="all" class="${paperFilter === 'all' ? 'on' : ''}">整卷 ${items.length}</button></div>
    <p class="muted sm center">先自己想一想正确答案是哪个，再点「查看答案与解析」。</p>
    ${list.map(x => { n++; const v = qView(x.k, x.p, n); if (!v) return ''; const st = fixed[x.k] ? 'done' : E.trackState(qstats, x.k);
      return `<div class="card q pq ${v.ok ? 'is-ok' : 'is-bad'}">
        <div class="row between"><span class="tag">${SECNAME[v.sec] || ''}</span>${v.ok ? '<span class="tag ok">✔ 答对</span>' : `<span class="pill st-${STATE[st][1]}">${STATE[st][0]}</span>`}</div>
        ${v.html}
        <details class="xp"><summary>查看答案与完整分析</summary>${analysisHTML(analyze(x.k, x.p))}</details>
      </div>`; }).join('')}` : '<div class="card"><p class="muted">这是旧版本的记录，没有保存逐题明细。从 v3 开始，每次做题都会保存，可以回看原题。</p></div>'}`;
    $('#pBack').onclick = e => { e.preventDefault(); paperIdx = null; rPapers(); window.scrollTo(0, 0); };
    $$('#rbody [data-pf]').forEach(b => b.onclick = () => { paperFilter = b.dataset.pf; rPaper(i); });
    $$('#rbody .xp').forEach(d => d.ontoggle = () => { if (d.open) d.closest('.pq').classList.add('reveal'); });
    $$('#rbody [data-play]').forEach(b => b.onclick = () => { const m = (window.LISTEN_AUDIO || {})[b.dataset.play]; if (m) Player.file(m.f, 1, () => {}); });
    const ps = $('#pSimilar'); if (ps) ps.onclick = () => startExam('similar', null, '同考点新题：' + (h.label || ''), sim.exam);
    const pa = $('#pAI'); if (pa) pa.onclick = () => copyText(similarPrompt(wrongItems), '已复制。粘贴到电脑上的 AI，把生成的 JSON 导入「练习 → AI 题包」。');
    const pr = $('#pRetest'); if (pr) pr.onclick = () => startRetest(wrongItems.map(x => x.k), '重做错题：' + (h.label || ''));
  }

  function cheatHTML() {
    const top = E.predictGrammar().filter(g => g.tier === 'S' || g.tier === 'A');
    const wk = Object.entries(wrong).sort((a, b) => b[1] - a[1]).slice(0, 20);
    return `<h2>N1 考前速查表 · 2026/12/6</h2>
      <h3>必考 ${top.length} 考点（✓ 已过关 / ✗ 未过关 / ・ 未检测）</h3>
      <table class="cheat"><thead><tr><th></th><th>句型</th><th>意思</th><th class="hide-sm">接续</th></tr></thead><tbody>${top.map(g => { const st = E.coreStatus(g.id, qstats, mastered), d = (window.GDETAIL || {})[g.id] || {}; return `<tr class="${st === 'fail' ? 'cheat-bad' : ''}"><td>${st === 'pass' ? '✓' : st === 'fail' ? '✗' : '・'}</td><td class="jp"><b>${esc(g.pattern)}</b></td><td>${esc(g.meaning)}</td><td class="hide-sm jp">${esc(d.jx || '')}</td></tr>`; }).join('')}</tbody></table>
      ${(() => { const vs = VL().filter(v => vStatus(v.w) !== 'pass'); return vs.length ? `<h3>还没过关的词汇（${vs.length}）</h3><table class="cheat"><tbody>${vs.map(v => `<tr><td class="jp"><b>${esc(v.w)}</b></td><td class="jp">${esc(v.r)}</td><td>${esc(v.m)}${v.eq ? ' ≈ ' + esc(v.eq) : ''}</td></tr>`).join('')}</tbody></table>` : ''; })()}
      <h3>易混句型</h3><table class="cheat"><tbody>${L.confusing.map(c => `<tr><td class="jp"><b>${esc(c[0])}</b></td><td>${esc(c[1])}</td></tr>`).join('')}</tbody></table>
      <h3>敬语速查</h3><table class="cheat"><thead><tr><th>普通</th><th>尊敬语</th><th>谦让语</th></tr></thead><tbody>${L.keigo.map(r => `<tr>${r.map(x => `<td class="jp">${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>
      ${wk.length ? `<h3>我的高频错题</h3><ul>${wk.map(([k]) => cardFront('w:' + k) ? `<li>${cardBack('w:' + k)}</li>` : '').join('')}</ul>` : ''}
      <h3>考场提醒</h3><ul>${ST.general.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  }
  function rCheat() {
    $('#rbody').innerHTML = `<div class="card"><div class="row noprint"><button class="btn" id="prCheat">打印 / 存为 PDF</button></div><div id="cheat">${cheatHTML()}</div></div>`;
    $('#prCheat').onclick = () => printHTML(cheatHTML());
  }
  function printHTML(html) { $('#print').innerHTML = html; document.body.classList.add('printing'); window.print(); setTimeout(() => document.body.classList.remove('printing'), 500); }

  /* ================= 对策（技巧 + 策略 + 资料，合并为一个板块） ================= */
  let gSub = 'all';
  const GUIDE_SUBS = [['all', '总策略'], ['sprint110', '110分冲刺'], ['vg', '文字・文法'], ['read', '读解'], ['listen', '听解'], ['exp', '高分经验'], ['guess', '不会时怎么猜'], ['pass', '合格计算'], ['lib', '资料库']];
  function renderGuide() {
    $('#tab-guide').innerHTML = subtabs(gSub, GUIDE_SUBS) + '<div id="gbody"></div>';
    bindSub('#tab-guide', s => { gSub = s; renderGuide(); });
    ({ all: gAll, sprint110: gSprint110, vg: gVG, read: gRead, listen: gListen, exp: gExp, guess: gGuess, pass: sPass, lib: gLib })[gSub]();
    bindGo('#gbody'); $$('#gbody [data-act]').forEach(a => a.onclick = e => { e.preventDefault(); runAct(a.dataset.act); });
  }
  const tipList = rows => rows.map((r, i) => `<div class="tip"><div class="tip-h"><span class="tip-n">${i + 1}</span>${esc(r[0])}</div><div class="tip-b">${esc(r[1])}</div></div>`).join('');
  const T = () => window.TIPS;

  function gSprint110() {
    const reading = [
      ['問題8 短文', 4, 10, '一句定位主旨，优先看转折与通知要求。'],
      ['問題9 中文', 9, 21, '题量最多。理由题找因果所在句，指代题回看前一句。'],
      ['問題10 長文', 4, 12, '按题目定位段落；先做有明确证据的问。'],
      ['問題11 統合理解', 2, 7, 'A、B 分开记立场，再核对共同点或分歧。'],
      ['問題12 主張理解', 3, 10, '找贯穿全文的立场，警惕把让步或举例当结论。'],
      ['問題13 情報検索', 2, 5, '先圈资格、时限、费用和例外，再查对应表格。'],
    ];
    const readingTotal = reading.reduce((sum, row) => sum + row[1], 0);
    const stats = secStats().filter(item => item.n > 0);
    const repair = stats.filter(item => item.n >= 5 && item.acc < 0.8)
      .sort((a, b) => (b.n - b.ok) - (a.n - a.ok) || a.acc - b.acc).slice(0, 3);
    const practice = [
      ['文字・語彙', '先收能直接确认的题', '漢字読み先辨长音、促音、浊音；文脈規定用空格两侧的固定搭配排除；用法要看助词和搭配对象。单道无把握约 30–45 秒先标记。'],
      ['文法', '先解决接续，再比意思', '問題5 先看接续和敬语动作方向；問題6 找互相锁定的两个语块，拼完整句后数到★；問題7 读空格前后一句，确认是因果、转折还是补充。'],
      ['読解', '先做证据容易定位的题', '情報検索先圈人数、费用、截止和例外；短文先看问什么，再回文找证据；长文优先核对转折后的主张与下划线附近的理由。定位不到时先跳过该小题，回头再做。'],
      ['聴解', '跟最后的决定，丢一题就翻篇', '課題理解记「谁、接下来做什么」；ポイント理解先听清问项；概要理解记说话人最终立场；即時応答先判断请求、拒绝或反问；統合理解按人物分别记条件，提案被否决时及时改记。'],
    ];
    $('#gbody').innerHTML = `
      <div class="card">
        <h2>考前一天 · 110 分冲刺</h2>
        <p><b>目标分配示例：言語知識 40 ＋ 読解 35 ＋ 聴解 35 = 110。</b>听解更强时，也可以把目标换成 35 ＋ 35 ＋ 40。</p>
        <p>官方合格线为总分 <b>100/180</b>，且三科各 <b>19/60</b>。110 是备考目标，比总分合格线多留 10 分。官方采用量尺分数，逐题固定分值及可用的题型得分权重未公开。下面按定位难度、时间开销和你的练习记录安排，无法保证分数。</p>
        <div class="row"><a href="https://www.jlpt.jp/e/guideline/results.html" target="_blank" rel="noopener">官方合格标准</a><a href="https://www.jlpt.jp/sp/e/faq/" target="_blank" rel="noopener">官方计分说明</a></div>
      </div>
      <div class="card">
        <h2>110 分钟怎么用</h2>
        <table class="cheat"><tbody>
          <tr><th>0–35 分钟</th><td>文字词汇、文法。会的先答，卡住先标记。第 35 分钟切到读解。</td></tr>
          <tr><th>35–100 分钟</th><td>读解。可先做信息检索和短文，再处理中文、长文和统合。信息检索可先用约 4–6 分钟，保留长文时间。</td></tr>
          <tr><th>100–110 分钟</th><td>回收标记题，补齐空格，按题号核对答题卡。平时读解偏慢，可把切换点提前 5 分钟。</td></tr>
          <tr><th>聴解约 55 分钟</th><td>跟录音节奏作答。按监考提示翻页。上一题没听清，先选最合理的就跟下一题。</td></tr>
        </tbody></table>
      </div>
      <div class="card">
        <h2>读解题型与题量分布</h2>
        <p><b>读解单独计 60/180，占总满分三分之一。</b>建议保护 65 分钟读解时间。下表以本站 24 题押题卷为例，实际考试题量以当场试卷为准。</p>
        <div class="tbl-wrap"><table class="cheat">
          <thead><tr><th scope="col">题型</th><th scope="col">题数</th><th scope="col">练习量折算</th><th scope="col">建议用时</th></tr></thead>
          <tbody>${reading.map(([name, count, minutes]) => `<tr><th scope="row">${name}</th><td>${count}</td><td>${60 * count / readingTotal} / 60</td><td>${minutes} 分</td></tr>`).join('')}
          <tr><th scope="row">合计</th><td>${readingTotal}</td><td>60 / 60</td><td>${reading.reduce((sum, row) => sum + row[2], 0)} 分</td></tr></tbody>
        </table></div>
        <p class="muted sm">练习量折算 = 题量比例 × 60，仅展示每类在模拟卷中的占比。官方未公布各题型的实际分值。</p>
        <p><b>做题顺序</b> 先拿信息检索和短文的可定位题，再做题量最多的中文，给長文与主張理解合留约 22 分钟。</p>
        ${reading.map(([name, , , tip]) => `<details class="fc-topic"><summary><b>${name} 解题要点</b></summary><div class="fc-body"><p>${tip}</p></div></details>`).join('')}
        <p><a href="https://www.jlpt.jp/sp/e/guideline/testsections.html" target="_blank" rel="noopener">JLPT 官方题型</a></p>
      </div>
      <div class="card">
        <h2>优先拿哪些题</h2>
        ${practice.map(([name, title, detail]) => `<details class="fc-topic"><summary><b>${name} · ${title}</b></summary><div class="fc-body"><p>${detail}</p></div></details>`).join('')}
      </div>
      <div class="card">
        <h2>用你的答题记录找失分</h2>
        ${repair.length ? `<p class="muted sm">按本站已记录的错答或漏答次数排序，至少作答 5 次才列入。重复做题也计入。</p>
          ${repair.map(item => `<div class="secrow"><b>${esc(item.name)}</b><span>错或漏 ${item.n - item.ok}/${item.n} · 正确率 ${pct(item.acc)}</span></div>`).join('')}`
          : '<p class="muted">暂时没有满足筛选条件的明显薄弱题型。可先用最近一次限时卷，找正确率最低或漏答最多的部分。</p>'}
        <div class="row"><button type="button" class="btn ghost sm" data-go="review:track">复盘错题</button><button type="button" class="btn ghost sm" data-go="review:stats">看题型成绩</button></div>
      </div>
      <div class="card">
        <h2>最后一天练 90 分钟</h2>
        <ol>
          <li><b>30 分钟</b> 重做最常错的题，写下一条下次能用的判断依据。</li>
          <li><b>25 分钟</b> 限时完成信息检索、一篇短文和一组自己最慢的读解小题，复核原文证据。</li>
          <li><b>25 分钟</b> 用官方练习音频按一遍播放做薄弱听解题型，错题才回听。</li>
          <li><b>10 分钟</b> 把开考后的 35／100／110 分钟节点记下来，确认准考证、考点路线和到场时间。</li>
        </ol>
        <div class="row"><button type="button" class="btn sm" data-act="only:reading,longread">做读解专项</button><button type="button" class="btn ghost sm" data-act="listen">练即時応答</button><a href="https://www.jlpt.jp/e/samples/sampleindex.html" target="_blank" rel="noopener">官方练习题与音频</a></div>
      </div>`;
  }

  function listHTML() {
    return `<h2>JLPT N1 应考清单 · 2026年12月6日（日）</h2>
      <h3>带齐物品</h3><ul class="check">${ST.bring.map(x => `<li>☐ ${esc(x)}</li>`).join('')}</ul>
      <h3>合格条件</h3><p>总分 ≥100/180，并且言語知識、読解、聴解<b>每科 ≥19/60</b>。</p>
      <h3>时间分配（言語知識・読解 110 分钟）</h3><table class="cheat"><tbody>${ST.time.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>
      ${window.EXAM_DAY.map(([h, items]) => `<h3>${esc(h)}</h3><ul>${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')}`;
  }
  /* 题目数量与分值：题数取近年常见值；每题分值官方不公布，这里按“满分 60 ÷ 题数”平均折算 */
  const SCORE_PLAN = [
    { sub: '言語知識（文字・語彙・文法）', time: '与読解共 110 分钟', parts: [['問題1', '漢字読み', 6], ['問題2', '文脈規定', 7], ['問題3', '言い換え類義', 6], ['問題4', '用法', 6], ['問題5', '文法形式の判断', 10], ['問題6', '文の組み立て', 5], ['問題7', '文章の文法', 4]] },
    { sub: '読解', time: '与言語知識共 110 分钟', parts: [['問題8', '内容理解（短文）', 4], ['問題9', '内容理解（中文）', 9], ['問題10', '内容理解（長文）', 4], ['問題11', '統合理解', 3], ['問題12', '主張理解（長文）', 4], ['問題13', '情報検索', 2]] },
    { sub: '聴解', time: '约 55 分钟', parts: [['問題1', '課題理解', 5], ['問題2', 'ポイント理解', 6], ['問題3', '概要理解', 5], ['問題4', '即時応答', 11], ['問題5', '統合理解', 3]] },
  ];
  function scoreHTML() {
    const rows = SCORE_PLAN.map(s => {
      const n = s.parts.reduce((a, p) => a + p[2], 0), per = 60 / n;
      const need19 = Math.ceil(19 / per), need100 = Math.ceil(100 / 180 * n);
      return `<tr class="subhead"><td colspan="4"><b>${esc(s.sub)}</b> <span class="muted sm">${esc(s.time)}</span></td></tr>
        ${s.parts.map(p => `<tr><td class="jp">${p[0]}</td><td class="jp">${esc(p[1])}</td><td class="num">${p[2]}</td><td class="num">≈${(per * p[2]).toFixed(1)}</td></tr>`).join('')}
        <tr class="subtotal"><td colspan="2">小计 · 满分 60 · 平均每题 ≈${per.toFixed(1)} 分</td><td class="num">${n}</td><td class="num">60</td></tr>
        <tr class="need"><td colspan="4">基准分 19 分 ≈ 至少答对 <b>${need19}</b> 题（${pct(need19 / n)}）　·　按合格线平均分配 ≈ 答对 <b>${need100}</b> 题</td></tr>`;
    }).join('');
    const total = SCORE_PLAN.reduce((a, s) => a + s.parts.reduce((b, p) => b + p[2], 0), 0);
    return `<div class="tbl-wrap"><table class="score"><thead><tr><th>大题</th><th>内容</th><th class="num">题数</th><th class="num">约折算分</th></tr></thead><tbody>${rows}
      <tr class="subtotal"><td colspan="2"><b>全卷合计</b></td><td class="num"><b>约 ${total}</b></td><td class="num"><b>180</b></td></tr></tbody></table></div>`;
  }
  function gAll() {
    $('#gbody').innerHTML = `
    <div class="card"><h2>考试结构与合格线</h2>
      <div class="tbl-wrap"><table><tbody>${L.structure.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
    <div class="card"><h2>题目数量与分值</h2>
      <div class="grid3">
        <div class="kpi s"><span>满分</span><b>180</b><small>三科各 60</small></div>
        <div class="kpi s"><span>合格线</span><b>100</b><small>≈ 总正确率 56%</small></div>
        <div class="kpi s"><span>每科基准分</span><b>19</b><small>任何一科低于 19 都不合格</small></div>
      </div>
      ${scoreHTML()}
      <div class="note sm" style="margin-top:10px"><b>说明：</b>题数用的是近年常见值，每次可能有 ±1–2 题的变化，以当天的试卷为准。官方只公布每科满分（60）、基准分（19）和合格线（100），<b>不公布每道题的分值</b>，而且采用等化计分（难度不同的考试会做换算）。“约折算分”是按“该科满分 ÷ 题数”平均算出来的参考值，这一折算无法判断某个题型的实际分值，也无法换算每科至少要答对几题。</div>
      <h3>这张表能告诉你什么</h3>
      <ul>
        <li>读解题数最少，<b>平均每题分值最高</b>（约 2.3 分），丢一题相当于言語知識丢将近两题，读解时间一定要留够。</li>
        <li>听解的即時応答题数最多（约 11 题），反应速度直接决定听解分数。</li>
        <li>每科都要达到 19 分的量尺分数。遇到不会的题，先排除明显不合适的选项，交卷前补齐空格。</li>
      </ul></div>
    <div class="card"><h2>言語知識・読解：110 分钟怎么分</h2>
      <div class="tbl-wrap"><table><thead><tr><th>部分</th><th>时间</th><th>要点</th></tr></thead><tbody>${ST.time.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <h3>做题顺序</h3><ol><li>問題1–4 文字词汇（快速过，不会 10 秒内猜）</li><li>問題5–7 文法</li><li>問題13 情報検索（最容易得分）</li><li>問題8 短文 → 問題9 中文 → 問題11 統合</li><li>問題10 長文 → 問題12 主張理解（最难，放最后）</li><li>剩下的时间检查答题卡</li></ol></div>
    <div class="card"><h2>考试当天：按时间顺序的提醒</h2>
      ${window.EXAM_DAY.map(([h, items]) => `<h3>${esc(h)}</h3><ul>${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')}</div>
    <div class="card"><h2>应考清单</h2><p class="muted">物品、合格线、时间分配和当天提醒都汇总在一页上，可以打印或者存成 PDF。</p>
      <ul class="check">${ST.bring.map(x => `<li>☐ ${esc(x)}</li>`).join('')}</ul>
      <div class="row"><button class="btn" id="prList">打印 / 存为 PDF</button></div></div>`;
    $('#prList').onclick = () => printHTML(listHTML());
  }
  function gVG() {
    $('#gbody').innerHTML = `
    <div class="card"><h2>文字・语汇・文法：各大题怎么做</h2>
      ${window.VOCAB_GRAMMAR_GUIDE.map(r => `<div class="tip"><div class="tip-h jp">${esc(r[0])}</div><div class="tip-b">${esc(r[1])}<div class="muted sm">例：${esc(r[2])}</div></div></div>`).join('')}</div>
    <div class="card"><h2>易混句型</h2><div class="tbl-wrap"><table><tbody>${L.confusing.map(c => `<tr><td class="jp"><b>${esc(c[0])}</b></td><td>${esc(c[1])}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><h2>敬语对照</h2><div class="tbl-wrap"><table><thead><tr><th>普通</th><th>尊敬语</th><th>谦让语</th></tr></thead><tbody>${L.keigo.map(r => `<tr>${r.map(x => `<td class="jp">${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <p><a href="#" data-go="predict">去看文法押题 →</a>　<a href="#" data-act="only:grammar">文法专项练习 →</a></p></div>`;
  }
  function gRead() {
    $('#gbody').innerHTML = `
    <div class="card"><h2>读解：快速找到正确答案</h2><p class="muted">核心就一点：<b>不是读完再找，而是带着问题去找</b>。</p>${tipList(T().speed)}</div>
    <div class="card"><h2>各题型的解题步骤</h2><div class="tbl-wrap"><table><thead><tr><th>题型</th><th>时间</th><th>步骤</th></tr></thead><tbody>${T().perType.map(r => `<tr><td class="jp"><b>${esc(r[0])}</b></td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join('')}</tbody></table></div>
      <h3>推荐的读解顺序</h3><ol><li>問題13 情報検索（先做）</li><li>問題8 短文</li><li>問題9 中文</li><li>問題11 統合理解</li><li>問題10 長文</li><li>問題12 主張理解（放最后）</li></ol></div>
    <div class="card"><h2>选项的 6 种陷阱</h2><p class="muted">先用排除法划掉中了下面任何一条的选项，剩下的再和原文对照。</p>${tipList(T().traps)}
      <p><a href="#" data-act="only:longread">用长篇阅读题库练这些方法 →</a></p></div>`;
  }
  function gListen() {
    $('#gbody').innerHTML = `
    <div class="card"><h2>听解：各题型怎么提高正确率</h2>
      <p class="muted">听解约 55 分钟，中途不停、不能回头。下面按题型整理了答题步骤、提分关键和常见陷阱，点开每个题型查看。</p>
      <div class="tbl-wrap"><table class="mini"><thead><tr><th>大题</th><th>题数</th><th>一句话对策</th></tr></thead><tbody>${L.listenParts.map(r => `<tr><td class="jp">${r[0]} ${r[1]}</td><td>${r[2]}</td><td>${esc(r[3])}</td></tr>`).join('')}</tbody></table></div></div>
    ${window.LISTEN_GUIDE.map((g, i) => `<details class="card lg" ${i === 3 ? 'open' : ''}><summary><b class="jp">${esc(g.part)}</b> <span class="muted">${esc(g.n)}</span><div class="muted sm">${esc(g.what)}</div></summary>
      <h3>答题步骤</h3><ol>${g.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
      <h3>提分关键</h3><ul>${g.keys.map(x => `<li class="jp-mix">${esc(x)}</li>`).join('')}</ul>
      <h3>常见陷阱</h3><ul class="trap">${g.traps.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>`).join('')}
    <div class="card"><h2>听解高分建议</h2>${tipList(window.LISTEN_ADVICE)}
      <div class="row"><button class="btn" data-act="listen">练即時応答（有日语语音）</button></div></div>
    <div class="card"><h2>考场上的听解</h2><ul>${[...new Set((window.EXAM_DAY.find(x => x[0].startsWith('聴解')) || [0, []])[1].concat(ST.listen.slice(1)))].map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
  }
  function gExp() {
    $('#gbody').innerHTML = `<div class="card"><h2>高分经验</h2><div class="note">综合了高分考生普遍认可的备考和考场做法，<b>不是某一个人的原话</b>。</div>
      ${T().experience.map(g => `<h3>${esc(g.title)}</h3><ul>${g.items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')}</div>
      <div class="card"><h2>题型分布</h2><div class="tbl-wrap"><table><thead><tr><th>科目</th><th>大题</th><th>题数</th><th>时间</th></tr></thead><tbody>${T().distribution.map(r => `<tr>${r.slice(0, 4).map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <h3>各大题一览</h3><div class="tbl-wrap"><table><thead><tr><th>大题</th><th>内容</th><th>题数</th><th>时间</th></tr></thead><tbody>${L.parts.map(r => `<tr><td class="jp">${r[0]}</td><td class="jp">${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td></tr>`).join('')}</tbody></table></div></div>`;
  }
  function sPass() {
    const auto = (() => { const s = passIn.lk; passIn.lk = null; const a = lkAcc(); passIn.lk = s; return a; })();
    $('#gbody').innerHTML = `
    <div class="card">
      <h2>合格线与合格概率</h2>
      <p class="muted">N1 合格要同时满足：总分 ≥100/180，且每科 ≥19/60（基准分）。填入你最近做真题的正确率。</p>
      <div class="tbl-wrap"><table><thead><tr><th>科目</th><th>正确率%</th><th>题量</th></tr></thead><tbody>
        <tr><td>言語知識</td><td><input type="number" id="pLk" placeholder="${auto ? Math.round(auto.acc * 100) : '60'}" value="${passIn.lk ?? ''}"></td><td><input type="number" id="pLkN" value="${passIn.lkN}"></td></tr>
        <tr><td>読解</td><td><input type="number" id="pRd" value="${passIn.rd}"></td><td><input type="number" id="pRdN" value="${passIn.rdN}"></td></tr>
        <tr><td>聴解</td><td><input type="number" id="pLs" value="${passIn.ls}"></td><td><input type="number" id="pLsN" value="${passIn.lsN}"></td></tr>
      </tbody></table></div>
      <p class="muted">${auto ? `言語知識留空时，自动用最近 3 次整套模拟的正确率（${pct(auto.acc)}）。` : '言語知識留空时按 60% 计算。'}</p>
      <div class="row"><label>状态修正 <input type="number" id="pAdj" value="${passIn.adjust}"></label><label>波动σ <input type="number" id="pSig" value="${passIn.sigma0}"></label><button class="btn" id="pRun">计算</button></div>
      <p class="muted">状态修正：如果觉得模拟题比真题简单，填 -3 到 -5。波动σ：考场发挥的浮动，默认每科 ±4 分。</p>
    </div>
    <div class="card"><h2>反推：每科至少要多少分</h2><div id="need"></div></div>
    <div id="pOut"></div>`;
    $('#pRun').onclick = () => {
      const v = id => $(id).value === '' ? null : +$(id).value;
      passIn = { lk: v('#pLk'), lkN: +$('#pLkN').value || 40, rd: v('#pRd') ?? 60, rdN: +$('#pRdN').value || 30, ls: v('#pLs') ?? 60, lsN: +$('#pLsN').value || 30, adjust: +$('#pAdj').value || 0, sigma0: +$('#pSig').value || 0 };
      E.save('passIn', passIn); passOut();
    };
    passOut();
  }
  function passOut() {
    const secs = passSecs(), opt = { adjust: passIn.adjust, sigma0: passIn.sigma0 };
    const r = E.simulatePass(secs, opt), mg = E.marginal(secs, opt), best = mg.indexOf(Math.max(...mg));
    const verdict = r.pPass >= 0.85 ? '很稳' : r.pPass >= 0.6 ? '大概率能过' : r.pPass >= 0.35 ? '五五开' : '比较危险';
    const m = r.means.map(x => Math.round(x));
    $('#need').innerHTML = secs.map((s, j) => { const others = m.reduce((a, x, k) => k === j ? a : a + x, 0); const need = Math.max(19, 100 - others); return `<div class="secscore"><span>${s.name}</span><span>至少 <b>${need > 60 ? '（不可能）' : need}</b> 分</span></div>`; }).join('') + '<p class="muted sm">另外两科按预估分计算。</p>';
    $('#pOut').innerHTML = `
    <div class="grid4">
      <div class="kpi"><span>合格概率</span><b>${pct(r.pPass, 1)}</b><small>${verdict}</small></div>
      <div class="kpi"><span>期望总分</span><b>${r.expTotal.toFixed(0)}</b><small>/ 180</small></div>
      <div class="kpi"><span>最值得补</span><b>${secs[best].name}</b><small>+5% → 合格率 +${pct(Math.max(0, mg[best]), 1)}</small></div>
      <div class="kpi"><span>不合格原因</span><b>${r.failBy.sec > r.failBy.total ? '单科' : '总分'}</b><small>单科 ${pct(r.failBy.sec)} · 总分 ${pct(r.failBy.total)}</small></div>
    </div>
    <div class="card"><div class="tbl-wrap"><table><thead><tr><th>科目</th><th>预估</th><th>±σ</th><th>≥19</th><th>+5%后</th></tr></thead><tbody>
      ${secs.map((s, j) => `<tr><td>${s.name}</td><td>${r.means[j].toFixed(1)}</td><td>±${r.sds[j].toFixed(1)}</td><td>${pct(r.secOk[j], 1)}</td><td>+${pct(Math.max(0, mg[j]), 1)}</td></tr>`).join('')}
    </tbody></table></div>
      <h3>总分分布（模拟 20000 次）</h3>
      <div class="hist">${r.hist.map((h, i) => `<div class="${i >= 10 ? 'passz' : ''}" style="height:${Math.max(1, h / Math.max(...r.hist) * 100)}%" title="${i * 10}–${i * 10 + 9} 分：${pct(h, 1)}"></div>`).join('')}</div>
      <div class="hist-x">${r.hist.map((_, i) => `<span>${i % 3 === 0 ? i * 10 : ''}</span>`).join('')}</div>
      <p class="muted sm">绿色是 ≥100 分的部分。JLPT 实际用等值换算算分，这里只是近似。</p></div>`;
  }
  /* 对策 → 不会时怎么猜 */
  function gGuess() {
    const G = window.GUESS, cnt = [0, 0, 0, 0];
    G.keys.forEach(([, k]) => [...k].forEach(c => cnt[+c - 1]++));
    const tot = cnt.reduce((a, b) => a + b, 0), mx = Math.max(...cnt);
    $('#gbody').innerHTML = `
    <div class="card">
      <h2>正确答案在第几个？</h2>
      <p class="muted sm">统计了能拿到的回忆版答案（非官方）：${G.keys.map(k => esc(k[0])).join('、')}，共 ${tot} 题。</p>
      ${cnt.map((n, i) => `<div class="secrow"><span>选项 ${i + 1}</span><div class="pbar"><i style="width:${n / mx * 100}%"></i></div><span>${n} 题（${pct(n / tot)}）</span></div>`).join('')}
      <div class="note sm" style="margin-top:10px"><b>结论：</b>正确答案的位置分布得很均匀，这符合 JLPT 出题时会刻意平衡答案位置的做法。“全选 3”“选最长的”“答案不会连续重复”这类说法都没有依据，<b>纯猜的期望命中率就是 25%</b>（即時応答 3 选 1，是 33%）。样本只有 ${tot} 题，只能说明没有明显的偏向。</div>
    </div>
    <div class="card">
      <h2>能提高猜中率的只有排除法</h2>
      <div class="tbl-wrap"><table class="mini"><thead><tr><th>能排除几个</th><th>猜中率</th><th>10 道不会的言語知識题，期望多拿</th></tr></thead><tbody>
        ${[0, 1, 2].map(k => { const p = 1 / (4 - k); return `<tr><td>${k === 0 ? '一个都排除不了' : `排除 ${k} 个`}</td><td class="num"><b>${pct(p)}</b></td><td class="num">约 ${(10 * p * 1.36).toFixed(1)} 分</td></tr>`; }).join('')}
      </tbody></table></div>
      <p class="muted sm">按言語知識平均每题约 1.4 分估算（官方不公布每题分值，这里只是参考）。<b>永远不要空着</b>：答错不扣分，空着就一定是 0 分。</p>
    </div>
    <div class="card">
      <h2>各题型怎样排除</h2>
      ${G.rules.map((r, i) => `<div class="tip"><div class="tip-h"><span class="tip-n">${i + 1}</span><span class="jp">${esc(r[0])}</span></div><div class="tip-b">${esc(r[1])}</div></div>`).join('')}
    </div>
    <div class="card">
      <h2>考场上的“猜题”流程</h2>
      <ol>
        <li>一题卡住超过 1 分钟：先用上面的方法排除，在剩下的选项里选一个，涂上，在题号旁边做记号。</li>
        <li>做完一个大题马上涂卡，不要攒到最后。</li>
        <li>最后 5 分钟：所有没做的题先全部涂上（不要空着），再回头看做了记号的题。</li>
      </ol>
    </div>`;
  }

  function gLib() {
    $('#gbody').innerHTML = `
    <div class="card"><h2>言語知識・読解 各大题</h2><div class="tbl-wrap"><table><thead><tr><th>大题</th><th>内容</th><th>题数</th><th class="hide-sm">要点</th></tr></thead><tbody>${L.parts.map(r => `<tr><td class="jp">${r[0]}</td><td class="jp">${r[1]}</td><td>${r[2]}</td><td class="hide-sm muted">${r[4]}</td></tr>`).join('')}</tbody></table></div></div>
    <details class="card"><summary><b>全部文法考点（${E.predictGrammar().length}）</b> <span class="muted">点开考点看详解</span></summary><div class="glist">${E.predictGrammar().map(g => grow(g)).join('')}</div></details>
    <div class="card"><h2>数据管理</h2><p class="muted">学习记录只保存在这台手机的浏览器里。换手机或清理浏览器数据之前，请先导出备份。</p>
      <div class="row"><button class="btn ghost" id="bkOut">导出备份</button><button class="btn ghost" id="bkIn">导入备份</button><button class="btn ghost" id="bkReset">清空全部记录</button></div></div>`;
    bindG('#gbody'); bindMastered('#gbody');
    const KEYS = ['mastered', 'history', 'wrong', 'srs', 'qstats', 'fixed', 'wrongLog', 'sprint', 'aiNotes', 'vstats', 'passIn', 'sprintDiagnostic', 'packs', 'heatOverride', 'params', 'tierOpen'];
    $('#bkOut').onclick = () => { const d = {}; KEYS.forEach(k => d[k] = E.load(k, null)); copyText(JSON.stringify(d), '备份已复制到剪贴板，请粘贴保存到备忘录或者发给自己'); };
    $('#bkIn').onclick = () => { const t = prompt('粘贴备份内容：'); if (!t) return; try { const d = JSON.parse(t); KEYS.forEach(k => { if (d[k] != null) E.save(k, d[k]); }); location.reload(); } catch (e) { alert('备份格式不对'); } };
    $('#bkReset').onclick = () => { if (confirm('确定清空全部学习记录？清空后无法恢复。')) { KEYS.forEach(k => { try { localStorage.removeItem('n1_' + k); } catch (e) {} }); location.reload(); } };
  }

  /* ---------- 启动 ---------- */
  let start = 'home'; try { start = localStorage.getItem('n1_tab') || 'home'; } catch (e) {}
  const diagnosticMatch = /^#diagnostic=(\d+),(\d+),(\d+)$/.exec(location.hash);
  if (diagnosticMatch) {
    const values = diagnosticMatch.slice(1).map(Number);
    if (values.every((value, index) => value <= [25, 19, 22][index])) E.save('sprintDiagnostic', values);
    window.history.replaceState(null, '', location.pathname + location.search);
    start = 'home';
  }
  const goHash = () => { const m = /^#go=([a-z0-9]+(?::[a-z0-9]+)?)$/i.exec(location.hash); if (m) window.history.replaceState(null, '', location.pathname + location.search); return m && m[1]; };
  start = goHash() || start;
  window.addEventListener('hashchange', () => { const g = goHash(); if (g) show(g); });
  show(start);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
