// === 0. БЕЗОПАСНЫЙ ИМПОРТ КЛАССОВ ДЛЯ RHINO ===
const BuildPlan = Packages.mindustry.entities.units.BuildPlan;
const Drill = Packages.mindustry.world.blocks.production.Drill;
const GenericCrafter = Packages.mindustry.world.blocks.production.GenericCrafter;
const Conveyor = Packages.mindustry.world.blocks.distribution.Conveyor;
const ItemBridge = Packages.mindustry.world.blocks.distribution.ItemBridge;
const PowerNode = Packages.mindustry.world.blocks.power.PowerNode;
const PowerGenerator = Packages.mindustry.world.blocks.power.PowerGenerator;
const Battery = Packages.mindustry.world.blocks.power.Battery;
const CoreBlock = Packages.mindustry.world.blocks.storage.CoreBlock;
const MendProjector = Packages.mindustry.world.blocks.defense.MendProjector;
const Wall = Packages.mindustry.world.blocks.defense.Wall;
const Turret = Packages.mindustry.world.blocks.defense.turrets.Turret;
const SwitchBlock = Packages.mindustry.world.blocks.logic.SwitchBlock;

function sign(n) {
    return n > 0 ? 1 : (n < 0 ? -1 : 0);
}

// === 1. НАСТРОЙКИ И СОСТОЯНИЯ ===
let menuOpen = false;
let routeMode = false;
let routeStartTile = null;
let repairMode = false;
let showStatsPanel = true;
let panicActive = false;
let statsTable = null;

let maxZoneRadius = 15;
let targetRate = 0; // 0 = вся жила, >0 = руды/сек, <0 = макс. число буров
let presetIdx = 0;
const factoryPresets = [
    { label: "Вся жила", rate: 0 },
    { label: "1x Графит (1.3/с)", rate: 1.35 },
    { label: "1x Кремний (1.5/с)", rate: 1.55 },
    { label: "1x Метастекло (1.8/с)", rate: 1.85 },
    { label: "2x Кремний (3.1/с)", rate: 3.15 },
    { label: "1x Пластан (0.8/с)", rate: 0.85 },
    { label: "Лимит: 2 бура", rate: -2 },
    { label: "Лимит: 4 бура", rate: -4 }
];

Events.on(ClientLoadEvent, () => {
    const prefs = [
        ["sb-auto-drill", true, "Умный авто-бур (клик по жиле)"],
        ["sb-auto-select", true, "Авто-выбор лучшего бура и конвейера"],
        ["sb-auto-power", true, "Авто-электроузел к бурам"],
        ["sb-auto-water", true, "Авто-водопровод к бурам"],
        ["sb-auto-route", true, "Авто-трасса от буров к ядру"],
        ["sb-use-bridges", true, "Приоритет мостов вместо конвейеров"],
        ["sb-no-mix", true, "Защита конвейеров от смешивания"],
        ["sb-power-overlay", true, "Подсветка радиуса электроузлов"],
        ["sb-belt-check", true, "Поиск медленных конвейеров в быстрых ветках"],
        ["sb-ruler", true, "Направляющие оси при строительстве"],
        ["sb-hp-bars", true, "Полоски ХП поврежденных блоков и врагов"],
        ["sb-prod-info", true, "Подсказка производства последнего блока"],
        ["sb-enemy-path", true, "Линия маршрута врагов от спавна"],
        ["sb-repair-blindspots", true, "Слепые зоны ремонта"],
        ["sb-unprotected", true, "Подсветка незащищенных объектов (ток, заводы)"]
    ];

    prefs.forEach(p => {
        Vars.ui.settings.game.checkPref(p[0], p[1]);
        Core.bundle.getProperties().put("setting." + p[0] + ".name", p[2]);
    });

    // Сворачиваемая сетка 2x4 справа (под Android)
    Vars.ui.hudGroup.fill(cons(t => {
        t.top().right().marginTop(110).marginRight(8);
        t.visibility = boolp(() => Vars.state.isGame());

        t.button(Icon.settings, Styles.clearTogglei, run(() => {
            menuOpen = !menuOpen;
        })).size(42).update(cons(b => b.setChecked(menuOpen))).right().row();

        t.table(Styles.black5, cons(grid => {
            grid.defaults().size(42).pad(2);

            grid.button(Icon.hammer, Styles.clearTogglei, run(() => {
                let s = !Core.settings.getBool("sb-auto-drill", true);
                Core.settings.put("sb-auto-drill", s);
                Vars.ui.showInfoToast(s ? "Авто-бур: ВКЛ" : "Авто-бур: ВЫКЛ", 1.0);
            })).update(cons(b => b.setChecked(Core.settings.getBool("sb-auto-drill", true))));

            grid.button(Icon.filter, Styles.flati, run(() => {
                presetIdx = (presetIdx + 1) % factoryPresets.length;
                targetRate = factoryPresets[presetIdx].rate;
                Vars.ui.showInfoToast("Буры: " + factoryPresets[presetIdx].label, 1.3);
            })).row();

            grid.button(Icon.zoom, Styles.flati, run(() => {
                maxZoneRadius = (maxZoneRadius === 15) ? 6 : (maxZoneRadius === 6 ? 10 : 15);
                Vars.ui.showInfoToast("Зона: " + maxZoneRadius + " кл.", 1.2);
            }));

            grid.button(Icon.right, Styles.clearTogglei, run(() => {
                routeMode = !routeMode;
                repairMode = false;
                routeStartTile = null;
                Vars.ui.showInfoToast(routeMode ? "Трасса: тапни СТАРТ" : "Трасса: ВЫКЛ", 1.2);
            })).update(cons(b => b.setChecked(routeMode))).row();

            grid.button(Icon.wrench, Styles.clearTogglei, run(() => {
                repairMode = !repairMode;
                routeMode = false;
                Vars.ui.showInfoToast(repairMode ? "Тапни для мендера" : "Ремонт: ВЫКЛ", 1.2);
            })).update(cons(b => b.setChecked(repairMode)));

            grid.button(Icon.power, Styles.clearTogglei, run(() => {
                togglePanicSwitches();
            })).update(cons(b => b.setChecked(panicActive))).row();

            grid.button(Icon.info, Styles.clearTogglei, run(() => {
                showStatsPanel = !showStatsPanel;
            })).update(cons(b => b.setChecked(showStatsPanel)));

            grid.button(Icon.terminal, Styles.flati, run(() => {
                showMlogHelper();
            }));
        })).visible(boolp(() => menuOpen)).padTop(4);
    }));

    // Панель ресурсов и аналитики сверху слева (не мешает джойстику)
    Vars.ui.hudGroup.fill(cons(t => {
        t.top().left().marginTop(125).marginLeft(8);
        statsTable = t.table(Styles.black5).pad(5).get();
        t.visibility = boolp(() => Vars.state.isGame() && showStatsPanel);
    }));
});

