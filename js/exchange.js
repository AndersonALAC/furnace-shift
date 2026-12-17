// Values are signed from the player's credit wallet. Only game rewards and
// costs pass through the rule multiplier. Conversion is symmetric, even in a
// double/triple round, and a single use never cashes more than the prompt says.
export const tipAmount = 5;
export const cashBatch = 50;
export const bankOpen = (s) => ["mix", "play", "proposal", "discard"].includes(s.phase);
export const transfer = (id) => id === "deposit" || id === "cash" || id === "cashAll";

export function walletDelta(s, id) {
  if (id === "deposit") return bankOpen(s) ? -tipAmount : 0;
  const counter = s.phase === "dock" || s.phase === "result";
  if (id === "cashAll") return counter ? s.coins : 0;
  return id === "cash" && (counter || bankOpen(s)) ? Math.min(cashBatch, s.coins) : 0;
}

export function exchangeError(s, id, credits) {
  const amount = walletDelta(s, id);
  if (!amount) return "没有可取出的硬币";
  if (!Number.isSafeInteger(credits) || credits < 0) return "信用点余额不可用";
  if (credits + amount < 0) return "信用点不足";
  if (credits + amount > 2147483647 || s.coins - amount > 2147483647) return "余额超出范围";
  return "";
}
