import React, { useState, useEffect, Suspense } from 'react';
import lazy from '../utils/lazyWithRetry';
import { Helmet } from 'react-helmet-async';
import { useSelector, useDispatch } from 'react-redux';
import { useSearchParams, useParams, useNavigate } from 'react-router-dom';

import Navbar from '../components/common/Navbar';
import Footer from '../components/common/Footer';
import BlogHero from '../components/BlogComponents/BlogHero';
import BlogFilters from '../components/BlogComponents/BlogFilters';
import { CloseIcon, StarIcon } from '../admin/AdminIcons';
import API_BASE from '../utils/apiConfig';
import {
  resolveArticleImage,
  sanitizeAndFormatArticleHtml,
  FALLBACK_BLOG_IMAGES,
} from '../utils/blogHelpers';

import {
  setSearchQuery,
  setSelectedCategory,
  setCurrentPage,
  toggleBookmark,
  fetchArticles,
  fetchFeaturedArticle,
  fetchResearchers,
  subscribeNewsletter,
} from '../store/slices/blogSlice';

const FeaturedArticle = lazy(
  () => import('../components/BlogComponents/FeaturedArticle')
);
const BlogGrid = lazy(() => import('../components/BlogComponents/BlogGrid'));
const BlogPagination = lazy(
  () => import('../components/BlogComponents/BlogPagination')
);
const ResearchCollective = lazy(
  () => import('../components/BlogComponents/ResearchCollective')
);
const NewsletterCTA = lazy(
  () => import('../components/BlogComponents/NewsletterCTA')
);
const ContactCTA = lazy(
  () => import('../components/BlogComponents/ContactCTA')
);

import {
  FeaturedArticleSkeleton,
  BlogCardSkeleton,
} from '../components/common/Skeleton';

const BlogSectionLoader = () => (
  <div
    className="blog-container"
    style={{
      padding: '2rem 1.5rem',
      display: 'flex',
      flexDirection: 'column',
      gap: '3rem',
    }}
  >
    <FeaturedArticleSkeleton />
    <div className="BlogGrid-container">
      <BlogCardSkeleton count={6} />
    </div>
  </div>
);

// Map of URL ?category= param values → BlogFilters category keys
const CATEGORY_PARAM_MAP = {
  'talent-strategy': 'Talent Strategy',
  'talent+strategy': 'Talent Strategy',
  'talent strategy': 'Talent Strategy',
  'ai-tech-trends': 'AI & Tech Trends',
  'ai+tech+trends': 'AI & Tech Trends',
  'ai & tech trends': 'AI & Tech Trends',
  'gcc-economics': 'GCC Economics',
  'gcc+economics': 'GCC Economics',
  'gcc economics': 'GCC Economics',
  'case-studies': 'Case Studies',
  'case+studies': 'Case Studies',
  'case studies': 'Case Studies',
};

// Helper to render HTML or Markdown article content safely without raw code/tags
const renderInlineFormatting = (text) => {
  const parts = String(text).split(/(\*\*.*?\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    return part;
  });
};

