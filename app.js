/**
 * ==============================================================================
 * BOOKMYCOLLEGE PLATFORM - CORE APPLICATION MODULE (app.js)
 * ==============================================================================
 * This script serves as the centralized brain for:
 * 1. Initializing the Supabase client & Capacitor native mobile bridges.
 * 2. Managing student/faculty authentication sessions via Google OAuth (Web + APK deep link).
 * 3. Enforcing campus domain security (@iiitnr.edu.in restriction).
 * 4. Protecting routes (with offline profile cache fallback for APK Airplane Mode).
 * 5. Dynamically displaying role-based access links (.admin-link for organizers/admins).
 * 6. Managing universal UI controls (mobile drawer, offline banner, Android back button, logout).
 * ==============================================================================
 */

// --- 1. SUPABASE & MOBILE ENVIRONMENT CONFIGURATION ---
// Connects to the DSPM IIIT-NR Supabase PostgreSQL project
const SUPABASE_URL = 'https://buphhnxnjfrjwkagftru.supabase.co'; 
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1cGhobnhuamZyandrYWdmdHJ1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkyMDY1OTEsImV4cCI6MjEwNDc4MjU5MX0.qcwPT1hpyPZ4fyvwXrMei-3_EHzdHg-aGhfAecCB_Yc';

// Strict Campus Email Restriction - only students/faculty with this domain can authenticate
const ALLOWED_DOMAIN = '@iiitnr.edu.in';

// Detect whether running inside the Capacitor Android APK or a regular web browser
const isNativeApp = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());

// Serverless API Base URL: inside the Android APK, route /api/* calls to deployed Vercel backend
const API_BASE_URL = isNativeApp ? 'https://bookmycollege.vercel.app' : '';
const NATIVE_OAUTH_REDIRECT = 'com.bookmycollege.app://login-callback';

// Initialize Supabase Client (assumes window.supabase is loaded)
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// --- 2. DOM ELEMENT REFERENCES ---
const loginBtn = document.getElementById('google-login-btn');
const errorMessage = document.getElementById('error-message');
const logoutBtn = document.getElementById('logout-btn'); 

/**
 * Display user-friendly error banners on the login interface.
 * @param {string} msg - The error message to present to the user.
 */
function showError(msg) {
    if (errorMessage) {
        errorMessage.innerHTML = `<span class="text-red-600 font-extrabold text-base md:text-lg">${msg}</span>`;
        errorMessage.classList.remove('hidden');
    }
}

/**
 * --- 3. SESSION ROUTING & ROLE-BASED ACCESS CONTROL (RBAC) ---
 * Evaluates current user session and enforces security rules:
 * - Guests are redirected to login.html if attempting to access private pages.
 * - Logged-in users without a profile are sent to onboarding.html (with offline cache support).
 * - Non-student roles (organizers, super_admins) unlock the Admin Portal navigation.
 * - Invalid email domains are forcibly signed out and redirected with an alert.
 */
