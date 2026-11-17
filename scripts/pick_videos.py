"""Pick a YouTube tutorial per exercise (top search result, 40 s-15 min, no Shorts).
usage: python3 scripts/pick_videos.py need.json vids.json   (need.json = [[id, name], ...])
Then copy {id: 'ytId|channel'} into app/src/lib/videos-auto.ts. Results are not hand-verified."""
import json, subprocess, os, sys
NEED = sys.argv[1] if len(sys.argv) > 1 else 'need.json'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'vids.json'
YTDLP = os.environ.get('YTDLP', os.path.expanduser('~/.local/bin/yt-dlp'))
need = json.load(open(NEED)); out = json.load(open(OUT)) if os.path.exists(OUT) else {}
for id_, name in need:
    if id_ in out: continue
    q = f"ytsearch5:how to do {name} exercise proper form"
    pick = None
    try:
        r = subprocess.run([YTDLP, '--flat-playlist', '--print', '%(id)s\t%(channel)s\t%(duration)s\t%(title)s', q], capture_output=True, text=True, timeout=60)
        for line in r.stdout.strip().split('\n'):
            p = line.split('\t')
            if len(p) < 4: continue
            try: d = float(p[2])
            except ValueError: d = 0
            if 40 <= d <= 900 and '#shorts' not in p[3].lower(): pick = p; break
    except Exception: pass
    out[id_] = {'id': pick[0], 'channel': pick[1], 'title': pick[3], 'dur': pick[2]} if pick else None
    json.dump(out, open(OUT, 'w'), indent=0)
print('done', sum(1 for v in out.values() if v), len(out))
