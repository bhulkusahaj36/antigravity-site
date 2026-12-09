// ============================================================
// PRODUCTION LOGIC: bhulku.com (home.js)
// ============================================================

const ITEMS_PER_PAGE = 4;
let currentPage = 1;
let sortMode = 'latest';
let ALL_ARTICLES = [];
let TOPIC_FACETS = null; // { topicId: articleCount } from /api/articles?facets=topics

// Prasang display labels (value → Gujarati name) - DEPRECATED (Moved to data.js)
// Topic display labels - DEPRECATED (Moved to data.js)


function getSorted(articles) {
    const list = [...articles];
    if (sortMode === 'featured') return list.filter(a => a.featured);
    return list.sort((a, b) => {
        // ID is generated via Date.now() when uploaded, representing true creation time.
        // We use this instead of a.date (the date of the event) to show the true "Latest Added" feed.
        let dA = parseInt(a.id) || 0;
        let dB = parseInt(b.id) || 0;
        return dB - dA;
    });
}

// Folders that actually ship artwork. Categories are text-only, so we don't fire
// three failing requests (webp, svg, jpg) per category on every page view.
const AVATAR_IMAGE_FOLDERS = new Set(['prasang']);

// Build a circular avatar card element
function buildAvatarCard(id, label, imgFolder, href) {
    const card = document.createElement('a');
    card.className = 'avatar-card';
    card.href = href;

    const cleanLabel = label.replace(/\n/g, ' ');
    const wrap = document.createElement('div');
    wrap.className = 'avatar-img-wrap';

    const fallback = document.createElement('span');
    fallback.className = 'avatar-fallback';
    fallback.textContent = cleanLabel;
    wrap.appendChild(fallback);

    const hasImage = AVATAR_IMAGE_FOLDERS.has(imgFolder);
    if (hasImage) {
        const img = new Image();
        img.decoding = 'async';
        img.alt = cleanLabel;
        img.width = 160;
        img.height = 160;
        img.onload = () => wrap.replaceChildren(img);
        img.src = `images/${imgFolder}/${id}.webp`;
    } else {
        card.classList.add('avatar-card--text');
    }

    card.appendChild(wrap);
    // Text-only cards already show the name inside the tile; a second label is redundant.
    if (hasImage) {
        const labelEl = document.createElement('span');
        labelEl.className = 'avatar-label';
        labelEl.textContent = cleanLabel;
        card.appendChild(labelEl);
    } else {
        card.setAttribute('aria-label', cleanLabel);
    }
    return card;
}

function renderFeatured() {
    const grid = document.getElementById('featuredGrid');
    if (!grid) return;

    // Hardcoded fixed sequence as requested by user
    const FIXED_SEQUENCE = [
        'bhagwan',      // ભગવાન સ્વામિનારાયણ
        'gunatit',      // ગુણાતીતાનંદ સ્વામી
        'bhagatji',     // ભગતજી મહારાજ
        'shastriji',    // શાસ્ત્રીજી મહારાજ
        'yogiji',       // યોગીજી મહારાજ
        'hariprasad',   // હ. સ્વામીજી મહારાજ
        'prabodh',      // પ્રબોધ સ્વમીજી મહારાજ
        'prabhudasbhai',// પ્રભુદાસભાઈ
        'bhakto'        // ભક્તો
    ];

    grid.innerHTML = '';
    grid.className = 'avatar-row'; // Switch to avatar row layout

    FIXED_SEQUENCE.forEach(p => {
        const label = PRASANG_LABELS[p] || p;
        const card = buildAvatarCard(p, label, 'prasang', `prasang.html?prasang=${p}`);
        grid.appendChild(card);
    });
}


