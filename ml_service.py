"""HTTP adapter around the team's recommended.Ranker; no user persistence here."""
from contextlib import asynccontextmanager
from pathlib import Path
import hashlib
import os
import numpy as np
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from sklearn.decomposition import PCA
from recommended import Ranker, load_catalog, load_blocks, LABELS, RATINGS

ROOT = Path(__file__).parent
STATE = {}
# Названия показываем в объяснении, только если игры действительно близки:
# это примерно 5% самых похожих пар каталога.
SIMILAR_PERCENTILE = 95

def shorten(text, limit=180):
    """Обрезает описание по границе слова, а не посреди него."""
    text = ' '.join(text.split())
    if len(text) <= limit:
        return text
    return text[:limit].rsplit(' ', 1)[0].rstrip(' ,.;:—-') + '…'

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
    # Те же фиксированные оси, что у LivePCA: PCA обучается один раз на стартовых весах.
    pca = PCA(n_components=2, svd_solver='auto', random_state=42).fit(template.embeddings())
    # Проекция каждого блока считается заранее: pca.transform(X) для любых весов
    # равно сумме sqrt(w) * проекция блока минус центр, поэтому карта строится быстро.
    edges = np.cumsum([x.shape[1] for x in template.blocks])[:-1]
    axes = np.split(pca.components_, edges, axis=1)
    projected = np.stack([x @ a.T for x, a in zip(template.blocks, axes)])
    center = pca.mean_ @ pca.components_.T
    pairs = np.triu_indices(len(games), 1)
    similar_from = float(np.percentile((template.sim @ template.prior)[pairs], SIMILAR_PERCENTILE))
    STATE.update(games=games, blocks=blocks, template=template, version=version,
                 positions={str(g['id']): i for i,g in enumerate(games)}, mode=mode,
                 covers=catalog_covers(games), pca=pca, projected=projected,
                 center=center, similar_from=similar_from)
    yield
    STATE.clear()

app = FastAPI(title="Next Game recommender", lifespan=lifespan)

class Feedback(BaseModel):
    game_id: str
    interested: bool

class ProfileRequest(BaseModel):
    catalog_version: str
    profile_id: str = Field(max_length=80)
    genres: list[str] = Field(default_factory=list, max_length=50)
    feedback: list[Feedback] = Field(default_factory=list, max_length=2000)
    seen_ids: list[str] = Field(default_factory=list, max_length=2000)

class RankRequest(ProfileRequest):
    # Во время опроса разнообразие помогает узнать вкус. Итоговый топ строится без него.
    diversity: bool = True

def new_ranker(body):
    # Один и тот же гость всегда получает одну и ту же стартовую подборку.
    seed = int.from_bytes(hashlib.sha256(body.profile_id.encode()).digest()[:4], 'little')
    return Ranker(STATE['games'], STATE['blocks'], genres=body.genres, seed=seed, shared=STATE['template'])

def restore(body, on_change=None):
    """Восстанавливает Ranker из профиля. Сам сервис данные пользователей не хранит."""
    if body.catalog_version != STATE['version']:
        raise HTTPException(409, 'Catalog version mismatch')
    positions = STATE['positions']
    valid_genres = {genre for g in STATE['games'] for genre in g['genres']}
    if not set(body.genres) <= valid_genres or not set(body.seen_ids) <= positions.keys():
        raise HTTPException(422, 'Unknown game or genre')
    ids = [f.game_id for f in body.feedback]
    if len(set(ids)) != len(ids) or not set(ids) <= positions.keys():
        raise HTTPException(422, 'Feedback must contain unique known games')
    r = new_ranker(body)
    if on_change:
        on_change(r)
    for f in body.feedback:
        index = positions[f.game_id]
        r.seen.add(index)
        (r.likes if f.interested else r.dislikes).append(index)
        if on_change:
            on_change(r)
    # fit_weights starts from its prior on every call, so only the final fit is
    # needed when reconstructing a snapshot (equivalent to sequential feedback).
    r.fit_weights()
    r.seen.update(positions[game_id] for game_id in body.seen_ids)
    return r

