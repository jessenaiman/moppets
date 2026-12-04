import hashlib
import html
import json
import shutil
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps


ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
RECOVERY = ROOT / 'analysis/asset-recovery'
FILM_PROJECTS = {
    '69d92f2e-97bc-48d1-a181-c95c0e5fd300': 'Earlier ONE NOTE production',
    'e94dbc86-55f3-4677-8741-ab14a3c9723b': 'Current directed-cut production',
    'b1aec076-b51c-487d-93d1-ce0e72c8fae0': 'Jesse-identified Tabby project',
}
VIDEO_REVIEWS = {
    'ff01.mp4': ('Revise', 'Camera keeps pushing and crops the boots; do not use the whole take.', 'ff01-chronological.png'),
    'ff02.mp4': ('Provisional reaction', 'Useful profile turn toward frame-right; LCD whites out early. 360p trial, not final.', 'ff02-chronological.png'),
    'ff03.mp4': ('Provisional body plate', '720p held framing; use the separately tracked LCD pass. No profile turn matching ff02.', 'ff03-chronological.png'),
    'pp01.mp4': ('Trim candidate only', 'First 0–5.5s has a useful paper feed. Strip disconnects later; no growing wall achieved.', 'pp01-chronological.png'),
    'friends-lcd-performance.mp4': ('Historical; not approved', 'Good held two-shot and listening pause; old Fuzz head has a blank rectangular display but lacks the current circular speaker/LCD arrangement. Do not promote automatically.', 'recovered-friends-lcd-contact.png'),
    'friends-performance.mp4': ('Historical; not approved', 'Washtub and cable friendship are readable. Fuzz has the outdated smiling face, not the current central LCD.', 'recovered-friends-contact.png'),
    'performance.mp4': ('Historical; not approved', 'Warm quartet sway and late look exchange. Old invented cast, not the established ensemble.', 'recovered-quartet-contact.png'),
    '614d9f47-2eb9-4bae-af89-d85e8fa9e707.mp4': ('Recovered; review candidate', 'Tabby, not Fuzz. Four-second portrait green-screen gesture: hands open, little bounce, then settle. Requires keying and moving-edge review before compositing; it has no alpha yet.', 'recovered-tabby-contact.png'),
}


def read_rows(kind):
    rows = []
    for source in sorted(RECOVERY.glob(f'catalog-{kind}*.jsonl')):
        rows.extend(json.loads(line) for line in source.read_text().splitlines() if line.strip())
    return rows


def local_file(value):
    if not value:
        return None
    source = Path(value)
    return source if source.is_absolute() else ROOT / source


def digest(source):
    with source.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def route(source):
    return '/' + source.relative_to(PUBLIC).as_posix()


