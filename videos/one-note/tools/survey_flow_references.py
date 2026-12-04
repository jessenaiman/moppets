import base64
import json
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
FOLDER = ROOT / 'analysis/flow-reference-survey'
PREVIEWS = ROOT / 'public/art/reference-survey'
SESSION = 'flow-reference-survey-60420ababb6d'
PROJECTS = [
    ('remi-hype', '742f3db5-691c-4dd8-91d6-ee030f36d67f', 6),
    ('band-magic', '3102c6e1-22d8-49b0-abdf-6496f5819190', 4),
    ('fuzz-rock-royalty', 'a16c9456-67b1-41f8-a995-79f4918d6737', 4),
    ('musical-props', '56df6040-0746-4097-9b63-7631c13d713d', 3),
    ('thrum', '9636fbf9-26dc-4de3-b621-67668d40650c', 3),
    ('splice', '718eb3ce-38ce-49e2-b518-c1e26001ff96', 2),
    ('deck', '2b950684-1635-4aac-921f-3238631b2d66', 2),
    ('tally', '4a354bf5-6db1-4b4c-8fe6-c4022844354e', 2),
    ('clank', '1a6c4b90-11cd-4576-9a28-5cb787852a4a', 2),
    ('tabby', '97d08bc1-fb6e-4d11-a4cf-d714730ac62b', 2),
    ('living-habitat', '2c61d8a3-ca88-46f1-a3a2-f2939e5e098f', 4),
    ('rock-backgrounds', '98a47301-34f2-471a-9ece-5118920ab3cb', 4),
    ('booth-angle', '6e3343d9-3e5d-42d8-8f16-488faf030180', 2),
    ('lit-stage', '1e98821d-1381-4056-8b92-7d41f8b132ad', 2),
]


def browser(*arguments, script=None, timeout=55):
    result = subprocess.run(['agent-browser', '--session', SESSION, '--json', *arguments],
                            input=script, capture_output=True, text=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError(result.stderr.strip() or result.stdout[:300])
    document = json.loads(result.stdout)
    if not document.get('success'):
        raise RuntimeError(str(document.get('error')))
    return document


def observe():
    return browser('eval', '--stdin', script='''
({title:document.querySelector('[role="heading"][aria-level="1"]')?.innerText,url:location.href,
images:Array.from(document.querySelectorAll('img[data-media-id]')).map(image=>({
 media_id:image.getAttribute('data-media-id'),alt:image.alt,width:image.naturalWidth,
 height:image.naturalHeight,loaded:image.complete&&image.naturalWidth>0,
 src:image.currentSrc||image.src})),
videos:Array.from(document.querySelectorAll('video')).map(video=>({
 width:video.videoWidth,height:video.videoHeight,duration:Number.isFinite(video.duration)?video.duration:null,
 src:video.currentSrc||video.src})),
containers:Array.from(document.querySelectorAll('*')).filter(element=>
 element.scrollHeight>element.clientHeight+100&&/auto|scroll/.test(getComputedStyle(element).overflowY))
 .map(element=>({tag:element.tagName,id:element.id,classes:element.className,
 height:element.clientHeight,total:element.scrollHeight,top:element.scrollTop}))});
''')['data']['result']


def save_previews(observation, label, count):
    saved = []
    for image in [image for image in observation['images'] if image['loaded']][:count]:
        media_id = image['media_id']
        script = '''(async()=>{
const image=Array.from(document.querySelectorAll('img[data-media-id]'))
 .find(image=>image.getAttribute('data-media-id')===MEDIA_ID);
if(!image)throw new Error('Observed tile is no longer present');
const response=await fetch(image.currentSrc||image.src);
if(!response.ok)throw new Error('Rendition fetch failed: '+response.status);
const blob=await response.blob();
const data=await new Promise((resolve,reject)=>{const reader=new FileReader();
 reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});
return {data,type:blob.type,bytes:blob.size};
})()'''.replace('MEDIA_ID', json.dumps(media_id))
        result = browser('eval', '--stdin', script=script)['data']['result']
        extension = {'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp'}.get(result['type'])
        if not extension:
            raise RuntimeError('Unexpected image rendition type: ' + result['type'])
        destination = PREVIEWS / f'{label}-{media_id}{extension}'
        payload = base64.b64decode(result['data'].split(',', 1)[1])
        if len(payload) != result['bytes']:
            raise RuntimeError('Rendition byte count differs')
        destination.write_bytes(payload)
        saved.append({**image, 'local_path': str(destination),
                      'url': '/art/reference-survey/' + destination.name,
                      'rendition': 'Browser-displayed image; not a verified original or upscale'})
    return saved


def main():
    FOLDER.mkdir(parents=True, exist_ok=True)
    PREVIEWS.mkdir(parents=True, exist_ok=True)
    results = []
    for label, project_id, count in PROJECTS:
        receipt = FOLDER / f'{label}.json'
        if '--refresh' not in sys.argv and receipt.exists() and not json.loads(receipt.read_text()).get('error'):
            results.append(json.loads(receipt.read_text()))
            print('Already surveyed:', label, flush=True)
            continue
        record = {'label': label, 'project_id': project_id}
        try:
            browser('open', 'https://flow.google.com/project/' + project_id)
            browser('wait', '--fn', "Boolean(document.querySelector('[role=heading][aria-level=\"1\"]'))&&Array.from(document.querySelectorAll('img[data-media-id]')).some(image=>image.complete&&image.naturalWidth>0)", '--timeout', '20000')
            try:
                browser('wait', '--fn', "(()=>{const images=Array.from(document.querySelectorAll('img[data-media-id]')).filter(image=>{const box=image.getBoundingClientRect();return box.bottom>70&&box.top<innerHeight&&box.right>0&&box.left<innerWidth;});return images.length>0&&images.every(image=>image.complete&&image.naturalWidth>0);})()", '--timeout', '15000')
            except RuntimeError:
                record['loading_warning'] = 'Some visible tiles did not finish loading within 15 seconds; do not treat placeholders as reviewed artwork.'
            record.update(observe())
            screenshot = ROOT / 'out/qa' / f'flow-reference-{label}.png'
            browser('screenshot', str(screenshot))
            record['screenshot'] = '/out/qa/' + screenshot.name
            snapshot = browser('snapshot', '-i')
            (FOLDER / f'{label}-snapshot.json').write_text(json.dumps(snapshot, indent=2) + '\n')
            record['previews'] = save_previews(record, label, count)
            record['review_status'] = 'Captured for personal visual survey; not yet an approval'
            print(label, record['title'], 'DOM images', len(record['images']), 'previews', len(record['previews']), flush=True)
        except (RuntimeError, subprocess.TimeoutExpired) as error:
            record['error'] = str(error)[:500]
            print('Survey incomplete:', label, record['error'], flush=True)
        receipt.write_text(json.dumps(record, indent=2) + '\n')
        results.append(record)
        (FOLDER / 'survey.json').write_text(json.dumps(results, indent=2) + '\n')


if __name__ == '__main__':
    main()