function renderCategoryChips() {
    const container = document.getElementById('categoryChips');
    if (!container) return;
    container.innerHTML = '';
    container.className = 'avatar-row';

    const topicCount = {};

    // 1. Pre-fill all predefined CATEGORIES
    if (typeof CATEGORIES !== 'undefined') {
        CATEGORIES.forEach(c => {
            topicCount[c.id] = 0;
        });
    }

    // 2. Pre-fill all predefined TOPIC_LABELS (skip 'other')
    if (typeof TOPIC_LABELS !== 'undefined') {
        Object.keys(TOPIC_LABELS).forEach(t => {
            if (t !== 'other') topicCount[t] = 0;
        });
    }

    // 3. Add dynamically created tags from localStorage
    try {
        const customTags = JSON.parse(localStorage.getItem('hk_custom_tags') || '[]');
        customTags.forEach(tag => {
            topicCount[tag.id] = 0;
        });
    } catch(e) {}

    // 4. Count articles per topic/category
    ALL_ARTICLES.forEach(a => {
        const vals = (a.topic || a.category || '').split(',').map(s => s.trim()).filter(Boolean);
        vals.forEach(t => { 
            // Only add if it's not 'other'
            if (t !== 'other') topicCount[t] = (topicCount[t] || 0) + 1; 
        });
    });

    // 4b. Prefer real counts across all articles from the server, and drop
    //     topics with no articles (they led to empty category pages).
    if (TOPIC_FACETS) {
        Object.keys(topicCount).forEach(k => delete topicCount[k]);
        Object.entries(TOPIC_FACETS).forEach(([t, n]) => { if (n > 0) topicCount[t] = n; });
    } else {
        Object.keys(topicCount).forEach(k => { if (!topicCount[k]) delete topicCount[k]; });
    }

    // 5. Sort: items with articles first (descending), then alphabetical
    const topTopics = Object.entries(topicCount)
        .sort((a, b) => {
            if (b[1] !== a[1]) return b[1] - a[1];
            return a[0].localeCompare(b[0]);
        })
        .map(([t]) => t);

    topTopics.forEach(topicId => {
        // Use getCategoryName from utils.js, which checks both CATEGORIES and localStorage tags
        // TOPIC_LABELS was hardcoded, so it didn't work for dynamically created tags.
        let label = getCategoryName(topicId);
        
        // If getCategoryName returns the same ID back (e.g. no custom tag found), 
        // fallback to TOPIC_LABELS just in case it's a hardcoded one not present in CATEGORIES.
        if (label === topicId && TOPIC_LABELS[topicId]) {
            label = TOPIC_LABELS[topicId];
        }

        const card = buildAvatarCard(topicId, label, 'categories', `category-detail.html?id=${topicId}`);
        container.appendChild(card);
    });
}

function renderArticles() {
    const grid = document.getElementById('articlesGrid');
    if (!grid) return;
    const sorted = getSorted(ALL_ARTICLES).slice(0, 10);

    grid.innerHTML = '';
    grid.className = 'nx-latest-row';
    grid.removeAttribute('style');

    sorted.forEach((a, i) => {
        if (!a || !a.title) return;

        const prasangSlug = (a.prasang || '').trim();
        const displayLabel = (typeof PRASANG_LABELS !== 'undefined' && prasangSlug && PRASANG_LABELS[prasangSlug])
            ? PRASANG_LABELS[prasangSlug]
            : 'ભક્તિ';

        const plainText = (a.excerpt || (a.content ? a.content.replace(/<[^>]*>?/gm, '') : '')).trim();
        const excerptText = plainText.substring(0, 220).trim() + (plainText.length > 220 ? '…' : '');

        let cleanTitle = /^[\s._-]+$/.test(a.title || '') ? '' : (a.title || '');
        if (!cleanTitle || cleanTitle.trim() === displayLabel.trim()) {
            cleanTitle = plainText.substring(0, 45).trim() + (plainText.length > 45 ? '…' : '');
        }

        const card = document.createElement('a');
        card.className = 'nx-card';
        card.href = `article.html?id=${encodeURIComponent(a.id)}`;

        const top = document.createElement('div');
        top.className = 'nx-card-top';
        const num = document.createElement('span');
        num.textContent = String(i + 1).padStart(2, '0');
        const label = document.createElement('span');
        label.textContent = displayLabel;
        top.append(num, label);

        const h3 = document.createElement('h3');
        h3.className = 'nx-card-title';
        h3.textContent = cleanTitle;

        const p = document.createElement('p');
        p.className = 'nx-card-excerpt';
        p.textContent = excerptText;

        const more = document.createElement('span');
        more.className = 'nx-card-more';
        more.textContent = 'વાંચો →';

        card.append(top, h3, p, more);
        grid.appendChild(card);
    });
}