def build():
    image_rows = read_rows('images')
    video_rows = read_rows('videos')
    download = json.loads((RECOVERY / 'tabby-download-result.json').read_text())
    for row in video_rows:
        if row['media_id'] == download['media_id']:
            row['local_path'] = str(local_file(download['path']))
            row['recovered_download'] = True
    catalog = []
    for kind, rows in [('image', image_rows), ('video', video_rows)]:
        for row in rows:
            if row['project_id'] not in FILM_PROJECTS:
                continue
            source = local_file(row.get('local_path'))
            record = {**row, 'kind': kind, 'project_label': FILM_PROJECTS[row['project_id']]}
            record['local_exists'] = bool(source and source.is_file())
            record['catalog_role'] = 'prompt-bearing output' if row.get('prompt') else 'imported reference; not a new output'
            if record['local_exists']:
                record.update(bytes=source.stat().st_size, sha256=digest(source), local_path=str(source))
                if kind == 'image':
                    with Image.open(source) as picture:
                        record.update(width=picture.width, height=picture.height)
                if source.is_relative_to(PUBLIC):
                    record['url'] = route(source)
                elif source.is_relative_to(ROOT / 'tmp'):
                    destination = PUBLIC / 'art/recovered/stills' / f"{row['media_id']}{source.suffix}"
                    destination.parent.mkdir(parents=True, exist_ok=True)
                    if not destination.exists():
                        shutil.copy2(source, destination)
                    record['url'] = route(destination)
            catalog.append(record)
    assets = []
    for source in sorted((PUBLIC / 'art').rglob('*')):
        if source.is_relative_to(PUBLIC / 'art/reference-survey'):
            continue
        if source.suffix.lower() not in {'.jpg', '.jpeg', '.png', '.webp'}:
            continue
        with Image.open(source) as picture:
            width, height = picture.size
        state = 'Historical candidate/derivative; earlier rejection remains in force'
        if source.is_relative_to(PUBLIC / 'art/production'):
            state = 'Current production candidate; not blanket final approval'
        if 'gruff-layers' in source.parts:
            state = 'Rough extraction; visible debris, not a clean production matte'
        if source.name == 'fuzz-central-lcd-v1.png':
            state = 'Explicitly rejected LCD edit; do not use as identity reference'
        if source.name == 'terminal-prop-v1.png' or source.name == 'terminal-prop-v1-raw.jpg':
            state = 'Historical prop candidate; not character-canon approval'
        assets.append({'name': source.name, 'url': route(source), 'local_path': str(source),
                       'width': width, 'height': height, 'bytes': source.stat().st_size,
                       'sha256': digest(source), 'review_status': state})
    video_assets = []
    for record in catalog:
        if record['kind'] != 'video' or not record.get('url'):
            continue
        source = Path(record['local_path'])
        state, note, sheet = VIDEO_REVIEWS[source.name]
        video_assets.append({**record, 'name': source.name, 'review_status': state,
                             'review_note': note, 'contact_sheet': '/out/qa/' + sheet})
    counts = {
        'account_catalog_image_records': len(image_rows),
        'account_catalog_video_records': len(video_rows),
        'account_existing_image_copies': sum(bool(local_file(row.get('local_path')) and local_file(row['local_path']).is_file()) for row in image_rows),
        'account_existing_video_copies': sum(bool(local_file(row.get('local_path')) and local_file(row['local_path']).is_file()) for row in video_rows),
        'film_project_prompt_bearing_image_records': sum(record['kind'] == 'image' and bool(record.get('prompt')) for record in catalog),
        'film_project_imported_image_records': sum(record['kind'] == 'image' and not record.get('prompt') for record in catalog),
        'film_project_generated_videos_on_disk': len(video_assets),
        'public_still_files_including_derivatives': len(assets),
        'public_still_distinct_byte_hashes': len({asset['sha256'] for asset in assets}),
    }
    manifest = {'scope': 'Local catalog audit; not a fresh enumeration of all remote Flow projects. Account-wide references are not all assets made for this film.',
                'counts': counts, 'catalog_records': catalog, 'stills': assets, 'videos': video_assets}
    (RECOVERY / 'film-asset-inventory.json').write_text(json.dumps(manifest, indent=2) + '\n')
    (PUBLIC / 'production/recovered-assets.json').write_text(json.dumps({'counts': counts, 'stills': assets, 'videos': video_assets}, indent=2) + '\n')
    make_image_sheets(assets)
    make_page(assets, video_assets, counts)
    print(json.dumps(counts, indent=2))


