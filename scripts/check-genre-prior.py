"""Smoke check through the running Next -> Node -> Python stack."""
import json
from urllib.request import Request, urlopen
from uuid import uuid4

BASE = 'http://127.0.0.1:3000/api/'

def post(path, body):
    request = Request(BASE + path, json.dumps(body).encode(), {'Content-Type': 'application/json'})
    with urlopen(request, timeout=30) as response:
        return json.load(response)

with urlopen(BASE + 'catalog', timeout=30) as response:
    games = {game['id']: game for game in json.load(response)['games']}
rows = []
for _ in range(4):
    profile = post('session', {})
    def action(kind, **extra):
        return post('action', dict(profile_id=profile['id'], event_id=str(uuid4()), kind=kind, **extra))
    profile = action('onboard', genres=['Головоломки'])
    first = profile['active']
    profile = action('feedback', game_id=first, interested=False)
    assert profile['genres'] == ['Головоломки']
    assert profile['active'] != first
    assert 'Головоломки' in games[profile['active']]['genres']
    rows.append({'first': games[first]['title'], 'after_dislike': games[profile['active']]['title']})
print(json.dumps({'passed': len(rows), 'rows': rows}, ensure_ascii=False, indent=2))