async function initRotatingQuote() {
    const quoteContainer = document.querySelector('.hero-quote');
    const el = document.getElementById('quoteText');
    if (!el || !quoteContainer) return;

    let quotes = [];

    // Try to fetch live quotes from the API (admin-managed)
    try {
        const res = await fetch('/api/quotes', { signal: AbortSignal.timeout(5000) });
        if (res.ok) {
            const apiQuotes = await res.json();
            if (apiQuotes && apiQuotes.length > 0) {
                quotes = apiQuotes.filter(q => q && ((typeof q === 'string' && q.trim().length > 0) || (q.text && q.text.trim().length > 0)));
            }
        }
    } catch (err) {
        console.warn('Could not fetch quotes from API, using static fallback:', err.message);
    }

    // Fallback to the static QUOTES array from data.js
    if (quotes.length === 0 && typeof QUOTES !== 'undefined' && QUOTES.length > 0) {
        quotes = QUOTES;
    }

    if (quotes.length === 0) return;

    // Show first quote immediately
    const firstQ = quotes[0];
    el.textContent = typeof firstQ === 'string' ? firstQ : firstQ.text;
    quoteContainer.style.opacity = '1';

    let idx = 0;
    setInterval(() => {
        // Fade out the entire quote box gracefully
        quoteContainer.style.opacity = '0';
        
        // Wait for CSS transition (0.8s) to complete before swapping text
        setTimeout(() => {
            idx = (idx + 1) % quotes.length;
            const q = quotes[idx];
            el.textContent = typeof q === 'string' ? q : q.text;
            
            // Fade the box back in
            quoteContainer.style.opacity = '1';
        }, 800); 
    }, 6000); // 6 seconds for better reading time
}


function showSkeletonLoader(containerId, isAvatar = false) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = '';

    if (isAvatar) {
        container.className = 'avatar-row';
        for (let i = 0; i < 6; i++) {
            container.innerHTML += `
               <div class="avatar-card" style="pointer-events:none; opacity: 0.5;">
                   <div class="avatar-img-wrap" style="background:var(--card-bg); animation: pulse 1.5s infinite;"></div>
                   <div style="height:12px; width:60px; background:var(--card-bg); border-radius:4px; margin: 10px auto 0; animation: pulse 1.5s infinite;"></div>
               </div>
            `;
        }
    } else {
        container.className = 'nx-latest-row';
        for (let i = 0; i < 4; i++) {
            container.innerHTML += '<div class="nx-card nx-card--skeleton" aria-hidden="true"></div>';
        }
    }
}

