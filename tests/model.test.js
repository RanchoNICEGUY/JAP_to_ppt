'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const V = require('../model.js');
const Deck = require('../pptx.js');
const opts = {lesson: 1, size: 54, mode:'stacked', gloss:true};

test('全角、半角、空行与 CRLF 都有确定的行号', () => {
  const {rows, errors} = V.parse('  みず（水）〔名〕 水\r\n\r\nそら (空) [名] 天空\nあさ（朝）〔名〕');
  assert.deepEqual(errors, []);
  assert.deepEqual(rows.map(r => [r.reading,r.word,r.gloss,r.line]), [
    ['みず','水','水',1], ['そら','空','天空',3], ['あさ','朝','',4]
  ]);
});
test('空括号时使用可用释义，不重复生成相同文本框', () => {
  assert.deepEqual(V.parse('わっ（ ）〔感〕 哇').rows[0], {reading:'わっ',word:'哇',tag:'感',gloss:'',line:1});
  assert.equal(V.parse('わっ（）〔感〕').errors.length,1);
});
test('表格双列、三列和重复行维持原序', () => {
  const parsed = V.parse('やま\t山\nはな\t花\t花朵\nやま\t山');
  assert.deepEqual(parsed.rows.map(r=>r.word),['山','花','山']);
  assert.equal(parsed.rows[1].gloss,'花朵');
  assert.equal(parsed.errors.length,0);
});
test('不静默舍弃错误行，未修正时禁止部分导出', () => {
  const mixed='うた（歌）〔名〕\n格式错误\nあ\tい\tう\tえ';
  assert.deepEqual(V.parse(mixed).errors.map(e=>e.line),[2,3]);
  assert.throws(()=> Deck.build(mixed,opts));
  assert.throws(()=> Deck.build('    ',opts));
});
test('拒绝控制符和孤立代理字符，保留正常增补字符', () => {
  for(const bad of ['\u0000','\u0007','\u000c','\u202e','\ud800','\udfff','\ufffe']) {
    assert.equal(V.parse('から（空）〔名〕'+bad).errors.length,1);
  }
  assert.equal(V.parse('よし（𠮷）〔名〕').rows[0].word,'𠮷');
});
test('长文本、长词条与行数边界', () => {
  assert.equal(V.parse('字'.repeat(64001)).errors.length,1);
  assert.equal(V.parse('き（木）〔名〕'+'植'.repeat(49)).errors.length,1);
  assert.equal(V.parse('あ'.repeat(29)+'（雨）〔名〕').errors.length,1);
  assert.equal(V.parse('ふ（風）〔名〕\n'.repeat(250)).errors.length,0);
  assert.equal(V.parse('ふ（風）〔名〕\n'.repeat(251)).errors[0].line,251);
});
test('课次、字号和导出选项仅接受允许值', () => {
  for (const [l,s] of [['0','20'],['1.1','36'],['99999','24'],['1','19'],['2','81'],['2','36.5'],['','40']]) {
    assert.ok(V.validate(l,s));
  }
  assert.equal(V.validate('9999','80'),'');
  assert.equal(V.validate('1','20'),'');
  assert.throws(()=>Deck.build(V.SAMPLE,{...opts,mode:'other'}));
});
test('原版同行模式保留读音和词形，关闭释义后文件不保留释义', () => {
  const data = 'ひる（昼）〔名〕 合成示例释义';
  const xml = new TextDecoder().decode(Deck.build(data, {...opts,mode:'inline',gloss:false}));
  assert.ok(xml.includes('（ひる）昼'));
  assert.ok(!xml.includes('合成示例释义'));
});
test('用户输入转义，不影响 XML 元素和关系', () => {
  const encoded = new TextDecoder().decode(Deck.build('よむ（A&B）〔动〕 <x>"読む" 𠮷',opts));
  assert.match(encoded,/A&amp;B/);
  assert.match(encoded,/&lt;x&gt;&quot;読む&quot; 𠮷/);
  assert.ok(!encoded.includes('<x>'));
  assert.ok(!encoded.includes('TargetMode="External"'));
});
test('所有页面文字和线条都在 16:9 画布内，长词按可用宽度缩放', () => {
  const row = {reading:'か'.repeat(28),word:'木'.repeat(28),gloss:'释'.repeat(48)};
  for (const mode of ['stacked','inline']) {
    const blocks = V.layout(row,250,250,{lesson:9999,size:80,mode,gloss:true});
    for (const b of blocks) {
      assert.ok(b.x>=0 && b.y>=0 && b.x+b.w<=V.W && b.y+b.h<=V.H);
      if (b.text) assert.ok(Number.isInteger(b.size) && b.size>0);
    }
    assert.ok(blocks.find(b=>b.name.endsWith('词形')).size < 80);
  }
});
test('同一输入生成逐字节一致的 ZIP', () => {
  const first=Deck.build(V.SAMPLE,opts);
  assert.deepEqual([...first.slice(0,4)],[80,75,3,4]);
  assert.deepEqual(first,Deck.build(V.SAMPLE,opts));
  assert.notDeepEqual(first,Deck.build(V.SAMPLE,{...opts,lesson:2}));
});
