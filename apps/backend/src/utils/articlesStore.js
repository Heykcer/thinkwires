import mongoose from 'mongoose';
import Article from '../models/article.mongo.model.js';
import { loadSeedJson } from './seedLoader.js';

const isMongoActive = () => mongoose.connection.readyState === 1;

// Load seed data from both admin and mock seed files
const adminSeed = loadSeedJson('adminSeedData.json', {}) || {};
const mockSeed = loadSeedJson('mockData.json', {}) || {};

const initialAdminArticles = Array.isArray(adminSeed.articles)
  ? adminSeed.articles
  : [];
const initialMockArticles = Array.isArray(mockSeed.articlesData)
  ? mockSeed.articlesData
  : [];
const initialFeaturedMock = mockSeed.featuredArticleData || null;

// Build a unified initial in-memory articles list
const seedMap = new Map();

// Helper to normalize article record
const normalizeArticle = (art, isFeatured = false) => {
  const cleanId = art.id || art.articleId || `art_${Date.now()}`;
  const cleanSlug =
    art.slug ||
    (art.title
      ? art.title
          .toLowerCase()
          .trim()
          .replace(/[^a-z0-9-_]/g, '-')
          .replace(/-+/g, '-')
      : `article-${Date.now()}`);

  const authorObj =
    typeof art.author === 'object' && art.author !== null
      ? art.author
      : { name: typeof art.author === 'string' ? art.author : 'Thinkwires Team' };

  const authorName = authorObj.name || 'Thinkwires Team';
  const authorRole = authorObj.role || 'Contributor';
  const authorAvatar = authorObj.avatar || authorObj.imageUrl || '';
  const authorInitials =
    authorObj.initials ||
    authorName
      .split(' ')
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();

  const bodyText = art.body || art.content || art.excerpt || art.summary || '';
  const wordCount = bodyText.split(/\s+/).filter(Boolean).length;
  const readTimeCalc = `${Math.max(2, Math.ceil(wordCount / 150))} min read`;

  const FALLBACK_IMAGES = [
    'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1573164713988-8665fc963095?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1551836022-d5d88e9218df?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1504384308090-c894fdcc538d?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=800&q=80',
  ];

  const rawCover = art.featuredImageUrl || art.imageUrl || art.image || '';
  const isInvalidCover =
    !rawCover ||
    rawCover.startsWith('/storage/blogs/') ||
    rawCover.startsWith('file:///') ||
    /^[a-zA-Z]:\\/.test(rawCover);

  let hash = 0;
  for (let i = 0; i < String(cleanId).length; i += 1) {
    hash = (hash * 31 + String(cleanId).charCodeAt(i)) >>> 0;
  }
  const coverImage = isInvalidCover
    ? FALLBACK_IMAGES[hash % FALLBACK_IMAGES.length]
    : rawCover;

  return {
    id: cleanId,
    articleId: cleanId,
    title: art.title || 'Untitled Article',
    slug: cleanSlug,
    summary: art.summary || art.excerpt || '',
    excerpt: art.excerpt || art.summary || '',
    body: art.body || art.content || art.summary || '',
    featured: Boolean(art.featured || isFeatured),
    category: art.category || 'Industry Insights',
    badge: art.badge || art.category || 'Industry Insights',
    badgeBg: art.badgeBg || '#dbeafe',
    badgeColor: art.badgeColor || '#1e40af',
    subCategory: art.subCategory || art.category || 'Insights',
    author: {
      name: authorName,
      role: authorRole,
      avatar: authorAvatar,
      initials: authorInitials,
    },
    featuredImageUrl: coverImage,
    imageUrl: coverImage,
    tags: Array.isArray(art.tags)
      ? art.tags
      : typeof art.tags === 'string'
        ? art.tags.split(',').map((t) => t.trim()).filter(Boolean)
        : ['Tech', 'Insights'],
    readTime: art.readTime || readTimeCalc,
    viewsCount: Number(art.viewsCount) || 0,
    status: art.status || 'published',
    publishedAt:
      art.publishedAt ||
      (art.status === 'published' ? new Date().toISOString() : null),
    createdAt: art.createdAt || new Date().toISOString(),
    updatedAt: art.updatedAt || new Date().toISOString(),
  };
};

