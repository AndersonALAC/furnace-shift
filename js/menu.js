// The bar menu is a single physical widget. The button rectangles are also
// the sole source of aim targets, in the same 1880 × 820 coordinate system.
import { BEERS, CARDS, HAND_LIMIT, LAST, RULES, STAKES, TIERS } from "./balance.js";
import { signed, multiplier, returnsFor, canSkip, skipCost, canRefresh } from "./game.js";
import { bonus, alcohol, mixtureCost, ruleCost, factor } from "./duel.js";
import { coinFace } from "./session.js";
import { custom, title, nextTheme } from "./guest.js";
import { line, fill, print } from "./screen.js";
const c = (R, G, B, A = 1) => ({ R, G, B, A });
const paper = c(0.008, 0.002, 0.006),
  rim = c(0.215, 0.056, 0.081),
  coral = c(1, 0.077, 0.26),
  ivory = c(1, 0.93, 0.83);
const gold = c(1, 0.58, 0.265),
  blush = c(1, 0.59, 0.69),
  faded = c(0.47, 0.26, 0.28),
  mint = c(0.19, 0.94, 0.7);
const pad = (n) => String(n).padStart(2, "0");
const rank = (level) => "第 " + pad(level) + " 场  /  " + LAST;
const meter = (s) => "硬币  " + s.coins;
const ruleNames = (s) => s.rules.map((k) => RULES[k].name).join(" ＋ ");
export function menu(s, m, now = 0) {
  const rows = [],
    links = [];
  const page = { rows, links, strip: false };
  if (m.menu || m.paused || m.alert || m.error) return page;
  const box = (id, x, y, w, h, color) => rows.push(fill(id, x, y, w, h, color));
  function label(id, x, y, w, h, v, size, tone = ivory) {
    rows.push(
      line(
        id,
        x,
        y,
        w,
        h,
        v,
        Math.min(size, Math.floor((0.91 * w) / Math.max(1, Array.from(v).length))),
        tone,
      ),
    );
  }
  function button(id, x, y, w, h, main, sub = "", active = false, enabled = true, prompt = main) {
    const hover = enabled && m.focus === "menu:" + id;
    const col = hover ? ivory : enabled ? (active ? coral : rim) : c(0.08, 0.026, 0.05);
    const inside = hover
      ? c(0.45, 0.027, 0.095)
      : active && enabled
        ? c(0.212, 0.005, 0.042)
        : c(0.029, 0.006, 0.016);
    const ink = !enabled ? faded : hover ? ivory : active ? ivory : blush;
    box(id + "rim", x, y, w, h, col);
    box(id + "bg", x + 4, y + 4, w - 8, h - 8, inside);
    label(id + "label", x + 10, y + (sub ? 5 : 0), w - 20, sub ? h * 0.56 : h, main, h > 150 ? 54 : 43, ink);
    if (sub)
      label(
        id + "sub",
        x + 10,
        y + h * 0.53,
        w - 20,
        h * 0.39,
        sub,
        h > 150 ? 34 : 30,
        !enabled ? faded : hover ? ivory : gold,
      );
    links.push({ id, x, y, w, h, enabled, prompt });
  }
  function frame(heading, left, right) {
    box("outline", 0, 0, 1880, 820, rim);
    box("sheet", 5, 5, 1870, 810, paper);
    box("rule", 50, 124, 1780, 3, rim);
    label("left", 38, 15, 524, 103, left, 40, blush);
    label("heading", 550, 8, 780, 111, heading, 60);
    label("right", 1322, 15, 520, 103, right, 42, gold);
  }
  if (m.booking) {
    if (m.quote) {
      const stake = m.quote;
      frame("确认押注", rank(s.tier), meter(s));
      label("amount", 40, 180, 1800, 144, stake + " 信用点   × " + multiplier(s.tier), 88);
      label(
        "terms",
        40,
        339,
        1800,
        95,
        "胜返 " +
          returnsFor({ level: s.tier }, "win", stake) +
          "      败返 " +
          returnsFor(s, "loss", stake) +
          "      平局原押金重开",
        47,
        blush,
      );
      label("confirm", 40, 465, 1800, 100, "对准右侧计分板按 E 确认", 51);
      button("back", 584, 619, 712, 133, "重新选择");
      return page;
    }
    const summary = m.recap && s.phase === "result";
    const win = s.outcome === "win",
      cleared = win && s.level === LAST;
    const head = !summary ? "轮盘酒局" : cleared ? "99 连战通关" : win ? "本场胜利" : "本场落败";
    const upcoming = summary && win ? "下一场  " + pad(s.tier) + " / " + LAST : rank(s.tier);
    frame(head, upcoming, meter(s));
    const receipt = s.stake ? "    返还 " + s.paid + " 信用点" : "";
    const note = summary
      ? "第 " +
        s.level +
        " 场" +
        (s.report?.overkill ? "  ·  超醉" : "") +
        "    硬币 " +
        signed(s.report?.reward || 0) +
        receipt
      : "酒量    你 " +
        TIERS[s.tier - 1].player +
        "    酒保 " +
        TIERS[s.tier - 1].limit +
        "       胜返 ×" +
        multiplier(s.tier) +
        "    败返 60%";
    label("brief", 35, 135, 1810, 91, note, 44, summary && win ? mint : blush);
    let freeAction = "免费练习";
    if (summary) freeAction = cleared ? "新一轮连战" : win ? "继续连战" : "重试本场";
    STAKES.forEach((v, i) => {
      const enough = !v || (m.credits != null && m.credits >= v);
      button(
        v ? "quote:" + v : "start:0",
        49 + 450 * i,
        238,
        431,
        188,
        v ? v + " 信用点" : freeAction,
        !v ? "不扣信用点" : !enough ? "余额不足" : "胜返 " + returnsFor({ level: s.tier }, "win", v),
        !v,
        enough,
      );
    });
    button("skip:5", 49, 455, 431, 135, "跳过 5 场", skipCost(5) + " 枚", false, canSkip(s, 5));
    button("skip:10", 499, 455, 431, 135, "跳过 10 场", skipCost(10) + " 枚", false, canSkip(s, 10));
    button("theme", 949, 455, 431, 135, "换酒保", title({ ...m, theme: nextTheme(m) }));
    button(
      "mute",
      1399,
      455,
      431,
      135,
      m.muted ? "开启声音" : "关闭声音",
      "主题音频",
      false,
      m.theme === custom && !!m.localAudio,
    );
    label(
      "footer",
      42,
      642,
      1796,
      100,
      "最高第 " + s.highest + " 场     连胜 " + s.streak + "     最高分 " + s.best + "     对准计分板收起",
      38,
      blush,
    );
    return page;
  }
  const left = rank(s.level) + "   ·   第 " + s.turn + " 回合";
  if (s.phase === "mix") {
    frame("选择酒单", left, meter(s));
    for (let i = 0; i < 3; i++) {
      const id = s.offer[i],
        b = BEERS[id],
        x = 48 + 600 * i,
        y = 155,
        special = !!b.card,
        abv = alcohol(s, id);
      box("well" + i, x, y, 581, 302, special ? c(0.063, 0.009, 0.027) : c(0.026, 0.008, 0.014));
      box("edge" + i, x, y, 581, 5, special ? coral : rim);
      rows.push({
        key: "stock-" + i + "-" + id,
        beer: id,
        stock: true,
        x: x + 16,
        y: y + 49,
        w: 190,
        h: 190,
        tint: ivory,
      });
      label("type" + i, x + 198, y + 16, 372, 77, b.name, 43);
      label(
        "value" + i,
        x + 198,
        y + 88,
        372,
        106,
        String(abv) + " 度",
        63,
        abv < 0 ? mint : abv >= 5 ? coral : ivory,
      );
      label(
        "draw" + i,
        x + 14,
        y + 211,
        553,
        78,
        special ? "下轮抽  " + CARDS[b.card].name : "随机基础牌",
        36,
        special ? gold : faded,
      );
    }
    const b = bonus(s),
      fee = mixtureCost(s);
    label(
      "bonus",
      31,
      471,
      1818,
      81,
      "基础 " +
        b.base +
        "     同类 ×" +
        b.multiplier +
        "     特殊 +" +
        b.special +
        (factor(s) > 1 ? "     规则 ×" + factor(s) : "") +
        "       锁定 +" +
        b.total +
        " 枚",
      44,
      gold,
    );
    label(
      "effect",
      30,
      548,
      1820,
      68,
      s.rules.length ? "本回合   " + ruleNames(s) : "确认后倒杯洗乱，三杯均未知",
      36,
      blush,
    );
    button(
      "order",
      48,
      637,
      762,
      135,
      "更改   ·   " + (fee ? fee + " 枚" : "免费"),
      "",
      false,
      canRefresh(s, "order"),
      "更改整组酒单",
    );
    button("lock", 840, 637, 990, 135, "就是它了", "", true, true, "确认酒单并倒酒");
    return page;
  }
  if (s.phase === "proposal" || s.phase === "accepted") {
    const pick = s.phase === "proposal",
      list = pick ? s.proposal : s.rules;
    frame(pick ? "规则提议" : "规则生效", left, meter(s));
    list.forEach((id, i) => {
      const x = 64,
        w = 1752,
        y = (list.length === 1 ? 268 : 155) + i * 212;
      box("row" + i, x, y, w, 190, c(0.045, 0.006, 0.017));
      label("name" + i, x, y, 478, 190, RULES[id].name, 51, blush);
      label("effect" + i, x + 480, y, w - 485, 190, RULES[id].effect, 42);
    });
    if (pick) {
      button(
        "force",
        48,
        637,
        762,
        135,
        "更改   ·   " + ruleCost(s) + " 枚",
        "",
        false,
        canRefresh(s, "force"),
        "更改规则",
      );
      button("accept", 840, 637, 990, 135, "接受", "", true, true, "接受规则");
    }
    return page;
  }
  if (s.phase === "coin") {
    frame("天堂地狱", left, meter(s));
    const water = coinFace(s, m, now) === 0;
    box("rim", 739, 164, 402, 325, water ? mint : coral);
    box("coin", 746, 171, 388, 311, paper);
    label("side", 743, 171, 394, 311, water ? "叶子情人 −3" : "昏睡黑啤 9", 76, water ? mint : blush);
    button("stop", 484, 562, 912, 171, "停下硬币", "", true);
    return page;
  }
  if (!["play", "draw", "discard", "second", "pour", "reveal"].includes(s.phase)) return page;
  // A low, narrow strip belongs to the menu. It is never a selectable card.
  page.strip = true;
  let hint =
    s.phase === "discard"
      ? "超出 " + (s.hand.length - HAND_LIMIT) + " 张 · 选牌弃掉"
      : s.phase === "draw"
        ? s.drawn.length
          ? "抽到 " + s.drawn.map((k) => CARDS[k].name).join("、")
          : "没有新牌"
        : s.phase === "second"
          ? "第一杯已喝完"
          : s.phase === "pour"
            ? "洗杯中    +" + s.bonus + " 枚"
            : s.phase === "reveal"
              ? s.outcome === "draw"
                ? "平局 · 恢复手牌，本场重开"
                : "饮酒结算"
              : s.target >= 0
                ? CARDS[s.hand[s.target].id].name + " · 对准一杯按 E"
                : s.taken.length
                  ? "再选一杯"
                  : s.final?.id === "bell"
                    ? s.both
                      ? "错乱成功 · 酒保喝两杯"
                      : "错乱失败 · 酒保喝一杯"
                    : s.final
                      ? "请选杯"
                      : s.allowed
                        ? "本轮仅可使用" + CARDS[s.allowed].name
                        : ruleNames(s) ||
                          (s.you === 0 && s.turn === 1 ? "E 拿杯 · 左键喝酒" : "瞄准手牌或酒杯");
  if (s.phase === "play" && s.target < 0 && m.noticeUntil > now) hint = "冷静 ×3  ·  自我亵渎";
  const paging = s.hand.length > 6 && s.phase === "discard";
  box("base", 62, 689, 1756, 122, paper);
  box("rim", 62, 689, 1756, 4, rim);
  label("round", 66, 702, 350, 94, s.level + "/99  ·  回合 " + s.turn, 36, blush);
  label("msg", 410, 702, 918, 94, hint, 40, ivory);
  if (paging)
    button("page", 1368, 698, 410, 104, "翻页  " + (m.page + 1) + "/" + Math.ceil(s.hand.length / 6));
  else label("coins", 1326, 702, 486, 94, meter(s) + "    规则 " + Math.min(3, s.progress) + "/3", 34, gold);
  return page;
}
