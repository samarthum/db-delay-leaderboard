import ORIGINS from "../data/foreign-origins.json";
const O = ORIGINS as unknown as Record<string, [string, string]>;
export const foreignOrigin = (name: string) => (O[name] ? { origin: O[name][0], border: O[name][1] } : null);
export const shownOrigin = (name: string, dataOrigin: string) => O[name]?.[0] ?? dataOrigin;
