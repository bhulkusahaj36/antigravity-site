// ============================================================
// HARIPRABODHAM — Global Interactive Particle Background
// Fixed full-page canvas, works on every page.
// Tuned for phones: fewer particles on small screens, no work while the
// tab is hidden, and nothing at all for visitors who prefer reduced motion.
// ============================================================

(function () {
    const canvas = document.getElementById('bgCanvas');
    if (!canvas) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        canvas.style.display = 'none';
        return;
    }

    const ctx = canvas.getContext('2d');
    let W = 0, H = 0;
    let particles = [];
    let animId = null;
    const mouse = { x: -9999, y: -9999 };

    const COLORS = ['#fcd34d', '#f59e0b', '#d97706', '#a855f7', '#c084fc', '#e879a0', '#fb923c'];

    const CONFIG = {
        maxCount: 140,
        minCount: 40,
        areaPerParticle: 9000, // px² of screen per particle
        minRadius: 0.7,
        maxRadius: 2.8,
        speed: 0.22,
        mouseRadius: 140,
        mouseForce: 3.5,
        connectionDist: 110,
        connectionOpacity: 0.07,
    };
    const CONN_SQ = CONFIG.connectionDist * CONFIG.connectionDist;
    const MOUSE_SQ = CONFIG.mouseRadius * CONFIG.mouseRadius;

    function resize() {
        W = canvas.width = window.innerWidth;
        H = canvas.height = window.innerHeight;
    }

    function targetCount() {
        const n = Math.round((W * H) / CONFIG.areaPerParticle);
        return Math.max(CONFIG.minCount, Math.min(CONFIG.maxCount, n));
    }

    function makeParticle() {
        const angle = Math.random() * Math.PI * 2;
        const speed = (Math.random() * 0.6 + 0.1) * CONFIG.speed;
        return {
            x: Math.random() * W,
            y: Math.random() * H,
            r: Math.random() * (CONFIG.maxRadius - CONFIG.minRadius) + CONFIG.minRadius,
            color: COLORS[Math.floor(Math.random() * COLORS.length)],
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            alpha: Math.random() * 0.5 + 0.25,
            pulseDelta: (Math.random() - 0.5) * 0.003,
            pulseMin: 0.18,
            pulseMax: 0.85,
        };
    }

    function initParticles() {
        const n = targetCount();
        particles = Array.from({ length: n }, makeParticle);
    }

    function draw() {
        ctx.clearRect(0, 0, W, H);

        // Connection lines (squared distances: no sqrt unless a line is drawn)
        ctx.lineWidth = 0.6;
        for (let i = 0; i < particles.length; i++) {
            const a = particles[i];
            for (let j = i + 1; j < particles.length; j++) {
                const b = particles[j];
                const dx = a.x - b.x;
                const dy = a.y - b.y;
                const d2 = dx * dx + dy * dy;
                if (d2 < CONN_SQ) {
                    const t = 1 - Math.sqrt(d2) / CONFIG.connectionDist;
                    ctx.strokeStyle = `rgba(245,158,11,${CONFIG.connectionOpacity * t})`;
                    ctx.beginPath();
                    ctx.moveTo(a.x, a.y);
                    ctx.lineTo(b.x, b.y);
                    ctx.stroke();
                }
            }
        }

        for (const p of particles) {
            // Mouse repulsion
            const dxm = p.x - mouse.x;
            const dym = p.y - mouse.y;
            const dm2 = dxm * dxm + dym * dym;
            if (dm2 < MOUSE_SQ && dm2 > 0) {
                const distM = Math.sqrt(dm2);
                const force = (CONFIG.mouseRadius - distM) / CONFIG.mouseRadius;
                p.x += (dxm / distM) * force * CONFIG.mouseForce;
                p.y += (dym / distM) * force * CONFIG.mouseForce;
            }

            p.x += p.vx;
            p.y += p.vy;

            p.alpha += p.pulseDelta;
            if (p.alpha <= p.pulseMin || p.alpha >= p.pulseMax) p.pulseDelta = -p.pulseDelta;
            p.alpha = Math.max(p.pulseMin, Math.min(p.pulseMax, p.alpha));

            if (p.x < -4) p.x = W + 4;
            if (p.x > W + 4) p.x = -4;
            if (p.y < -4) p.y = H + 4;
            if (p.y > H + 4) p.y = -4;

            ctx.fillStyle = p.color;
            // Glow halo
            ctx.globalAlpha = p.alpha * 0.3;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r * 3, 0, Math.PI * 2);
            ctx.fill();
            // Dot
            ctx.globalAlpha = p.alpha;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;

        animId = requestAnimationFrame(draw);
    }

    function start() { if (animId === null) animId = requestAnimationFrame(draw); }
    function stop() { if (animId !== null) { cancelAnimationFrame(animId); animId = null; } }

    document.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; }, { passive: true });
    document.addEventListener('mouseleave', () => { mouse.x = -9999; mouse.y = -9999; });

    // Pause completely while the tab is in the background.
    document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));

    // Mobile browsers fire 'resize' when the address bar shows/hides during scroll.
    // Only rebuild the field when the width really changes; otherwise just resize.
    let lastWidth = window.innerWidth;
    let resizeTimer;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
            const widthChanged = window.innerWidth !== lastWidth;
            lastWidth = window.innerWidth;
            resize();
            if (widthChanged) initParticles();
        }, 150);
    }, { passive: true });

    resize();
    initParticles();
    start();
})();
