(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const source = $('vocabInput'), list = $('jump-list'), sheet = $('sheet');
  const lesson = $('lessonNumber'), font = $('fontSize');
  const mode = $('mode'), gloss = $('gloss'), save = $('download');
  const errors = $('errors'), warning = $('warning'), result = $('result');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let parsed = {rows: [], errors: []}, index = 0, prior = null;
  function options() {
    return { lesson: Number(lesson.value), size: Number(font.value), mode: mode.value, gloss: gloss.checked };
  }
  function preview() {
    sheet.replaceChildren();
    const total = parsed.rows.length;
    $('prev').disabled = !total || index <= 0;
    $('next').disabled = !total || index + 1 >= total;
    $('page').textContent = (total ? index + 1 : 0) + ' / ' + total;
    $('adjust').textContent = '';
    for (const [i, button] of [...list.children].entries()) {
      button.tabIndex = index === i ? 0 : -1;
      if (index === i) button.setAttribute('aria-current','page');
      else button.removeAttribute('aria-current');
    }
    const optionError = Vocab.validate(lesson.value, font.value);
    lesson.setAttribute('aria-invalid', String(optionError.startsWith('课次')));
    font.setAttribute('aria-invalid', String(optionError.startsWith('字号')));
    warning.hidden = !optionError;
    warning.textContent = optionError;
    save.disabled = !total || !!parsed.errors.length || !!optionError;
    result.textContent = save.disabled
      ? (parsed.errors.length || optionError ? '请先修正标出的内容，再下载完整课件。' : '输入词汇后即可下载。')
      : '日语初级词汇 第' + Number(lesson.value) + '课.pptx · ' + total + ' 页';
    if (!total || optionError) {
      const hint = document.createElement('p');
      hint.className = 'empty';
      hint.textContent = optionError || (parsed.errors.length ? '修正词条后即可预览' : '输入一个词，或载入示例');
      sheet.append(hint);
      return;
    }
    const opts = options();
    const blocks = Vocab.layout(parsed.rows[index], index+1, total, opts);
    for (const b of blocks) {
      const el = document.createElement('span');
      el.className = 'element';
      const px = n => (100 * n / Vocab.W) + '%';
      const py = n => (100 * n / Vocab.H) + '%';
      Object.assign(el.style, {left:px(b.x),top:py(b.y),width:px(b.w),height:py(b.h)});
      if (b.text !== undefined) {
        el.lang = b.lang;
        el.textContent = b.text;
        Object.assign(el.style, {
          color:'#'+b.color, fontSize:(100 * b.size / Vocab.W) + 'cqw',
          fontWeight:b.bold ? '700' : '400',
          justifyContent:{l:'flex-start',r:'flex-end',ctr:'center'}[b.align],
        });
        if ((b.name === '词形' || b.name === '读音与词形') && b.size < opts.size)
          $('adjust').textContent = '本页长词自动缩至 ' + b.size + ' pt';
      } else {
        el.setAttribute('aria-hidden','true');
        el.style.backgroundColor = '#' + b.color;
      }
      sheet.append(el);
    }
  }
  function jump(n) {
    if (n < 0 || n >= parsed.rows.length || index === n) return;
    const direction = n > index ? 1 : -1;
    index = n;
    preview();
    const tab = list.children[index];
    const end = tab.getBoundingClientRect(), bounds = list.getBoundingClientRect();
    if (end.left < bounds.left || end.right > bounds.right) {
      list.scrollBy({left:end.left - bounds.left - (bounds.width - end.width)/2, behavior:reduceMotion.matches ? 'instant' : 'smooth'});
    }
    if (!reduceMotion.matches && sheet.animate) {
      for (const animation of sheet.getAnimations()) animation.cancel();
      sheet.animate([{transform:'translateX('+(direction*5)+'px)',opacity:0.86}, {transform:'none',opacity:1}], {duration:145,easing:'ease-out'});
    }
  }
  function selectLine(n) {
    if (!n) {source.focus(); return;}
    const lines = source.value.split('\n');
    const start = lines.slice(0,n-1).reduce((sum, v) => sum + v.length+1, 0);
    source.focus();
    source.setSelectionRange(start,start+lines[n-1].length);
    const lineHeight = parseFloat(getComputedStyle(source).lineHeight);
    source.scrollTop = Math.max(0, (n-2)*lineHeight);
  }
  function update(followLine = false) {
    parsed = Vocab.parse(source.value);
    const total = parsed.rows.length, failed = parsed.errors.length;
    if (followLine && source.selectionEnd !== null) {
      const line = source.value.slice(0, source.selectionEnd).split('\n').length;
      const cursorRow = parsed.rows.findIndex(row => row.line >= line);
      index = cursorRow < 0 ? total - 1 : cursorRow;
    }
    index = Math.max(0, Math.min(total - 1,index));
    $('count').textContent = total + ' 个词 · ' + total + ' 页' + (failed ? '，' + failed + ' 处需修正' : '');
    source.setAttribute('aria-invalid',String(!!failed));
    $('clear').disabled = !source.value.length;
    $('example').disabled = source.value === Vocab.SAMPLE;
    $('undo').hidden = prior === null;
    errors.hidden = !failed;
    errors.replaceChildren();
    for (const issue of parsed.errors.slice(0,3)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = (issue.line ? '第 ' + issue.line + ' 行　' : '') + issue.message;
      button.addEventListener('click', () => selectLine(issue.line));
      errors.append(button);
    }
    if (failed > 3) {
      const more = document.createElement('p');
      more.textContent = '另有 ' + (failed-3) + ' 处，修正后继续检查。';
      errors.append(more);
    }
    list.replaceChildren();
    parsed.rows.forEach((row,i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.lang = 'ja-JP';
      button.textContent = row.word;
      button.setAttribute('aria-description','第 ' + (i+1) + ' 页');
      button.addEventListener('click', () => jump(i));
      list.append(button);
    });
    preview();
    if (list.children[index]) {
      const selected = list.children[index].getBoundingClientRect();
      const box = list.getBoundingClientRect();
      if (selected.left < box.left || selected.right > box.right) {
        list.scrollLeft += selected.left - box.left - (box.width - selected.width)/2;
      }
    }
  }
  function replace(value, savePrior) {
    if (savePrior) {
      if (source.value) prior = source.value;
    } else prior = null;
    source.value = value;
    source.scrollTop = 0;
    index = 0;
    update();
  }
  source.addEventListener('input', event => {
    prior = null; index = 0;
    const typing = event.inputType === 'insertText' && !!event.data && Array.from(event.data).length === 1;
    update(typing || event.inputType?.startsWith('delete') || event.isComposing);
  });
  $('clear').addEventListener('click', () => {replace('',true); source.focus();});
  $('example').addEventListener('click', () => replace(Vocab.SAMPLE,true));
  $('undo').addEventListener('click', () => {if (prior !== null) replace(prior,false); source.focus();});
  for (const el of [lesson,font,mode,gloss]) el.addEventListener('input',preview);
  $('legacy').addEventListener('click', () => {
    mode.value = 'inline'; font.value = '36'; gloss.checked = false; preview();
  });
  $('prev').addEventListener('click', () => jump(index-1));
  $('next').addEventListener('click', () => jump(index+1));
  function navigate(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const steps = {ArrowLeft: index-1, ArrowRight: index+1, Home:0, End:parsed.rows.length-1};
    if (Object.hasOwn(steps,event.key)) {
      event.preventDefault(); jump(steps[event.key]);
      if (event.currentTarget === list) list.children[index]?.focus({preventScroll:true});
    }
  }
  sheet.addEventListener('keydown',navigate);
  list.addEventListener('keydown',navigate);
  save.addEventListener('click', () => {
    update();
    if (save.disabled) return;
    const filename = '日语初级词汇 第' + Number(lesson.value) + '课.pptx';
    try {
      const bytes = Deck.build(source.value,options());
      const url = URL.createObjectURL(new Blob([bytes],{type:Deck.mime}));
      const a = document.createElement('a');
      a.href = url; a.download = filename; a.hidden = true;
      document.body.append(a);
      try {
        a.click();
        result.textContent = '已请求下载 ' + filename + ' · ' + parsed.rows.length + ' 页';
      } finally {
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } catch {
      warning.hidden = false;
      warning.textContent = '无法生成课件。请检查输入，或减少每次导出的词条数。';
      result.textContent = '没有导出文件。';
    }
  });
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.isComposing && !event.repeat) {
      event.preventDefault(); save.click();
    }
  });
  replace(Vocab.SAMPLE,false);
})();
