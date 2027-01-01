export type Params = Record<string, string | string[] | undefined>;

// Everything the static app understands. Other parameters never reach it.
const allowed = [
  'idea',
  'o',
  'v',
  'ref',
  'pose',
  'replay',
  'inventory',
  'market',
  'quality',
  'build',
  'guide',
  'search',
  'ai',
  'listing',
  'bounty',
  'want',
];

export function appQuery(params: Params) {
  const query = new URLSearchParams();
  for (const key of allowed) {
    const value = params[key];
    if (typeof value === 'string') query.set(key, value);
  }
  return query;
}
