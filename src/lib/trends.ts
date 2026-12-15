import papers from '../content/papers.json';
import aiTags from '../content/ai_tags.json';
import paperMap from '../content/paper_map.json';
import vocabulary from '../content/tag_vocabulary.json';

type Tags = { field: string; methods: string[]; frameworks: string[]; topics: string[]; languages: string[] };
const tags = aiTags as unknown as Record<string, Tags | undefined>;
const points = paperMap.points as unknown as Record<string, [number, number] | undefined>;

export type TrendPaper = {
  slug: string;
  title: string;
  authors: string;
  year: number;
  fields: string[];
  methods: string[];
  frameworks: string[];
  topics: string[];
  languages: string[];
  xy: [number, number] | null;
};

// Key = slug, with '#2', '#3'... for repeated slugs. Records without title and abstract are skipped.
// MUST mirror keyed() in scripts/paper_tags.py.
const seen: Record<string, number> = {};
export const trendPapers: TrendPaper[] = papers.flatMap((p) => {
  const n = (seen[p.slug] = (seen[p.slug] || 0) + 1);
  if (!p.title && !p.abstract) return [];
  const key = n === 1 ? p.slug : `${p.slug}#${n}`;
  const t = tags[key];
  if (!t) return []; // reported by scripts/paper_tags.py
  return [{
    slug: p.slug,
    title: (p.title || 'Untitled').trim(),
    authors: p.authors.join(', '),
    year: Number(p.year),
    fields: [t.field],
    methods: t.methods,
    frameworks: t.frameworks,
    topics: t.topics,
    languages: t.languages,
    xy: points[key] ?? null,
  }];
});

export const trendVocabulary = {
  fields: vocabulary.fields,
  methods: vocabulary.methods,
  frameworks: vocabulary.frameworks,
  topics: vocabulary.topics,
  families: vocabulary.languages,
};

export const mapRegions = paperMap.regions;
