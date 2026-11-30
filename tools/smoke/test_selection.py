import unittest

from run import GAMES, ROOT, affected, route


class SelectionTest(unittest.TestCase):
    def test_arcade_pages_have_probes(self):
        pages = {p.name for p in ROOT.glob("*.html")}
        non_games = {"editor.html", "hkhd.html", "index.html"}
        self.assertEqual(pages - non_games - {route(game) for game in GAMES}, set())

    def test_unrelated_changes(self):
        self.assertEqual(affected(["README.md", "docs/notes.md"]), set())

    def test_runner_and_workflow_changes(self):
        for path in ("tools/smoke/run.py", ".github/workflows/arcade-smoke.yml"):
            self.assertEqual(affected([path]), set(GAMES))

    def test_direct_game_changes(self):
        self.assertEqual(affected(["breaker.html", "dimsum.html"]), {"breaker", "dimsum"})

    def test_shared_inputs(self):
        self.assertEqual(affected(["tiles/example.bin.gz"]), {"hkcity", "hkrace"})
        self.assertEqual(affected(["tools/make_hkrace.py"]), {"hkrace"})
        self.assertEqual(affected(["publisher.html"]), {"publisher-weather", "publisher-manners"})
        self.assertTrue({"zhaoyun", "bday", "en", "zhaoyun-quiz"}.issubset(affected(["zhaoyun.html"])))