// === 2. КНОПКА ПАНИКИ (РАБОТАЕТ В ОНЛАЙНЕ ЧЕРЕЗ SWITCH) ===
function togglePanicSwitches() {
    let team = Vars.player.team();
    let targetState = panicActive ? java.lang.Boolean.TRUE : java.lang.Boolean.FALSE;
    let count = 0;

    team.data().buildings.each(cons(b => {
        if (b.block instanceof SwitchBlock) {
            Call.tileConfig(Vars.player, b, targetState);
            count++;
        }
    }));

    if (count === 0) {
        Vars.ui.showInfoToast("Нет переключателей (Switch). Свяжи заводы через mlog!", 2.0);
        return;
    }

    panicActive = !panicActive;
    Vars.ui.showInfoToast((panicActive ? "Выключено Switch: " : "Включено Switch: ") + count, 1.5);
}

// === 3. ПАНЕЛЬ РЕСУРСОВ, ЭНЕРГИИ И ПОСЛЕДНЕГО БЛОКА ===
let uiTimer = 0;
Events.run(Trigger.update, () => {
    if (!Vars.state.isGame() || !showStatsPanel || statsTable == null) return;
    uiTimer += Time.delta;
    if (uiTimer < 25) return;
    uiTimer = 0;

    statsTable.clear();
    let team = Vars.player.team();
    let core = team.core();
    if (core == null) return;

    let graphs = new IntSet();
    let produced = 0, needed = 0, stored = 0, capacity = 0;
    team.data().buildings.each(cons(b => {
        if (b.power != null && b.power.graph != null) {
            let g = b.power.graph;
            if (!graphs.contains(g.getID())) {
                graphs.add(g.getID());
                produced += g.getPowerProduced() * 60;
                needed += g.getPowerNeeded() * 60;
                stored += g.getBatteryStored();
                capacity += g.getTotalBatteryCapacity();
            }
        }
    }));

    let balance = Math.round(produced - needed);
    let balColor = balance >= 0 ? "[#84f491]+" : "[#ff6b6b]";
    let batPct = capacity > 0 ? Math.round((stored / capacity) * 100) : 0;
    statsTable.add("[accent]Энергия:[] " + balColor + balance + "/с[] | Бат: " + batPct + "%").left().row();

    statsTable.table(cons(res => {
        let col = 0;
        Vars.content.items().each(cons(item => {
            let amount = core.items.get(item);
            if (amount > 0) {
                res.image(item.uiIcon).size(16).padRight(2);
                res.add(UI.formatAmount(amount)).padRight(8);
                col++;
                if (col % 4 === 0) res.row();
            }
        }));
    })).left().padTop(4).row();

    if (Core.settings.getBool("sb-prod-info", true)) {
        let b = Vars.world.build(World.toTile(Core.input.mouseWorldX()), World.toTile(Core.input.mouseWorldY()));
        if (b != null) {
            let info = "[lightgray]" + b.block.localizedName + "[] HP: " + Math.round(b.health) + "/" + Math.round(b.maxHealth);
            if (b.block instanceof GenericCrafter && b.block.outputItem != null) {
                let perSec = (b.block.outputItem.amount / (b.block.craftTime / 60)).toFixed(2);
                info += " [accent]+" + perSec + " " + b.block.outputItem.item.localizedName + "/с[]";
            } else if (b.block instanceof Drill) {
                let tsVal = (typeof b.timeScale === "function") ? b.timeScale() : b.timeScale;
                info += " [accent]x" + Number(tsVal).toFixed(1) + "[]";
            }
            if (b.block.consPower != null) {
                info += " [#ff6b6b]-" + Math.round(b.block.consPower.usage * 60) + " эл/с[]";
            }
            statsTable.add(info).left().padTop(4);
        }
    }
});

