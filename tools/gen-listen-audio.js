/* 为内置的即時応答听力题生成音频（Windows 自带日语语音，离线生成）
 * 用法（在项目根目录）：node tools/gen-listen-audio.js
 * 输出：js/listen-audio.js（索引）+ js/listen-audio-data.js（音频数据）（题目 key → 音频文件和选项顺序）
 *
 * 每道题的音频结构和真题一样：
 *   题目（说话人A）→ 停顿 → 「いち。」回答1 → 停顿 → 「に。」回答2 → 停顿 → 「さん。」回答3（说话人B）
 * 选项顺序按题目 key 固定打乱（正确答案不会总在第 1 个），App 会按同样的顺序显示按钮。
 */
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
global.window = global; global.localStorage = undefined;
['data', 'data-extra', 'data-reading', 'data-judge', 'data-core', 'data-vocab', 'engine'].forEach(f => require(path.join(ROOT, 'js', f + '.js')));
const E = window.ENGINE;


const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n1tts-'));


const RATE = 16000; // 输出采样率（16kHz 单声道 16bit，语音足够清晰，文件小）
const NUMS = ['いち。', 'に。', 'さん。'];
const VOICES = [['Ichiro', 'Haruka'], ['Haruka', 'Ichiro'], ['Ayumi', 'Ichiro'], ['Ichiro', 'Ayumi']];

function seededOrder(key, n) {
  let h = 0; for (const c of key) h = (Math.imul(h, 131) + c.charCodeAt(0)) >>> 0;
  const idx = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) { h = (Math.imul(h, 1103515245) + 12345) >>> 0; const j = (h >>> 16) % (i + 1); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  return idx;
}
function readWav(file) {
  const b = fs.readFileSync(file); let o = 12, fmt, data;
  while (o < b.length - 8) {
    const id = b.toString('ascii', o, o + 4), sz = b.readUInt32LE(o + 4);
    if (id === 'fmt ') fmt = { ch: b.readUInt16LE(o + 10), rate: b.readUInt32LE(o + 12), bits: b.readUInt16LE(o + 22) };
    if (id === 'data') data = b.subarray(o + 8, o + 8 + sz);
    o += 8 + sz + (sz & 1);
  }
  if (!fmt || !data || fmt.bits !== 16) throw new Error('不支持的 WAV 格式：' + file);
  // 转成单声道 Float32
  const n = data.length / 2 / fmt.ch, out = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let c = 0; c < fmt.ch; c++) s += data.readInt16LE((i * fmt.ch + c) * 2); out[i] = s / fmt.ch / 32768; }
  return resample(out, fmt.rate, RATE);
}
function resample(x, from, to) {
  if (from === to) return x;
  const n = Math.floor(x.length * to / from), y = new Float32Array(n), r = from / to;
  for (let i = 0; i < n; i++) { const p = i * r, k = Math.floor(p), f = p - k; y[i] = (x[k] || 0) * (1 - f) + (x[k + 1] || 0) * f; }
  return y;
}
function trim(x) { // 去掉首尾静音，停顿由我们统一控制
  const th = 0.01; let a = 0, b = x.length - 1;
  while (a < b && Math.abs(x[a]) < th) a++; while (b > a && Math.abs(x[b]) < th) b--;
  return x.subarray(Math.max(0, a - 400), Math.min(x.length, b + 800));
}
const silence = sec => new Float32Array(Math.round(sec * RATE));
function writeWav(file, parts) {
  const len = parts.reduce((s, p) => s + p.length, 0), buf = Buffer.alloc(44 + len * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + len * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(len * 2, 40);
  let o = 44; for (const p of parts) for (const v of p) { buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), o); o += 2; }
  fs.writeFileSync(file, buf);
  return len / RATE;
}

const items = window.Q_LISTEN.map((q, i) => {
  const key = E.qkey('listen', q), order = seededOrder(key, q.o.length), [va, vb] = VOICES[i % VOICES.length];
  const base = key.split(':')[1];
  const segs = [{ text: q.say, voice: va }].concat(order.map((oi, k) => ({ text: NUMS[k] + q.o[oi], voice: vb })));
  segs.forEach((s, j) => s.out = path.join(TMP, base + '_' + j + '.wav'));
  return { q, key, order, base, segs };
});

const jobs = items.flatMap(it => it.segs);
const jobsFile = path.join(TMP, 'jobs.json');
fs.writeFileSync(jobsFile, JSON.stringify(jobs));
console.log('合成语音片段', jobs.length, '个……');
execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'tts.ps1'), jobsFile], { stdio: 'inherit' });

const manifest = {};

const mp3Jobs = [];
for (const it of items) {
  const parts = [silence(0.4)];
  it.segs.forEach((s, j) => { parts.push(trim(readWav(s.out))); parts.push(silence(j === 0 ? 1.4 : 1.0)); });
  const wav = path.join(TMP, it.base + '_full.wav');
  const dur = writeWav(wav, parts);
  const file = it.base; // 音频 id（数据在 js/listen-audio-data.js 里）
  mp3Jobs.push({ in: path.win32.resolve(wav), out: path.win32.resolve(path.join(TMP, it.base + '.mp3')) });
  manifest[it.key] = { f: file, order: it.order, dur: Math.round(dur * 10) / 10 };
}
console.log('转换为 MP3……');
fs.writeFileSync(path.join(TMP, 'mp3.json'), JSON.stringify(mp3Jobs));
execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'wav2mp3.ps1'), path.join(TMP, 'mp3.json')], { stdio: 'inherit' });
/* 音频以 base64 文本打包进 JS：部分网络/安全软件会拦截 .mp3 等二进制下载，文本格式更稳；
 * 而且只在进入听力练习时才加载，不影响首页速度。 */
const data = {};
for (const it of items) data[it.base] = fs.readFileSync(path.join(TMP, it.base + '.mp3')).toString('base64');
fs.writeFileSync(path.join(ROOT, 'js', 'listen-audio-data.js'),
  '/* 自动生成：node tools/gen-listen-audio.js（请勿手改）。即時応答音频（MP3，base64） */\nwindow.LISTEN_AUDIO_DATA = ' + JSON.stringify(data) + ';\n');
if (fs.existsSync(path.join(ROOT, 'audio'))) fs.rmSync(path.join(ROOT, 'audio'), { recursive: true, force: true }); // 旧版的 mp3 目录不再需要
fs.rmSync(TMP, { recursive: true, force: true });

fs.writeFileSync(path.join(ROOT, 'js', 'listen-audio.js'),
  '/* 自动生成：node tools/gen-listen-audio.js（请勿手改）\n * 即時応答题目 key → 预生成音频文件、选项播放顺序、时长（秒） */\n' +
  'window.LISTEN_AUDIO = ' + JSON.stringify(manifest, null, 1) + ';\n');
const total = fs.statSync(path.join(ROOT, 'js', 'listen-audio-data.js')).size;
console.log('完成：', Object.keys(manifest).length, '道题，音频数据', (total / 1024 / 1024).toFixed(2), 'MB');
