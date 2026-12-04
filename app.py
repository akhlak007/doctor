import argparse
import hashlib
import hmac
import json
import os
import secrets
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from booking import Booking, DHAKA
from dialogue import interpret

BASE_DIR = Path(__file__).parent
STATIC = BASE_DIR / 'static'
TTS_CACHE = BASE_DIR / 'tts_cache'
DEFAULT_VOICE_ID = 'OHhJ32z5ulznaiTfV1cI'
DEFAULT_MODEL_ID = 'eleven_v3'
ASSETS = {
    '/': ('index.html', 'text/html; charset=utf-8'),
    '/app.css': ('app.css', 'text/css; charset=utf-8'),
    '/app.js': ('app.js', 'text/javascript; charset=utf-8'),
    '/icon-192.png': ('icon-192.png', 'image/png'),
    '/icon-512.png': ('icon-512.png', 'image/png'),
    '/doctor-pranab.jpg': ('doctor-pranab.jpg', 'image/jpeg'),
    '/manifest.webmanifest': ('manifest.webmanifest', 'application/manifest+json'),
    '/voice-turns.js': ('voice-turns.js', 'text/javascript; charset=utf-8'),
}
VOICE_FILES = frozenset(path.name for path in (STATIC / 'voice').glob('*.mp3'))
ACTIONS = frozenset({
    'name', 'age', 'address', 'yes', 'no', 'correct', 'repeat', 'repeat_time',
    'repeat_serial', 'reschedule', 'silence', 'unclear', 'hangup',
})


