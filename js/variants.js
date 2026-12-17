// Compact decision table for the local animation set. The CSV distinguishes
// table level, current alcohol, the tenth turn and strength. None of these
// choices advances the deal, samples a hidden cup or adjusts damage.
const still = "STANDBY_A_TYPE",
  a = still + "A_",
  c = still + "C_";
export const emotions = {
  Default: a + "01",
  Smile: a + "02",
  Grin: a + "03",
  "Yami.Smile": a + "04",
  Happy: a + "05",
  EyesClosed: a + "06",
  Surprised: a + "07",
  Sad: a + "08",
  Serious: a + "09",
  "Yami.Serious": a + "10",
  LookAway: a + "11",
  Shy: a + "12",
  Tears: a + "13",
  "Comical.RoundEyes": a + "14",
  "Comical.SquintEyes": a + "15",
  Blink: a + "MABATAKI",
};
const fixed = {
  Bow: "BOW_A",
  Shuffle: "SHUFFLE_A_TYPEB",
  "Win.A": "FLIP_WIN_A_TYPEA",
  "Win.B": "WIN_A_TYPEB",
  "Cheers.1frame": "CHEERS_A_TYPEA_Still",
  FinalCheers: "CHEERS_A_TYPEC_02",
  FinalDrink: "DRINK_A_TYPEC_02",
  FinalResult: c + "07",
  "Event.DrinkKey": "DRINK_A_KEY",
};
const puke = ["FLIP_PUKE_A_01", "FLIP_PUKE_A_02", "PUKE_A_03", "PUKE_A_05", "PUKE_A_03"];
const phases = [[], [9], [9, 27], [14, 27, 41], [], [19, 36, 55]];
// The 99 opponents have 6–258 points. The original boundaries describe
// halves/quarters of a different meter. Scale it for animation only.
const units = [0, 18, 36, 54, 72, 72];
// Six possible poses per level at most. Resolve once and share the
// immutable plan between frames with identical directions.
const plans = phases.map(() => []);
export function direction(level, alcohol, tenth = false) {
  const special = level === 4 || (level === 5 && tenth);
  let phase = special ? 4 : 0;
  while (phase < phases[level].length && alcohol >= phases[level][phase]) phase++;
  const slot = special && alcohol >= 36 ? 5 : phase;
  const cached = plans[level][slot];
  if (cached) return cached;
  const take = special ? "C" : phase >= 2 ? "B" : "A";
  const face = phase === 3 ? "C" : take;
  const standby = special
    ? c + (alcohol < 36 ? "03" : "01")
    : [emotions.Default, emotions.Grin, still + "B_02", still + "B"][phase];
  const sip = take === "B" ? "DRINK_B_TYPEA" : "DRINK_A_TYPE" + take;
  return (plans[level][slot] = Object.freeze({
    phase,
    Idle: standby,
    Cheers: "CHEERS_A_TYPE" + take + (take === "C" ? "_01" : ""),
    "Drink.Strong": sip + "_02",
    "Drink.Weak": sip + "_01",
    Suggest: special ? c + "05" : "SUGGEST_A_TYPE" + face,
    "Suggest.Yes": special ? c + "06" : "YES_A_TYPE" + face,
    "Result.Strong": special ? c + "07" : "RESULT_A_TYPE" + face + (face === "C" ? "" : "_02"),
    "Result.Weak": special ? "FLIP_" + c + "02" : "FLIP_RESULT_A_TYPE" + (level === 1 ? "B" : face) + "_01",
    Puke: level === 5 && tenth ? c + "04" : puke[level - 1],
    "Overkill.Puke": level <= 3 ? "PUKE_A_04" : "PUKE_A_06",
    ...fixed,
  }));
}
export function variantLevel(level, points, limit, turn) {
  const alcohol = Math.max(0, Math.round((points * units[level]) / limit));
  return direction(level, alcohol, turn > 0 && turn % 10 === 0);
}
