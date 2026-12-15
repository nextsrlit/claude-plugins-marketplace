'use strict';
/**
 * UI dictionaries for render-report.js. The language is picked by `lang` in
 * tickets/_config.json (or `--lang`); English is the default.
 *
 * To add a language: copy the `en` block below, give it a new key (the `lang` code),
 * translate the values and keep the keys. Anything can also be overridden per project,
 * without touching this file, through `reportStrings` in _config.json — same keys,
 * partial objects are merged (e.g. { "reportStrings": { "col": { "requester": "Client" } } }).
 *
 * Plain strings are used as-is; functions receive the numbers/labels they interpolate.
 * `status` labels/hints can also be set with `statusLabels` / `statusHints` in _config.json.
 */

const en = {
  locale: 'en',
  dateFmt: 'iso', // 'iso' = YYYY-MM-DD, 'dmy' = DD/MM/YYYY (dates shown in the "recent activity" panel)
  status: {
    new: { label: 'New', hint: 'to be picked up' },
    'in-progress': { label: 'In progress', hint: 'work under way' },
    review: { label: 'In review', hint: 'worked on, being checked' },
    'to-install': { label: 'To install', hint: 'reviewed, ready' },
    feedback: { label: 'In feedback', hint: 'installed, awaiting reply' },
    closed: { label: 'Closed', hint: 'in the period' },
  },
  pause: { label: 'On hold', hint: 'information missing, at any status' },
  pauseNote: label => `<strong>${label}</strong> is not a status: it is a flag that applies at any stage when information is missing to proceed.`,
  tileTitle: 'Click to filter: ',
  pipelineTitle: 'Ticket progress',
  pipelineMeta: n => `${n} tickets in the period · each tile is a filter`,
  flowAria: 'Tickets by status, from new to closed',
  barAria: n => `Distribution of ${n} tickets by status`,
  kpiAria: 'Summary',
  kpi: { open: 'Open', high: 'High priority', closedPeriod: 'Closed in period', closedTotal: 'Closed in total' },
  related: 'Related tickets',
  relatedOff: 'not in this report',
  weekHint: 'the ticket number jumps to its row in the table',
  col: { id: 'ID', area: 'Area', status: 'Status', title: 'Title and description', requester: 'Requester', closedOn: 'Closed on', openedOn: 'Opened on' },
  emptySection: 'No tickets.',
  nd: 'N/A',
  details: 'Details',
  searchPlaceholder: 'Search text and details (press /)',
  searchAria: 'Search tickets',
  clearAria: 'Clear search',
  jumpPlaceholder: 'Go to ticket no.',
  jumpAria: 'Go to ticket number',
  activity: 'Recent activity',
  allTickets: 'All tickets',
  ticketsNoun: 'tickets',
  of: ' of ',
  expandAll: 'Expand details',
  collapseAll: 'Collapse details',
  resetFilters: 'Reset filters',
  noMatch: 'No tickets match the search and filters.',
  toTopAria: 'Back to top of page',
  toTopTitle: 'Back to top',
  // client-side strings: [prefix, suffix] around the ticket number
  notInReport: ['Ticket ', ' is not in the report'],
  lastPre: 'Last ',
  day: ' day',
  days: ' days',
  rangeFrom: 'From ',
  rangeTo: ' to ',
  wkNew: 'New',
  wkMod: 'Updated',
  wkClosed: 'Closed',
  wkOfWhichClosed: [' (of which ', ' already closed)'], // N > 1
  wkOfWhichClosedOne: ' (of which 1 already closed)',
  wkAllClosed: ' (all already closed)',
  wkNone: 'None.',
  // badges that only restate a status; `report-prepare` drops them from the rows
  statusBadges: [],
};