async function handleRouting(session) {
    const currentPage = window.location.pathname.split('/').pop() || 'index.html';
    const isLoginPage = currentPage === 'login.html';
    const isOnboardingPage = currentPage === 'onboarding.html';

    // Show friendly domain restriction alert if redirected from login guard
    if (isLoginPage) {
        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.get('error') === 'invalid_domain') {
            showError(`Access restricted. Please log in using your official ${ALLOWED_DOMAIN} college email ID only.`);
        }
    }

    if (session) {
        const email = session.user.email;
        // Verify campus domain
        if (email && email.endsWith(ALLOWED_DOMAIN)) {
            let profile = null;
            const cacheKey = `bmc_profile_${email}`;

            // Fast-path 0ms offline profile resolution in Airplane Mode
            if (!navigator.onLine) {
                const cached = localStorage.getItem(cacheKey);
                if (cached) {
                    profile = JSON.parse(cached);
                } else {
                    console.warn('Offline mode without cached profile');
                    return;
                }
            } else {
                // Query Supabase 'profiles' table; fall back to cached profile on network failure
                try {
                    const { data, error } = await supabaseClient
                        .from('profiles')
                        .select('email, role, full_name')
                        .eq('email', email)
                        .maybeSingle();

                    if (error) {
                        const cached = localStorage.getItem(cacheKey);
                        if (cached) {
                            profile = JSON.parse(cached);
                        } else {
                            console.warn('Profile fetch skipped while offline:', error.message);
                            return;
                        }
                    } else {
                        profile = data;
                        if (profile) {
                            localStorage.setItem(cacheKey, JSON.stringify(profile));
                        }
                    }
                } catch (networkErr) {
                    const cached = localStorage.getItem(cacheKey);
                    if (cached) {
                        profile = JSON.parse(cached);
                    } else {
                        console.warn('Offline mode without cached profile:', networkErr);
                        return;
                    }
                }
            }

            // Populate user email into any mobile and desktop indicators across pages
            document.querySelectorAll('#user-email-display, .user-email-display, .user-email-mobile').forEach(el => {
                el.textContent = email;
            });

            if (!profile) {
                // Profile missing: student must fill out initial profile (batch, branch, etc.)
                if (!isOnboardingPage) {
                    window.location.href = 'onboarding.html';
                }
            } else {
                // Unhide admin/organizer navigation links (both desktop and mobile menus)
                if (profile.role === 'super_admin' || profile.role === 'organizer') {
                    document.querySelectorAll('.admin-link').forEach(el => el.classList.remove('hidden'));
                }

                // Unhide Scanner Mode links (desktop + mobile) for admins, organizers, gatekeepers, or assigned volunteers
                let canScan = profile.role !== 'student';
                const scanCacheKey = `bmc_can_scan_${email}`;
                if (!canScan) {
                    if (navigator.onLine) {
                        try {
                            const { data: gkAssignments } = await supabaseClient
                                .from('event_gatekeepers')
                                .select('event_id')
                                .eq('gatekeeper_email', email)
                                .limit(1);
                            if (gkAssignments && gkAssignments.length > 0) {
                                canScan = true;
                            }
                            localStorage.setItem(scanCacheKey, canScan ? '1' : '0');
                        } catch (gkErr) {
                            canScan = localStorage.getItem(scanCacheKey) === '1';
                        }
                    } else {
                        canScan = localStorage.getItem(scanCacheKey) === '1';
                    }
                }
                if (canScan) {
                    document.querySelectorAll('.nav-scanner-link').forEach(el => el.classList.remove('hidden'));
                }

                // If user is already registered and logged in, prevent them from visiting login/onboarding
                if (isLoginPage || isOnboardingPage) {
                    window.location.href = 'index.html';
                }
            }
        } else {
            // Unauthorized domain detected: force logout immediately
            await supabaseClient.auth.signOut();
            if (isLoginPage) {
                showError(`Access restricted. Please log in using your official ${ALLOWED_DOMAIN} college email ID only.`);
            } else {
                window.location.href = 'login.html?error=invalid_domain';
            }
        }
    } else {
        // No active session: redirect to login unless already on the login page
        if (!isLoginPage) {
            window.location.href = 'login.html';
        }
    }
}

/**
 * Check active session on initial page load and route accordingly.
 */
async function checkSessionAndRoute() {
    const { data: { session } } = await supabaseClient.auth.getSession();
    await handleRouting(session);
}

// --- 4. REAL-TIME AUTH STATE LISTENER ---
// Listens for login, token refresh, and logout events across browser tabs
supabaseClient.auth.onAuthStateChange(async (event, session) => {
    console.log('Auth state changed:', event);
    
    if (event === 'SIGNED_IN') {
        await handleRouting(session);
    } else if (event === 'SIGNED_OUT') {
        const currentPage = window.location.pathname.split('/').pop();
        if (currentPage !== 'login.html') {
            window.location.href = 'login.html';
        }
    }
});

// --- 5. GOOGLE OAUTH LOGIN TRIGGER (WEB + NATIVE APK DEEP LINK) ---
// Initiates the OAuth flow with Google, enforcing campus account prompt
if (loginBtn) {
    loginBtn.addEventListener('click', async () => {
        if (!navigator.onLine) {
            showError('You are offline. Connect to Wi-Fi or mobile data to sign in with Google.');
            return;
        }
        try {
            if (isNativeApp && window.Capacitor?.Plugins?.Browser) {
                // Native APK flow: open Chrome Custom Tabs so Google allows OAuth, then return via custom scheme
                const { data, error } = await supabaseClient.auth.signInWithOAuth({
                    provider: 'google',
                    options: {
                        queryParams: { prompt: 'select_account' },
                        redirectTo: NATIVE_OAUTH_REDIRECT,
                        skipBrowserRedirect: true
                    }
                });
                if (error) throw error;
                if (data?.url) {
                    await window.Capacitor.Plugins.Browser.open({ url: data.url });
                }
            } else {
                // Standard web browser OAuth flow
                const { error } = await supabaseClient.auth.signInWithOAuth({
                    provider: 'google',
                    options: {
                        queryParams: { prompt: 'select_account' },
                        redirectTo: window.location.origin + '/index.html'
                    }
                });
                if (error) throw error;
            }
        } catch (error) {
            console.error('Error logging in:', error.message);
            showError('Failed to initiate login. Please try again.');
        }
    });
}

