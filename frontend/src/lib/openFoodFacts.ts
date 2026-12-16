// Real nutrition from Open Food Facts. Only the barcode or the typed food name leaves the device.
// What was looked up once is kept, so the same snack works with no signal.
export interface Per100g {
  calories: number | null;
  sugar: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
}

export interface Product {
  barcode: string;
  name: string;
  brand: string;
  servingGrams: number | null;
  per100g: Per100g;
}

const num = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

export function parseProduct(barcode: string, product: Record<string, any>): Product {
  const n: Record<string, unknown> = product.nutriments ?? {};
  const serving = num(product.serving_quantity) || null;
  /** Some entries only have numbers for a serving. With the serving's weight that is the same information. */
  const per100 = (key: string) => {
    const direct = num(n[`${key}_100g`]);
    if (direct !== null) return direct;
    const each = num(n[`${key}_serving`]);
    return each !== null && serving ? Number(((each / serving) * 100).toFixed(2)) : null;
  };
  const kj = per100("energy-kj") ?? per100("energy");
  // "xx:Chobani" is how the search index writes a brand.
  const brands = [product.brands ?? ""].flat().map((b: string) => String(b).replace(/^[a-z]{2}:/, "").trim()).filter(Boolean);
  return {
    barcode,
    name: String(product.product_name ?? "").trim() || "Unnamed product",
    brand: brands.join(", ").slice(0, 200),
    servingGrams: serving,
    per100g: {
      calories: per100("energy-kcal") ?? (kj === null ? null : Math.round(kj / 4.184)),
      sugar: per100("sugars"),
      protein: per100("proteins"),
      carbs: per100("carbohydrates"),
      fat: per100("fat"),
    },
  };
}

/** Nutrition for an amount. Unknown stays null: a missing sugar value is not zero sugar. */
export function forGrams(per100g: Per100g, grams: number): Per100g {
  const at = (v: number | null, decimals: number) =>
    v === null ? null : Number(((v * grams) / 100).toFixed(decimals));
  return {
    calories: at(per100g.calories, 0),
    sugar: at(per100g.sugar, 1),
    protein: at(per100g.protein, 1),
    carbs: at(per100g.carbs, 1),
    fat: at(per100g.fat, 1),
  };
}

/** The last digit of a barcode is a sum of the others, so a typo is caught before it looks up the wrong food. */
export function validBarcode(code: string): boolean {
  if (!/^(\d{8}|\d{12,14})$/.test(code)) return false;
  const digits = [...code].map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((total, d, i) => total + d * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === check;
}

const KEEP = "life-optimizer:products";
const cached = (): Record<string, Product> => {
  try { return JSON.parse(localStorage.getItem(KEEP) ?? "{}"); } catch { return {}; }
};
export function keepProduct(product: Product) {
  const { [product.barcode]: _, ...rest } = cached();
  try { localStorage.setItem(KEEP, JSON.stringify(Object.fromEntries([...Object.entries(rest).slice(-150), [product.barcode, product]]))); } catch { /* full storage only costs a second lookup */ }
}

const ask = async (url: string) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(12_000), credentials: "omit", referrerPolicy: "no-referrer" });
  if (!response.ok && response.status !== 404) throw new Error(`Open Food Facts answered ${response.status}`);
  return response.status === 404 ? null : response.json();
};

/** Null means the database has no such product. Throws when it can't be reached. */
export async function lookUpBarcode(barcode: string): Promise<Product | null> {
  const known = cached()[barcode];
  if (known) return known;
  const data = await ask(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,brands,serving_quantity,nutriments`);
  if (!data?.product) return null;
  const product = parseProduct(barcode, data.product);
  keepProduct(product);
  return product;
}

/** Foods by name, the ones with real numbers first. */
export async function searchFoods(words: string): Promise<Product[]> {
  const params = new URLSearchParams({ q: words.slice(0, 80), page_size: "24", fields: "code,product_name,brands,nutriments,serving_quantity" });
  const data = await ask(`https://search.openfoodfacts.org/search?${params}`);
  const seen = new Set<string>();
  return ((data?.hits ?? []) as Record<string, any>[])
    .filter((h) => h.code && h.product_name)
    .map((h) => parseProduct(String(h.code), h))
    .filter((p) => p.per100g.calories !== null && !seen.has(`${p.name}|${p.brand}`.toLowerCase()) && seen.add(`${p.name}|${p.brand}`.toLowerCase()))
    .slice(0, 8);
}
