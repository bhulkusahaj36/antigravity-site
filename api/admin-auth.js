const crypto = require('crypto');
const admin = require('firebase-admin');

// Initialise firebase-admin once per warm function instance.
if (!admin.apps.length) {
    const serviceAccountVar = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (serviceAccountVar) {
        try {
            admin.initializeApp({ credential: admin.credential.cert(JSON.parse(serviceAccountVar)) });
        } catch (e) {
            console.error('Failed to parse FIREBASE_SERVICE_ACCOUNT JSON:', e.message);
        }
    } else {
        console.warn('FIREBASE_SERVICE_ACCOUNT is missing - Firebase token verification is disabled.');
    }
}

// Only these accounts may write. A valid Firebase login alone is NOT enough:
// anyone can create an account in a Firebase project using the public web API key.
// Set ADMIN_EMAILS in Vercel as a comma-separated list, e.g. "a@x.com,b@y.com".
const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map(e => e.trim().toLowerCase())
    .filter(Boolean);

if (!ADMIN_EMAILS.length) {
    console.warn('ADMIN_EMAILS is not set - no Firebase user will be treated as admin.');
}

function safeEqual(a, b) {
    const ab = Buffer.from(String(a));
    const bb = Buffer.from(String(b));
    return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

/**
 * Returns true only for the legacy static token or a verified Firebase user
 * whose verified email is on the ADMIN_EMAILS allowlist.
 */
async function isAuthorized(req) {
    const staticToken = req.headers['x-admin-token'];
    const expected = process.env.ADMIN_SECRET_TOKEN;
    if (staticToken && expected && expected.length >= 24 && safeEqual(staticToken, expected)) {
        return true;
    }

    const authHeader = req.headers['authorization'] || '';
    if (!authHeader.startsWith('Bearer ')) return false;
    const idToken = authHeader.slice(7).trim();
    if (!idToken || !admin.apps.length || !ADMIN_EMAILS.length) return false;

    try {
        const decoded = await admin.auth().verifyIdToken(idToken);
        const email = (decoded.email || '').toLowerCase();
        // Accounts are unique per email in Firebase, so an allowlisted email can't be re-registered by someone else.
        return Boolean(email && ADMIN_EMAILS.includes(email));
    } catch (error) {
        console.error('Firebase token verification failed:', error.message);
        return false;
    }
}

/** True when the request carries any credentials worth checking. */
function hasCredentials(req) {
    return Boolean(req.headers['x-admin-token'] || (req.headers['authorization'] || '').startsWith('Bearer '));
}

module.exports = { isAuthorized, hasCredentials, admin };