// === 4. ВЫБОР ЛУЧШИХ БЛОКОВ ===
function getBestDrill(ore) {
    let selected = Vars.control.input.block;
    if (selected instanceof Drill && selected.tier >= ore.hardness) return selected;
    if (!Core.settings.getBool("sb-auto-select", true)) return null;

    let drills = [Blocks.blastDrill, Blocks.laserDrill, Blocks.pneumaticDrill, Blocks.mechanicalDrill];
    for (let i = 0; i < drills.length; i++) {
        let d = drills[i];
        if (d.tier >= ore.hardness && (d.unlockedNow() || Vars.state.rules.infiniteResources)) return d;
    }
    return null;
}

function getBestConveyor() {
    let selected = Vars.control.input.block;
    if (selected instanceof Conveyor) return selected;
    return (Blocks.titaniumConveyor.unlockedNow() || Vars.state.rules.infiniteResources)
        ? Blocks.titaniumConveyor : Blocks.conveyor;
}

function getBestPump() {
    return Blocks.mechanicalPump;
}

function getBestConduit() {
    return Blocks.conduit;
}

// === 5. ТРАССА A -> B (МОСТЫ + ЗАЩИТА ОТ СМЕШИВАНИЯ) ===
function touchesOtherItems(x, y, team, core, targetX, targetY) {
    if (Math.abs(x - targetX) <= 1 && Math.abs(y - targetY) <= 1) return false;
    let dx = [1, 0, -1, 0], dy = [0, 1, 0, -1];
    for (let i = 0; i < 4; i++) {
        let nb = Vars.world.build(x + dx[i], y + dy[i]);
        if (nb != null && nb.team == team && nb != core && nb.block.hasItems) return true;
    }
    return false;
}

function routeBridges(startX, startY, targetX, targetY) {
    let team = Vars.player.team();
    let bridge = Blocks.bridgeConveyor;
    if (!(bridge.unlockedNow() || Vars.state.rules.infiniteResources)) return 0;
    if (!Build.validPlace(bridge, team, startX, startY, 0)) return 0;

    let maxRange = bridge.range;
    let currX = startX, currY = startY;
    let placed = 0, safety = 0;

    while (safety < 120) {
        safety++;
        let dx = targetX - currX, dy = targetY - currY;
        if (Math.abs(dx) + Math.abs(dy) <= 1) break;

        let nextX = currX, nextY = currY;
        if (Math.abs(dx) >= Math.abs(dy)) nextX += sign(dx) * Math.min(maxRange, Math.abs(dx));
        else nextY += sign(dy) * Math.min(maxRange, Math.abs(dy));

        if (!Build.validPlace(bridge, team, nextX, nextY, 0)) {
            let found = false;
            let dist = Math.abs(nextX - currX) + Math.abs(nextY - currY);
            for (let s = dist - 1; s >= 1; s--) {
                let tx = currX + (Math.abs(dx) >= Math.abs(dy) ? sign(dx) * s : 0);
                let ty = currY + (Math.abs(dx) < Math.abs(dy) ? sign(dy) * s : 0);
                if (Build.validPlace(bridge, team, tx, ty, 0)) {
                    nextX = tx; nextY = ty; found = true; break;
                }
            }
            if (!found) break;
        }

        let plan = new BuildPlan(currX, currY, 0, bridge, new Point2(nextX - currX, nextY - currY));
        Vars.player.unit().addBuild(plan);
        placed++;
        currX = nextX; currY = nextY;
    }

    if (Build.validPlace(bridge, team, currX, currY, 0)) {
        Vars.player.unit().addBuild(new BuildPlan(currX, currY, 0, bridge));
        placed++;
    }
    return placed;
}

