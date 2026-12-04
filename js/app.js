/* =========================================
   BALANCE v2 — app.js
   Todo se guarda en localStorage: solo en este celular.
   Nada se envía a ningún lado; la usuaria decide si comparte sus datos (sección 10).

   Qué se guarda (claves de localStorage):
   - balance_profile         perfil + código anónimo
   - balance_periods         lista de periodos {start, end}
   - balance_phase_override  fase puesta a mano {phase, setOn}
   - balance_task_db         banco de tareas {id, name, icon, type, cost, minVersion}
   - balance_agenda          actividades con fecha real (ver sección 5)
   - balance_daily           revisión semanal, por día: {"2026-12-07": {energy, mood}}
   - balance_weeks           revisión semanal, por semana: {"2026-12-07": {saturation, reviewedAt}}
   - balance_active_days     días laborales que se muestran
========================================= */
const APP_VERSION = '2.1.0';

/* =========================================
   0. UTILIDADES (fechas, guardar/leer, texto seguro)
========================================= */
// Leer y guardar en localStorage (si algo falla, regresa el valor por defecto)
function load(key, fallback) {
    try {
        const value = JSON.parse(localStorage.getItem(key));
        return value === null || value === undefined ? fallback : value;
    } catch (e) {
        return fallback;
    }
}
function save(key, value) { localStorage.setItem(key, JSON.stringify(value)); }

