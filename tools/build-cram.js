/* 生成「考前速览」cram.html：独立单页、无脚本依赖、离线可看（电车上用）
 * 用法：node tools/build-cram.js
 * 内容全部取自系统数据（冻结押题清单、考点讲解、词汇读音），保证与 App 一致。 */
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
global.window = global; global.localStorage = undefined;
['data', 'data-extra', 'data-reading', 'data-judge', 'data-core', 'data-vocab', 'data-recent', 'data-paper', 'data-why', 'data-frozen', 'engine']
  .forEach(f => require(path.join(ROOT, 'js', f + '.js')));
const E = window.ENGINE;
Object.assign(E.params, E.DEFAULTS);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const RAW = {}; window.GRAMMAR_RAW.forEach(r => RAW[r[0]] = { pattern: r[1], meaning: r[2], example: r[3] });
const D = window.GDETAIL || {};
const FZ = window.FROZEN_2612.list;

/* ── 文法 ── */
const top = FZ.filter(x => x.T >= 2), next = FZ.filter(x => x.T < 2);
const gCard = (x, i) => { const r = RAW[x.id], d = D[x.id] || {};
  return `<div class="g"><div class="gh"><span class="n">${i + 1}</span><b class="jp">${esc(r.pattern)}</b><span class="t">正${x.T}</span></div>
  <div class="m">${esc(r.meaning)}</div>${d.jx ? `<div class="jx"><i>接续</i> <span class="jp">${esc(d.jx)}</span></div>` : ''}
  <div class="ex jp">${esc(r.example)}</div>${d.pit ? `<div class="pit">⚠ ${esc(d.pit)}</div>` : ''}</div>`; };
const pool = E.predictGrammar();
const disc = pool.filter(g => !g.isCat && g.D >= 3 && g.D > g.T).sort((a, b) => b.D - a.D);

/* ── 句末语气（2025-07 问题5 占 3 题） ── */
const BUNMATSU = [
  ['～ていたかもしれない', '（要是当时…）说不定就…了：对过去的反事实推测', 'あの時留学していたら、今ごろ別の仕事をしていたかもしれない。'],
  ['～ずに済むわけがない', '不可能不…就了事', 'あれだけの事故を起こして、責任を取らずに済むわけがない。'],
  ['～はずがない／わけがない', '不可能…（推断否定）', 'あの真面目な彼が、嘘をつくはずがない。'],
  ['～ようとしない／ようとはしなかった', '（别人）不肯…', '何度注意されても、弟は部屋を片付けようとしなかった。'],
  ['～てくれたものだ', '（反讽）可真是给我…了', '頼んでもいないのに、余計なことをしてくれたものだ。'],
  ['～ば（よかった）…のに', '要是…就好了（遗憾）', 'もう少し早く出ていれば、間に合ったのに。'],
  ['～のではないだろうか', '难道不是…吗（委婉主张，文章结尾常见）', 'もっと議論が必要なのではないだろうか。'],
  ['～ものか', '哪能…／绝不…', 'あんな店、二度と行くものか。'],
];

/* ── 文字词汇 ── */
const recentAvoid = new Set(['示唆', '翻弄', '悟る', '承諾', '謙虚', '侮る']); // 近两场已考
const kanji = window.VOCAB.filter(v => v[3] === 'kanji' && !recentAvoid.has(v[0]));
const KANJI_EXTRA = [['称える', 'たたえる', '称赞'], ['隔たり', 'へだたり', '隔阂、差距'], ['巧み', 'たくみ', '巧妙'], ['踏み切る', 'ふみきる', '下决心做'], ['歯止め', 'はどめ', '遏制']];
const adv = window.VOCAB.filter(v => v[3] === 'adv' && v[4]);
const PARA_EXTRA = [['とうに', 'ずっと前に'], ['おもむろに', 'ゆっくりと（≠突然）'], ['まちまち', '人によって違う'], ['うろ覚え', 'はっきり覚えていない'], ['したたか', '手ごわい'], ['一存', '一人の判断']];
const COLLO = [['暗礁に乗り上げる', '（交涉等）陷入僵局'], ['歯止めをかける', '遏制、刹住'], ['～を余儀なくされる', '不得不…'], ['耳を傾ける', '倾听（意见）'], ['実を結ぶ', '取得成果'], ['瀬戸際に立たされる', '面临生死关头'],
  ['苦杯をなめる', '吃败仗'], ['波紋を呼ぶ', '引起反响'], ['うわの空', '心不在焉'], ['（反対を）押し切る', '不顾反对'], ['腑に落ちない', '想不通'], ['見込みが低い', '希望渺茫']];
