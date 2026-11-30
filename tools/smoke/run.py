"""Smoke-test arcade games against a local checkout."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[2]
BRAWLER = ("GAME.state === 'play'", "player.runT", "w")
DRIFT = ("GAME.state === 'play' && GAME.count <= 0 && GAME.player.v > 5 && Math.abs(GAME.player.steerVis) < 0.05",
         "GAME.player.steerVis > 0.25", "ArrowLeft")
QUIZ = ("GAME.state === 'play' && !document.querySelector('#qp').hidden", *BRAWLER[1:])
GAMES = {
    "hkcity": (["#hclose", "#mWalk"], "cam.mode === 'walk'", "[cam.wx, cam.wz]", "w"),
    "zhaoyun": (["#start"], *BRAWLER),
    "agent": (["#start", "#camp .card:not(.lock)", "#storyGo"], *BRAWLER),
    "racer": (["#start"], *DRIFT),
    "racer-zh": (["#start"], *DRIFT),
    "breaker": (["#start"], "GAME.state === 'play'", "balls[0].stuck", "Space"),
    "rooftop": (["#start"], "GAME.state === 'play'", "GAME.vy > 0", "ArrowUp"),
    "towerdefense": (["#start"], "GAME.state === 'play'", "GAME.wave === 1 && GAME.money > 150", "#next"),
    "dimsum": (["#start"], "GAME.state === 'play'", "GAME.moves",
               ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft"]),
    "starbreakout": (["#start"], "state === 'play' && Math.abs(ship.position.x) < 0.05",
                     "ship.position.x > 0.25", "ArrowRight"),
    "hkrace": (["#start"], "RACE.GAME.state === 'play' && RACE.GAME.count <= 0 && RACE.player.v > 5"
               " && Math.abs(RACE.player.steerVis) < 0.05", "RACE.player.steerVis > 0.25", "ArrowLeft"),
    "zhaoyun-quiz": (["html:not(.qwait) #start"], *QUIZ),
    "en": ([".fbtn:enabled"], *BRAWLER),
    "bday": (["#demo", "#make", "#open", "html:not(.qwait) #start"], *QUIZ),
    "publisher-weather": ([".tablet:nth-of-type(2)", "html:not(.qwait) #start"], *QUIZ),
    "publisher-manners": ([".tablet:nth-of-type(3)", "html:not(.qwait) #start"], *QUIZ),
}
PUBLISHER = {"publisher-weather", "publisher-manners"}
ZHAOYUN = PUBLISHER | {"zhaoyun", "zhaoyun-quiz", "en", "bday"}
LIVE = "https://hudli123.github.io/hk-neon-arcade-/"
RACE_SOURCE = "hkrace-source"
RACE_GENERATOR = "tools/make_hkrace.py"
RACE_INPUTS = {"hkcity.html", "hkcity_cars.js", "hkcity_cars_m.js", "hkcity_late_a.js", "hkrace_src.js"}
RACE_OUTPUTS = {"hkrace.html", "hkrace_cars.js", "hkrace_cars_m.js"}


def route(game):
    return "publisher.html" if game in PUBLISHER else f"{game}.html"


def affected(paths):
    selected = set()
    for path in paths:
        if path.startswith("tools/smoke/") or path in {
            ".github/workflows/arcade-smoke.yml", "index.html",
        }:
            selected.update(GAMES)
        selected.update(game for game in GAMES if route(game) == path)
        if path.startswith(("zhaoyun_", "zy_")) or path in {
            "zhaoyun.html", "bgm_data.js", "quiz_respect.js",
        }:
            selected.update(ZHAOYUN)
        if path in {"kit_question.webp", "kit_report.webp", "img/publisher.jpg"}:
            selected.update(PUBLISHER)
        if path == "favicon.svg":
            selected.update(set(GAMES) - {"hkcity"})
        if path.startswith(("hkcity_", "indoor/", "rift_", "hero_", "tools/build_hkcity_", "tools/hkcity_")) or path in {
            "hkcity.html", "bgm_data.js", "drive_data.js", "cops.js", "tools/pack_shops.py",
            "tools/check_shop_snap.cjs", "tools/check_snap_picks.cjs",
        }:
            selected.add("hkcity")
        if path.startswith(("tiles/", "hd/")) or path in {"hdmodel.js", "hkcity_lang.js", "tools/make_hkhd.py"}:
            selected.update(("hkcity", "hkrace"))
        if path in RACE_INPUTS or path == RACE_GENERATOR:
            selected.update(("hkrace", RACE_SOURCE))
        if path in RACE_OUTPUTS:
            selected.add("hkrace")
        if path == "tools/make_cars_mobile.py":
            selected.update(("hkcity", "hkrace"))
        if path == "count.js":
            selected.update(ZHAOYUN | {"hkcity"})
        if path.startswith("img/"):
            selected.update(game for game in GAMES if Path(path).stem == game)
    return selected


def build_hkrace(build_dir):
    for path in RACE_INPUTS:
        shutil.copy2(ROOT / path, build_dir / path)
    subprocess.run(
        [sys.executable, str(ROOT / RACE_GENERATOR)], cwd=build_dir,
        check=True, capture_output=True, text=True,
    )


def changed_games(base):
    if not base or not base.strip("0"):
        return set(GAMES)
    exists = subprocess.run(
        ["git", "cat-file", "-e", f"{base}^{{commit}}"], cwd=ROOT, capture_output=True,
    )
    if exists.returncode:
        print(f"Base {base} is unavailable; checking all games.", file=sys.stderr)
        return set(GAMES)
    # Include both paths of renames, so a deleted game or required asset can't slip through.
    diff = subprocess.check_output(
        ["git", "diff", "--no-renames", "--name-only", "-z", base, "HEAD", "--"], cwd=ROOT,
    )
    return affected(diff.decode(errors="surrogateescape").split("\0"))


class CheckoutHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, build_dir, **kwargs):
        self.build_dir = build_dir
        super().__init__(*args, directory=ROOT, **kwargs)

    def translate_path(self, path):
        translated = Path(super().translate_path(path))
        if translated.is_relative_to(ROOT / "__build"):
            relative = translated.relative_to(ROOT / "__build")
            return str((self.build_dir if str(relative) in RACE_OUTPUTS else ROOT) / relative)
        return str(translated)

    def do_GET(self):
        # Some snapshots have no icon declaration and Chromium asks for this implicitly.
        if self.path == "/favicon.ico":
            self.send_response(204)
            self.end_headers()
        else:
            super().do_GET()

    def log_request(self, code="-", size="-"):
        if str(code).startswith(("4", "5")):
            super().log_request(code, size)


def check(browser, game, url, out, label):
    from playwright.sync_api import TimeoutError as BrowserTimeout

    clicks, started, value, controls = GAMES[game]
    width, height = (960, 540) if game == "hkcity" else (1280, 720)
    click_timeout = 45000 if game == "hkcity" else 20000
    ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=1)
    # Don't send analytics from CI or navigate from the publisher to the live deployment.
    ctx.route("**://gc.zgo.at/count.js", lambda r: r.fulfill(body="", content_type="application/javascript"))
    local = url.rsplit("/", 1)[0] + "/"
    ctx.route(LIVE + "**", lambda r: r.fulfill(
        status=302, headers={"Location": local + r.request.url.removeprefix(LIVE)},
    ))
    page = ctx.new_page()
    errors, http = [], []
    ctx.on("weberror", lambda e: errors.append(["uncaught", str(e.error)]))
    ctx.on("console", lambda m: errors.append(["console", m.text, m.location])
           if m.type == "error" else None)
    ctx.on("response", lambda r: http.append([r.status, r.url]) if r.status >= 400 else None)
    result = dict(game=label, url=url, load=False, start=False, input=False)
    try:
        response = page.goto(url, wait_until="domcontentloaded", timeout=45000)
        result["http"] = response.status if response else None
        for i, selector in enumerate(clicks):
            button = page.locator(selector).first
            button.wait_for(state="visible", timeout=45000 if game == "hkcity" else 15000)
            if i == 0:
                result["load"] = result["http"] == 200
            if game == "bday" and selector == "#open":
                with ctx.expect_page(timeout=15000) as demo:
                    button.click(timeout=15000)
                page = demo.value
            else:
                button.click(timeout=click_timeout)
        if urlsplit(page.url).netloc != urlsplit(url).netloc:
            raise RuntimeError(f"Game navigated off the checkout: {page.url}")
        page.wait_for_function(started, timeout=45000)
        result["start"] = True
        for control in controls if isinstance(controls, list) else [controls]:
            before = page.evaluate(value)
            if control.startswith("#"):
                page.locator(control).click(timeout=12000)
            else:
                page.keyboard.down(control)
            try:
                after = page.wait_for_function(
                    f"before => JSON.stringify({value}) !== JSON.stringify(before) && {{value: {value}}}",
                    arg=before, timeout=3500,
                ).json_value()["value"]
            except BrowserTimeout:
                after = page.evaluate(value)
            finally:
                if not control.startswith("#"):
                    page.keyboard.up(control)
            result.update(control=control, before=before, after=after)
            if before != after:
                result["input"] = True
                break
    except Exception as exc:
        result["failure"] = str(exc)
    try:
        page.screenshot(path=out / f"{label}.png", timeout=15000)
    except Exception as exc:
        result["screenshot_error"] = str(exc)
    result.update(final_url=page.url, errors=errors, failed_http=http)
    ctx.close()
    result["passed"] = all(result[k] for k in ("load", "start", "input")) and not (errors or http)
    return result


def results(browser, games, build_dir, base_url, out):
    for game in games:
        if game != RACE_SOURCE:
            path = route(game) + ("?gpureset=1" if game == "hkcity" else "")
            yield check(browser, game, base_url + path, out, game)
            continue
        try:
            build_hkrace(build_dir)
        except (OSError, subprocess.CalledProcessError) as exc:
            reason = getattr(exc, "stderr", "").strip() or str(exc)
            yield dict(game=game, load=False, start=False, input=False, passed=False,
                       failure=f"Hong Kong Street Race build failed: {reason}")
        else:
            yield check(browser, "hkrace", base_url + "__build/hkrace.html", out, game)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("games", nargs="*", metavar="GAME")
    parser.add_argument("--select", action="store_true", help="print affected games and exit")
    parser.add_argument("--base", help="base Git revision for --select")
    parser.add_argument("--out", type=Path, default=Path("smoke-results"))
    parser.add_argument("--chromium", help="override the Playwright Chromium binary for local runs")
    args = parser.parse_args()
    if args.select:
        print(" ".join(sorted(changed_games(args.base))))
        return 0
    if unknown := set(args.games) - GAMES.keys() - {RACE_SOURCE}:
        parser.error(f"unknown games: {', '.join(sorted(unknown))}")

    from playwright.sync_api import sync_playwright

    args.out.mkdir(parents=True, exist_ok=True)
    failed = False
    with TemporaryDirectory() as tmp, ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(CheckoutHandler, build_dir=Path(tmp))
    ) as server, sync_playwright() as pw:
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            browser = pw.chromium.launch(executable_path=args.chromium, args=["--enable-unsafe-swiftshader"])
            base_url = f"http://127.0.0.1:{server.server_port}/"
            for result in results(browser, args.games or GAMES, Path(tmp), base_url, args.out):
                (args.out / f"{result['game']}.json").write_text(json.dumps(result, indent=2) + "\n")
                print(json.dumps(result), flush=True)
                failed |= not result["passed"]
            browser.close()
        finally:
            server.shutdown()
            worker.join()
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