function findPathToTarget(startTile, targetX, targetY, belt, team, core, strict) {
    let queue = [startTile];
    let cameFrom = {};
    cameFrom[startTile.pos()] = null;
    let dx = [1, 0, -1, 0], dy = [0, 1, 0, -1];
    let steps = 0;

    while (queue.length > 0 && steps < 1800) {
        let curr = queue.shift();
        steps++;

        if (Math.abs(curr.x - targetX) <= 1 && Math.abs(curr.y - targetY) <= 1) {
            let path = [];
            while (curr != null) {
                path.push(curr);
                curr = cameFrom[curr.pos()];
            }
            path.reverse();
            return path;
        }

        for (let i = 0; i < 4; i++) {
            let nx = curr.x + dx[i], ny = curr.y + dy[i];
            let next = Vars.world.tile(nx, ny);
            if (next == null || cameFrom[next.pos()] !== undefined) continue;
            if (Build.validPlace(belt, team, nx, ny, 0)) {
                if (strict && touchesOtherItems(nx, ny, team, core, targetX, targetY)) continue;
                cameFrom[next.pos()] = curr;
                queue.push(next);
            }
        }
    }
    return null;
}

function routeLine(startX, startY, targetX, targetY) {
    let team = Vars.player.team();
    let core = team.core();
    let useBridges = Core.settings.getBool("sb-use-bridges", true);

    if (useBridges) {
        let cnt = routeBridges(startX, startY, targetX, targetY);
        if (cnt > 0) return cnt;
    }

    let belt = getBestConveyor();
    let startTile = Vars.world.tile(startX, startY);
    if (startTile == null) return 0;

    let noMix = Core.settings.getBool("sb-no-mix", true);
    let canArmored = Blocks.armoredConveyor.unlockedNow() || Vars.state.rules.infiniteResources;

    let path = findPathToTarget(startTile, targetX, targetY, belt, team, core, noMix);
    let useArmored = false;
    if (path == null && noMix && canArmored) {
        path = findPathToTarget(startTile, targetX, targetY, Blocks.armoredConveyor, team, core, false);
        useArmored = true;
    }
    if (path == null) return 0;

    let placed = 0;
    for (let i = 0; i < path.length; i++) {
        let t = path[i];
        if (i === 0 && !Build.validPlace(belt, team, t.x, t.y, 0)) continue;

        let next = (i + 1 < path.length) ? path[i + 1] : Vars.world.tile(targetX, targetY);
        let rot = 0;
        if (next.x > t.x) rot = 0;
        else if (next.y > t.y) rot = 1;
        else if (next.x < t.x) rot = 2;
        else if (next.y < t.y) rot = 3;

        let b = (useArmored && i > 0 && touchesOtherItems(t.x, t.y, team, core, targetX, targetY))
            ? Blocks.armoredConveyor : belt;
        Vars.player.unit().addBuild(new BuildPlan(t.x, t.y, rot, b));
        placed++;
    }
    return placed;
}

// === 6. АВТО-ВОДОПРОВОД ===
function findNearestWater(cx, cy, radius) {
    let best = null, bestDst = 9999;
    for (let dx = -radius; dx <= radius; dx++) {
        for (let dy = -radius; dy <= radius; dy++) {
            let t = Vars.world.tile(cx + dx, cy + dy);
            if (t != null && t.floor() != null && t.floor().liquidDrop == Liquids.water && t.block() == Blocks.air) {
                let d = Mathf.dst(cx, cy, t.x, t.y);
                if (d < bestDst) { bestDst = d; best = t; }
            }
        }
    }
    return best;
}

function setupAutoWater(drills, occupied, drillSize) {
    let team = Vars.player.team();
    let target = drills[0];
    let offset = Math.floor((drillSize - 1) / 2);

    let waterTile = findNearestWater(target.x, target.y, 25);
    if (waterTile != null) {
        let pump = getBestPump();
        if (Build.validPlace(pump, team, waterTile.x, waterTile.y, 0)) {
            Vars.player.unit().addBuild(new BuildPlan(waterTile.x, waterTile.y, 0, pump));
            let conduit = getBestConduit();
            let path = findPathToTarget(waterTile, target.x, target.y, conduit, team, team.core(), false);
            if (path != null) {
                for (let i = 1; i < path.length; i++) {
                    let t = path[i];
                    let next = (i + 1 < path.length) ? path[i + 1] : Vars.world.tile(target.x, target.y);
                    let rot = 0;
                    if (next.x > t.x) rot = 0;
                    else if (next.y > t.y) rot = 1;
                    else if (next.x < t.x) rot = 2;
                    else if (next.y < t.y) rot = 3;
                    Vars.player.unit().addBuild(new BuildPlan(t.x, t.y, rot, conduit));
                }
            }
            return;
        }
    }

    let extractor = Blocks.waterExtractor;
    if (extractor.unlockedNow() || Vars.state.rules.infiniteResources) {
        for (let dx = -offset - 2; dx <= drillSize - offset + 1; dx++) {
            for (let dy = -offset - 2; dy <= drillSize - offset + 1; dy++) {
                let ex = target.x + dx, ey = target.y + dy;
                let t = Vars.world.tile(ex, ey);
                if (t != null && !occupied.contains(t.pos()) && Build.validPlace(extractor, team, ex, ey, 0)) {
                    Vars.player.unit().addBuild(new BuildPlan(ex, ey, 0, extractor));
                    occupied.add(t.pos());
                    return;
                }
            }
        }
    }
}

