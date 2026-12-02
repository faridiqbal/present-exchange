// UI for the Secret Gift Exchange: participants, rules, email setup, draw & send.
(() => {
  'use strict';

  const { draw, checkFeasible, buildEmail, shuffle, pairKey } = window.GiftDraw;
  const STORAGE_KEY = 'giftExchange.v1';
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const $ = (sel) => document.querySelector(sel);

  // ---------- State ----------

  const defaults = () => ({
    participants: [], // { id, name, email }
    exclusions: [], // [idA, idB]
    settings: { eventName: 'Office Gift Exchange', scriptUrl: '', token: '', adminEmail: '' },
    mode: 'trial',
    pairs: null, // [{ giver, receiver }]
    status: {}, // giverId -> { state: 'sending' | 'sent' | 'error', error? }
  });

  let state = load();
  let sending = false;
  let revealed = false;

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!saved) return defaults();
      const d = defaults();
      return { ...d, ...saved, settings: { ...d.settings, ...saved.settings } };
    } catch {
      return defaults();
    }
  }

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  const person = (id) => state.participants.find((p) => p.id === id);
  const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

  // Locked once any real email has gone out for the current draw.
  const isLocked = () => Object.values(state.status).some((s) => s.state === 'sent');

  // Any change to people/rules makes an existing draw stale.
  function invalidateDraw() {
    if (state.pairs) {
      state.pairs = null;
      state.status = {};
      revealed = false;
      flash('#draw-msg', 'People or rules changed, so the previous draw was cleared.');
    }
  }

  function flash(sel, text, kind = '') {
    const el = $(sel);
    el.textContent = text;
    el.className = 'msg' + (kind ? ' ' + kind : '');
  }

  // ---------- Tabs ----------

  const tabs = [...document.querySelectorAll('[role="tab"]')];

  function selectTab(name, focus = false) {
    tabs.forEach((tab) => {
      const on = tab.id === 'tab-' + name;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !on;
      if (on && focus) tab.focus();
    });
    // Re-hide the admin list whenever you leave the draw tab.
    if (name !== 'draw' && revealed) {
      revealed = false;
      renderAdmin();
    }
  }

  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => selectTab(tab.id.slice(4)));
    // Arrow keys move between tabs (WAI-ARIA tabs pattern).
    tab.addEventListener('keydown', (e) => {
      const keys = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 };
      if (!(e.key in keys)) return;
      e.preventDefault();
      const next = tabs[(keys[e.key] + tabs.length) % tabs.length];
      selectTab(next.id.slice(4), true);
    });
  });

  document.querySelectorAll('[data-goto]').forEach((btn) =>
    btn.addEventListener('click', () => selectTab(btn.dataset.goto, true))
  );

  // ---------- Participants ----------

  function addPeople(list) {
    if (isLocked()) return { added: 0, problems: ['The draw is locked.'] };
    const problems = [];
    let added = 0;
    for (const { name, email } of list) {
      const n = name.trim();
      const e = email.trim().toLowerCase();
      if (!n) problems.push(`Missing name for ${e || 'a line'}.`);
      else if (!e) problems.push(`No email found for ${n}.`);
      else if (!EMAIL_RE.test(e)) problems.push(`"${email}" isn't a valid email (${n}).`);
      else if (state.participants.some((p) => p.email === e)) problems.push(`${e} is already on the list.`);
      else {
        state.participants.push({ id: newId(), name: n, email: e });
        added++;
      }
    }
    if (added) {
      invalidateDraw();
      save();
      render();
    }
    return { added, problems };
  }

  // Accepts "Name, email", "Name; email", tabs, or "Name <email>"; skips a header row.
  function parseList(text) {
    const out = [];
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      const angle = line.match(/^(.*)<([^>]+)>\s*$/);
      if (angle) {
        out.push({ name: angle[1].replace(/[",]/g, '').trim(), email: angle[2] });
        continue;
      }
      const parts = line.split(/[,;\t]/).map((s) => s.trim().replace(/^"|"$/g, ''));
      if (/^name$/i.test(parts[0]) && parts.some((p) => /^e-?mail$/i.test(p))) continue;
      const emailIdx = parts.findIndex((p) => p.includes('@'));
      if (emailIdx === -1) {
        out.push({ name: parts[0], email: '' });
        continue;
      }
      const name = parts.filter((_, i) => i !== emailIdx && parts[i]).join(' ');
      out.push({ name, email: parts[emailIdx] });
    }
    return out;
  }

  function report(result) {
    const parts = [];
    if (result.added) parts.push(`Added ${result.added} ${result.added === 1 ? 'person' : 'people'}.`);
    parts.push(...result.problems);
    flash('#people-msg', parts.join(' '), result.problems.length ? 'warn' : 'ok');
  }

  $('#add-person-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#person-name');
    const email = $('#person-email');
    const result = addPeople([{ name: name.value, email: email.value }]);
    report(result);
    if (result.added) {
      name.value = '';
      email.value = '';
    }
    name.focus();
  });

  $('#bulk-add').addEventListener('click', () => {
    const box = $('#bulk-input');
    const result = addPeople(parseList(box.value));
    report(result);
    if (result.added && !result.problems.length) box.value = '';
  });

  $('#csv-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    report(addPeople(parseList(await file.text())));
    e.target.value = '';
  });

  function removePerson(id) {
    if (isLocked()) return;
    const p = person(id);
    state.participants = state.participants.filter((x) => x.id !== id);
    state.exclusions = state.exclusions.filter(([a, b]) => a !== id && b !== id);
    invalidateDraw();
    save();
    render();
    flash('#people-msg', `Removed ${p.name}.`);
    $('#person-name').focus();
  }

  $('#clear-people').addEventListener('click', async () => {
    if (!state.participants.length || isLocked()) return;
    const ok = await confirmDialog('Remove everyone?', 'This also removes all rules and the current draw.', 'Remove everyone');
    if (!ok) return;
    state.participants = [];
    state.exclusions = [];
    invalidateDraw();
    save();
    render();
    flash('#people-msg', 'Everyone was removed.');
  });

  // ---------- Exclusion rules ----------

  $('#rule-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (isLocked()) return;
    const a = $('#rule-a').value;
    const b = $('#rule-b').value;
    if (!a || !b) return flash('#rules-msg', 'Pick two people.', 'warn');
    if (a === b) return flash('#rules-msg', 'Pick two different people.', 'warn');
    if (state.exclusions.some(([x, y]) => pairKey(x, y) === pairKey(a, b))) {
      return flash('#rules-msg', 'That rule already exists.', 'warn');
    }
    state.exclusions.push([a, b]);
    invalidateDraw();
    save();
    render();
    const feasible = checkFeasible(state.participants, state.exclusions);
    flash(
      '#rules-msg',
      `Added: ${person(a).name} and ${person(b).name} won't draw each other.` + (feasible.ok ? '' : ' ⚠ ' + feasible.reason),
      feasible.ok ? 'ok' : 'warn'
    );
  });

  function removeRule(index) {
    if (isLocked()) return;
    state.exclusions.splice(index, 1);
    invalidateDraw();
    save();
    render();
    flash('#rules-msg', 'Rule removed.');
    $('#rule-a').focus();
  }

  // ---------- Email settings ----------

  const settingsForm = $('#settings-form');
  settingsForm.addEventListener('input', (e) => {
    state.settings[e.target.name] = e.target.value.trim();
    save();
    renderBadges();
  });

  $('#toggle-token').addEventListener('click', (e) => {
    const input = $('#script-token');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    e.target.textContent = show ? 'Hide' : 'Show';
    e.target.setAttribute('aria-pressed', String(show));
  });

  $('#gen-token').addEventListener('click', () => {
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    $('#gen-token-out').textContent = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  });

  const emailReady = () => /^https:\/\/script\.google(usercontent)?\.com\//.test(state.settings.scriptUrl) && !!state.settings.token;

  // Calls the Apps Script web app. text/plain avoids a CORS preflight, which Apps Script can't answer.
  async function callScript(payload) {
    const res = await fetch(state.settings.scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token: state.settings.token, ...payload }),
    });
    let data;
    try {
      data = await res.json();
    } catch {
      throw new Error('Unexpected reply. Check the URL and that access is set to "Anyone".');
    }
    if (!data.ok) throw new Error(data.error || 'Unknown error');
    return data;
  }

  $('#test-connection').addEventListener('click', async (e) => {
    if (!emailReady()) return flash('#email-msg', 'Enter the web app URL and the token first.', 'warn');
    e.target.disabled = true;
    flash('#email-msg', 'Connecting…');
    try {
      const data = await callScript({ action: 'ping' });
      flash('#email-msg', `✅ Connected. You can send ${data.quota} more emails today.`, 'ok');
    } catch (err) {
      flash('#email-msg', '❌ ' + err.message, 'error');
    } finally {
      e.target.disabled = false;
    }
  });

  // Sample uses made-up names so it doesn't reveal a real match.
  $('#send-sample').addEventListener('click', async (e) => {
    if (!emailReady()) return flash('#email-msg', 'Enter the web app URL and the token first.', 'warn');
    if (!EMAIL_RE.test(state.settings.adminEmail)) return flash('#email-msg', 'Enter your own email first.', 'warn');
    e.target.disabled = true;
    flash('#email-msg', 'Sending sample…');
    try {
      await callScript({
        action: 'send',
        test: true,
        to: state.settings.adminEmail,
        giverName: 'Sample Giver',
        receiverName: 'Sample Colleague',
        eventName: state.settings.eventName,
      });
      flash('#email-msg', `✅ Sample sent to ${state.settings.adminEmail}. Check your inbox (and spam folder).`, 'ok');
    } catch (err) {
      flash('#email-msg', '❌ ' + err.message, 'error');
    } finally {
      e.target.disabled = false;
    }
  });

  // ---------- Draw ----------

  document.querySelectorAll('input[name="mode"]').forEach((radio) =>
    radio.addEventListener('change', (e) => {
      if (isLocked() || sending) return render();
      state.mode = e.target.value;
      save();
      render();
    })
  );

  $('#draw-btn').addEventListener('click', async () => {
    if (isLocked() || sending) return;
    const feasible = checkFeasible(state.participants, state.exclusions);
    if (!feasible.ok) return flash('#draw-msg', feasible.reason, 'warn');

    let pairs;
    try {
      pairs = draw(state.participants, state.exclusions);
    } catch (err) {
      return flash('#draw-msg', err.message, 'error');
    }

    $('#draw-btn').disabled = true;
    flash('#draw-msg', 'Shuffling names…');
    await shuffleAnimation();
    state.pairs = pairs;
    state.status = {};
    revealed = false;
    save();
    $('#draw-btn').disabled = false;
    render();
    flash(
      '#draw-msg',
      state.mode === 'trial'
        ? `🎉 Names drawn for ${pairs.length} people. Nothing was sent (trial mode).`
        : `🎉 Names drawn for ${pairs.length} people. Review and click "Send all emails" when ready.`,
      'ok'
    );
  });

  // Name chips jump around briefly; skipped when the user prefers reduced motion.
  function shuffleAnimation() {
    const stage = $('#stage');
    stage.replaceChildren(
      ...state.participants.map((p) => {
        const chip = document.createElement('span');
        chip.className = 'chip';
        chip.textContent = p.name;
        return chip;
      })
    );
    if (reduceMotion.matches) return Promise.resolve();
    const chips = [...stage.children];
    let ticks = 0;
    return new Promise((resolve) => {
      const timer = setInterval(() => {
        shuffle(chips).forEach((c) => stage.appendChild(c));
        chips.forEach((c) => (c.style.transform = `rotate(${Math.random() * 16 - 8}deg)`));
        if (++ticks >= 10) {
          clearInterval(timer);
          chips.forEach((c) => (c.style.transform = ''));
          resolve();
        }
      }, 110);
    });
  }

  $('#start-over').addEventListener('click', async () => {
    const ok = await confirmDialog(
      'Start over?',
      'This clears the current draw and its send status. People and rules stay. Anyone who already got an email keeps it, so tell them it\'s cancelled.',
      'Start over'
    );
    if (!ok) return;
    state.pairs = null;
    state.status = {};
    revealed = false;
    save();
    render();
    flash('#draw-msg', 'Draw cleared. People and rules are unlocked.');
  });

  // ---------- Sending ----------

  async function sendTo(pair) {
    const giver = person(pair.giver);
    const receiver = person(pair.receiver);
    state.status[pair.giver] = { state: 'sending' };
    renderStatus();
    try {
      await callScript({
        action: 'send',
        to: giver.email,
        giverName: giver.name,
        receiverName: receiver.name,
        eventName: state.settings.eventName,
      });
      state.status[pair.giver] = { state: 'sent' };
    } catch (err) {
      state.status[pair.giver] = { state: 'error', error: err.message };
    }
    save();
    renderStatus();
  }

  async function sendMany(pairs) {
    sending = true;
    render();
    for (const pair of pairs) await sendTo(pair);
    sending = false;
    render();
    const failed = state.pairs.filter((p) => state.status[p.giver]?.state === 'error').length;
    flash(
      '#draw-msg',
      failed ? `Finished with ${failed} failed. Use "Retry failed" or the retry button in that row.` : '✅ All emails sent!',
      failed ? 'warn' : 'ok'
    );
  }

  $('#send-all').addEventListener('click', async () => {
    if (!emailReady()) {
      flash('#draw-msg', 'Set up email first (step 3).', 'warn');
      return selectTab('email', true);
    }
    const todo = state.pairs.filter((p) => state.status[p.giver]?.state !== 'sent');
    if (!todo.length) return;
    const ok = await confirmDialog(
      `Send ${todo.length} real emails?`,
      'Each person will get an email saying who they give a present to. You can\'t take an email back once it\'s sent.',
      'Send emails'
    );
    if (ok) sendMany(todo);
  });

  $('#retry-failed').addEventListener('click', () =>
    sendMany(state.pairs.filter((p) => state.status[p.giver]?.state === 'error'))
  );

  // ---------- Admin list ----------

  $('#reveal-btn').addEventListener('click', () => {
    revealed = !revealed;
    renderAdmin();
  });

  $('#export-csv').addEventListener('click', () => {
    const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
    const rows = [['Giver', 'Giver email', 'Gives to', 'Receiver email']].concat(
      state.pairs.map(({ giver, receiver }) => {
        const g = person(giver);
        const r = person(receiver);
        return [g.name, g.email, r.name, r.email];
      })
    );
    const blob = new Blob([rows.map((r) => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'gift-exchange.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  });

  // ---------- Confirm dialog ----------

  function confirmDialog(title, text, okLabel) {
    const dlg = $('#confirm-dialog');
    $('#confirm-title').textContent = title;
    $('#confirm-text').textContent = text;
    $('#confirm-ok').textContent = okLabel;
    dlg.returnValue = '';
    dlg.showModal();
    return new Promise((resolve) =>
      dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true })
    );
  }

  // ---------- Rendering ----------

  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      // ARIA via setAttribute for browsers without ARIA property reflection.
      if (k.startsWith('aria')) node.setAttribute('aria-' + k.slice(4).toLowerCase(), v);
      else node[k] = v;
    }
    node.append(...children);
    return node;
  }

  function renderBadges() {
    $('#people-count').textContent = state.participants.length;
    $('#rules-count').textContent = state.exclusions.length;
    const ready = emailReady();
    const badge = $('#email-badge');
    badge.textContent = ready ? '✓' : '–';
    badge.setAttribute('aria-label', ready ? 'set up' : 'not set up');
    badge.classList.toggle('ok', ready);
  }

  function renderPeople() {
    const locked = isLocked();
    const list = $('#people-list');
    list.replaceChildren(
      ...state.participants.map((p) =>
        el(
          'li',
          {},
          el('span', { className: 'avatar', ariaHidden: 'true', textContent: p.name[0].toUpperCase() }),
          el('span', { className: 'who' }, el('strong', { textContent: p.name }), el('small', { textContent: p.email })),
          el('button', {
            type: 'button',
            className: 'btn icon',
            textContent: '✕',
            ariaLabel: `Remove ${p.name}`,
            disabled: locked,
            onclick: () => removePerson(p.id),
          })
        )
      )
    );
    $('#people-empty').hidden = state.participants.length > 0;
    $('#clear-people').disabled = locked || !state.participants.length;
    document.querySelectorAll('#add-person-form input, #add-person-form button, #bulk-add, #csv-file').forEach((x) => (x.disabled = locked));
  }

  function renderRules() {
    const locked = isLocked();
    for (const sel of ['#rule-a', '#rule-b']) {
      const select = $(sel);
      const current = select.value;
      select.replaceChildren(
        el('option', { value: '', textContent: 'Choose…' }),
        ...state.participants.map((p) => el('option', { value: p.id, textContent: p.name }))
      );
      if (person(current)) select.value = current;
      select.disabled = locked;
    }
    $('#rule-form button').disabled = locked || state.participants.length < 2;

    $('#rules-list').replaceChildren(
      ...state.exclusions.map(([a, b], i) =>
        el(
          'li',
          {},
          el('span', {}, el('strong', { textContent: person(a).name }), ' and ', el('strong', { textContent: person(b).name }), " won't draw each other"),
          el('button', {
            type: 'button',
            className: 'btn icon',
            textContent: '✕',
            ariaLabel: `Remove rule for ${person(a).name} and ${person(b).name}`,
            disabled: locked,
            onclick: () => removeRule(i),
          })
        )
      )
    );
    $('#rules-empty').hidden = state.exclusions.length > 0;
  }

  function renderSettings() {
    for (const input of settingsForm.elements) {
      if (input.name && document.activeElement !== input) input.value = state.settings[input.name] || '';
    }
  }

  function renderPreviews() {
    $('#previews').replaceChildren(
      ...state.pairs.map(({ giver, receiver }) => {
        const g = person(giver);
        const mail = buildEmail({ giverName: g.name, receiverName: person(receiver).name, eventName: state.settings.eventName });
        return el(
          'details',
          { className: 'preview' },
          el('summary', {}, el('strong', { textContent: g.name }), el('small', { textContent: ' ' + g.email })),
          el(
            'div',
            { className: 'mail' },
            el('div', { className: 'mail-head' }, el('div', { textContent: 'To: ' + g.email }), el('div', { textContent: 'Subject: ' + mail.subject })),
            el('pre', { className: 'mail-body', textContent: mail.text })
          )
        );
      })
    );
  }

  const STATUS_TEXT = { sending: '⏳ Sending…', sent: '✅ Sent', error: '❌ Failed' };

  function renderStatus() {
    if (!state.pairs) return;
    $('#status-body').replaceChildren(
      ...state.pairs.map((pair) => {
        const g = person(pair.giver);
        const s = state.status[pair.giver];
        const cell = el('td', { className: 'status ' + (s?.state || 'pending'), textContent: s ? STATUS_TEXT[s.state] : 'Not sent' });
        if (s?.error) cell.append(el('small', { textContent: ' ' + s.error }));
        const action = el('td', {});
        if (s?.state === 'error' && !sending) {
          action.append(
            el('button', {
              type: 'button',
              className: 'btn small',
              textContent: 'Retry',
              ariaLabel: `Retry email to ${g.name}`,
              onclick: () => sendMany([pair]),
            })
          );
        }
        return el('tr', {}, el('td', { textContent: g.name }), el('td', { textContent: g.email }), cell, action);
      })
    );
    const sent = state.pairs.filter((p) => state.status[p.giver]?.state === 'sent').length;
    const failed = state.pairs.filter((p) => state.status[p.giver]?.state === 'error').length;
    $('#send-progress').max = state.pairs.length;
    $('#send-progress').value = sent;
    $('#send-progress-text').textContent = `${sent} of ${state.pairs.length} sent` + (failed ? `, ${failed} failed` : '');
    $('#send-all').disabled = sending || sent === state.pairs.length;
    $('#send-all').textContent = sent ? '📨 Send remaining emails' : '📨 Send all emails';
    $('#retry-failed').hidden = !failed;
    $('#retry-failed').disabled = sending;
  }

  function renderAdmin() {
    $('#admin').hidden = !state.pairs;
    if (!state.pairs) return;
    const btn = $('#reveal-btn');
    btn.setAttribute('aria-expanded', String(revealed));
    btn.textContent = revealed ? '🙈 Hide list' : '👀 Reveal full list';
    $('#admin-list').hidden = !revealed;
    $('#admin-body').replaceChildren(
      ...(revealed ? state.pairs : []).map(({ giver, receiver }) =>
        el(
          'tr',
          {},
          el('td', { textContent: person(giver).name }),
          el('td', { className: 'arrow', ariaHidden: 'true', textContent: '🎁 →' }),
          el('td', { textContent: person(receiver).name })
        )
      )
    );
  }

  function renderDraw() {
    const locked = isLocked();
    document.querySelectorAll('input[name="mode"]').forEach((r) => {
      r.checked = r.value === state.mode;
      r.disabled = locked || sending;
    });
    $('#draw-btn').disabled = locked || sending;
    $('#draw-btn').textContent = state.pairs ? '🎲 Redraw' : '🎲 Draw names';
    $('#start-over').hidden = !locked;
    $('#start-over').disabled = sending;
    $('#stage').hidden = !!state.pairs;
    if (state.pairs) $('#stage').replaceChildren();

    const hasDraw = !!state.pairs;
    $('#trial-results').hidden = !(hasDraw && state.mode === 'trial');
    $('#live-results').hidden = !(hasDraw && state.mode === 'live');
    if (hasDraw && state.mode === 'trial') renderPreviews();
    if (hasDraw && state.mode === 'live') renderStatus();
    renderAdmin();
  }

  function render() {
    renderBadges();
    renderPeople();
    renderRules();
    renderSettings();
    renderDraw();
    $('#lock-banner').hidden = !isLocked();
  }

  // A send interrupted by closing the tab is shown as failed so it can be retried.
  for (const id in state.status) {
    if (state.status[id].state === 'sending') state.status[id] = { state: 'error', error: 'Interrupted. Check whether it arrived before retrying.' };
  }

  render();
})();