// Evita que un nombre de tarea con < o > rompa la pantalla
function esc(text) {
    return String(text === null || text === undefined ? '' : text)
        .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

// Código anónimo de usuaria, ej. "B-7K2F" (sin letras que se confunden: I, L, O, 0, 1)
function newUserCode() {
    const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    let code = 'B-';
    for (let i = 0; i < 4; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
    return code;
}

// Fechas como texto "AAAA-MM-DD" (formato ISO): se ordenan bien y no dependen del idioma del celular
function isoDate(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function parseDate(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
function todayISO() { return isoDate(new Date()); }
function addDays(s, n) { const d = parseDate(s); d.setDate(d.getDate() + n); return isoDate(d); }
function daysBetween(a, b) { return Math.round((parseDate(b) - parseDate(a)) / 86400000); }
// Fecha y hora local, ej. "2026-12-07T09:41:05"
function nowLocal() {
    const d = new Date();
    return `${isoDate(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

const WEEKDAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
function weekdayOf(s) { return WEEKDAYS[parseDate(s).getDay()]; }
// Lunes de la semana de una fecha (las semanas van de lunes a domingo)
function mondayOf(s) { const wd = parseDate(s).getDay(); return addDays(s, wd === 0 ? -6 : 1 - wd); }
function shortDate(s) { return parseDate(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); }

// "09:30" + 45 min = "10:15" (sin pasar de 23:59)
function addMinutes(time, minutes) {
    const [h, m] = time.split(':').map(Number);
    const total = Math.min(h * 60 + m + minutes, 23 * 60 + 59);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
function fmtDuration(min) { return min < 60 ? `${min} min` : `${+(min / 60).toFixed(1)} h`; }
function fmtHours(min) { return `${+(min / 60).toFixed(1)} h`; }

function el(id) { return document.getElementById(id); }
function openModal(id) { el(id).classList.add('active'); }
function closeModals() { document.querySelectorAll('.modal-overlay').forEach(m => m.classList.remove('active')); }

/* =========================================
   1. CATÁLOGOS FIJOS
========================================= */
// Tipo de actividad (qué es) + costo de energía por defecto (cuánto cansa). El costo se puede cambiar por tarea.
const TASK_TYPES = [
    { name: 'Deep Work', icon: '🧠', cost: 'high' },
    { name: 'Learning', icon: '📚', cost: 'medium' },
    { name: 'Admin / Routine', icon: '⚙️', cost: 'low' },
    { name: 'Sports & Movement', icon: '🏃🏽‍♀️', cost: 'medium' },
    { name: 'Creative / Recreative', icon: '🎨', cost: 'low' },
    { name: 'Social', icon: '👥', cost: 'medium' },
    { name: 'Rest', icon: '☕', cost: 'low' }
];
function typeInfo(name) { return TASK_TYPES.find(t => t.name === name) || TASK_TYPES[0]; }

const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240];
const MOODS = ['angry', 'sad', 'serious', 'happy'];
const ENERGY_LABELS = ['', 'Low', 'Med', 'High'];
const DEFAULT_ACTIVE_DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'];

/* =========================================
   2. INICIO Y NAVEGACIÓN
========================================= */
window.onload = function () {
    migrateOldData();
    buildTypeButtons();

    const profile = getProfile();
    if (localStorage.getItem('balance_is_logged_in') === 'true' && profile) {
        enterApp(profile);
    } else {
        goToScreen('welcome-screen');
    }

    // PWA: guarda la app para que funcione sin internet (solo si se abre desde una página web, no como archivo)
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
        navigator.serviceWorker.register('sw.js');
    }
};

// Convierte los datos de la versión anterior al formato nuevo (sin borrar nada)
function migrateOldData() {
    if (!load('balance_profile', null) && localStorage.getItem('balance_user_name')) {
        const oldDx = localStorage.getItem('balance_diagnosis') || '';
        save('balance_profile', {
            userCode: newUserCode(),
            name: localStorage.getItem('balance_user_name'),
            email: '', age: '', stressTolerance: '',
            isRegular: localStorage.getItem('balance_is_regular') === 'true',
            diagnosis: (oldDx === 'Regular Cycle' || oldDx === 'Irregular Cycle') ? '' : oldDx,
            consentDate: '', createdAt: todayISO()
        });
    }
    // Banco de tareas viejo: {icon, name, category} → {id, name, icon, type, cost, minVersion}
    const bank = load('balance_task_db', []);
    let changed = false;
    bank.forEach(task => {
        if (!task.id) { task.id = newId(); changed = true; }
        if (!task.type) {
            const old = task.category === 'Social / Rest' ? 'Social' : task.category;
            const info = typeInfo(old);
            task.type = info.name;
            task.icon = info.icon;
            task.cost = info.cost;
            task.minVersion = '';
            delete task.category;
            changed = true;
        }
    });
    if (changed) save('balance_task_db', bank);
}

function goToScreen(screenId) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    el(screenId).classList.add('active');

    document.querySelectorAll('.nav-icon').forEach(icon => {
        icon.classList.toggle('active-icon', icon.dataset.screen === screenId);
    });

    const outside = ['welcome-screen', 'login-screen', 'register-screen'].includes(screenId);
    document.querySelector('.bottom-nav').style.display = outside ? 'none' : 'flex';

    if (screenId === 'home-screen') renderHome();
    if (screenId === 'cycle-screen') renderCycleScreen();
    if (screenId === 'tasks-screen') renderTaskLibrary();
    if (screenId === 'ai-screen') {
        el('ia-profile-data').innerText = profileLabel(getProfile());
        el('ia-phase-data').innerText = cycleInfo(todayISO()).phase;
        el('anova-results').style.display = 'none';
    }
    window.scrollTo(0, 0);
}

/* =========================================
   3. CUENTA (PERFIL LOCAL)
   La cuenta vive en este celular. El código anónimo identifica los datos
   que se comparten, en lugar del nombre o el email.
========================================= */
function getProfile() { return load('balance_profile', null); }

function profileLabel(p) {
    if (!p) return 'Not registered';
    return p.isRegular ? 'Regular cycle' : (p.diagnosis || 'Irregular cycle');
}

function enterApp(profile) {
    el('home-username').innerText = profile.name.toUpperCase();
    goToScreen('home-screen');
}

function loginUser() {
    const name = el('login-name').value.trim();
    const profile = getProfile();
    if (name === '') return alert('Please enter your user name.');
    if (!profile) return alert('There is no account on this phone yet. Please register first.');
    if (name.toLowerCase() !== profile.name.toLowerCase()) return alert('That user name does not match the account on this phone.');
    localStorage.setItem('balance_is_logged_in', 'true');
    enterApp(profile);
}

function logoutUser() {
    localStorage.setItem('balance_is_logged_in', 'false');
    goToScreen('welcome-screen');
}

let regIsRegular = null; // null = no ha elegido
function setRegularity(isRegular) {
    regIsRegular = isRegular;
    el('btn-reg-yes').classList.toggle('active', isRegular);
    el('btn-reg-no').classList.toggle('active', !isRegular);
    el('sop-question').style.display = isRegular ? 'none' : 'block';
}

function saveProfile() {
    const name = el('reg-name').value.trim();
    if (name === '') return alert('Please enter your user name.');
    if (regIsRegular === null) return alert('Please answer whether your cycle is regular.');
    if (!el('reg-consent').checked) return alert('Please read and accept the data note before registering.');

    const existing = getProfile();
    if (existing && !confirm('There is already an account on this phone (' + existing.name + '). Replace its profile details? Your logged data is kept.')) return;

    const profile = {
        userCode: existing ? existing.userCode : newUserCode(), // el código no cambia: así los datos siguen siendo de la misma persona
        name: name,
        email: el('reg-email').value.trim(),
        age: el('reg-age').value ? Number(el('reg-age').value) : '',
        isRegular: regIsRegular,
        diagnosis: regIsRegular ? '' : el('reg-dx').value.trim(),
        stressTolerance: Number(el('reg-stress').value),
        consentDate: todayISO(),
        createdAt: existing ? existing.createdAt : todayISO()
    };
    save('balance_profile', profile);
    localStorage.setItem('balance_is_logged_in', 'true');
    enterApp(profile);
}

/* =========================================
   4. CICLO
   Se guardan las FECHAS de los periodos; la fase se calcula cada día a partir de ellas.
========================================= */
function getPeriods() {
    return load('balance_periods', []).slice().sort((a, b) => (a.start < b.start ? -1 : 1));
}

// Duración promedio del ciclo con los periodos registrados (28 si todavía no hay suficientes)
function avgCycleLength(periods) {
    const gaps = [];
    for (let i = 1; i < periods.length; i++) {
        const gap = daysBetween(periods[i - 1].start, periods[i].start);
        if (gap >= 15 && gap <= 90) gaps.push(gap); // ignora registros que no parecen un ciclo
    }
    if (gaps.length === 0) return 28;
    return Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length);
}

// Día del ciclo y fase estimada para una fecha "AAAA-MM-DD"
function cycleInfo(dateStr) {
    const periods = getPeriods();
    const L = avgCycleLength(periods);
    const info = { cycleDay: null, phase: 'Not set', source: 'none', cycleLength: L, bleeding: false };

    const past = periods.filter(p => p.start <= dateStr);
    const last = past[past.length - 1];

    if (last) {
        info.cycleDay = daysBetween(last.start, dateStr) + 1;
        let bleed = 5; // si no hay fecha de fin, se suponen 5 días
        if (last.end && last.end >= last.start) bleed = daysBetween(last.start, last.end) + 1;
        info.bleeding = info.cycleDay <= bleed;

        // Ovulación estimada ~14 días antes del siguiente periodo (aproximación estándar, no exacta)
        const ovulation = Math.max(bleed + 2, L - 14);
        if (info.cycleDay <= bleed) info.phase = 'Menstrual phase';
        else if (info.cycleDay < ovulation - 1) info.phase = 'Follicular phase';
        else if (info.cycleDay <= ovulation + 1) info.phase = 'Ovulatory phase';
        else if (info.cycleDay <= L + 7) info.phase = 'Luteal phase';
        else info.phase = 'Unknown (period late)';
        info.source = 'calculated';
    }

    // La fase manual manda desde el día en que se puso hasta que se registra un periodo nuevo
    const override = load('balance_phase_override', null);
    if (override && override.setOn <= dateStr && (!last || last.start <= override.setOn)) {
        info.phase = override.phase;
        info.source = 'manual';
    }
    return info;
}

function openCycleModal() {
    el('period-start-date').value = '';
    el('period-end-date').value = '';
    const info = cycleInfo(todayISO());
    el('manual-phase-select').value = info.source === 'manual' ? info.phase : '';
    openModal('cycle-options-modal');
}

function saveCycleData() {
    const start = el('period-start-date').value;
    const end = el('period-end-date').value;
    const manual = el('manual-phase-select').value;
    const today = todayISO();
    const hadOverride = cycleInfo(today).source === 'manual';

    if (!start && !manual && !hadOverride) return alert('Please select a start date or choose a manual phase.');

    if (start) {
        if (start > today) return alert('The start date cannot be in the future.');
        if (end && end < start) return alert('The end date cannot be before the start date.');
        const periods = getPeriods().filter(p => p.start !== start);
        periods.push({ start: start, end: end || null });
        save('balance_periods', periods);
    }

    if (manual) save('balance_phase_override', { phase: manual, setOn: today });
    else localStorage.removeItem('balance_phase_override'); // "Let app calculate"

    closeModals();
    renderCycleScreen();
}

function deletePeriod(start) {
    if (!confirm('Delete the period that started on ' + shortDate(start) + '?')) return;
    save('balance_periods', getPeriods().filter(p => p.start !== start));
    renderCycleScreen();
}

function renderCycleScreen() {
    const info = cycleInfo(todayISO());
    const periods = getPeriods();
    const phaseText = info.phase + (info.source === 'manual' ? ' (manual)' : '');

    el('current-phase-display').innerText = phaseText;
    el('summary-diagnosis').innerText = profileLabel(getProfile());
    el('summary-cycle-day').innerText = info.cycleDay ? info.cycleDay : 'Log a period first';
    el('summary-phase').innerText = phaseText;
    el('summary-cycle-length').innerText = periods.length >= 2 ? `${info.cycleLength} days` : '28 days (default until you log 2 periods)';

    const list = el('period-list');
    if (periods.length === 0) {
        list.innerHTML = '<p style="font-size: 0.85rem; opacity: 0.5;">No periods logged yet.</p>';
        return;
    }
    list.innerHTML = periods.slice().reverse().map(p => `
        <div class="library-item" style="padding: 10px 5px;">
            <div class="library-details">
                <span style="font-weight: 700;">${shortDate(p.start)}, ${p.start.slice(0, 4)}</span>
                <span style="font-size: 0.75rem; opacity: 0.6;">${p.end ? 'until ' + shortDate(p.end) + ' (' + (daysBetween(p.start, p.end) + 1) + ' days)' : 'end not logged'}</span>
            </div>
            <button class="delete-task-btn" onclick="deletePeriod('${p.start}')">✖</button>
        </div>`).join('');
}

/* =========================================
   5. AGENDA SEMANAL
   Cada actividad se guarda como un dato con fecha real:
   {id, date, time, duration, taskId, name, icon, type, cost, minVersion,
    useMin, kind (FIXED/FLEX), done, doneAt, energyLeft, createdAt}
   Nombre, tipo y costo se copian de la tarea al agregarla: si luego editas
   el banco, la historia no cambia.
========================================= */
let weekOffset = 0;                    // 0 = esta semana, 1 = la siguiente, -1 = la anterior
let openDays = new Set([todayISO()]);  // días desplegados
let targetDate = null;                 // día al que se agrega una tarea
let pendingEntryId = null;             // actividad esperando su nivel de energía

function getAgenda() { return load('balance_agenda', []); }
function saveAgenda(agenda) { save('balance_agenda', agenda); }
function shownMonday() { return addDays(mondayOf(todayISO()), 7 * weekOffset); }
function entriesOfWeek(monday) {
    const sunday = addDays(monday, 6);
    return getAgenda().filter(e => e.date >= monday && e.date <= sunday);
}

function changeWeek(n) { weekOffset += n; renderHome(); }

function renderHome() {
    const profile = getProfile();
    if (profile) el('home-username').innerText = profile.name.toUpperCase();
    renderReviewPrompt();
    renderWeekNav();
    renderResults();
    renderAgendaDays();
}

function renderWeekNav() {
    const monday = shownMonday();
    const labels = { '-1': 'LAST WEEK', '0': 'THIS WEEK', '1': 'NEXT WEEK' };
    el('week-label').innerText = labels[weekOffset] || 'WEEK';
    el('week-range').innerText = `${shortDate(monday)} – ${shortDate(addDays(monday, 6))}`;
}

// Resultados reales de la semana mostrada: horas hechas vs. planeadas
function renderResults() {
    const week = entriesOfWeek(shownMonday());
    const planned = week.reduce((s, e) => s + e.duration, 0);
    const done = week.filter(e => e.done).reduce((s, e) => s + e.duration, 0);
    el('progress-fill').style.width = planned ? Math.round(done / planned * 100) + '%' : '0%';
    el('results-text').innerText = planned
        ? `Done: ${fmtHours(done)} of ${fmtHours(planned)} planned`
        : 'No activities planned for this week yet.';
    el('results-types').innerText = TASK_TYPES
        .map(t => {
            const minutes = week.filter(e => e.done && e.type === t.name).reduce((s, e) => s + e.duration, 0);
            return minutes ? `${t.icon} ${fmtHours(minutes)}` : null;
        })
        .filter(Boolean)
        .join('  ·  ');
}

function renderAgendaDays() {
    const monday = shownMonday();
    const agenda = getAgenda();
    const activeDays = load('balance_active_days', DEFAULT_ACTIVE_DAYS);
    document.querySelectorAll('.day-cb').forEach(cb => { cb.checked = activeDays.includes(cb.value); });

    const list = el('agenda-list');
    list.innerHTML = '';
    for (let i = 0; i < 7; i++) {
        const date = addDays(monday, i);
        const weekday = weekdayOf(date);
        const entries = agenda.filter(e => e.date === date).sort((a, b) => a.time.localeCompare(b.time));
        if (!activeDays.includes(weekday) && entries.length === 0) continue;

        const isOpen = openDays.has(date);
        const isToday = date === todayISO();
        const li = document.createElement('li');
        li.className = 'task-item';
        li.innerHTML = `
            <div class="task-day ${isOpen ? 'active' : ''} ${entries.length ? 'has-tasks' : ''}" onclick="toggleDay('${date}')">
                ${weekday}${isToday ? ' · TODAY' : ''}
                <span class="task-day-date">${shortDate(date).toUpperCase()}</span>
            </div>
            <div class="daily-tasks-container ${isOpen ? 'expanded' : ''}" data-date="${date}">
                ${entries.map(entryHTML).join('')}
                <button class="add-task-btn" onclick="openTaskSelector('${date}')">+ Add Activity</button>
            </div>`;
        list.appendChild(li);
    }
}

// Un renglón limpio por actividad. Los controles para editar solo aparecen al tocarla.
let expandedEntry = null; // id de la actividad abierta para editar

function entryHTML(e) {
    const usingMin = e.useMin && e.minVersion;
    const shownName = usingMin ? '↓ ' + esc(e.minVersion) : esc(e.name);
    const isOpen = expandedEntry === e.id;
    return `
    <div class="sub-task-item ${e.done ? 'done' : ''} ${isOpen ? 'editing' : ''}" data-id="${e.id}">
        <div class="entry-row">
            <span class="drag-handle" onpointerdown="startDrag(event, '${e.id}')" aria-label="Drag to reorder">⋮⋮</span>
            <div class="entry-main" onclick="toggleEntryEditor('${e.id}')">
                <span class="entry-time-text">${e.time}</span>
                <span class="task-icon">${e.icon}</span>
                <span class="task-name">${shownName}</span>
            </div>
            <span class="entry-kind ${e.kind === 'FLEX' ? 'flex' : ''}">${e.kind}</span>
            <button class="timer-play-btn" onclick="completeEntry('${e.id}')" aria-label="Done">✔</button>
        </div>
        ${usingMin ? `<div class="entry-sub">minimum version of: ${esc(e.name)}</div>` : ''}
        ${e.done && e.energyLeft ? `<div class="entry-sub">energy left: ${ENERGY_LABELS[e.energyLeft].toLowerCase()}</div>` : ''}
        ${isOpen ? entryEditorHTML(e) : ''}
    </div>`;
}

// Panel de edición: hora, duración, FIXED/FLEX, versión mínima, mover de día, borrar
function entryEditorHTML(e) {
    const durations = DURATIONS.includes(e.duration) ? DURATIONS : [...DURATIONS, e.duration].sort((a, b) => a - b);
    const monday = mondayOf(e.date);
    const moveOptions = [];
    for (let i = 0; i < 14; i++) {
        const d = addDays(monday, i);
        moveOptions.push(`<option value="${d}" ${d === e.date ? 'selected' : ''}>${weekdayOf(d).slice(0, 3)} ${shortDate(d)}</option>`);
    }
    return `
    <div class="entry-editor">
        <label>TIME <input type="time" value="${e.time}" onchange="updateEntry('${e.id}', 'time', this.value)"></label>
        <label>DURATION
            <select onchange="updateEntry('${e.id}', 'duration', Number(this.value))">
                ${durations.map(d => `<option value="${d}" ${d === e.duration ? 'selected' : ''}>${fmtDuration(d)}</option>`).join('')}
            </select>
        </label>
        <label>MOVE TO <select onchange="moveEntry('${e.id}', this.value)">${moveOptions.join('')}</select></label>
        <div class="editor-buttons">
            <span class="text-toggle ${e.kind === 'FIXED' ? 'active' : ''}" onclick="updateEntry('${e.id}', 'kind', 'FIXED')">FIXED</span>
            <span class="text-toggle ${e.kind === 'FLEX' ? 'active' : ''}" onclick="updateEntry('${e.id}', 'kind', 'FLEX')">FLEX</span>
            ${e.minVersion ? `<span class="text-toggle ${e.useMin ? 'active' : ''}" onclick="toggleMin('${e.id}')">↓ MIN</span>` : ''}
        </div>
        <div class="editor-buttons">
            <button class="text-btn" onclick="deleteEntry('${e.id}')">DELETE</button>
            <button class="text-btn" onclick="toggleEntryEditor('${e.id}')">CLOSE</button>
        </div>
    </div>`;
}

function toggleEntryEditor(id) {
    expandedEntry = expandedEntry === id ? null : id;
    renderAgendaDays();
}

function moveEntry(id, newDate) {
    updateEntry(id, 'date', newDate);
    openDays.add(newDate);
    if (mondayOf(newDate) !== shownMonday()) {
        alert('Moved to ' + weekdayOf(newDate) + ' ' + shortDate(newDate) + ' (next week).');
    }
    renderHome();
}

function toggleDay(date) {
    if (openDays.has(date)) openDays.delete(date); else openDays.add(date);
    renderAgendaDays();
}

/* ---------- Arrastrar para reordenar (dentro de un día) ----------
   Las horas se quedan fijas y las actividades cambian de lugar:
   09:00 A, 10:00 B, 11:00 C → arrastrar C arriba → 09:00 C, 10:00 A, 11:00 B.
   Funciona con el dedo (pointer events) sin librerías. */
let drag = null;

function startDrag(ev, id) {
    ev.preventDefault();
    const item = ev.target.closest('.sub-task-item');
    drag = {
        id: id, item: item, container: item.parentElement,
        startY: ev.clientY, startScroll: window.scrollY, lastY: ev.clientY
    };
    item.classList.add('dragging');
    const handle = ev.target;
    handle.setPointerCapture(ev.pointerId);
    handle.onpointermove = onDragMove;
    handle.onpointerup = endDrag;
    handle.onpointercancel = endDrag;
}

// Posición donde caería la actividad, según dónde está el dedo
function dropIndex(clientY) {
    const others = [...drag.container.querySelectorAll('.sub-task-item')].filter(x => x !== drag.item);
    let index = others.length;
    for (let i = 0; i < others.length; i++) {
        const r = others[i].getBoundingClientRect();
        if (clientY < r.top + r.height / 2) { index = i; break; }
    }
    return { others: others, index: index };
}

function onDragMove(ev) {
    if (!drag) return;
    drag.lastY = ev.clientY;
    // Si el dedo llega al borde de la pantalla, la página se desplaza sola
    if (ev.clientY > window.innerHeight - 110) window.scrollBy(0, 10);
    if (ev.clientY < 60) window.scrollBy(0, -10);
    const dy = ev.clientY - drag.startY + (window.scrollY - drag.startScroll);
    drag.item.style.transform = `translateY(${dy}px)`;

    const { others, index } = dropIndex(ev.clientY);
    others.forEach(x => x.classList.remove('drop-above', 'drop-below'));
    if (others.length) {
        if (index < others.length) others[index].classList.add('drop-above');
        else others[others.length - 1].classList.add('drop-below');
    }
}

function endDrag(ev) {
    if (!drag) return;
    const handle = ev.target;
    handle.onpointermove = handle.onpointerup = handle.onpointercancel = null;
    const { others, index } = dropIndex(drag.lastY);
    const newOrder = others.map(x => x.dataset.id);
    newOrder.splice(index, 0, drag.id);
    const date = drag.container.dataset.date;
    drag = null;
    applyOrder(date, newOrder);
}

// Reasigna las horas del día (ordenadas) a las actividades en su nuevo orden
function applyOrder(date, orderedIds) {
    const agenda = getAgenda();
    const dayEntries = agenda.filter(e => e.date === date);
    const slots = dayEntries.map(e => e.time).sort();
    orderedIds.forEach((id, i) => {
        const entry = dayEntries.find(e => e.id === id);
        if (entry) entry.time = slots[i];
    });
    saveAgenda(agenda);
    renderHome();
}

// Cambia un campo de una actividad y guarda
function updateEntry(id, field, value) {
    const agenda = getAgenda();
    const entry = agenda.find(e => e.id === id);
    if (!entry) return;
    entry[field] = value;
    saveAgenda(agenda);
    renderHome();
}

function toggleEntryKind(id) {
    const entry = getAgenda().find(e => e.id === id);
    if (entry) updateEntry(id, 'kind', entry.kind === 'FIXED' ? 'FLEX' : 'FIXED');
}

function toggleMin(id) {
    const entry = getAgenda().find(e => e.id === id);
    if (entry) updateEntry(id, 'useMin', !entry.useMin);
}

function deleteEntry(id) {
    const entry = getAgenda().find(e => e.id === id);
    if (!entry) return;
    if (entry.done && !confirm(`"${entry.name}" is already done and has data. Delete it anyway?`)) return;
    saveAgenda(getAgenda().filter(e => e.id !== id));
    renderHome();
}

function openTaskSelector(date) {
    targetDate = date;
    renderTaskLibrary();
    openModal('selector-modal');
}

function addTaskToDay(taskId) {
    const task = load('balance_task_db', []).find(t => t.id === taskId);
    if (!task || !targetDate) return;
    const agenda = getAgenda();

    // Hora sugerida: cuando termina la última actividad del día, o 09:00
    const sameDay = agenda.filter(e => e.date === targetDate).sort((a, b) => a.time.localeCompare(b.time));
    const lastEntry = sameDay[sameDay.length - 1];
    const time = lastEntry ? addMinutes(lastEntry.time, lastEntry.duration) : '09:00';

    agenda.push({
        id: newId(), date: targetDate, time: time, duration: 60,
        taskId: task.id, name: task.name, icon: task.icon, type: task.type, cost: task.cost,
        minVersion: task.minVersion || '', useMin: false, kind: 'FIXED',
        done: false, doneAt: null, energyLeft: null, createdAt: nowLocal()
    });
    saveAgenda(agenda);
    openDays.add(targetDate);
    closeModals();
    renderHome();
}

// Copia las actividades de la semana anterior a la semana mostrada (sin marcar como hechas)
function copyPreviousWeek() {
    const monday = shownMonday();
    const previous = entriesOfWeek(addDays(monday, -7));
    if (previous.length === 0) return alert('The previous week has no activities to copy.');
    const current = entriesOfWeek(monday);
    if (current.length > 0 && !confirm(`This week already has ${current.length} activities. Add the ${previous.length} from the previous week too?`)) return;
    if (current.length === 0 && !confirm(`Copy ${previous.length} activities from the previous week?`)) return;

    const agenda = getAgenda();
    previous.forEach(e => {
        agenda.push(Object.assign({}, e, {
            id: newId(), date: addDays(e.date, 7), useMin: false,
            done: false, doneAt: null, energyLeft: null, createdAt: nowLocal()
        }));
    });
    saveAgenda(agenda);
    renderHome();
}

function saveActiveDays() {
    const selected = Array.from(document.querySelectorAll('.day-cb:checked')).map(cb => cb.value);
    if (selected.length === 0) return alert('Please select at least one day.');
    save('balance_active_days', selected);
    closeModals();
    renderHome(); // ya no borra tareas: solo cambia qué días vacíos se muestran
}

/* =========================================
   6. TERMINAR UNA ACTIVIDAD (✔ + ENERGÍA)
========================================= */
function completeEntry(id) {
    const entry = getAgenda().find(e => e.id === id);
    if (!entry) return;
    if (entry.done) {
        // Tocar ✔ otra vez deshace (por si fue un error)
        if (!confirm(`Mark "${entry.name}" as not done? Its energy rating will be removed.`)) return;
        const agenda = getAgenda();
        Object.assign(agenda.find(e => e.id === id), { done: false, doneAt: null, energyLeft: null });
        saveAgenda(agenda);
        renderHome();
        return;
    }
    pendingEntryId = id;
    openModal('energy-modal');
}

// level: 1, 2, 3, o null si la usuaria elige "Skip"
function logEnergy(level) {
    const agenda = getAgenda();
    const entry = agenda.find(e => e.id === pendingEntryId);
    if (entry) {
        entry.done = true;
        entry.doneAt = nowLocal();
        entry.energyLeft = level;
        saveAgenda(agenda);
    }
    pendingEntryId = null;
    closeModals();
    renderHome();
}

/* =========================================
   7. BANCO DE TAREAS
========================================= */
let editingTaskId = null; // null = tarea nueva
let tempType = TASK_TYPES[0].name;
let tempCost = TASK_TYPES[0].cost;

function buildTypeButtons() {
    el('type-buttons').innerHTML = TASK_TYPES.map(t =>
        `<button class="menu-link cat-select-btn" data-type="${t.name}" onclick="selectNewTaskType('${t.name}')" style="width: 100%; text-align: left;">${t.icon} ${t.name}</button>`
    ).join('');
}

function selectNewTaskType(name) {
    tempType = name;
    document.querySelectorAll('.cat-select-btn').forEach(b => { b.style.opacity = b.dataset.type === name ? '1' : '0.4'; });
    selectNewTaskCost(typeInfo(name).cost); // propone el costo típico; se puede cambiar
}

function selectNewTaskCost(cost) {
    tempCost = cost;
    document.querySelectorAll('.cost-toggle').forEach(b => b.classList.toggle('active', b.dataset.cost === cost));
}

function openTaskEditor(taskId) {
    editingTaskId = taskId;
    const task = taskId ? load('balance_task_db', []).find(t => t.id === taskId) : null;
    el('create-modal-title').innerText = task ? 'Edit Task Type' : 'New Task Type';
    el('new-db-task-name').value = task ? task.name : '';
    el('new-db-task-min').value = task ? (task.minVersion || '') : '';
    selectNewTaskType(task ? task.type : TASK_TYPES[0].name);
    if (task) selectNewTaskCost(task.cost);
    openModal('create-modal');
}

function saveNewTask() {
    const name = el('new-db-task-name').value.trim();
    if (name === '') return alert('Please enter a task name.');
    const bank = load('balance_task_db', []);
    const data = { name: name, type: tempType, icon: typeInfo(tempType).icon, cost: tempCost, minVersion: el('new-db-task-min').value.trim() };

    if (editingTaskId) Object.assign(bank.find(t => t.id === editingTaskId), data);
    else bank.push(Object.assign({ id: newId() }, data));

    save('balance_task_db', bank);
    closeModals();
    renderTaskLibrary();
}

function deleteTaskFromDB(taskId) {
    const bank = load('balance_task_db', []);
    const task = bank.find(t => t.id === taskId);
    if (!task || !confirm(`Delete "${task.name}" from the bank? Activities already in your agenda are kept.`)) return;
    save('balance_task_db', bank.filter(t => t.id !== taskId));
    renderTaskLibrary();
}

function renderTaskLibrary() {
    const bank = load('balance_task_db', []);
    const costLabel = { low: 'low energy', medium: 'medium energy', high: 'high energy' };
    const details = t => `
        <div class="library-details">
            <span class="library-name">${esc(t.name)}</span>
            <span class="library-cat">${esc(t.type)} · ${costLabel[t.cost] || ''}</span>
            ${t.minVersion ? `<span class="library-cat">↓ ${esc(t.minVersion)}</span>` : ''}
        </div>`;

    el('database-list').innerHTML = bank.length === 0
        ? '<p style="font-size: 0.85rem; opacity: 0.5;">Your bank is empty. Create your first task type.</p>'
        : bank.map(t => `
            <div class="library-item">
                <div class="library-icon">${t.icon}</div>
                <div style="flex-grow: 1; cursor: pointer;" onclick="openTaskEditor('${t.id}')">${details(t)}</div>
                <button class="delete-task-btn" style="font-size: 1.2rem;" onclick="deleteTaskFromDB('${t.id}')">✖</button>
            </div>`).join('');

    el('selector-list').innerHTML = bank.length === 0
        ? '<p style="font-size: 0.85rem; opacity: 0.6; padding: 15px;">Your task bank is empty. Create task types in the Task Bank tab first.</p>'
        : bank.map(t => `
            <div class="library-item" style="cursor: pointer;" onclick="addTaskToDay('${t.id}')">
                <div class="library-icon">${t.icon}</div>${details(t)}
            </div>`).join('');
}

/* =========================================
   8. REVISIÓN SEMANAL (DOMINGO EN LA NOCHE)
   Por día: energía general (1-3) y humor. Por semana: qué tan saturada terminó.
========================================= */
let reviewMonday = null;
let reviewDraft = null; // cambios sin guardar

function renderReviewPrompt() {
    const today = todayISO();
    const isSunday = weekdayOf(today) === 'SUNDAY';
    const reviewed = load('balance_weeks', {})[mondayOf(today)];
    el('review-prompt').innerHTML = (isSunday && !reviewed)
        ? `<button class="add-task-btn" style="opacity: 1;" onclick="openWeeklyReview()">🗓️ IT'S SUNDAY · WEEKLY REVIEW (1 MIN)</button>`
        : `<button class="text-btn" onclick="openWeeklyReview()">🗓️ WEEKLY REVIEW</button>`;
}

// El domingo se revisa la semana que termina; otro día, la semana pasada
function openWeeklyReview() {
    const today = todayISO();
    reviewMonday = weekdayOf(today) === 'SUNDAY' ? mondayOf(today) : addDays(mondayOf(today), -7);
    loadReviewDraft();
    renderWeeklyReview();
    openModal('review-modal');
}

function changeReviewWeek(n) {
    reviewMonday = addDays(reviewMonday, 7 * n);
    loadReviewDraft();
    renderWeeklyReview();
}

function loadReviewDraft() {
    const daily = load('balance_daily', {});
    const week = load('balance_weeks', {})[reviewMonday];
    reviewDraft = { days: {}, saturation: week ? week.saturation : null };
    for (let i = 0; i < 7; i++) {
        const date = addDays(reviewMonday, i);
        reviewDraft.days[date] = {
            energy: daily[date] ? daily[date].energy : null,
            mood: daily[date] ? daily[date].mood : null
        };
    }
}

function setReviewEnergy(date, level) {
    const day = reviewDraft.days[date];
    day.energy = day.energy === level ? null : level;
    renderWeeklyReview();
}
function setReviewMood(date, mood) {
    const day = reviewDraft.days[date];
    day.mood = day.mood === mood ? null : mood;
    renderWeeklyReview();
}
function setReviewSaturation(level) {
    reviewDraft.saturation = reviewDraft.saturation === level ? null : level;
    renderWeeklyReview();
}

function renderWeeklyReview() {
    const today = todayISO();
    el('review-week-label').innerText = `${shortDate(reviewMonday)} – ${shortDate(addDays(reviewMonday, 6))}`;

    el('review-days').innerHTML = Object.keys(reviewDraft.days).map(date => {
        const day = reviewDraft.days[date];
        const future = date > today;
        return `
        <div class="review-row" style="${future ? 'opacity: 0.3; pointer-events: none;' : ''}">
            <div class="review-day">${weekdayOf(date).slice(0, 3)}<br><small>${shortDate(date)}</small></div>
            <div class="review-energy">
                ${[1, 2, 3].map(lv => `<span class="text-toggle ${day.energy === lv ? 'active' : ''}" onclick="setReviewEnergy('${date}', ${lv})">${ENERGY_LABELS[lv]}</span>`).join('')}
            </div>
            <div class="review-mood">
                ${MOODS.map(m => `<button class="mood-btn small ${day.mood === m ? 'active' : ''}" onclick="setReviewMood('${date}', '${m}')"><img src="assets/${m}.png" alt="${m}"></button>`).join('')}
            </div>
        </div>`;
    }).join('');

    el('review-saturation').innerHTML = [1, 2, 3].map(lv =>
        `<span class="text-toggle ${reviewDraft.saturation === lv ? 'active' : ''}" onclick="setReviewSaturation(${lv})">${['', 'LOW', 'MEDIUM', 'HIGH'][lv]}</span>`
    ).join('');

    // Resumen automático de la agenda de esa semana
    const week = entriesOfWeek(reviewMonday);
    const flexNotDone = week.filter(e => e.kind === 'FLEX' && !e.done);
    el('review-summary').innerHTML = week.length === 0
        ? 'No activities were planned this week.'
        : `Activities done: <b>${week.filter(e => e.done).length} of ${week.length}</b>` +
          (flexNotDone.length ? `<br>FLEX not done: ${flexNotDone.map(e => esc(e.name)).join(', ')}` : '');
}

function saveWeeklyReview() {
    const daily = load('balance_daily', {});
    Object.keys(reviewDraft.days).forEach(date => {
        const day = reviewDraft.days[date];
        if (day.energy || day.mood) daily[date] = { energy: day.energy, mood: day.mood };
        else delete daily[date];
    });
    save('balance_daily', daily);

    const weeks = load('balance_weeks', {});
    weeks[reviewMonday] = { saturation: reviewDraft.saturation, reviewedAt: nowLocal() };
    save('balance_weeks', weeks);

    closeModals();
    renderHome();
}

/* =========================================
   9. B-IA: SUGERENCIA PARA MAÑANA
   Reglas simples (no es un modelo estadístico):
   1. Estima la energía de mañana con el promedio de tu energía registrada
      en la misma fase (o en general si hay pocos datos).
   2. Si la energía esperada es baja, propone la versión mínima de tus FLEX
      de costo alto o medio. Las FIXED nunca cambian.
========================================= */
let currentAISuggestion = []; // ids de actividades de mañana que pasarían a versión mínima

function energyLogs() {
    // Una "medición" = actividad hecha con energía registrada, + fase de ese día
    return getAgenda()
        .filter(e => e.done && e.energyLeft)
        .map(e => Object.assign({}, e, { phase: cycleInfo(e.date).phase }));
}

function latestMood() {
    const daily = load('balance_daily', {});
    const today = todayISO();
    for (let i = 0; i < 3; i++) {
        const d = daily[addDays(today, -i)];
        if (d && d.mood) return d.mood.toUpperCase();
    }
    return 'UNKNOWN';
}

function runPrediction() {
    const today = todayISO();
    const tomorrow = addDays(today, 1);
    const phaseToday = cycleInfo(today).phase;
    const phaseTomorrow = cycleInfo(tomorrow).phase;
    const diagLower = (profileLabel(getProfile()) || '').toLowerCase();
    const mood = latestMood();
    const logs = energyLogs();

    const todayLogs = logs.filter(l => l.date === today).sort((a, b) => (a.doneAt < b.doneAt ? -1 : 1));
    const latestEnergyToday = todayLogs.length ? todayLogs[todayLogs.length - 1].energyLeft : null;

    let energyText = '';
    let focusList = '';
    let isSopOverride = false;

    // --- A. Ajuste para perfil SOP/PCOS: lo que reportas hoy pesa más que la fase ---
    if (diagLower.includes('sop') || diagLower.includes('pcos')) {
        if ((phaseToday === 'Menstrual phase' || phaseToday === 'Luteal phase') && mood === 'HAPPY' && latestEnergyToday === 3) {
            isSopOverride = true;
            energyText = "<span style='color: #27ae60;'><b>🚀 HIGH ENERGY OVERRIDE [PCOS profile]:</b></span> Your phase usually suggests rest, but what you report today (happy + high energy) says otherwise. Trust your data.";
            focusList = `<li><b>Deep Work (🧠):</b> Use this clarity for your hardest task.</li><li><b>Sports (🏃🏽‍♀️):</b> Good day for a full workout.</li>`;
        } else if ((phaseToday === 'Follicular phase' || phaseToday === 'Ovulatory phase') && (mood === 'SAD' || mood === 'ANGRY' || latestEnergyToday === 1)) {
            isSopOverride = true;
            energyText = "<span style='color: #c0392b;'><b>🛡️ PRESERVATION OVERRIDE [PCOS profile]:</b></span> Your phase usually brings more energy, but what you report today shows fatigue or stress.";
            focusList = `<li><b>Rest (☕):</b> Drop heavy work if you can.</li><li><b>Admin (⚙️):</b> Keep to light, mechanical tasks.</li>`;
        }
    }

    // --- B. Texto general por fase (orientativo: cada persona es distinta) ---
    if (!isSopOverride) {
        if (phaseTomorrow === 'Menstrual phase') {
            energyText = 'Many people have less energy in this phase. Plan lighter tasks and more rest if you feel it.';
            focusList = `<li><b>Admin / Routine (⚙️):</b> Light tasks.</li><li><b>Rest (☕):</b> Protect your sleep.</li>`;
        } else if (phaseTomorrow === 'Follicular phase' || phaseTomorrow === 'Ovulatory phase') {
            energyText = 'Many people report more energy in this phase. A good window for demanding tasks, if your body agrees.';
            focusList = `<li><b>Deep Work / Learning (🧠/📚):</b> Your hardest tasks.</li><li><b>Social (👥):</b> Meetings and brainstorming.</li>`;
        } else if (phaseTomorrow === 'Luteal phase') {
            energyText = 'Energy often drops toward the end of this phase. Favor detail work and closing tasks.';
            focusList = `<li><b>Deep Work (🧠):</b> Detail-oriented work (editing, debugging).</li><li><b>Admin (⚙️):</b> Tie up loose ends.</li>`;
        } else {
            energyText = 'No cycle data for tomorrow. The suggestion uses only your logged energy.';
            focusList = `<li>Log your period in <b>My Cycle</b> to add the cycle to the estimate.</li>`;
        }
    }

    // --- C. Energía esperada para mañana, desde tus registros ---
    const samePhase = logs.filter(l => l.phase === phaseTomorrow);
    let basis = samePhase.length >= 3 ? samePhase : logs;
    let expected = 2; // sin datos: energía media
    if (basis.length >= 3) expected = basis.reduce((s, l) => s + l.energyLeft, 0) / basis.length;
    const basisText = basis.length >= 3
        ? `Average energy left in ${basis === samePhase ? 'this phase' : 'all your logs'}: <b>${expected.toFixed(1)} / 3</b> (based on ${basis.length} activities).`
        : `Not enough logs yet (${logs.length} of at least 3). Assuming medium energy.`;

    // --- D. Tareas que te han dejado sin energía en esta fase (mínimo 3 registros) ---
    let historicalWarning = '';
    const byTask = {};
    samePhase.forEach(l => { (byTask[l.name] = byTask[l.name] || []).push(l); });
    Object.keys(byTask).forEach(name => {
        const items = byTask[name];
        const low = items.filter(l => l.energyLeft === 1).length;
        if (items.length >= 3 && low / items.length >= 0.5) {
            const avgMin = items.reduce((s, l) => s + l.duration, 0) / items.length;
            const limit = Math.max(15, Math.round(avgMin / 2 / 5) * 5);
            historicalWarning += `
            <div class="insight-box">
                <b>📊 From your data:</b> <i>"${esc(name)}"</i> left you with low energy in ${low} of ${items.length} times during the ${esc(phaseTomorrow)}.
                <br><b>Idea:</b> use its minimum version, or keep it under <b>${limit} minutes</b>.
            </div>`;
        }
    });

    // --- E. Plan de mañana: tus actividades reales ---
    const tomorrowEntries = getAgenda().filter(e => e.date === tomorrow).sort((a, b) => a.time.localeCompare(b.time));
    currentAISuggestion = [];
    let planHTML;
    if (tomorrowEntries.length === 0) {
        planHTML = `<p style="font-size: 0.85rem; opacity: 0.7;">Nothing planned for ${weekdayOf(tomorrow)} yet. Add activities in Weekly Planning.</p>`;
    } else {
        const lowDay = expected < 1.5 || (isSopOverride && energyText.includes('PRESERVATION'));
        planHTML = tomorrowEntries.map(e => {
            let note = '';
            if (e.kind === 'FLEX' && lowDay && e.cost !== 'low') {
                if (e.minVersion) { currentAISuggestion.push(e.id); note = ` → <b>↓ ${esc(e.minVersion)}</b>`; }
                else note = ' → <i>consider moving it to another day</i>';
            }
            return `<li style="margin-bottom: 8px;"><b>${e.time}</b> – ${esc(e.name)} ${e.icon} <small style="opacity: 0.5;">(${e.kind})</small>${note}</li>`;
        }).join('');
        planHTML = `<ul style="list-style: none; padding: 0; margin: 0; font-size: 0.85rem; opacity: 0.85;">${planHTML}</ul>`;
    }

    el('ia-energy-prediction').innerHTML = `<p style="margin-top: 0;">${energyText}</p><p style="font-size: 0.85rem;">${basisText}</p>${historicalWarning}`;
    el('ia-focus-prediction').innerHTML = focusList;
    el('ia-plan').innerHTML = `
        <div class="soft-card" style="border-style: dashed; margin-top: 20px;">
            <p style="font-size: 0.75rem; font-weight: bold; color: #2980b9; margin: 0 0 10px 0; letter-spacing: 1px;">🔮 PLAN FOR ${weekdayOf(tomorrow)}</p>
            ${planHTML}
        </div>`;
    el('apply-container').style.display = currentAISuggestion.length ? 'block' : 'none';
    el('anova-results').style.display = 'block';
}

// Aplica la sugerencia: las FLEX marcadas pasan a su versión mínima
function applySuggestedLayout() {
    if (currentAISuggestion.length === 0) return;
    const agenda = getAgenda();
    agenda.forEach(e => { if (currentAISuggestion.includes(e.id)) e.useMin = true; });
    saveAgenda(agenda);

    const tomorrow = addDays(todayISO(), 1);
    alert(`Minimum versions applied to ${weekdayOf(tomorrow)}. You can switch each one back with "↓ min".`);
    weekOffset = mondayOf(tomorrow) === mondayOf(todayISO()) ? 0 : 1;
    openDays.add(tomorrow);
    goToScreen('home-screen');
}

/* =========================================
   10. MIS DATOS: EXPORTAR EN CSV
   3 tablas, identificadas solo con el código anónimo (sin nombre ni email):
   - activities: una fila por actividad planeada (hasta hoy)
   - days:       una fila por día (energía, humor, ciclo, resumen de la agenda)
   - profile:    una fila con los datos generales
========================================= */
function csvCell(value) {
    const text = value === null || value === undefined ? '' : String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
function toCSV(header, rows) {
    return [header, ...rows].map(row => row.map(csvCell).join(',')).join('\n') + '\n';
}

function buildActivitiesCSV() {
    const code = getProfile().userCode;
    const today = todayISO();
    const rows = getAgenda()
        .filter(e => e.date <= today)
        .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
        .map(e => {
            const c = cycleInfo(e.date);
            return [code, e.date, weekdayOf(e.date), e.time, e.duration, e.name, e.type, e.cost, e.kind,
                e.useMin && e.minVersion ? 1 : 0, e.done ? 1 : 0, e.doneAt || '', e.energyLeft || '',
                c.cycleDay || '', c.phase, c.source];
        });
    return toCSV(['user_code', 'date', 'weekday', 'time', 'duration_min', 'task', 'type', 'energy_cost', 'kind',
        'used_min_version', 'done', 'done_at', 'energy_left', 'cycle_day', 'phase', 'phase_source'], rows);
}

function buildDaysCSV() {
    const code = getProfile().userCode;
    const today = todayISO();
    const agenda = getAgenda();
    const daily = load('balance_daily', {});
    const weeks = load('balance_weeks', {});

    // Desde el primer día con algún dato hasta hoy
    const dates = agenda.map(e => e.date).concat(Object.keys(daily)).filter(d => d <= today).sort();
    const rows = [];
    if (dates.length) {
        for (let d = dates[0]; d <= today; d = addDays(d, 1)) {
            const c = cycleInfo(d);
            const dayEntries = agenda.filter(e => e.date === d);
            const done = dayEntries.filter(e => e.done);
            const flex = dayEntries.filter(e => e.kind === 'FLEX');
            const week = weeks[mondayOf(d)];
            rows.push([code, d, weekdayOf(d), daily[d] ? daily[d].energy || '' : '', daily[d] ? daily[d].mood || '' : '',
                week ? week.saturation || '' : '', c.cycleDay || '', c.phase, c.source, c.bleeding ? 1 : 0,
                dayEntries.length, done.length, dayEntries.reduce((s, e) => s + e.duration, 0), done.reduce((s, e) => s + e.duration, 0),
                flex.length, flex.filter(e => e.done).length]);
        }
    }
    return toCSV(['user_code', 'date', 'weekday', 'day_energy', 'mood', 'week_saturation', 'cycle_day', 'phase', 'phase_source',
        'period_day', 'tasks_planned', 'tasks_done', 'min_planned', 'min_done', 'flex_planned', 'flex_done'], rows);
}

function buildProfileCSV() {
    const p = getProfile();
    const periods = getPeriods();
    return toCSV(['user_code', 'is_regular', 'diagnosis', 'age', 'stress_tolerance', 'avg_cycle_length', 'periods_logged',
        'registered_on', 'exported_at', 'app_version'],
        [[p.userCode, p.isRegular ? 1 : 0, p.diagnosis, p.age, p.stressTolerance, avgCycleLength(periods), periods.length,
            p.createdAt, nowLocal(), APP_VERSION]]);
}

function exportTables() {
    return { activities: buildActivitiesCSV(), days: buildDaysCSV(), profile: buildProfileCSV() };
}

function openExport() {
    const p = getProfile();
    const agenda = getAgenda();
    el('export-info').innerHTML = `
        Your anonymous code: <b>${esc(p.userCode)}</b><br>
        Activities logged as done: <b>${agenda.filter(e => e.done).length}</b> ·
        Days reviewed: <b>${Object.keys(load('balance_daily', {})).length}</b> ·
        Periods: <b>${getPeriods().length}</b><br>
        <span style="opacity: 0.6;">Your name and email are never included.</span>`;
    // "Compartir archivos" solo aparece si el celular lo permite
    const canShareFiles = !!(navigator.canShare && window.File) &&
        navigator.canShare({ files: [new File(['x'], 'x.csv', { type: 'text/csv' })] });
    el('share-container').style.display = canShareFiles ? 'block' : 'none';
    el('export-text').value = '';
    openModal('export-modal');
}

async function shareDataFiles() {
    const code = getProfile().userCode;
    const tables = exportTables();
    const files = Object.keys(tables).map(name =>
        new File([tables[name]], `balance_${code}_${name}_${todayISO()}.csv`, { type: 'text/csv' }));
    try {
        await navigator.share({ files: files, title: 'Balance data ' + code, text: 'Balance data ' + code });
    } catch (e) {
        if (e.name !== 'AbortError') alert('Sharing did not work on this phone. Use the COPY buttons instead.');
    }
}

function copyCSV(name) {
    const text = exportTables()[name];
    const box = el('export-text');
    box.value = text;
    const done = () => alert(`Copied the ${name} table. Paste it in WhatsApp or an email.`);
    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(done, () => fallbackCopy(box, done));
    } else {
        fallbackCopy(box, done);
    }
}

// Plan B: selecciona el texto del cuadro para copiarlo a mano si hace falta
function fallbackCopy(box, done) {
    box.focus();
    box.select();
    try {
        if (document.execCommand('copy')) return done();
    } catch (e) { /* sigue abajo */ }
    alert('Select the text in the box and copy it manually.');
}
