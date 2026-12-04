import hashlib
import html
import json
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
FOLDER = ROOT / 'analysis/flow-reference-survey'
PUBLIC = ROOT / 'public'
NOTES = {
    'remi-hype': 'High-value connection-gag inserts: yellow Ethernet connector against an audio patch panel, amber power lamp and green activity lights. Blue scientist gesture sheets are also present. Use the panel geometry as reference for a newly staged wrong-socket reveal, not as proof of a functional network connection.',
    'band-magic': 'Mixed prop and character development: guitar/violin breakdowns, Watt power-strip/squirrel turnarounds, dimensions, cable tail and workshop acting. Useful material/scale studies; not every guitar here is Fuzz’s stringless yardstick prop.',
    'fuzz-rock-royalty': 'Mixed project despite its Fuzz title: camera/ticker character macros and turnarounds, several Fuzz performance framings, curtain/bench plate and green-screen ribbon. Fuzz red-404 head variants are historical alternatives, not replacements for the selected green central LCD identity.',
    'musical-props': 'Copper metronome/drumstick construction, headphone band, alligator-clip stick grips, boot, burgundy cloth and exploded prop studies. Useful rigid-parts/masking reference. Preserve Jesse’s final performance-role instruction: Clacker is metronome, Thrum is keys.',
    'thrum': 'Dual-VU face, orange cables, chest reel, navy coat/scarf, metal finger poses, material studies, costume layers, pivots and exploded limbs. Particularly useful for an economical keys-performance rig rather than regenerating hand anatomy blindly.',
    'splice': 'Matches Jesse’s supplied reel-to-reel reference: asymmetric dual NAB reels, lens eyes, splicer mouth, alligator hands, corduroy cuffs, spring legs, rear gears and tape tail. Use this rather than the old generic cast atlas.',
    'deck': 'Yellow cassette player, TAKE 404 tape, orange headphones, olive vest, binder-clip hands, acting strips and exploded pieces. The visible sheets still have cassette reels in the center: they do not resolve Jesse’s earlier request for a central LCD by themselves.',
    'tally': 'Camera/ticker family, asymmetrical lenses, beacon, accordion/bellows appendages, metal tripod feet, acting strips and rear paper mechanism. Several costume variants coexist. Do not reduce it to a generic feathered owl or assume every tile is one approved version.',
    'clank': 'CRT-head turnarounds, frayed dark coat, mechanical fingers, expression/acting strips, empty theater plates and a measured cast lineup. Strong monitor-plane and reaction-pose references. The smaller theater plates are not interchangeable with the main warehouse geometry.',
    'tabby': 'Live project title says Tabby, but the visible artwork is the pink/yellow RAM-crested bird Jesse called Chip. Content identity follows Jesse’s supplied reference, not the project title. Useful bird acting, PCB wings and crest-light isolation; no silent renaming.',
    'living-habitat': 'Best coherent room/ensemble anchor: warehouse catwalk, booth, main stage, backstage sanctuary, Splice’s drafting/splicing desk, rig/character sheets and band motion clips. Keep the warehouse floor plan and relative scale; use the cozy corner only as an intentional new location.',
    'booth-angle': 'Low booth-side views with Remi and another hardware character on crates, the empty matching booth corner, patch panel and loose cords. Good grounded eyelines and a clean-plate reference for the wrong-end reveal.',
    'lit-stage': 'Main-stage ensemble, individual Gruff/Fuzz/Thrum and other hardware figures, plus an empty matching room plate. Fuzz has the circular speaker over green PLAY LCD, twin crown tubes, plum coat and blue/yellow prop; Gruff is a cable tangle, not an LED face.',
    'selected-stage-identities': 'Selected identity/clean-plate inputs from the lit-stage project: green-LCD Fuzz, cable-body Gruff, dual-VU hardware figure, copper metronome figure and the empty warehouse stage. These are displayed reference renditions; use them to stage new shots, not as already-cleared finished footage.',
}


def local_exists(value):
    if not value:
        return False
    source = Path(value)
    return (source if source.is_absolute() else ROOT / source).is_file()


