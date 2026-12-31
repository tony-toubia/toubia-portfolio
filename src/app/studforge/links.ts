type Params = Record<string, string | string[] | undefined>;

export function appQuery(params: Params) {
  const query = new URLSearchParams();
  for (const key of [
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
  ]) {
    const value = params[key];
    if (typeof value === 'string') query.set(key, value);
  }
  return query;
}
