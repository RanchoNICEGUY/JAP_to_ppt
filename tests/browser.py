"""在 Chromium 的离线环境直接打开 index.html，生成合成课件并检查所有 OPC 关系。"""
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
import argparse
import hashlib
import json
import posixpath
import xml.etree.ElementTree as ET
import zipfile
from playwright.sync_api import sync_playwright

APP = Path(__file__).resolve().parents[1] / 'index.html'
R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
A = 'http://schemas.openxmlformats.org/drawingml/2006/main'


def check_package(path, count):
    with zipfile.ZipFile(path) as z:
        assert z.testzip() is None
        names = set(z.namelist())
        assert len(names) == len(z.namelist()) == 9 + 2 * count
        assert all(x.endswith(('.rels', '.xml')) and not x.startswith('/') and '..' not in x.split('/') for x in names)
        assert all(f.compress_type == zipfile.ZIP_STORED and f.date_time == (1980, 1, 1, 0, 0, 0) for f in z.infolist())
        roots = {name: ET.fromstring(z.read(name)) for name in names}
        types = {child.get('PartName', '').lstrip('/'): child.get('ContentType') for child in roots['[Content_Types].xml']}
        assert {n for n in names if n.startswith('ppt/') and n.endswith('.xml')} == set(types) - {''}
        links = {}
        for rel in (n for n in names if n.endswith('.rels')):
            prefix, base = posixpath.split(rel)
            owner = posixpath.join(posixpath.dirname(prefix), base[:-5])
            assert owner == '' or owner in names
            links[owner] = {}
            for entry in roots[rel]:
                key, target = entry.get('Id'), entry.get('Target')
                assert key and key not in links[owner]
                assert entry.get('TargetMode', 'Internal') == 'Internal'
                assert not urlsplit(target).scheme and not target.startswith('/')
                resolved = posixpath.normpath(posixpath.join(posixpath.dirname(owner), target))
                assert resolved in names
                links[owner][key] = resolved
        assert links['']['rId1'] == 'ppt/presentation.xml'
        presentation = roots['ppt/presentation.xml']
        size = presentation.find('{' + P + '}sldSz')
        assert int(size.get('cx')) * 9 == int(size.get('cy')) * 16
        slides = presentation.findall('./{' + P + '}sldIdLst/{' + P + '}sldId')
        assert len(slides) == len({s.get('id') for s in slides}) == count
        master = 'ppt/slideMasters/slideMaster1.xml'
        layout = 'ppt/slideLayouts/slideLayout1.xml'
        assert master in links[layout].values()
        assert 'ppt/theme/theme1.xml' in links[master].values()
        assert layout in links[master].values()
        words = []
        for i, slide in enumerate(slides, start=1):
            name = links['ppt/presentation.xml'][slide.get('{' + R + '}id')]
            assert name == 'ppt/slides/slide' + str(i) + '.xml'
            assert layout in links[name].values()
            body = roots[name]
            ids = [e.get('id') for e in body.iter('{' + P + '}cNvPr')]
            assert len(set(ids)) == len(ids)
            texts = [t.text for t in body.iter('{' + A + '}t')]
            assert len(texts) >= 3 and texts[1] == f'{i} / {count}'
            words.append(texts)
        return words


