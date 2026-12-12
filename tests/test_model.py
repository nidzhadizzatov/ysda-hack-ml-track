import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
import recommended
from recommended import Ranker, load_catalog, load_blocks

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

if __name__=='__main__':unittest.main()