async function loadHomeArticles() {
    showSkeletonLoader('categoryChips', true);
    // renderFeatured is static content and doesn't need data, load instantly
    renderFeatured();
    showSkeletonLoader('articlesGrid', false);

    const facetsPromise = fetch('/api/articles?facets=topics')
        .then(r => (r.ok ? r.json() : null))
        .then(d => { if (d && d.topics) TOPIC_FACETS = d.topics; })
        .catch(() => {});

    try {
        const response = await fetch('/api/articles?compact=true&limit=20');
        if (response.ok) {
            const data = await response.json();
            // Handle both raw array (no limit) and { items, nextToken } (with limit)
            let fetchedData = Array.isArray(data) ? data : (data.items || []);
            // Filter out garbage objects that have no title, avoiding "undefined" text errors
            ALL_ARTICLES = fetchedData.filter(a => a && a.title && String(a.title).trim().length > 0);
            console.log("Articles fetched and filtered from API:", ALL_ARTICLES.length);
        } else {
            console.error("API returned error:", response.status);
            if (typeof ARTICLES !== 'undefined') ALL_ARTICLES = [...ARTICLES];
        }
    } catch (error) {
        console.error("Fetch error, falling back to local data:", error);
        if (typeof ARTICLES !== 'undefined') ALL_ARTICLES = [...ARTICLES];
    }
    
    // Fix for 2d rotating cards not being visible locally, or if live API returned only garbage data:
    // If local data logic or filtering returns an empty array, provide some robust mock articles.
    if (!ALL_ARTICLES || ALL_ARTICLES.length === 0) {
        ALL_ARTICLES = [
            { id: '1000', title: 'ભગવાને રચી અનોખી લીલા: ભક્તોના હૃદયમાં વાસ', excerpt: 'મહારાજે સોમલા ખાચરના દરબારમાં જે લીલા કરી તેની સ્મૃતિ ભક્તો સદાય સંઘરી રાખે છે.', prasang: 'bhagwan', category: 'katha', topic: 'mahima', featured: true },
            { id: '1001', title: 'સત્સંગની મધુરતા: સ્વામીની વાતોનું અમૃત', excerpt: 'ગુણાતીતાનંદ સ્વામીએ જે વાતો કરી તે જીવના કલ્યાણ માટે છે.', prasang: 'gunatit', category: 'gyan', topic: 'vachanamrut', featured: true },
            { id: '1002', title: 'નિષ્ઠાનો પાયો: શાસ્ત્રીજી મહારાજની ગુરુભક્તિ', excerpt: 'શાસ્ત્રીજી મહારાજે જે અટલ નિષ્ઠા રાખી — એ ભક્તિ માર્ગ આજે પણ પ્રેરણા આપે છે.', prasang: 'shastriji', category: 'charitra', topic: 'nishtha', featured: true },
            { id: '1003', title: 'આત્મીયતાનો મંત્ર: હરિપ્રસાદ સ્વામીજીની શીખ', excerpt: 'સહુના દિલ જીતવાનો એક જ રસ્તો છે — આત્મીયતા.', prasang: 'hariprasad', category: 'charitra', topic: 'atmiyata', featured: true },
            { id: '1004', title: 'સેવા જ સંસ્કાર: ભક્તોની લાઇફલાઇન', excerpt: 'સેવા દ્વારા જ અહંકાર ઓગળે છે અને હરિ રાજી થાય છે.', prasang: 'bhakto', category: 'bhakti', topic: 'seva', featured: true },
            { id: '1005', title: 'સરળતાની મૂર્તિ: યોગીબાપાના ચરિત્ર', excerpt: 'યોગીબાપાની સાદગી અને નિખાલસ સ્વભાવ — ભક્ત જીવનનો ઉત્તમ નમૂનો.', prasang: 'yogiji', category: 'charitra', topic: 'saralata', featured: true },
            { id: '1006', title: 'ભક્તિ — ભગવાનને ઓળખવાની ચાવી', excerpt: 'ભક્તિ વિના જ્ઞાન અધૂરું છે; ભક્તિ જ ભગવાનનો સાચો માર્ગ છે.', prasang: 'bhagatji', category: 'bhakti', topic: 'bhakti', featured: false },
        ];
        console.log("Injected mock articles to prevent empty carousel locally.");
    }

    if (ALL_ARTICLES) {
        // Ensure private articles and Paravani (long-form) are hidden from the Prasang homepage feed
        ALL_ARTICLES = ALL_ARTICLES.filter(a => a.public !== false && a.public !== 'no');
        ALL_ARTICLES = ALL_ARTICLES.filter(a => a.type !== 'paravani');
    }

    await facetsPromise;

    if (ALL_ARTICLES && ALL_ARTICLES.length > 0) {
        renderCategoryChips();
        renderArticles();
        renderFeatured();

        
        // Re-initialize scroll buttons multiple times to ensure we catch the final layout paint
        if (window.initAvatarScrollButtons) {
            setTimeout(window.initAvatarScrollButtons, 50);
            setTimeout(window.initAvatarScrollButtons, 300);
            setTimeout(window.initAvatarScrollButtons, 800);
        }
    } else {
        const grid = document.getElementById('articlesGrid');
        if (grid) {
            grid.innerHTML = '';
            grid.style.display = 'flex';
            grid.style.justifyContent = 'center';
            grid.style.alignItems = 'center';
            grid.style.color = 'rgba(245,158,11,0.5)';
            grid.style.fontFamily = 'var(--font-gu-sans)';
            grid.style.fontSize = '0.9rem';
            grid.style.letterSpacing = '0.05em';
            grid.textContent = 'Visit the live site to see the latest articles.';
        }
        document.getElementById('categoryChips').innerHTML = '';
    }
}

