/**
 * sync.js — client-side cross-device progress sync for WordUp.
 *
 * Talks to a small Cloudflare Worker relay (see worker/index.js,
 * worker/README.md) that commits a per-user JSON snapshot of this app's
 * localStorage progress to a dedicated branch of this repo, and reads that
 * snapshot back (unauthenticated) straight from raw.githubusercontent.com.
 *
 * This module is intentionally dependency-free and does not import from
 * srs.js or script.js (only the reverse): it reads/writes the same
 * localStorage keys directly to avoid any import cycle.
 */

export const WORKER_URL = 'https://wordup-sync.sergeybaklanov468.workers.dev';

const COOKIE_NAME = 'wordupSyncUser';
const SRS_KEY = 'wordGameSRS.v1';
const STREAK_KEY = 'wordGameStreak.v1';
const PLAN_PROGRESS_KEY = 'wordGamePlanProgress.v1';
const GRAMMAR_PROGRESS_KEY = 'wordGameGrammarProgress.v1';
const LAST_LOCAL_CHANGE_KEY = 'wordGameLastLocalChange.v1';
const RAW_DATA_URL_BASE = 'https://raw.githubusercontent.com/sergeybaklanov/word-game/user-data/data/users/';
const DEBOUNCE_MS = 4000;
const STATUS_VISIBLE_MS = 3000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_NAME_LENGTH = 60;
// Minimum time (ms) that must elapse between the sign-in form rendering and
// its submission for the submission to be treated as human. A bot that
// fills and submits the form immediately after it appears is rejected
// silently; a real person pasting a name/email very quickly is not affected
// by this (chosen conservatively, well under what a human needs to type).
const MIN_SUBMIT_DELAY_MS = 800;

let debounceTimer = null;
let statusFadeTimer = null;

// --- Cookie helpers ---------------------------------------------------

function getCookie(name) {
    const match = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return match ? match[1] : null;
}

function setSyncCookie(user) {
    const value = encodeURIComponent(JSON.stringify(user));
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${COOKIE_NAME}=${value}; path=/; max-age=31536000; SameSite=Lax${secure}`;
}

function clearSyncCookie() {
    document.cookie = `${COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax`;
}

export function getSyncUser() {
    const raw = getCookie(COOKIE_NAME);
    if (!raw) return null;
    try {
        const parsed = JSON.parse(decodeURIComponent(raw));
        if (parsed && typeof parsed === 'object' && parsed.userId && parsed.email && parsed.displayName) {
            return parsed;
        }
        return null;
    } catch {
        return null;
    }
}

export function signOutSync() {
    clearSyncCookie();
}

// --- Local data helpers -------------------------------------------------

function readLocalJSON(key) {
    try {
        return JSON.parse(localStorage.getItem(key) || '{}');
    } catch {
        return {};
    }
}

function writeLocalJSON(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // localStorage unavailable (private mode etc.) - progress just won't persist
    }
}

function gatherLocalData() {
    return {
        srs: readLocalJSON(SRS_KEY),
        streak: readLocalJSON(STREAK_KEY),
        grammarProgress: readLocalJSON(GRAMMAR_PROGRESS_KEY),
        planProgress: readLocalJSON(PLAN_PROGRESS_KEY),
    };
}

function applyCloudData(data) {
    if (!data || typeof data !== 'object') return;
    if (data.srs !== undefined) writeLocalJSON(SRS_KEY, data.srs);
    if (data.streak !== undefined) writeLocalJSON(STREAK_KEY, data.streak);
    if (data.grammarProgress !== undefined) writeLocalJSON(GRAMMAR_PROGRESS_KEY, data.grammarProgress);
    if (data.planProgress !== undefined) writeLocalJSON(PLAN_PROGRESS_KEY, data.planProgress);
    // Mark local state as caught up, or the next load sees no local-change
    // timestamp, treats the cloud as newer again, and reloads forever.
    try {
        localStorage.setItem(LAST_LOCAL_CHANGE_KEY, String(Date.now()));
    } catch {
        // localStorage unavailable - best effort only
    }
}

function isWorkerUrlConfigured() {
    return Boolean(WORKER_URL) && !WORKER_URL.includes('REPLACE-ME');
}

// --- Push (local -> cloud) ----------------------------------------------

export function scheduleSync() {
    const user = getSyncUser();
    if (!user) return;
    if (!isWorkerUrlConfigured()) return;

    try {
        localStorage.setItem(LAST_LOCAL_CHANGE_KEY, String(Date.now()));
    } catch {
        // localStorage unavailable - best effort only
    }

    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
        debounceTimer = null;
        pushProgress();
    }, DEBOUNCE_MS);
}

function pushProgress() {
    const user = getSyncUser();
    if (!user || !isWorkerUrlConfigured()) return;

    const data = gatherLocalData();

    fetch(`${WORKER_URL}/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.userId, displayName: user.displayName, data }),
    })
        .then((res) => {
            if (!res.ok) throw new Error(`sync push failed with status ${res.status}`);
            showSyncStatus('☁️ Синхронізовано');
        })
        .catch((err) => {
            console.warn('WordUp sync: push failed', err);
            showSyncStatus('⚠️ Не вдалося синхронізувати');
        });
}

