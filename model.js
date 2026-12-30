/* 词条输入、校验与页面布局。浏览器和 Node 测试共用同一份模型。 */
(function (root) {
  'use strict';
  const SAMPLE = [
    'こもれび（木漏れ日）〔名〕 叶隙间的阳光',
    'さんぽ（散歩）〔名〕 散步',
    'はし（橋）〔名〕 桥',
    'わたる（渡る）〔动〕 渡过',
    'そよかぜ（そよ風）〔名〕 微风',
    'ゆうぐれ（夕暮れ）〔名〕 黄昏',
  ].join('\n');
  const MAX_ROWS = 250;
  const MAX_LENGTH = 64000;
  // 仅限制 XML 不可表示的字符、容易伪造显示方向的控制符和未配对代理项。
  const unsafe = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff\u202a-\u202e\u2066-\u2069]/u;
  const limit = (s, count) => Array.from(s).length <= count;
  function readRow(line) {
    if (!limit(line, 240)) return '每行最多 240 个字符。';
    if (unsafe.test(line)) return '包含不可输出的控制符，请删除后重试。';
    const columns = line.split('\t').map(v => v.trim());
    let reading, word, tag, gloss;
    if (columns.length === 1 || (/[（(]/.test(line) && /[〔\[]/.test(line))) {
      const found = line.match(/^([^()（）\[\]〔〕]+?)\s*[(（]([^()（）]*)[）)]\s*[\[〔]([^\[\]〔〕]+)[\]〕]\s*(.*)$/u);
      if (!found) return '请按「假名（词形）〔词性〕 释义」填写，或从表格粘贴两至三列。';
      [, reading, word, tag, gloss] = found.map(x => x.trim().replace(/\t+/g, ' '));
      if (!tag) return '词性不能为空。';
      if (!word && gloss) { word = gloss; gloss = ''; }
    } else {
      if (columns.length < 2 || columns.length > 3) return '表格每行需要读音、词形两列，可加一列释义。';
      [reading, word, gloss = ''] = columns;
      tag = '';
    }
    if (!reading || !word) return '请补全读音和词形。';
    if (!limit(reading, 28) || !limit(word, 28)) return '读音和词形各最多 28 个字符，请拆分长词条。';
    if (!limit(gloss, 48)) return '释义最多 48 个字符，请精简。';
    return {reading, word, tag, gloss};
  }
  function parse(text) {
    const rows = [], errors = [];
    if (text.length > MAX_LENGTH) {
      errors.push({line: 0, message: '文本超过 64000 个字符，请分批导出。'});
      return {rows, errors};
    }
    const lines = text.split(/\r\n?|\n/u);
    let entries = 0;
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      if (++entries > MAX_ROWS) {
        errors.push({line: i + 1, message: '每份最多 250 个词，请分批导出。'});
        break;
      }
      const item = readRow(lines[i].replace(/^ +| +$/g, ''));
      if (typeof item === 'string') errors.push({line: i + 1, message: item});
      else rows.push({...item, line: i + 1});
    }
    return {rows, errors};
  }
  function validate(lesson, size) {
    if (!/^\d{1,4}$/.test(lesson) || +lesson < 1) return '课次需填 1 到 9999 的整数。';
    if (!/^\d{2}$/.test(size) || +size < 20 || +size > 80) return '字号需填 20 到 80 的整数。';
    return '';
  }
  // 坐标和字号都以磅表示。16:9 页面为 960 × 540 pt。
  const W = 960, H = 540;
  const C = {paper:'FFFDF7', ink:'17384D', red:'AF3224', gray:'536775', line:'D1D8D4'};
  function fit(text, desired, width = 830) {
    let units = 0;
    for (const ch of text) units += /[a-vx-z0-9 .,]/.test(ch) ? 0.84 : 1.10;
    return Math.min(desired, Math.floor(width / Math.max(1, units)));
  }
  function layout(row, number, total, opts) {
    const blocks = [];
    function add(name, text, x, y, w, h, size, color, align = 'ctr', lang = 'ja-JP', bold = false) {
      blocks.push({name, text, x, y, w, h, size, color, align, lang, bold});
    }
    add('课次', '第 ' + opts.lesson + ' 课', 58, 34, 260, 44, 20, C.red, 'l', 'zh-CN', true);
    add('页次', number + ' / ' + total, 680, 34, 222, 44, 18, C.gray, 'r', 'zh-CN');
    blocks.push({name:'分隔线',x:58, y:90, w:844, h:1.5, color:C.line});
    const showMeaning = !!(opts.gloss && row.gloss);
    const y = showMeaning ? 257 : 299;
    if (opts.mode === 'inline') {
      const text = '（' + row.reading + '）' + row.word;
      add('读音与词形', text, 50, showMeaning ? 176 : 211, 860, 144,
        fit(text, opts.size), C.ink, 'ctr', 'ja-JP', true);
    } else {
      add('读音', row.reading, 50, y - 105, 860, 64,
        fit(row.reading, Math.min(36, Math.max(18, Math.round(opts.size * 0.54)))), C.red);
      add('词形', row.word, 50, y - 51, 860, 134,
        fit(row.word, opts.size), C.ink, 'ctr', 'ja-JP', true);
    }
    if (showMeaning) add('释义', row.gloss, 50, 358, 860, 74,
      fit(row.gloss, Math.min(30, Math.max(18, Math.round(opts.size * 0.5)))), C.gray, 'ctr', 'zh-CN');
    return blocks;
  }
  const model = {SAMPLE, MAX_ROWS, MAX_LENGTH, W, H, C, parse, validate, layout};
  if (typeof module !== 'undefined' && module.exports) module.exports = model;
  else root.Vocab = model;
})(globalThis);