const renderArticleContent = (content) => {
  if (!content) return null;
  const raw = String(content).trim();
  if (!raw) return null;

  // If content contains HTML markup, sanitize and render structured HTML
  if (/<[a-z][\s\S]*>/i.test(raw)) {
    const cleanHtml = sanitizeAndFormatArticleHtml(raw);
    if (!cleanHtml) return null;
    return (
      <div
        className="BlogPage-articleHtml"
        dangerouslySetInnerHTML={{ __html: cleanHtml }}
      />
    );
  }

  // Otherwise parse Markdown / plain text blocks (including inline images & lists)
  const normalized = raw.replace(/(!\[[^\]]*\]\([^)]+\))/g, '\n\n$1\n\n');
  const blocks = normalized.split(/\n\n+/).filter((p) => p.trim() !== '');

  return blocks.map((block, idx) => {
    const trimmed = block.trim();
    const imgMatch = trimmed.match(/^!\[(.*?)\]\((.*?)\)$/);
    if (imgMatch) {
      const [, alt, src] = imgMatch;
      return (
        <figure
          key={idx}
          style={{
            margin: '1.5rem 0',
            textAlign: 'center',
            backgroundColor: '#F8FAFC',
            padding: '0.75rem',
            borderRadius: '12px',
          }}
        >
          <img
            src={src}
            alt={alt || 'Blog illustration'}
            style={{
              maxWidth: '100%',
              height: 'auto',
              borderRadius: '8px',
              boxShadow: '0 4px 12px rgba(0,0,0,0.06)',
              maxHeight: '450px',
              objectFit: 'contain',
              display: 'block',
              margin: '0 auto',
            }}
            onError={(e) => {
              e.target.closest('figure').style.display = 'none';
            }}
          />
          {alt && (
            <figcaption
              style={{
                fontSize: '0.8rem',
                color: 'var(--color-outline)',
                marginTop: '0.5rem',
                fontStyle: 'italic',
              }}
            >
              {alt}
            </figcaption>
          )}
        </figure>
      );
    }

    if (/^#{1,3}\s+/.test(trimmed)) {
      const headingText = trimmed.replace(/^#{1,3}\s+/, '');
      return (
        <h3
          key={idx}
          style={{
            fontSize: '1.25rem',
            fontWeight: 700,
            color: 'var(--color-on-surface)',
            margin: '1.5rem 0 0.75rem',
            lineHeight: 1.35,
          }}
        >
          {renderInlineFormatting(headingText)}
        </h3>
      );
    }

    const lines = trimmed.split('\n');
    if (lines.every((l) => /^[-*]\s+/.test(l.trim()))) {
      return (
        <ul
          key={idx}
          style={{
            paddingLeft: '1.25rem',
            margin: '0 0 1rem',
            color: 'var(--color-on-surface-variant)',
            lineHeight: '1.75',
          }}
        >
          {lines.map((l, li) => (
            <li key={li}>{renderInlineFormatting(l.trim().replace(/^[-*]\s+/, ''))}</li>
          ))}
        </ul>
      );
    }

    return (
      <p
        key={idx}
        style={{
          lineHeight: '1.8',
          color: 'var(--color-on-surface-variant)',
          marginBottom: '1rem',
          whiteSpace: 'pre-line',
        }}
      >
        {renderInlineFormatting(trimmed)}
      </p>
    );
  });
};

