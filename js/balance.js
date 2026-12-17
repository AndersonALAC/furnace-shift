// Assets are class references to stock drinkables in the running DRG install.
// The hidden shell has no association with any of the twelve actual drinks.
const beer = (name, label, glass, abv, card = "", held = glass) => ({
  name,
  icon: "/Game/GameElements/Bar/Assets/Icons_" + label + "_Label",
  glass: "BP_BarGlass_" + glass,
  held: "ITM_BarGlass_Item_" + held,
  abv,
  card,
});
export const BEERS = {
  unknown: beer("未知酒杯", "RandoWeisser", "RandoWeisser", 0),
  weak: beer("黑境金发女郎", "BlackreachBlonde", "BlackreachBlonde", 1),
  strong: beer("异虫射手", "GlyphidSlammer", "GlyphidSlammer", 5),
  water: beer("叶子情人特调", "LeafLoverSpecial", "LeafloversSpecial", -3),
  spirit: beer("昏睡黑啤", "Blackout_Stout", "BlackoutStout", 9, "", "BlackOutStout"),
  astra: beer("盲盒白啤", "RandoWeisser", "RandoWeisser", null),
  worm: beer("虫洞特调", "WormholeSpecial", "WormholeSpecial", 1, "flip"),
  ice: beer("亚肯黑啤", "Arkenstout", "ArkenStout", 1, "bell"),
  lager: beer("黑锁啤酒", "BlacklockLager", "BlacklockLager", 1, "kiss"),
  flint: beer("菲特洛克之喜", "FlintlockeDelight", "FlintlockLager", 5, "break", "FlintlockesDelight"),
  fire: beer("炙爱", "BurningLove", "BurningLove", 5, "bless"),
  smart: beer("智慧黑啤", "SmartStout", "SmartStout", 5, "reset"),
  giant: beer("负岩麦芽酒", "Malt_Rockbearer", "RockMaltbearer", 5, "dope", "MaltRockBearer"),
};
export const DECK = Object.keys(BEERS).filter((id) => BEERS[id].card);
export const STAKES = [0, 100, 300, 500];
export const LAST = 99;
export const HAND_LIMIT = 4;
export const INITIAL_HAND = ["check", "check", "two"];
export const PLAYER = 17;
export const SPECIAL_CHANCE = 0.32;
export const TIERS = Array.from({ length: LAST }, (_, i) => ({
  // Per-stage tuning for the 99-stage challenge.
  limit: 6 + Math.round((252 * i) / 98),
  // The entry allowance is per fight. A new player who skips to the same
  // stage gets exactly the same cap. No XP or permanent player upgrades.
  player: PLAYER + Math.round((3 * i) / 4 + (i * i) / 180),
  percent: 180 + Math.round((120 * i) / 98),
}));
export const animationLevel = (level) => {
  const cap = TIERS[level - 1].limit;
  return cap <= 18 ? 1 : cap <= 36 ? 2 : cap <= 54 ? 3 : cap <= 72 ? 4 : 5;
};
const card = (name, threshold, aim = false, end = false) => ({ name, threshold, aim, end });
export const CARDS = {
  check: card("查验", 1, true),
  two: card("双杯双饮", 2, false, true),
  calm: card("冷静", 2),
  bless: card("恶魔的祝福", 10, true),
  bell: card("错乱之钟", 10, false, true),
  break: card("碎杯破局", 2, true, true),
  dope: card("兴奋剂", 1),
  flip: card("天堂地狱", 2, true),
  kiss: card("呕吐之吻", null, false, true),
  reset: card("重置一饮", 2),
  liver: card("恶魔之肝", null),
  drunk: card("烂醉", null),
};
export const ACTIVE_CARDS = Object.keys(CARDS).filter((id) => !["liver", "drunk"].includes(id));
export const CARD_BEER = { check: "weak", two: "strong", calm: "water", liver: "giant", drunk: "spirit" };
for (const id of DECK) CARD_BEER[BEERS[id].card] = id;
const rule = (name, effect, price, kind) => ({ name, effect, price, kind });
export const RULES = {
  double: rule("双倍", "酒度、硬币收支、规则进度翻倍", 10, "RULE"),
  triple: rule("三倍", "酒度、硬币收支和进度三倍，下回合再提规则", 15, "RULE"),
  tax: rule("诡计税", "每打 1 张牌支付 3 枚硬币", 8, "CARD"),
  water: rule("酒后水", "本轮酒单可能出现叶子情人特调（−3）", 6, "BOTTLE"),
  spirit: rule("地狱生命之水", "本轮酒单可能出现昏睡黑啤（9）", 8, "BOTTLE"),
  sins: rule("炼狱七宗罪", "七种特殊酒的出现概率翻倍", 6, "BOTTLE"),
  astra: rule("阿斯塔龙舌兰", "酒保醉度减半，盲盒白啤度数等于减半后的值", 14, "BOTTLE"),
  sudden: rule("殊死一搏", "酒单只含 5 度以上的酒（含 5 度）", 10, "BOTTLE"),
  end: rule("末日决战", "酒单只含叶子情人（−3）和昏睡黑啤（9）", 12, "BOTTLE"),
  chaos: rule("混沌诡计", "重抽所有主动手牌，保留临时牌", 8, "CARD"),
  fog: rule("脑雾", "所有卡牌的醉度门槛增加 20", 14, "CARD"),
  limit: rule("限制", "本回合只能打出一种指定牌", 9, "CARD"),
  hangover: rule("宿醉", "随机一张牌变为烂醉，饮酒时额外增加醉度", 10, "CARD"),
  blind: rule("障眼洗牌", "可用手牌翻面并随机洗乱", 10, "CARD"),
  ban: rule("禁止", "本回合随机禁用部分手牌", 9, "CARD"),
  decree: rule("恶魔谕令", "酒保喝下的度数改为扣减醉度", 14, "RULE"),
  last: rule("终杯宣告", "酒保须超醉才出局，否则回到上限减 6", 15, "RULE"),
  favor: rule("酒保的祝福", "本轮你喝的度数不高于酒保，上限减 10", 12, "RULE"),
};
export const LIVER = [1, 2, 3, 4],
  HALF = [0, 10, 25, 50],
  EXTRA = [0, 30, 60, 90],
  BELL = [50, 70, 90, 100],
  RESET = [0, 25, 50, 100],
  COIN_SPEED = [1, 0.5, 0.25, 0.1],
  RELIEF = [8, 8, 8, 10],
  SHRINK = [3, 2, 1, 1];
export const rankName = (rank) => (rank === 4 ? "MAX" : "Lv." + Math.max(1, rank));
