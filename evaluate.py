"""Leakage-free synthetic relevance evaluation; not a claim about real players."""
from pathlib import Path
import json
import numpy as np
from recommended import Ranker, load_catalog, load_blocks

def evaluate():
    root=Path(__file__).parent
    games=load_catalog(root/'games_features.json')
    spec=json.loads((root/'test_users.json').read_text(encoding='utf-8'))
    train=set(spec['train_ids']); heldout=set(spec['eval_ids'])
    assert train.isdisjoint(heldout), 'Train/evaluation overlap'
    ids={g['id']:i for i,g in enumerate(games)}
    assert train|heldout <= ids.keys()
    blocks=load_blocks(games,'tfidf')
    template=Ranker(games,blocks,seed=42)
    order=np.random.default_rng(42).permutation(sorted(train)).tolist()
    candidates=sorted(heldout)
    rows=[]
    for user in spec['users']:
        positive_train=set(user['relevant_train_ids'])
        positive_test=set(user['relevant_eval_ids'])
        assert positive_train<=train and positive_test<=heldout
        ranker=Ranker(games,blocks,genres=user['selected_genres'],seed=42,shared=template)
        for step in range(25):
            if step in (0,4,8,12,24):
                # Offline relevance metric: no exploration, candidates are held-out only.
                scores=ranker.scores()
                top=sorted(candidates,key=lambda game_id:(-scores[ids[game_id]],game_id))[:5]
                precision=sum(game_id in positive_test for game_id in top)/5
                baseline=sum(game_id in positive_test for game_id in candidates[:5])/5
                assert not {games[i]['id'] for i in ranker.seen}&heldout
                rows.append(dict(user_id=user['user_id'],group=user['group'],responses=step,
                                 precision_at_5=precision,baseline_at_5=baseline,recommended_ids=top))
            if step<24:
                game_id=order[step]
                ranker.feedback(ids[game_id],int(game_id in positive_train))
    means=[dict(responses=step,precision_at_5=float(np.mean([r['precision_at_5'] for r in rows if r['responses']==step])),baseline_at_5=float(np.mean([r['baseline_at_5'] for r in rows if r['responses']==step]))) for step in (0,4,8,12,24)]
    result=dict(synthetic=True,feature_mode='tfidf',seed=42,k=5,baseline='fixed ascending game ID; no feedback',
                serving_exploration=False,train_ids=sorted(train),eval_ids=candidates,means=means,profiles=rows)
    (root/'evaluation-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(means,ensure_ascii=False,indent=2))
    return result

if __name__=='__main__':evaluate()
