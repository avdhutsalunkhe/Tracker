import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiUrl } from '../lib/apiBase';
import { useAuth } from '../context/AuthContext';
import { pullCloudState, pushCloudState } from '../lib/cloudSync';
import {
  Newspaper,
  Search,
  RefreshCw,
  BookOpen,
  Bookmark,
  Loader2,
  Cpu,
  Brain,
  Code2,
  Sparkles,
  Calendar,
} from 'lucide-react';

interface NewsArticle {
  id: string;
  title: string;
  url: string;
  source: 'Hugging Face' | 'Hacker News' | 'Dev.to';
  author: string;
  publishedAt: string;
  pointsOrReactions?: number;
  readingTimeMins?: number;
  coverImage?: string;
  tags?: string[];
  devtoId?: number;
  hfMarkdown?: string;
}

type NewsCategory = 'ai' | 'hf' | 'ml' | 'systems' | 'tech' | 'saved';

const SAVED_NEWS_KEY = 'avdhut_saved_tech_news_v1';

const CATEGORY_CONFIG: Record<
  Exclude<NewsCategory, 'saved'>,
  {
    label: string;
    hnQuery: string;
    devtoTag: string;
    includeHf: boolean;
    Icon: React.FC<{ className?: string }>;
  }
> = {
  ai: {
    label: 'AI & LLMs',
    hnQuery: 'AI OR LLM OR OpenAI OR Gemini',
    devtoTag: 'ai',
    includeHf: true,
    Icon: Sparkles,
  },
  hf: {
    label: 'HF Papers',
    hnQuery: '',
    devtoTag: '',
    includeHf: true,
    Icon: Brain,
  },
  ml: {
    label: 'Machine Learning',
    hnQuery: 'machine learning OR neural network',
    devtoTag: 'machinelearning',
    includeHf: true,
    Icon: Brain,
  },
  systems: {
    label: 'Python & C / Systems',
    hnQuery: 'python OR C programming OR compiler',
    devtoTag: 'python',
    includeHf: false,
    Icon: Code2,
  },
  tech: {
    label: 'Top Tech & Dev',
    hnQuery: 'software engineering OR open source',
    devtoTag: 'programming',
    includeHf: false,
    Icon: Cpu,
  },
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
  const navigate = useNavigate();
  const { user } = useAuth();
  const cachedNews = (() => {
    try {
      const raw = sessionStorage.getItem('avdhut_news_nav_state_v1');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  })();

  const [category, setCategory] = useState<NewsCategory>(cachedNews.category || 'ai');
  const [searchQuery, setSearchQuery] = useState<string>(cachedNews.searchQuery || '');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | '7d' | '30d'>(cachedNews.dateFilter || 'all');
  const [articles, setArticles] = useState<NewsArticle[]>(
    Array.isArray(cachedNews.articles) ? cachedNews.articles : []
  );
  const [savedArticles, setSavedArticles] = useState<NewsArticle[]>(loadSavedArticles);
  const [loading, setLoading] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      sessionStorage.setItem(
        'avdhut_news_nav_state_v1',
        JSON.stringify({ category, searchQuery, dateFilter, articles: articles.slice(0, 30) })
      );
    } catch {
      // ignore
    }
  }, [category, searchQuery, dateFilter, articles]);

  const fetchNews = async (cat: Exclude<NewsCategory, 'saved'>, customQuery = '') => {
    setLoading(true);
    setError('');
    try {
      const cfg = CATEGORY_CONFIG[cat];
      const q = customQuery.trim() || cfg.hnQuery;
      const filterLower = customQuery.trim().toLowerCase();

      const requests: Array<Promise<any>> = [
        cfg.hnQuery
          ? fetch(
            `https://hn.algolia.com/api/v1/search_by_date?tags=story&query=${encodeURIComponent(q)}&hitsPerPage=12`
          ).then((r) => r.json())
          : Promise.resolve(null),
        cfg.devtoTag
          ? fetch(
            `https://dev.to/api/articles?tag=${encodeURIComponent(cfg.devtoTag)}&per_page=12`
          ).then((r) => r.json())
          : Promise.resolve(null),
        cfg.includeHf
          ? fetch('https://huggingface.co/api/daily_papers?limit=15').then((r) => r.json())
          : Promise.resolve(null),
      ];

      const [hnRes, devtoRes, hfRes] = await Promise.allSettled(requests);
      const merged: NewsArticle[] = [];

      // Hugging Face Daily Papers
      if (hfRes.status === 'fulfilled' && Array.isArray(hfRes.value)) {
        for (const item of hfRes.value) {
          const p = item?.paper;
          if (!p?.id || !p?.title) continue;
          if (filterLower && !p.title.toLowerCase().includes(filterLower) && !(p.summary || '').toLowerCase().includes(filterLower)) {
            continue;
          }
          const authors = Array.isArray(p.authors)
            ? p.authors.slice(0, 4).map((a: any) => a?.name).filter(Boolean).join(', ')
            : 'Hugging Face Research';
          const paperUrl = `https://huggingface.co/papers/${p.id}`;
          const hfMarkdown = [
            ...(item.thumbnail ? [`![${p.title}](${item.thumbnail})`, ''] : []),
            `# ${p.title}`,
            '',
            `**Authors:** ${authors}`,
            `**Upvotes:** ${p.upvotes ?? 0} | **Published:** ${p.publishedAt ? new Date(p.publishedAt).toDateString() : 'Recent'}`,
            '',
            `## Abstract`,
            '',
            p.summary || 'No summary available.',
            '',
            `---`,
            `[View Paper on Hugging Face](${paperUrl})`,
          ].join('\n');

          merged.push({
            id: `hf-${p.id}`,
            title: p.title,
            url: paperUrl,
            source: 'Hugging Face',
            author: authors || 'HF Research',
            publishedAt: p.publishedAt || item.publishedAt || '',
            pointsOrReactions: p.upvotes || 0,
            coverImage: item.thumbnail || undefined,
            tags: ['research', 'paper'],
            hfMarkdown,
          });
        }
      }

      // Hacker News Algolia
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

      // Dev.to
      if (devtoRes.status === 'fulfilled' && Array.isArray(devtoRes.value)) {
        for (const d of devtoRes.value) {
          if (!d.title) continue;
          if (filterLower && !d.title.toLowerCase().includes(filterLower)) {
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
            devtoId: d.id,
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

  const didMountSkipRef = React.useRef(articles.length > 0);
  useEffect(() => {
    if (didMountSkipRef.current) {
      didMountSkipRef.current = false;
      return;
    }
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
    pushCloudState(user?.id, 'news_saved', next);
  };

  useEffect(() => {
    if (!user?.id) return;
    pullCloudState<NewsArticle[]>(user.id, 'news_saved').then((remote) => {
      if (Array.isArray(remote) && remote.length > 0) {
        setSavedArticles(remote);
        try {
          localStorage.setItem(SAVED_NEWS_KEY, JSON.stringify(remote));
        } catch {
          // ignore
        }
      }
    });
  }, [user?.id]);

  const handleOpenInBookReader = async (art: NewsArticle) => {
    if (art.hfMarkdown) {
      navigate('/reader', {
        state: {
          title: art.title,
          subtitle: `${art.source} • ${art.author}`,
          markdown: art.hfMarkdown,
          sourceUrl: art.url,
        },
      });
      return;
    }

    setOpeningId(art.id);
    try {
      if (art.source === 'Dev.to' && art.devtoId) {
        const resp = await fetch(`https://dev.to/api/articles/${art.devtoId}`);
        const data = await resp.json();
        const coverLine = data.cover_image ? `![${art.title}](${data.cover_image})\n\n` : '';
        const md = `${coverLine}# ${art.title}\n\n*By ${art.author} • Dev.to*\n\n---\n\n${data.body_markdown || data.description || ''}`;
        navigate('/reader', {
          state: {
            title: art.title,
            subtitle: `Dev.to • ${art.author}`,
            markdown: md,
            sourceUrl: art.url,
          },
        });
        return;
      }

      // Extract readable article markdown via serverless /api/read-article
      const resp = await fetch(apiUrl(`/api/read-article?url=${encodeURIComponent(art.url)}`));
      const data = await resp.json().catch(() => ({}));
      const md =
        resp.ok && data?.markdown
          ? data.markdown
          : `# ${art.title}\n\nCould not extract full article text automatically.\n\n[Open Original Article](${art.url})`;
      navigate('/reader', {
        state: {
          title: art.title,
          subtitle: `${art.source} • ${art.author}`,
          markdown: md,
          sourceUrl: art.url,
        },
      });
    } catch {
      navigate('/reader', {
        state: {
          title: art.title,
          subtitle: `${art.source} • ${art.author}`,
          markdown: `# ${art.title}\n\nCould not fetch article offline.\n\n[Open Original Article](${art.url})`,
          sourceUrl: art.url,
        },
      });
    } finally {
      setOpeningId(null);
    }
  };

  const displayedArticles = useMemo(() => {
    const base = category === 'saved' ? savedArticles : articles;
    const q = searchQuery.trim().toLowerCase();
    const now = Date.now();
    const maxAgeMs =
      dateFilter === 'today'
        ? 24 * 60 * 60 * 1000
        : dateFilter === '7d'
          ? 7 * 24 * 60 * 60 * 1000
          : dateFilter === '30d'
            ? 30 * 24 * 60 * 60 * 1000
            : null;

    return base.filter((a) => {
      if (maxAgeMs !== null && a.publishedAt) {
        const ts = new Date(a.publishedAt).getTime();
        if (!Number.isNaN(ts) && now - ts > maxAgeMs) return false;
      }
      if (q) {
        return (
          a.title.toLowerCase().includes(q) ||
          a.author.toLowerCase().includes(q) ||
          a.source.toLowerCase().includes(q) ||
          (a.tags || []).some((t) => t.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [category, savedArticles, articles, searchQuery, dateFilter]);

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
            Live papers &amp; articles from Hugging Face, Hacker News &amp; Dev.to — opens in your Book Reader.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (category === 'saved') setCategory('ai');
            else fetchNews(category, searchQuery);
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <div className="relative flex-1 sm:w-52">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search AI / Tech..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as 'all' | 'today' | '7d' | '30d')}
              className="bg-transparent text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none"
            >
              <option value="all">All Dates</option>
              <option value="today">Today (24h)</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>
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
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors ${active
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
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors ${category === 'saved'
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
          Fetching Hugging Face, Hacker News &amp; Dev.to...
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
            const isOpening = openingId === art.id;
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
                        className={`px-2 py-0.5 rounded-full ${art.source === 'Hugging Face'
                          ? 'bg-yellow-100 dark:bg-yellow-900/40 text-yellow-800 dark:text-yellow-300'
                          : art.source === 'Hacker News'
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
                      className={`p-1.5 rounded-lg border transition-colors ${isSaved
                        ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-600 dark:text-indigo-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-400 hover:text-indigo-500'
                        }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isOpening}
                      onClick={() => handleOpenInBookReader(art)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11px] font-semibold"
                    >
                      {isOpening ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <BookOpen className="w-3 h-3" />
                      )}
                      {isOpening ? 'Opening...' : 'Read Book'}
                    </button>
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
