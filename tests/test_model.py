import asyncio
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
import recommended
from recommended import Ranker, load_catalog, load_blocks
import ml_service
from ml_service import ProfileRequest, RankRequest, app, catalog_covers, lifespan, shorten

class ModelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.games=load_catalog(Path(__file__).resolve().parents[1]/'yandex_games_dataset.csv')
        cls.blocks=load_blocks(cls.games,'cached')

    def test_supplied_embeddings_match_catalog_without_recomputation(self):
        self.assertEqual(len(self.games),1557)
        self.assertEqual(self.blocks['description'].shape,(1557,384))
        self.assertEqual(self.blocks['title'].shape,(1557,384))
        with tempfile.TemporaryDirectory() as directory:
            with patch.object(recommended,'ROOT',Path(directory)), patch.object(recommended,'build_blocks',side_effect=AssertionError('Must not recompute')) as build:
                with self.assertRaises(ValueError):load_blocks(self.games,'cached')
                build.assert_not_called()

    def test_snapshot_reconstruction_and_shared_matrices_preserve_team_algorithm(self):
        games=self.games[:12];blocks={key:value[:12] for key,value in self.blocks.items()}
        original=Ranker(games,blocks,seed=42)
        prototype=Ranker(games,blocks,seed=1)
        for index,value in [(0,1),(3,0),(5,1),(8,0)]:original.feedback(index,value)
        restored=Ranker(games,blocks,seed=42,shared=prototype)
        restored.likes=[0,5];restored.dislikes=[3,8];restored.seen={0,3,5,8};restored.fit_weights()
        np.testing.assert_allclose(original.score_weights,restored.score_weights,atol=1e-12)
        np.testing.assert_allclose(original.scores(),restored.scores(),atol=1e-12)
        self.assertEqual([i for i,_ in original.ranking(k=5)],[i for i,_ in restored.ranking(k=5)])
        self.assertIs(restored.sim,prototype.sim)
        self.assertIsNot(restored.likes,original.likes)

    def test_every_catalog_cover_is_present_and_versioned(self):
        covers=catalog_covers(self.games)
        self.assertEqual(len(covers),len(self.games))
        for game in self.games:
            self.assertRegex(covers[str(game['id'])],rf"^/covers/{game['id']}\.jpg\?v=[a-f0-9]{{12}}$")
        self.assertEqual(catalog_covers([{'id':1,'icon_path':'../README.md'}]),{})

class ServiceTests(unittest.TestCase):
    """Проверяет ответы ML-сервиса на настоящем каталоге, без сети и HTTP-сервера."""
    @classmethod
    def setUpClass(cls):
        cls.context=lifespan(app)
        asyncio.run(cls.context.__aenter__())
        cls.games=ml_service.STATE['games']
        cls.racing=[str(g['id']) for g in cls.games if 'Гоночные игры' in g['genres']]
        cls.puzzles=[str(g['id']) for g in cls.games if 'Головоломки' in g['genres']]

    @classmethod
    def tearDownClass(cls):
        asyncio.run(cls.context.__aexit__(None,None,None))

    def profile(self,kind=RankRequest,**extra):
        answers=[(game_id,True) for game_id in self.racing[:4]]+[(game_id,False) for game_id in self.puzzles[:4]]
        return kind(catalog_version=ml_service.STATE['version'],profile_id='00000000-0000-4000-8000-000000000001',
                    feedback=[dict(game_id=i,interested=v) for i,v in answers],seen_ids=[i for i,_ in answers],**extra)

    def test_final_top_is_relevance_only_as_in_recommended(self):
        body=self.profile(diversity=False)
        result=ml_service.rank(body)['ranking']
        expected=ml_service.restore(body).ranking(k=10,diversity=False)
        self.assertEqual([item['game_id'] for item in result],[str(self.games[i]['id']) for i,_ in expected])
        self.assertTrue(all(item['components']['Разнообразие']==0 for item in result))
        for item in result:
            self.assertAlmostEqual(sum(item['components'].values()),item['score'],places=8)
        self.assertNotEqual([i['game_id'] for i in result],[i['game_id'] for i in ml_service.rank(self.profile())['ranking']])

    def test_explanation_names_only_liked_games(self):
        titles={str(g['id']):g['title'] for g in self.games}
        result=ml_service.rank(self.profile(diversity=False))['ranking']
        self.assertTrue(result[0]['similar_ids'])
        for item in result:
            self.assertLessEqual(set(item['similar_ids']),set(self.racing[:4]))
            for game_id in item['similar_ids']:self.assertIn(f'«{titles[game_id]}»',item['reason'])

    def test_taste_map_matches_live_pca(self):
        body=self.profile(ProfileRequest)
        result=ml_service.taste_map(body)
        self.assertEqual(len(result['points']),1557)
        self.assertEqual(len(result['trail']),9) # старт и восемь ответов
        r=ml_service.restore(body)
        point=ml_service.STATE['pca'].transform((r.profile_coefficients()@r.embeddings())[None,:])[0]
        np.testing.assert_allclose(result['trail'][-1],point,atol=1e-4)
        np.testing.assert_allclose(result['points'],ml_service.STATE['pca'].transform(r.embeddings()),atol=1e-4)
        self.assertAlmostEqual(sum(w['now'] for w in result['weights']),1)

    def test_descriptions_end_on_a_whole_word(self):
        self.assertEqual(shorten('Короткое описание.'),'Короткое описание.')
        for game in self.games:
            text=shorten(game['description'])
            self.assertLessEqual(len(text),181)
            if text.endswith('…'):self.assertIn(text[:-1],' '.join(game['description'].split()))

if __name__=='__main__':unittest.main()