// === 7. АВТО-БУР, ДОЗАТОР, РЕМОНТ И ТРАССА ПО ТАПУ ===
function findVein(startTile, ore) {
    let vein = [], visited = new IntSet(), queue = [startTile];
    visited.add(startTile.pos());
    while (queue.length > 0 && vein.length < 250) {
        let curr = queue.shift();
        vein.push(curr);
        for (let dx = -2; dx <= 2; dx++) {
            for (let dy = -2; dy <= 2; dy++) {
                if (dx === 0 && dy === 0) continue;
                let next = Vars.world.tile(curr.x + dx, curr.y + dy);
                if (next == null || visited.contains(next.pos()) || next.drop() != ore) continue;
                if (Mathf.dst(startTile.x, startTile.y, next.x, next.y) > maxZoneRadius) continue;
                visited.add(next.pos());
                queue.push(next);
            }
        }
    }
    return vein;
}

function countOre(cx, cy, size, ore, occupied) {
    let offset = Math.floor((size - 1) / 2), count = 0;
    for (let dx = -offset; dx < size - offset; dx++) {
        for (let dy = -offset; dy < size - offset; dy++) {
            let t = Vars.world.tile(cx + dx, cy + dy);
            if (t == null || occupied.contains(t.pos())) return -1;
            if (t.drop() == ore) count++;
        }
    }
    return count;
}