// --- 6. LOGOUT TRIGGER ---
if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
        await supabaseClient.auth.signOut();
    });
}

// --- 7. UNIVERSAL MOBILE NAVIGATION MENU CONTROLLER ---
function initMobileNavigation() {
    const mobileMenuBtn = document.getElementById('mobile-menu-btn');
    const mobileMenu = document.getElementById('mobile-menu');
    const hamburgerIcon = document.getElementById('hamburger-icon');
    const closeIcon = document.getElementById('close-icon');

    if (mobileMenuBtn && mobileMenu) {
        mobileMenuBtn.addEventListener('click', () => {
            const isClosed = mobileMenu.classList.contains('hidden');
            if (isClosed) {
                mobileMenu.classList.remove('hidden');
                if (hamburgerIcon) hamburgerIcon.classList.add('hidden');
                if (closeIcon) closeIcon.classList.remove('hidden');
            } else {
                mobileMenu.classList.add('hidden');
                if (hamburgerIcon) hamburgerIcon.classList.remove('hidden');
                if (closeIcon) closeIcon.classList.add('hidden');
            }
        });
    }
}

// --- 8. OFFLINE NETWORK BANNER (AIRPLANE MODE RESILIENCE) ---
function initOfflineIndicator() {
    const updateBanner = () => {
        let banner = document.getElementById('bmc-offline-banner');
        if (!navigator.onLine) {
            if (!banner) {
                banner = document.createElement('div');
                banner.id = 'bmc-offline-banner';
                banner.className = 'w-full bg-amber-500 text-slate-950 text-xs font-bold text-center py-2 px-4 sticky top-0 z-[100] shadow-sm';
                banner.textContent = 'Offline Mode — Showing saved data. Reconnect to book tickets or sync live events.';
                document.body.prepend(banner);
            }
            banner.classList.remove('hidden');
        } else if (banner) {
            banner.classList.add('hidden');
        }
    };

    window.addEventListener('online', updateBanner);
    window.addEventListener('offline', updateBanner);
    updateBanner();
}

// --- 9. CAPACITOR NATIVE BRIDGE (DEEP LINKS & ANDROID BACK BUTTON) ---
function initNativeBridge() {
    if (!isNativeApp || !window.Capacitor?.Plugins?.App) return;

    const AppPlugin = window.Capacitor.Plugins.App;

    // Catch OAuth return deep link: com.bookmycollege.app://login-callback
    AppPlugin.addListener('appUrlOpen', async ({ url }) => {
        if (!url || !url.startsWith(NATIVE_OAUTH_REDIRECT)) return;

        if (window.Capacitor.Plugins.Browser) {
            try {
                await window.Capacitor.Plugins.Browser.close();
            } catch (e) {
                // Ignore if already closed
            }
        }

        try {
            const parsed = new URL(url);
            const code = parsed.searchParams.get('code');
            if (code) {
                const { error } = await supabaseClient.auth.exchangeCodeForSession(code);
                if (error) throw error;
            } else if (parsed.hash) {
                const hashParams = new URLSearchParams(parsed.hash.substring(1));
                const access_token = hashParams.get('access_token');
                const refresh_token = hashParams.get('refresh_token');
                if (access_token && refresh_token) {
                    const { error } = await supabaseClient.auth.setSession({ access_token, refresh_token });
                    if (error) throw error;
                }
            }
            await checkSessionAndRoute();
        } catch (err) {
            console.error('OAuth callback error:', err);
            showError('Could not complete Google Sign-In. Please try again.');
        }
    });

    // Handle Android physical/gesture Back button gracefully
    AppPlugin.addListener('backButton', ({ canGoBack }) => {
        const detailView = document.getElementById('view-detail');
        if (detailView && !detailView.classList.contains('hidden') && typeof window.closeDetailView === 'function') {
            window.closeDetailView();
            return;
        }

        const refundModal = document.getElementById('instant-refund-modal');
        if (refundModal) {
            refundModal.remove();
            return;
        }

        const certModal = document.getElementById('cert-preview-modal');
        if (certModal) {
            certModal.remove();
            return;
        }

        const currentPage = window.location.pathname.split('/').pop() || 'index.html';
        if (currentPage !== 'index.html' && currentPage !== 'login.html') {
            if (canGoBack) {
                window.history.back();
            } else {
                window.location.href = 'index.html';
            }
            return;
        }

        AppPlugin.exitApp();
    });
}

