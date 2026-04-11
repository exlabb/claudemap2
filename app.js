/* ============================================================
   ARCHIBRON MAP — app.js
   Version : 1.0.0
   
   TABLE DES MATIÈRES :
   1.  CONFIG         — paramètres globaux de la carte
   2.  CATEGORIES     — définition des catégories filtrables
   3.  STATE          — état de l'application
   4.  INIT           — point d'entrée
   5.  MAP            — initialisation de Leaflet
   6.  DATA           — chargement du fichier JSON
   7.  FILTRAGE       — logique de recherche et de filtre
   8.  MARQUEURS      — rendu des pins sur la carte
   9.  POPUP          — HTML de la fiche popup
   10. LISTE          — rendu du panneau latéral
   11. FOCUS          — sélection d'un lieu (carte ↔ liste)
   12. FIT BOUNDS     — cadrage automatique de la carte
   13. FILTRES UI     — pills de catégorie
   14. RECHERCHE      — champ de recherche avec debounce
   15. SIDEBAR MOBILE — toggle + overlay
   16. UTILITAIRES    — fonctions communes
   ============================================================ */


/* ============================================================
   1. CONFIG
   Modifiez ces valeurs pour adapter le comportement global.
   ============================================================ */
const CONFIG = {
  // Centre initial de la carte [latitude, longitude]
  // Tokyo : [35.6762, 139.6503] | Paris : [48.8566, 2.3522]
  mapCenter: [35.6762, 139.6503],

  // Niveau de zoom initial (1 = monde, 18 = rue)
  mapZoom: 12,

  // Limites de zoom
  mapMinZoom: 3,
  mapMaxZoom: 18,

  // Chemin vers le fichier de données
  // En production, peut être une URL absolue : 'https://mon-site.com/data/locations.json'
  dataUrl: 'locations.json',

  // ── Fournisseur de tuiles ──
  // CartoDB Positron (clair, minimal — recommandé, sans clé API)
  tileLayer: {
    url:         'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
    subdomains:  'abcd',
    maxZoom:     19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions" target="_blank">CARTO</a>',
  },
  // Autres fournisseurs disponibles (décommentez pour utiliser) :
  //
  // CartoDB Dark Matter (sombre) :
  // url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
  //
  // OpenStreetMap standard :
  // url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
  //
  // Stadia Alidade Smooth (requiert clé API) :
  // url: 'https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}{r}.png'

  // Regrouper les marqueurs proches en clusters
  clustering: true,

  // Zoom appliqué lors du clic sur un item de la liste
  listClickZoom: 16,

  // Marges (px) autour des résultats lors du fit bounds
  fitBoundsPadding: [60, 60],
};


/* ============================================================
   2. CATEGORIES
   Ajoutez, supprimez ou renommez des catégories ici.
   L'id doit correspondre exactement au champ "category"
   dans locations.json. La color doit correspondre à la
   variable CSS --cat-{id} dans styles.css.
   ============================================================ */
const CATEGORIES = [
  // ── Chaque entrée correspond au champ "category" dans locations.json ──
  // Pour ajouter une catégorie : ajoutez une ligne ici ET une variable
  // CSS --cat-{id} dans styles.css avec la même couleur.
  { id: 'musee',          label: 'Musée',          color: '#5c3d7a' },
  { id: 'religieux',      label: 'Religieux',      color: '#8b4513' },
  { id: 'traditionnel',   label: 'Traditionnel',   color: '#6b5b2e' },
  { id: 'culture',        label: 'Culture',        color: '#1c5c6b' },
  { id: 'sport',          label: 'Sport',          color: '#1a6b3a' },
  { id: 'transport',      label: 'Transport',      color: '#2a4a7a' },
  { id: 'civique',        label: 'Civique',        color: '#3d5a3d' },
  { id: 'bibliotheque',   label: 'Bibliothèque',   color: '#4a3d6b' },
  { id: 'site',           label: 'Site',           color: '#5a4a2a' },
  { id: 'monument',       label: 'Monument',       color: '#1c1b19' },
  { id: 'infrastructure', label: 'Infrastructure', color: '#4a4a4a' },
  { id: 'boutique',       label: 'Boutique',       color: '#7a3d2a' },
  { id: 'bureau',         label: 'Bureau',         color: '#2a5a5a' },
];