def main():
    catalog_folder = ROOT / 'analysis/asset-recovery'
    projects = {row['project_id']: row for row in json.loads((catalog_folder / 'catalog-projects.jsonl').read_text())['projects']}
    for source in sorted(FOLDER.glob('home-projects-page*.json')):
        for project in json.loads(source.read_text())['data']['result']:
            project_id = project['url'].rstrip('/').split('/')[-1]
            projects.setdefault(project_id, {'project_id': project_id, 'title': '', 'image_count': None, 'video_count': None})
            projects[project_id]['live_title'] = project['title']
    records = {}
    for kind in ['images', 'videos']:
        for source in sorted(catalog_folder.glob(f'catalog-{kind}*.jsonl')):
            for line in source.read_text().splitlines():
                if not line.strip():
                    continue
                row = json.loads(line)
                key = (kind, row['project_id'], row['media_id'])
                records[key] = {
                    'kind': kind, 'project_id': row['project_id'], 'media_id': row['media_id'],
                    'catalog_title': projects.get(row['project_id'], {}).get('title', ''),
                    'prompt': row.get('prompt') or '', 'local_path': row.get('local_path'),
                    'local_exists': local_exists(row.get('local_path')), 'review_status': 'Catalogued; not personally reviewed',
                }
    observations = []
    for source in FOLDER.glob('*.json'):
        if source.name.endswith('-snapshot.json') or source.name.startswith('home-') or source.name in {'survey.json', 'reference-index.json', 'habitat-bandmates-download.json'}:
            continue
        record = json.loads(source.read_text())
        if 'project_id' in record and ('images' in record or 'error' in record):
            observations.append(record)
    previews = {}
    for observation in observations:
        project_id = observation['project_id']
        if project_id not in projects:
            projects[project_id] = {'project_id': project_id, 'title': observation.get('title', ''), 'image_count': None, 'video_count': None}
        if observation.get('title'):
            projects[project_id]['live_title'] = observation['title']
        for image in observation.get('images', []):
            key = ('images', project_id, image['media_id'])
            records.setdefault(key, {'kind': 'images', 'project_id': project_id,
                                    'media_id': image['media_id'], 'catalog_title': '', 'prompt': '',
                                    'local_path': None, 'local_exists': False})
            records[key]['live_title'] = observation.get('title', '')
            records[key]['review_status'] = 'Observed in browser grid; not individual canon approval'
        for preview in observation.get('previews', []):
            source = Path(preview['local_path'])
            with Image.open(source) as picture:
                dimensions = picture.size
                mode = picture.mode
            preview_record = {'media_id': preview['media_id'], 'project_id': project_id,
                              'url': preview['url'], 'width': dimensions[0], 'height': dimensions[1],
                              'mode': mode, 'sha256': hashlib.sha256(source.read_bytes()).hexdigest(),
                              'rendition': preview['rendition']}
            previews[source.name] = preview_record
            records[('images', project_id, preview['media_id'])].update(
                preview_url=preview['url'], width=dimensions[0], height=dimensions[1],
                reference_copy_path=str(source), reference_copy_exists=True)
    for receipt in [FOLDER / 'habitat-bandmates-download.json', catalog_folder / 'tabby-download-result.json']:
        download = json.loads(receipt.read_text())
        record = records[('videos', download['project_id'], download['media_id'])]
        destination = ROOT / download['path']
        record.update(original_catalog_path=record['local_path'], local_path=str(destination),
                      local_exists=destination.is_file(), downloaded_original_url='/' + destination.relative_to(PUBLIC).as_posix())
    for record in records.values():
        record.setdefault('live_title', projects.get(record['project_id'], {}).get('live_title', ''))
    data = {'scope': 'Existing local catalog plus bounded live-browser survey. Not an exhaustive remote census or canon approval.',
            'catalog_image_records': 2061, 'catalog_video_records': 212,
            'surveyed_projects': len({record['project_id'] for record in observations if record.get('label') in NOTES and not record.get('error')}),
            'saved_image_renditions': len(previews), 'records': list(records.values()),
            'projects': list(projects.values()), 'previews': list(previews.values())}
    (FOLDER / 'reference-index.json').write_text(json.dumps(data, indent=2) + '\n')
    (PUBLIC / 'production/reference-library.json').write_text(json.dumps(data) + '\n')
    escape = html.escape
    cards = []
    for observation in observations:
        label = observation.get('label')
        if label not in NOTES or observation.get('error'):
            continue
        images = ''.join(f'<a href="{escape(preview["url"])}"><img loading="lazy" src="{escape(preview["url"])}" alt="Saved reference rendition {escape(preview["media_id"])}"></a>' for preview in observation.get('previews', []))
        grid_link = f' · <a href="{escape(observation["screenshot"])}">Inspected grid screenshot</a>' if observation.get('screenshot') else ''
        cards.append(f'<article><h2>{escape(observation["title"])}</h2><p>{escape(NOTES[label])}</p><p><a href="https://flow.google.com/project/{escape(observation["project_id"])}">Open Flow project</a>{grid_link}</p><div class="previews">{images}</div></article>')
    directory = ''.join(f'<tr><td><a href="https://flow.google.com/project/{escape(project["project_id"])}">{escape(project.get("live_title") or project["title"] or project["project_id"])}</a></td><td>{escape(str(project.get("image_count")))} image / {escape(str(project.get("video_count")))} video catalog records</td></tr>' for project in projects.values())
    page = '''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Studio 404 · Reference library</title>
<style>body{margin:0;background:#191715;color:#eee8dc;font:16px/1.5 system-ui,sans-serif}main{max-width:1400px;margin:auto;padding:28px}h1{font-size:38px}a{color:#e4bc77}.notice,article{padding:20px;background:#24211e;border:1px solid #484139;border-radius:8px;margin:18px 0}p{max-width:100ch}.previews{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}img{width:100%;height:220px;object-fit:contain;background:#121212}input{box-sizing:border-box;width:100%;padding:14px;background:#292723;color:#fff;border:1px solid #9a8b73;border-radius:6px;font:inherit}table{border-collapse:collapse;width:100%;font-size:14px}td,th{text-align:left;border-bottom:1px solid #514a40;padding:12px;vertical-align:top}td{overflow-wrap:anywhere}small{color:#b0a79a}video{width:100%;max-height:650px}#results img{height:100px;width:180px}@media(max-width:650px){main{padding:12px}td{padding:7px}}</style>
<main><h1>A reference library, not an empty canvas</h1><p class="notice">13 other projects visually surveyed. Saved selected browser-displayed image renditions and an original 720p band clip. Reference use only: existing clips are not silently recycled into the new episode, and a project name is not proof of character identity or canon approval.</p>
<p>The underlying catalog contains 2,061 image records and 212 video records. Search also includes newly observed browser tiles. Not every record is a new generation, a unique image, locally available or personally reviewed.</p>
<p><a href="/recovered-assets.html">ONE NOTE recovered production assets</a> · <a href="/directed-cut-review.html">Directed-cut trials</a> · <a href="http://localhost:4750/">Spill board</a></p>
<h2>Find a reference</h2><label for="query">Search character, material, location, camera term, prompt, filename or project ID</label><input id="query" type="search" placeholder="Gruff washtub · Fuzz LCD · catwalk · patch panel · Thrum"><p id="count">Loading the local index…</p><table><thead><tr><th>Reference / project</th><th>Evidence / availability</th><th>Prompt / source</th></tr></thead><tbody id="results"></tbody></table>
<h2>Motion reference: bandmates starting concert</h2><video controls preload="metadata" src="/art/reference-survey/video/f3cfe0d7-b403-4a2c-87fb-06f253af8c01.mp4"></video><p>6.037 seconds, 1280×720, 24 fps. Eight chronological samples personally inspected. Useful ensemble scale and opening geography; camera reframes, an entering figure and floor cables change across the shot. Motion/staging reference, not an accepted final take. <a href="/out/qa/habitat-bandmates-chronological.png">Chronological review</a>.</p>
<h2>Personally surveyed project grids</h2>''' + ''.join(cards) + '''<p><small>The older Rock Royalty background project did not reach a loaded image grid within the bounded wait and is not counted as visually reviewed. The separate current Fuzz project did load. Public preview copies are displayed renditions, not claimed 4K originals or transparent cutouts.</small></p><details><summary>Known project directory — live names where observed, otherwise older catalog names</summary><p>Counts are older local catalog records, not a live remote census; None means unknown. Renamed projects can contain mixed assets.</p><table>''' + directory + '''</table></details></main>
<script>
const query=document.getElementById('query');const results=document.getElementById('results');let records=[];
const text=(tag,value)=>{const node=document.createElement(tag);node.textContent=value;return node;};
function render(){const terms=query.value.toLowerCase().trim().split(/\\s+/).filter(Boolean);const matches=records.filter(record=>terms.every(term=>record.search.includes(term)));results.replaceChildren();document.getElementById('count').textContent=`${matches.length} matching records; showing first ${Math.min(60,matches.length)}. Availability and review are separate.`;for(const record of matches.slice(0,60)){const row=document.createElement('tr');const identity=document.createElement('td');const link=text('a',record.live_title||record.catalog_title||record.project_id);link.href='https://flow.google.com/project/'+record.project_id;identity.append(link,text('p',record.kind+' · '+record.media_id));if(record.preview_url){const image=document.createElement('img');image.src=record.preview_url;image.alt='Saved reference rendition';image.loading='lazy';identity.append(image);}const status=document.createElement('td');status.append(text('p',record.review_status),text('small',record.reference_copy_exists?'Reference rendition saved':record.local_exists?'Catalog original path exists':'No verified local copy'));const source=document.createElement('td');source.append(text('p',record.prompt?record.prompt.slice(0,500):'No prompt stored; may be an imported reference or newly observed tile.'),text('small',record.reference_copy_path||record.local_path||''));row.append(identity,status,source);results.append(row);}}
fetch('/production/reference-library.json').then(response=>response.json()).then(data=>{records=data.records.map(record=>({...record,search:[record.live_title,record.catalog_title,record.prompt,record.local_path,record.project_id,record.media_id].join(' ').toLowerCase()})).sort((first,second)=>Number(Boolean(second.reference_copy_exists))-Number(Boolean(first.reference_copy_exists)));render();}).catch(()=>document.getElementById('count').textContent='Index failed to load.');query.addEventListener('input',render);
</script></html>'''
    (PUBLIC / 'reference-library.html').write_text(page)
    print(json.dumps({'surveyed_projects': data['surveyed_projects'], 'saved_renditions': len(previews),
                      'indexed_records': len(records), 'indexed_projects': len(projects)}, indent=2))


if __name__ == '__main__':
    main()
