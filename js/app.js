/* JLPT N1 压题系统 — 界面 v2 */
(function () {
  const E = window.ENGINE;
  const $ = s => document.querySelector(s);
  const $$ = s => document.querySelectorAll(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pct = (p, d = 0) => (p * 100).toFixed(d) + '%';
  const ul = s => esc(s).replace(/【(.+?)】/g, '<u>$1</u>');
  const GMAP = {}; E.grammarPool().forEach(g => GMAP[g.id] = g);
  const L = window.LIBRARY, ST = window.STRATEGY;

  let mastered = E.load('mastered', {});
  let history = E.load('history', []);
  let wrong = E.load('wrong', {});
  let srs = E.load('srs', {});
  let passIn = E.load('passIn', { lk: null, lkN: 40, rd: 60, rdN: 30, ls: 60, lsN: 30, adjust: 0, sigma0: 4 });
  // 清理旧版错题 key（旧格式 sec:数字）
  Object.keys(wrong).forEach(k => { if (/^\w+:\d+$/.test(k)) delete wrong[k]; }); E.save('wrong', wrong);

  /* ---------- 顶部、导航 ---------- */
  $('#examName').textContent = '2026年12月6日（日）· 第2回';
  function tick() {
    const ms = new Date(window.EXAM.date) - new Date();
    if (ms <= 0) { $('#countdown').textContent = '考试日，加油！'; return; }
    const d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.floor(ms % 36e5 / 6e4);
    $('#countdown').textContent = `距开考 ${d}天${h}时${m}分`;
  }
  tick(); setInterval(tick, 30000);

  const TABS = { home: renderHome, predict: renderPredict, exam: renderExamTab, review: renderReview, tips: renderTips, strategy: renderStrategy, library: renderLibrary };
  $$('[data-tab]').forEach(b => b.onclick = () => show(b.dataset.tab));
  function show(t) {
    if (!TABS[t]) t = 'home';
    $$('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    $$('.tab').forEach(s => s.classList.toggle('on', s.id === 'tab-' + t));
    TABS[t](); window.scrollTo(0, 0);
    try { localStorage.setItem('n1_tab', t); } catch (e) {}
  }
  function subtabs(cur, list, cb) {
    return `<div class="subtabs">${list.map(([k, t]) => `<button data-sub="${k}" class="${cur === k ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  }
  function bindSub(root, cb) { $$(root + ' [data-sub]').forEach(b => b.onclick = () => cb(b.dataset.sub)); }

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

  /* ================= 首页 ================= */
  function renderHome() {
    const g = E.predictGrammar(), top = g.slice(0, 15);
    const last = history[history.length - 1];
    const sim = E.simulatePass(passSecs(), { adjust: passIn.adjust, sigma0: passIn.sigma0, trials: 8000 });
    const q = E.reviewQueue(srs, mastered, wrong);
    const dl = E.daysLeft();
    $('#tab-home').innerHTML = `
    <div class="grid">
      <div class="card"><div class="muted">距离考试</div><div class="stat">${dl}<small> 天</small></div><div class="muted">2026-12-06（日）</div></div>
      <div class="card"><div class="muted">估计合格概率</div><div class="stat">${pct(sim.pPass)}</div><div class="muted">期望 ${sim.expTotal.toFixed(0)}/180 · <a href="#" data-go="strategy">去调整</a></div></div>
      <div class="card"><div class="muted">今日复习</div><div class="stat">${q.due.length + q.fresh.length}<small> 张</small></div><div class="muted"><a href="#" data-go="review">开始复习 →</a></div></div>
      <div class="card"><div class="muted">最近模拟</div><div class="stat">${last ? last.correct + '<small>/' + last.total + '</small>' : '—'}</div><div class="muted"><a href="#" data-go="exam">${last ? '再做一套' : '做第一套压题卷'} →</a></div></div>
    </div>
    ${dl <= 1 ? `<div class="card note"><b>明天就考试了：</b>打开「复习 → 考前速查表」过一遍就好，今天不要再刷新题。</div>` : ''}
    <div class="card">
      <h2>12月N1 文法押题 TOP 15</h2>
      <p class="muted">综合了 2010–2025 年历年出题次数、近两场回忆版和热度估计。勾选表示已掌握。</p>
      <div class="tbl-wrap">${grammarTable(top, false)}</div>
      <p><a href="#" data-go="predict">查看全部 ${g.length} 个考点 →</a></p>
    </div>
    <div class="card plan">
      <h2>考前冲刺安排</h2>
      <ol>${planDays().map(p => `<li class="${p.today ? 'today' : ''}"><b>${p.d}</b> ${p.t}</li>`).join('')}</ol>
    </div>`;
    bindGo('#tab-home'); bindMastered('#tab-home');
  }
  function planDays() {
    const items = {
      '2026-12-01': '做一套「压题卷」摸底；把文法 TOP 40 过一遍，没把握的不要勾。',
      '2026-12-02': '「复习」完成今日卡片；做「听解」练习一轮；文法压题卷再做一套。',
      '2026-12-03': '文字词汇：漢字読み长音/促音/浊音陷阱 + 言い換え副词；读解练习计时。',
      '2026-12-04': '按真实时间做一整套（言語知識・読解 110 分钟 + 聴解约 55 分钟）；做「错题卷」。',
      '2026-12-05': '不刷新题：只看「考前速查表」和错题；打印「应考清单」并准备好物品；早睡。',
      '2026-12-06': '考试当天：每题都填，单科 ≥19 分；读解先做情報検索；听解先看选项。',
    };
    const t = E.today();
    return Object.entries(items).filter(([d]) => d >= t || d === E.examDay()).map(([d, x]) => ({ d: d.slice(5).replace('-', '/') + (d === t ? '（今天）' : ''), t: x, today: d === t }));
  }
  function bindGo(root) { $$(root + ' [data-go]').forEach(a => a.onclick = e => { e.preventDefault(); show(a.dataset.go); }); }

  function grammarTable(list, editable) {
    return `<table class="gt"><thead><tr><th>#</th><th>考点</th><th class="hide-sm">意思 / 例句</th><th>概率</th>${editable ? '<th class="hide-sm">历年</th><th>热度</th>' : ''}<th>掌握</th></tr></thead><tbody>
    ${list.map((g, i) => `<tr class="${mastered[g.id] ? 'done' : ''}">
      <td>${i + 1}</td>
      <td class="jp"><b>${esc(g.pattern)}</b><div class="show-sm muted">${esc(g.meaning)}</div><span class="tag">${esc(g.cat)}</span>${g.recent ? ` <span class="tag warn">${g.recent === '2607' ? '26年7月考过' : '25年12月考过'}</span>` : ''}</td>
      <td class="hide-sm">${esc(g.meaning)}<br><span class="jp muted">${esc(g.example)}</span></td>
      <td><span class="pval">${pct(g.p, 1)}</span><div class="pbar"><i style="width:${Math.min(100, g.p / 0.3 * 100)}%"></i></div></td>
      ${editable ? `<td class="hide-sm muted">${g.isCat ? '类别' : `正${g.T}/干${g.D}`}</td><td><select data-heat="${g.id}">${[1, 2, 3, 4, 5].map(h => `<option ${h === g.heat ? 'selected' : ''}>${h}</option>`).join('')}</select></td>` : ''}
      <td><input type="checkbox" data-m="${g.id}" ${mastered[g.id] ? 'checked' : ''}></td></tr>`).join('')}
    </tbody></table>`;
  }
  function bindMastered(root) {
    $$(root + ' [data-m]').forEach(c => c.onchange = () => {
      if (c.checked) mastered[c.dataset.m] = 1; else delete mastered[c.dataset.m];
      E.save('mastered', mastered); c.closest('tr').classList.toggle('done', c.checked);
    });
  }

  /* ================= 押题 ================= */
  let pSub = 'grammar', pFilter = { q: '', cat: '', hideDone: false };
  function renderPredict() {
    $('#tab-predict').innerHTML = subtabs(pSub, [['grammar', '文法'], ['vocab', '文字词汇'], ['reading', '读解'], ['listening', '听解'], ['model', '模型说明']]) + '<div id="pbody"></div>';
    bindSub('#tab-predict', s => { pSub = s; renderPredict(); });
    ({ grammar: pGrammar, vocab: pVocab, reading: pReading, listening: pListening, model: pModel })[pSub]();
  }

  function pGrammar() {
    const all = E.predictGrammar(), cats = [...new Set(all.map(g => g.cat))];
    const list = all.filter(g => (!pFilter.q || (g.pattern + g.meaning + g.example).includes(pFilter.q)) && (!pFilter.cat || g.cat === pFilter.cat) && (!pFilter.hideDone || !mastered[g.id]));
    const exp = all.reduce((s, x) => s + x.p, 0), done = all.filter(g => mastered[g.id]).reduce((s, x) => s + x.p, 0);
    $('#pbody').innerHTML = `
    <div class="card">
      <h2>文法押题（${all.length} 个考点）</h2>
      <p class="muted">“概率”指这个考点在 12 月的問題5–7 里作为正确答案或干扰项出现的可能性。按概率加权算，你已经掌握了 <b>${exp ? pct(done / exp) : '0%'}</b>。「历年」一栏是 2010–2025 年出现次数：正=正确答案，干=干扰项。</p>
      <div class="row" style="margin:10px 0">
        <input type="text" id="pq" placeholder="搜索" value="${esc(pFilter.q)}">
        <select id="pcat"><option value="">全部分类</option>${cats.map(c => `<option ${c === pFilter.cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        <label class="muted"><input type="checkbox" id="phide" ${pFilter.hideDone ? 'checked' : ''}> 隐藏已掌握</label>
        <button class="btn ghost sm" id="presetheat">恢复默认热度</button>
      </div>
      <div class="tbl-wrap">${grammarTable(list, true)}</div>
    </div>`;
    $('#pq').oninput = e => { pFilter.q = e.target.value; clearTimeout(pGrammar._t); pGrammar._t = setTimeout(() => { pGrammar(); const i = $('#pq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 300); };
    $('#pcat').onchange = e => { pFilter.cat = e.target.value; pGrammar(); };
    $('#phide').onchange = e => { pFilter.hideDone = e.target.checked; pGrammar(); };
    $('#presetheat').onclick = () => { E.save('heatOverride', {}); pGrammar(); };
    $$('[data-heat]').forEach(s => s.onchange = () => { const o = E.load('heatOverride', {}); o[s.dataset.heat] = +s.value; E.save('heatOverride', o); pGrammar(); });
    bindMastered('#pbody');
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
  function pVocab() {
    const v = E.predictVocab();
    $('#pbody').innerHTML = `
    <div class="card"><h2>文字词汇：题型押题</h2>
      <p class="muted">N1 词汇量太大，押单个词意义不大；押“会怎么考”更划算。以下是基于近年出题风格的估计。</p>
      ${typeTable(VOCAB_TYPES)}</div>
    <div class="card"><h2>近两场已考词汇（回忆版）</h2>
      <p class="muted">同一个词连续两场都考的情况很少见，这些词 12 月再考原题的概率偏低。不过同一系列的词经常会考，比如 ～やか 系（すみやか・しなやか・ささやか）、承 系（承諾・承認・継承）。</p>
      ${Object.entries(window.RECENT_VOCAB).map(([k, arr]) => `<h3>${k}</h3><div class="chips jp">${arr.map(w => `<span>${esc(w)}</span>`).join('')}</div>`).join('')}</div>
    <div class="card"><h2>本系统词汇题库的出题概率</h2>
      <div class="note">问题1–4 一共只有 25 题，所以任何一个具体单词的出题概率都只有 1–3%。这个表适合用来查漏补缺。</div>
      <div class="tbl-wrap" style="margin-top:10px"><table><thead><tr><th>#</th><th>题型</th><th>词</th><th>答案</th><th>概率</th></tr></thead><tbody>
      ${v.map((x, i) => `<tr><td>${i + 1}</td><td><span class="tag">${x.type}</span></td><td class="jp"><b>${esc(x.word)}</b></td><td class="jp">${esc(x.ans)}</td><td>${pct(x.p, 1)}</td></tr>`).join('')}
      </tbody></table></div></div>`;
  }
  function typeTable(rows) {
    return `<div class="tbl-wrap"><table><thead><tr><th>大题</th><th>预测</th><th>概率</th><th class="hide-sm">例</th></tr></thead><tbody>
      ${rows.map(t => `<tr><td class="jp">${esc(t[0])}</td><td>${esc(t[1])}</td><td><span class="pval">${pct(t[2])}</span><div class="pbar"><i style="width:${t[2] * 100}%"></i></div></td><td class="hide-sm jp muted">${esc(t[3])}</td></tr>`).join('')}
    </tbody></table></div>`;
  }

  const READ_THEMES = [
    ['科技与人（AI、数字化、信息社会）', 0.70, '2025–2026 年最热的话题。论点通常是“技术本身无罪，关键看人怎么用”'],
    ['语言与沟通（敬语、表达、误解）', 0.55, '日本读解的老牌主题'],
    ['学习、教育与成长', 0.55, '“失败的价值”“自主学习”“兴趣与专业”'],
    ['工作方式与社会（老龄化、劳动、地方）', 0.50, '常出现在統合理解（A/B 两篇对比）'],
    ['艺术、创作、读书', 0.45, '长文常见，作者的感受和价值观'],
    ['科学研究方法与常识的反思', 0.40, '“常识不一定正确”“研究需要耐心”'],
    ['环境、自然与人类', 0.35, '较常规'],
  ];
  const READ_TYPES = [
    ['問題13 情報検索', '公告/广告/规定，问“谁可以/要花多少钱/哪天”', 0.95, '先读题，逐条核对条件'],
    ['問題11 統合理解', 'A、B 两篇对同一话题的观点比较', 0.95, '找“共同点/不同点”，看每篇最后一句'],
    ['問題12 主張理解', '作者最想说的是什么', 0.95, '答案多在最后一段，注意「のではないか」「べきだ」'],
    ['問題8–10', '“下划线部分指的是什么”', 0.85, '往前找指示词的内容'],
    ['問題8–10', '“作者为什么这么说”（理由题）', 0.85, '找「から・ため・のは～からだ」'],
  ];
  function pReading() {
    $('#pbody').innerHTML = `
    <div class="card"><h2>读解：主题押题</h2><p class="muted">读解的文章没法押中原文，但押中话题能帮你熟悉背景词汇和论证套路。概率为主观估计（至少一篇文章涉及该话题）。</p>
      <div class="tbl-wrap"><table><thead><tr><th>话题</th><th>概率</th><th class="hide-sm">说明</th></tr></thead><tbody>
      ${READ_THEMES.map(t => `<tr><td>${t[0]}</td><td><span class="pval">${pct(t[1])}</span><div class="pbar"><i style="width:${t[1] * 100}%"></i></div></td><td class="hide-sm muted">${t[2]}</td></tr>`).join('')}
      </tbody></table></div></div>
    <div class="card"><h2>读解：题型押题</h2>${typeTable(READ_TYPES)}</div>
    <div class="card"><h2>主旨句信号词</h2><div class="chips jp">${['～のではないだろうか', '～べきだ', '～にほかならない', '～こそ', 'つまり', '要するに', 'むしろ', '～ではなく～', 'もちろん～が、', 'だからといって～わけではない', '大切なのは～'].map(w => `<span>${w}</span>`).join('')}</div>
      <p><a href="#" data-go="exam">去做读解练习 →</a></p></div>`;
    bindGo('#pbody');
  }
  const LISTEN_TYPES = [
    ['問題1 課題理解', '“接下来先做什么”，最后的决定会推翻前面的提议', 0.95, '听到「やっぱり」「それより」要注意'],
    ['問題2 ポイント理解', '问理由/原因/最在意的点', 0.95, '先看选项，听到“でも/実は”后面是重点'],
    ['問題4 即時応答', '敬语、客套话、反语（「～ばよかったのに」）', 0.90, '本系统听解练习专门练这个'],
    ['問題4 即時応答', '近两场出现过：～だけある、聞くに聞けない、～を機に', 0.40, '同类表达：～ずにはいられない、～てしかるべき'],
    ['問題5 統合理解', '3 人讨论 + 2 人各自选哪个', 0.95, '必须做笔记，选项 1–4 各写关键词'],
  ];
  function pListening() {
    $('#pbody').innerHTML = `<div class="card"><h2>听解：题型押题</h2>${typeTable(LISTEN_TYPES)}
      <h3>听解技巧</h3><ul>${ST.listen.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <p><a href="#" data-go="exam">去做即時応答练习（手机朗读）→</a></p></div>`;
    bindGo('#pbody');
  }

  function pModel() {
    const P = E.params;
    $('#pbody').innerHTML = `
    <div class="card">
      <h2>出题概率是怎么算的</h2>
      <ol>
        <li><b>热度先验</b> π = S·c·mult·hᵏ / Σ(mult·hᵏ)：S≈19 个文法题位，c=考点池覆盖率，h=人工热度。</li>
        <li><b>历年数据收缩估计</b> λ = (T + β·D + k0·π) / (N + k0)：T=作正确答案次数，D=作干扰项次数，N=31 场（2010-07～2025-12）。k0 表示热度先验相当于几场考试的权重。</li>
        <li><b>近期修正</b>：2026-07 刚考过的 ×r1，2025-12 考过的 ×r2。这是假设，可以把它们设成 1 来关掉。</li>
        <li><b>概率</b> P = 1 − e<sup>−λ</sup>。敬语、授受、文章语法属于类别考点，没有逐场数据，只用热度先验。</li>
      </ol>
      <div class="row">
        <label>S <input type="number" id="mS" value="${P.slots}"></label>
        <label>c <input type="number" id="mC" value="${P.coverage}" step="0.05"></label>
        <label>k <input type="number" id="mK" value="${P.k}" step="0.5"></label>
        <label>β <input type="number" id="mB" value="${P.beta}" step="0.1"></label>
        <label>k0 <input type="number" id="mK0" value="${P.k0}" step="1"></label>
        <label>r1 <input type="number" id="mR1" value="${P.r1}" step="0.05"></label>
        <label>r2 <input type="number" id="mR2" value="${P.r2}" step="0.05"></label>
      </div>
      <div class="row" style="margin-top:8px"><button class="btn" id="mSave">保存并重算</button><button class="btn ghost" id="mReset">恢复默认</button></div>
      <h3>数据来源</h3>
      <ul class="muted">
        <li>历年次数：<a href="https://community.bunpro.jp/t/jlpt-n1-past-grammar-points-sorted-by-frequency/198100" target="_blank" rel="noopener">Bunpro 社区 N1 文法频次统计</a>（基于网传真题，非官方）</li>
        <li>2026年7月：<a href="https://johnysenseijp.com/self_view.php?id=332" target="_blank" rel="noopener">抓尼先生回忆版</a>；2025年12月：<a href="https://m.mojidict.com/article/oneFMiIVJu" target="_blank" rel="noopener">MOJi 老师回忆版</a>（句型名是本系统根据题目推断的）</li>
      </ul>
      <h3>局限</h3>
      <ul class="muted"><li>真题样本只有 31 场，单个考点的统计误差很大。</li><li>回忆版不一定准确。</li><li>没有人能提前知道真题。概率只用来决定复习的先后顺序。</li></ul>
    </div>`;
    $('#mSave').onclick = () => {
      Object.assign(E.params, { slots: +$('#mS').value, coverage: +$('#mC').value, k: +$('#mK').value, beta: +$('#mB').value, k0: +$('#mK0').value, r1: +$('#mR1').value, r2: +$('#mR2').value });
      E.save('params', E.params); pSub = 'grammar'; renderPredict();
    };
    $('#mReset').onclick = () => { Object.assign(E.params, E.DEFAULTS); E.save('params', {}); pModel(); };
  }

  /* ================= 做题 ================= */
  let exam = null, examMode = '', examStart = 0, eSub = 'mock';
  function renderExamTab() {
    if (exam) return renderExam();
    $('#tab-exam').innerHTML = subtabs(eSub, [['mock', '模拟卷'], ['listen', '听解练习'], ['pack', 'AI 题包']]) + '<div id="ebody"></div>';
    bindSub('#tab-exam', s => { eSub = s; renderExamTab(); });
    ({ mock: eMock, listen: eListen, pack: ePack })[eSub]();
  }
  function eMock() {
    const wc = Object.keys(wrong).length;
    $('#ebody').innerHTML = `
    <div class="card">
      <h2>言語知識 + 読解 模拟卷</h2>
      <p class="muted">問題1–7（约 44 题），加读解短文 2 篇、中文或長文 1 篇。压题卷会按出题概率抽题，概率高的考点更容易被抽到。</p>
      <div class="row">
        <button class="btn" data-mode="predict">压题卷</button>
        <button class="btn ghost" data-mode="random">随机卷</button>
        <button class="btn ghost" data-mode="wrong" ${wc ? '' : 'disabled'}>错题卷（${wc}）</button>
      </div>
      <h3>专项练习</h3>
      <div class="row">
        <button class="btn ghost sm" data-only="grammar">文法 30 题</button>
        <button class="btn ghost sm" data-only="kanji,context,para,usage">文字词汇</button>
        <button class="btn ghost sm" data-only="order">並べ替え</button>
        <button class="btn ghost sm" data-only="passage">文章の文法</button>
        <button class="btn ghost sm" data-only="reading">短文・情報検索</button>
        <button class="btn ghost sm" data-only="longread">中文・長文・統合・主張</button>
      </div>
    </div>
    ${history.length ? `<div class="card"><h2>历史成绩</h2><div class="tbl-wrap"><table><thead><tr><th>时间</th><th>类型</th><th>得分</th><th>折算</th></tr></thead><tbody>
      ${history.slice().reverse().slice(0, 15).map(h => `<tr><td>${new Date(h.t).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td><td>${esc(h.label || h.mode)}</td><td>${h.correct}/${h.total}</td><td>${Math.round(h.correct / h.total * 60)}/60</td></tr>`).join('')}
    </tbody></table></div></div>` : ''}`;
    $$('#ebody [data-mode]').forEach(b => b.onclick = () => startExam(b.dataset.mode, null, b.textContent));
    $$('#ebody [data-only]').forEach(b => b.onclick = () => startExam('predict', b.dataset.only.split(','), b.textContent));
  }
  function startExam(mode, only, label) {
    examMode = mode; exam = E.buildExam(mode, only); exam.label = label.replace(/（\d+）/, ''); exam.only = only; examStart = Date.now();
    if (!exam.length) { alert('没有可出的题'); exam = null; return; }
    renderExam();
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
    $('#tab-exam').innerHTML = `<div class="examtop row"><b>${esc(exam.label)}</b><span class="muted" id="timer"></span></div>` + exam.map((sec, si) => `
      <div class="card"><h2 class="jp">${sec.title}</h2><p class="muted jp">${sec.inst}</p>
      ${sec.qs.map((q, qi) => { no++; return `${preHTML(q)}
        <div class="q">
          <div class="stem">${no}. ${stemHTML(q)}</div>
          <div class="opts ${['usage', 'reading', 'longread'].includes(q.sec) ? 'col' : ''}">
            ${q.o.map((o, oi) => {
              const cls = graded ? (oi === q.a ? 'right' : oi === q.pick ? 'bad' : '') : '';
              return `<label class="${cls}"><input type="radio" name="r-${si}-${qi}" value="${oi}" ${q.pick === oi ? 'checked' : ''} ${graded ? 'disabled' : ''}> ${oi + 1}. ${esc(o)}</label>`;
            }).join('')}
          </div>
          ${graded ? `<div class="exp">${explain(q)}</div>` : ''}
        </div>`; }).join('')}
      </div>`).join('') + (graded ? `<div class="row"><button class="btn" id="again">返回</button></div>` : `<div class="row"><button class="btn" id="submitExam">交卷</button><button class="btn ghost" id="quitExam">放弃</button></div>`);
    if (graded) { $('#again').onclick = () => { exam = null; renderExamTab(); }; return; }
    $$('#tab-exam input[type=radio]').forEach(r => r.onchange = () => { const [, si, qi] = r.name.split('-'); exam[si].qs[qi].pick = +r.value; });
    $('#submitExam').onclick = () => {
      const left = exam.reduce((s, x) => s + x.qs.filter(q => q.pick == null).length, 0);
      if (left && !confirm(`还有 ${left} 题没做，确定交卷吗？（考场上一定不要空着）`)) return;
      gradeExam();
    };
    $('#quitExam').onclick = () => { if (confirm('放弃这套题？')) { exam = null; renderExamTab(); } };
    clearInterval(renderExam._t);
    renderExam._t = setInterval(() => { const el = $('#timer'); if (!el || !exam) return clearInterval(renderExam._t); const s = Math.floor((Date.now() - examStart) / 1000); el.textContent = `用时 ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, 1000);
  }
  function explain(q) {
    const r = q.raw, ok = q.pick === q.a;
    let s = ok ? '✔ 正确。' : `✘ 正确答案：${q.a + 1}. ${esc(q.o[q.a])}。`;
    if (q.sec === 'order') s += ` 完整句子：<span class="jp">${esc(r.b + r.p.join('') + r.f)}</span>`;
    const g = r.g && GMAP[r.g];
    if (g) s += ` 考点：<b class="jp">${esc(g.pattern)}</b> — ${esc(g.meaning)}。例：<span class="jp">${esc(g.example)}</span>`;
    if (r.exp) s += ' ' + esc(r.exp);
    if (r.tip) s += ' ' + esc(r.tip);
    if (q.sec === 'usage' && !r.exp) s += ' 其他三句都有搭配或语义错误。';
    return s;
  }
  function gradeExam() {
    clearInterval(renderExam._t);
    let correct = 0, total = 0; const per = {};
    exam.forEach(sec => {
      per[sec.title] = [0, sec.qs.length];
      sec.qs.forEach(q => {
        total++;
        if (q.pick === q.a) { correct++; per[sec.title][0]++; if (wrong[q.key]) { delete wrong[q.key]; delete srs['w:' + q.key]; } }
        else { wrong[q.key] = (wrong[q.key] || 0) + 1; delete srs['w:' + q.key]; }
      });
    });
    E.save('wrong', wrong); E.save('srs', srs);
    const isFull = !exam.only;
    history.push({ t: Date.now(), mode: examMode, label: exam.label, correct, total, per, lk: isFull });
    E.save('history', history);
    renderExam(true);
    const box = document.createElement('div'); box.className = 'card';
    box.innerHTML = `<h2>成绩：${correct} / ${total}（${pct(correct / total)}）</h2>
      ${Object.entries(per).map(([k, v]) => `<div class="secscore"><span class="jp">${k}</span><span>${v[0]} / ${v[1]}</span></div>`).join('')}
      <p class="muted">用时 ${Math.floor((Date.now() - examStart) / 60000)} 分钟。做错的题已经加进错题本，会自动排进「复习」。${isFull ? '合格概率会参考最近 3 次整套成绩来估算。' : ''}</p>`;
    $('#tab-exam').prepend(box); window.scrollTo(0, 0);
  }

  /* ---- 听解练习（Web Speech 朗读） ---- */
  let lsState = null;
  function jaVoice() { const vs = speechSynthesis.getVoices(); return vs.find(v => /ja[-_]JP/i.test(v.lang)) || vs.find(v => /^ja/i.test(v.lang)); }
  function speak(text, rate) {
    if (!('speechSynthesis' in window)) { alert('这个浏览器不支持语音朗读'); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.lang = 'ja-JP'; u.rate = rate || 1; const v = jaVoice(); if (v) u.voice = v;
    speechSynthesis.speak(u);
  }
  function eListen() {
    if (!lsState) {
      const arr = window.Q_LISTEN.slice().sort(() => Math.random() - 0.5).slice(0, 10);
      lsState = { qs: arr.map(q => { const sh = E.shuffleOpts(q.o, q.a); return { raw: q, o: sh.o, a: sh.a, key: E.qkey('listen', q) }; }), i: 0, score: 0, rate: 1 };
    }
    const st = lsState, q = st.qs[st.i];
    const hasVoice = 'speechSynthesis' in window;
    if (!q) {
      $('#ebody').innerHTML = `<div class="card"><h2>即時応答：${st.score} / ${st.qs.length}</h2><p class="muted">考试中的即時応答有 11–14 题，每题只放一遍。</p><button class="btn" id="lsAgain">再来一轮</button></div>`;
      $('#lsAgain').onclick = () => { lsState = null; eListen(); }; return;
    }
    $('#ebody').innerHTML = `
    <div class="card">
      <h2>問題4 即時応答（${st.i + 1}/${st.qs.length}）</h2>
      <p class="muted">${hasVoice ? '点“播放”听一句话，再选出最合适的回答。先别看文字，像考试那样只听。' : '当前浏览器不支持朗读，只能看文字练习。'}${hasVoice && !jaVoice() ? '<br>⚠ 没检测到日语语音包。安卓可以在“设置 → 文字转语音 → 安装语音数据”里装日语。' : ''}</p>
      <div class="row"><button class="btn" id="lsPlay">▶ 播放</button><button class="btn ghost sm" id="lsSlow">慢速</button><button class="btn ghost sm" id="lsShow">显示原文</button></div>
      <div class="stem jp" id="lsText" style="display:none;margin-top:10px">${esc(q.raw.say)}</div>
      <div class="opts col" style="margin-top:12px" id="lsOpts">${q.o.map((o, i) => `<label data-i="${i}"><span class="opt-num">${i + 1}.</span> <span class="lsopt">${esc(o)}</span></label>`).join('')}</div>
      <div class="exp" id="lsExp"></div>
    </div>`;
    $('#lsPlay').onclick = () => speak(q.raw.say, 1);
    $('#lsSlow').onclick = () => speak(q.raw.say, 0.75);
    $('#lsShow').onclick = () => { $('#lsText').style.display = ''; };
    let answered = false;
    $$('#lsOpts label').forEach(l => l.onclick = () => {
      if (answered) return; answered = true;
      const i = +l.dataset.i, ok = i === q.a;
      if (ok) st.score++; else wrong[q.key] = (wrong[q.key] || 0) + 1; E.save('wrong', wrong);
      $$('#lsOpts label').forEach(x => { const j = +x.dataset.i; if (j === q.a) x.classList.add('right'); else if (j === i) x.classList.add('bad'); });
      $('#lsText').style.display = '';
      $('#lsExp').innerHTML = (ok ? '✔ ' : '✘ ') + esc(q.raw.tip) + '<div class="row" style="margin-top:8px"><button class="btn sm" id="lsNext">下一题</button></div>';
      $('#lsNext').onclick = () => { st.i++; eListen(); };
    });
    if (hasVoice) setTimeout(() => speak(q.raw.say, 1), 300);
  }

  /* ---- AI 题包 ---- */
  function aiPrompt() {
    const top = E.predictGrammar().filter(g => !g.isCat).slice(0, 30).map(g => g.pattern).join('、');
    return `请为 2026 年 12 月 JLPT N1 出一套原创练习题，严格按真题风格，只输出 JSON，不要任何解释。
重点考查以下高概率文法：${top}；以及敬语、授受、文章语法。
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
      <ol>
        <li>点“复制出题提示词”。提示词里已经带上了当前出题概率最高的 30 个考点。</li>
        <li>粘贴到电脑上的 Claude 或 Codex，让它生成 JSON。</li>
        <li>把 JSON 发到手机（微信文件传输助手等），粘贴到下面，点“导入”。</li>
      </ol>
      <div class="row"><button class="btn" id="cpPrompt">复制出题提示词</button></div>
      <textarea id="packIn" rows="8" placeholder="把 AI 生成的 JSON 粘贴到这里，或者选择 .json 文件"></textarea>
      <div class="row"><input type="file" id="packFile" accept=".json,application/json"><button class="btn" id="packImport">导入</button></div>
      <p class="muted" id="packMsg"></p>
    </div>
    <div class="card"><h2>已导入的题包（${packs.length}）</h2>
      ${packs.length ? packs.map((p, i) => `<div class="secscore"><span>${esc(p.name || 'AI题包')} · ${Object.keys(E.PACK_KEYS).reduce((s, k) => s + (p[k] || []).length, 0)} 题</span><button class="btn ghost sm" data-del="${i}">删除</button></div>`).join('') : '<p class="muted">还没有导入题包。</p>'}
      <p class="muted">导入的题会混进模拟卷和专项练习。AI 出的题偶尔会有错误，发现了直接删掉这个题包就行。</p>
    </div>`;
    $('#cpPrompt').onclick = () => copyText(aiPrompt(), '提示词已复制');
    $('#packFile').onchange = e => { const f = e.target.files[0]; if (f) f.text().then(t => $('#packIn').value = t); };
    $('#packImport').onclick = () => {
      try {
        let txt = $('#packIn').value.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
        const p = JSON.parse(txt), n = E.validatePack(p);
        packs.push(p); E.save('packs', packs);
        $('#packMsg').textContent = `导入成功：${n} 题。页面会刷新，让新题生效。`;
        setTimeout(() => location.reload(), 900);
      } catch (err) { $('#packMsg').textContent = '导入失败：' + err.message; }
    };
    $$('[data-del]').forEach(b => b.onclick = () => { if (confirm('删除这个题包？')) { packs.splice(+b.dataset.del, 1); E.save('packs', packs); location.reload(); } });
  }
  function copyText(t, msg) {
    const done = () => alert(msg);
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(done, fallback); else fallback();
    function fallback() { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { prompt('请手动复制：', t); } ta.remove(); }
  }

  /* ================= 复习 ================= */
  let rSub = 'today', rState = null;
  function renderReview() {
    $('#tab-review').innerHTML = subtabs(rSub, [['today', '今日复习'], ['wrong', '错题本'], ['cheat', '考前速查表']]) + '<div id="rbody"></div>';
    bindSub('#tab-review', s => { rSub = s; rState = null; renderReview(); });
    ({ today: rToday, wrong: rWrong, cheat: rCheat })[rSub]();
  }
  function cardFront(k) {
    if (k.startsWith('g:')) { const g = GMAP[k.slice(2)]; return g ? `<div class="jp big">${esc(g.pattern)}</div><div class="muted">这个句型是什么意思？</div>` : ''; }
    const key = k.slice(2), q = E.findByKey(key.split('#')[0]); if (!q) return '';
    const sec = key.split(':')[0], sub = key.split('#')[1];
    if (sec === 'passage') return `<div class="passage jp">${esc(q.text)}</div><div>（${+sub + 1}）选项：${q.qs[+sub].o.map(esc).join(' / ')}</div>`;
    if (sec === 'longread') { const sq = q.qs[+sub]; return `<details class="muted"><summary>${esc(q.kind)}「${esc(q.title || '')}」原文</summary><div class="passage jp">${esc(q.text).replace(/\n/g, '<br>')}</div></details><div class="jp">${esc(sq.q)}</div><div class="jp muted">${sq.o.map(esc).join(' / ')}</div>`; }
    if (sec === 'order') return `<div class="jp">${esc(q.b)} ＿ ＿ ★ ＿ ${esc(q.f)}</div><div class="jp muted">${q.p.map(esc).join(' / ')}</div>`;
    if (sec === 'usage') return `<div class="jp big">${esc(q.w)}</div><div class="muted">哪句用法正确？</div>`;
    if (sec === 'listen') return `<div class="jp">${esc(q.say)}</div><div class="jp muted">${q.o.map(esc).join(' / ')}</div>`;
    if (sec === 'reading') return `<div class="jp">${esc(q.q)}</div>`;
    return `<div class="jp">${ul(q.s)}</div><div class="jp muted">${q.o.map(esc).join(' / ')}</div>`;
  }
  function cardBack(k) {
    if (k.startsWith('g:')) { const g = GMAP[k.slice(2)]; return `<b>${esc(g.meaning)}</b><br><span class="jp">${esc(g.example)}</span>`; }
    const key = k.slice(2), q = E.findByKey(key.split('#')[0]), sec = key.split(':')[0], sub = key.split('#')[1];
    let ans, gid;
    if (sec === 'longread') { const sq = q.qs[+sub]; return `答案：<b class="jp">${esc(sq.o[sq.a])}</b>${sq.tip ? '<br>' + esc(sq.tip) : ''}`; }
    if (sec === 'passage') { const sq = q.qs[+sub]; ans = sq.o[sq.a]; gid = sq.g; }
    else if (sec === 'order') { ans = q.p[q.star] + '（' + q.b + q.p.join('') + q.f + '）'; gid = q.g; }
    else { ans = q.o[q.a]; gid = q.g; }
    const g = gid && GMAP[gid];
    return `答案：<b class="jp">${esc(ans)}</b>${g ? `<br>考点 <span class="jp">${esc(g.pattern)}</span>：${esc(g.meaning)}` : ''}${q.tip ? '<br>' + esc(q.tip) : ''}${q.exp ? '<br>' + esc(q.exp) : ''}`;
  }
  function rToday() {
    if (!rState) { const q = E.reviewQueue(srs, mastered, wrong); rState = { list: q.due.concat(q.fresh).filter(k => cardFront(k)), i: 0, ok: 0, totalFresh: q.totalFresh }; }
    const st = rState, k = st.list[st.i];
    if (!k) {
      $('#rbody').innerHTML = `<div class="card"><h2>今天的复习完成了 🎉</h2><p>${st.list.length ? `记住 ${st.ok} / ${st.list.length}。` : '今天没有到期的卡片。'}还没开始复习的卡片还有 ${Math.max(0, st.totalFresh - st.list.length)} 张，会自动分配到后面几天。</p>
        <p class="muted">复习节奏：答对的卡片会隔 1 → 2 → 3 天再出现，但最晚都会排到 12/5（考前一天）再过一遍；答错的当天会再出现。</p>
        <div class="row"><button class="btn ghost" id="rMore">再加 10 张新卡</button></div></div>`;
      $('#rMore').onclick = () => { const q = E.reviewQueue(srs, mastered, wrong); rState = { list: q.fresh.slice(0, 10).filter(k => cardFront(k)), i: 0, ok: 0, totalFresh: q.totalFresh }; rToday(); };
      return;
    }
    $('#rbody').innerHTML = `<div class="card flash">
      <div class="muted">${st.i + 1} / ${st.list.length} · ${k.startsWith('g:') ? '高频文法' : '错题'}${srs[k] ? ' · 第 ' + (srs[k].seen || 0) + ' 次' : ' · 新卡'}</div>
      <div class="front">${cardFront(k)}</div>
      <div class="back" id="back" style="display:none">${cardBack(k)}</div>
      <div class="row" id="rBtns"><button class="btn" id="rShow">看答案</button></div>
    </div>`;
    $('#rShow').onclick = () => {
      $('#back').style.display = '';
      $('#rBtns').innerHTML = `<button class="btn ghost" id="rNo">没记住</button><button class="btn" id="rYes">记住了</button>`;
      $('#rNo').onclick = () => grade(false); $('#rYes').onclick = () => grade(true);
    };
    function grade(ok) {
      E.srsGrade(srs, k, ok); E.save('srs', srs);
      if (ok) st.ok++; else st.list.push(k);
      st.i++; rToday();
    }
  }
  function rWrong() {
    const items = Object.entries(wrong).sort((a, b) => b[1] - a[1]);
    $('#rbody').innerHTML = `<div class="card"><h2>错题本（${items.length}）</h2>
      ${items.length ? '' : '<p class="muted">还没有错题。</p>'}
      ${items.map(([key, cnt]) => { const k = 'w:' + key; if (!cardFront(k)) return ''; return `<div class="q"><div class="muted">${esc(key.split(':')[0])} · 错 ${cnt} 次</div><div class="stem">${cardFront(k)}</div><div class="exp">${cardBack(k)}</div></div>`; }).join('')}
      ${items.length ? '<div class="row" style="margin-top:10px"><button class="btn ghost" id="clrW">清空错题本</button></div>' : ''}</div>`;
    const c = $('#clrW'); if (c) c.onclick = () => { if (confirm('确定清空错题本？')) { wrong = {}; E.save('wrong', wrong); rWrong(); } };
  }
  function cheatHTML() {
    const top = E.predictGrammar().slice(0, 45);
    const wk = Object.entries(wrong).sort((a, b) => b[1] - a[1]).slice(0, 20);
    return `<h2>N1 考前速查表 · 2026/12/6</h2>
      <h3>文法押题 TOP 45</h3>
      <table class="cheat"><tbody>${top.map((g, i) => `<tr><td>${i + 1}</td><td class="jp"><b>${esc(g.pattern)}</b></td><td>${esc(g.meaning)}</td><td>${pct(g.p)}</td></tr>`).join('')}</tbody></table>
      <h3>易混句型</h3><table class="cheat"><tbody>${L.confusing.map(c => `<tr><td class="jp"><b>${esc(c[0])}</b></td><td>${esc(c[1])}</td></tr>`).join('')}</tbody></table>
      <h3>敬语速查</h3><table class="cheat"><thead><tr><th>普通</th><th>尊敬语</th><th>谦让语</th></tr></thead><tbody>${L.keigo.map(r => `<tr>${r.map(x => `<td class="jp">${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>
      ${wk.length ? `<h3>我的高频错题</h3><ul>${wk.map(([k]) => `<li>${cardBack('w:' + k)}</li>`).join('')}</ul>` : ''}
      <h3>考场提醒</h3><ul>${ST.general.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  }
  function rCheat() {
    $('#rbody').innerHTML = `<div class="card"><div class="row noprint"><button class="btn" id="prCheat">打印 / 存为 PDF</button></div><div id="cheat">${cheatHTML()}</div></div>`;
    $('#prCheat').onclick = () => printHTML(cheatHTML());
  }
  function printHTML(html) { $('#print').innerHTML = html; document.body.classList.add('printing'); window.print(); setTimeout(() => document.body.classList.remove('printing'), 500); }

  /* ================= 策略 ================= */
  let sSub = 'pass';
  function renderStrategy() {
    $('#tab-strategy').innerHTML = subtabs(sSub, [['pass', '合格线计算'], ['time', '时间分配'], ['listen', '听解应对'], ['list', '应考清单']]) + '<div id="sbody"></div>';
    bindSub('#tab-strategy', s => { sSub = s; renderStrategy(); });
    ({ pass: sPass, time: sTime, listen: sListen, list: sList })[sSub]();
  }
  function sTime() {
    $('#sbody').innerHTML = `<div class="card"><h2>言語知識・読解（110 分钟）时间分配</h2>
      <div class="tbl-wrap"><table><thead><tr><th>部分</th><th>时间</th><th>要点</th></tr></thead><tbody>${ST.time.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <h3>建议做题顺序</h3><ol><li>問題1–4 文字词汇（快速过，不会就猜）</li><li>問題5–7 文法</li><li>問題13 情報検索（最容易得分）</li><li>問題8 短文 → 問題9 中文 → 問題10 長文</li><li>問題11 統合理解 → 問題12 主張理解</li><li>剩下的时间检查答题卡</li></ol>
      <h3>每个大题的时间参考</h3><div class="tbl-wrap"><table><thead><tr><th>大题</th><th>内容</th><th>题数</th><th>时间</th><th class="hide-sm">要点</th></tr></thead><tbody>${L.parts.map(r => `<tr><td class="jp">${r[0]}</td><td class="jp">${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td><td class="hide-sm muted">${r[4]}</td></tr>`).join('')}</tbody></table></div>
      <p class="muted">题数每次可能略有变化，以当天的试卷为准。</p></div>`;
  }
  function sListen() {
    $('#sbody').innerHTML = `<div class="card"><h2>听解应对</h2>
      <div class="tbl-wrap"><table><thead><tr><th>大题</th><th>内容</th><th>题数</th><th>对策</th></tr></thead><tbody>${L.listenParts.map(r => `<tr><td class="jp">${r[0]}</td><td class="jp">${r[1]}</td><td>${r[2]}</td><td>${esc(r[3])}</td></tr>`).join('')}</tbody></table></div>
      <h3>通用技巧</h3><ul>${ST.listen.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
  }
  function sList() {
    const html = `<h2>JLPT N1 应考清单 · 2026年12月6日（日）</h2>
      <h3>带齐物品</h3><ul class="check">${ST.bring.map(x => `<li>☐ ${esc(x)}</li>`).join('')}</ul>
      <h3>合格条件</h3><p>总分 ≥100/180，并且言語知識、読解、聴解<b>每科 ≥19/60</b>。</p>
      <h3>时间分配（言語知識・読解 110 分钟）</h3><table class="cheat"><tbody>${ST.time.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>
      <h3>听解</h3><ul>${ST.listen.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <h3>考场提醒</h3><ul>${ST.general.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
    $('#sbody').innerHTML = `<div class="card"><div class="row noprint"><button class="btn" id="prList">打印 / 存为 PDF</button></div>${html}</div>`;
    $('#prList').onclick = () => printHTML(html);
  }
  function sPass() {
    const auto = (() => { const s = passIn.lk; passIn.lk = null; const a = lkAcc(); passIn.lk = s; return a; })();
    $('#sbody').innerHTML = `
    <div class="card">
      <h2>合格线与合格概率</h2>
      <p class="muted">N1 合格要同时满足两个条件：总分 ≥100/180，且每科都 ≥19/60（基准分）。把你最近做真题的正确率填进来。</p>
      <div class="tbl-wrap"><table><thead><tr><th>科目</th><th>正确率%</th><th>题量</th></tr></thead><tbody>
        <tr><td>言語知識</td><td><input type="number" id="pLk" placeholder="${auto ? Math.round(auto.acc * 100) : '60'}" value="${passIn.lk ?? ''}"></td><td><input type="number" id="pLkN" value="${passIn.lkN}"></td></tr>
        <tr><td>読解</td><td><input type="number" id="pRd" value="${passIn.rd}"></td><td><input type="number" id="pRdN" value="${passIn.rdN}"></td></tr>
        <tr><td>聴解</td><td><input type="number" id="pLs" value="${passIn.ls}"></td><td><input type="number" id="pLsN" value="${passIn.lsN}"></td></tr>
      </tbody></table></div>
      <p class="muted">${auto ? `言語知識留空时，会自动用最近 3 次整套模拟的正确率（${pct(auto.acc)}）。` : '言語知識留空时按 60% 计算。'}</p>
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
    $('#need').innerHTML = secs.map((s, j) => { const others = m.reduce((a, x, k) => k === j ? a : a + x, 0); const need = Math.max(19, 100 - others); return `<div class="secscore"><span>${s.name}</span><span>其他两科按预估分算，这科至少要 <b>${need > 60 ? '（不可能）' : need}</b> 分</span></div>`; }).join('');
    $('#pOut').innerHTML = `
    <div class="grid">
      <div class="card"><div class="muted">合格概率</div><div class="stat">${pct(r.pPass, 1)}</div><div class="muted">${verdict}</div></div>
      <div class="card"><div class="muted">期望总分</div><div class="stat">${r.expTotal.toFixed(0)}<small>/180</small></div><div class="muted">不合格原因：总分不够 ${pct(r.failBy.total)} · 单科不到 19 分 ${pct(r.failBy.sec)}</div></div>
      <div class="card"><div class="muted">最值得补</div><div class="stat">${secs[best].name}</div><div class="muted">这一科正确率每提高 5 个点，合格率约 +${pct(Math.max(0, mg[best]), 1)}</div></div>
    </div>
    <div class="card"><div class="tbl-wrap"><table><thead><tr><th>科目</th><th>预估</th><th>±σ</th><th>≥19</th><th>+5%后</th></tr></thead><tbody>
      ${secs.map((s, j) => `<tr><td>${s.name}</td><td>${r.means[j].toFixed(1)}</td><td>±${r.sds[j].toFixed(1)}</td><td>${pct(r.secOk[j], 1)}</td><td>+${pct(Math.max(0, mg[j]), 1)}</td></tr>`).join('')}
    </tbody></table></div>
      <h3>总分分布（模拟 20000 次）</h3>
      <div class="hist">${r.hist.map((h, i) => `<div class="${i >= 10 ? 'passz' : ''}" style="height:${Math.max(1, h / Math.max(...r.hist) * 100)}%"></div>`).join('')}</div>
      <div class="hist-x">${r.hist.map((_, i) => `<span>${i % 3 === 0 ? i * 10 : ''}</span>`).join('')}</div>
      <p class="muted">绿色是 ≥100 分的部分。JLPT 实际用等值换算算分，这里只是近似。</p></div>`;
  }

  /* ================= 技巧 ================= */
  let tSub = 'speed';
  function renderTips() {
    const T = window.TIPS;
    $('#tab-tips').innerHTML = subtabs(tSub, [['speed', '读解速解法'], ['steps', '各题型步骤'], ['traps', '选项陷阱'], ['exp', '高分经验'], ['dist', '题型分布·时间']]) + '<div id="tbody"></div>';
    bindSub('#tab-tips', s => { tSub = s; renderTips(); });
    const pairs = rows => rows.map((r, i) => `<div class="tip"><div class="tip-h"><span class="tip-n">${i + 1}</span>${esc(r[0])}</div><div class="tip-b">${esc(r[1])}</div></div>`).join('');
    const body = {
      speed: () => `<div class="card"><h2>中文・長文 快速找到正确答案</h2><p class="muted">读解是最容易丢分、也最拉开差距的一科。下面这些方法的核心就一点：<b>不是读完再找，而是带着问题去找</b>。</p>${pairs(T.speed)}
        <p><a href="#" data-go="exam" data-only-link="longread">用长篇阅读题库练这些方法 →</a></p></div>`,
      steps: () => `<div class="card"><h2>各题型的解题步骤</h2><div class="tbl-wrap"><table><thead><tr><th>题型</th><th>时间</th><th>步骤</th></tr></thead><tbody>${T.perType.map(r => `<tr><td class="jp"><b>${esc(r[0])}</b></td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join('')}</tbody></table></div>
        <h3>推荐的读解顺序</h3><ol><li>問題13 情報検索（最容易得分，先做）</li><li>問題8 短文</li><li>問題9 中文</li><li>問題11 統合理解</li><li>問題10 長文</li><li>問題12 主張理解（最难，留到最后，时间不够也能先猜）</li></ol>
        <p class="muted">长文和主张理解分量重、难度高，放在后面做，可以保证容易的题先拿到分。</p></div>`,
      traps: () => `<div class="card"><h2>读解选项的 6 种常见陷阱</h2><p class="muted">排除法比直接找答案更稳：先划掉中了下面任何一条的选项，剩下的再和原文对照。</p>${pairs(T.traps)}</div>`,
      exp: () => `<div class="card"><h2>高分经验</h2><div class="note">这部分综合了高分考生普遍公认有效的备考和考场做法，<b>不是某一个人的原话</b>。</div>
        ${T.experience.map(g => `<h3>${esc(g.title)}</h3><ul>${g.items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')}</div>`,
      dist: () => `<div class="card"><h2>题型分布</h2><div class="tbl-wrap"><table><thead><tr><th>科目</th><th>大题</th><th>题数</th><th>时间</th><th>得分</th></tr></thead><tbody>${T.distribution.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
        <p class="muted">言語知識和読解在同一场考试，共 110 分钟，时间由自己分配。题数每次可能略有变化，以当天的试卷为准。</p></div>
        <div class="card"><h2>110 分钟时间分配</h2><div class="tbl-wrap"><table><thead><tr><th>部分</th><th>时间</th><th>要点</th></tr></thead><tbody>${ST.time.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
        <h3>读解各题型时间</h3><div class="tbl-wrap"><table><tbody>${T.perType.map(r => `<tr><td class="jp">${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</tbody></table></div></div>
        <div class="card"><h2>各大题一览</h2><div class="tbl-wrap"><table><thead><tr><th>大题</th><th>内容</th><th>题数</th><th>时间</th></tr></thead><tbody>${L.parts.map(r => `<tr><td class="jp">${r[0]}</td><td class="jp">${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td></tr>`).join('')}</tbody></table></div></div>`,
    };
    $('#tbody').innerHTML = body[tSub]();
    $$('#tbody [data-only-link]').forEach(a => a.onclick = e => { e.preventDefault(); show('exam'); startExam('predict', [a.dataset.onlyLink], '中文・長文・統合・主張'); });
  }

  /* ================= 资料 ================= */
  function renderLibrary() {
    $('#tab-library').innerHTML = `
    <div class="card"><h2>N1 考试结构</h2><div class="tbl-wrap"><table><tbody>${L.structure.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
    <div class="card"><h2>言語知識・読解 各大题</h2><div class="tbl-wrap"><table><thead><tr><th>大题</th><th>内容</th><th>题数</th><th class="hide-sm">要点</th></tr></thead><tbody>${L.parts.map(r => `<tr><td class="jp">${r[0]}</td><td class="jp">${r[1]}</td><td>${r[2]}</td><td class="hide-sm muted">${r[4]}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><h2>聴解 各大题</h2><div class="tbl-wrap"><table><tbody>${L.listenParts.map(r => `<tr><td class="jp">${r[0]} ${r[1]}</td><td>${r[2]} 题</td><td>${esc(r[3])}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><h2>易混句型</h2><div class="tbl-wrap"><table><tbody>${L.confusing.map(c => `<tr><td class="jp"><b>${esc(c[0])}</b></td><td>${esc(c[1])}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><h2>敬语对照表</h2><div class="tbl-wrap"><table><thead><tr><th>普通</th><th>尊敬语</th><th>谦让语</th></tr></thead><tbody>${L.keigo.map(r => `<tr>${r.map(x => `<td class="jp">${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
    <div class="card"><h2>全部文法考点（按概率）</h2><div class="tbl-wrap"><table><tbody>${E.predictGrammar().map((g, i) => `<tr><td>${i + 1}</td><td class="jp"><b>${esc(g.pattern)}</b></td><td>${esc(g.meaning)}<br><span class="jp muted">${esc(g.example)}</span></td><td>${pct(g.p, 1)}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><h2>数据管理</h2><p class="muted">学习记录只保存在这台手机的浏览器里。换手机或清理浏览器数据之前，先导出备份。</p>
      <div class="row"><button class="btn ghost" id="bkOut">导出备份</button><button class="btn ghost" id="bkIn">导入备份</button><button class="btn ghost" id="bkReset">清空全部记录</button></div></div>`;
    const KEYS = ['mastered', 'history', 'wrong', 'srs', 'passIn', 'packs', 'heatOverride', 'params'];
    $('#bkOut').onclick = () => { const d = {}; KEYS.forEach(k => d[k] = E.load(k, null)); copyText(JSON.stringify(d), '备份已复制到剪贴板，请粘贴保存到备忘录或者发给自己'); };
    $('#bkIn').onclick = () => { const t = prompt('粘贴备份内容：'); if (!t) return; try { const d = JSON.parse(t); KEYS.forEach(k => { if (d[k] != null) E.save(k, d[k]); }); location.reload(); } catch (e) { alert('备份格式不对'); } };
    $('#bkReset').onclick = () => { if (confirm('确定清空全部学习记录？清空后无法恢复。')) { KEYS.forEach(k => { try { localStorage.removeItem('n1_' + k); } catch (e) {} }); location.reload(); } };
  }

  /* ---------- 启动 ---------- */
  let start = 'home'; try { start = localStorage.getItem('n1_tab') || 'home'; } catch (e) {}
  show(start);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
