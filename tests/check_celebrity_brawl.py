import os
import math
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = os.environ.get('BRAWL_TEST_URL', 'http://127.0.0.1:8765/zhaoyun.html')
SHOTS = os.environ.get('BRAWL_SHOTS')

def check_early_hawking(page):
    pending = []
    page.route('**/zy_rig_zhanghe.js', lambda route: pending.append(route))
    page.goto(BASE + '?duel=1&lang=en&p2=hawking')
    page.wait_for_function('window.MPROP?.hawking && !window.MRIG.zhanghe && !!window.setBossRig')
    page.locator('button[data-f="rocket"]').click(timeout=8000)
    state = '''() => DUEL.on && GAME.state === 'play' && DUEL.f2 === 'hawking' &&
        bossG.children.some(o => o.isMesh && o.visible && o.geometry.attributes.uv?.normalized) &&
        !bossG.userData.hal.visible && !window.__bossRig?.R.group.visible &&
        !(BOSS.parts.torso || []).some(o => o.visible)'''
    assert pending and page.evaluate(state), 'Hawking must start as P2 before Zhang He loads'
    pending[0].continue_()
    page.unroute('**/zy_rig_zhanghe.js')
    page.evaluate('() => window.ZY_ASSETS2')
    assert page.evaluate("window.__bossRig?.id === 'zhanghe'") and page.evaluate(state), (
        'Late Zhang He load must not cover the hover-chair')
    print('Hawking P2 starts before Zhang He loads and keeps the hover-chair after load')

def check_pulse_timing(page):
    losses = page.evaluate('''() => {
        const run = steps => {
            GAME.start();
            DUEL.two = true;
            Object.assign(player, {x: 0, z: 2, st: 'idle', musou: 100});
            Object.assign(boss, {x: 0, z: -2, cd: 5});
            hitstop = 0;
            IN.musou = 1;
            GAME.step(.01);
            const hp = boss.hp;
            for (const dt of steps) GAME.step(dt);
            return [hp - boss.hp, DUEL.state().fields];
        };
        return [run(Array(150).fill(1 / 60)), run(Array(75).fill(1 / 30)), run([1.25, 1.25])];
    }''')
    assert losses == [[55, 0], [55, 0], [55, 0]], losses
    print(f'Money Rain: five pulses at 60 fps, 30 fps, and with long steps: {losses}')

def check_pulse_dodge(page):
    result = page.evaluate('''() => {
        GAME.start();
        DUEL.two = true;
        Object.assign(player, {x: 0, z: 2, st: 'idle', musou: 100});
        Object.assign(boss, {x: 0, z: -2, cd: 5});
        hitstop = 0;
        IN.musou = 1;
        GAME.step(.01);
        for (let i = 0; i < 7; i++) GAME.step(.05);
        const hp = boss.hp;
        boss.cd = 0;
        DUEL.p2in.dodge = 1;
        GAME.step(.05);
        const during = [boss.st, hp - boss.hp];
        boss.vx = boss.vz = 0;
        for (let i = 0; i < 18; i++) GAME.step(.05);
        return [...during, hp - boss.hp];
    }''')
    assert result == [23, 0, 11], result
    print('Money Rain: P2 dodge blocks non-lethal pulses; damage resumes after immunity')