// Insert featured article if available
if (initialFeaturedMock) {
  const norm = normalizeArticle(initialFeaturedMock, true);
  seedMap.set(norm.slug, norm);
}

// Insert admin seed articles
for (const art of initialAdminArticles) {
  const norm = normalizeArticle(art, Boolean(art.featured));
  seedMap.set(norm.slug, norm);
}

// Insert mock articles if not already present
for (const art of initialMockArticles) {
  const norm = normalizeArticle(art, Boolean(art.featured));
  if (!seedMap.has(norm.slug)) {
    seedMap.set(norm.slug, norm);
  }
}

// Master in-memory articles collection
export let inMemoryArticles = Array.from(seedMap.values());

const getArticleTimestamp = (art) => {
  if (!art) return 0;
  const candidates = [art.publishedAt, art.createdAt, art.updatedAt];
  for (const val of candidates) {
    if (!val) continue;
    const ts = val instanceof Date ? val.getTime() : Date.parse(String(val));
    if (Number.isFinite(ts) && ts > 0) {
      return ts;
    }
  }
  return 0;
};

const sortArticlesByNewest = (list = []) =>
  [...list].sort((a, b) => getArticleTimestamp(b) - getArticleTimestamp(a));

const buildIdOrSlugQuery = (idOrSlug) => {
  const isObjectId = mongoose.isValidObjectId(idOrSlug);
  return isObjectId
    ? { $or: [{ _id: idOrSlug }, { slug: idOrSlug }, { articleId: idOrSlug }] }
    : { $or: [{ slug: idOrSlug }, { articleId: idOrSlug }] };
};

/**
 * Get all published articles with search and category filters.
 * In MongoDB mode: queries MongoDB.
 * Fallback / In-Memory mode: uses inMemoryArticles.
 */
export const getAllArticles = async ({ q, category, status = 'published' } = {}) => {
  let source = [];

  if (isMongoActive()) {
    try {
      const query =
        status === 'All'
          ? { isDeleted: { $ne: true } }
          : { status, isDeleted: { $ne: true } };
      const dbArticles = await Article.find(query)
        .select('-body -content')
        .sort({ createdAt: -1, updatedAt: -1 })
        .limit(200)
        .lean();

      if (dbArticles && dbArticles.length > 0) {
        source = dbArticles.map((a) => ({
          ...a,
          id: a.articleId || a.slug || String(a._id),
        }));
      }
    } catch (err) {
      console.warn('[ArticlesStore] MongoDB read warning:', err.message);
    }
  }

  // Fallback to in-memory if MongoDB returned no articles or is offline
  if (source.length === 0) {
    source = status === 'All'
      ? [...inMemoryArticles]
      : inMemoryArticles.filter((a) => a.status === status);
  }

  let filtered = sortArticlesByNewest(source);

  if (q && q.trim() !== '') {
    const query = q.trim().toLowerCase();
    filtered = filtered.filter(
      (art) =>
        (art.title && art.title.toLowerCase().includes(query)) ||
        (art.summary && art.summary.toLowerCase().includes(query)) ||
        (art.excerpt && art.excerpt.toLowerCase().includes(query)) ||
        (art.author?.name && art.author.name.toLowerCase().includes(query)) ||
        (art.category && art.category.toLowerCase().includes(query)) ||
        (art.tags && art.tags.some((t) => t.toLowerCase().includes(query)))
    );
  }

  if (
    category &&
    category !== 'all' &&
    category !== 'All' &&
    !category.startsWith('All Insights')
  ) {
    const catLower = category.toLowerCase();
    filtered = filtered.filter(
      (art) =>
        (art.category && art.category.toLowerCase() === catLower) ||
        (art.badge && art.badge.toLowerCase() === catLower) ||
        (art.subCategory && art.subCategory.toLowerCase() === catLower)
    );
  }

  return filtered;
};

/**
 * Get the Featured Blog article.
 * Logic:
 * 1. Return article marked with featured: true and status: 'published'.
 * 2. If NO article is marked featured, fallback to the LATEST published article.
 */