const USAGE_PAIRS = [['一環（いっかん）', '一个环节', '一貫（始终如一）'], ['手ごたえ', '（做事的）反应、把握', '歯ごたえ（嚼劲）'], ['打ち切る', '中止（节目、交涉）', '押し切る（不顾反对）'],
  ['見合わせる', '暂缓、推迟', '待ち合わせる（约见）'], ['携わる', '从事（工作）', '携える（携带）'], ['差し支える', '有妨碍', '支える（支撑）'], ['打開', '打开（僵局）', '開店・開ける'], ['ひたむき', '一心一意', '—（不形容天气、价格）']];
const kata = window.VOCAB.filter(v => v[3] === 'kata');

/* ── 读解、听解 ── */
const READ = [
  ['先读问题，再读文章', '带着“要找什么”去读，问题顺序≈段落顺序。'],
  ['主张在最后一段', '找「のではないだろうか・べきだ・こそ・にほかならない」。'],
  ['转折之后才是重点', '「確かに～。しかし…」「もちろん～が」：后半句才是作者观点。'],
  ['下划线题往前找 1–2 句', '指示词（これ・その・そうした）指的内容就在前面。'],
  ['先划掉绝对化选项', '「必ず・すべて・全く・決して・だけ」，原文没这么绝对就是错的。'],
  ['常识对 ≠ 原文说了', '原文没写的不能选；“原文有、但位置不对”也是陷阱。'],
  ['情報検索先做', '把条件（年龄、住址、日期、费用）圈出来，最后专门看「ただし・※・なお」。'],
];
const LISTEN = [
  '每题开始前先看选项，预测要听什么。',
  '課題理解：问“接下来先做什么”，最后的决定会推翻前面的提议。',
  'ポイント理解：「実は・でも・一番の理由は」后面是答案。',
  '即時応答：听意图（请求、抱怨、客套）；重复原句同一个词的回答多半是陷阱。答完马上放下。',
  '統合理解：边听边在选项旁记关键词。没听懂也一定要涂一个。',
];

const keigo = window.LIBRARY.keigo;
const conf = window.LIBRARY.confusing;
const today = new Date().toISOString().slice(0, 10);