/* ============================================================
   3. STATE
   État interne de l'application — ne pas modifier directement
   depuis l'extérieur. Utilisez les fonctions fournies.
   ============================================================ */
const state = {
  locations:        [],         // Tous les lieux chargés
  filtered:         [],         // Lieux après application des filtres
  activeCategories: new Set(),  // Catégories actives (vide = toutes)
  searchQuery:      '',         // Requête de recherche courante
  map:              null,       // Instance Leaflet
  clusterGroup:     null,       // Groupe de clusters MarkerCluster
  markers:          {},         // { id → L.Marker }
  activeItemId:     null,       // ID du lieu actuellement sélectionné
};


/* ============================================================
   4. INIT — Point d'entrée de l'application
   ============================================================ */
document.addEventListener('DOMContentLoaded', async () => {
  initMap();
  setupSidebarToggle();
  setupSearch();
  setupFilters();
  setupResetButton();
  await loadLocations();
});


/* ============================================================
   5. MAP — Initialisation de la carte Leaflet
   ============================================================ */
function initMap() {
  state.map = L.map('map', {
    center:           CONFIG.mapCenter,
    zoom:             CONFIG.mapZoom,
    minZoom:          CONFIG.mapMinZoom,
    maxZoom:          CONFIG.mapMaxZoom,
    zoomControl:      true,
    attributionControl: true,
  });

  // Déplacer les contrôles de zoom en bas à droite
  state.map.zoomControl.setPosition('bottomright');

  // Couche de tuiles
  L.tileLayer(CONFIG.tileLayer.url, {
    attribution: CONFIG.tileLayer.attribution,
    subdomains:  CONFIG.tileLayer.subdomains,
    maxZoom:     CONFIG.tileLayer.maxZoom,
  }).addTo(state.map);

  // Bouton "Tout afficher" (contrôle personnalisé)
  addFitAllControl();

  // Groupe de clusters MarkerCluster
  if (CONFIG.clustering) {
    state.clusterGroup = L.markerClusterGroup({
      showCoverageOnHover:    false,
      zoomToBoundsOnClick:    true,
      spiderfyOnMaxZoom:      true,
      maxClusterRadius:       48,
      animate:                true,
      animateAddingMarkers:   false,
    });
    state.map.addLayer(state.clusterGroup);
  }
}

/**
 * Ajoute un bouton personnalisé pour cadrer la carte sur tous les résultats.
 */
function addFitAllControl() {
  const FitControl = L.Control.extend({
    options: { position: 'bottomright' },
    onAdd() {
      const container = L.DomUtil.create('div', 'leaflet-bar fit-all-control');
      const btn = L.DomUtil.create('button', 'fit-all-btn', container);
      btn.title = 'Voir tous les lieux';
      btn.setAttribute('aria-label', 'Cadrer la carte sur tous les lieux affichés');
      btn.innerHTML = `<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <rect x="1" y="1" width="5" height="5" rx="1" stroke="currentColor" stroke-width="1.4"/>
        <rect x="10" y="1" width="5" height="5" rx="1" stroke="currentColor" stroke-width="1.4"/>
        <rect x="1" y="10" width="5" height="5" rx="1" stroke="currentColor" stroke-width="1.4"/>
        <rect x="10" y="10" width="5" height="5" rx="1" stroke="currentColor" stroke-width="1.4"/>
      </svg>`;
      L.DomEvent.on(btn, 'click', (e) => {
        L.DomEvent.stopPropagation(e);
        fitBounds(state.filtered.length ? state.filtered : state.locations);
      });
      return container;
    },
  });
  new FitControl().addTo(state.map);
}


/* ============================================================
   6. DATA — Chargement du fichier JSON de lieux
   ============================================================ */