export const getFeaturedArticle = async () => {
  if (isMongoActive()) {
    try {
      // 1. Check for explicitly featured published articles (sorted accurately by Date timestamp)
      const featuredList = await Article.find({
        featured: true,
        status: 'published',
        isDeleted: { $ne: true },
      })
        .sort({ createdAt: -1, updatedAt: -1 })
        .limit(20)
        .lean();

      let feat = featuredList.length > 0 ? sortArticlesByNewest(featuredList)[0] : null;

      // 2. Fallback: return the latest published article if none is marked featured
      if (!feat) {
        const publishedList = await Article.find({
          status: 'published',
          isDeleted: { $ne: true },
        })
          .sort({ createdAt: -1, updatedAt: -1 })
          .limit(50)
          .lean();
        feat = publishedList.length > 0 ? sortArticlesByNewest(publishedList)[0] : null;
      }

      if (feat) {
        return {
          ...feat,
          id: feat.articleId || feat.slug || String(feat._id),
          imageUrl: feat.featuredImageUrl || feat.imageUrl || '/images/about-philosophy.jpg',
        };
      }
    } catch (err) {
      console.warn('[ArticlesStore] Featured MongoDB read warning:', err.message);
    }
  }

  // In-memory fallback
  const published = sortArticlesByNewest(
    inMemoryArticles.filter((a) => a.status === 'published')
  );
  const feat = published.find((a) => a.featured === true);
  if (feat) {
    return feat;
  }

  // If no article is marked featured, return latest published
  if (published.length > 0) {
    return published[0];
  }

  return inMemoryArticles[0] || null;
};

/**
 * Get an article by slug, articleId, or MongoDB _id.
 * Includes full body and content.
 */
export const getArticleByIdOrSlug = async (idOrSlug) => {
  if (!idOrSlug) return null;

  if (isMongoActive()) {
    try {
      const isObjectId = mongoose.isValidObjectId(idOrSlug);
      const baseQuery = isObjectId
        ? { $or: [{ _id: idOrSlug }, { slug: idOrSlug }, { articleId: idOrSlug }] }
        : { $or: [{ slug: idOrSlug }, { articleId: idOrSlug }] };
      const query = { $and: [baseQuery, { isDeleted: { $ne: true } }] };

      const dbArt = await Article.findOne(query).lean();
      if (dbArt) {
        return {
          ...dbArt,
          id: dbArt.articleId || dbArt.slug || dbArt._id,
          imageUrl: dbArt.featuredImageUrl || dbArt.imageUrl || '/images/about-philosophy.jpg',
        };
      }
    } catch (err) {
      console.warn('[ArticlesStore] Article by ID/slug MongoDB read warning:', err.message);
    }
  }

  // In-memory fallback
  const found = inMemoryArticles.find(
    (a) =>
      a.id === idOrSlug ||
      a.articleId === idOrSlug ||
      a.slug === idOrSlug ||
      String(a._id) === idOrSlug
  );

  return found || null;
};

/**
 * Atomically increment an article's viewsCount by 1 (MongoDB + in-memory fallback).
 */
export const incrementArticleViewCount = async (idOrSlug) => {
  if (!idOrSlug) return null;

  if (isMongoActive()) {
    try {
      const isObjectId = /^[a-f0-9]{24}$/i.test(String(idOrSlug));
      const baseQuery = isObjectId
        ? { $or: [{ _id: idOrSlug }, { slug: idOrSlug }, { articleId: idOrSlug }] }
        : { $or: [{ slug: idOrSlug }, { articleId: idOrSlug }] };
      const query = { $and: [baseQuery, { isDeleted: { $ne: true } }] };

      const updated = await Article.findOneAndUpdate(
        query,
        { $inc: { viewsCount: 1 } },
        { new: true }
      ).lean();
      if (updated) {
        return Number(updated.viewsCount) || 1;
      }
    } catch (err) {
      console.warn('[ArticlesStore] View count increment warning:', err.message);
    }
  }

  const found = inMemoryArticles.find(
    (a) =>
      a.id === idOrSlug ||
      a.articleId === idOrSlug ||
      a.slug === idOrSlug ||
      String(a._id) === idOrSlug
  );
  if (found) {
    found.viewsCount = (Number(found.viewsCount) || 0) + 1;
    return found.viewsCount;
  }

  return null;
};