Events.on(TapEvent, e => {
    if (!Vars.state.isGame() || Vars.player.unit() == null || !Vars.player.unit().canBuild()) return;
    let tile = e.tile;
    if (tile == null) return;

    if (repairMode) {
        let mender = (Blocks.mendProjector.unlockedNow() || Vars.state.rules.infiniteResources)
            ? Blocks.mendProjector : Blocks.mender;
        if (Build.validPlace(mender, Vars.player.team(), tile.x, tile.y, 0)) {
            Vars.player.unit().addBuild(new BuildPlan(tile.x, tile.y, 0, mender));
            Vars.ui.showInfoToast("Поставлен " + mender.localizedName, 1.2);
        }
        repairMode = false;
        return;
    }

    if (routeMode) {
        if (routeStartTile == null) {
            routeStartTile = tile;
            Vars.ui.showInfoToast("Старт выбран. Тапни КУДА тянуть", 1.4);
        } else {
            let count = routeLine(routeStartTile.x, routeStartTile.y, tile.x, tile.y);
            Vars.ui.showInfoToast(count > 0 ? "Построено звеньев: " + count : "Путь не найден", 1.5);
            routeStartTile = null;
            routeMode = false;
        }
        return;
    }

    let hand = Vars.control.input.block;
    if (hand != null && !(hand instanceof Drill)) return;

    if (!Core.settings.getBool("sb-auto-drill", true)) return;
    let ore = tile.drop();
    if (ore == null || tile.block() != Blocks.air) return;

    let drill = getBestDrill(ore);
    if (drill == null) return;

    let vein = findVein(tile, ore);
    let size = drill.size, offset = Math.floor((size - 1) / 2);
    let candidates = [], checked = new IntSet();

    vein.forEach(vTile => {
        for (let dx = -size; dx <= size; dx++) {
            for (let dy = -size; dy <= size; dy++) {
                let cx = vTile.x + dx, cy = vTile.y + dy;
                let pos = Point2.pack(cx, cy);
                if (checked.contains(pos)) continue;
                checked.add(pos);
                if (Build.validPlace(drill, Vars.player.team(), cx, cy, 0)) {
                    let score = countOre(cx, cy, size, ore, new IntSet());
                    if (score > 0) candidates.push({ x: cx, y: cy, score: score });
                }
            }
        }
    });

    candidates.sort((a, b) => b.score - a.score);
    let occupied = new IntSet(), placedDrills = [];
    let currentRate = 0;
    let boost = (Core.settings.getBool("sb-auto-water", true) && drill.liquidBoostIntensity > 1)
        ? (drill.liquidBoostIntensity * drill.liquidBoostIntensity) : 1;

    for (let i = 0; i < candidates.length; i++) {
        if (targetRate < 0 && placedDrills.length >= Math.abs(targetRate)) break;
        if (targetRate > 0 && currentRate >= targetRate) break;

        let c = candidates[i];
        let realScore = countOre(c.x, c.y, size, ore, occupied);
        if (realScore > 0) {
            Vars.player.unit().addBuild(new BuildPlan(c.x, c.y, 0, drill));
            placedDrills.push(c);
            currentRate += (realScore / (drill.drillTime / 60)) * boost;

            for (let dx = -offset; dx < size - offset; dx++) {
                for (let dy = -offset; dy < size - offset; dy++) {
                    let t = Vars.world.tile(c.x + dx, c.y + dy);
                    if (t != null) occupied.add(t.pos());
                }
            }
        }
    }

    if (placedDrills.length === 0) return;

    if (Core.settings.getBool("sb-auto-power", true) && drill.hasPower) {
        let first = placedDrills[0], nodePlaced = false;
        for (let r = size; r <= size + 2 && !nodePlaced; r++) {
            for (let dx = -r; dx <= r && !nodePlaced; dx++) {
                for (let dy = -r; dy <= r && !nodePlaced; dy++) {
                    let nx = first.x + dx, ny = first.y + dy;
                    let t = Vars.world.tile(nx, ny);
                    if (t != null && !occupied.contains(t.pos()) && Build.validPlace(Blocks.powerNode, Vars.player.team(), nx, ny, 0)) {
                        Vars.player.unit().addBuild(new BuildPlan(nx, ny, 0, Blocks.powerNode));
                        occupied.add(t.pos());
                        nodePlaced = true;
                    }
                }
            }
        }
    }

    if (Core.settings.getBool("sb-auto-water", true) && drill.liquidBoostIntensity > 1) {
        setupAutoWater(placedDrills, occupied, size);
    }

    if (Core.settings.getBool("sb-auto-route", true)) {
        let core = Vars.player.team().core();
        if (core != null) {
            placedDrills.sort((a, b) => Mathf.dst(a.x, a.y, core.tileX(), core.tileY()) - Mathf.dst(b.x, b.y, core.tileX(), core.tileY()));
            let mainTargets = [{ x: core.tileX(), y: core.tileY() }];

            for (let dIdx = 0; dIdx < placedDrills.length; dIdx++) {
                let d = placedDrills[dIdx];
                let bestTarget = mainTargets[0];
                let bestDst = 99999;
                for (let m = 0; m < mainTargets.length; m++) {
                    let dist = Mathf.dst(d.x, d.y, mainTargets[m].x, mainTargets[m].y);
                    if (dist < bestDst) { bestDst = dist; bestTarget = mainTargets[m]; }
                }

                let startX = -1, startY = -1, startDst = 99999;
                for (let dx = -offset - 1; dx <= size - offset; dx++) {
                    for (let dy = -offset - 1; dy <= size - offset; dy++) {
                        let insideX = dx >= -offset && dx < size - offset;
                        let insideY = dy >= -offset && dy < size - offset;
                        if (insideX === insideY) continue;

                        let tx = d.x + dx, ty = d.y + dy;
                        let t = Vars.world.tile(tx, ty);
                        if (t != null && !occupied.contains(t.pos()) && Build.validPlace(getBestConveyor(), Vars.player.team(), tx, ty, 0)) {
                            let dist = Mathf.dst(tx, ty, bestTarget.x, bestTarget.y);
                            if (dist < startDst) { startDst = dist; startX = tx; startY = ty; }
                        }
                    }
                }

                if (startX !== -1) {
                    routeLine(startX, startY, bestTarget.x, bestTarget.y);
                    mainTargets.push({ x: startX, y: startY });
                }
            }
        }
    }

    Vars.ui.showInfoToast("Буров: " + placedDrills.length + " (~" + currentRate.toFixed(1) + "/с)", 1.6);
});

