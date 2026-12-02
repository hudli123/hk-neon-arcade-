import os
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
        const run = (steps, outside = false) => {
            GAME.start();
            DUEL.two = true;
            Object.assign(player, {x: 0, z: 2, st: 'idle', musou: 100});
            Object.assign(boss, {x: 0, z: -2, cd: 5});
            hitstop = 0;
            IN.musou = 1;
            GAME.step(.01);
            const hp = boss.hp;
            if (outside) boss.x = 5;
            for (const dt of steps) GAME.step(dt);
            return [hp - boss.hp, DUEL.state().fields];
        };
        return [run(Array(180).fill(1 / 60)), run(Array(90).fill(1 / 30)), run([.7, .9, 1.4]),
            run(Array(180).fill(1 / 60), true)];
    }''')
    assert losses == [[55, 0], [55, 0], [55, 0], [0, 0]], losses
    print(f'Golden Temple: five pulses at 60 fps, 30 fps, and with long steps; no damage outside the mark: {losses}')

def check_pulse_dodge(page):
    result = page.evaluate('''() => {
        GAME.start();
        DUEL.two = true;
        Object.assign(player, {x: 0, z: 2, st: 'idle', musou: 100});
        Object.assign(boss, {x: 0, z: -2, cd: 5});
        hitstop = 0;
        IN.musou = 1;
        GAME.step(.01);
        for (let i = 0; i < 15; i++) GAME.step(.05);
        const hp = boss.hp;
        boss.cd = 0;
        DUEL.p2in.dodge = 1;
        GAME.step(.05);
        const state = boss.st;
        boss.vx = boss.vz = 0;
        GAME.step(.05);
        const during = hp - boss.hp;
        for (let i = 0; i < 16; i++) GAME.step(.05);
        return [state, during, hp - boss.hp];
    }''')
    assert result == [23, 0, 11], result
    print('Golden Temple: P2 dodge blocks non-lethal pulses; damage resumes after immunity')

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
        for (let i = 0; i < 15; i++) GAME.step(.05);
        const hp = player.hp;
        IN.dodge = 1;
        GAME.step(.05);
        const dodging = player.st === 'dodge' && player.inv > 0;
        player.dodgeX = player.dodgeZ = 0;
        GAME.step(.05);
        const during = hp - player.hp;
        for (let i = 0; i < 16; i++) GAME.step(.05);
        return [fields, dodging, during, player.inv, hp - player.hp];
    }''')
    assert result[:4] == [1, True, 0, 0] and result[4] > 0, result
    print('Golden Temple: P1 dodge blocks non-lethal pulses; damage resumes after immunity')

def check_cpu_temple(page):
    page.goto(BASE + '?duel=1&lang=en')
    page.wait_for_selector('button[data-f="financier"]')
    page.locator('#dp2').select_option('financier')
    page.locator('button[data-f="rocket"]').click()
    result = page.evaluate('''() => {
        paused = true; hitstop = 0; DUEL.two = false; DUEL.aiCd = 0;
        Object.assign(player, {x: 4, z: 0, inv: 0, st: 'idle'});
        Object.assign(boss, {x: -4, z: 0, cd: 12, st: 0});
        const hp = player.hp;
        GAME.step(1 / 60);
        const cast = DUEL.state().fields;
        for (let i = 0; i < 150; i++) GAME.step(1 / 60);
        return [cast, hp - player.hp];
    }''')
    assert result == [1, 55], result
    print(f'Golden Temple: CPU cast and damage verified: {result}')

def check_temple_visibility(page):
    page.goto(BASE + '?duel=1&lang=en')
    page.wait_for_selector('button[data-f="financier"]')
    page.locator('#dp2').select_option('rocket')
    page.locator('button[data-f="financier"]').click()
    result = page.evaluate('''() => {
        paused = true; hitstop = 0; DUEL.two = true;
        Object.assign(player, {x: 13, z: 0, st: 'idle', inv: 0, musou: 100});
        Object.assign(boss, {x: 11.1, z: 0, cd: 12, st: 0});
        const hp = boss.hp;
        IN.musou = 1; GAME.step(1 / 60);
        for (let i = 0; i < 100 && !DUEL.state().fields; i++) GAME.step(1 / 60);
        for (let i = 0; i < 60; i++) GAME.step(1 / 60);
        const g = scene.children.find(o => o.visible && o.userData.building);
        if (!g) return null;
        const {building, coins} = g.userData;
        const bx = g.position.x + building.position.x, bz = g.position.z + building.position.z;
        const clear = [player, boss].every(f => {
            const local = building.worldToLocal(new THREE.Vector3(f.x, f.y, f.z));
            return Math.abs(local.x) > 6.5 || Math.abs(local.z) > 4.4;
        });
        const renderFrom = (x, z) => {
            camera.position.set(x, 1.8, z);
            camera.lookAt(player.x, 1.2, player.z);
            __render();
            return building.visible;
        };
        const dx = player.x - bx, dz = player.z - bz;
        const fromFighters = renderFrom(player.x + dx, player.z + dz);
        const fromTemple = renderFrom(bx - dx, bz - dz);
        Object.assign(player, {x: bx, z: bz});
        const overlapping = renderFrom(bx + 16, bz);
        return [clear, fromFighters, fromTemple, overlapping, coins.visible, hp - boss.hp];
    }''')
    assert result == [True, True, False, False, True, 11], result
    print('Golden Temple: inward edge cast clears both fighters; the building hides on camera or fighter overlap, not the attack')

