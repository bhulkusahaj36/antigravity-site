const { getCollection } = require('./db');
const { isAuthorized } = require('./admin-auth');

module.exports = async (req, res) => {
    try {
        const col = await getCollection('articles');
        const { method } = req;

        // ── GET /api/quotes — returns all active quotes (public) ─────────
        if (method === 'GET') {
            const includeAll = req.query.all === "true";
            const filter = { type: 'quote' };

            const isAdmin = includeAll && (await isAuthorized(req));
            if (!isAdmin) {
                // Public view: active quotes only
                filter.active = true;
            }

            const resources = await col.find(filter).sort({ createdAt: -1 }).toArray();

            res.setHeader('Cache-Control', isAdmin ? 'private, no-store' : 'public, max-age=300, stale-while-revalidate=900');
            return res.json(resources);
        }

        // ── Write operations require auth ────────────────────────────────
        if (!(await isAuthorized(req))) {
            return res.status(401).send('Unauthorized: missing or invalid authentication');
        }

        // ── POST /api/quotes — add a new quote ───────────────────────────
        if (method === 'POST') {
            const body = req.body;
            if (!body.text?.trim()) {
                return res.status(400).send('Quote text is required');
            }
            if (body.text.length > 2000) {
                return res.status(400).send('Quote text exceeds 2000 characters');
            }

            const now = new Date().toISOString();
            const quote = {
                id: Date.now().toString(),
                type: 'quote',
                text: body.text.trim(),
                author: (body.author || '').trim(),
                active: body.active !== false, // default true
                createdAt: now,
                updatedAt: now
            };

            await col.replaceOne({ id: quote.id }, quote, { upsert: true });
            return res.status(201).json(quote);
        }

        // ── PATCH /api/quotes?id=xxx — toggle active or update ───────────
        if (method === 'PATCH') {
            const id = String([].concat(req.query.id ?? "")[0]).slice(0, 50);
            if (!id) return res.status(400).send('id query param required');

            const body = req.body;
            const existing = await col.findOne({ id, type: 'quote' });
            
            if (!existing) {
                return res.status(404).send('Quote not found');
            }

            if (body.text !== undefined) existing.text = body.text.trim();
            if (body.author !== undefined) existing.author = body.author.trim();
            if (body.active !== undefined) existing.active = body.active;
            existing.updatedAt = new Date().toISOString();

            await col.replaceOne({ id }, existing, { upsert: true });
            return res.json(existing);
        }

        // ── DELETE /api/quotes?id=xxx ────────────────────────────────────
        if (method === 'DELETE') {
            const id = String([].concat(req.query.id ?? "")[0]).slice(0, 50);
            if (!id) return res.status(400).send('id query param required');
            
            await col.deleteOne({ id, type: 'quote' });
            return res.status(204).end();
        }

        return res.status(405).send(`Method ${method} Not Allowed`);

    } catch (error) {
        console.error("Quotes API Error:", error);
        return res.status(500).send("Internal server error. Please try again later.");
    }
};