def _load_env(path=BASE_DIR / '.env'):
    if not path.is_file():
        return
    for raw in path.read_text(encoding='utf-8').splitlines():
        line = raw.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        key, value = line.split('=', 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


def synthesize_tts(text, cache_dir=TTS_CACHE):
    if not isinstance(text, str) or not text.strip() or len(text) > 500:
        raise ValueError('অডিও টেক্সটটি ঠিক নেই।')
    voice_id = os.environ.get('ELEVENLABS_VOICE_ID') or DEFAULT_VOICE_ID
    model_id = os.environ.get('ELEVENLABS_MODEL_ID') or DEFAULT_MODEL_ID
    digest = hashlib.sha256(f'{voice_id}:{model_id}:{text}'.encode('utf-8')).hexdigest()
    cached = cache_dir / f'{digest}.mp3'
    if cached.is_file():
        return cached.read_bytes()
    api_key = os.environ.get('ELEVENLABS_API_KEY', '').strip()
    if not api_key:
        return None
    req = Request(
        f'https://api.elevenlabs.io/v1/text-to-speech/{voice_id}',
        data=json.dumps({'text': text, 'model_id': model_id}).encode('utf-8'),
        headers={
            'xi-api-key': api_key,
            'Content-Type': 'application/json',
            'Accept': 'audio/mpeg',
        },
        method='POST',
    )
    with urlopen(req, timeout=20) as response:
        audio = response.read()
    cache_dir.mkdir(parents=True, exist_ok=True)
    cached.write_bytes(audio)
    return audio


def make_handler(booking, doctor_key, voice_key, demo=False, doctor_destination=None, tts_cache=TTS_CACHE):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, _format, *_args):
            # Keep request metadata and caller details out of local logs.
            return

        def reply(self, status, contents, mime='application/json; charset=utf-8'):
            data = contents if isinstance(contents, bytes) else json.dumps(
                contents, ensure_ascii=False
            ).encode()
            self.send_response(status)
            self.send_header('Content-Type', mime)
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('X-Frame-Options', 'DENY')
            self.send_header('Referrer-Policy', 'no-referrer')
            self.end_headers()
            self.wfile.write(data)

        def body(self):
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 <= length <= 8192:
                raise ValueError('অনুরোধটি বেশি বড়।')
            payload = json.loads(self.rfile.read(length)) if length else {}
            if not isinstance(payload, dict):
                raise ValueError('অনুরোধের তথ্য ঠিক নেই।')
            return payload

        def authorized(self, token):
            actual = self.headers.get('Authorization', '').encode()
            return bool(token) and hmac.compare_digest(actual, f'Bearer {token}'.encode())

        def do_GET(self):
            self.dispatch()

        def do_POST(self):
            self.dispatch()

        def dispatch(self):
            path = urlsplit(self.path).path
            if self.command == 'GET' and path in ASSETS:
                file, mime = ASSETS[path]
                return self.reply(200, (STATIC / file).read_bytes(), mime)
            if self.command == 'GET' and path.startswith('/voice/'):
                name = path.removeprefix('/voice/')
                if name in VOICE_FILES:
                    return self.reply(200, (STATIC / 'voice' / name).read_bytes(), 'audio/mpeg')
            if self.command == 'GET' and path == '/api/config':
                return self.reply(200, {'demo': demo})
            if path not in ('/api/doctor', '/api/demo/start', '/api/demo/turn', '/api/demo/tts',
                            '/api/voice/start', '/api/voice/turn'):
                return self.reply(404, {'error': 'পাতাটি পাওয়া যায়নি।'})
            is_demo = path.startswith('/api/demo/')
            token = voice_key if path.startswith('/api/voice/') else doctor_key
            if (is_demo and not demo) or not self.authorized(token):
                return self.reply(401, {'error': 'অ্যাক্সেস কোডটি দেখুন।'})
            if self.command != 'POST' and path != '/api/doctor':
                return self.reply(405, {'error': 'POST প্রয়োজন।'})
            if path == '/api/demo/tts':
                try:
                    payload = self.body()
                    audio = synthesize_tts(payload.get('text'), cache_dir=tts_cache)
                    if audio is None:
                        return self.reply(503, {'error': 'TTS key not configured.'})
                    return self.reply(200, audio, 'audio/mpeg')
                except ValueError as exc:
                    return self.reply(400, {'error': str(exc)})
                except (HTTPError, URLError, TimeoutError, OSError):
                    return self.reply(502, {'error': 'TTS service unavailable.'})
            try:
                payload = self.body() if self.command == 'POST' else {}
                now = datetime.now(timezone.utc)
                if demo and token == doctor_key and payload.get('demo_time'):
                    now = datetime.fromisoformat(payload['demo_time'])
                    if now.tzinfo is None:
                        now = now.replace(tzinfo=DHAKA)
                if path == '/api/doctor':
                    result = booking.dashboard(now, payload.get('change'))
                elif path.endswith('/start'):
                    result = booking.start(now, payload.get('phone'))
                else:
                    action, value = payload.get('action'), payload.get('value')
                    call_id = payload.get('call_id')
                    if is_demo and action != 'hangup':
                        speech = payload.get('text', '')
                        if not isinstance(speech, str) or len(speech) > 250:
                            raise ValueError('কথাটা আরেকবার বলবেন?')
                        result = booking.turn(now, call_id, None, speech, interpreter=interpret)
                    else:
                        if action not in ACTIONS:
                            raise ValueError('কথার উদ্দেশ্যটি বোঝা যায়নি।')
                        result = booking.turn(now, call_id, action, value)
                if path.startswith('/api/voice/') and result.get('route') == 'doctor':
                    result['destination'] = doctor_destination
                return self.reply(200, result)
            except (ValueError, KeyError, AttributeError, TypeError, OverflowError) as exc:
                message = str(exc) if isinstance(exc, ValueError) else 'অনুরোধের তথ্য ঠিক নেই।'
                return self.reply(400, {'error': message})

    return Handler


def main():
    _load_env()
    parser = argparse.ArgumentParser()
    parser.add_argument('--demo', action='store_true')
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8000)
    parser.add_argument('--db')
    args = parser.parse_args()
    doctor_key = os.environ.get('CHAMBER_DOCTOR_KEY')
    voice_key = os.environ.get('CHAMBER_VOICE_KEY')
    destination = os.environ.get('CHAMBER_DOCTOR_DESTINATION')
    if args.demo:
        if args.host != '127.0.0.1':
            parser.error('The simulator runs on loopback only.')
        doctor_key = doctor_key or secrets.token_urlsafe(12)
        voice_key = None
    elif (not doctor_key or not voice_key or not destination or doctor_key == voice_key
            or min(len(doctor_key), len(voice_key)) < 24):
        parser.error('Set separate long doctor/voice keys and the doctor routing destination.')
    db = args.db or ('demo.sqlite3' if args.demo else 'chamber.sqlite3')
    handler = make_handler(Booking(db), doctor_key, voice_key, args.demo, destination)
    with ThreadingHTTPServer((args.host, args.port), handler) as server:
        print(f'Open http://{args.host}:{args.port}', flush=True)
        if args.demo:
            print(f'Doctor access code: {doctor_key}', flush=True)
        server.serve_forever()


if __name__ == '__main__':
    main()