// --- 9B. NATIVE MOBILE BOTTOM NAVIGATION BAR ---
function initBottomTabBar() {
    const currentPage = window.location.pathname.split('/').pop() || 'index.html';
    if (currentPage === 'login.html' || currentPage === 'onboarding.html') return;
    if (document.getElementById('bmc-bottom-nav')) return;

    document.body.classList.add('has-bottom-nav');

    const mainEl = document.querySelector('main');
    if (mainEl) mainEl.classList.add('bmc-fade-up');

    const items = [
        {
            href: 'index.html',
            label: 'Home',
            extraClass: '',
            active: currentPage === 'index.html',
            icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />'
        },
        {
            href: 'wallet.html',
            label: 'Wallet',
            extraClass: '',
            active: currentPage === 'wallet.html',
            icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z" />'
        },
        {
            href: 'history.html',
            label: 'History',
            extraClass: '',
            active: currentPage === 'history.html',
            icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />'
        },
        {
            href: 'admin.html',
            label: 'Admin',
            extraClass: currentPage === 'admin.html' ? 'admin-link' : 'admin-link hidden',
            active: currentPage === 'admin.html',
            icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />'
        },
        {
            href: 'scanner.html',
            label: 'Scan',
            extraClass: currentPage === 'scanner.html' ? 'nav-scanner-link' : 'nav-scanner-link hidden',
            active: currentPage === 'scanner.html',
            icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 9V5a2 2 0 012-2h4M21 9V5a2 2 0 00-2-2h-4M3 15v4a2 2 0 002 2h4m12-6v4a2 2 0 01-2 2h-4M7 12h10" />'
        }
    ];

    const nav = document.createElement('nav');
    nav.id = 'bmc-bottom-nav';
    nav.className = 'md:hidden fixed bottom-0 left-0 right-0 z-40 theme-nav-glass backdrop-blur-xl border-t theme-border px-2 py-1.5 shadow-[0_-8px_30px_rgba(0,0,0,0.08)] flex justify-around items-center';
    nav.style.paddingBottom = 'max(0.4rem, env(safe-area-inset-bottom))';

    nav.innerHTML = items.map(item => `
        <a href="${item.href}" class="${item.extraClass} flex flex-col items-center justify-center py-1 px-3 rounded-2xl transition-all active:scale-90 ${item.active ? 'text-blue-600 bg-blue-500/10 font-extrabold' : 'theme-text-muted font-semibold hover:theme-text-main'}">
            <svg class="w-5 h-5 mb-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">${item.icon}</svg>
            <span class="text-[10px] tracking-tight">${item.label}</span>
        </a>
    `).join('');

    document.body.appendChild(nav);

    // Automatically hide bottom tab bar when Event Detail Sticky Booking Bar is open
    const detailView = document.getElementById('view-detail');
    if (detailView && typeof MutationObserver !== 'undefined') {
        const syncNav = () => {
            if (detailView.classList.contains('hidden')) nav.classList.remove('hidden');
            else nav.classList.add('hidden');
        };
        new MutationObserver(syncNav).observe(detailView, { attributes: true, attributeFilter: ['class'] });
    }
}

// Initialize session check, mobile nav, offline banner, and native bridges on DOM load
document.addEventListener('DOMContentLoaded', () => {
    if (isNativeApp) {
        document.querySelectorAll('.web-only-apk-promo').forEach(el => el.classList.add('hidden'));
    }
    initOfflineIndicator();
    initMobileNavigation();
    initBottomTabBar();
    initNativeBridge();
    checkSessionAndRoute();
});

// --- 10. GLOBAL EXPORTS ---
window.app = {
    supabase: supabaseClient,
    ALLOWED_DOMAIN,
    API_BASE_URL,
    isNativeApp,
    checkSessionAndRoute
};
