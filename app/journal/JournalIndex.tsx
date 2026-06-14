'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import type { CmsJournalArticle } from '@/lib/cms/types';

export default function JournalIndex({
  articles
}: {
  articles: CmsJournalArticle[];
}) {
  const params = useSearchParams();
  const selectedTag = params?.get('tag')?.toLowerCase() ?? null;
  const filtered = useMemo(
    () =>
      selectedTag
        ? articles.filter((a) => a.tag.toLowerCase() === selectedTag)
        : articles,
    [articles, selectedTag]
  );
  const allTags = useMemo(
    () => Array.from(new Set(articles.map((a) => a.tag))).sort(),
    [articles]
  );

  return (
    <>
      {allTags.length > 1 && (
        <nav className="journal-tags reveal" aria-label="Filter by tag">
          <Link href="/journal" className={!selectedTag ? 'active' : ''}>
            All
          </Link>
          {allTags.map((t) => (
            <Link
              key={t}
              href={`/journal?tag=${encodeURIComponent(t.toLowerCase())}`}
              className={selectedTag === t.toLowerCase() ? 'active' : ''}
            >
              {t}
            </Link>
          ))}
        </nav>
      )}

      {filtered.length === 0 ? (
        <p className="editorial-empty">
          No articles in this tag. <Link href="/journal">Browse all</Link>.
        </p>
      ) : (
        <ul className="journal-grid">
          {filtered.map((a) => (
            <li key={a.id} className="journal-card reveal">
              <Link href={`/journal/${a.slug}`} prefetch={false}>
                {a.image && (
                  <Image
                    src={a.image}
                    alt={a.title}
                    className="journal-card-img"
                    width={800}
                    height={600}
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  />
                )}
                <div className="journal-card-meta">
                  <span className="journal-card-tag">{a.tag}</span>
                  <span className="journal-card-read">{a.read}</span>
                </div>
                <h2 className="journal-card-title">{a.title}</h2>
                <p className="journal-card-excerpt">{a.excerpt}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
