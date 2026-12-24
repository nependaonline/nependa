const cleanPaths = {
    "/index.html": "/",
    "/sheet.html": "/sheet",
    "/alt.html": "/alt",
    "/diario.html": "/diario"
};

if (location.protocol !== "file:" && cleanPaths[location.pathname]) {
    history.replaceState(
        history.state,
        "",
        cleanPaths[location.pathname] + location.search + location.hash
    );
}

/* nependa | sheet page interactions */
(function () {
    'use strict';

    function waitForMetadata(video) {
        if (video.readyState >= 1) return Promise.resolve();
        return new Promise((resolve) => {
            video.addEventListener('loadedmetadata', resolve, { once: true });
            video.addEventListener('error', resolve, { once: true });
        });
    }

    function layoutZoom(element) {
        const effective = Number(element.currentCSSZoom);
        if (Number.isFinite(effective) && effective > 0) return effective;
        const sheet = element.closest('.sheet-page');
        const zoom = sheet ? parseFloat(getComputedStyle(sheet).zoom) : 1;
        return Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
    }

    function clamp(value, min, max) {
        return Math.min(max, Math.max(min, value));
    }

    function initializeComparison(comparison) {
        const before = comparison.querySelector('.comparison-before video');
        const after = comparison.querySelector('.comparison-after');
        const range = comparison.querySelector('[data-comparison-range]');
        if (!before || !after || !range) return;

        let touchPointerId = null;
        let returnFrame = null;
        let currentPosition = Number(range.value);
        const returnDuration = 150;

        function renderPosition(percentage) {
            currentPosition = percentage;
            comparison.style.setProperty('--compare-position', percentage + '%');
            range.value = String(percentage);
        }

        function cancelReturn() {
            if (returnFrame !== null) window.cancelAnimationFrame(returnFrame);
            returnFrame = null;
            comparison.classList.remove('is-returning');
        }

        function updatePosition() {
            cancelReturn();
            renderPosition(Number(range.value));
        }

        function setFromPointer(clientX) {
            const rect = comparison.getBoundingClientRect();
            if (!rect.width) return;
            const percentage = clamp(((clientX - rect.left) / rect.width) * 100, 0, 100);
            cancelReturn();
            comparison.classList.add('is-adjusting');
            renderPosition(percentage);
        }

        function returnToCenter() {
            cancelReturn();
            comparison.classList.remove('is-adjusting');
            const start = currentPosition;
            if (Math.abs(start - 50) < 0.01) {
                renderPosition(50);
                return;
            }
            const startTime = performance.now();
            function animate(now) {
                const progress = clamp((now - startTime) / returnDuration, 0, 1);
                const eased = 1 - Math.pow(1 - progress, 3);
                renderPosition(start + (50 - start) * eased);
                if (progress < 1) {
                    returnFrame = window.requestAnimationFrame(animate);
                } else {
                    returnFrame = null;
                    renderPosition(50);
                }
            }
            returnFrame = window.requestAnimationFrame(animate);
        }

        // Activate only inside the video, then track across its full horizontal band.
        let mouseActive = false;
        function resetMouse() {
            if (!mouseActive) return;
            mouseActive = false;
            returnToCenter();
        }

        document.addEventListener('pointermove', (event) => {
            if (event.pointerType !== 'mouse' || touchPointerId !== null) return;
            // Scroll and zoom can move the video under a stationary cursor.
            // Only actual mouse movement should update or reset the comparison.
            if (event.movementX === 0 && event.movementY === 0) return;
            const rect = comparison.getBoundingClientRect();
            if (!rect.width || !rect.height || event.clientY < rect.top || event.clientY > rect.bottom) {
                resetMouse();
                return;
            }
            if (!mouseActive) {
                if (event.clientX < rect.left || event.clientX > rect.right) return;
                mouseActive = true;
            }
            setFromPointer(event.clientX);
        });

        // Leaving the viewport or changing its layout must not reset the slider
        // on its own. The next genuine mouse movement checks the current bounds.

        comparison.addEventListener('pointermove', (event) => {
            if (event.pointerType !== 'mouse' && touchPointerId !== null && event.pointerId === touchPointerId) {
                setFromPointer(event.clientX);
            }
        });

        // Touchscreens retain a normal drag interaction.
        comparison.addEventListener('pointerdown', (event) => {
            if (event.pointerType === 'mouse') return;
            mouseActive = false;
            touchPointerId = event.pointerId;
            comparison.classList.add('is-adjusting');
            try { comparison.setPointerCapture(event.pointerId); } catch (_) {}
            setFromPointer(event.clientX);
        });

        function finishTouch(event) {
            if (touchPointerId === null || (event && event.pointerId !== touchPointerId)) return;
            const pointerId = touchPointerId;
            touchPointerId = null;
            returnToCenter();
            try {
                if (comparison.hasPointerCapture(pointerId)) comparison.releasePointerCapture(pointerId);
            } catch (_) {}
        }

        comparison.addEventListener('pointerup', finishTouch);
        comparison.addEventListener('pointercancel', finishTouch);
        comparison.addEventListener('lostpointercapture', finishTouch);
        range.addEventListener('input', updatePosition);
        updatePosition();

        let syncing = false;
        after.addEventListener('timeupdate', () => {
            if (syncing || !Number.isFinite(after.currentTime) || before.readyState < 1) return;
            if (Math.abs(before.currentTime - after.currentTime) > 0.12) {
                syncing = true;
                try { before.currentTime = after.currentTime; } catch (_) {}
                syncing = false;
            }
        });

        Promise.all([waitForMetadata(before), waitForMetadata(after)]).then(() => {
            before.muted = true;
            after.muted = true;
            try { before.currentTime = after.currentTime = 0; } catch (_) {}
            [before, after].forEach((video) => {
                const playAttempt = video.play();
                if (playAttempt && typeof playAttempt.catch === 'function') playAttempt.catch(() => {});
            });
        });
    }

    function initializeMarquee(marquee) {
        const track = marquee.querySelector('[data-portfolio-track]');
        const originalGroup = track && track.querySelector('.portfolio-group');
        if (!track || !originalGroup || track.dataset.duplicated === 'true') return;

        const clone = originalGroup.cloneNode(true);
        clone.setAttribute('aria-hidden', 'true');
        clone.querySelectorAll('img, video').forEach((media) => {
            media.setAttribute('tabindex', '-1');
            media.setAttribute('draggable', 'false');
        });
        clone.querySelectorAll('video').forEach((video) => {
            video.muted = true;
            video.loop = true;
            video.playsInline = true;
            video.removeAttribute('controls');
            video.setAttribute('disablepictureinpicture', '');
            video.setAttribute('disableremoteplayback', '');
        });
        track.appendChild(clone);
        track.dataset.duplicated = 'true';

        // Keep every copy of the short MP4 behaving like a silent looping GIF.
        marquee.querySelectorAll('.portfolio-gif').forEach((video) => {
            video.muted = true;
            video.loop = true;
            video.playsInline = true;
            video.removeAttribute('controls');
            video.setAttribute('disablepictureinpicture', '');
            video.setAttribute('disableremoteplayback', '');
            video.addEventListener('contextmenu', (event) => event.preventDefault());
            const playAttempt = video.play();
            if (playAttempt && typeof playAttempt.catch === 'function') playAttempt.catch(() => {});
        });

        let animation = null;
        let animationDuration = 0;
        let groupWidth = 0;
        let dragging = false;
        let dragPointerId = null;
        let dragStartX = 0;
        let dragStartTime = 0;

        function getCurrentPhase() {
            if (!animation || !animationDuration || !Number.isFinite(Number(animation.currentTime))) return 0;
            const current = Number(animation.currentTime) % animationDuration;
            return ((current / animationDuration) % 1 + 1) % 1;
        }

        function updateAnimation() {
            const nextWidth = originalGroup.getBoundingClientRect().width;
            if (!nextWidth) return;
            const phase = getCurrentPhase();
            groupWidth = nextWidth;
            // ~34 px/s: smooth, slow movement that loops seamlessly.
            animationDuration = Math.max(18000, (groupWidth / 34) * 1000);

            if (animation) animation.cancel();
            track.style.animation = 'none';

            if (typeof track.animate === 'function') {
                animation = track.animate(
                    [
                        { transform: 'translate3d(0, 0, 0)' },
                        { transform: 'translate3d(' + (-groupWidth / layoutZoom(track)) + 'px, 0, 0)' }
                    ],
                    { duration: animationDuration, iterations: Infinity, easing: 'linear' }
                );
                animation.currentTime = phase * animationDuration;
                if (dragging) animation.pause();
            } else {
                animation = null;
                track.style.animation = 'sheet-marquee ' + (animationDuration / 1000) + 's linear infinite';
            }
        }

        function startDragging(event) {
            if (event.pointerType === 'mouse' && event.button !== 0) return;
            if (!animation) return;
            dragging = true;
            dragPointerId = event.pointerId;
            dragStartX = event.clientX;
            dragStartTime = Number(animation.currentTime) || 0;
            animation.pause();
            marquee.classList.add('is-dragging');
            try { marquee.setPointerCapture(event.pointerId); } catch (_) {}
            event.preventDefault();
        }

        function moveDragging(event) {
            if (!dragging || event.pointerId !== dragPointerId || !animation || !groupWidth) return;
            const deltaX = event.clientX - dragStartX;
            const rawTime = dragStartTime - (deltaX / groupWidth) * animationDuration;
            const nextTime = ((rawTime % animationDuration) + animationDuration) % animationDuration;
            animation.currentTime = nextTime;
        }

        function stopDragging(event) {
            if (!dragging) return;
            if (event && event.pointerId !== dragPointerId) return;
            const pointerId = dragPointerId;
            dragging = false;
            dragPointerId = null;
            marquee.classList.remove('is-dragging');
            if (animation) animation.play();
            if (pointerId !== null) {
                try {
                    if (marquee.hasPointerCapture(pointerId)) marquee.releasePointerCapture(pointerId);
                } catch (_) {}
            }
        }

        marquee.addEventListener('pointerdown', startDragging);
        marquee.addEventListener('pointermove', moveDragging);
        marquee.addEventListener('pointerup', stopDragging);
        marquee.addEventListener('pointercancel', stopDragging);
        marquee.addEventListener('lostpointercapture', () => stopDragging());
        marquee.addEventListener('dragstart', (event) => event.preventDefault());

        updateAnimation();
        if ('ResizeObserver' in window) {
            const observer = new ResizeObserver(updateAnimation);
            observer.observe(originalGroup);
        } else {
            window.addEventListener('resize', updateAnimation, { passive: true });
        }
        marquee.querySelectorAll('img').forEach((img) => {
            if (!img.complete) img.addEventListener('load', updateAnimation, { once: true });
        });
    }

    function initializeFaq() {
        document.querySelectorAll('.faq-item').forEach((item) => {
            const summary = item.querySelector('summary');
            const panel = item.querySelector('.faq-answer');
            if (!summary || !panel) return;

            let frame = null;
            let desiredOpen = item.open;
            const duration = 220;
            panel.style.transition = 'none';
            panel.style.overflow = 'hidden';
            panel.style.height = 'auto';
            summary.setAttribute('aria-expanded', String(desiredOpen));

            summary.addEventListener('click', (event) => {
                event.preventDefault();
                const start = item.open ? panel.getBoundingClientRect().height / layoutZoom(panel) : 0;
                if (frame !== null) cancelAnimationFrame(frame);
                frame = null;
                desiredOpen = !desiredOpen;
                summary.setAttribute('aria-expanded', String(desiredOpen));
                if (desiredOpen && item.hasAttribute('data-fflags')) item.dispatchEvent(new Event('fflags-open', { bubbles: true }));

                // Keep details open until the closing animation finishes.
                item.open = true;
                panel.style.height = 'auto';
                const end = desiredOpen ? panel.getBoundingClientRect().height / layoutZoom(panel) : 0;
                panel.style.height = start + 'px';
                const startTime = performance.now();
                function tick(now) {
                    const progress = clamp((now - startTime) / duration, 0, 1);
                    const eased = 1 - Math.pow(1 - progress, 3);
                    panel.style.height = (start + (end - start) * eased) + 'px';
                    if (progress < 1) {
                        frame = requestAnimationFrame(tick);
                    } else {
                        frame = null;
                        item.open = desiredOpen;
                        panel.style.height = 'auto';
                    }
                }
                frame = requestAnimationFrame(tick);
            });
        });
    }

    function initialize() {
        document.querySelectorAll('[data-comparison]').forEach(initializeComparison);
        document.querySelectorAll('[data-portfolio-marquee]').forEach(initializeMarquee);
        initializeFaq();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initialize, { once: true });
    } else {
        initialize();
    }
}());