// === 8. ЛЕГКИЙ MLOG (АДАПТИВНОЕ ОКНО ПОД ANDROID) ===
function showMlogHelper() {
    let dialog = new BaseDialog("Легкий mlog");
    dialog.addCloseButton();

    let units = ["@poly", "@flare", "@mono", "@mega", "@horizon"];
    let items = ["@copper", "@lead", "@silicon", "@titanium", "@graphite"];
    let selUnit = 0, selItem = 0;

    dialog.cont.pane(cons(p => {
        p.table(Styles.black5, cons(box => {
            box.left().pad(8);
            box.add("[accent]Доставка в container1[]").left().row();
            box.table(cons(row => {
                let uBtn = row.button("Юнит: " + units[selUnit], run(() => {
                    selUnit = (selUnit + 1) % units.length;
                    uBtn.get().setText("Юнит: " + units[selUnit]);
                })).size(140, 38);
                let iBtn = row.button("Ресурс: " + items[selItem], run(() => {
                    selItem = (selItem + 1) % items.length;
                    iBtn.get().setText("Ресурс: " + items[selItem]);
                })).size(140, 38).padLeft(6);
            })).left().padTop(6).row();

            box.button("Копировать код", Icon.copy, run(() => {
                let u = units[selUnit], it = items[selItem];
                let code = "ubind " + u + "\nulocate building core false @copper cx cy found core\nsensor uItems @unit @totalItems\njump 7 greaterThan uItems 0\nucontrol approach cx cy 5 0 0\nucontrol itemTake core " + it + " 15 0 0\nend\nsensor tx container1 @x\nsensor ty container1 @y\nucontrol approach tx ty 5 0 0\nucontrol itemDrop container1 15 0 0";
                Core.app.setClipboardText(code);
                Vars.ui.showInfoToast("Скопировано! Импорт в процессор", 1.8);
            })).size(220, 40).left().padTop(8);
        })).growX().pad(6).row();

        const templates = [
            { name: "Заводы через Switch (кнопка паники)", desc: "Привяжи switch1 и заводы к процессору.", code: "sensor on switch1 @enabled\nset i 0\ngetlink b i\ncontrol enabled b on 0 0 0\nop add i i 1\njump 2 lessThan i @links" },
            { name: "Авто-ремонтный дрон", desc: "Poly чинит поврежденные блоки.", code: "ubind @poly\nulocate damaged core true @copper outx outy found building\njump 0 equal found false\nucontrol move outx outy 0 0 0\nucontrol target outx outy 1 0 0" },
            { name: "Стоп завода при полном ядре", desc: "Останавливает factory1, если > 3000 кремния.", code: "sensor items core1 @silicon\nop lessThan en items 3000\ncontrol enabled factory1 en 0 0 0" },
            { name: "Индикатор энергии на display1", desc: "Полоска заряда (привяжи node1 и display1).", code: "sensor stored node1 @powerNetStored\nsensor cap node1 @powerNetCapacity\nop div pct stored cap\nop mul w pct 80\ndraw clear 20 20 30 0 0 0\ndraw color 100 255 120 255 0 0\ndraw rect 0 30 w 20 0 0\ndrawflush display1" }
        ];

        templates.forEach(tpl => {
            p.table(Styles.black5, cons(card => {
                card.left().pad(8);
                card.add("[accent]" + tpl.name + "[]").left().row();
                card.add("[lightgray]" + tpl.desc + "[]").wrap().growX().left().padBottom(6).row();
                card.button("Копировать", Icon.copy, run(() => {
                    Core.app.setClipboardText(tpl.code);
                    Vars.ui.showInfoToast("Скопировано!", 1.5);
                })).size(150, 36).left();
            })).growX().pad(6).row();
        });
    })).grow().pad(8);

    dialog.show();
}

// === 9. МАРШРУТ ВРАГОВ (КЭШ) ===
let enemyPaths = [];
let pathTimer = 0;

function calcEnemyPaths() {
    enemyPaths = [];
    let core = Vars.player.team().core();
    if (core == null) return;
    let dx = [1, 0, -1, 0], dy = [0, 1, 0, -1];

    Vars.spawner.getSpawns().each(cons(spawnTile => {
        let queue = [spawnTile], cameFrom = {}, target = null, steps = 0;
        cameFrom[spawnTile.pos()] = null;
        while (queue.length > 0 && steps < 2500) {
            let curr = queue.shift();
            steps++;
            if (Math.abs(curr.x - core.tileX()) <= 2 && Math.abs(curr.y - core.tileY()) <= 2) { target = curr; break; }
            for (let i = 0; i < 4; i++) {
                let next = Vars.world.tile(curr.x + dx[i], curr.y + dy[i]);
                if (next == null || cameFrom[next.pos()] !== undefined) continue;
                if (!next.solid() || (next.build != null && next.build.team == Vars.player.team())) {
                    cameFrom[next.pos()] = curr;
                    queue.push(next);
                }
            }
        }
        if (target != null) {
            let path = [];
            while (target != null) { path.push({ x: target.worldx(), y: target.worldy() }); target = cameFrom[target.pos()]; }
            path.reverse();
            enemyPaths.push(path);
        }
    }));
}

Events.run(Trigger.update, () => {
    if (!Vars.state.isGame() || !Core.settings.getBool("sb-enemy-path", true)) return;
    pathTimer += Time.delta;
    if (pathTimer > 180) { pathTimer = 0; calcEnemyPaths(); }
});