def make_image_sheets(assets):
    for start in range(0, len(assets), 12):
        batch = assets[start:start + 12]
        sheet = Image.new('RGB', (1600, 4 * 282), '#24211e')
        draw = ImageDraw.Draw(sheet)
        for offset, asset in enumerate(batch):
            left = offset % 3 * 533
            top = offset // 3 * 282
            with Image.open(asset['local_path']) as source:
                thumb = ImageOps.contain(source.convert('RGBA'), (517, 238))
            sheet.paste(thumb, (left + (533 - thumb.width) // 2, top), thumb)
            draw.text((left + 8, top + 240), f"{start + offset + 1:02d} {asset['name'][:65]}", fill='white')
            draw.text((left + 8, top + 257), f"{asset['width']} x {asset['height']} | {asset['review_status'][:64]}", fill='#d6b37d')
        sheet.save(ROOT / f'out/qa/recovered-stills-{start // 12 + 1:02d}.jpg', quality=92)


def make_page(assets, videos, counts):
    escape = html.escape
    sections = []
    for asset in videos:
        sections.append(f'<article><h3>{escape(asset["name"])}</h3><p class="status">{escape(asset["review_status"])}</p><video controls preload="none" src="{escape(asset["url"])}"></video><p>{escape(asset["review_note"])}</p><a href="{escape(asset["contact_sheet"])}">Chronological review sheet</a> · <a href="{escape(asset["url"])}" download>Download original</a><small>SHA256 {asset["sha256"]}</small></article>')
    stills = []
    for asset in assets:
        stills.append(f'<article><a href="{escape(asset["url"])}"><img loading="lazy" src="{escape(asset["url"])}" alt="{escape(asset["name"])}"></a><h3>{escape(asset["name"])}</h3><p>{asset["width"]}×{asset["height"]} · {escape(asset["review_status"])}</p><a href="{escape(asset["url"])}" download>Download file</a></article>')
    page = f'''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Studio 404 · Recovered assets</title>
<style>body{{margin:0;background:#191715;color:#eee8dc;font:16px/1.5 system-ui,sans-serif}}main{{max-width:1400px;margin:auto;padding:32px}}h1{{font-size:38px}}a{{color:#e4bc77}}p{{max-width:95ch}}.notice,article{{padding:18px;background:#24211e;border:1px solid #484139;border-radius:8px}}.grid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px}}.videos{{grid-template-columns:repeat(auto-fit,minmax(400px,1fr))}}img,video{{width:100%;max-height:440px;object-fit:contain;background:#121212}}small{{display:block;overflow-wrap:anywhere;color:#aaa294;margin-top:12px}}h3{{overflow-wrap:anywhere;font-size:17px}}.status{{color:#e4bc77}}@media(max-width:500px){{.grid,.videos{{grid-template-columns:1fr}}main{{padding:16px}}}}</style>
<main><h1>The footage was not gone</h1><p class="notice">Located all seven generated clips from the two ONE NOTE production projects; downloaded the missing Tabby clip from Jesse’s linked project. Eight original generated videos are now on disk. Retrieval is not approval, and no new generation was commissioned.</p>
<p>The two production projects contain {counts['film_project_prompt_bearing_image_records']} prompt-bearing Flow image records, plus {counts['film_project_imported_image_records']} imported reference records. This page also includes local image_gen artwork, extracted layers and converted duplicates: {len(assets)} still files are not {len(assets)} unique new shots.</p>
<p>The broader local account catalog has {counts['account_catalog_image_records']} image records and {counts['account_catalog_video_records']} video records. These include other projects, uploaded references, older takes and missing files; they are not the shot count for this film. @Browser’s host was unavailable, so retrieval used gflow’s existing catalog and credit-free video download.</p>
<p><a href="/directed-cut-review.html">Current direction trials</a> · <a href="/production/recovered-assets.json">Asset manifest</a> · <a href="http://localhost:4750/">Spill board</a></p>
<h2>Eight generated videos</h2><p>Director personally inspected eight chronological samples of each recovered older clip and Tabby, in addition to prior checks on the four new trials. This is visual sampling, not a claim of continuous playback or audio audition.</p><div class="grid videos">{''.join(sections)}</div>
<h2>Stills and layers</h2><p>Old character rejections remain in force. The current production folder is a separate candidate branch; derived crops and rough masks are explicitly not new generated shots.</p><div class="grid">{''.join(stills)}</div></main></html>'''
    (PUBLIC / 'recovered-assets.html').write_text(page)


if __name__ == '__main__':
    build()