const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>N1 考前速览</title>
<meta name="theme-color" content="#b3261e">
<style>
:root{--bg:#f6f5f1;--card:#fff;--ink:#1f2328;--muted:#6b6f76;--line:#e5e2da;--soft:#f0eee8;--acc:#b3261e;--accs:#f8e4e2;--ok:#1e7a46;--jp:"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif}
@media(prefers-color-scheme:dark){:root{--bg:#141517;--card:#1e1f23;--ink:#e8e6e1;--muted:#9a9ca3;--line:#303238;--soft:#26282d;--acc:#ef6b5f;--accs:#3a2422;--ok:#5cc98a}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.7 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
.jp{font-family:var(--jp)}header{background:var(--acc);color:#fff;padding:14px 16px}header h1{margin:0;font-size:20px}header p{margin:4px 0 0;font-size:13px;opacity:.9}
nav{position:sticky;top:0;z-index:5;display:flex;gap:6px;overflow-x:auto;padding:8px 10px;background:var(--card);border-bottom:1px solid var(--line);scrollbar-width:none}
nav a{flex:none;padding:5px 12px;border-radius:16px;background:var(--soft);color:var(--ink);text-decoration:none;font-size:14px}
main{max-width:720px;margin:0 auto;padding:10px 12px 40px}section{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;margin:12px 0;scroll-margin-top:56px}
h2{font-size:18px;margin:0 0 8px;color:var(--acc)}h3{font-size:15px;margin:14px 0 6px}p{margin:6px 0}.muted{color:var(--muted);font-size:13.5px}
.note{background:var(--accs);border-radius:10px;padding:10px 12px;font-size:14px}
table{width:100%;border-collapse:collapse;font-size:14.5px}td,th{padding:6px 5px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}th{color:var(--muted);font-weight:500;font-size:13px}
.g{border-top:1px solid var(--line);padding:10px 0}.g:first-of-type{border-top:0}.gh{display:flex;gap:8px;align-items:baseline}.gh b{font-size:18px;flex:1}
.n{display:inline-flex;min-width:24px;height:24px;border-radius:12px;background:var(--acc);color:#fff;font-size:12px;align-items:center;justify-content:center}.t{font-size:12px;color:var(--muted)}
.m{font-weight:600}.jx{font-size:13.5px;color:var(--muted)}.jx i{font-style:normal;background:var(--soft);padding:0 5px;border-radius:4px;margin-right:4px}
.ex{background:var(--soft);border-radius:8px;padding:6px 10px;margin-top:4px}.pit{font-size:13.5px;color:var(--acc);margin-top:4px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:4px 12px}.w{display:flex;justify-content:space-between;gap:6px;border-bottom:1px dashed var(--line);padding:4px 0;font-size:15px}.w span:last-child{color:var(--muted);font-size:13px;text-align:right}
ol,ul{padding-left:20px;margin:6px 0}li{margin:4px 0}.big{font-size:17px;font-weight:700}
@media(max-width:420px){.grid{grid-template-columns:1fr}}
</style></head><body>
<header><h1>N1 考前速览 · 12月6日</h1><p>电车上看这一页就够了。约 20 分钟看完，离线也能打开。</p></header>
<nav><a href="#s0">考场策略</a><a href="#s1">文法 TOP</a><a href="#s2">句末・敬语</a><a href="#s3">易混</a><a href="#s4">漢字読み</a><a href="#s5">言い換え</a><a href="#s6">搭配・用法</a><a href="#s7">读解</a><a href="#s8">听解</a><a href="index.html">回到 App</a></nav>
<main>
<div class="note">按出现频率排的<b>复习优先级</b>，不是命中保证。单个句型每场出现的概率只有百分之几到十几；真正能多拿分的，是下面的<b>考场做法</b>。</div>

<section id="s0"><h2>① 考场策略（先看这个）</h2>
<p class="big">言語知識・読解 110 分钟：读解的时间绝对不让给文法</p>
<p>记住 4 个数字：<b>12・25・30・35</b>（12 分做完词汇 · 25 分做完排序 · 30 分争取进读解 · 35 分必须进读解）</p>
<table><tr><th>第几分</th><th>部分</th><th>题号</th><th>题数</th></tr>
<tr><td>0–12</td><td>文字・語彙 問題1–4</td><td>1–25</td><td>25</td></tr>
<tr><td>12–19</td><td>文法形式 問題5（每题约 40 秒）</td><td>26–35</td><td>10</td></tr>
<tr><td>19–25</td><td>並べ替え 問題6（单题最多 90 秒）</td><td>36–40</td><td>5</td></tr>
<tr><td>25–30</td><td>文章の文法 問題7</td><td>41–44</td><td>4</td></tr>
<tr><td>30–35</td><td>情報検索 問題13</td><td>65–66</td><td>2</td></tr>
<tr><td>35–47</td><td>短文 問題8</td><td>45–48</td><td>4</td></tr>
<tr><td>47–67</td><td>中文 問題9（3 篇，每篇 6–7 分）</td><td>49–56</td><td>8</td></tr>
<tr><td>67–79</td><td>長文 問題10</td><td>57–59</td><td>3</td></tr>
<tr><td>79–89</td><td>統合理解 問題11</td><td>60–61</td><td>2</td></tr>
<tr><td>89–103</td><td>主張理解 問題12</td><td>62–64</td><td>3</td></tr>
<tr><td>103–110</td><td>补漏、核对答题卡</td><td>—</td><td>—</td></tr></table>
<h3>文法三步（每题约 40 秒，选完不回头改）</h3>
<ol><li>看空格前的形式（名词 / 辞书形 / て形 / た形），排除接不上的</li><li>看前后是顺接还是逆接、正面还是负面</li><li>选一个就走，超时先跳过，最后统一猜</li></ol>
<p class="muted">每做完一个大题就涂一次答题卡。答错不扣分，空着一定是 0 分。三科各 ≥19、总分 ≥100 才合格。</p></section>

<section id="s1"><h2>② 文法 TOP（历史作正确项 2 次以上，最优先）</h2>
<p class="muted">2010–2025 年 31 场問題5–7 的统计，“正N” = 作正确答案的次数。</p>
${top.map(gCard).join('')}
<h3>其次（各作过 1 次正确项）</h3>
<table>${next.map(x => { const r = RAW[x.id]; return `<tr><td class="jp"><b>${esc(r.pattern)}</b></td><td>${esc(r.meaning)}</td></tr>`; }).join('')}</table></section>

<section id="s2"><h2>③ 句末语气・敬语・授受（每场都有）</h2>
<p class="muted">2025 年 7 月問題5 的 10 题里，句末语气 3 题、敬语 1 题。</p>
<h3>句末语气</h3>
${BUNMATSU.map(b => `<div class="g"><b class="jp">${esc(b[0])}</b><div class="m">${esc(b[1])}</div><div class="ex jp">${esc(b[2])}</div></div>`).join('')}
<h3>敬语：先判断“这个动作是谁做的”</h3>
<p>对方的动作用<b>尊敬语</b>，自己的动作用<b>谦让语</b>。对公司外部的人提到自己公司的人，不用尊敬语。</p>
<table><tr><th>普通</th><th>尊敬语</th><th>谦让语</th></tr>${keigo.map(r => `<tr>${r.map(x => `<td class="jp">${esc(x)}</td>`).join('')}</tr>`).join('')}</table>
<h3>授受</h3>
<ul><li class="jp">请对方做：～ていただけませんか／～てもらえる？</li><li class="jp">请求允许：～させていただけないでしょうか</li><li class="jp">请对方随意：ご自由にお持ちください（不是 お持ちいたします）</li></ul></section>

<section id="s3"><h2>④ 易混辨析（干扰项常客）</h2>
<table>${conf.map(c => `<tr><td class="jp"><b>${esc(c[0])}</b></td><td>${esc(c[1])}</td></tr>`).join('')}</table>
<h3>常作干扰项的句型（认得它们就能排除）</h3>
<table>${disc.map(g => `<tr><td class="jp"><b>${esc(g.pattern)}</b></td><td>${esc(g.meaning)}</td><td class="muted">干${g.D}</td></tr>`).join('')}</table></section>

<section id="s4"><h2>⑤ 漢字読み（陷阱：长音・促音・浊音）</h2>
<p class="muted">干扰项都是正确读音的变形：ほっそく → ほそく / ほうそく。和其他选项都“只差一点”的往往是正解。</p>
<div class="grid">${KANJI_EXTRA.concat(kanji.map(v => [v[0], v[1], v[2]])).map(v => `<div class="w"><span class="jp"><b>${esc(v[0])}</b> ${esc(v[1])}</span><span>${esc(v[2])}</span></div>`).join('')}</div></section>

<section id="s5"><h2>⑥ 言い換え（副词最常考）</h2>
<div class="grid">${PARA_EXTRA.concat(adv.map(v => [v[0], v[4]])).map(v => `<div class="w"><span class="jp"><b>${esc(v[0])}</b></span><span class="jp">≈ ${esc(v[1])}</span></div>`).join('')}</div></section>

<section id="s6"><h2>⑦ 文脈搭配・用法・片假名</h2>
<h3>固定搭配（問題2）</h3>
<div class="grid">${COLLO.map(v => `<div class="w"><span class="jp"><b>${esc(v[0])}</b></span><span>${esc(v[1])}</span></div>`).join('')}</div>
<h3>用法题的形近词陷阱（問題4）</h3>
<table><tr><th>词</th><th>意思</th><th>别混成</th></tr>${USAGE_PAIRS.map(v => `<tr><td class="jp"><b>${esc(v[0])}</b></td><td>${esc(v[1])}</td><td class="jp muted">${esc(v[2])}</td></tr>`).join('')}</table>
<h3>片假名</h3>
<div class="grid">${kata.map(v => `<div class="w"><span><b>${esc(v[0])}</b></span><span>${esc(v[2])}</span></div>`).join('')}</div></section>

<section id="s7"><h2>⑧ 读解：7 条做法</h2>
<ol>${READ.map(r => `<li><b>${esc(r[0])}</b>：${esc(r[1])}</li>`).join('')}</ol>
<p class="muted">推荐顺序：情報検索 → 短文 → 中文 → 長文 → 統合 → 主張（最难的放最后）。</p></section>

<section id="s8"><h2>⑨ 听解：5 条做法</h2>
<ol>${LISTEN.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
<p class="big">带好：准考证・身份证・HB 铅笔・橡皮・手表。提前 30 分钟到。午饭少吃。</p></section>

<p class="muted" style="text-align:center">生成于 ${today} · 数据：2010–2025 年 31 场統計（Bunpro）+ 本系统冻结清单（${esc(window.FROZEN_2612.date)}）。加油！</p>
</main></body></html>
`;
fs.writeFileSync(path.join(ROOT, 'cram.html'), html);
console.log('cram.html', (html.length / 1024).toFixed(1) + ' KB', '| 文法 TOP', top.length, '其次', next.length, '| 漢字', KANJI_EXTRA.length + kanji.length, '| 言い換え', PARA_EXTRA.length + adv.length, '| 易混干扰', disc.length);