async function loadLocations() {
  const listContainer = document.getElementById('list-container');
  listContainer.innerHTML = `<li class="list-empty">Chargement…</li>`;

  try {
    const response = await fetch(CONFIG.dataUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.locations = await response.json();

    // Validation minimale de chaque lieu
    state.locations = state.locations.filter(validateLocation);

    applyFilters();
  } catch (err) {
    console.error('[Archibron Map] Erreur de chargement :', err);
    listContainer.innerHTML = `
      <li class="list-empty">
        Impossible de charger les lieux.<br/>
        Vérifiez que <strong>${CONFIG.dataUrl}</strong> est accessible.
      </li>`;
  }
}

/**
 * Valide qu'un lieu possède les champs minimaux requis.
 */
function validateLocation(loc) {
  if (!loc.id || !loc.title || !loc.latitude || !loc.longitude) {
    console.warn('[Archibron Map] Lieu ignoré (champs manquants) :', loc);
    return false;
  }
  return true;
}


/* ============================================================
   7. FILTRAGE
   ============================================================ */
function applyFilters() {
  const q             = state.searchQuery.toLowerCase().trim();
  const hasCategories = state.activeCategories.size > 0;

  state.filtered = state.locations.filter((loc) => {
    // Filtre catégorie
    if (hasCategories && !state.activeCategories.has(loc.category)) return false;

    // Filtre texte — recherche dans titre, architecte, quartier, description, tags
    if (q) {
      const corpus = [
        loc.title,
        loc.architect,
        loc.cityOrArea,
        loc.shortDescription,
        ...(Array.isArray(loc.tags) ? loc.tags : []),
      ].filter(Boolean).join(' ').toLowerCase();
      if (!corpus.includes(q)) return false;
    }

    return true;
  });

  renderMarkers(state.filtered);
  renderList(state.filtered);
  updateResultsCount(state.filtered.length);
  updateEmptyState(state.filtered.length === 0);

  if (state.filtered.length > 0) {
    fitBounds(state.filtered);
  }
}


/* ============================================================
   8. MARQUEURS — Rendu des pins sur la carte
   ============================================================ */
function renderMarkers(locations) {
  // Fermer les popups ouverts
  state.map.closePopup();

  // Vider les couches existantes
  if (CONFIG.clustering) {
    state.clusterGroup.clearLayers();
  } else {
    Object.values(state.markers).forEach((m) => state.map.removeLayer(m));
  }
  state.markers = {};

  locations.forEach((loc) => {
    const icon   = createMarkerIcon(loc.category, loc.featured);
    const marker = L.marker([loc.latitude, loc.longitude], {
      icon,
      title: loc.title,
      alt:   loc.title,
      riseOnHover: true,
    });

    // Contenu du popup
    marker.bindPopup(buildPopupHTML(loc), {
      maxWidth:        280,
      minWidth:        280,
      autoPanPadding:  [24, 24],
      className:       'archibron-popup',
    });

    // Clic sur marqueur → sélectionner l'item
    marker.on('click', () => {
      setActiveItem(loc.id);
    });

    // Fermeture du popup → désélectionner
    marker.on('popupclose', () => {
      if (state.activeItemId === loc.id) {
        setActiveItem(null);
      }
    });

    state.markers[loc.id] = marker;

    if (CONFIG.clustering) {
      state.clusterGroup.addLayer(marker);
    } else {
      marker.addTo(state.map);
    }
  });
}

/**
 * Crée une icône de marqueur personnalisée (dot coloré).
 * @param {string} category - ID de la catégorie
 * @param {boolean} featured - Lieu mis en avant (marqueur plus grand)
 */
function createMarkerIcon(category, featured = false) {
  const size = featured ? 19 : 15; // taille totale de la zone cliquable
  return L.divIcon({
    className: '', // supprime la classe par défaut de Leaflet
    html: `<div class="marker-dot" data-category="${escapeHtml(category)}"${featured ? ' data-featured="true"' : ''}></div>`,
    iconSize:   [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2) - 4],
  });
}


/* ============================================================
   9. POPUP — HTML de la fiche lieu
   Modifiez buildPopupHTML() pour changer la structure de la popup.
   ============================================================ */
