import json
import re
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'


class ReviewHandler(SimpleHTTPRequestHandler):
    range_remaining = None

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC), **kwargs)

    def do_GET(self):
        if urlsplit(self.path).path == '/api/episode-script':
            data = (ROOT / 'EPISODE-SCRIPT.md').read_bytes()
            self.send_response(200)
            self.send_header('Content-Type', 'text/plain; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if urlsplit(self.path).path == '/api/cast':
            source = (ROOT / 'src/ensemble.ts').read_text()
            layout = [{'name': match[0], 'atlas': match[1], 'cell': int(match[2])} for match in re.findall(r"name: '([^']+)'.*?atlas: '([^']+)'.*?cell: (\d+)", source)]
            review = json.loads((PUBLIC / 'production/cast-review.json').read_text())
            data = json.dumps({'layout': layout, 'review': review}).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        super().do_GET()

    def translate_path(self, path):
        route = unquote(urlsplit(path).path)
        if route.startswith('/out/'):
            output = (ROOT / route.lstrip('/')).resolve()
            if output.is_relative_to((ROOT / 'out').resolve()):
                return str(output)
            return str(PUBLIC / '__not_found__')
        return super().translate_path(path)

    def send_head(self):
        self.range_remaining = None
        requested = self.headers.get('Range')
        path = Path(self.translate_path(self.path))
        if not requested or not path.is_file():
            return super().send_head()
        size = path.stat().st_size
        match = re.fullmatch(r'bytes=(\d*)-(\d*)', requested)
        if match is None or not any(match.groups()):
            self.send_error(400, 'Unsupported byte range')
            return None
        first, last = match.groups()
        start = int(first) if first else max(0, size - int(last))
        end = min(int(last), size - 1) if first and last else size - 1
        if start >= size or end < start:
            self.send_response(416)
            self.send_header('Content-Range', f'bytes */{size}')
            self.send_header('Content-Length', '0')
            self.end_headers()
            return None
        source = path.open('rb')
        source.seek(start)
        self.range_remaining = end - start + 1
        self.send_response(206)
        self.send_header('Content-Type', self.guess_type(str(path)))
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.send_header('Content-Length', str(self.range_remaining))
        self.end_headers()
        return source

    def copyfile(self, source, outputfile):
        if self.range_remaining is None:
            return super().copyfile(source, outputfile)
        while self.range_remaining:
            chunk = source.read(min(65536, self.range_remaining))
            if not chunk:
                break
            outputfile.write(chunk)
            self.range_remaining -= len(chunk)


if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', 5329), ReviewHandler)
    print('Read-only production review: http://localhost:5329/cast-review.html', flush=True)
    server.serve_forever()