// --- Pull (cloud -> local) ------------------------------------------------

async function pullProgress(user) {
    try {
        // cache: 'no-store' avoids a stale cached 404 from a previous pull
        // (before this user had ever synced) masking real data that exists now.
        const res = await fetch(RAW_DATA_URL_BASE + user.userId + '.json', { cache: 'no-store' });
        if (res.status === 404) return;
        if (!res.ok) {
            console.warn('WordUp sync: pull failed with status', res.status);
            return;
        }

        const payload = await res.json();
        const cloudUpdatedAt = payload && payload.updatedAt ? Date.parse(payload.updatedAt) : NaN;
        if (!Number.isFinite(cloudUpdatedAt)) return;

        const localChangeRaw = localStorage.getItem(LAST_LOCAL_CHANGE_KEY);
        const localChangeAt = localChangeRaw ? Number(localChangeRaw) : null;

        if (localChangeAt === null || cloudUpdatedAt > localChangeAt) {
            applyCloudData(payload.data);
            location.reload();
        } else {
            scheduleSync();
        }
    } catch (err) {
        console.warn('WordUp sync: pull failed', err);
    }
}

// --- userId computation ---------------------------------------------------

async function computeUserId(normalizedEmail) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalizedEmail));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// --- UI -------------------------------------------------------------------

function ensureSyncBarEl() {
    let el = document.getElementById('wordupSyncBar');
    if (!el) {
        el = document.createElement('div');
        el.id = 'wordupSyncBar';
        el.className = 'sync-bar';
        const app = document.querySelector('.app') || document.body;
        app.insertBefore(el, app.firstChild);
    }
    return el;
}

function showSyncStatus(message) {
    const el = document.getElementById('wordupSyncStatus');
    if (!el) return;
    el.textContent = message;
    el.classList.remove('sync-status-fade');
    if (statusFadeTimer) clearTimeout(statusFadeTimer);
    statusFadeTimer = setTimeout(() => {
        el.classList.add('sync-status-fade');
    }, STATUS_VISIBLE_MS);
}