def check_p1_pulse_dodge(page):
    result = page.evaluate('''() => {
        Object.assign(DUEL, {f1: 'rocket', f2: 'financier', two: true});
        GAME.start();
        Object.assign(player, {x: 0, z: 2, inv: 0});
        Object.assign(boss, {x: 0, z: -2, cd: 0});
        hitstop = 0;
        DUEL.m2 = 100;
        DUEL.p2in.spec = 1;
        GAME.step(.01);
        const fields = DUEL.state().fields;
        for (let i = 0; i < 7; i++) GAME.step(.05);
        const hp = player.hp;
        IN.dodge = 1;
        GAME.step(.05);
        const during = [player.st, player.inv > 0, hp - player.hp];
        player.dodgeX = player.dodgeZ = 0;
        for (let i = 0; i < 8; i++) GAME.step(.05);
        return [fields, ...during, player.inv, hp - player.hp];
    }''')
    assert result == [1, 'dodge', True, 0, 0, 11], result
    print('Money Rain: P1 dodge blocks non-lethal pulses; damage resumes after immunity')

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('BRAWL_CHROME'), args=[
        '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    ])
    page = browser.new_page(viewport={'width': 1366, 'height': 768})
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    try:
        check_early_hawking(page)
        for fighter, name in [('einstein', 'E=mc²'), ('hawking', 'Black Hole'), ('financier', 'Money Rain')]:
            page.goto(BASE + '?duel=1&lang=en')
            button = page.locator(f'button[data-f="{fighter}"]')
            page.wait_for_selector('button[data-f="rocket"]')
            assert button.count() == 1, f'{fighter}: missing from fighter picker'
            page.locator('#dp2').select_option('rocket')
            button.click()
            page.wait_for_function(f'GAME.state === "play" && DUEL.f1 === "{fighter}"')
            page.wait_for_function(f'{repr(fighter)} === "hawking" ? !!window.MPROP?.hawking : !!window.MRIG?.[{repr(fighter)}]')
            page.evaluate('''() => {
                DUEL.two = true;
                player.x = 0; player.z = 1.8; player.yaw = Math.PI; player.st = 'idle'; player.musou = 100;
                boss.x = 0; boss.z = -1.8; boss.yaw = 0; boss.st = 0; boss.cd = 3;
            }''')
            page.keyboard.press('i')
            page.wait_for_function(f'document.querySelector("#banner").textContent.includes({name!r}) && DUEL.state().fields === 1')
            outcome = page.evaluate('''() => {
                paused = true; hitstop = 0;
                const before = {t: boss.t, hp: boss.hp, z: boss.z};
                for (let i = 0; i < 30; i++) GAME.step(1 / 60);
                const effect = [boss.t - before.t, before.hp - boss.hp, boss.z - before.z];
                return effect;
            }''')
            if SHOTS:
                path = Path(SHOTS) / f'brawl-{fighter}.png'
                page.evaluate('''() => {
                    for (const id of ['keys', 'dround', 'banner', 'flash']) document.getElementById(id).style.display = 'none';
                    player.yaw = 2.25;
                    syncVisuals(0, 0);
                    window.__camOverride = [4.8, 3, -2.9, 0, .95, .3];
                    stepCamera(1 / 60); __render();
                }''')
                page.screenshot(path=path)
                print(path)
            if fighter == 'einstein':
                recovery = page.evaluate('''() => {
                    for (let i = 0; i < 240; i++) GAME.step(1 / 60);
                    const time = boss.t; GAME.step(1 / 60); return [boss.t - time, DUEL.state().fields];
                }''')
                assert math.isclose(outcome[0], .25) and math.isclose(recovery[0], 1/60) and recovery[1] == 0, (outcome, recovery)
            elif fighter == 'hawking':
                assert outcome[1] > 0 and outcome[2] > 0, outcome
            else:
                assert outcome[1] > 0, outcome
            print(f'{fighter}: selectable, asset loaded, effect verified ({outcome})')
            if fighter == 'financier':
                check_pulse_timing(page)
                check_pulse_dodge(page)
                check_p1_pulse_dodge(page)
        assert not errors, errors
        print('No browser console errors')
        for width, height in [(390, 844), (844, 390), (740, 360)]:
            page.set_viewport_size({'width': width, 'height': height})
            page.goto(BASE + '?duel=1&lang=en')
            page.wait_for_selector('button[data-f="financier"]')
            assert page.locator('#pick .fbtn').evaluate_all('''buttons => buttons.every(b => {
                const r = b.getBoundingClientRect();
                return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;
            })'''), f'Fighter picker clips at {width}×{height}'
            print(f'All six roster buttons fit at {width}×{height}')
    finally:
        page.close()
