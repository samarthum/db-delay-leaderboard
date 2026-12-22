type Variant = [string, string, string, string, string, string, number, number];
export function servicePlans(doc: unknown, known: unknown): {
  trains: Record<string, [...Variant, Variant[]?]>;
  stops<T>(raw: T): T;
  ids(id: string): string[];
  label(id: string): string;
};