/**
 * List all articles for the Admin CMS (includes drafts and full fields).
 */
export const getCmsArticles = async ({
  search,
  category,
  status,
  page = 1,
  limit = 50,
  skip = 0,
} = {}) => {
  let items = [];
  let total = 0;

  if (isMongoActive()) {
    try {
      const query = { isDeleted: { $ne: true } };
      if (category && category !== 'All') query.category = category;
      if (status && status !== 'All') query.status = status;
      if (search && search.trim() !== '') {
        const safeSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(safeSearch, 'i');
        query.$or = [{ title: regex }, { summary: regex }, { tags: regex }];
      }

      total = await Article.countDocuments(query);
      const dbItems = await Article.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean();

      if (dbItems && dbItems.length > 0) {
        items = dbItems.map((a) => ({
          ...a,
          id: a.articleId || a.slug || a._id,
        }));
      }
    } catch (err) {
      console.warn('[ArticlesStore] CMS articles MongoDB read warning:', err.message);
    }
  }

  if (items.length === 0 && total === 0) {
    const filtered = inMemoryArticles.filter((art) => {
      let match = true;
      if (search) {
        const s = search.toLowerCase();
        match =
          art.title.toLowerCase().includes(s) ||
          art.summary.toLowerCase().includes(s) ||
          (art.tags && art.tags.some((t) => t.toLowerCase().includes(s)));
      }
      if (match && category && category !== 'All') {
        match = art.category === category;
      }
      if (match && status && status !== 'All') {
        match = art.status === status;
      }
      return match;
    });
    total = filtered.length;
    items = filtered.slice(skip, skip + limit);
  }

  return { items, total };
};

const BASE64_IMAGE_DATA_URI_RE = /data:image\/[a-z0-9.+-]+;base64,/i;
const MAX_ARTICLE_BODY_BYTES = 500 * 1024; // 500 KB max article HTML/Markdown text

export const assertNoInlineBase64Images = (data = {}) => {
  const coverUrl = String(data.featuredImageUrl || data.imageUrl || '').trim();
  if (BASE64_IMAGE_DATA_URI_RE.test(coverUrl) || /^data:image\//i.test(coverUrl)) {
    const err = new Error(
      'Cover image must be uploaded via the image upload endpoint or provided as a URL. Base64 image data is not allowed in the article payload.'
    );
    err.statusCode = 400;
    throw err;
  }

  const authorObj = typeof data.author === 'object' && data.author !== null ? data.author : {};
  const avatarUrl = String(
    authorObj.avatar || authorObj.imageUrl || data.authorAvatar || ''
  ).trim();
  if (BASE64_IMAGE_DATA_URI_RE.test(avatarUrl) || /^data:image\//i.test(avatarUrl)) {
    const err = new Error(
      'Author photo must be uploaded via the image upload endpoint or provided as a URL. Base64 image data is not allowed in the article payload.'
    );
    err.statusCode = 400;
    throw err;
  }

  const bodyText = String(data.body || data.content || '');
  if (BASE64_IMAGE_DATA_URI_RE.test(bodyText)) {
    const err = new Error(
      'Inline Base64 images are not allowed in article content. Please upload images using the image uploader so they are stored as URLs.'
    );
    err.statusCode = 400;
    throw err;
  }

  if (Buffer.byteLength(bodyText, 'utf8') > MAX_ARTICLE_BODY_BYTES) {
    const err = new Error(
      'Article content exceeds the 500 KB text size limit. Please shorten the content or reference external media via URLs.'
    );
    err.statusCode = 413;
    throw err;
  }
};