const it = {
  locale: 'it',
  dateFmt: 'dmy',
  status: {
    new: { label: 'Nuovo', hint: 'da prendere in carico' },
    'in-progress': { label: 'In lavorazione', hint: 'sviluppo in corso' },
    review: { label: 'In revisione', hint: 'lavorato, in verifica' },
    'to-install': { label: 'Da installare', hint: 'revisionato, pronto' },
    feedback: { label: 'In feedback', hint: 'installato, in attesa di risposta' },
    closed: { label: 'Chiuso', hint: 'nel periodo' },
  },
  pause: { label: 'In pausa', hint: 'mancano informazioni, a qualsiasi stato' },
  pauseNote: label => `<strong>${label}</strong> non è uno stato: è un'indicazione che vale a qualsiasi stadio quando mancano informazioni per proseguire.`,
  tileTitle: 'Clic per filtrare: ',
  pipelineTitle: 'Avanzamento dei ticket',
  pipelineMeta: n => `${n} ticket nel periodo · ogni riquadro è un filtro`,
  flowAria: 'Ticket per stato, dal nuovo al chiuso',
  barAria: n => `Distribuzione dei ${n} ticket per stato`,
  kpiAria: 'Riepilogo',
  kpi: { open: 'Aperti', high: 'Priorità alta', closedPeriod: 'Chiusi nel periodo', closedTotal: 'Chiusi totali' },
  related: 'Ticket collegati',
  relatedOff: 'non presente in questo report',
  weekHint: 'il numero del ticket porta alla riga in tabella',
  col: { id: 'ID', area: 'Area', status: 'Stato', title: 'Titolo e descrizione', requester: 'Richiedente', closedOn: 'Chiuso il', openedOn: 'Aperto il' },
  emptySection: 'Nessun ticket.',
  nd: 'N/D',
  details: 'Dettagli',
  searchPlaceholder: 'Cerca nel testo e nei dettagli (premi /)',
  searchAria: 'Cerca nei ticket',
  clearAria: 'Cancella ricerca',
  jumpPlaceholder: 'Vai al ticket n°',
  jumpAria: 'Vai al ticket numero',
  activity: 'Attività recente',
  allTickets: 'Tutti i ticket',
  ticketsNoun: 'ticket',
  of: ' di ',
  expandAll: 'Espandi dettagli',
  collapseAll: 'Comprimi dettagli',
  resetFilters: 'Azzera filtri',
  noMatch: 'Nessun ticket corrisponde a ricerca e filtri.',
  toTopAria: "Torna all'inizio della pagina",
  toTopTitle: "Torna all'inizio",
  notInReport: ['Ticket ', ' non presente nel report'],
  lastPre: 'Ultimi ',
  day: ' giorno',
  days: ' giorni',
  rangeFrom: 'Dal ',
  rangeTo: ' al ',
  wkNew: 'Nuovi',
  wkMod: 'Modificati',
  wkClosed: 'Chiusi',
  wkOfWhichClosed: [' (di cui ', ' già chiusi)'], // N > 1
  wkOfWhichClosedOne: ' (di cui 1 già chiuso)',
  wkAllClosed: ' (già chiusi)',
  wkNone: 'Nessuno.',
  statusBadges: [
    'Aperto', 'In corso', 'In attesa', 'Sviluppato · da testare', 'Sviluppato · da installare',
    'Decisione presa · da implementare', 'Installato · in attesa di feedback',
    'In lavorazione', 'Lavorato · in revisione', 'Revisionato · da installare', 'In pausa · in attesa di info',
  ],
};

const DICTS = { en, it };

/** Deep-merge plain objects; arrays and scalars replace. */
function merge(base, over) {
  if (!over || typeof over !== 'object') return base;
  const out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
  for (const [k, v] of Object.entries(over)) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && base && typeof base[k] === 'object' && !Array.isArray(base[k])
      ? merge(base[k], v) : v;
  }
  return out;
}

/** Dictionary for `lang` (falls back to en) with the project overrides applied. */
function dictFor(lang, cfg) {
  cfg = cfg || {};
  const base = DICTS[lang] || en;
  const d = merge(base, cfg.reportStrings);
  // dictionary entries that are functions accept a string override with a placeholder ({n}, {label})
  for (const k of Object.keys(base)) {
    if (typeof base[k] === 'function' && typeof d[k] === 'string') {
      const tpl = d[k];
      d[k] = v => tpl.replace(/\{\w+\}/g, () => v);
    }
  }
  for (const k of Object.keys(d.status)) {
    const label = cfg.statusLabels && cfg.statusLabels[k];
    const hint = cfg.statusHints && cfg.statusHints[k];
    if (label || hint) d.status[k] = Object.assign({}, d.status[k], label ? { label } : {}, hint ? { hint } : {});
  }
  const pl = cfg.statusLabels && cfg.statusLabels.waiting, ph = cfg.statusHints && cfg.statusHints.waiting;
  if (pl || ph) d.pause = Object.assign({}, d.pause, pl ? { label: pl } : {}, ph ? { hint: ph } : {});
  return d;
}

/** Every label a column/card may carry, across all dictionaries — report inputs are language-agnostic. */
function allValues(pick) {
  return new Set(Object.values(DICTS).flatMap(d => [].concat(pick(d))));
}

module.exports = { DICTS, dictFor, allValues, known: lang => !!DICTS[lang] };
