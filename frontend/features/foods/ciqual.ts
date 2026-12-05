import type { NormalizedFood } from './types';
import { foldSearchText } from '../../shared/text';

const wildcardIndexOf = (haystack: string, needle: string): number => {
  if (needle.length === 0 || haystack.length < needle.length) return -1;

  outer: for (let i = 0; i <= haystack.length - needle.length; i += 1) {
    for (let j = 0; j < needle.length; j += 1) {
      const hc = haystack[i + j];
      const nc = needle[j];

      if (hc !== '?' && hc !== nc) {
        continue outer;
      }
    }

    return i;
  }

  return -1;
};

const findTokenIndex = (normalized: string, token: string): number => {
  const direct = normalized.indexOf(token);
  if (direct >= 0) {
    return direct;
  }

  if (!normalized.includes('?')) {
    return -1;
  }

  return wildcardIndexOf(normalized, token);
};

// Audit B-15 : on mémorise la promesse du téléchargement, pas son résultat.
// Deux recherches rapides partagent ainsi un seul téléchargement (586 ko), et
// un échec n'est pas mémorisé : la recherche suivante réessaie. Auparavant, une
// réponse en erreur laissait une liste vide pour toute la session.
let loading: Promise<NormalizedFood[]> | null = null;
let searchIndex: { food: NormalizedFood; normalized: string }[] | null = null;

const buildSearchIndex = (foods: NormalizedFood[]) =>
  foods.map((food) => ({
    food,
    normalized: foldSearchText(food.name),
  }));

interface CiqualRow {
  name?: string;
  code?: string | number;
  kcal_per_100g?: number | string;
  protein_g?: number | string;
  fat_g?: number | string;
  carbs_g?: number | string;
  fiber_g?: number | string;
}

const normalize = (row: CiqualRow): NormalizedFood => ({
  source: 'ciqual',
  name: row.name ?? 'Produit',
  brand: undefined,
  imageUrl: undefined,
  offCode: undefined,
  extCode: String(row.code),
  kcal_per_100g: Number(row.kcal_per_100g) || 0,
  protein_g: Number(row.protein_g) || 0,
  fat_g: Number(row.fat_g) || 0,
  carbs_g: Number(row.carbs_g) || 0,
  fiber_g: Number(row.fiber_g) || 0,
});

/** Télécharge la base ; null si le serveur répond en erreur */
async function downloadCiqual(): Promise<NormalizedFood[] | null> {
  const res = await fetch('/data/ciqual-min.json', { cache: 'force-cache' });
  if (!res.ok) return null;

  const text = await res.text();
  const cleaned = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows = JSON.parse(cleaned);

  const foods = Array.isArray(rows) ? rows.map(normalize) : [];
  searchIndex = buildSearchIndex(foods);
  return foods;
}

// Chargement + cache mémoire. En cas d'échec (réponse en erreur, coupure
// réseau), la promesse est oubliée : la recherche suivante réessaie. Les
// rappels de then() s'exécutent toujours après cette affectation.
export function loadCiqual(): Promise<NormalizedFood[]> {
  loading ??= downloadCiqual().then(
    (foods) => {
      if (foods) return foods;
      loading = null;
      return [];
    },
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  return loading;
}

export async function searchCiqual(q: string): Promise<NormalizedFood[]> {
  if (!q || q.trim().length < 2) return [];
  const foods = await loadCiqual();
  // Index construit au téléchargement ; liste vide après un échec (non mémorisée)
  const index = searchIndex ?? buildSearchIndex(foods);

  const tokens = foldSearchText(q.trim()).split(' ').filter(Boolean);
  if (tokens.length === 0) return [];

  const scored = index
    .map(({ food, normalized }) => {
      let score = 0;

      for (const token of tokens) {
        const idx = findTokenIndex(normalized, token);
        if (idx < 0) {
          return null;
        }

        const isWordStart = idx === 0 || normalized[idx - 1] === ' ';
        score += isWordStart ? 3 : 1;
      }

      return { food, score };
    })
    .filter((entry): entry is { food: NormalizedFood; score: number } => entry !== null);

  scored.sort((a, b) => b.score - a.score || a.food.name.length - b.food.name.length);
  return scored.slice(0, 20).map((entry) => entry.food);
}
