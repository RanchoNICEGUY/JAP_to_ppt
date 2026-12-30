/* 可审阅的最小 PresentationML 文本包。仅处理内部构造的 UTF-8 XML，不接受文件路径。 */
(function (root) {
  'use strict';
  const V = typeof module !== 'undefined' && module.exports ? require('./model.js') : root.Vocab;
  const encoder = new TextEncoder();
  const table = Uint32Array.from({length: 256}, (_, i) => {
    for (let j = 0; j < 8; j++) i = (i >>> 1) ^ ((i & 1) ? 0xedb88320 : 0);
    return i >>> 0;
  });
  function crc32(bytes) {
    let r = 0xffffffff;
    for (const byte of bytes) r = (r >>> 8) ^ table[(r ^ byte) & 255];
    return (r ^ 0xffffffff) >>> 0;
  }
  function join(arrays) {
    const bytes = new Uint8Array(arrays.reduce((sum, a) => sum + a.length, 0));
    let offset = 0;
    for (const a of arrays) { bytes.set(a, offset); offset += a.length; }
    return bytes;
  }
  // ZIP 的 Store 模式不压缩。表头固定在 1980-01-01，不写机器环境或设备信息。
  function archive(files) {
    const chunks = [], central = [];
    let ptr = 0;
    for (const [key, xml] of files) {
      const path = encoder.encode(key), data = encoder.encode(xml);
      const local = new Uint8Array(30), l = new DataView(local.buffer);
      l.setUint32(0, 0x04034b50, true);
      l.setUint16(4, 20, true); l.setUint16(6, 0x0800, true);
      l.setUint16(12, 33, true); l.setUint32(14, crc32(data), true);
      l.setUint32(18, data.length, true); l.setUint32(22, data.length, true);
      l.setUint16(26, path.length, true);
      const header = new Uint8Array(46), h = new DataView(header.buffer);
      h.setUint32(0, 0x02014b50, true); h.setUint16(4, 20, true);
      header.set(local.subarray(4, 30), 6);
      h.setUint32(42, ptr, true);
      chunks.push(local, path, data); central.push(header, path);
      ptr += local.length + path.length + data.length;
    }
    const directory = join(central), end = new Uint8Array(22), e = new DataView(end.buffer);
    e.setUint32(0, 0x06054b50, true);
    e.setUint16(8, files.size, true); e.setUint16(10, files.size, true);
    e.setUint32(12, directory.length, true); e.setUint32(16, ptr, true);
    return join([...chunks, directory, end]);
  }
  const ns = 'http://schemas.openxmlformats.org';
  const drawing = ns + '/drawingml/2006/main';
  const office = ns + '/officeDocument/2006/relationships';
  const presentation = ns + '/presentationml/2006/main';
  const declarations = `xmlns:p="${presentation}" xmlns:a="${drawing}" xmlns:r="${office}"`;
  const rels = pairs => `<Relationships xmlns="${ns}/package/2006/relationships">${
    pairs.map(([type, target], i) => `<Relationship Id="rId${i+1}" Type="${office}/${type}" Target="${target}"/>`).join('')
  }</Relationships>`;
  const fill = color => `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`;
  const none = '<a:ln><a:noFill/></a:ln>';
  const emu = n => Math.round(n * 12700);
  function escape(value) {
    return value.replace(/[&<>"']/g, ch => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;'}[ch]));
  }
  function theme() {
    const colors = {dk1:'162731',lt1:'FFFFFF',dk2:V.C.ink,lt2:V.C.paper,
      accent1:V.C.red,accent2:V.C.gray,accent3:'26705E',accent4:'D4A75B',accent5:'3679A5',
      accent6:'8A6747',hlink:'165C8B',folHlink:'7A402E'};
    const palette = Object.entries(colors).map(([key, value]) =>
      `<a:${key}><a:srgbClr val="${value}"/></a:${key}>`).join('');
    const fonts = ['majorFont','minorFont'].map(key =>
      `<a:${key}><a:latin typeface="Arial"/><a:ea typeface="Yu Gothic"/><a:cs typeface="Arial"/>` +
      `<a:font script="Jpan" typeface="Yu Gothic"/><a:font script="Hans" typeface="Microsoft YaHei"/></a:${key}>`).join('');
    const placeholder = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
    const lines = [0.5,1,2].map(n => `<a:ln w="${emu(n)}">${placeholder}<a:prstDash val="solid"/></a:ln>`).join('');
    const effects = '<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3);
    return `<a:theme xmlns:a="${drawing}" name="词汇练习"><a:themeElements>
      <a:clrScheme name="书页">${palette}</a:clrScheme>
      <a:fontScheme name="通用字体">${fonts}</a:fontScheme>
      <a:fmtScheme name="简洁"><a:fillStyleLst>${placeholder.repeat(3)}</a:fillStyleLst>
      <a:lnStyleLst>${lines}</a:lnStyleLst><a:effectStyleLst>${effects}</a:effectStyleLst>
      <a:bgFillStyleLst>${placeholder.repeat(3)}</a:bgFillStyleLst></a:fmtScheme>
    </a:themeElements></a:theme>`;
  }
  function shape(b, id) {
    const hasText = b.text !== undefined;
    const font = b.lang === 'zh-CN' ? 'Microsoft YaHei' : 'Yu Gothic';
    const props = `<p:spPr><a:xfrm><a:off x="${emu(b.x)}" y="${emu(b.y)}"/>
       <a:ext cx="${emu(b.w)}" cy="${emu(b.h)}"/></a:xfrm>
       <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${hasText ? '<a:noFill/>' : fill(b.color)}${none}</p:spPr>`;
    const body = hasText ? `<p:txBody>
      <a:bodyPr anchor="ctr" wrap="none" lIns="0" rIns="0" tIns="0" bIns="0"><a:noAutofit/></a:bodyPr>
      <a:lstStyle/><a:p><a:pPr algn="${b.align}"/><a:r>
      <a:rPr lang="${b.lang}" sz="${b.size * 100}" b="${b.bold ? 1 : 0}">${fill(b.color)}
      <a:latin typeface="Arial"/><a:ea typeface="${font}"/></a:rPr><a:t>${escape(b.text)}</a:t>
      </a:r></a:p></p:txBody>` : '';
    return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${b.name}"/>
      <p:cNvSpPr txBox="${hasText ? 1 : 0}"/><p:nvPr/></p:nvSpPr>${props}${body}</p:sp>`;
  }
  const tree = (blocks = []) => `<p:spTree>
    <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
    <p:grpSpPr/>${blocks.map((b, i) => shape(b, i + 2)).join('')}</p:spTree>`;
  const inherit = '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>';
  const background = `<p:bg><p:bgPr>${fill(V.C.paper)}<a:effectLst/></p:bgPr></p:bg>`;
  const mime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  function build(text, options) {
    const {rows, errors} = V.parse(text);
    const {lesson, size, mode, gloss} = options;
    if (!rows.length || errors.length || V.validate(String(lesson),String(size)) ||
        !['stacked','inline'].includes(mode) || typeof gloss !== 'boolean') {
      throw new Error('请先检查词条、课次和字号。');
    }
    const files = new Map(), types = [];
    const put = (path, value, type) => {
      if (files.has(path)) throw new Error('检测到重复的文档部件。');
      files.set(path, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + value);
      if (type) types.push(`<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`);
    };
    put('_rels/.rels',rels([['officeDocument','ppt/presentation.xml']]));
    const identifiers = rows.map((_, i) => `<p:sldId id="${i+256}" r:id="rId${i+2}"/>`).join('');
    put('ppt/presentation.xml', `<p:presentation ${declarations}>
      <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
      <p:sldIdLst>${identifiers}</p:sldIdLst><p:sldSz cx="${emu(V.W)}" cy="${emu(V.H)}" type="screen16x9"/>
      <p:notesSz cx="6858000" cy="9144000"/></p:presentation>`, 'presentationml.presentation.main');
    put('ppt/_rels/presentation.xml.rels', rels([
      ['slideMaster','slideMasters/slideMaster1.xml'],
      ...rows.map((_,i) => ['slide',`slides/slide${i+1}.xml`])
    ]));
    put('ppt/theme/theme1.xml', theme(), 'theme');
    put('ppt/slideMasters/slideMaster1.xml', `<p:sldMaster ${declarations}>
      <p:cSld>${background}${tree()}</p:cSld>
      <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2"
       accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
      <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
      <p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles>
      </p:sldMaster>`, 'presentationml.slideMaster');
    put('ppt/slideMasters/_rels/slideMaster1.xml.rels', rels([
      ['slideLayout','../slideLayouts/slideLayout1.xml'], ['theme','../theme/theme1.xml']
    ]));
    put('ppt/slideLayouts/slideLayout1.xml', `<p:sldLayout ${declarations} type="blank" preserve="1">
      <p:cSld name="词汇页">${tree()}</p:cSld>${inherit}</p:sldLayout>`, 'presentationml.slideLayout');
    put('ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels([['slideMaster','../slideMasters/slideMaster1.xml']]));
    rows.forEach((row,i) => {
      const blocks = V.layout(row, i+1, rows.length, {lesson:Number(lesson), size:Number(size), mode, gloss});
      put(`ppt/slides/slide${i+1}.xml`, `<p:sld ${declarations}><p:cSld>${tree(blocks)}</p:cSld>${inherit}</p:sld>`, 'presentationml.slide');
      put(`ppt/slides/_rels/slide${i+1}.xml.rels`, rels([['slideLayout','../slideLayouts/slideLayout1.xml']]));
    });
    put('[Content_Types].xml', `<Types xmlns="${ns}/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>${types.join('')}</Types>`);
    return archive(files);
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = {build, mime};
  else root.Deck = {build, mime};
})(globalThis);