const BlogPage = () => {
  const dispatch = useDispatch();
  const [searchParams] = useSearchParams();
  const { slug } = useParams();
  const navigate = useNavigate();

  const {
    articles,
    featuredArticle,
    researchers,
    searchQuery,
    selectedCategory,
    currentPage,
    itemsPerPage,
    newsletterSubmitted,
    bookmarkedArticles,
    status,
  } = useSelector((state) => state.blog);

  const [activeArticleModal, setActiveArticleModal] = useState(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const viewedArticlesRef = React.useRef(new Set());

  const recordArticleView = (art) => {
    const viewKey = art?.slug || art?.articleId || art?.id || art?._id;
    if (!viewKey || viewedArticlesRef.current.has(String(viewKey))) return;
    viewedArticlesRef.current.add(String(viewKey));
    fetch(`${API_BASE}/articles/${encodeURIComponent(viewKey)}/view`, {
      method: 'POST',
      keepalive: true,
    }).catch(() => {});
  };

  const handleCloseModal = () => {
    setActiveArticleModal(null);
    setLinkCopied(false);
    if (slug) {
      navigate('/blog', { replace: true });
    }
  };

  const handleCopyArticleLink = async () => {
    if (!activeArticleModal) return;
    const articlePath = activeArticleModal.slug
      ? `/blog/${activeArticleModal.slug}`
      : window.location.pathname;
    const shareUrl = `${window.location.origin}${articlePath}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleArticleClick = async (art) => {
    if (!art) return;
    setActiveArticleModal(art);
    recordArticleView(art);
    window.scrollTo?.({ top: 0, behavior: 'smooth' });

    // Sync URL to /blog/:slug if not already matching
    if (art.slug && slug !== art.slug) {
      navigate(`/blog/${art.slug}`, { replace: false });
    }

    // If body or content isn't loaded (e.g. pruned in listing endpoint), fetch full article
    if (!art.body && !art.content) {
      try {
        const id = art.slug || art.articleId || art.id || art._id;
        const res = await fetch(`${API_BASE}/articles/${encodeURIComponent(id)}`);
        if (res.ok) {
          const fullArt = await res.json();
          setActiveArticleModal((current) =>
            current &&
            (current.id === art.id ||
              current.slug === art.slug ||
              current._id === art._id)
              ? { ...current, ...fullArt }
              : current
          );
        }
      } catch {
        // Fallback silently to existing preview
      }
    }
  };

  // Handle /blog/:slug URL path
  useEffect(() => {
    if (!slug) return;
    const found =
      articles.find(
        (a) =>
          a.slug === slug ||
          a.id === slug ||
          a.articleId === slug
      ) ||
      (featuredArticle &&
      (featuredArticle.slug === slug ||
        featuredArticle.id === slug ||
        featuredArticle.articleId === slug)
        ? featuredArticle
        : null);

    if (found) {
      setTimeout(() => handleArticleClick(found), 0);
    } else {
      fetch(`${API_BASE}/articles/${encodeURIComponent(slug)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((art) => {
          if (art) {
            setActiveArticleModal(art);
            recordArticleView(art);
          }
        })
        .catch(() => {});
    }
  }, [slug, articles, featuredArticle]);

  // Handle ?category= URL param — map to a known BlogFilters key
  useEffect(() => {
    const categoryParam = searchParams.get('category');
    if (categoryParam) {
      const normalised = categoryParam.toLowerCase();
      const mapped =
        CATEGORY_PARAM_MAP[normalised] ||
        CATEGORY_PARAM_MAP[normalised.replace(/\+/g, ' ')] ||
        null;
      if (mapped) {
        dispatch(setSelectedCategory(mapped));
      }
    }
  }, [searchParams, dispatch]);

  // Handle ?article= URL param — open the matching article in the reader modal
  useEffect(() => {
    const articleParam = searchParams.get('article');
    if (!articleParam) return;
    const target = articles.find(
      (a) =>
        String(a.id) === articleParam ||
        a.slug === articleParam ||
        a.title?.toLowerCase().includes(articleParam.toLowerCase())
    );
    if (target) {
      // Defer to avoid synchronous setState-in-effect lint warning
      setTimeout(() => handleArticleClick(target), 0);
    } else if (
      featuredArticle &&
      (articleParam === 'featured-flagship-1' ||
        String(featuredArticle.id) === articleParam ||
        featuredArticle.slug === articleParam ||
        featuredArticle.title?.toLowerCase().includes(articleParam.toLowerCase()))
    ) {
      setTimeout(() => handleArticleClick(featuredArticle), 0);
    }
  }, [searchParams, articles, featuredArticle]);

  useEffect(() => {
    dispatch(fetchArticles());
    dispatch(fetchFeaturedArticle());
    dispatch(fetchResearchers());
  }, [dispatch]);

  const isActiveFeaturedArticle = (art) => {
    if (!art || !featuredArticle) return false;
    if (featuredArticle.slug && art.slug && art.slug === featuredArticle.slug) {
      return true;
    }
    if (featuredArticle.id && art.id && String(art.id) === String(featuredArticle.id)) {
      return true;
    }
    return false;
  };

  // Filter articles dynamically
  const filteredArticles = articles.filter((art) => {
    if (isActiveFeaturedArticle(art)) return false;

    // Map CMS categories into BlogFilters pills so newly published CMS blogs appear under matching pills
    const isTalentStrategyFilter = selectedCategory === 'Talent Strategy';
    const talentStrategyAdjacent =
      isTalentStrategyFilter &&
      (art.category === 'IT Job Market Reports' ||
        art.category === 'Recruitment Operations' ||
        art.category === 'Workforce Culture' ||
        art.category === 'Hiring & Talent' ||
        art.category === 'Talent Engineering' ||
        art.category === 'Talent Management' ||
        art.category === 'Career Guidance' ||
        art.category === 'Industry Insights' ||
        art.badge === 'Market Report' ||
        art.badge === 'Talent Ops Audit' ||
        art.badge === 'AI Recruitment');

    const isAiTechAdjacent =
      selectedCategory === 'AI & Tech Trends' &&
      (art.category === 'Tech & AI' || art.badge === 'Tech & AI');

    const isGccAdjacent =
      selectedCategory === 'GCC Economics' &&
      (art.category === 'GCC Strategy' ||
        art.category === 'Global Delivery' ||
        art.badge === 'Global Delivery');

    const isCaseStudiesAdjacent =
      selectedCategory === 'Case Studies' &&
      (art.category === 'Case Study' ||
        art.category === 'Client Success' ||
        art.category === 'Enterprise Delivery' ||
        art.category === 'Benchmarks' ||
        art.badge === 'Case Study');

    const matchesCategory =
      selectedCategory === 'all' ||
      selectedCategory === 'All' ||
      selectedCategory === 'All Insights' ||
      selectedCategory.startsWith('All Insights') ||
      art.category === selectedCategory ||
      art.badge === selectedCategory ||
      talentStrategyAdjacent ||
      isAiTechAdjacent ||
      isGccAdjacent ||
      isCaseStudiesAdjacent;

    const matchesSearch =
      searchQuery.trim() === '' ||
      (art.title || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (art.excerpt || art.summary || '')
        .toLowerCase()
        .includes(searchQuery.toLowerCase()) ||
      (art.author?.name || '').toLowerCase().includes(searchQuery.toLowerCase());

    return matchesCategory && matchesSearch;
  });

  const paginatedArticles = filteredArticles.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const totalInsightsCount = articles.filter((art) => !isActiveFeaturedArticle(art)).length;

  return (
    <div className="BlogPage-wrapper">
      <Helmet>
        <title>Insights & Blog | Thinkwires — Tech Talent & Engineering Trends</title>
        <meta
          name="description"
          content="Explore insights, hiring strategies, engineering culture, and global workforce intelligence from the Thinkwires engineering team."
        />
        <meta
          property="og:title"
          content="Engineering Insights & Tech Trends | Thinkwires"
        />
        <meta
          property="og:description"
          content="Explore insights, hiring strategies, engineering culture, and global workforce intelligence from the Thinkwires engineering team."
        />
        <meta property="og:image" content="https://thinkwires.com/og-image.jpg" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta
          name="twitter:title"
          content="Engineering Insights & Tech Trends | Thinkwires"
        />
        <meta
          name="twitter:description"
          content="Explore insights, hiring strategies, engineering culture, and global workforce intelligence from the Thinkwires engineering team."
        />
        <meta name="twitter:image" content="https://thinkwires.com/og-image.jpg" />
      </Helmet>
      <Navbar />

      {activeArticleModal ? (
        <main className="BlogPage-fullReader">
          <div className="BlogPage-fullReaderContainer">
            <div className="BlogPage-fullReaderTopBar">
              <button
                type="button"
                onClick={handleCloseModal}
                className="BlogPage-fullReaderBackBtn"
              >
                ← Back to All Insights
              </button>
              <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                <button
                  onClick={() => dispatch(toggleBookmark(activeArticleModal.id))}
                  className="BlogPage-modalBookmarkBtn"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                  }}
                >
                  <StarIcon
                    size={14}
                    filled={bookmarkedArticles.includes(activeArticleModal.id)}
                    color="currentColor"
                  />
                  <span>
                    {bookmarkedArticles.includes(activeArticleModal.id)
                      ? 'Bookmarked'
                      : 'Bookmark'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyArticleLink}
                  className="BlogPage-modalBookmarkBtn"
                >
                  <span>{linkCopied ? 'Link Copied' : 'Share Link'}</span>
                </button>
              </div>
            </div>

            <article className="BlogPage-fullReaderArticle">
              <div className="BlogPage-modalHeader">
                <span className="BlogPage-modalCategory">
                  {activeArticleModal.badge || activeArticleModal.category}
                </span>
                <h1 className="BlogPage-fullReaderTitle">{activeArticleModal.title}</h1>
                <div className="BlogPage-modalAuthor">
                  {activeArticleModal.author?.avatar ? (
                    <img
                      src={activeArticleModal.author.avatar}
                      alt={activeArticleModal.author.name}
                    />
                  ) : (
                    <div className="FigmaBlogCard-initialsBubble">
                      {activeArticleModal.author?.initials || 'TW'}
                    </div>
                  )}
                  <div>
                    <strong>{activeArticleModal.author?.name}</strong> •{' '}
                    {activeArticleModal.author?.role || activeArticleModal.subCategory || 'Contributor'}
                    <div
                      style={{
                        fontSize: '0.8rem',
                        color: 'var(--color-outline)',
                      }}
                    >
                      Published on{' '}
                      {activeArticleModal.publishedAt
                        ? new Date(activeArticleModal.publishedAt).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })
                        : 'Recent'}{' '}
                      • {activeArticleModal.readTime || '4 min read'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Featured Image Banner */}
              <div
                style={{
                  marginBottom: '2rem',
                  borderRadius: '16px',
                  overflow: 'hidden',
                  backgroundColor: '#0f172a',
                }}
              >
                <img
                  src={resolveArticleImage(activeArticleModal)}
                  alt={activeArticleModal.title}
                  style={{
                    width: '100%',
                    maxHeight: '520px',
                    objectFit: 'contain',
                    objectPosition: 'center',
                    display: 'block',
                  }}
                  onError={(e) => {
                    e.target.onerror = null;
                    e.target.src = FALLBACK_BLOG_IMAGES[0];
                  }}
                />
              </div>

              <div className="BlogPage-modalBody">
                {activeArticleModal.body || activeArticleModal.content ? (
                  <>
                    {(activeArticleModal.excerpt || activeArticleModal.summary) && (
                      <p
                        style={{
                          fontSize: '1.15rem',
                          fontWeight: '500',
                          color: 'var(--color-on-surface)',
                          lineHeight: '1.75',
                          marginBottom: '1.75rem',
                        }}
                      >
                        {activeArticleModal.excerpt || activeArticleModal.summary}
                      </p>
                    )}
                    {renderArticleContent(activeArticleModal.body || activeArticleModal.content)}
                  </>
                ) : activeArticleModal.excerpt || activeArticleModal.summary ? (
                  <p
                    style={{
                      lineHeight: '1.8',
                      color: 'var(--color-on-surface-variant)',
                      fontSize: '1.05rem',
                      whiteSpace: 'pre-line',
                    }}
                  >
                    {activeArticleModal.excerpt || activeArticleModal.summary}
                  </p>
                ) : (
                  <p
                    style={{
                      lineHeight: '1.8',
                      color: 'var(--color-on-surface-variant)',
                      fontStyle: 'italic',
                    }}
                  >
                    No content available for this article.
                  </p>
                )}
              </div>

              <div className="BlogPage-modalFooter">
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <button
                    onClick={() => dispatch(toggleBookmark(activeArticleModal.id))}
                    className="BlogPage-modalBookmarkBtn"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                    }}
                  >
                    <StarIcon
                      size={14}
                      filled={bookmarkedArticles.includes(activeArticleModal.id)}
                      color="currentColor"
                    />
                    <span>
                      {bookmarkedArticles.includes(activeArticleModal.id)
                        ? 'Bookmarked'
                        : 'Bookmark Article'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyArticleLink}
                    className="BlogPage-modalBookmarkBtn"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                    }}
                  >
                    <span>{linkCopied ? 'Link Copied' : 'Share Link'}</span>
                  </button>
                </div>
                <button
                  onClick={handleCloseModal}
                  className="BlogPage-modalDoneBtn"
                >
                  Back to All Insights
                </button>
              </div>
            </article>
          </div>
        </main>
      ) : (
        <main className="BlogPage-main">
          {/* 1. Hero Section */}
          <BlogHero />

          <Suspense fallback={<BlogSectionLoader />}>
            {/* 2. Featured Flagship Paper */}
            <FeaturedArticle
              article={featuredArticle}
              isBookmarked={bookmarkedArticles.includes(featuredArticle?.id)}
              onBookmarkToggle={(id) => dispatch(toggleBookmark(id))}
              onReadClick={handleArticleClick}
            />

            {/* 3. Figma Category Filter Bar */}
            <BlogFilters
              searchQuery={searchQuery}
              setSearchQuery={(q) => dispatch(setSearchQuery(q))}
              selectedCategory={selectedCategory}
              setSelectedCategory={(cat) => dispatch(setSelectedCategory(cat))}
              totalResults={filteredArticles.length}
              totalArticles={totalInsightsCount}
            />

            {/* 4. Articles Grid & Pagination */}
            <section className="BlogPage-gridSection blog-container">
              <BlogGrid
                articles={paginatedArticles}
                isLoading={status === 'loading'}
                bookmarkedArticles={bookmarkedArticles}
                onBookmarkToggle={(id) => dispatch(toggleBookmark(id))}
                onReadClick={handleArticleClick}
                onResetFilters={() => {
                  dispatch(setSearchQuery(''));
                  dispatch(setSelectedCategory('all'));
                }}
              />

              <BlogPagination
                currentPage={currentPage}
                totalItems={filteredArticles.length}
                itemsPerPage={itemsPerPage}
                onPageChange={(page) => dispatch(setCurrentPage(page))}
              />
            </section>

            {/* 5. Our Research Collective */}
            <ResearchCollective researchers={researchers} />

            <NewsletterCTA
              isSubmitted={newsletterSubmitted}
              onSubmit={(data) => dispatch(subscribeNewsletter(data))}
            />

            {/* 7. Industry Trend Contact Banner */}
            <ContactCTA />
          </Suspense>
        </main>
      )}

      {/* 8. Footer */}
      <Footer />
    </div>
  );
};

export default BlogPage;
