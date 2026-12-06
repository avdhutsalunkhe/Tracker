import React, { useState, useEffect, useMemo } from 'react';
import {
  Newspaper,
  Search,
  RefreshCw,
  ExternalLink,
  Bookmark,
  Loader2,
  Cpu,
  Brain,
  Code2,
  Sparkles,
} from 'lucide-react';

interface NewsArticle {
  id: string;
  title: string;
  url: string;
  source: 'Hacker News' | 'Dev.to';
  author: string;
  publishedAt: string;
  pointsOrReactions?: number;
  readingTimeMins?: number;
  coverImage?: string;
  tags?: string[];
}

type NewsCategory = 'ai' | 'ml' | 'systems' | 'tech' | 'saved';

const SAVED_NEWS_KEY = 'avdhut_saved_tech_news_v1';

const CATEGORY_CONFIG: Record<
  Exclude<NewsCategory, 'saved'>,
  { label: string; hnQuery: string; devtoTag: string; Icon: React.FC<{ className?: string }> }
> = {
  ai: { label: 'AI & LLMs', hnQuery: 'AI OR LLM OR OpenAI OR Gemini', devtoTag: 'ai', Icon: Sparkles },
  ml: { label: 'Machine Learning', hnQuery: 'machine learning OR neural network', devtoTag: 'machinelearning', Icon: Brain },
  systems: { label: 'Python & C / Systems', hnQuery: 'python OR C programming OR compiler', devtoTag: 'python', Icon: Code2 },
  tech: { label: 'Top Tech & Dev', hnQuery: 'software engineering OR open source', devtoTag: 'programming', Icon: Cpu },
};