def exercise(pw, dest):
    browser = pw.chromium.launch(headless=True)
    context = browser.new_context(accept_downloads=True, offline=True, reduced_motion='reduce',
                                  viewport={'width': 1380, 'height': 940})
    page = context.new_page()
    page.set_default_timeout(5000)
    errors, network, downloads = [], [], []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    page.on('request', lambda req: network.append(urlsplit(req.url).scheme)
            if not req.url.startswith(('file:', 'blob:', 'data:')) else None)
    page.goto(APP.as_uri())
    source, sheet, save = page.locator('#vocabInput'), page.locator('#sheet'), page.locator('#download')
    click = lambda id: page.locator('#' + id).click()
    assert page.url.startswith('file:') and not page.evaluate('navigator.onLine')
    assert '木漏れ日' in sheet.inner_text() and page.locator('#page').inner_text() == '1 / 6'
    assert page.locator('#prev').is_disabled() and save.is_enabled()
    click('next')
    assert '散歩' in sheet.inner_text()
    sheet.press('End')
    assert '夕暮れ' in sheet.inner_text() and page.locator('#next').is_disabled()
    sheet.press('ArrowLeft')
    assert 'そよ風' in sheet.inner_text()
    sheet.press('Home')
    page.locator('#jump-list button').nth(2).click()
    assert '橋' in sheet.inner_text()
    page.keyboard.press('ArrowRight')
    assert '渡る' in sheet.inner_text()
    page.keyboard.press('Home')
    assert '木漏れ日' in sheet.inner_text()
    width_checks = [320,360,390,560,561,768,880,881,960,1024,1280,1380]
    for width in width_checks:
        page.set_viewport_size({'width': width, 'height': 940})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
        assert page.evaluate("""() => Array.from(document.querySelectorAll('#sheet .element')).every(
          el => el.scrollWidth <= el.clientWidth + 2)"""), width
        if width in (390,1380):
            page.screenshot(path=str(dest / f'view-{width}.png'),full_page=True)

    def export(key, count, name, shortcut=False):
        with page.expect_download() as wait:
            if shortcut:
                source.press('Control+Enter')
            else:
                save.click()
        dl = wait.value
        assert dl.suggested_filename == name and dl.failure() is None
        path = dest / (key + '.pptx')
        dl.save_as(path)
        words = check_package(path, count)
        downloads.append({'case':key, 'pages':count, 'bytes':path.stat().st_size,
                          'sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
        return words

    sample = export('sample', 6, '日语初级词汇 第1课.pptx')
    assert sample[0][2:] == ['こもれび','木漏れ日','叶隙间的阳光'] and sample[-1][3] == '夕暮れ'
    click('clear')
    assert save.is_disabled() and not source.input_value()
    click('undo')
    assert '木漏れ日' in source.input_value()
    source.fill('うみ（海）〔名〕 海洋\n格式错误\n\nいし(石)[名] 石头')
    assert save.is_disabled() and '第 2 行' in page.locator('#errors').inner_text()
    page.locator('#errors button').first.click()
    assert source.evaluate('(e) => e.value.slice(e.selectionStart,e.selectionEnd)') == '格式错误'
    source.fill('とり（鳥）〔名〕 鸟\nよる（夜）〔名〕 夜晚')
    click('example')
    click('undo')
    assert 'よる' in source.input_value() and '木漏れ日' not in source.input_value()
    for target, invalid, valid in [('lessonNumber', ['0', '10000', '1.2', ''], '12'), ('fontSize', ['19','81','56.1',''], '60')]:
        control = page.locator('#' + target)
        for item in invalid:
            control.fill(item)
            assert save.is_disabled()
        control.fill(valid)
        assert save.is_enabled()
    click('legacy')
    assert page.locator('#fontSize').input_value() == '36'
    assert not page.locator('#gloss').is_checked()
    assert '（とり）鳥' in sheet.inner_text() and '夜晚' not in sheet.inner_text()
    legacy = export('inline', 2, '日语初级词汇 第12课.pptx', shortcut=True)
    assert legacy[0][2:] == ['（とり）鳥'] and legacy[1][2:] == ['（よる）夜']
    page.locator('#mode').select_option('stacked')
    click('gloss')
    source.fill('あお\t青&白\t<em>蓝</em>\nよし\t𠮷')
    assert page.locator('#page').inner_text() == '1 / 2'
    assert not page.locator('#sheet em').count() and '<em>蓝</em>' in sheet.inner_text()
    assert export('table', 2, '日语初级词汇 第12课.pptx')[0][2:] == ['あお','青&白','<em>蓝</em>']
    page.locator('#fontSize').fill('80')
    source.fill('か' * 28 + '（' + '川' * 28 + '）〔名〕' + '水' * 48)
    assert '自动缩至' in page.locator('#adjust').inner_text()
    assert page.evaluate("""() => [...document.querySelectorAll('#sheet .element')].every(
        el => el.scrollWidth <= el.clientWidth + 2)""")
    export('long', 1, '日语初级词汇 第12课.pptx')
    source.fill('あさ（朝）〔名〕\n' * 251)
    assert save.is_disabled() and '250' in page.locator('#errors').inner_text()
    source.fill('あさ（朝）〔名〕\n' * 250)
    assert save.is_enabled()
    export('limit', 250, '日语初级词汇 第12课.pptx')
    page.reload()
    assert page.locator('#page').inner_text() == '1 / 6'
    assert not errors, errors
    assert not network, network
    report = {'engine': 'Chromium ' + browser.version, 'entryScheme':urlsplit(page.url).scheme, 'offline':True,
              'networkRequests':len(network), 'errors':len(errors), 'widths':width_checks,
              'downloads':downloads}
    browser.close()
    return report


def main():
    if not __debug__:
        raise RuntimeError('请勿用 -O 禁用测试断言。')
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, help='可选，必须是尚不存在的目录。默认自动清理测试产物。')
    args = parser.parse_args()
    with TemporaryDirectory(prefix='vocab-slides-') as temp, sync_playwright() as pw:
        if args.output:
            args.output.mkdir(exist_ok=False)
        dest = args.output or Path(temp)
        report = exercise(pw, dest)
        text = json.dumps(report, ensure_ascii=False, indent=2)
        if args.output:
            (dest/'report.json').write_text(text + '\n',encoding='utf-8')
        print(text)


if __name__ == '__main__':
    main()
