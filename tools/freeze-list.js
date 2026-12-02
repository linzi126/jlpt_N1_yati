/* 冻结押题清单：用默认参数算出前 32 项，写入 js/data-frozen.js（考前运行一次，考后照原清单核对） */
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
global.window = global; global.localStorage = undefined;
['data', 'data-extra', 'data-reading', 'data-judge', 'data-core', 'data-vocab', 'data-recent', 'data-paper', 'engine'].forEach(f => require(path.join(ROOT, 'js', f + '.js')));
const E = window.ENGINE;
Object.assign(E.params, E.DEFAULTS);
const list = E.coreList().map(g => ({ id: g.id, pattern: g.pattern, T: g.T, D: g.D, score: +g.p.toFixed(4) }));
const date = process.argv[2] || new Date().toISOString().slice(0, 10);
const out = { date, params: `模型=平滑，κ=${E.DEFAULTS.kappa}，AI 修正=关，近期回避=关`, cutoff: E.DATA_CUTOFF, list };
fs.writeFileSync(path.join(ROOT, 'js', 'data-frozen.js'), '/* 自动生成：node tools/freeze-list.js（考前冻结，请勿手改） */\nwindow.FROZEN_2612 = ' + JSON.stringify(out, null, 1) + ';\n');
console.log('frozen', list.length, 'items on', date);
list.forEach((x, i) => console.log(String(i + 1).padStart(2), x.pattern.padEnd(24), '正' + x.T, '干' + x.D, (x.score * 100).toFixed(1) + '%'));