function buildPopupHTML(loc) {
  const cat      = getCategoryById(loc.category);
  const catLabel = cat ? cat.label : loc.category;
  const catColor = cat ? cat.color : '#666';

  /* Image */
  const imageBlock = loc.imageUrl
    ? `<div class="popup-image-wrapper">
         <img
           src="${escapeHtml(loc.imageUrl)}"
           alt="${escapeHtml(loc.title)}"
           class="popup-image"
           loading="lazy"
           onerror="this.closest('.popup-image-wrapper').style.display='none'"
         />
       </div>`
    : '';

  /* Métadonnées architecte / année */
  const metaBlock = (loc.architect || loc.year)
    ? `<div class="popup-meta">
         ${loc.architect ? `<span class="popup-architect">${escapeHtml(loc.architect)}</span>` : ''}
         ${loc.year      ? `<span class="popup-year">${loc.year}</span>` : ''}
       </div>`
    : '';

  /* Liens : Google Maps + Instagram */
  const gmapsLink = loc.googleMapsUrl
    ? `<a href="${escapeHtml(loc.googleMapsUrl)}" target="_blank" rel="noopener noreferrer" class="popup-link popup-link--maps">
         <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 1.5C5.515 1.5 3.5 3.515 3.5 6c0 3.375 4.5 8.5 4.5 8.5S12.5 9.375 12.5 6c0-2.485-2.015-4.5-4.5-4.5zm0 6a1.5 1.5 0 110-3 1.5 1.5 0 010 3z" fill="currentColor"/></svg>
         Voir sur Google Maps
       </a>`
    : '';
  const instaLink = loc.instagramUrl
    ? `<a href="${escapeHtml(loc.instagramUrl)}" target="_blank" rel="noopener noreferrer" class="popup-link popup-link--insta">
         <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="3.5" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="8" r="2.5" stroke="currentColor" stroke-width="1.3"/><circle cx="11.5" cy="4.5" r="0.75" fill="currentColor"/></svg>
         Voir la vidéo
       </a>`
    : '';
  const linkBlock = (gmapsLink || instaLink)
    ? `<div class="popup-links">${gmapsLink}${instaLink}</div>`
    : '';

  return `
    <div class="popup-card" role="article" aria-label="${escapeHtml(loc.title)}">
      ${imageBlock}
      <div class="popup-body">
        <div class="popup-header-row">
          ${loc.day != null ? `<span class="popup-day-number">#${loc.day}</span>` : ''}
          <span class="popup-category" style="color: ${catColor}">${escapeHtml(catLabel)}</span>
        </div>
        <h3 class="popup-title">${escapeHtml(loc.title)}</h3>
        <p class="popup-description">${escapeHtml(loc.shortDescription)}</p>
        ${metaBlock}
        ${linkBlock}
      </div>
    </div>
  `;
}


/* ============================================================
   10. LISTE — Rendu du panneau latéral
   Modifiez buildListItemHTML() pour changer la structure des items.
   ============================================================ */
function renderList(locations) {
  const container = document.getElementById('list-container');

  if (locations.length === 0) {
    container.innerHTML = `<li class="list-empty">Aucun lieu à afficher.</li>`;
    return;
  }

  // Tri par numéro de jour (ordre de la liste originale)
  const sorted = [...locations].sort((a, b) => {
    const da = a.day != null ? a.day : 9999;
    const db = b.day != null ? b.day : 9999;
    return da - db;
  });

  container.innerHTML = sorted
    .map((loc, i) => buildListItemHTML(loc, i))
    .join('');

  // Attacher les événements sur les items générés
  container.querySelectorAll('.list-item').forEach((el) => {
    const id = el.dataset.id;

    el.addEventListener('click', () => {
      focusLocation(id);
      // Sur mobile : fermer la sidebar après sélection
      if (window.innerWidth <= 768) closeSidebar();
    });

    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        focusLocation(id);
        if (window.innerWidth <= 768) closeSidebar();
      }
    });
  });
}

/**
 * Construit le HTML d'un item de liste.
 */
function buildListItemHTML(loc, index) {
  const cat      = getCategoryById(loc.category);
  const catLabel = cat ? cat.label : loc.category;
  const catColor = cat ? cat.color : '#666';

  const thumb = loc.imageUrl
    ? `<img
         src="${escapeHtml(loc.imageUrl)}"
         alt=""
         class="list-thumb"
         loading="lazy"
         onerror="this.style.display='none'"
       />`
    : `<div class="list-thumb-placeholder" aria-hidden="true">
         <svg viewBox="0 0 24 24" width="16" height="16" fill="none">
           <rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" stroke-width="1.2"/>
           <circle cx="8.5" cy="8.5" r="1.5" fill="currentColor" opacity="0.4"/>
           <path d="M3 16l5-4 4 4 3-3 6 3" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" opacity="0.4"/>
         </svg>
       </div>`;

  const metaText = [loc.architect, loc.year].filter(Boolean).join(' · ');

  // Animation décalée pour l'apparition de la liste
  const delay = Math.min(index * 30, 300);

  return `
    <li class="list-item"
        data-id="${escapeHtml(loc.id)}"
        role="listitem"
        tabindex="0"
        aria-label="${loc.day != null ? '#' + loc.day + ' — ' : ''}${escapeHtml(loc.title)}, ${escapeHtml(catLabel)}${loc.cityOrArea ? ', ' + escapeHtml(loc.cityOrArea) : ''}"
        style="animation-delay: ${delay}ms"
    >
      ${thumb}
      <div class="list-info">
        <div class="list-top-row">
          ${loc.day != null ? `<span class="list-day-number">#${loc.day}</span>` : ''}
          <span class="list-category" style="color: ${catColor}">${escapeHtml(catLabel)}</span>
        </div>
        <div class="list-title">${escapeHtml(loc.title)}</div>
        ${loc.cityOrArea ? `<span class="list-area">${escapeHtml(loc.cityOrArea)}</span>` : ''}
        ${metaText ? `<span class="list-meta">${escapeHtml(metaText)}</span>` : ''}
      </div>
    </li>
  `;
}


/* ============================================================
   11. FOCUS — Sélection d'un lieu (synchronisation carte ↔ liste)
   ============================================================ */
/**
 * Centre la carte sur un lieu, ouvre sa popup et met à jour la liste.
 */
function focusLocation(id) {
  const loc    = state.locations.find((l) => l.id === id);
  const marker = state.markers[id];
  if (!loc || !marker) return;

  setActiveItem(id);

  if (CONFIG.clustering) {
    // Ouvre le cluster qui contient ce marqueur, puis l'anime
    state.clusterGroup.zoomToShowLayer(marker, () => {
      state.map.setView(
        [loc.latitude, loc.longitude],
        Math.max(state.map.getZoom(), CONFIG.listClickZoom),
        { animate: true }
      );
      marker.openPopup();
    });
  } else {
    state.map.setView([loc.latitude, loc.longitude], CONFIG.listClickZoom, { animate: true });
    marker.openPopup();
  }
}

/**
 * Définit l'item actif visuellement dans la liste et sur la carte.
 */
function setActiveItem(id) {
  state.activeItemId = id;

  document.querySelectorAll('.list-item').forEach((el) => {
    const isActive = el.dataset.id === id;
    el.classList.toggle('active', isActive);
    if (isActive) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });
}


/* ============================================================
   12. FIT BOUNDS — Cadrage automatique de la carte
   ============================================================ */
/**
 * Ajuste la vue de la carte pour englober tous les lieux donnés.
 */
function fitBounds(locations) {
  if (!locations || locations.length === 0) return;

  if (locations.length === 1) {
    state.map.setView(
      [locations[0].latitude, locations[0].longitude],
      CONFIG.listClickZoom,
      { animate: true }
    );
    return;
  }

  const bounds = L.latLngBounds(locations.map((l) => [l.latitude, l.longitude]));
  state.map.fitBounds(bounds, {
    padding: CONFIG.fitBoundsPadding,
    maxZoom: 15,
    animate: true,
  });
}


/* ============================================================
   13. FILTRES UI — Pills de catégorie
   ============================================================ */
function setupFilters() {
  const bar = document.getElementById('filter-bar');

  // Pill "Tous"
  const allPill = createPillElement('all', 'Tous', null);
  allPill.classList.add('active');
  allPill.setAttribute('aria-pressed', 'true');
  allPill.addEventListener('click', () => {
    state.activeCategories.clear();
    syncFilterPillsUI();
    applyFilters();
  });
  bar.appendChild(allPill);

  // Pill par catégorie
  CATEGORIES.forEach((cat) => {
    const pill = createPillElement(cat.id, cat.label, cat.color);
    pill.addEventListener('click', () => {
      // Toggle de la catégorie sélectionnée
      if (state.activeCategories.has(cat.id)) {
        state.activeCategories.delete(cat.id);
      } else {
        state.activeCategories.add(cat.id);
      }
      syncFilterPillsUI();
      applyFilters();
    });
    bar.appendChild(pill);
  });
}

/**
 * Crée un élément button pour une pill de filtre.
 */
function createPillElement(id, label, color) {
  const btn = document.createElement('button');
  btn.className          = 'filter-pill';
  btn.dataset.category   = id;
  btn.setAttribute('aria-pressed', 'false');
  btn.type               = 'button';

  if (id === 'all' || !color) {
    btn.textContent = label;
  } else {
    btn.innerHTML = `<span class="pill-dot" style="--category-color:${color}" aria-hidden="true"></span>${escapeHtml(label)}`;
  }

  return btn;
}

/**
 * Synchronise l'état visuel de toutes les pills avec state.activeCategories.
 */
function syncFilterPillsUI() {
  document.querySelectorAll('.filter-pill').forEach((pill) => {
    const id = pill.dataset.category;
    const isActive = id === 'all'
      ? state.activeCategories.size === 0
      : state.activeCategories.has(id);

    pill.classList.toggle('active', isActive);
    pill.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  });
}


/* ============================================================
   14. RECHERCHE — Champ texte avec debounce
   ============================================================ */
function setupSearch() {
  const input    = document.getElementById('search-input');
  const clearBtn = document.getElementById('search-clear');
  let debounceTimer;

  input.addEventListener('input', () => {
    state.searchQuery = input.value;
    clearBtn.hidden   = !input.value;

    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(applyFilters, 200);
  });

  clearBtn.addEventListener('click', () => {
    input.value       = '';
    state.searchQuery = '';
    clearBtn.hidden   = true;
    input.focus();
    applyFilters();
  });

  // Effacer la recherche avec Echap
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      input.value = '';
      state.searchQuery = '';
      clearBtn.hidden = true;
      applyFilters();
      input.blur();
    }
  });
}


/* ============================================================
   15. SIDEBAR MOBILE — Toggle + overlay
   ============================================================ */
function setupSidebarToggle() {
  const toggle  = document.getElementById('sidebar-toggle');
  const sidebar = document.getElementById('sidebar');

  // Créer l'overlay semi-transparent
  const overlay = document.createElement('div');
  overlay.id    = 'sidebar-overlay';
  document.getElementById('app').appendChild(overlay);

  toggle.addEventListener('click', () => {
    const isOpen = sidebar.classList.toggle('is-open');
    overlay.classList.toggle('is-visible', isOpen);
    toggle.setAttribute('aria-expanded', String(isOpen));
    toggle.setAttribute('aria-label', isOpen ? 'Fermer le panneau' : 'Ouvrir le panneau');
  });

  overlay.addEventListener('click', closeSidebar);

  // Fermer avec Echap
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sidebar.classList.contains('is-open')) {
      closeSidebar();
    }
  });
}

function closeSidebar() {
  const sidebar  = document.getElementById('sidebar');
  const overlay  = document.getElementById('sidebar-overlay');
  const toggle   = document.getElementById('sidebar-toggle');
  sidebar.classList.remove('is-open');
  overlay.classList.remove('is-visible');
  if (toggle) {
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Ouvrir le panneau');
  }
}

function setupResetButton() {
  document.getElementById('reset-filters').addEventListener('click', resetAllFilters);
}

function resetAllFilters() {
  state.activeCategories.clear();
  state.searchQuery = '';
  const input = document.getElementById('search-input');
  const clear = document.getElementById('search-clear');
  if (input) { input.value = ''; }
  if (clear)  { clear.hidden = true; }
  syncFilterPillsUI();
  applyFilters();
}


/* ============================================================
   16. HELPERS UI
   ============================================================ */
function updateEmptyState(isEmpty) {
  document.getElementById('empty-state').hidden = !isEmpty;
}

function updateResultsCount(count) {
  const el = document.getElementById('results-count');
  if (count === 0)        el.textContent = 'Aucun résultat';
  else if (count === 1)   el.textContent = '1 lieu affiché';
  else                    el.textContent = `${count} lieux affichés`;
}


/* ============================================================
   17. UTILITAIRES
   ============================================================ */
/**
 * Échappe les caractères HTML pour éviter les injections XSS.
 */
function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g,  '&amp;')
    .replace(/</g,  '&lt;')
    .replace(/>/g,  '&gt;')
    .replace(/"/g,  '&quot;')
    .replace(/'/g,  '&#039;');
}

/**
 * Retourne la définition de catégorie par son id.
 */
function getCategoryById(id) {
  return CATEGORIES.find((c) => c.id === id) || null;
}