function renderSignInBar() {
    const container = ensureSyncBarEl();
    container.innerHTML = '';

    // Anti-bot: timestamp the moment this form appears. Checked against
    // submit time in handleSignInSubmit. This is a lightweight deterrent
    // against naive form-filling bots only - it does nothing against
    // someone calling the Worker's /save endpoint directly (that's what
    // the Worker-side rate limiting is for).
    const renderedAt = Date.now();

    const form = document.createElement('form');
    form.className = 'sync-form';
    form.noValidate = true;

    const label = document.createElement('span');
    label.className = 'sync-label';
    label.textContent = 'Зберегти/відновити прогрес на цьому пристрої:';
    label.title = 'Уведи ім\u2019я та email. Якщо ти вже використовував ці дані на іншому пристрої \u2014 твій прогрес підтягнеться сюди автоматично.';

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'sync-input';
    nameInput.placeholder = "Ваше ім'я";
    nameInput.maxLength = MAX_NAME_LENGTH;
    nameInput.setAttribute('aria-label', "Ваше ім'я");

    const emailInput = document.createElement('input');
    emailInput.type = 'email';
    emailInput.className = 'sync-input';
    emailInput.placeholder = 'email';
    emailInput.setAttribute('aria-label', 'Email');

    // Honeypot: a field real users never see or fill in, but that a naive
    // form-filling bot is likely to populate automatically. If it has any
    // value on submit, the submission is silently dropped. Not a security
    // boundary - see note above.
    const honeypotInput = document.createElement('input');
    honeypotInput.type = 'text';
    honeypotInput.name = 'website';
    honeypotInput.className = 'sync-honeypot';
    honeypotInput.tabIndex = -1;
    honeypotInput.autocomplete = 'off';
    honeypotInput.setAttribute('aria-hidden', 'true');

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'sync-btn';
    submitBtn.textContent = 'Зберігати';

    form.appendChild(label);
    form.appendChild(nameInput);
    form.appendChild(emailInput);
    form.appendChild(honeypotInput);
    form.appendChild(submitBtn);

    const errorEl = document.createElement('span');
    errorEl.className = 'sync-error';

    container.appendChild(form);
    container.appendChild(errorEl);

    form.addEventListener('submit', (e) => {
        e.preventDefault();

        if (honeypotInput.value) {
            // Bot-like: silently abort, no error shown, no sign-in attempt.
            form.reset();
            return;
        }
        if (Date.now() - renderedAt < MIN_SUBMIT_DELAY_MS) {
            // Bot-like: submitted implausibly fast after the form appeared.
            form.reset();
            return;
        }

        handleSignInSubmit(nameInput.value, emailInput.value, errorEl);
    });
}

async function handleSignInSubmit(rawName, rawEmail, errorEl) {
    const name = rawName.trim();
    const normalizedEmail = rawEmail.trim().toLowerCase();
    errorEl.textContent = '';

    if (!name || name.length > MAX_NAME_LENGTH) {
        errorEl.textContent = "Введіть ім'я (до 60 символів)";
        return;
    }
    if (!EMAIL_RE.test(normalizedEmail)) {
        errorEl.textContent = 'Введіть коректний email';
        return;
    }

    let userId;
    try {
        userId = await computeUserId(normalizedEmail);
    } catch (err) {
        console.warn('WordUp sync: failed to compute userId', err);
        errorEl.textContent = 'Не вдалося увімкнути синхронізацію';
        return;
    }

    const user = { email: normalizedEmail, displayName: name, userId };
    setSyncCookie(user);
    renderSignedInBar(user);
    pullProgress(user);
}

function renderSignedInBar(user) {
    const container = ensureSyncBarEl();
    container.innerHTML = '';

    const row = document.createElement('div');
    row.className = 'sync-signed-in';

    const nameEl = document.createElement('span');
    nameEl.className = 'sync-name';
    nameEl.textContent = `☁️ ${user.displayName}`;

    const signOutLink = document.createElement('a');
    signOutLink.href = '#';
    signOutLink.className = 'sync-signout';
    signOutLink.textContent = 'Вийти';
    signOutLink.addEventListener('click', (e) => {
        e.preventDefault();
        signOutSync();
        location.reload();
    });

    const statusEl = document.createElement('span');
    statusEl.id = 'wordupSyncStatus';
    statusEl.className = 'sync-status sync-status-fade';

    row.appendChild(nameEl);
    row.appendChild(signOutLink);
    row.appendChild(statusEl);
    container.appendChild(row);
}

export function initSync() {
    const user = getSyncUser();
    if (!user) {
        renderSignInBar();
        return;
    }
    renderSignedInBar(user);
    pullProgress(user);
}
