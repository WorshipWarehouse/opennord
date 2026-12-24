import { describe, it, expect } from 'vitest';
import { LIBRARY_CATEGORIES, categoryForPath } from './categories';

describe('LIBRARY_CATEGORIES', () => {
  it('lists the five categories in order with derived paths', () => {
    expect(LIBRARY_CATEGORIES.map((c) => c.id)).toEqual(['programs', 'presets', 'songs', 'samples', 'pianos']);
    for (const c of LIBRARY_CATEGORIES) expect(c.path).toBe(`/library/${c.id}`);
  });

  it('marks all five categories ready', () => {
    expect(LIBRARY_CATEGORIES.filter((c) => c.ready).map((c) => c.id)).toEqual(['programs', 'presets', 'songs', 'samples', 'pianos']);
  });

  it('resolves a category from a /library/<id> path, including nested detail', () => {
    expect(categoryForPath('/library/programs')?.id).toBe('programs');
    expect(categoryForPath('/library/programs/abc123')?.id).toBe('programs');
    expect(categoryForPath('/library/songs')?.id).toBe('songs');
    expect(categoryForPath('/library/songs/nord-song%3A9%3AA%3A12')?.id).toBe('songs');
    expect(categoryForPath('/library/samples')?.id).toBe('samples');
    expect(categoryForPath('/device')).toBeUndefined();
  });
});
