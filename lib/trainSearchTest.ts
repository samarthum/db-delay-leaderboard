// Fixed by number in both languages for the December search test. Multiplicative
// hashing splits adjacent ICEs without using even/odd (often opposite directions).
export function todayTitleGroup(name: string) {
  const match = /^ICE (\d+)$/.exec(name);
  return !!match && Math.imul(Number(match[1]), 0x9e3779b1) >= 0;
}