// === 10. ОТРИСОВКА ПОМОЩНИКОВ (ПО ЦЕНТРУ КАМЕРЫ ДЛЯ ANDROID) ===
Events.run(Trigger.draw, () => {
    if (!Vars.state.isGame()) return;
    let selected = Vars.control.input.block;
    let camX = Core.camera.position.x;
    let camY = Core.camera.position.y;
    let mx = World.toTile(camX);
    let my = World.toTile(camY);
    let ts = Vars.tilesize;
    let pulse = 0.5 + 0.5 * Mathf.absin(Time.time, 8, 1);

    Draw.z(Layer.overlayUI);

    if (Core.settings.getBool("sb-ruler", true) && selected != null &&
       (selected instanceof Conveyor || selected instanceof ItemBridge || selected instanceof PowerNode)) {
        Draw.color(Pal.accent, 0.25);
        Lines.stroke(1.0);
        Lines.line(mx * ts - 400, my * ts, mx * ts + 400, my * ts);
        Lines.line(mx * ts, my * ts - 400, mx * ts, my * ts + 400);
    }

    if (Core.settings.getBool("sb-power-overlay", true) && selected != null && selected.hasPower && selected.consPower != null) {
        Draw.color(Pal.heal, 0.45);
        Lines.stroke(1.5);
        Vars.player.team().data().buildings.each(cons(b => {
            if (b.block instanceof PowerNode) {
                let range = b.block.laserRange * ts;
                if (Mathf.within(b.x, b.y, camX, camY, range + 250)) {
                    Lines.dashCircle(b.x, b.y, range);
                }
            }
        }));
    }

    if (Core.settings.getBool("sb-belt-check", true)) {
        for (let dx = -12; dx <= 12; dx++) {
            for (let dy = -12; dy <= 12; dy++) {
                let b = Vars.world.build(mx + dx, my + dy);
                if (b != null && b.block == Blocks.conveyor && b.team == Vars.player.team()) {
                    for (let i = 0; i < 4; i++) {
                        let nb = b.nearby(i);
                        if (nb != null && (nb.block == Blocks.titaniumConveyor || nb.block == Blocks.armoredConveyor)) {
                            Draw.color(Pal.remove, pulse);
                            Lines.stroke(1.5);
                            Lines.rect(b.x - ts / 2, b.y - ts / 2, ts, ts);
                            break;
                        }
                    }
                }
            }
        }
    }

    if (Core.settings.getBool("sb-hp-bars", true)) {
        Vars.player.team().data().buildings.each(cons(b => {
            if (b.health < b.maxHealth) {
                let pct = b.health / b.maxHealth;
                let w = b.block.size * ts;
                let by = b.y + w / 2 + 2;
                Draw.color(Color.black, 0.7);
                Fill.rect(b.x, by, w, 3);
                Draw.color(pct > 0.5 ? Pal.heal : Pal.remove);
                Fill.rect(b.x - w / 2 + (w * pct) / 2, by, w * pct, 2);
            }
        }));
        Groups.unit.each(cons(u => {
            if (u.team != Vars.player.team()) {
                let pct = Mathf.clamp(u.health / u.maxHealth);
                let w = 24, by = u.y + u.hitSize / 2 + 6;
                Draw.color(Color.black, 0.7);
                Fill.rect(u.x, by, w, 4);
                Draw.color(Pal.remove);
                Fill.rect(u.x - w / 2 + (w * pct) / 2, by, w * pct, 2.5);
            }
        }));
    }

    if (Core.settings.getBool("sb-enemy-path", true) && enemyPaths.length > 0) {
        Draw.color(Pal.remove, 0.45);
        Lines.stroke(1.8);
        enemyPaths.forEach(path => {
            for (let i = 0; i < path.length - 1; i += 2) {
                let p1 = path[i], p2 = path[Math.min(i + 1, path.length - 1)];
                Lines.line(p1.x, p1.y, p2.x, p2.y);
            }
        });
    }

    if (Core.settings.getBool("sb-repair-blindspots", true) || Core.settings.getBool("sb-unprotected", true)) {
        let menders = [], turrets = [];
        Vars.player.team().data().buildings.each(cons(b => {
            if (b.block instanceof MendProjector) menders.push(b);
            if (b.block instanceof Turret) turrets.push(b);
        }));

        Vars.player.team().data().buildings.each(cons(b => {
            if (Core.settings.getBool("sb-repair-blindspots", true) && (b.block instanceof Wall || b.block instanceof Turret)) {
                let cov = false;
                for (let i = 0; i < menders.length; i++) {
                    if (Mathf.within(b.x, b.y, menders[i].x, menders[i].y, menders[i].block.range)) { cov = true; break; }
                }
                if (!cov) { Draw.color(Pal.accent, 0.65); Fill.circle(b.x, b.y, 1.8); }
            }

            if (Core.settings.getBool("sb-unprotected", true)) {
                let crit = (b.block instanceof PowerGenerator) || (b.block instanceof Battery) ||
                           (b.block instanceof CoreBlock) || (b.block instanceof GenericCrafter && b.block.consPower != null);
                if (crit) {
                    let prot = false;
                    for (let i = 0; i < turrets.length; i++) {
                        if (Mathf.within(b.x, b.y, turrets[i].x, turrets[i].y, turrets[i].block.range)) { prot = true; break; }
                    }
                    if (!prot) {
                        let w = b.block.size * ts + 3;
                        Draw.color(Pal.accent, pulse);
                        Lines.stroke(1.4);
                        Lines.rect(b.x - w / 2, b.y - w / 2, w, w);
                        Draw.color(Pal.remove, pulse);
                        Fill.circle(b.x, b.y + w / 2 + 3, 2.0);
                    }
                }
            }
        }));
    }

    Draw.reset();
});