/* nependa | visit tracking and public counters */
(function () {
    'use strict';
    const endpoint = 'https://nependa-counter.nependa.workers.dev';
    const pages = { '/': 'index.html', '/index.html': 'index.html', '/sheet.html': 'sheet.html', '/sheet': 'sheet.html', '/diario.html': 'diario.html', '/diario': 'diario.html', '/alt': 'alt.html', '/alt.html': 'alt.html' };
    const page = pages[location.pathname];
    const timeout = 10 * 60 * 1000;
    const counter = document.getElementById('visit-counter');
    const get = key => { try { return localStorage.getItem(key); } catch (_) { return null; } };
    const put = (key, value) => { try { localStorage.setItem(key, value); } catch (_) {} };
    async function refreshCounter() {
        if (!counter) return;
        try {
            const response = await fetch(endpoint + '/sheet-count', { cache: 'no-store' });
            if (!response.ok) throw new Error('counter unavailable');
            const value = (await response.text()).trim();
            if (!/^\d+$/.test(value)) throw new Error('invalid count');
            const total = Number(value);
            if (!Number.isSafeInteger(total) || total < 0) throw new Error('invalid count');
            counter.textContent = String(total);
            counter.title = 'recorded visits to sheet (all time)';
        } catch (_) { counter.textContent = '—'; }
    }
    if (location.hostname !== 'nependa.online' || !page) { refreshCounter(); return; }
    // Bridge previous localStorage-based visits (including the owner's exclusion)
    // to the first-party cookie used by the edge redirect. Runs before analytics.
    try {
        if (get('nependa_first_access') !== null || get('nependa_u_id') !== null ||
            Object.values(pages).some(p => get('nependa_v_ts:' + p) !== null) || get('eu') === '1') {
            document.cookie = 'nependa_seen=1; Path=/; Max-Age=31536000; Secure; SameSite=Lax';
        }
    } catch (_) {}
    // Consume the first-access opportunity on ANY page, even when tracking fails.
    let visitorId = get('nependa_u_id');
    const firstAccessKey = 'nependa_first_access';
    const hadVisit = Object.values(pages).some(p => get('nependa_v_ts:' + p) !== null);
    const isFirstAccess = get(firstAccessKey) === null && !visitorId && !hadVisit;
    if (get(firstAccessKey) === null) put(firstAccessKey, page);
    const firstVisit = isFirstAccess && get(firstAccessKey) === page && page === 'index.html';
    if (get('eu') === '1') { refreshCounter(); return; }
    if (!window.crypto || typeof crypto.randomUUID !== 'function') { refreshCounter(); return; }
    if (!visitorId) { visitorId = crypto.randomUUID(); put('nependa_u_id', visitorId); }
    const now = Date.now();
    let sessionId = get('nependa_session_id');
    if (!sessionId || now - Number(get('nependa_session_ts') || 0) >= 30 * 60 * 1000) {
        sessionId = crypto.randomUUID(); put('nependa_session_id', sessionId);
    }
    put('nependa_session_ts', String(now));
    // Independent 10-minute window for opening the Corestrap fflags.
    if (page === 'index.html') {
        const flagsKey = 'nependa_fflags_ts';
        let flagsPending = false;
        document.addEventListener('fflags-open', async () => {
            if (get('eu') === '1' || flagsPending || Date.now() - Number(get(flagsKey) || 0) < timeout) return;
            flagsPending = true;
            const openedAt = Date.now();
            let source = '';
            try { if (document.referrer) source = new URL(document.referrer).hostname; } catch (_) {}
            try {
                const response = await fetch(endpoint + '/fflags-open', {
                    method: 'POST', headers: {'Content-Type':'text/plain'},
                    body: JSON.stringify({visitorId, eventId: crypto.randomUUID(), referrer: source}), keepalive: true
                });
                if (response.ok) {
                    const data = await response.json();
                    if (data.recorded === true) put(flagsKey, String(openedAt));
                }
            } catch (_) {} finally { flagsPending = false; }
        });
    }

    // Separate per-load sheet measurements: do not change the public visit counter.
    if (page === 'sheet.html') {
        const sheetViewId = crypto.randomUUID();
        let discordClicked = false, reachedBottom = false, elapsed = 0;
        let since = document.visibilityState === 'visible' ? performance.now() : null;
        let source = '';
        try { if (document.referrer) source = new URL(document.referrer).hostname; } catch (_) {}
        function reportSheet(final = false) {
            const seconds = Math.min(3600, Math.floor((elapsed + (since === null ? 0 : performance.now() - since)) / 1000));
            const payload = JSON.stringify({viewId:sheetViewId, visitorId, referrer:source, seconds, discordClicked, reachedBottom});
            if (final && navigator.sendBeacon && navigator.sendBeacon(endpoint + '/sheet-engagement', new Blob([payload], {type:'text/plain'}))) return;
            fetch(endpoint + '/sheet-engagement', {method:'POST', headers:{'Content-Type':'text/plain'}, body:payload, keepalive:true}).catch(() => {});
        }
        document.querySelectorAll('[data-discord-contact]').forEach(link => {
            function clicked() { if (!discordClicked) { discordClicked = true; reportSheet(true); } }
            link.addEventListener('click', clicked);
            link.addEventListener('auxclick', e => { if (e.button === 1) clicked(); });
        });
        window.addEventListener('scroll', () => {
            const root = document.scrollingElement;
            if (!reachedBottom && document.visibilityState === 'visible' && root && root.scrollTop > 0 && root.scrollHeight - root.scrollTop - root.clientHeight <= 24) {
                reachedBottom = true;
                reportSheet();
            }
        }, {passive:true});
        document.addEventListener('visibilitychange', () => {
            if (since !== null) elapsed += performance.now() - since;
            since = document.visibilityState === 'visible' ? performance.now() : null;
            if (document.hidden) reportSheet(true);
        });
        window.addEventListener('pagehide', () => reportSheet(true));
        window.setInterval(() => { if (!document.hidden) reportSheet(); }, 30000);
        reportSheet();
    }
    const key = 'nependa_v_ts:' + page;
    if (now - Number(get(key) || 0) < timeout) { refreshCounter(); return; }
    let referrer = '';
    try { if (document.referrer) referrer = new URL(document.referrer).hostname; } catch (_) {}
    const eventId = crypto.randomUUID();
    let tracked = false, visibleMs = 0, visibleSince = document.visibilityState === 'visible' ? performance.now() : null;
    function updateVisible() {
        if (visibleSince !== null) { visibleMs += performance.now() - visibleSince; visibleSince = null; }
        if (document.visibilityState === 'visible') visibleSince = performance.now();
    }
    function sendDuration() {
        if (!tracked) return;
        const seconds = Math.min(3600, Math.floor((visibleMs + (visibleSince === null ? 0 : performance.now() - visibleSince)) / 1000));
        if (seconds < 1) return;
        fetch(endpoint + '/engagement', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({eventId, seconds}), keepalive: true }).catch(() => {});
    }
    document.addEventListener('visibilitychange', () => { updateVisible(); if (document.hidden) sendDuration(); });
    window.addEventListener('pagehide', sendDuration);
    fetch(endpoint + '/track', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({visitorId,sessionId,page,eventId,referrer,firstVisit}),keepalive:true})
        .then(async response => {
            if (!response.ok) throw new Error('track unavailable');
            const data = await response.json();
            put(key, String(now));
            tracked = data.recorded === true;
            // Navigation is handled at the Cloudflare edge, independently of analytics.
        })
        .catch(() => {})
        .finally(refreshCounter);
}());

if (location.protocol === "file:") {
    const localPaths = {
        "/": "index.html",
        "/diario": "diario.html",
        "/alt": "alt.html",
        "/sheet": "sheet.html"
    };

    document.querySelectorAll("a[href]").forEach(link => {
        const href = link.getAttribute("href");

        if (localPaths[href]) {
            link.setAttribute("href", localPaths[href]);
        }
    });
}