document.addEventListener('DOMContentLoaded', () => {
    initRotatingQuote();

    // Fetch live articles — chips, featured, and latest all rendered after
    loadHomeArticles();

    const sortSel = document.getElementById('sortSelect');
    if (sortSel) {
        sortSel.addEventListener('change', () => {
            sortMode = sortSel.value;
            currentPage = 1;
            renderArticles();
        });
    }

    // Expose a function to initialize scroll buttons after dynamic fetches
    window.initAvatarScrollButtons = function() {
        document.querySelectorAll('.section').forEach(section => {
            const prevBtn = section.querySelector('.prev-btn');
            const nextBtn = section.querySelector('.next-btn');
            // Specifically target the scrollable rows within this section
            const row = section.querySelector('.nx-latest-row') || section.querySelector('.avatar-row') || 
                        section.querySelector('.cards-grid') || 
                        section.querySelector('.category-chips') ||
                        section.querySelector('.avatar-row-wrapper .featured-grid');

            if (prevBtn && nextBtn && row) {
                const updateButtons = () => {
                    const scrollLeft = Math.ceil(row.scrollLeft);
                    const maxScroll = row.scrollWidth - row.clientWidth;
                    
                    // Start of scroll
                    if (scrollLeft <= 10) {
                        prevBtn.style.opacity = '0.15';
                        prevBtn.style.pointerEvents = 'none';
                        prevBtn.style.filter = 'grayscale(1)';
                    } else {
                        prevBtn.style.opacity = '1';
                        prevBtn.style.pointerEvents = 'auto';
                        prevBtn.style.filter = 'none';
                    }

                    // End of scroll
                    if (scrollLeft >= maxScroll - 15 || maxScroll <= 0) {
                        nextBtn.style.opacity = '0.15';
                        nextBtn.style.pointerEvents = 'none';
                        nextBtn.style.filter = 'grayscale(1)';
                    } else {
                        nextBtn.style.opacity = '1';
                        nextBtn.style.pointerEvents = 'auto';
                        nextBtn.style.filter = 'none';
                    }
                };

                // Clear listeners to avoid duplicates
                row.removeEventListener('scroll', updateButtons);
                row.addEventListener('scroll', updateButtons, { passive: true });
                window.removeEventListener('resize', updateButtons);
                window.addEventListener('resize', updateButtons);
                
                // Initial check after a short wait for CSS layouts
                updateButtons();
                setTimeout(updateButtons, 100);

                if (!section.dataset.scrollInit) {
                    section.dataset.scrollInit = 'true';
                    prevBtn.addEventListener('click', (e) => {
                        e.preventDefault();
                        const amount = Math.min(row.clientWidth * 0.8, 500);
                        row.scrollBy({ left: -amount, behavior: 'smooth' });
                    });
                    nextBtn.addEventListener('click', (e) => {
                        e.preventDefault();
                        const amount = Math.min(row.clientWidth * 0.8, 500);
                        row.scrollBy({ left: amount, behavior: 'smooth' });
                    });
                }
            }
        });
    };

    // Attempt init now for featured
    setTimeout(window.initAvatarScrollButtons, 50);
});
