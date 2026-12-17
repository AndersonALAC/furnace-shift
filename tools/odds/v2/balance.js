// All values are points, not ABV. No beer, inventory items or credits are consumed.
export const RULES = {
  max: 15,
  boiler: 8,
  coins: 4,
  cardSlots: 4,
  reprice: 2,
  rivals: [
    { name: "Lloyd", limit: 15, trait: "随手选一杯" },
    { name: "Lloyd", limit: 19, trait: "优先避开明牌烈酒" },
  ],
  // One featured brew per match. Each deal includes a single glass of it.
  specials: [
    { id: "ember", name: "熔岩麦汁", n: 4, desc: "喝下后炉压 +4" },
    { id: "frost", name: "冰川拉格", n: -3, desc: "喝下后炉压 −3" },
    { id: "spark", name: "星火艾尔", n: 3, desc: "喝下后对方醉度 +2" },
    { id: "cobalt", name: "钴蓝黑啤", n: 2, desc: "喝下后下轮亮一杯" },
    { id: "rift", name: "裂隙烈酿", n: 6, desc: "喝下后双方醒酒 2 点" },
  ],
  blends: [
    [1, 1],
    [1, 5],
    [1, 5],
    [5, 5],
    [1, 9],
    [5, 9],
  ],
  cards: {
    scan: { name: "矿灯", need: 0, target: true, desc: "照亮一只未知杯", symbol: "SCAN" },
    coil: { name: "增压线圈", need: 2, target: true, desc: "指定杯 +4，包括暗杯", symbol: "COIL" },
    drain: { name: "冷却剂", need: 3, target: false, desc: "自身 −3，炉压 +2", symbol: "COOL" },
    valve: { name: "旁通阀", need: 1, target: true, desc: "锁一杯送入锅炉", symbol: "PIPE" },
    shield: { name: "隔热层", need: 4, target: false, desc: "本杯少加 5，最低为 0", symbol: "GUARD" },
    vent: { name: "排气扇", need: 0, target: false, desc: "炉压 −4，抽一张矿灯", symbol: "VENT" },
  },
};
