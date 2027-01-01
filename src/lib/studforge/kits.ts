import { readFileSync } from 'node:fs';
import path from 'node:path';
import index from '../../../public/studforge/data/omr/index.json';
import { assets } from '@/app/studforge/kits';

type Kit = { id: string; name: string; year: number; pieces: number; steps: number };
const kits = new Map((index.models as Kit[]).map((model) => [model.id, model]));
export const kit = (id: string) => kits.get(id);

// The published asset pointer is a script for the static app. It holds one JSON object.
let cards: Record<string, string> | undefined;
export function picture(id: string) {
  if (!cards) {
    const source = readFileSync(path.join(process.cwd(), 'public/studforge/js/asset-release.js'), 'utf8');
    cards = JSON.parse(source.slice(source.indexOf('{'), source.lastIndexOf('}') + 1)).cards;
  }
  const card = Object.hasOwn(cards!, id) ? cards![id] : null;
  return card ? assets + card + '.png' : null;
}
