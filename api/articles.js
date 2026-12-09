const { getCollection } = require('./db');
const { isAuthorized, hasCredentials } = require('./admin-auth');

// Query params can arrive as arrays (?a=1&a=2); only ever use a single trimmed string.
const str = (v, max = 200) => (Array.isArray(v) ? v[0] : v ?? '').toString().trim().slice(0, max);
const escapeRegex = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function toExcerpt(r) {
    if (r.content) {
        const plain = r.content.replace(/<[^>]*>?/gm, '');
        const trimmed = plain.substring(0, 300);
        const lastSpace = trimmed.lastIndexOf(' ');
        r.excerpt = (lastSpace > 0 ? trimmed.substring(0, lastSpace) : trimmed) + (plain.length > 300 ? '...' : '');
    } else if (!r.excerpt) {
        r.excerpt = '';
    }
    delete r.content;
    return r;
}

// ── Input Validation & Sanitization ─────────────────────────────────────────
function validateAndSanitize(data) {
    if (!data.title?.trim()) throw new Error('Title is required');
    if (data.title.length > 500) throw new Error('Title exceeds 500 characters');
    if (data.content?.length > 600_000) throw new Error('Content too large (>600KB)');

    if (data.content) {
        data.content = data.content.replace(/<script[\s\S]*?<\/script>/gi, '');
    }

    const allowed = [
        'id', 'title', 'content', 'type', 'topic', 'source', 'prasang',
        'album', 'location', 'date', 'public', 'status', 'featured', 'author',
        'createdAt', 'updatedAt', 'category', 'excerpt'
    ];
    Object.keys(data).forEach(k => { if (!allowed.includes(k)) delete data[k]; });
    return data;
}

module.exports = async (req, res) => {
    try {
        const col = await getCollection('articles');
        const { method } = req;

        // ── GET  (public; admins see drafts and private items too) ──────
        if (method === 'GET') {
            const q = req.query || {};
            const type = str(q.type, 50);
            const album = str(q.album, 300);
            const search = str(q.search, 100);
            const category = str(q.category, 100);
            const sortBy = str(q.sortBy, 30);
            const specificId = str(q.id, 50);
            const status = str(q.status, 30);
            const compact = str(q.compact) === 'true';
            const limit = Math.min(Math.max(parseInt(str(q.limit), 10) || 0, 0), 200);
            const skip = Math.max(parseInt(str(q.continuationToken), 10) || 0, 0);

            const isAdmin = hasCredentials(req) && (await isAuthorized(req));

            const filter = {};
            if (type) filter.type = type;
            if (album) filter.album = album;
            if (specificId) filter.id = specificId;
            const and = [];
            if (search) {
                const rx = { $regex: escapeRegex(search), $options: 'i' };
                and.push({ $or: [{ title: rx }, { content: rx }] });
            }
            if (category) {
                // category/topic/prasang hold comma-separated ids, e.g. "atmiyata,seva".
                const rx = { $regex: `(^|,)\\s*${escapeRegex(category)}\\s*(,|$)` };
                and.push({ $or: [{ category: rx }, { topic: rx }, { prasang: rx }] });
            }
            if (and.length) filter.$and = and;
            if (isAdmin) {
                if (status) filter.status = status;
            } else {
                // Never expose drafts or private items to the public.
                filter.public = { $nin: [false, 'no'] };
                filter.status = { $ne: 'draft' };
            }

            const sorts = {
                createdAt_desc: { createdAt: -1 }, createdAt_asc: { createdAt: 1 },
                updatedAt_desc: { updatedAt: -1 }, updatedAt_asc: { updatedAt: 1 }
            };
            const sortObj = sorts[sortBy] || { id: -1 };

            if (isAdmin) {
                res.setHeader('Cache-Control', 'private, no-store');
            } else {
                const cacheSeconds = compact ? 300 : 60;
                res.setHeader('Cache-Control', `public, max-age=${cacheSeconds}, stale-while-revalidate=${cacheSeconds * 10}`);
            }
            res.setHeader('Vary', 'Authorization, X-Admin-Token');
            res.setHeader('Content-Type', 'application/json; charset=utf-8');

            // ?facets=topics → how many articles carry each topic/category tag,
            // so the home page only offers topics that actually have articles.
            if (str(q.facets) === 'topics') {
                const docs = await col.find(filter, { projection: { _id: 0, topic: 1, category: 1, type: 1 } }).toArray();
                const counts = {};
                for (const d of docs) {
                    if (d.type === 'paravani') continue;
                    const tags = new Set(`${d.topic || ''},${d.category || ''}`.split(',').map(s => s.trim()).filter(t => t && t !== 'other'));
                    for (const t of tags) counts[t] = (counts[t] || 0) + 1;
                }
                return res.json({ topics: counts });
            }

            let cursor = col.find(filter).sort(sortObj);
            if (limit > 0) cursor = cursor.skip(skip).limit(limit);
            let resources = await cursor.toArray();
            if (compact) resources = resources.map(toExcerpt);

            if (limit > 0) {
                const nextToken = resources.length === limit ? String(skip + limit) : null;
                // Total matching articles, sent with the first page only (for "N Articles" headings)
                const total = skip === 0 ? await col.countDocuments(filter) : undefined;
                return res.json({ items: resources, nextToken, total });
            }
            return res.json(resources);
        }

        // ── WRITE OPERATIONS — require auth ──────────────────────────────
        if (['POST', 'DELETE', 'PATCH'].includes(method)) {
            if (!(await isAuthorized(req))) {
                return res.status(401).send('Unauthorized: missing or invalid authentication');
            }
        }

        // ── POST (create / upsert article) ───────────────────────────────
        if (method === 'POST') {
            const articleData = validateAndSanitize(req.body);
            const now = new Date().toISOString();

            if (!articleData.id) {
                articleData.id = Date.now().toString();
                articleData.createdAt = now;
            } else {
                articleData.id = String(articleData.id);
                const existing = await col.findOne({ id: articleData.id });
                if (existing && existing.createdAt) {
                    articleData.createdAt = existing.createdAt;
                } else {
                    articleData.createdAt = new Date(Number(articleData.id)).toISOString();
                }
            }

            articleData.updatedAt = now;
            await col.replaceOne({ id: articleData.id }, articleData, { upsert: true });
            return res.status(201).json(articleData);
        }

        // ── DELETE ───────────────────────────────────────────────────────
        if (method === 'DELETE') {
            const singleId = req.query.id;
            if (singleId) {
                await col.deleteOne({ id: singleId });
                return res.status(204).end();
            }
            const { ids } = req.body;
            if (ids && Array.isArray(ids)) {
                const result = await col.deleteMany({ id: { $in: ids.map(String) } });
                return res.json({ deleted: result.deletedCount });
            }
            return res.status(400).send("Please pass an id or { ids: [...] }");
        }

        // ── PATCH (bulk update) ──────────────────────────────────────────
        if (method === 'PATCH') {
            const { ids, updates: rawUpdates } = req.body;
            if (!ids || !Array.isArray(ids) || !rawUpdates) {
                return res.status(400).send("Provide { ids: [...], updates: { ... } }");
            }
            const now = new Date().toISOString();
            const updates = { ...rawUpdates, updatedAt: now };
            
            const result = await col.updateMany(
                { id: { $in: ids.map(String) } },
                { $set: updates }
            );
            
            return res.json({ updated: result.modifiedCount });
        }

        return res.status(405).send(`Method ${method} Not Allowed`);

    } catch (error) {
        console.error("Vercel API Error:", error);
        return res.status(500).send("Internal server error. Please try again later.");
    }
};
