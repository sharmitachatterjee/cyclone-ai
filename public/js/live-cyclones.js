// ==========================================
// CYCLONE AI - TELEMETRY & WORLD MAP ENGINE
// ==========================================

document.addEventListener('DOMContentLoaded', () => {
  // State Store
  let allStorms = [];
  let currentUnit = 'kmh'; // 'kmh', 'knots', 'mph'
  let activeBasinFilter = 'ALL';
  let searchQuery = '';
  let showTracks = true;
  let showForecast = true;
  let currentStyle = 'dark';
  let autoRefreshInterval = null;
  let selectedStormId = null;

  // DOM Elements
  const statusContainer = document.getElementById('feed-status-container');
  const statusText = document.getElementById('map-status');
  const statActive = document.getElementById('stat-active');
  const statWind = document.getElementById('stat-wind');
  const statCategory = document.getElementById('stat-category');
  const statRegions = document.getElementById('stat-regions');
  const sidebarContainer = document.getElementById('storms-list-container');
  const sidebarCount = document.getElementById('sidebar-count');
  const searchInput = document.getElementById('storm-search-input');
  const modal = document.getElementById('telemetry-modal');

  // 1. Initialize Leaflet Map
  const map = L.map('cyclone-map', {
    worldCopyJump: true,
    zoomControl: false,
    minZoom: 2,
    maxZoom: 10
  }).setView([20, 10], 2);

  // Add zoom control to top-right
  L.control.zoom({ position: 'topright' }).addTo(map);

  // Tile Layers
  const tileLayers = {
    dark: L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; <a href="https://carto.com/">CARTO</a> &copy; OpenStreetMap',
      subdomains: 'abcd',
      maxZoom: 19
    }),
    satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community',
      maxZoom: 18
    })
  };

  tileLayers.dark.addTo(map);

  // Layer Groups
  const markersGroup = L.layerGroup().addTo(map);
  const tracksGroup = L.layerGroup().addTo(map);
  const forecastGroup = L.layerGroup().addTo(map);
  const markerMap = new Map();

  // Helper: Format Speed
  function formatSpeed(kmh) {
    if (!Number.isFinite(kmh)) return '--';
    if (currentUnit === 'knots') {
      const kts = Math.round(kmh / 1.852);
      return `${kts} kts`;
    }
    if (currentUnit === 'mph') {
      const mph = Math.round(kmh / 1.609);
      return `${mph} mph`;
    }
    return `${kmh} km/h`;
  }

  // Helper: Category Color Map
  function getCategoryColor(cat) {
    const map = {
      'TD': '#38bdf8',
      'TS': '#34d399',
      'Cat 1': '#facc15',
      'Cat 2': '#fb923c',
      'Cat 3': '#f87171',
      'Cat 4': '#f43f5e',
      'Cat 5': '#c084fc'
    };
    return map[cat] || '#38bdf8';
  }

  // Helper: Status Indicator
  function setStatus(msg, isError = false) {
    statusText.textContent = msg;
    statusContainer.classList.toggle('is-error', isError);
  }

  // 2. Data Fetching
  async function fetchCycloneData() {
    setStatus('Syncing live feed...');
    try {
      const res = await fetch('/api/cyclones');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const data = await res.json();
      allStorms = Array.isArray(data.activeStorms) ? data.activeStorms : [];

      updateMetrics(data.metrics || {});
      renderView();
      setStatus(`Live • Updated ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
    } catch (err) {
      console.error('Fetch error:', err);
      setStatus('Feed offline', true);
    }
  }

  // 3. Update Metrics Header Ticker
  function updateMetrics(metrics) {
    statActive.textContent = metrics.totalActive || allStorms.length || 0;
    statWind.textContent = formatSpeed(metrics.maxWindKmh || 0);
    statCategory.textContent = metrics.highestCategory || (allStorms[0] ? allStorms[0].categoryLabel : 'N/A');
    statRegions.textContent = metrics.affectedCount || 0;
  }

  // 4. Render View (Map + Sidebar)
  function renderView() {
    const filtered = allStorms.filter(storm => {
      const matchesBasin = activeBasinFilter === 'ALL' || storm.basin === activeBasinFilter;
      const query = searchQuery.toLowerCase();
      const matchesSearch = !query || 
        storm.name.toLowerCase().includes(query) || 
        storm.basin.toLowerCase().includes(query) ||
        (storm.affectedCountries && storm.affectedCountries.some(c => c.toLowerCase().includes(query)));
      return matchesBasin && matchesSearch;
    });

    sidebarCount.textContent = filtered.length;
    renderSidebar(filtered);
    renderMap(filtered);
  }

  // 5. Render Sidebar List
  function renderSidebar(storms) {
    sidebarContainer.innerHTML = '';
    if (storms.length === 0) {
      sidebarContainer.innerHTML = `<div class="empty-state">No matching cyclones found</div>`;
      return;
    }

    storms.forEach(storm => {
      const card = document.createElement('div');
      card.className = `storm-card ${selectedStormId === storm.id ? 'selected' : ''}`;
      card.dataset.id = storm.id;

      const catColor = storm.color || getCategoryColor(storm.category);
      const countriesStr = (storm.affectedCountries || []).join(', ') || 'Open ocean';

      card.innerHTML = `
        <div class="storm-card-header">
          <div class="storm-name-group">
            <h4>${storm.name}</h4>
            <span class="storm-basin-tag">${storm.basin}</span>
          </div>
          <span class="storm-cat-badge" style="background: ${catColor}">${storm.category}</span>
        </div>
        <div class="storm-card-stats">
          <div class="stat-box">
            <span class="stat-box-label">Sustained Wind</span>
            <span class="stat-box-value">${formatSpeed(storm.windKmh)}</span>
          </div>
          <div class="stat-box">
            <span class="stat-box-label">Pressure</span>
            <span class="stat-box-value">${storm.pressureHpa ? storm.pressureHpa + ' hPa' : 'N/A'}</span>
          </div>
        </div>
        <div class="storm-card-footer">
          <span class="affected-tag" title="${countriesStr}">${countriesStr}</span>
          <span class="btn-telemetry-link">Details &rarr;</span>
        </div>
      `;

      card.addEventListener('click', () => {
        selectStorm(storm.id, true);
      });

      sidebarContainer.appendChild(card);
    });
  }

  // 6. Render Map Markers and Tracks
  function renderMap(storms) {
    markersGroup.clearLayers();
    tracksGroup.clearLayers();
    forecastGroup.clearLayers();
    markerMap.clear();

    const bounds = L.latLngBounds();

    storms.forEach(storm => {
      const lat = storm.latitude;
      const lon = storm.longitude;
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;

      bounds.extend([lat, lon]);
      const catColor = storm.color || getCategoryColor(storm.category);

      // Create Custom SVG Pulsing Marker Icon
      const customIcon = L.divIcon({
        className: 'custom-cyclone-marker-container',
        html: `
          <div class="custom-cyclone-marker" style="color: ${catColor}">
            <div class="marker-pulse-ring"></div>
            <div class="marker-inner-icon" style="background: ${catColor}">
              ${storm.category.replace('Cat ', '')}
            </div>
          </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
        popupAnchor: [0, -18]
      });

      const marker = L.marker([lat, lon], { icon: customIcon }).addTo(markersGroup);
      markerMap.set(storm.id, marker);

      // Popup Content
      const popupHtml = `
        <div class="popup-card">
          <div class="popup-header">
            <span class="popup-title">${storm.name}</span>
            <span class="popup-cat-badge" style="background: ${catColor}">${storm.category}</span>
          </div>
          <div class="popup-row">
            <span>Basin</span>
            <span>${storm.basin}</span>
          </div>
          <div class="popup-row">
            <span>Max Wind</span>
            <span>${formatSpeed(storm.windKmh)}</span>
          </div>
          <div class="popup-row">
            <span>Pressure</span>
            <span>${storm.pressureHpa ? storm.pressureHpa + ' hPa' : 'N/A'}</span>
          </div>
          <div class="popup-row">
            <span>Coords</span>
            <span>${lat.toFixed(1)}°, ${lon.toFixed(1)}°</span>
          </div>
          <button class="popup-btn" onclick="document.dispatchEvent(new CustomEvent('open-storm-telemetry', { detail: '${storm.id}' }))">
            View Full Telemetry &rarr;
          </button>
        </div>
      `;

      marker.bindPopup(popupHtml);

      // Draw Historical Track Line
      if (showTracks && Array.isArray(storm.history) && storm.history.length > 1) {
        const histLatLons = storm.history.map(h => [h.lat, h.lon]);
        L.polyline(histLatLons, {
          color: catColor,
          weight: 3,
          opacity: 0.6,
          dashArray: '6, 6'
        }).addTo(tracksGroup);

        storm.history.forEach(h => {
          L.circleMarker([h.lat, h.lon], {
            radius: 4,
            color: catColor,
            fillColor: '#0b0f19',
            fillOpacity: 1,
            weight: 2
          }).addTo(tracksGroup);
        });
      }

      // Draw Forecast Track Polyline
      if (showForecast && Array.isArray(storm.forecast) && storm.forecast.length > 1) {
        const foreLatLons = storm.forecast.map(f => [f.lat, f.lon]);
        L.polyline(foreLatLons, {
          color: '#38bdf8',
          weight: 3,
          opacity: 0.8,
          dashArray: '3, 6'
        }).addTo(forecastGroup);

        storm.forecast.forEach((f, idx) => {
          if (idx === 0) return;
          L.circleMarker([f.lat, f.lon], {
            radius: 5,
            color: '#38bdf8',
            fillColor: '#38bdf8',
            fillOpacity: 0.5,
            weight: 1
          }).bindTooltip(`Forecast ${f.time}`).addTo(forecastGroup);
        });
      }
    });
  }

  // 7. Select Storm & FlyTo
  function selectStorm(stormId, flyTo = false) {
    selectedStormId = stormId;
    const storm = allStorms.find(s => s.id === stormId);
    if (!storm) return;

    // Highlight Card in Sidebar
    document.querySelectorAll('.storm-card').forEach(card => {
      card.classList.toggle('selected', card.dataset.id === stormId);
    });

    if (flyTo) {
      map.flyTo([storm.latitude, storm.longitude], 6, {
        animate: true,
        duration: 1.2
      });

      const marker = markerMap.get(stormId);
      if (marker) {
        setTimeout(() => marker.openPopup(), 1200);
      }
    }
  }

  // 8. Open Telemetry Modal
  function openModal(stormId) {
    const storm = allStorms.find(s => s.id === stormId);
    if (!storm) return;

    selectedStormId = stormId;
    const catColor = storm.color || getCategoryColor(storm.category);

    document.getElementById('modal-cat-badge').textContent = storm.category;
    document.getElementById('modal-cat-badge').style.background = catColor;
    document.getElementById('modal-storm-name').textContent = `CYCLONE ${storm.name.toUpperCase()}`;
    document.getElementById('modal-storm-basin').textContent = `${storm.basin} • Reported ${storm.lastUpdated ? new Date(storm.lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Live'}`;
    
    document.getElementById('modal-alert-pill').textContent = `${(storm.alertLevel || 'GREEN').toUpperCase()} ALERT`;
    document.getElementById('modal-wind-val').textContent = formatSpeed(storm.windKmh);
    document.getElementById('modal-wind-kts').textContent = `${storm.windKnots || Math.round(storm.windKmh / 1.852)} knots sustained`;
    
    document.getElementById('modal-pressure-val').textContent = `${storm.pressureHpa || 980} hPa`;
    document.getElementById('modal-heading-val').textContent = `${storm.headingDeg || 300}°`;
    document.getElementById('modal-speed-val').textContent = `${storm.movementSpeedMph || 12} mph forward`;

    const latStr = storm.latitude >= 0 ? `${storm.latitude.toFixed(1)}°N` : `${Math.abs(storm.latitude).toFixed(1)}°S`;
    const lonStr = storm.longitude >= 0 ? `${storm.longitude.toFixed(1)}°E` : `${Math.abs(storm.longitude).toFixed(1)}°W`;
    document.getElementById('modal-coords-val').textContent = `${latStr}, ${lonStr}`;

    // Render Affected Country Tags
    const countriesBox = document.getElementById('modal-countries');
    countriesBox.innerHTML = '';
    const countries = storm.affectedCountries || ['Open ocean'];
    countries.forEach(c => {
      const tag = document.createElement('span');
      tag.className = 'country-tag';
      tag.textContent = c;
      countriesBox.appendChild(tag);
    });

    // Safety Advisory
    const advisoryEl = document.getElementById('modal-advisory-text');
    if (storm.category.includes('Cat')) {
      advisoryEl.textContent = `CRITICAL WARNING: Major storm conditions with destructive winds, heavy precipitation, and dangerous sea surges. Emergency coastal evacuations and maritime rerouting are strongly recommended.`;
    } else if (storm.category === 'TS') {
      advisoryEl.textContent = `TROPICAL STORM ADVISORY: Gusty winds and localized flash floods possible. Small craft maritime advisories remain active across coastal zones.`;
    } else {
      advisoryEl.textContent = `MONITORING: System currently classified as Tropical Depression. Atmospheric low-pressure tracking continuously.`;
    }

    // Forecast Table
    const tableBody = document.getElementById('modal-forecast-table');
    tableBody.innerHTML = '';
    const forecast = storm.forecast || [];
    forecast.forEach(f => {
      const tr = document.createElement('tr');
      const fLatStr = f.lat >= 0 ? `${f.lat.toFixed(1)}°N` : `${Math.abs(f.lat).toFixed(1)}°S`;
      const fLonStr = f.lon >= 0 ? `${f.lon.toFixed(1)}°E` : `${Math.abs(f.lon).toFixed(1)}°W`;
      tr.innerHTML = `
        <td>${f.time}</td>
        <td>${fLatStr}, ${fLonStr}</td>
        <td>Active Track Projection</td>
      `;
      tableBody.appendChild(tr);
    });

    // Bulletin link
    const bulletinLink = document.getElementById('modal-bulletin-link');
    bulletinLink.href = storm.link || 'https://www.gdacs.org';

    modal.classList.add('active');
  }

  // Close Modal
  document.getElementById('modal-close').addEventListener('click', () => {
    modal.classList.remove('active');
  });

  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.remove('active');
  });

  // Modal FlyTo Button
  document.getElementById('modal-flyto-btn').addEventListener('click', () => {
    modal.classList.remove('active');
    if (selectedStormId) selectStorm(selectedStormId, true);
  });

  // Copy Coords Button
  document.getElementById('btn-copy-coords').addEventListener('click', (e) => {
    const text = document.getElementById('modal-coords-val').textContent;
    navigator.clipboard.writeText(text).then(() => {
      const originalText = e.target.textContent;
      e.target.textContent = 'Copied!';
      setTimeout(() => e.target.textContent = originalText, 1500);
    });
  });

  // Custom Event Listener for Popups
  document.addEventListener('open-storm-telemetry', (e) => {
    openModal(e.detail);
  });

  // 9. Controls Event Listeners
  document.getElementById('btn-refresh').addEventListener('click', () => {
    const icon = document.querySelector('#btn-refresh svg');
    if (icon) icon.style.transform = 'rotate(360deg)';
    fetchCycloneData();
    setTimeout(() => { if (icon) icon.style.transform = 'none'; }, 600);
  });

  document.getElementById('btn-recenter').addEventListener('click', () => {
    if (allStorms.length > 0) {
      const bounds = L.latLngBounds(allStorms.map(s => [s.latitude, s.longitude]));
      map.fitBounds(bounds.pad(0.3));
    } else {
      map.setView([20, 10], 2);
    }
  });

  // Map Style Toggle
  document.querySelectorAll('.map-style-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      document.querySelectorAll('.map-style-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const style = btn.dataset.style;
      if (style !== currentStyle) {
        map.removeLayer(tileLayers[currentStyle]);
        tileLayers[style].addTo(map);
        currentStyle = style;
      }
    });
  });

  // Unit Switcher
  document.querySelectorAll('.unit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.unit-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentUnit = btn.dataset.unit;
      renderView();
    });
  });

  // Tracks Checkbox Toggle
  document.getElementById('toggle-tracks').addEventListener('change', (e) => {
    showTracks = e.target.checked;
    renderView();
  });

  document.getElementById('toggle-forecast').addEventListener('change', (e) => {
    showForecast = e.target.checked;
    renderView();
  });

  // Basin Tabs
  document.querySelectorAll('.basin-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.basin-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      activeBasinFilter = tab.dataset.basin;
      renderView();
    });
  });

  // Search Input
  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value.trim();
    renderView();
  });

  // Initial Load
  fetchCycloneData();

  // Auto Refresh Every 2 Minutes
  autoRefreshInterval = setInterval(fetchCycloneData, 120000);
});
