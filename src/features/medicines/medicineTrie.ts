import { MedicineWithStock } from '@/features/dashboard/types';

export type TrieMatchField =
  | 'brandName'
  | 'genericName'
  | 'pharmacyName'
  | 'categoryName'
  | 'strength'
  | 'dosageForm'
  | 'barcode'
  | 'batchNumber';

interface TriePosting {
  itemKey: string;
  weight: number;
}

class TrieNode {
  children: Map<string, TrieNode> = new Map();
  /** Maps item key -> highest relevance weight under this exact key */
  exactMatches: Map<string, number> = new Map();
  /** Maps item key -> highest relevance weight anywhere in this subtree */
  subtreeMatches: Map<string, number> = new Map();
}

const FIELD_WEIGHTS: Record<TrieMatchField, number> = {
  brandName: 100,
  genericName: 80,
  barcode: 90,
  batchNumber: 70,
  pharmacyName: 60,
  categoryName: 50,
  strength: 40,
  dosageForm: 30,
};

function getItemKey(med: MedicineWithStock): string {
  return `${med.id}::${med.batchId}::${med.pharmacyId ?? ''}`;
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function tokenize(value: string): string[] {
  const normalized = normalizeText(value);
  if (!normalized) return [];
  return normalized.split(/[\s+\-/,()•]+/).filter(Boolean);
}

/**
 * Prefix Trie tailored for instant offline & online medicine search.
 * Indexes brand name, generic name, category, strength, dosage form,
 * barcode, and batch number with field-weighted ranking.
 */
export class MedicineTrie {
  private root: TrieNode = new TrieNode();
  private itemsById: Map<string, MedicineWithStock> = new Map();
  private orderedItems: MedicineWithStock[] = [];

  constructor(medicines: MedicineWithStock[] = []) {
    this.build(medicines);
  }

  clear(): void {
    this.root = new TrieNode();
    this.itemsById.clear();
    this.orderedItems = [];
  }

  build(medicines: MedicineWithStock[]): void {
    this.clear();
    this.orderedItems = [...medicines].sort((a, b) =>
      a.brandName.localeCompare(b.brandName)
    );
    for (const med of this.orderedItems) {
      this.insert(med);
    }
  }

  insert(med: MedicineWithStock): void {
    const itemKey = getItemKey(med);
    this.itemsById.set(itemKey, med);

    const indexField = (rawValue: string | null | undefined, field: TrieMatchField) => {
      if (!rawValue) return;
      const baseWeight = FIELD_WEIGHTS[field];
      const fullNormalized = normalizeText(rawValue);
      if (fullNormalized) {
        // Full-phrase prefix gets a boost over mid-phrase word tokens
        this.insertTerm(fullNormalized, { itemKey, weight: baseWeight + 20 });
      }
      for (const token of tokenize(rawValue)) {
        this.insertTerm(token, { itemKey, weight: baseWeight });
      }
    };

    indexField(med.brandName, 'brandName');
    indexField(med.genericName, 'genericName');
    indexField(med.pharmacyName, 'pharmacyName');
    indexField(med.categoryName, 'categoryName');
    indexField(med.strength, 'strength');
    indexField(med.dosageForm, 'dosageForm');
    indexField(med.barcode, 'barcode');
    indexField(med.batchNumber, 'batchNumber');
  }

  private insertTerm(term: string, posting: TriePosting): void {
    let node = this.root;
    this.recordSubtreeMatch(node, posting);

    for (let i = 0; i < term.length; i++) {
      const ch = term[i];
      let next = node.children.get(ch);
      if (!next) {
        next = new TrieNode();
        node.children.set(ch, next);
      }
      node = next;
      this.recordSubtreeMatch(node, posting);
    }

    const prevExact = node.exactMatches.get(posting.itemKey) ?? 0;
    if (posting.weight > prevExact) {
      node.exactMatches.set(posting.itemKey, posting.weight);
    }
  }

  private recordSubtreeMatch(node: TrieNode, posting: TriePosting): void {
    const prev = node.subtreeMatches.get(posting.itemKey) ?? 0;
    if (posting.weight > prev) {
      node.subtreeMatches.set(posting.itemKey, posting.weight);
    }
  }

  private findNode(prefix: string): TrieNode | null {
    let node: TrieNode = this.root;
    for (let i = 0; i < prefix.length; i++) {
      const next = node.children.get(prefix[i]);
      if (!next) return null;
      node = next;
    }
    return node;
  }

  /**
   * Prefix search in O(L) traversal time per query token.
   * Multi-word queries intersect prefix matches across all tokens (AND semantics)
   * and rank by summed Trie relevance weight (exact match bonus + brand priority).
   */
  search(query: string): MedicineWithStock[] {
    const normalizedQuery = normalizeText(query);
    if (!normalizedQuery) {
      return this.orderedItems;
    }

    // 1. Check full-phrase prefix first for maximum precision boost
    const phraseNode = this.findNode(normalizedQuery);
    const tokens = tokenize(normalizedQuery);

    if (tokens.length === 0) {
      return this.orderedItems;
    }

    // Intersect matches across every token in the query
    let combinedScores: Map<string, number> | null = null;

    for (const token of tokens) {
      const node = this.findNode(token);
      if (!node) {
        return [];
      }

      const tokenScores = new Map<string, number>();
      node.subtreeMatches.forEach((weight, medId) => {
        const exactBonus = node.exactMatches.has(medId) ? 25 : 0;
        tokenScores.set(medId, weight + exactBonus);
      });

      if (combinedScores === null) {
        combinedScores = tokenScores;
      } else {
        const intersected = new Map<string, number>();
        combinedScores.forEach((accScore, medId) => {
          const nextScore = tokenScores.get(medId);
          if (nextScore !== undefined) {
            intersected.set(medId, accScore + nextScore);
          }
        });
        combinedScores = intersected;
        if (combinedScores.size === 0) {
          return [];
        }
      }
    }

    if (!combinedScores || combinedScores.size === 0) {
      return [];
    }

    // Boost items matching the full multi-word phrase prefix directly
    if (phraseNode) {
      phraseNode.subtreeMatches.forEach((weight, medId) => {
        const current = combinedScores!.get(medId);
        if (current !== undefined) {
          const exactBonus = phraseNode.exactMatches.has(medId) ? 40 : 20;
          combinedScores!.set(medId, current + weight + exactBonus);
        }
      });
    }

    return Array.from(combinedScores.entries())
      .map(([id, score]) => ({
        med: this.itemsById.get(id),
        score,
      }))
      .filter((entry): entry is { med: MedicineWithStock; score: number } => Boolean(entry.med))
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.med.brandName.localeCompare(b.med.brandName);
      })
      .map((entry) => entry.med);
  }

  /**
   * Returns top autocomplete brand/generic suggestions for a given prefix.
   */
  getAutocompleteLabels(prefix: string, limit: number = 6): string[] {
    const clean = normalizeText(prefix);
    if (!clean) return [];

    const matches = this.search(clean);
    const seen = new Set<string>();
    const labels: string[] = [];

    for (const med of matches) {
      const candidates = [med.brandName, med.genericName];
      for (const candidate of candidates) {
        const key = candidate.toLowerCase();
        if (!seen.has(key) && key.startsWith(clean)) {
          seen.add(key);
          labels.push(candidate);
          if (labels.length >= limit) return labels;
        }
      }
    }

    // Fallback to matching brand names if prefix matched a secondary word
    for (const med of matches) {
      const key = med.brandName.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        labels.push(med.brandName);
        if (labels.length >= limit) break;
      }
    }

    return labels;
  }

  get size(): number {
    return this.itemsById.size;
  }
}