export const normalizeArticleBody = (rawBody) => {
  if (!rawBody) return '';
  let content = String(rawBody).trim();
  if (!content) return '';

  if (/<[a-z][\s\S]*>/i.test(content)) {
    content = content
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
      .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
      .replace(/\son\w+\s*=\s*(['"]).*?\1/gi, '')
      .replace(/javascript:/gi, '')
      .replace(
        /<img[^>]*\ssrc\s*=\s*(['"])(?:file:\/\/\/|[a-zA-Z]:\\)[^'"]*\1[^>]*>/gi,
        ''
      )
      .replace(
        /<p[^>]*>(?:\s|&nbsp;|<br\s*\/?>|<strong[^>]*>(?:\s|&nbsp;|<br\s*\/?>)*<\/strong>)*<\/p>/gi,
        ''
      )
      .replace(/(<br\s*\/?>\s*){3,}/gi, '<br />')
      .trim();
  } else {
    content = content.replace(/\n{4,}/g, '\n\n\n').trim();
  }

  return content;
};

/**
 * Create a new article.
 * Saves to both in-memory store and MongoDB if active.
 */
export const createArticle = async (data, user = null) => {
  assertNoInlineBase64Images(data);

  const {
    title,
    slug,
    summary,
    body,
    author,
    authorName,
    authorRole,
    authorAvatar,
    category,
    featuredImageUrl,
    tags,
    status,
    featured,
    readTime,
  } = data;

  if (!title || !summary || !body) {
    throw new Error('Article title, short summary, and full content are required.');
  }

  const normalizedBody = normalizeArticleBody(body);
  if (!normalizedBody) {
    throw new Error('Article content cannot be empty.');
  }

  const cleanSlug = (slug || title)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || `article-${Date.now()}`;

  // Check for duplicate slug in memory or active MongoDB documents
  const duplicateInMem = inMemoryArticles.some((a) => a.slug === cleanSlug);
  if (duplicateInMem) {
    const err = new Error(`An article with the web address '${cleanSlug}' already exists.`);
    err.statusCode = 409;
    throw err;
  }

  if (isMongoActive()) {
    const existingDb = await Article.findOne({ slug: cleanSlug }).lean();
    if (existingDb) {
      if (existingDb.isDeleted) {
        // Release unique slug from soft-deleted record so authors can reuse clean slugs
        await Article.updateOne(
          { _id: existingDb._id },
          { $set: { slug: `${cleanSlug}-deleted-${Date.now()}` } }
        );
      } else {
        const err = new Error(`An article with the web address '${cleanSlug}' already exists.`);
        err.statusCode = 409;
        throw err;
      }
    }
  }

  const tagsArray = Array.isArray(tags)
    ? tags
    : typeof tags === 'string'
      ? tags.split(',').map((t) => t.trim()).filter(Boolean)
      : ['Tech', 'Insights'];

  const authorObj = typeof author === 'object' && author !== null ? author : {};
  const resolvedName =
    authorObj.name ||
    authorName ||
    (typeof author === 'string' ? author : '') ||
    user?.name ||
    'Thinkwires Team';
  const resolvedRole =
    authorObj.role || authorRole || 'Technology Specialist';
  const resolvedAvatar =
    authorObj.avatar || authorObj.imageUrl || authorAvatar || '';
  const resolvedInitials =
    authorObj.initials ||
    resolvedName
      .split(' ')
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();

  const isFeatured = Boolean(featured);
  const resolvedStatus = status || 'published';
  const isPublished = resolvedStatus === 'published';

  // If this article is marked featured, un-feature older featured articles
  if (isFeatured) {
    inMemoryArticles.forEach((a) => {
      a.featured = false;
    });
    if (isMongoActive()) {
      await Article.updateMany({ featured: true }, { $set: { featured: false } });
    }
  }

  const wordCount = normalizedBody.split(/\s+/).filter(Boolean).length;
  const calculatedReadTime =
    readTime || `${Math.max(2, Math.ceil(wordCount / 150))} min read`;

  const coverImage = featuredImageUrl || '/images/about-philosophy.jpg';
  const nowTs = Date.now();
  const generatedId = `art_${nowTs}`;
  const nowIso = new Date(nowTs).toISOString();

  const newArticle = {
    id: generatedId,
    articleId: generatedId,
    title: title.trim(),
    slug: cleanSlug,
    summary: summary.trim(),
    excerpt: summary.trim(),
    body: normalizedBody,
    author: {
      name: resolvedName,
      role: resolvedRole,
      avatar: resolvedAvatar,
      initials: resolvedInitials,
    },
    category: category || 'Industry Insights',
    badge: category || 'Industry Insights',
    badgeBg: '#dbeafe',
    badgeColor: '#1e40af',
    subCategory: tagsArray[0] || category || 'Insights',
    featuredImageUrl: coverImage,
    imageUrl: coverImage,
    tags: tagsArray,
    readTime: calculatedReadTime,
    viewsCount: 0,
    featured: isFeatured,
    status: resolvedStatus,
    publishedAt: isPublished ? nowIso : null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  if (isMongoActive()) {
    const { id: _omitId, _id: _omitMongoId, ...mongoPayload } = newArticle;
    const createdDoc = await Article.create(mongoPayload);
    const createdObj = createdDoc.toObject();
    newArticle._id = createdObj._id;
  }

  // Add to the front of in-memory list after persistent write succeeds
  inMemoryArticles.unshift(newArticle);

  return newArticle;
};

/**
 * Update an existing article.
 */
export const updateArticle = async (idOrSlug, updates) => {
  assertNoInlineBase64Images(updates);
  if (updates.body !== undefined) {
    updates.body = normalizeArticleBody(updates.body);
  }
  if (updates.content !== undefined) {
    updates.content = normalizeArticleBody(updates.content);
  }

  let idx = inMemoryArticles.findIndex(
    (a) =>
      a.id === idOrSlug ||
      a.articleId === idOrSlug ||
      a.slug === idOrSlug ||
      String(a._id) === idOrSlug
  );

  let dbRecord = null;
  if (isMongoActive()) {
    const query = { $and: [buildIdOrSlugQuery(idOrSlug), { isDeleted: { $ne: true } }] };
    dbRecord = await Article.findOne(query).lean();
  }

  if (idx === -1 && !dbRecord) {
    throw new Error('Article not found.');
  }

  const baseArticle = idx !== -1 ? inMemoryArticles[idx] : dbRecord;

  if (updates.tags && typeof updates.tags === 'string') {
    updates.tags = updates.tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
  }

  // Handle author updates
  if (
    updates.author !== undefined ||
    updates.authorName !== undefined ||
    updates.authorRole !== undefined ||
    updates.authorAvatar !== undefined
  ) {
    const currentAuthor = baseArticle.author || {};
    const authorObj =
      typeof updates.author === 'object' && updates.author !== null
        ? updates.author
        : {};
    const resolvedName =
      authorObj.name ||
      updates.authorName ||
      currentAuthor.name ||
      'Thinkwires Team';
    const resolvedRole =
      authorObj.role ||
      updates.authorRole ||
      currentAuthor.role ||
      'Technology Specialist';
    const resolvedAvatar =
      authorObj.avatar !== undefined
        ? authorObj.avatar
        : updates.authorAvatar !== undefined
          ? updates.authorAvatar
          : currentAuthor.avatar || '';
    const resolvedInitials =
      authorObj.initials ||
      resolvedName
        .split(' ')
        .map((w) => w[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();

    updates.author = {
      name: resolvedName,
      role: resolvedRole,
      avatar: resolvedAvatar,
      initials: resolvedInitials,
    };
  }

  // Handle featured exclusivity
  if (updates.featured === true) {
    inMemoryArticles.forEach((a, i) => {
      if (i !== idx) a.featured = false;
    });
    if (isMongoActive()) {
      await Article.updateMany(
        { featured: true, slug: { $ne: baseArticle.slug } },
        { $set: { featured: false } }
      );
    }
  }

  // Handle image field mirror
  if (updates.featuredImageUrl) {
    updates.imageUrl = updates.featuredImageUrl;
  }

  // Handle publishing date
  if (updates.status === 'published' && !baseArticle.publishedAt) {
    updates.publishedAt = new Date().toISOString();
  }

  updates.updatedAt = new Date().toISOString();

  let updatedRecord = { ...baseArticle, ...updates };
  if (idx !== -1) {
    inMemoryArticles[idx] = updatedRecord;
  }

  if (isMongoActive()) {
    const query = { $and: [buildIdOrSlugQuery(idOrSlug), { isDeleted: { $ne: true } }] };
    const { id: _omitId, _id: _omitMongoId, ...mongoUpdates } = updates;
    const saved = await Article.findOneAndUpdate(query, mongoUpdates, { new: true }).lean();
    if (saved) {
      updatedRecord = { ...saved, id: saved.articleId || saved.slug || String(saved._id) };
    }
  }

  return updatedRecord;
};

/**
 * Toggle publish / draft status.
 */
export const togglePublishArticle = async (idOrSlug) => {
  const idx = inMemoryArticles.findIndex(
    (a) =>
      a.id === idOrSlug ||
      a.articleId === idOrSlug ||
      a.slug === idOrSlug ||
      String(a._id) === idOrSlug
  );

  let dbRecord = null;
  if (isMongoActive()) {
    const query = { $and: [buildIdOrSlugQuery(idOrSlug), { isDeleted: { $ne: true } }] };
    dbRecord = await Article.findOne(query).lean();
  }

  if (idx === -1 && !dbRecord) {
    throw new Error('Article not found.');
  }

  const baseArticle = idx !== -1 ? inMemoryArticles[idx] : dbRecord;
  const currentStatus = baseArticle.status;
  const newStatus = currentStatus === 'published' ? 'draft' : 'published';
  const nextUpdatedAt = new Date().toISOString();
  const nextPublishedAt =
    newStatus === 'published' && !baseArticle.publishedAt
      ? nextUpdatedAt
      : baseArticle.publishedAt;

  if (idx !== -1) {
    inMemoryArticles[idx].status = newStatus;
    inMemoryArticles[idx].updatedAt = nextUpdatedAt;
    inMemoryArticles[idx].publishedAt = nextPublishedAt;
  }

  let updatedArticle = idx !== -1
    ? inMemoryArticles[idx]
    : { ...baseArticle, status: newStatus, updatedAt: nextUpdatedAt, publishedAt: nextPublishedAt };

  if (isMongoActive()) {
    const query = { $and: [buildIdOrSlugQuery(idOrSlug), { isDeleted: { $ne: true } }] };
    const saved = await Article.findOneAndUpdate(
      query,
      {
        status: newStatus,
        publishedAt: nextPublishedAt,
        updatedAt: nextUpdatedAt,
      },
      { new: true }
    ).lean();
    if (saved) {
      updatedArticle = { ...saved, id: saved.articleId || saved.slug || String(saved._id) };
    }
  }

  return { article: updatedArticle, newStatus };
};

/**
 * Delete an article.
 */
export const deleteArticle = async (idOrSlug) => {
  const idx = inMemoryArticles.findIndex(
    (a) =>
      a.id === idOrSlug ||
      a.articleId === idOrSlug ||
      a.slug === idOrSlug ||
      String(a._id) === idOrSlug
  );

  let dbRecord = null;
  if (isMongoActive()) {
    const query = { $and: [buildIdOrSlugQuery(idOrSlug), { isDeleted: { $ne: true } }] };
    dbRecord = await Article.findOne(query).lean();
  }

  if (idx === -1 && !dbRecord) {
    throw new Error('Article not found.');
  }

  const deleted = idx !== -1 ? inMemoryArticles.splice(idx, 1)[0] : dbRecord;

  if (isMongoActive()) {
    const query = { $and: [buildIdOrSlugQuery(idOrSlug), { isDeleted: { $ne: true } }] };
    // Soft-delete article record (SEC-DB-04)
    await Article.findOneAndUpdate(query, {
      $set: { isDeleted: true, deletedAt: new Date() },
    });
  }

  return deleted;
};

export default {
  getAllArticles,
  getFeaturedArticle,
  getArticleByIdOrSlug,
  getCmsArticles,
  createArticle,
  updateArticle,
  togglePublishArticle,
  deleteArticle,
};