def check_homepage_card(browser):
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    try:
        page.goto(BASE.rsplit('/', 1)[0] + '/index.html')
        tile = page.locator('.card[data-slug="celebrity-brawl"]')
        assert tile.get_by_role('heading', name='名人亂鬥 CELEBRITY BRAWL').is_visible()
        assert tile.locator('img').evaluate('(img) => img.complete && img.naturalWidth > 0')
        assert page.locator('.card[data-slug="zhaoyun"]').get_attribute('href') == 'zhaoyun.html'
        if SHOTS:
            tile.evaluate('(tile) => tile.scrollIntoView({block: "center"})')
            page.screenshot(path=Path(SHOTS) / 'main-homepage-390x844.png')
        tile.click()
        page.wait_for_selector('button[data-f="einstein"]')
        assert page.locator('#pick .fbtn').count() == 6
        print('Homepage: Celebrity Brawl card opens the six-fighter picker; Dragon Spear link is unchanged')
    finally:
        page.close()

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('BRAWL_CHROME'), args=[
        '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    ])
    check_homepage_card(browser)
    page = browser.new_page(viewport={'width': 1366, 'height': 768})
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    try:
        check_early_hawking(page)
        for fighter, name in [('einstein', 'E=mc²'), ('hawking', 'Black Hole'), ('financier', 'Golden Temple')]:
            page.goto(BASE + '?duel=1&lang=en')
            button = page.locator(f'button[data-f="{fighter}"]')
            page.wait_for_selector('button[data-f="rocket"]')
            assert button.count() == 1, f'{fighter}: missing from fighter picker'
            page.locator('#dp2').select_option('rocket')
            button.click()
            page.wait_for_function(f'GAME.state === "play" && DUEL.f1 === "{fighter}"')
            page.wait_for_function(f'{repr(fighter)} === "hawking" ? !!window.MPROP?.hawking : !!window.MRIG?.[{repr(fighter)}]')
            page.evaluate('''() => {
                paused = true;
                hitstop = 0;
                DUEL.two = true;
                player.x = 0; player.z = 1.8; player.yaw = Math.PI; player.st = 'idle'; player.musou = 100;
                boss.x = 0; boss.z = -1.8; boss.yaw = 0; boss.st = 0; boss.cd = 3;
                if (DUEL.f1 === 'hawking') boss.z = -7;
                if (DUEL.f1 === 'financier') {
                    Object.assign(player, {x: 2, z: 0, yaw: -Math.PI / 2});
                    Object.assign(boss, {x: -6, z: 0});
                }
            }''')
            page.keyboard.press('i')
            page.evaluate('() => GAME.step(.01)')
            page.wait_for_function(f'document.querySelector("#banner").textContent.includes({name!r}) && DUEL.state().fields === 1')
            outcome = page.evaluate('''() => {
                paused = true; hitstop = 0;
                const before = {hp: boss.hp, z: boss.z, pz: player.z};
                for (let i = 0; i < (DUEL.f1 === 'einstein' ? 9 : DUEL.f1 === 'financier' ? 76 : 30); i++) GAME.step(1 / 60);
                const effect = [player.z - before.pz, before.hp - boss.hp, boss.z - before.z];
                return effect;
            }''')
            if SHOTS:
                path = Path(SHOTS) / ('main-golden-temple.png' if fighter == 'financier' else f'brawl-{fighter}.png')
                page.evaluate('''() => {
                    for (const id of ['keys', 'dround', 'banner', 'flash']) document.getElementById(id).style.display = 'none';
                    player.yaw = 2.25;
                    syncVisuals(0, 0);
                    window.__camOverride = DUEL.f1 === 'financier' ? [-15, 8.4, 15, 1, 3.3, 0] : [4.8, 3, -2.9, 0, .95, .3];
                    stepCamera(1 / 60); __render();
                }''')
                page.screenshot(path=path)
                print(path)
            if fighter == 'einstein':
                recovery = page.evaluate('''() => {
                    const hp = boss.hp;
                    for (let i = 0; i < 40; i++) GAME.step(1 / 60);
                    return [hp - boss.hp, DUEL.state().fields];
                }''')
                assert outcome[0] < -5 and outcome[1] == 15 and recovery == [45, 0], (outcome, recovery)
            elif fighter == 'hawking':
                assert outcome[1] > 0 and outcome[2] > 0, outcome
            else:
                assert outcome[1] == 22, outcome
            print(f'{fighter}: selectable, asset loaded, effect verified ({outcome})')
            if fighter == 'financier':
                check_pulse_timing(page)
                check_pulse_dodge(page)
                check_p1_pulse_dodge(page)
        check_cpu_temple(page)
        check_temple_visibility(page)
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