function loadSavedArticles(): NewsArticle[] {
  try {
    const raw = localStorage.getItem(SAVED_NEWS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const NewsPage: React.FC = () => {
  const [category, setCategory] = useState<NewsCategory>('ai');
  const [searchQuery, setSearchQuery] = useState('');
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [savedArticles, setSavedArticles] = useState<NewsArticle[]>(loadSavedArticles);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchNews = async (cat: Exclude<NewsCategory, 'saved'>, customQuery = '') => {
    setLoading(true);
    setError('');
    try {
      const cfg = CATEGORY_CONFIG[cat];
      const q = customQuery.trim() || cfg.hnQuery;

      const [hnRes, devtoRes] = await Promise.allSettled([
        fetch(
          `https://hn.algolia.com/api/v1/search_by_date?tags=story&query=${encodeURIComponent(q)}&hitsPerPage=12`
        ).then((r) => r.json()),
        fetch(
          `https://dev.to/api/articles?tag=${encodeURIComponent(cfg.devtoTag)}&per_page=12`
        ).then((r) => r.json()),
      ]);

      const merged: NewsArticle[] = [];

      if (hnRes.status === 'fulfilled' && Array.isArray(hnRes.value?.hits)) {
        for (const h of hnRes.value.hits) {
          if (!h.title) continue;
          merged.push({
            id: `hn-${h.objectID}`,
            title: h.title,
            url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
            source: 'Hacker News',
            author: h.author || 'hn',
            publishedAt: h.created_at || '',
            pointsOrReactions: h.points || 0,
          });
        }
      }

      if (devtoRes.status === 'fulfilled' && Array.isArray(devtoRes.value)) {
        for (const d of devtoRes.value) {
          if (!d.title) continue;
          if (
            customQuery.trim() &&
            !d.title.toLowerCase().includes(customQuery.trim().toLowerCase())
          ) {
            continue;
          }
          merged.push({
            id: `devto-${d.id}`,
            title: d.title,
            url: d.url,
            source: 'Dev.to',
            author: d.user?.name || 'Dev.to',
            publishedAt: d.published_at || '',
            pointsOrReactions: d.public_reactions_count || 0,
            readingTimeMins: d.reading_time_minutes || undefined,
            coverImage: d.cover_image || undefined,
            tags: Array.isArray(d.tag_list) ? d.tag_list.slice(0, 3) : undefined,
          });
        }
      }

      merged.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
      setArticles(merged);
    } catch (err: unknown) {
      setError((err as Error).message || 'Could not fetch tech news.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (category !== 'saved') {
      fetchNews(category, searchQuery);
    }
  }, [category]);

  const savedIds = useMemo(() => new Set(savedArticles.map((a) => a.id)), [savedArticles]);

  const toggleSave = (art: NewsArticle) => {
    const exists = savedIds.has(art.id);
    const next = exists
      ? savedArticles.filter((a) => a.id !== art.id)
      : [art, ...savedArticles];
    setSavedArticles(next);
    try {
      localStorage.setItem(SAVED_NEWS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const displayedArticles = category === 'saved' ? savedArticles : articles;

  return (
    <div className="space-y-5 pb-20 md:pb-6 animate-in fade-in duration-200">
      {/* Header & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Newspaper className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            AI &amp; Tech News Feed
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Live AI, ML, Python, C &amp; Developer articles pulled automatically from Hacker News &amp; Dev.to.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (category === 'saved') setCategory('ai');
            else fetchNews(category, searchQuery);
          }}
          className="flex items-center gap-2"
        >
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search AI / Tech..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Refresh
          </button>
        </form>
      </div>

      {/* Category Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {(Object.keys(CATEGORY_CONFIG) as Array<Exclude<NewsCategory, 'saved'>>).map((key) => {
          const cfg = CATEGORY_CONFIG[key];
          const Icon = cfg.Icon;
          const active = category === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setCategory(key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors ${
                active
                  ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {cfg.label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setCategory('saved')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors ${
            category === 'saved'
              ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
          }`}
        >
          <Bookmark className="w-3.5 h-3.5" />
          Saved ({savedArticles.length})
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}

      {/* Articles Grid */}
      {loading ? (
        <div className="py-16 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
          Fetching latest AI &amp; Tech articles...
        </div>
      ) : displayedArticles.length === 0 ? (
        <div className="py-16 text-center text-xs text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
          {category === 'saved'
            ? 'No saved articles yet. Bookmark any article to read later.'
            : 'No articles found. Try another search or category.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {displayedArticles.map((art) => {
            const isSaved = savedIds.has(art.id);
            const dateStr = art.publishedAt
              ? new Date(art.publishedAt).toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                })
              : '';
            return (
              <div
                key={art.id}
                className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder overflow-hidden flex flex-col justify-between shadow-2xs hover:border-indigo-300 dark:hover:border-indigo-700 transition-all"
              >
                <div>
                  {art.coverImage && (
                    <img
                      src={art.coverImage}
                      alt={art.title}
                      className="w-full h-36 object-cover bg-slate-100 dark:bg-slate-800"
                    />
                  )}
                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wide">
                      <span
                        className={`px-2 py-0.5 rounded-full ${
                          art.source === 'Hacker News'
                            ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300'
                            : 'bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300'
                        }`}
                      >
                        {art.source}
                      </span>
                      <span className="text-slate-400 tabular-nums">
                        {dateStr}
                        {art.readingTimeMins ? ` • ${art.readingTimeMins}m read` : ''}
                      </span>
                    </div>

                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug line-clamp-3">
                      {art.title}
                    </h3>

                    {art.tags && art.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {art.tags.map((tag) => (
                          <span
                            key={tag}
                            className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] text-slate-500 dark:text-slate-400"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400 truncate">
                    by {art.author}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleSave(art)}
                      title={isSaved ? 'Remove bookmark' : 'Save for later'}
                      className={`p-1.5 rounded-lg border transition-colors ${
                        isSaved
                          ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-600 dark:text-indigo-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-400 hover:text-indigo-500'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                    </button>
                    <a
                      href={art.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold"
                    >
                      Read <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
