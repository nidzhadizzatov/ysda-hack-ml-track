"""HTTP adapter around the team's recommended.Ranker; no user persistence here."""
from contextlib import asynccontextmanager
from pathlib import Path
import hashlib
import os
import numpy as np
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from recommended import Ranker, load_catalog, load_blocks, LABELS, RATINGS

ROOT = Path(__file__).parent
STATE = {}

def catalog_covers(games):
    root = (ROOT / 'yandex_games_images').resolve()
    covers = {}
    for game in games:
        path = (ROOT / game.get('icon_path', '')).resolve()
        if path.parent != root or path.name != f"{game['id']}.jpg" or not path.is_file():
            continue
        version = hashlib.sha256(path.read_bytes()).hexdigest()[:12]
        covers[str(game['id'])] = f"/covers/{path.name}?v={version}"
    return covers

@asynccontextmanager
async def lifespan(app):
    path = ROOT / "yandex_games_dataset.csv"
    games = load_catalog(path)
    # Production uses the supplied cache, never an implicit model download/retrain.
    mode = os.environ.get('ML_FEATURE_MODE', 'cached')
    if mode not in ('cached','tfidf'):
        raise ValueError('ML_FEATURE_MODE must be cached or explicit diagnostic tfidf')
    blocks = load_blocks(games, mode)
    template = Ranker(games, blocks, seed=0)
    version = hashlib.sha256(path.read_bytes()).hexdigest()[:16]
    STATE.update(games=games, blocks=blocks, template=template, version=version,
                 positions={str(g['id']): i for i,g in enumerate(games)}, mode=mode,
                 covers=catalog_covers(games))
    yield
    STATE.clear()

app = FastAPI(title="Next Game recommender", lifespan=lifespan)

class Feedback(BaseModel):
    game_id: str
    interested: bool

class RankRequest(BaseModel):
    catalog_version: str
    profile_id: str = Field(max_length=80)
    genres: list[str] = Field(default_factory=list, max_length=50)
    feedback: list[Feedback] = Field(default_factory=list, max_length=2000)
    seen_ids: list[str] = Field(default_factory=list, max_length=2000)

@app.get('/health')
def health():
    return {'ok': True, 'engine': 'team-ranker-'+STATE['mode']+'-bpr', 'catalog_version': STATE['version'], 'games': len(STATE['games'])}

@app.get('/catalog')
def catalog():
    games = []
    for g in STATE['games']:
        games.append(dict(id=str(g['id']), title=g['title'], description=g['description'][:180],
                          genres=g['genres'], image=STATE['covers'].get(str(g['id']), ''), imageKind='icon', launchUrl=g['url'], age=g['age_restriction'], accent='violet'))
    genres = sorted({genre for g in STATE['games'] for genre in g['genres']})
    return {'catalog_version': STATE['version'], 'engine': 'team-ranker-'+STATE['mode']+'-bpr',
            'games': games, 'genres': [{'id':g,'title':g} for g in genres]}

@app.post('/rank')
def rank(body: RankRequest):
    if body.catalog_version != STATE['version']:
        raise HTTPException(409, 'Catalog version mismatch')
    positions = STATE['positions']
    valid_genres = {genre for g in STATE['games'] for genre in g['genres']}
    if not set(body.genres) <= valid_genres or not set(body.seen_ids) <= positions.keys():
        raise HTTPException(422, 'Unknown game or genre')
    ids = [f.game_id for f in body.feedback]
    if len(set(ids)) != len(ids) or not set(ids) <= positions.keys():
        raise HTTPException(422, 'Feedback must contain unique known games')
    seed = int.from_bytes(hashlib.sha256(body.profile_id.encode()).digest()[:4], 'little')
    r = Ranker(STATE['games'], STATE['blocks'], genres=body.genres, seed=seed, shared=STATE['template'])
    # fit_weights starts from its prior on every call, so only the final fit is
    # needed when reconstructing a snapshot (equivalent to sequential feedback).
    for f in body.feedback:
        index = positions[f.game_id]
        r.seen.add(index)
        (r.likes if f.interested else r.dislikes).append(index)
    r.fit_weights()
    r.seen.update(positions[game_id] for game_id in body.seen_ids)
    ranking = r.ranking(k=10)
    features = r.features()
    labels = [LABELS.get(n,n) for n in r.names] + r.rating_names
    result = []
    explanation_seen = set(r.seen)
    for index, score in ranking:
        content = features[index] * r.score_weights[:len(r.names)]
        quality = r.quality[index] * r.score_weights[len(r.names):]
        contributions = dict(zip(labels, map(float, np.r_[content, quality])))
        nearest = None
        if explanation_seen:
            denom = np.sqrt(np.maximum(np.einsum('iij,j->i',r.sim,r.w),1e-12))
            similarities = (r.sim[index] @ r.w) / (denom * denom[index])
            nearest = float(np.clip(similarities[list(explanation_seen)],-1,1).max())
        diversity = r.diversity_weight() if nearest is not None else 0.0
        components = {key: value * (1-diversity) for key,value in contributions.items()}
        components['Разнообразие'] = diversity * (1-nearest) if nearest is not None else 0.0
        # First recommendation uses actual profile/prior and quality; no made-up percentages.
        strong = sorted(contributions, key=lambda key: contributions[key], reverse=True)[:2]
        reason = ('Учитываем твои ответы: ' if body.feedback else 'Стартовая подборка: ') + ', '.join(strong).lower() + '.'
        if diversity:
            reason += ' Добавили разнообразие относительно уже показанных игр.'
        result.append({'game_id':str(STATE['games'][index]['id']), 'score':score,
                       'components':components, 'reason':reason})
        explanation_seen.add(index)
    return {'catalog_version':STATE['version'], 'ranking':result,
            'weights':dict(zip(labels,map(float,r.score_weights))), 'training_pairs':r.training_pairs}