def explain(r, index, genres, explored):
    """Причина словами и похожие игры из колоды. Только то, что действительно повлияло."""
    games = STATE['games']
    similarity = r.sim[index, r.likes] @ r.w if r.likes else np.empty(0)
    closest = [r.likes[j] for j in np.argsort(-similarity)[:2] if similarity[j] >= STATE['similar_from']]
    matched = [genre for genre in games[index]['genres'] if genre in genres]
    if closest:
        names = ' и '.join(f"«{games[i]['title']}»" for i in closest)
        reason = f'Похожа на {names} из твоей колоды.'
    elif matched:
        reason = ('Подходит под выбранный жанр: ' if len(matched) == 1 else
                  'Подходит под выбранные жанры: ') + ', '.join(matched).lower() + '.'
    elif r.likes:
        reason = 'Ближе других непросмотренных игр к тому, что тебе понравилось.'
    elif r.dislikes:
        reason = 'Ищем дальше и стараемся не повторять то, что ты пропускаешь.'
    else:
        reason = 'Игра для знакомства. По твоему ответу поймём, что предлагать дальше.'
    if explored:
        reason += ' Заодно проверяем, понравится ли тебе что-то новое.'
    return reason, [str(games[i]['id']) for i in closest]

@app.get('/health')
def health():
    return {'ok': True, 'engine': 'team-ranker-'+STATE['mode']+'-bpr', 'catalog_version': STATE['version'], 'games': len(STATE['games'])}

@app.get('/catalog')
def catalog():
    games = []
    for g in STATE['games']:
        games.append(dict(id=str(g['id']), title=g['title'], description=shorten(g['description']),
                          genres=g['genres'], image=STATE['covers'].get(str(g['id']), ''), imageKind='icon', launchUrl=g['url'], age=g['age_restriction'], accent='violet'))
    genres = sorted({genre for g in STATE['games'] for genre in g['genres']})
    return {'catalog_version': STATE['version'], 'engine': 'team-ranker-'+STATE['mode']+'-bpr',
            'games': games, 'genres': [{'id':g,'title':g} for g in genres]}

@app.post('/rank')
def rank(body: RankRequest):
    r = restore(body)
    ranking = r.ranking(k=10, diversity=body.diversity)
    by_relevance = {index for index, _ in r.ranking(k=10, diversity=False)}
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
        diversity = r.diversity_weight() if body.diversity and nearest is not None else 0.0
        components = {key: value * (1-diversity) for key,value in contributions.items()}
        components['Разнообразие'] = diversity * (1-nearest) if nearest is not None else 0.0
        # «Новое» пишем, только если игру подняло именно разнообразие.
        reason, similar = explain(r, index, set(body.genres), bool(diversity and index not in by_relevance))
        result.append({'game_id':str(STATE['games'][index]['id']), 'score':score,
                       'components':components, 'reason':reason, 'similar_ids':similar})
        explanation_seen.add(index)
    return {'catalog_version':STATE['version'], 'ranking':result,
            'weights':dict(zip(labels,map(float,r.score_weights))), 'training_pairs':r.training_pairs}

@app.post('/map')
def taste_map(body: ProfileRequest):
    """Данные LivePCA для сайта: игры, путь профиля после каждого ответа и веса блоков."""
    trail = []
    def place(r):
        """(1557, 2): сумма проекций блоков с актуальными весами, до вычитания центра."""
        return np.tensordot(np.sqrt(r.w), STATE['projected'], axes=1)
    def project(r):
        r.fit_weights()
        trail.append(r.profile_coefficients() @ place(r) - STATE['center'])
    r = restore(body, on_change=project)
    xy = place(r) - STATE['center']
    return {'catalog_version': STATE['version'],
            'ids': [str(g['id']) for g in STATE['games']],
            'points': np.round(xy, 4).tolist(),
            'trail': np.round(np.array(trail), 4).tolist(),
            'variance': STATE['pca'].explained_variance_ratio_.tolist(),
            'weights': [{'name': LABELS.get(name, name), 'start': float(before), 'now': float(now)}
                        for name, before, now in zip(r.names, r.prior, r.w)]}
