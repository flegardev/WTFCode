(() => {
    'use strict';

    const root = document.querySelector('[data-scan-progress]');
    if (!(root instanceof HTMLElement)) return;

    const endpoint = root.dataset.scanEndpoint || '';
    if (endpoint === '') return;

    const label = root.closest('details')?.querySelector('[data-scan-label]');
    const stateNode = root.querySelector('[data-scan-state]');
    const stageNode = root.querySelector('[data-scan-stage]');
    const countNode = root.querySelector('[data-scan-count]');
    const meter = root.querySelector('[data-scan-meter]');
    const errorNode = root.querySelector('[data-scan-error]');
    const reload = root.querySelector('[data-scan-reload]');
    const knownStates = ['queued', 'running', 'completed', 'partial', 'failed'];
    let timer = null;
    let request = null;
    let failures = 0;

    const stop = () => {
        if (timer !== null) window.clearTimeout(timer);
        timer = null;
        request?.abort();
        request = null;
    };

    const schedule = () => {
        if (timer !== null) window.clearTimeout(timer);
        const delay = Math.min(30000, 2500 * 2 ** failures);
        timer = window.setTimeout(refresh, document.hidden ? Math.max(8000, delay) : delay);
    };

    const showError = (message) => {
        if (!(errorNode instanceof HTMLElement)) return;
        errorNode.textContent = message;
        errorNode.hidden = message === '';
    };

    const render = (payload) => {
        const { job } = payload;
        if (job === null) {
            showError('');
            stop();
            return;
        }
        if (!knownStates.includes(job?.state) || typeof job.terminal !== 'boolean'
            || job.terminal !== ['completed', 'partial', 'failed'].includes(job.state)
            || typeof payload.evidence_ready !== 'boolean') {
            throw new Error('Invalid scan status');
        }

        failures = 0;
        const state = job.state;
        if (label) label.textContent = state;
        if (stateNode instanceof HTMLElement) {
            knownStates.forEach((value) => stateNode.classList.remove(value));
            stateNode.classList.add(state);
            stateNode.textContent = state.charAt(0).toUpperCase() + state.slice(1);
        }
        if (stageNode instanceof HTMLElement) stageNode.textContent = String(job.stage || 'Analysis status unavailable');

        const current = Math.max(0, Number(job.progress_current) || 0);
        const total = Math.max(0, Number(job.progress_total) || 0);
        const terminal = Boolean(job.terminal);
        if (countNode instanceof HTMLElement) countNode.textContent = !terminal && total > 0 ? `${Math.min(current, total)} of ${total} scan stages` : '';
        if (meter instanceof HTMLProgressElement) {
            meter.hidden = terminal || total < 1;
            meter.max = Math.max(1, total);
            meter.value = Math.min(current, total);
        }

        showError(typeof job.error === 'string' ? job.error : '');
        if (reload instanceof HTMLElement) reload.hidden = !job.terminal || !payload.evidence_ready;

        if (terminal && payload.evidence_ready && root.dataset.evidenceLoaded === 'false') {
            stop();
            window.location.reload();
            return;
        }
        if (terminal) stop();
        else schedule();
    };

    async function refresh() {
        if (request !== null) return;
        const controller = new AbortController();
        request = controller;
        const deadline = window.setTimeout(() => controller.abort(), 12000);
        try {
            const response = await fetch(endpoint, {
                method: 'GET',
                credentials: 'same-origin',
                headers: { Accept: 'application/json' },
                cache: 'no-store',
                signal: controller.signal,
            });
            if (request !== controller) return;
            if ([401, 403, 404].includes(response.status)) {
                showError(response.status === 401
                    ? 'Your session expired. Sign in again.'
                    : 'This project is no longer available.');
                stop();
                return;
            }
            if (!response.ok) throw new Error('Status unavailable');
            const payload = await response.json();
            if (request === controller) render(payload);
        } catch {
            if (request !== controller) return;
            failures += 1;
            if (failures >= 2) showError('Scan status is temporarily unavailable. Retrying…');
            schedule();
        } finally {
            window.clearTimeout(deadline);
            if (request === controller) request = null;
        }
    }

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && timer !== null) {
            window.clearTimeout(timer);
            timer = window.setTimeout(refresh, 100);
        }
    });
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', (event) => {
        if (event.persisted) refresh();
    });
    refresh();
})();
