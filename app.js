/* global L, toGeoJSON, RouteAnimator, YT */

const dayColors = [
  "#ff5733",
  "#2e86de",
  "#2ecc71",
  "#9b59b6",
  "#f39c12",
  "#16a085",
  "#d35400",
  "#34495e",
  "#c0392b",
  "#7f8c8d"
];

const state = {
  version: "1.0",
  metadata: {
    title: "Numele Traseului",
    totalDistanceKm: 0,
    averageSpeedKmh: 70
  },
  rawGeoJSON: null,
  days: [],
  waypoints: []
};

let routeCoords = [];
let routeElevations = [];
let map;
let baseRouteLayer;
let dayLayerGroup;
let waypointLayerGroup;
let movingMarker;
let animator;
let contextRouteIndex = null;
let pausedForWaypoint = false;
let pausedWaypointIds = new Set();
let playbackState = "stopped";
let activeDayNumber = null;
let activeWaypointId = null;
let selectedStatsDayNumber = null;
let storySlideshowTimer = null;
let waypointPopupTimer = null;
let approachedWaypointIds = new Set();
let playbackEndIndex = null;
let elevationChartVisible = false;
let elevationChartLayoutVisible = false;
let lastAnimationProgress = 0;
let youtubeApiReadyPromise = null;
let youtubePlayerSerial = 0;
let suppressDraftWaypointCleanup = false;
let interactionMode = "player";
let currentTheme = "light";
const youtubePlayers = [];

const els = {};

document.addEventListener("DOMContentLoaded", initApp);

function initApp() {
  cacheElements();
  initTheme();
  initMap();
  bindUiEvents();
  initAnimator([]);
  renderAll();
}

function cacheElements() {
  [
    "projectTitle",
    "routeFileInput",
    "projectFileInput",
    "loadRouteBtn",
    "loadProjectBtn",
    "statsTitle",
    "totalDistance",
    "estimatedTime",
    "averageSpeed",
    "speedValue",
    "daysList",
    "waypointsList",
    "waypointCount",
    "prevDayBtn",
    "playBtn",
    "pauseBtn",
    "stopBtn",
    "restartRouteBtn",
    "nextDayBtn",
    "animationSpeed",
    "animationSpeedValue",
    "animationProgress",
    "progressTrack",
    "elevationToggleBtn",
    "elevationChartPanel",
    "elevationCanvas",
    "exportProjectBtn",
    "readmeBtn",
    "readmeDialog",
    "readmeContent",
    "closeReadmeBtn",
    "mapHint",
    "playerModeBtn",
    "editorModeBtn",
    "themeToggleBtn"
  ].forEach((id) => {
    els[id] = document.getElementById(id);
  });
}

function initMap() {
  map = L.map("map", { zoomControl: true }).setView([45.9432, 24.9668], 7);

  // OpenFreeMap livrează stiluri vectoriale. Binding-ul MapLibre păstrează
  // restul aplicației în Leaflet, dar randarea hărții rămâne modernă.
  if (L.maplibreGL) {
    L.maplibreGL({
      style: "https://tiles.openfreemap.org/styles/liberty"
    }).addTo(map);
  } else {
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors"
    }).addTo(map);
  }

  addFullscreenControl();

  dayLayerGroup = L.layerGroup().addTo(map);
  waypointLayerGroup = L.layerGroup().addTo(map);
  map.on("click", handleMapClick);
  map.on("popupclose", (event) => {
    clearStorySlideshow();
    destroyYouTubePlayers();
    cleanupDraftWaypointFromPopup(event.popup);
  });

  // Când aplicația este deschisă din fișier local, browserul poate aplica
  // CSS-ul după inițializarea Leaflet. Recalcularea previne hărți decupate.
  requestAnimationFrame(() => map.invalidateSize());
  window.addEventListener("resize", () => {
    refreshMapLayout({ fit: elevationChartVisible });
  });
  document.addEventListener("fullscreenchange", () => {
    refreshMapLayout({ fit: true, delays: [0, 120, 320, 650] });
  });
}

function addFullscreenControl() {
  const FullscreenControl = L.Control.extend({
    options: { position: "topleft" },
    onAdd() {
      const container = L.DomUtil.create("div", "leaflet-bar leaflet-control fullscreen-control");
      const button = L.DomUtil.create("a", "", container);
      button.href = "#";
      button.title = "Ecran complet";
      button.innerHTML = '<i class="fa-solid fa-expand"></i>';
      L.DomEvent.disableClickPropagation(container);
      L.DomEvent.on(button, "click", (event) => {
        L.DomEvent.preventDefault(event);
        toggleFullscreen();
      });
      return container;
    }
  });

  map.addControl(new FullscreenControl());
}

async function toggleFullscreen() {
  const mapStage = document.querySelector(".map-stage");
  if (!document.fullscreenElement && !mapStage.classList.contains("is-fake-fullscreen")) {
    try {
      if (!mapStage.requestFullscreen) {
        throw new Error("Fullscreen API indisponibil.");
      }
      await mapStage.requestFullscreen();
    } catch (error) {
      mapStage.classList.add("is-fake-fullscreen");
    }
  } else if (document.fullscreenElement) {
    await document.exitFullscreen?.();
  } else {
    mapStage.classList.remove("is-fake-fullscreen");
  }
  refreshMapLayout({ fit: true, delays: [120, 350, 700] });
}

function bindUiEvents() {
  els.loadRouteBtn.addEventListener("click", () => els.routeFileInput.click());
  els.loadProjectBtn.addEventListener("click", () => els.projectFileInput.click());
  els.routeFileInput.addEventListener("change", handleRouteFile);
  els.projectFileInput.addEventListener("change", handleProjectFile);

  els.projectTitle.addEventListener("input", () => {
    state.metadata.title = els.projectTitle.value.trim() || "Numele Traseului";
  });

  els.averageSpeed.addEventListener("input", () => {
    state.metadata.averageSpeedKmh = Number(els.averageSpeed.value);
    renderStats();
    renderDays();
  });

  els.playBtn.addEventListener("click", handlePlayClick);
  els.pauseBtn.addEventListener("click", pausePlayback);
  els.stopBtn.addEventListener("click", () => {
    pausedWaypointIds = new Set();
    approachedWaypointIds = new Set();
    playbackEndIndex = null;
    selectedStatsDayNumber = null;
    pausedForWaypoint = false;
    clearWaypointPopupTimer();
    renderStats();
    renderElevationChart(0);
    animator.stop();
  });
  els.prevDayBtn.addEventListener("click", playPreviousDay);
  els.nextDayBtn.addEventListener("click", playNextDay);
  els.restartRouteBtn.addEventListener("click", restartRoutePlayback);

  els.animationSpeed.addEventListener("input", () => {
    els.animationSpeedValue.textContent = els.animationSpeed.value;
    animator.setSpeed(Number(els.animationSpeed.value));
  });

  els.elevationToggleBtn.addEventListener("click", toggleElevationChart);
  els.playerModeBtn.addEventListener("click", () => setInteractionMode("player"));
  els.editorModeBtn.addEventListener("click", () => setInteractionMode("editor"));
  els.themeToggleBtn.addEventListener("click", () => setTheme(currentTheme === "dark" ? "light" : "dark", { persist: true }));
  document.addEventListener("keydown", handleKeyboardShortcuts);
  els.exportProjectBtn.addEventListener("click", exportProject);
  els.readmeBtn.addEventListener("click", showReadme);
  els.closeReadmeBtn.addEventListener("click", () => els.readmeDialog.close());

  document.addEventListener("click", handleDelegatedClicks);
  document.addEventListener("change", handleDelegatedChange);
  document.addEventListener("input", handleDelegatedInput);
}

function initAnimator(coords) {
  movingMarker = movingMarker || L.marker([45.9432, 24.9668], {
    icon: L.divIcon({ className: "moving-marker", iconSize: [18, 18] })
  }).addTo(map);

  animator = new RouteAnimator({
    coords,
    marker: movingMarker,
    speed: Number(els.animationSpeed.value),
    onFrame: updateAnimationProgress,
    onStateChange: setPlaybackState,
    onReachIndex: handleAnimationIndex
  });
}

async function handleRouteFile(event) {
  const file = event.target.files[0];
  if (!file) {
    return;
  }

  const text = await file.text();
  const extension = file.name.split(".").pop().toLowerCase();
  const geoJSON = parseRouteText(text, extension);
  loadGeoJSONRoute(geoJSON, file.name.replace(/\.(gpx|kml)$/i, ""));
  event.target.value = "";
}

function parseRouteText(text, extension) {
  const xml = new DOMParser().parseFromString(text, "text/xml");
  const parserError = xml.querySelector("parsererror");
  if (parserError) {
    throw new Error("Fișierul nu pare să fie XML valid.");
  }

  if (extension === "kml") {
    return toGeoJSON.kml(xml);
  }

  return toGeoJSON.gpx(xml);
}

function loadGeoJSONRoute(geoJSON, title) {
  const routeData = extractGeoJSONRouteData(geoJSON);
  if (!routeData.coords.length) {
    alert("Nu am găsit o linie de traseu în fișier.");
    return;
  }

  routeCoords = routeData.coords;
  routeElevations = routeData.elevations;
  state.rawGeoJSON = geoJSON;
  state.metadata.title = title || state.metadata.title;
  state.metadata.totalDistanceKm = calculateRouteDistance(0, routeCoords.length - 1);
  state.days = [
    {
      dayNumber: 1,
      label: "Ziua 1: Pornire",
      color: dayColors[0],
      startIndex: 0,
      endIndex: routeCoords.length - 1
    }
  ];
  state.waypoints = [];
  pausedWaypointIds = new Set();
  approachedWaypointIds = new Set();
  playbackEndIndex = null;
  activeDayNumber = null;
  activeWaypointId = null;
  selectedStatsDayNumber = null;
  elevationChartVisible = false;
  lastAnimationProgress = 0;
  clearWaypointPopupTimer();
  animator.setRoute(routeCoords);
  animator.jumpTo(0);
  drawRoute();
  fitRoute();
  renderAll();
  updateElevationControls();
}

function flattenGeoJSONCoordinates(geoJSON) {
  return extractGeoJSONRouteData(geoJSON).coords;
}

function extractGeoJSONRouteData(geoJSON) {
  const coords = [];
  const elevations = [];

  function addLine(line) {
    line.forEach((point) => {
      if (Array.isArray(point) && point.length >= 2) {
        coords.push([Number(point[1]), Number(point[0])]);
        const elevation = Number(point[2]);
        elevations.push(Number.isFinite(elevation) ? elevation : null);
      }
    });
  }

  (geoJSON.features || []).forEach((feature) => {
    const geometry = feature.geometry;
    if (!geometry) {
      return;
    }

    if (geometry.type === "LineString") {
      addLine(geometry.coordinates);
    }

    if (geometry.type === "MultiLineString") {
      geometry.coordinates.forEach(addLine);
    }
  });

  const cleanCoords = [];
  const cleanElevations = [];
  coords.forEach((point, index) => {
    if (Number.isFinite(point[0]) && Number.isFinite(point[1])) {
      cleanCoords.push(point);
      cleanElevations.push(elevations[index] ?? null);
    }
  });

  return { coords: cleanCoords, elevations: cleanElevations };
}

function handlePlayClick() {
  if (pausedForWaypoint) {
    continueRouteFromWaypoint();
    return;
  }

  if (playbackEndIndex === null && selectedStatsDayNumber !== null) {
    selectedStatsDayNumber = null;
    renderStats();
    renderElevationChart(lastAnimationProgress);
  }

  animator.play();
}

function continueRouteFromWaypoint() {
  pausedForWaypoint = false;
  clearWaypointPopupTimer();
  map.closePopup();
  fitActiveRoute({ animate: true, duration: 2.2 });
  window.setTimeout(() => animator.play(), 900);
}

function pausePlayback() {
  pausedForWaypoint = false;
  clearWaypointPopupTimer();
  animator.pause();
}

function getCurrentDayNumberForControls() {
  if (selectedStatsDayNumber !== null) {
    return Number(selectedStatsDayNumber);
  }
  if (activeDayNumber !== null) {
    return Number(activeDayNumber);
  }

  const progressIndex = Math.round(lastAnimationProgress || 0);
  const currentDay = state.days.find((day) => progressIndex >= day.startIndex && progressIndex <= day.endIndex);
  return currentDay ? Number(currentDay.dayNumber) : 1;
}

function playPreviousDay() {
  if (!state.days.length) {
    return;
  }

  const currentDayNumber = getCurrentDayNumberForControls();
  const targetDayNumber = Math.max(1, currentDayNumber - 1);
  playDayByNumber(targetDayNumber);
}

function playNextDay() {
  if (!state.days.length) {
    return;
  }

  const currentDayNumber = getCurrentDayNumberForControls();
  const targetDayNumber = Math.min(state.days.length, currentDayNumber + 1);
  playDayByNumber(targetDayNumber);
}

function restartRoutePlayback() {
  if (!routeCoords.length) {
    return;
  }

  clearWaypointPopupTimer();
  clearStorySlideshow();
  map.closePopup();
  pausedForWaypoint = false;
  pausedWaypointIds = new Set();
  approachedWaypointIds = new Set();
  playbackEndIndex = null;
  selectedStatsDayNumber = null;
  activeDayNumber = null;
  activeWaypointId = null;
  animator.pause();
  animator.jumpTo(0);
  renderStats();
  renderElevationChart(0);
  updateActiveRouteCards(0);
  fitRoute({ animate: true, duration: 1.5 });
  window.setTimeout(() => animator.play(), 700);
}

function handleKeyboardShortcuts(event) {
  const activeElement = document.activeElement;
  const interactiveTags = ["INPUT", "TEXTAREA", "SELECT", "BUTTON"];
  if (activeElement && (interactiveTags.includes(activeElement.tagName) || activeElement.isContentEditable)) {
    return;
  }

  if (event.code === "Space" || event.key === " ") {
    event.preventDefault();
    if (playbackState === "playing") {
      pausePlayback();
      return;
    }

    handlePlayClick();
    return;
  }

  if (event.key.toLowerCase() === "g") {
    event.preventDefault();
    toggleElevationChart();
    return;
  }

  if (event.key.toLowerCase() === "r") {
    event.preventDefault();
    fitRoute({ animate: true, duration: 1.5 });
  }
}

function setPlaybackState(stateName) {
  playbackState = stateName;
  [
    ["playing", els.playBtn],
    ["paused", els.pauseBtn],
    ["stopped", els.stopBtn]
  ].forEach(([name, button]) => {
    button.classList.toggle("is-active", playbackState === name);
    button.setAttribute("aria-pressed", playbackState === name ? "true" : "false");
  });
}

function updateActiveRouteCards(progress) {
  if (!routeCoords.length) {
    return;
  }

  const routeIndex = Math.round(progress);
  const currentDay = state.days.find((day) => routeIndex >= day.startIndex && routeIndex <= day.endIndex);
  const currentWaypoint = state.waypoints.find(
    (waypoint) => !waypoint.isDraft && Math.abs(Number(waypoint.routeIndex) - routeIndex) <= 1
  );
  const nextDayNumber = currentDay ? currentDay.dayNumber : null;
  const nextWaypointId = currentWaypoint ? currentWaypoint.id : null;

  if (nextDayNumber !== activeDayNumber) {
    activeDayNumber = nextDayNumber;
    els.daysList.querySelectorAll("[data-day-card]").forEach((card) => {
      card.classList.toggle("is-route-active", Number(card.dataset.dayCard) === activeDayNumber);
    });
  }

  if (nextWaypointId !== activeWaypointId) {
    activeWaypointId = nextWaypointId;
    els.waypointsList.querySelectorAll("[data-waypoint-card]").forEach((card) => {
      card.classList.toggle("is-route-active", card.dataset.waypointCard === activeWaypointId);
    });
  }
}

function updateWaypointApproach(progress) {
  if (!routeCoords.length || playbackState !== "playing") {
    return;
  }

  const lookahead = Math.max(8, Number(els.animationSpeed.value) * 3);
  const waypoint = state.waypoints
    .filter((item) => !item.isDraft)
    .filter((item) => !pausedWaypointIds.has(item.id))
    .filter((item) => !approachedWaypointIds.has(item.id))
    .filter((item) => item.routeIndex > progress && item.routeIndex - progress <= lookahead)
    .sort((a, b) => a.routeIndex - b.routeIndex)[0];

  if (!waypoint) {
    return;
  }

  approachedWaypointIds.add(waypoint.id);
  map.flyTo(waypoint.coordinates, Math.max(map.getZoom(), 15), {
    animate: true,
    duration: 2.4
  });
}

function clearWaypointPopupTimer() {
  if (waypointPopupTimer) {
    window.clearTimeout(waypointPopupTimer);
    waypointPopupTimer = null;
  }
}

function drawRoute() {
  if (baseRouteLayer) {
    map.removeLayer(baseRouteLayer);
  }

  dayLayerGroup.clearLayers();

  if (!routeCoords.length) {
    return;
  }

  baseRouteLayer = L.polyline(routeCoords, {
    color: "#101828",
    opacity: 0.18,
    weight: 7
  }).addTo(map);

  baseRouteLayer.on("click", handleRouteLayerClick);

  state.days.forEach((day) => {
    const segment = routeCoords.slice(day.startIndex, day.endIndex + 1);
    if (segment.length < 2) {
      return;
    }

    L.polyline(segment, {
      color: day.color,
      weight: 5,
      opacity: 0.9
    })
      .on("click", handleRouteLayerClick)
      .addTo(dayLayerGroup);
  });

  renderWaypoints();
  els.mapHint.style.display = "none";
}

function handleMapClick(event) {
  if (!routeCoords.length || interactionMode !== "editor") {
    return;
  }

  openRouteContext(event.latlng);
}

function handleRouteLayerClick(event) {
  if (event.originalEvent) {
    L.DomEvent.stopPropagation(event.originalEvent);
    L.DomEvent.preventDefault(event.originalEvent);
  }
  if (interactionMode !== "editor") {
    return;
  }
  openRouteContext(event.latlng);
}

function openRouteContext(latlng) {
  contextRouteIndex = findNearestRouteIndex(latlng);
  const content = `
    <div class="context-menu">
      <h3>Punct pe traseu</h3>
      <small>Index traseu: ${contextRouteIndex}</small>
      <div class="popup-actions">
        <button type="button" data-action="finish-day">Termină ziua aici</button>
        <button type="button" data-action="add-waypoint">Adaugă punct</button>
      </div>
    </div>
  `;
  openMapPopup(routeCoords[contextRouteIndex], content);
}

function openMapPopup(latlng, content, options = {}) {
  const popup = L.popup({
    closeButton: true,
    keepInView: true,
    autoPan: true,
    autoPanPaddingTopLeft: [24, 90],
    autoPanPaddingBottomRight: [24, 42],
    ...options
  })
    .setLatLng(latlng)
    .setContent(content)
    .openOn(map);

  window.setTimeout(() => {
    map.panInside(latlng, { paddingTopLeft: [28, 96], paddingBottomRight: [28, 48] });
    popup.update();
  }, 60);

  return popup;
}

function findNearestRouteIndex(latlng) {
  let bestIndex = 0;
  let bestDistance = Infinity;

  routeCoords.forEach((coord, index) => {
    const distance = map.distance(latlng, coord);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  });

  return bestIndex;
}

function splitDayAtIndex(index) {
  const day = state.days.find((item) => index > item.startIndex && index < item.endIndex);
  if (!day) {
    alert("Alege un punct aflat în interiorul unei zile existente.");
    return;
  }

  const oldEnd = day.endIndex;
  day.endIndex = index;
  const newDayNumber = day.dayNumber + 1;
  state.days.splice(state.days.indexOf(day) + 1, 0, {
    dayNumber: newDayNumber,
    label: `Ziua ${newDayNumber}`,
    color: dayColors[state.days.length % dayColors.length],
    startIndex: index,
    endIndex: oldEnd
  });
  renumberDays();
  drawRoute();
  renderAll();
}

function previewSplitDay(index) {
  const day = state.days.find((item) => index > item.startIndex && index < item.endIndex);
  if (!day) {
    alert("Alege un punct aflat în interiorul unei zile existente.");
    return null;
  }

  return {
    day,
    index,
    nextDayNumber: day.dayNumber + 1,
    oldEnd: day.endIndex
  };
}

function openDaySplitEditor(index) {
  const split = previewSplitDay(index);
  if (!split) {
    return;
  }

  const color = dayColors[state.days.length % dayColors.length];
  const content = `
    <div class="day-editor" data-split-index="${index}">
      <h3>Zi nouă</h3>
      <small>Traseul se împarte la indexul ${index}.</small>
      <label>Nume zi nouă</label>
      <input type="text" data-field="dayLabel" value="Ziua ${split.nextDayNumber}" />
      <label>Culoare</label>
      <input type="color" data-field="dayColor" value="${color}" />
      <div class="popup-actions">
        <button type="button" data-action="save-day-split">Salvează</button>
        <button type="button" data-action="cancel-popup">Cancel</button>
      </div>
    </div>
  `;

  openMapPopup(routeCoords[index], content, { minWidth: 280, maxHeight: Math.floor(map.getSize().y * 0.78) });
}

function saveDaySplit(editor) {
  const index = Number(editor.dataset.splitIndex);
  const split = previewSplitDay(index);
  if (!split) {
    return;
  }

  split.day.endIndex = index;
  state.days.splice(state.days.indexOf(split.day) + 1, 0, {
    dayNumber: split.nextDayNumber,
    label: editor.querySelector('[data-field="dayLabel"]').value.trim() || `Ziua ${split.nextDayNumber}`,
    color: editor.querySelector('[data-field="dayColor"]').value || dayColors[state.days.length % dayColors.length],
    startIndex: index,
    endIndex: split.oldEnd
  });
  renumberDays();
  drawRoute();
  renderAll();
  map.closePopup();
}

function openDayEditor(dayNumber) {
  const day = state.days.find((item) => Number(item.dayNumber) === Number(dayNumber));
  if (!day) {
    return;
  }

  const midpoint = Math.round((day.startIndex + day.endIndex) / 2);
  const content = `
    <div class="day-editor" data-day-number="${day.dayNumber}">
      <h3>Editare zi</h3>
      <small>Puncte ${day.startIndex}-${day.endIndex}</small>
      <label>Nume</label>
      <input type="text" data-field="dayLabel" value="${escapeAttribute(day.label)}" />
      <label>Culoare</label>
      <input type="color" data-field="dayColor" value="${day.color}" />
      <div class="popup-actions">
        <button type="button" data-action="save-day-edit">Salvează</button>
        <button type="button" class="danger" data-action="delete-day">Șterge</button>
        <button type="button" data-action="cancel-popup">Cancel</button>
      </div>
    </div>
  `;

  openMapPopup(routeCoords[midpoint] || routeCoords[day.startIndex], content, {
    minWidth: 280,
    maxHeight: Math.floor(map.getSize().y * 0.78)
  });
}

function saveDayEdit(editor) {
  const day = state.days.find((item) => Number(item.dayNumber) === Number(editor.dataset.dayNumber));
  if (!day) {
    return;
  }

  day.label = editor.querySelector('[data-field="dayLabel"]').value.trim() || `Ziua ${day.dayNumber}`;
  day.color = editor.querySelector('[data-field="dayColor"]').value || day.color;
  drawRoute();
  renderAll();
  map.closePopup();
}

function renumberDays() {
  state.days.forEach((day, index) => {
    day.dayNumber = index + 1;
    if (!day.label || /^Ziua \d+/.test(day.label)) {
      day.label = `Ziua ${day.dayNumber}`;
    }
  });
}

function deleteDay(dayNumber) {
  if (state.days.length <= 1) {
    alert("Nu poți șterge singura zi a traseului.");
    return;
  }

  const index = state.days.findIndex((day) => Number(day.dayNumber) === Number(dayNumber));
  if (index === -1) {
    return;
  }

  const day = state.days[index];
  if (!confirm(`Sigur vrei să ștergi ziua „${day.label}”?`)) {
    return;
  }

  const previousDay = state.days[index - 1];
  const nextDay = state.days[index + 1];

  if (previousDay) {
    previousDay.endIndex = day.endIndex;
  } else if (nextDay) {
    nextDay.startIndex = day.startIndex;
  }

  state.days.splice(index, 1);
  renumberDays();
  activeDayNumber = null;
  selectedStatsDayNumber = null;
  drawRoute();
  renderAll();
  updateElevationControls();
  map.closePopup();
}

function addWaypoint(index) {
  const coord = routeCoords[index];
  const waypoint = {
    id: `wp_${Date.now()}`,
    routeIndex: index,
    coordinates: coord,
    title: "",
    description: "",
    photos: [],
    videos: [],
    isDraft: true
  };
  state.waypoints.push(waypoint);
  sortWaypoints();
  renderWaypoints();
  renderWaypointList();
  openWaypointPopup(waypoint.id);
}

function sortWaypoints() {
  state.waypoints.sort((a, b) => Number(a.routeIndex) - Number(b.routeIndex));
}

function renderWaypoints() {
  waypointLayerGroup.clearLayers();
  state.waypoints.forEach((waypoint) => {
    const marker = L.marker(waypoint.coordinates, {
      icon: createWaypointIcon(),
      title: waypoint.title || "Punct de interes"
    }).addTo(waypointLayerGroup);
    marker.on("click", () => {
      if (waypoint.isDraft) {
        openWaypointPopup(waypoint.id);
        return;
      }

      openWaypointStoryPopup(waypoint.id);
    });
    waypoint.marker = marker;
  });
}

function createWaypointIcon() {
  return L.divIcon({
    className: "waypoint-pin",
    html: '<i class="fa-solid fa-location-dot"></i>',
    iconAnchor: [13, 30],
    iconSize: [26, 32],
    popupAnchor: [0, -28]
  });
}

function openWaypointPopup(id) {
  const waypoint = state.waypoints.find((item) => item.id === id);
  if (!waypoint || !waypoint.marker) {
    return;
  }

  waypoint.marker.bindPopup(buildWaypointEditor(waypoint), {
    closeButton: true,
    keepInView: true,
    autoPan: true,
    autoPanPaddingTopLeft: [24, 90],
    autoPanPaddingBottomRight: [24, 42],
    minWidth: 310,
    maxWidth: 380,
    maxHeight: Math.floor(map.getSize().y * 0.78)
  });
  waypoint.marker.openPopup();
  window.setTimeout(() => {
    map.panInside(waypoint.coordinates, { paddingTopLeft: [28, 96], paddingBottomRight: [28, 48] });
    waypoint.marker.getPopup()?.update();
    initYouTubePlayers();
  }, 60);
}

function cleanupDraftWaypointFromPopup(popup) {
  if (suppressDraftWaypointCleanup || !popup?._source) {
    return;
  }

  const waypoint = state.waypoints.find((item) => item.marker === popup._source);
  if (!waypoint?.isDraft) {
    return;
  }

  state.waypoints = state.waypoints.filter((item) => item.id !== waypoint.id);
  renderWaypoints();
  renderWaypointList();
}

function reopenWaypointEditor(id) {
  suppressDraftWaypointCleanup = true;
  openWaypointPopup(id);
  window.setTimeout(() => {
    suppressDraftWaypointCleanup = false;
  }, 150);
}

function buildWaypointEditor(waypoint) {
  const media = getWaypointMedia(waypoint);
  const currentMedia = Math.min(Number(waypoint.mediaIndex || waypoint.photoIndex || 0), Math.max(0, media.length - 1));
  waypoint.mediaIndex = currentMedia;
  const slide = media[currentMedia]
    ? `
      <div class="editor-media-preview">
        ${renderEditorMedia(media[currentMedia])}
        <button type="button" class="delete-media-button" data-action="delete-current-media" title="Șterge elementul media">×</button>
      </div>
    `
    : "<span>Niciun element media</span>";
  const titleValue = waypoint.title === "Punct de interes" ? "" : waypoint.title;

  return `
    <div class="waypoint-editor" data-waypoint-id="${waypoint.id}">
      <h3>Editor punct</h3>
      <label>Titlu</label>
      <input type="text" data-field="title" placeholder="Punct de interes" value="${escapeAttribute(titleValue)}" />
      <label>Descriere</label>
      <textarea data-field="description">${escapeHtml(waypoint.description)}</textarea>
      <label>URL fotografie</label>
      <input type="url" data-field="photoUrl" placeholder="https://..." />
      <div class="photo-actions">
        <button type="button" data-action="add-photo">Adaugă foto</button>
      </div>
      <label>Fotografii din calculator</label>
      <input type="file" data-field="localPhotoFiles" accept="image/*" multiple hidden />
      <div class="photo-actions">
        <button type="button" data-action="choose-local-photos">Adaugă din calculator</button>
      </div>
      <label>URL video YouTube</label>
      <input type="url" data-field="videoUrl" placeholder="https://www.youtube.com/watch?v=..." />
      <div class="photo-actions">
        <button type="button" data-action="add-video">Adaugă video</button>
      </div>
      <div class="slideshow">
        <button type="button" data-action="prev-media" title="Elementul anterior">&lt;</button>
        <div class="slide-frame">${slide}</div>
        <button type="button" data-action="next-media" title="Elementul următor">&gt;</button>
      </div>
      <small>${waypoint.photos.length} fotografii · ${(waypoint.videos || []).length} clipuri video</small>
      <div class="popup-actions">
        <button type="button" data-action="save-waypoint">Salvează</button>
        <button type="button" class="danger" data-action="delete-waypoint">Șterge</button>
        <button type="button" data-action="cancel-popup">Cancel</button>
      </div>
    </div>
  `;
}

function openWaypointStoryPopup(id) {
  const waypoint = state.waypoints.find((item) => item.id === id);
  if (!waypoint || !waypoint.marker) {
    return;
  }

  clearStorySlideshow();
  waypoint.marker.bindPopup(buildWaypointStory(waypoint), {
    closeButton: true,
    keepInView: true,
    autoPan: true,
    autoPanPaddingTopLeft: [24, 90],
    autoPanPaddingBottomRight: [24, 42],
    minWidth: 840,
    maxWidth: 1064,
    maxHeight: Math.floor(map.getSize().y * 0.86)
  });
  waypoint.marker.openPopup();
  window.setTimeout(() => {
    map.panInside(waypoint.coordinates, { paddingTopLeft: [28, 96], paddingBottomRight: [28, 48] });
    waypoint.marker.getPopup()?.update();
    initYouTubePlayers();
    syncStoryVideoPlayback();
  }, 60);
  startStorySlideshow(waypoint.id);
}

function buildWaypointStory(waypoint) {
  const media = getWaypointMedia(waypoint);
  const slides = media.length
    ? media
        .map((photo, index) => `
          <figure class="story-slide ${index === 0 ? "active" : ""}" data-story-slide="${index}">
            ${renderStoryMedia(photo, waypoint.title || "Punct de interes")}
          </figure>
        `)
        .join("")
    : '<div class="story-empty">Nu există fotografii sau clipuri video pentru acest punct.</div>';
  const controls =
    media.length > 1
      ? `
        <div class="story-controls">
          <button type="button" data-action="story-prev" title="Elementul anterior">&lt;</button>
          <span data-story-count>1 / ${media.length}</span>
          <button type="button" data-action="story-next" title="Elementul următor">&gt;</button>
        </div>
      `
      : "";

  return `
    <article class="waypoint-story" data-waypoint-id="${waypoint.id}" data-story-index="0">
      <h3>${escapeHtml(waypoint.title || "Punct de interes")}</h3>
      <p>${escapeHtml(waypoint.description || "Fără descriere.")}</p>
      <div class="story-gallery">${slides}</div>
      ${controls}
      <button type="button" class="continue-route-button" data-action="continue-route">Continuă Ruta</button>
    </article>
  `;
}

function startStorySlideshow(waypointId) {
  const waypoint = state.waypoints.find((item) => item.id === waypointId);
  const media = waypoint ? getWaypointMedia(waypoint) : [];
  if (!waypoint || media.length <= 1) {
    return;
  }

  storySlideshowTimer = window.setInterval(() => {
    const story = document.querySelector(`.waypoint-story[data-waypoint-id="${waypointId}"]`);
    if (!story) {
      clearStorySlideshow();
      return;
    }
    if (media[Number(story.dataset.storyIndex || 0)]?.type === "video") {
      syncStoryVideoPlayback(story);
      return;
    }
    advanceStorySlide(story, waypoint, 1);
  }, 5000);
}

function clearStorySlideshow() {
  if (storySlideshowTimer) {
    window.clearInterval(storySlideshowTimer);
    storySlideshowTimer = null;
  }
}

function handleDelegatedClicks(event) {
  const actionButton = event.target.closest("[data-action]");
  if (!actionButton) {
    return;
  }

  const action = actionButton.dataset.action;
  if (action === "cancel-popup") {
    map.closePopup();
    return;
  }

  const editor = actionButton.closest(".waypoint-editor");

  if (action === "finish-day" && contextRouteIndex !== null) {
    openDaySplitEditor(contextRouteIndex);
    return;
  }

  if (action === "add-waypoint" && contextRouteIndex !== null) {
    addWaypoint(contextRouteIndex);
  }

  if (editor) {
    handleWaypointAction(action, editor);
    return;
  }

  const dayEditor = actionButton.closest(".day-editor");
  if (dayEditor) {
    if (action === "save-day-split") {
      saveDaySplit(dayEditor);
    }
    if (action === "save-day-edit") {
      saveDayEdit(dayEditor);
    }
    if (action === "delete-day") {
      deleteDay(dayEditor.dataset.dayNumber);
    }
    return;
  }

  const story = actionButton.closest(".waypoint-story");
  if (story) {
    handleStoryAction(action, story);
  }
}

function handleWaypointAction(action, editor) {
  const waypoint = state.waypoints.find((item) => item.id === editor.dataset.waypointId);
  if (!waypoint) {
    return;
  }

  if (action === "choose-local-photos") {
    editor.querySelector('[data-field="localPhotoFiles"]')?.click();
  }

  if (action === "add-photo") {
    const input = editor.querySelector('[data-field="photoUrl"]');
    const value = input.value.trim();
    if (value) {
      waypoint.photos.push(value);
      waypoint.mediaIndex = waypoint.photos.length - 1;
      waypoint.photoIndex = waypoint.mediaIndex;
      reopenWaypointEditor(waypoint.id);
    }
  }

  if (action === "add-video") {
    const input = editor.querySelector('[data-field="videoUrl"]');
    const value = input.value.trim();
    const videoId = getYouTubeVideoId(value);
    if (!videoId) {
      alert("Adaugă un link YouTube valid.");
      return;
    }
    waypoint.videos = waypoint.videos || [];
    waypoint.videos.push(value);
    waypoint.mediaIndex = getWaypointMedia(waypoint).length - 1;
    reopenWaypointEditor(waypoint.id);
  }

  if (action === "prev-media" || action === "next-media") {
    const media = getWaypointMedia(waypoint);
    if (!media.length) {
      return;
    }
    const direction = action === "next-media" ? 1 : -1;
    waypoint.mediaIndex = (Number(waypoint.mediaIndex || waypoint.photoIndex || 0) + direction + media.length) % media.length;
    waypoint.photoIndex = waypoint.mediaIndex;
    reopenWaypointEditor(waypoint.id);
  }

  if (action === "delete-current-media") {
    const media = getWaypointMedia(waypoint);
    const current = media[Number(waypoint.mediaIndex || 0)];
    if (!current) {
      return;
    }

    if (current.type === "photo") {
      waypoint.photos.splice(current.sourceIndex, 1);
    }
    if (current.type === "video") {
      waypoint.videos.splice(current.sourceIndex, 1);
    }

    const nextLength = getWaypointMedia(waypoint).length;
    waypoint.mediaIndex = Math.max(0, Math.min(Number(waypoint.mediaIndex || 0), nextLength - 1));
    waypoint.photoIndex = waypoint.mediaIndex;
    reopenWaypointEditor(waypoint.id);
  }

  if (action === "save-waypoint") {
    waypoint.title = editor.querySelector('[data-field="title"]').value.trim() || "Punct de interes";
    waypoint.description = editor.querySelector('[data-field="description"]').value.trim();
    waypoint.isDraft = false;
    sortWaypoints();
    renderWaypoints();
    renderWaypointList();
    map.closePopup();
  }

  if (action === "delete-waypoint") {
    const title = waypoint.title || "Punct de interes";
    if (!confirm(`Sigur vrei să ștergi punctul „${title}”?`)) {
      return;
    }

    state.waypoints = state.waypoints.filter((item) => item.id !== waypoint.id);
    map.closePopup();
    renderWaypoints();
    renderWaypointList();
  }
}

async function handleDelegatedChange(event) {
  if (!event.target.matches('[data-field="localPhotoFiles"]')) {
    return;
  }

  const editor = event.target.closest(".waypoint-editor");
  const waypoint = editor ? state.waypoints.find((item) => item.id === editor.dataset.waypointId) : null;
  if (!waypoint) {
    return;
  }

  const files = [...event.target.files].filter((file) => file.type.startsWith("image/"));
  if (!files.length) {
    event.target.value = "";
    return;
  }

  try {
    const dataUrls = await Promise.all(files.map(readFileAsDataUrl));
    waypoint.photos.push(...dataUrls);
    waypoint.mediaIndex = waypoint.photos.length - 1;
    waypoint.photoIndex = waypoint.mediaIndex;
    event.target.value = "";
    reopenWaypointEditor(waypoint.id);
  } catch (error) {
    alert("Nu am putut încărca fotografia locală.");
  }
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function handleStoryAction(action, story) {
  if (action === "continue-route") {
    continueRouteFromWaypoint();
    return;
  }

  if (action !== "story-prev" && action !== "story-next") {
    return;
  }

  const waypoint = state.waypoints.find((item) => item.id === story.dataset.waypointId);
  if (!waypoint || !getWaypointMedia(waypoint).length) {
    return;
  }

  const direction = action === "story-next" ? 1 : -1;
  advanceStorySlide(story, waypoint, direction);
}

function advanceStorySlide(story, waypoint, direction) {
  const media = getWaypointMedia(waypoint);
  const nextIndex = (Number(story.dataset.storyIndex || 0) + direction + media.length) % media.length;
  story.dataset.storyIndex = String(nextIndex);
  story.querySelectorAll("[data-story-slide]").forEach((slide) => {
    slide.classList.toggle("active", Number(slide.dataset.storySlide) === nextIndex);
  });

  const count = story.querySelector("[data-story-count]");
  if (count) {
    count.textContent = `${nextIndex + 1} / ${media.length}`;
  }

  syncStoryVideoPlayback(story);
}

function syncStoryVideoPlayback(story = document.querySelector(".waypoint-story")) {
  if (!story) {
    return;
  }

  pauseInactiveStoryVideos(story);
  const activeSlide = story.querySelector(".story-slide.active");
  const activeFrame = activeSlide?.querySelector(".youtube-frame");
  if (!activeFrame) {
    return;
  }

  playYouTubeFrame(activeFrame);
}

function pauseInactiveStoryVideos(story) {
  story.querySelectorAll(".youtube-frame").forEach((frame) => {
    if (frame.closest(".story-slide.active")) {
      return;
    }

    const player = getYouTubePlayerByElementId(frame.id);
    try {
      player?.pauseVideo?.();
    } catch (error) {
      // Playerul poate fi încă în inițializare.
    }
  });
}

function playYouTubeFrame(frame) {
  const player = getYouTubePlayerByElementId(frame.id);
  if (!player) {
    return;
  }

  try {
    player.mute?.();
    player.playVideo?.();
  } catch (error) {
    showYouTubeFallback(frame.closest(".youtube-player-shell"));
  }
}

function getYouTubePlayerByElementId(elementId) {
  return youtubePlayers.find((entry) => entry.elementId === elementId)?.player || null;
}

function getWaypointMedia(waypoint) {
  const photos = (waypoint.photos || []).map((url, sourceIndex) => ({ type: "photo", url, sourceIndex }));
  const videos = (waypoint.videos || [])
    .map((url, sourceIndex) => {
      const videoId = getYouTubeVideoId(url);
      return videoId
        ? {
            type: "video",
            url,
            sourceIndex,
            videoId,
            embedUrl: getYouTubeEmbedUrl(videoId),
            watchUrl: `https://www.youtube.com/watch?v=${videoId}`
          }
        : null;
    })
    .filter(Boolean);
  return [...photos, ...videos];
}

function renderEditorMedia(media) {
  if (media.type === "video") {
    return renderYouTubePlayer(media);
  }

  return `<img src="${escapeAttribute(media.url)}" alt="Fotografie waypoint" />`;
}

function renderStoryMedia(media, title) {
  if (media.type === "video") {
    return renderYouTubePlayer(media, title);
  }

  return `<img src="${escapeAttribute(media.url)}" alt="${escapeAttribute(title)}" />`;
}

function renderYouTubePlayer(media, title = "Clip video YouTube") {
  youtubePlayerSerial += 1;
  const playerId = `youtube-player-${youtubePlayerSerial}`;
  return `
    <div class="youtube-player-shell">
      <div
        id="${playerId}"
        class="video-frame youtube-frame"
        data-youtube-id="${escapeAttribute(media.videoId)}"
        data-youtube-title="${escapeAttribute(title)}"
      ></div>
      <div class="youtube-video-fallback" data-youtube-fallback hidden>
        <strong>Clipul nu poate fi redat aici.</strong>
        <span data-youtube-error-code>YouTube a blocat playerul integrat.</span>
        <a href="${escapeAttribute(media.watchUrl)}" target="_blank" rel="noopener noreferrer">Deschide pe YouTube</a>
      </div>
    </div>
  `;
}

function getYouTubeVideoId(value) {
  if (!value) {
    return null;
  }

  try {
    const url = new URL(value);
    let videoId = "";
    if (url.hostname.includes("youtu.be")) {
      videoId = url.pathname.split("/").filter(Boolean)[0] || "";
    } else if (url.hostname.includes("youtube.com")) {
      if (url.pathname.startsWith("/shorts/") || url.pathname.startsWith("/embed/")) {
        videoId = url.pathname.split("/").filter(Boolean)[1] || "";
      } else {
        videoId = url.searchParams.get("v") || "";
      }
    }

    if (!/^[a-zA-Z0-9_-]{6,}$/.test(videoId)) {
      return null;
    }

    return videoId;
  } catch (error) {
    return null;
  }
}

function getYouTubeEmbedUrl(videoId) {
  const embedUrl = new URL(`https://www.youtube.com/embed/${videoId}`);
  embedUrl.searchParams.set("enablejsapi", "1");
  embedUrl.searchParams.set("rel", "0");
  embedUrl.searchParams.set("playsinline", "1");
  embedUrl.searchParams.set("origin", getEmbedOrigin());
  embedUrl.searchParams.set("widget_referrer", getEmbedReferrer());
  return embedUrl.toString();
}

function loadYouTubeApi() {
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }

  if (youtubeApiReadyPromise) {
    return youtubeApiReadyPromise;
  }

  youtubeApiReadyPromise = new Promise((resolve, reject) => {
    const previousCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previousCallback?.();
      resolve(window.YT);
    };

    const script = document.createElement("script");
    script.id = "youtube-iframe-api";
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => reject(new Error("YouTube API nu s-a încărcat."));
    document.head.appendChild(script);
  });

  return youtubeApiReadyPromise;
}

function initYouTubePlayers() {
  const containers = [...document.querySelectorAll(".youtube-frame:not([data-player-ready])")];
  if (!containers.length) {
    return;
  }

  loadYouTubeApi()
    .then(() => {
      containers.forEach((container) => {
        const videoId = container.dataset.youtubeId;
        const shell = container.closest(".youtube-player-shell");
        container.dataset.playerReady = "true";
        const player = new YT.Player(container.id, {
          host: "https://www.youtube.com",
          videoId,
          playerVars: {
            enablejsapi: 1,
            origin: getEmbedOrigin(),
            widget_referrer: getEmbedReferrer(),
            rel: 0,
            playsinline: 1,
            modestbranding: 1
          },
          events: {
            onReady: () => {
              if (container.closest(".story-slide.active")) {
                playYouTubeFrame(container);
              }
            },
            onStateChange: (event) => {
              if (event.data !== YT.PlayerState.ENDED) {
                return;
              }

              const story = container.closest(".waypoint-story");
              const waypoint = story ? state.waypoints.find((item) => item.id === story.dataset.waypointId) : null;
              if (story && waypoint) {
                advanceStorySlide(story, waypoint, 1);
              }
            },
            onError: (event) => showYouTubeFallback(shell, event.data)
          }
        });
        youtubePlayers.push({ elementId: container.id, player });
      });
    })
    .catch(() => {
      containers.forEach((container) => showYouTubeFallback(container.closest(".youtube-player-shell")));
    });
}

function showYouTubeFallback(shell, errorCode) {
  if (!shell) {
    return;
  }

  shell.classList.add("has-youtube-error");
  const fallback = shell.querySelector("[data-youtube-fallback]");
  const message = shell.querySelector("[data-youtube-error-code]");
  if (message && errorCode) {
    message.textContent = `YouTube a blocat playerul integrat. Cod eroare: ${errorCode}.`;
  }
  fallback?.removeAttribute("hidden");
}

function destroyYouTubePlayers() {
  while (youtubePlayers.length) {
    const { player } = youtubePlayers.pop();
    try {
      player.destroy?.();
    } catch (error) {
      // Playerul poate fi deja eliminat odată cu popupul Leaflet.
    }
  }
}

function getEmbedOrigin() {
  if (window.location.origin && window.location.origin !== "null") {
    return window.location.origin;
  }

  return "http://127.0.0.1:4173";
}

function getEmbedReferrer() {
  if (window.location.href && !window.location.href.startsWith("file:")) {
    return window.location.href;
  }

  return getEmbedOrigin();
}

function handleDelegatedInput() {}

function initTheme() {
  let savedTheme = "light";
  try {
    savedTheme = localStorage.getItem("web-route-theme") || "light";
  } catch {
    savedTheme = "light";
  }

  setTheme(savedTheme === "dark" ? "dark" : "light", { persist: false });
}

function setTheme(theme, options = {}) {
  currentTheme = theme === "dark" ? "dark" : "light";
  document.body.dataset.theme = currentTheme;
  const isDark = currentTheme === "dark";
  els.themeToggleBtn.innerHTML = `<i class="fa-solid fa-${isDark ? "sun" : "moon"}"></i>`;
  els.themeToggleBtn.title = isDark ? "Schimbă la tema luminoasă" : "Schimbă la tema întunecată";
  els.themeToggleBtn.setAttribute("aria-label", els.themeToggleBtn.title);
  els.themeToggleBtn.setAttribute("aria-pressed", isDark ? "true" : "false");
  renderElevationChart(lastAnimationProgress);

  if (options.persist) {
    try {
      localStorage.setItem("web-route-theme", currentTheme);
    } catch {
      // Tema rămâne activă în sesiunea curentă chiar dacă browserul blochează localStorage.
    }
  }
}

function getThemeColor(name, fallback) {
  const value = getComputedStyle(document.body).getPropertyValue(name).trim();
  return value || fallback;
}

function setInteractionMode(mode) {
  interactionMode = mode === "player" ? "player" : "editor";
  els.playerModeBtn.classList.toggle("is-active", interactionMode === "player");
  els.editorModeBtn.classList.toggle("is-active", interactionMode === "editor");
  els.playerModeBtn.setAttribute("aria-pressed", interactionMode === "player" ? "true" : "false");
  els.editorModeBtn.setAttribute("aria-pressed", interactionMode === "editor" ? "true" : "false");
  const editingEnabled = interactionMode === "editor";
  els.loadRouteBtn.disabled = !editingEnabled;
  els.exportProjectBtn.disabled = !editingEnabled;
  els.projectTitle.readOnly = !editingEnabled;
  els.projectTitle.classList.toggle("is-readonly", !editingEnabled);
}

function renderAll() {
  els.projectTitle.value = state.metadata.title || "";
  els.averageSpeed.value = state.metadata.averageSpeedKmh || 70;
  els.speedValue.textContent = els.averageSpeed.value;
  els.loadProjectBtn.classList.toggle("has-route", routeCoords.length > 0);
  els.loadProjectBtn.setAttribute("aria-pressed", routeCoords.length > 0 ? "true" : "false");
  setInteractionMode(interactionMode);
  renderStats();
  renderDays();
  renderWaypointList();
  updateElevationControls();
}

function hasElevationData() {
  return routeElevations.some((elevation) => Number.isFinite(elevation));
}

function updateElevationControls() {
  const hasElevation = hasElevationData();
  const showChart = elevationChartVisible && hasElevation;
  const layoutChanged = showChart !== elevationChartLayoutVisible;
  elevationChartLayoutVisible = showChart;
  els.elevationToggleBtn.disabled = !hasElevation;
  els.elevationToggleBtn.classList.toggle("is-active", showChart);
  els.elevationChartPanel.hidden = !showChart;
  document.querySelector(".map-stage")?.classList.toggle("has-elevation-chart", showChart);

  if (!layoutChanged) {
    if (showChart) {
      renderElevationChart(lastAnimationProgress);
    }
    return;
  }

  refreshMapLayout({ fit: true, delays: [0, 220, 420] });
}

function refreshMapLayout(options = {}) {
  const delays = options.delays || [0, 220];
  delays.forEach((delay) => {
    window.setTimeout(() => {
      map.invalidateSize();
      if (options.fit && routeCoords.length) {
        fitActiveRoute();
      }
      if (elevationChartVisible) {
        renderElevationChart(lastAnimationProgress);
      }
    }, delay);
  });
}

function toggleElevationChart() {
  if (!hasElevationData()) {
    return;
  }

  elevationChartVisible = !elevationChartVisible;
  updateElevationControls();
}

function getElevationChartRange() {
  const selectedDay = state.days.find((day) => Number(day.dayNumber) === Number(selectedStatsDayNumber));
  return {
    startIndex: selectedDay ? selectedDay.startIndex : 0,
    endIndex: selectedDay ? selectedDay.endIndex : Math.max(0, routeCoords.length - 1)
  };
}

function renderElevationChart(progress = lastAnimationProgress) {
  if (!elevationChartVisible || !hasElevationData() || !els.elevationCanvas) {
    return;
  }

  const canvas = els.elevationCanvas;
  const panel = els.elevationChartPanel;
  const rect = panel.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return;
  }

  const pixelRatio = window.devicePixelRatio || 1;
  canvas.width = Math.floor(rect.width * pixelRatio);
  canvas.height = Math.floor(rect.height * pixelRatio);
  canvas.style.width = `${rect.width}px`;
  canvas.style.height = `${rect.height}px`;

  const ctx = canvas.getContext("2d");
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);

  const { startIndex, endIndex } = getElevationChartRange();
  const { distances, totalDistance } = buildDistanceLookup(startIndex, endIndex);
  const points = [];
  for (let index = startIndex; index <= endIndex; index += 1) {
    const elevation = routeElevations[index];
    if (Number.isFinite(elevation)) {
      points.push({ index, elevation, distance: distances.get(index) || 0 });
    }
  }

  if (points.length < 2) {
    drawElevationEmpty(ctx, rect.width, rect.height);
    return;
  }

  const padding = { top: 18, right: 70, bottom: 38, left: 90 };
  const chartWidth = Math.max(1, rect.width - padding.left - padding.right);
  const chartHeight = Math.max(1, rect.height - padding.top - padding.bottom);
  const minElevation = Math.min(...points.map((point) => point.elevation));
  const maxElevation = Math.max(...points.map((point) => point.elevation));
  const medianElevation = (minElevation + maxElevation) / 2;
  const elevationSpan = Math.max(1, maxElevation - minElevation);
  const distanceSpan = Math.max(0.001, totalDistance);

  const toX = (distance) => padding.left + (distance / distanceSpan) * chartWidth;
  const toY = (elevation) => padding.top + (1 - (elevation - minElevation) / elevationSpan) * chartHeight;
  const panelColor = getThemeColor("--panel", "#ffffff");
  const mutedColor = getThemeColor("--muted", "#667085");
  const inkColor = getThemeColor("--ink", "#172033");
  const accentColor = getThemeColor("--accent", "#176b87");
  const dangerColor = getThemeColor("--danger", "#c2410c");

  ctx.fillStyle = panelColor;
  ctx.fillRect(0, 0, rect.width, rect.height);
  ctx.strokeStyle = currentTheme === "dark" ? "rgba(237, 244, 251, 0.12)" : "rgba(23, 32, 51, 0.12)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i += 1) {
    const y = padding.top + (chartHeight / 2) * i;
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(rect.width - padding.right, y);
    ctx.stroke();
  }

  ctx.font = "15px Inter, sans-serif";
  ctx.fillStyle = mutedColor;
  for (let tick = 0; tick < 12; tick += 1) {
    const distance = totalDistance * (tick / 11);
    const x = toX(distance);
    ctx.strokeStyle = currentTheme === "dark" ? "rgba(237, 244, 251, 0.08)" : "rgba(23, 32, 51, 0.08)";
    ctx.beginPath();
    ctx.moveTo(x, padding.top);
    ctx.lineTo(x, padding.top + chartHeight);
    ctx.stroke();
    ctx.textAlign = tick === 0 ? "left" : tick === 11 ? "right" : "center";
    ctx.fillText(formatDistanceTick(distance), x, rect.height - 10);
  }

  ctx.fillStyle = mutedColor;
  ctx.font = "16.5px Inter, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(formatMeters(maxElevation), padding.left - 10, padding.top + 6);
  ctx.fillText(formatMeters(medianElevation), padding.left - 10, toY(medianElevation) + 5);
  ctx.fillText(formatMeters(minElevation), padding.left - 8, padding.top + chartHeight);

  ctx.beginPath();
  points.forEach((point, index) => {
    const x = toX(point.distance);
    const y = toY(point.elevation);
    if (index === 0) {
      ctx.moveTo(x, y);
      return;
    }
    ctx.lineTo(x, y);
  });
  ctx.lineTo(toX(points[points.length - 1].distance), padding.top + chartHeight);
  ctx.lineTo(toX(points[0].distance), padding.top + chartHeight);
  ctx.closePath();
  ctx.fillStyle = currentTheme === "dark" ? "rgba(56, 166, 201, 0.24)" : "rgba(23, 107, 135, 0.16)";
  ctx.fill();

  ctx.beginPath();
  points.forEach((point, index) => {
    const x = toX(point.distance);
    const y = toY(point.elevation);
    if (index === 0) {
      ctx.moveTo(x, y);
      return;
    }
    ctx.lineTo(x, y);
  });
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 2;
  ctx.stroke();

  const clampedProgress = Math.min(endIndex, Math.max(startIndex, progress));
  const currentElevation = getElevationAtProgress(clampedProgress);
  if (Number.isFinite(currentElevation)) {
    const x = toX(getDistanceAtProgress(clampedProgress, startIndex, endIndex, distances));
    const y = toY(currentElevation);
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fillStyle = dangerColor;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = inkColor;
    ctx.stroke();
  }
}

function buildDistanceLookup(startIndex, endIndex) {
  const distances = new Map();
  let totalDistance = 0;
  distances.set(startIndex, 0);

  for (let index = startIndex + 1; index <= endIndex; index += 1) {
    totalDistance += haversineKm(routeCoords[index - 1], routeCoords[index]);
    distances.set(index, totalDistance);
  }

  return { distances, totalDistance };
}

function getDistanceAtProgress(progress, startIndex, endIndex, distances) {
  const clamped = Math.min(endIndex, Math.max(startIndex, progress));
  const lowerIndex = Math.floor(clamped);
  const upperIndex = Math.ceil(clamped);
  const lowerDistance = distances.get(lowerIndex) || 0;
  const upperDistance = distances.get(upperIndex) || lowerDistance;
  return lowerDistance + (upperDistance - lowerDistance) * (clamped - lowerIndex);
}

function formatDistanceTick(distance) {
  if (distance >= 100) {
    return formatKm(distance, 0);
  }
  return formatKm(distance, 1);
}

function formatNumber(value, options = {}) {
  const maximumFractionDigits = Number(options.maximumFractionDigits ?? 0);
  const minimumFractionDigits = Number(options.minimumFractionDigits ?? maximumFractionDigits);
  const fixed = Number(value || 0).toFixed(maximumFractionDigits);
  const [integerPart, decimalPart = ""] = fixed.split(".");
  const groupedInteger = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  if (!maximumFractionDigits && !minimumFractionDigits) {
    return groupedInteger;
  }

  const trimmedDecimal = decimalPart
    .replace(/0+$/, "")
    .padEnd(minimumFractionDigits, "0");
  return trimmedDecimal ? `${groupedInteger},${trimmedDecimal}` : groupedInteger;
}

function formatKm(value, fractionDigits = 2) {
  return `${formatNumber(value, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits
  })} km`;
}

function formatMeters(value) {
  return `${formatNumber(Math.round(value), { maximumFractionDigits: 0 })} m`;
}

function drawElevationEmpty(ctx, width, height) {
  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#667085";
  ctx.font = "12px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Nu există suficiente date de altitudine pentru acest segment.", width / 2, height / 2);
}

function getElevationAtProgress(progress) {
  const lowerIndex = Math.floor(progress);
  const upperIndex = Math.ceil(progress);
  const lower = routeElevations[lowerIndex];
  const upper = routeElevations[upperIndex];
  if (Number.isFinite(lower) && Number.isFinite(upper)) {
    const ratio = progress - lowerIndex;
    return lower + (upper - lower) * ratio;
  }
  if (Number.isFinite(lower)) {
    return lower;
  }
  if (Number.isFinite(upper)) {
    return upper;
  }
  return null;
}

function renderStats() {
  const selectedDay = state.days.find((day) => Number(day.dayNumber) === Number(selectedStatsDayNumber));
  const total = selectedDay
    ? calculateRouteDistance(selectedDay.startIndex, selectedDay.endIndex)
    : state.metadata.totalDistanceKm || 0;
  const speed = Number(state.metadata.averageSpeedKmh || 70);
  els.statsTitle.textContent = selectedDay ? `Statistici - ziua ${selectedDay.dayNumber}` : "Statistici - rută";
  els.speedValue.textContent = speed;
  els.totalDistance.textContent = formatKm(total, 2);
  els.estimatedTime.textContent = formatHours(total / speed);
}

function renderDays() {
  if (!state.days.length) {
    els.daysList.className = "day-list empty-list";
    els.daysList.textContent = "Nu există traseu încă.";
    return;
  }

  els.daysList.className = "day-list";
  els.daysList.innerHTML = state.days
    .map((day) => {
      const distance = calculateRouteDistance(day.startIndex, day.endIndex);
      const time = formatHours(distance / Number(state.metadata.averageSpeedKmh || 70));
      return `
        <button class="day-card" type="button" data-day-card="${day.dayNumber}">
            <span class="color-dot" style="background:${day.color}"></span>
          <div>
            <strong>${escapeHtml(day.label)}</strong>
            <small>${formatKm(distance, 2)} · ${time} · puncte ${day.startIndex}-${day.endIndex}</small>
          </div>
        </button>
      `;
    })
    .join("");

  els.daysList.querySelectorAll("[data-day-card]").forEach((button) => {
    button.classList.toggle("is-route-active", Number(button.dataset.dayCard) === activeDayNumber);
    button.addEventListener("click", () => {
      if (interactionMode === "player") {
        playDayByNumber(button.dataset.dayCard);
        return;
      }

      openDayEditor(button.dataset.dayCard);
    });
  });
}

function playDayByNumber(dayNumber) {
  const day = state.days.find((item) => Number(item.dayNumber) === Number(dayNumber));
  if (!day) {
    return;
  }

  clearWaypointPopupTimer();
  clearStorySlideshow();
  map.closePopup();
  pausedForWaypoint = false;
  pausedWaypointIds = new Set();
  approachedWaypointIds = new Set();
  playbackEndIndex = day.endIndex;
  selectedStatsDayNumber = day.dayNumber;
  animator.pause();
  animator.jumpTo(day.startIndex);
  activeDayNumber = day.dayNumber;
  activeWaypointId = null;
  renderStats();
  renderElevationChart(day.startIndex);
  updateActiveRouteCards(day.startIndex);
  map.flyToBounds(L.latLngBounds(routeCoords.slice(day.startIndex, day.endIndex + 1)), {
    padding: [60, 60],
    duration: 1.8
  });
  window.setTimeout(() => animator.play(), 900);
}

function renderWaypointList() {
  sortWaypoints();
  const savedWaypoints = state.waypoints.filter((waypoint) => !waypoint.isDraft);
  els.waypointCount.textContent = savedWaypoints.length;
  if (!savedWaypoints.length) {
    els.waypointsList.className = "waypoint-list empty-list";
    els.waypointsList.textContent = "Adaugă puncte prin click pe hartă.";
    return;
  }

  els.waypointsList.className = "waypoint-list";
  els.waypointsList.innerHTML = savedWaypoints
    .map((waypoint) => `
      <button class="waypoint-card" type="button" data-waypoint-card="${waypoint.id}">
        <strong>${escapeHtml(waypoint.title || "Punct de interes")}</strong>
        <small>Index ${waypoint.routeIndex} · ${waypoint.photos.length} fotografii · ${(waypoint.videos || []).length} clipuri video</small>
      </button>
    `)
    .join("");

  els.waypointsList.querySelectorAll("[data-waypoint-card]").forEach((button) => {
    button.classList.toggle("is-route-active", button.dataset.waypointCard === activeWaypointId);
    button.addEventListener("click", () => {
      const waypoint = state.waypoints.find((item) => item.id === button.dataset.waypointCard);
      if (waypoint) {
        if (interactionMode === "player") {
          openWaypointStoryPopup(waypoint.id);
          return;
        }

        map.setView(waypoint.coordinates, Math.max(map.getZoom(), 14), { animate: true });
        openWaypointPopup(waypoint.id);
      }
    });
  });
}

function updateAnimationProgress(progress, length) {
  lastAnimationProgress = progress;
  const percent = length > 1 ? (progress / (length - 1)) * 100 : 0;
  els.animationProgress.style.width = `${Math.min(100, percent)}%`;
  renderElevationChart(progress);
  updateActiveRouteCards(progress);
  updateWaypointApproach(progress);
  stopAtSelectedDayEnd(progress);
}

function stopAtSelectedDayEnd(progress) {
  if (playbackEndIndex === null || progress < playbackEndIndex) {
    return;
  }

  clearWaypointPopupTimer();
  const endIndex = playbackEndIndex;
  playbackEndIndex = null;
  animator.pause();
  animator.jumpTo(endIndex);
  setPlaybackState("paused");
}

function handleAnimationIndex(index, previousIndex = index, previousProgress = previousIndex, currentProgress = index) {
  const fromIndex = Math.floor(Math.min(previousProgress, currentProgress));
  const toIndex = Math.ceil(Math.max(previousProgress, currentProgress));
  const waypoint = state.waypoints
    .filter((item) => !item.isDraft)
    .filter((item) => !pausedWaypointIds.has(item.id))
    .filter((item) => item.routeIndex >= fromIndex && item.routeIndex <= toIndex)
    .sort((a, b) => a.routeIndex - b.routeIndex)[0];
  if (!waypoint) {
    return true;
  }

  pausedWaypointIds.add(waypoint.id);
  pausedForWaypoint = true;
  animator.jumpTo(waypoint.routeIndex);
  setPlaybackState("paused");
  clearWaypointPopupTimer();
  map.flyTo(waypoint.coordinates, Math.max(map.getZoom(), 15), {
    animate: true,
    duration: 1.8
  });
  waypointPopupTimer = window.setTimeout(() => {
    openWaypointStoryPopup(waypoint.id);
    waypointPopupTimer = null;
  }, 3000);
  return false;
}

function calculateRouteDistance(startIndex, endIndex) {
  if (!routeCoords.length) {
    return 0;
  }

  let distance = 0;
  for (let index = Math.max(1, startIndex + 1); index <= endIndex; index += 1) {
    distance += haversineKm(routeCoords[index - 1], routeCoords[index]);
  }
  return distance;
}

function haversineKm(a, b) {
  const earthRadiusKm = 6371;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * earthRadiusKm * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function toRad(degrees) {
  return (degrees * Math.PI) / 180;
}

function formatHours(hours) {
  if (!Number.isFinite(hours) || hours <= 0) {
    return "0 h";
  }
  const wholeHours = Math.floor(hours);
  const minutes = Math.round((hours - wholeHours) * 60);
  return `${wholeHours} h ${minutes} min`;
}

async function handleProjectFile(event) {
  const file = event.target.files[0];
  if (!file) {
    return;
  }

  const project = JSON.parse(await file.text());
  importProject(project);
  event.target.value = "";
}

function importProject(project) {
  state.version = project.version || "1.0";
  state.metadata = {
    title: project.metadata?.title || "Numele Traseului",
    totalDistanceKm: Number(project.metadata?.totalDistanceKm || 0),
    averageSpeedKmh: Number(project.metadata?.averageSpeedKmh || 70)
  };
  state.rawGeoJSON = project.rawGeoJSON || null;
  const routeData = state.rawGeoJSON ? extractGeoJSONRouteData(state.rawGeoJSON) : { coords: [], elevations: [] };
  routeCoords = routeData.coords;
  routeElevations = routeData.elevations;
  state.days = project.days || [];
  state.waypoints = (project.waypoints || []).map((waypoint) => ({
    ...waypoint,
    coordinates: waypoint.coordinates || routeCoords[waypoint.routeIndex] || [0, 0],
    photos: waypoint.photos || [],
    videos: waypoint.videos || []
  }));
  sortWaypoints();
  state.metadata.totalDistanceKm = calculateRouteDistance(0, routeCoords.length - 1);
  pausedWaypointIds = new Set();
  approachedWaypointIds = new Set();
  playbackEndIndex = null;
  activeDayNumber = null;
  activeWaypointId = null;
  selectedStatsDayNumber = null;
  elevationChartVisible = false;
  lastAnimationProgress = 0;
  clearWaypointPopupTimer();
  animator.setRoute(routeCoords);
  animator.jumpTo(0);
  drawRoute();
  fitRoute();
  renderAll();
  updateElevationControls();
}

function exportProject() {
  if (!routeCoords.length) {
    alert("Nu există un proiect de exportat.");
    return;
  }

  state.metadata.totalDistanceKm = calculateRouteDistance(0, routeCoords.length - 1);
  const cleanProject = {
    version: "1.0",
    metadata: state.metadata,
    rawGeoJSON: state.rawGeoJSON,
    days: state.days,
    waypoints: state.waypoints
      .filter((waypoint) => !waypoint.isDraft)
      .map(({ marker, photoIndex, mediaIndex, isDraft, ...waypoint }) => waypoint)
  };
  const blob = new Blob([JSON.stringify(cleanProject, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${slugify(state.metadata.title)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

async function showReadme() {
  try {
    const response = await fetch("readme.md");
    if (!response.ok) {
      throw new Error("Documentația nu a fost găsită.");
    }
    const markdown = await response.text();
    els.readmeContent.innerHTML = markdownToHtml(markdown);
    els.readmeDialog.showModal();
  } catch (error) {
    els.readmeContent.innerHTML = markdownToHtml(fallbackReadmeMarkdown());
    els.readmeDialog.showModal();
  }
}

function fallbackReadmeMarkdown() {
  return `# Web Route PLAYER & BUILDER

Web Route PLAYER & BUILDER este o aplicație web statică pentru încărcarea, segmentarea și prezentarea unui traseu GPX sau KML pe o hartă Leaflet.

## Utilizare rapidă

- Încarcă un fișier GPX/KML.
- Dă click pe traseu pentru a termina ziua curentă sau pentru a adăuga un punct de interes.
- Editează waypoint-urile din popup: titlu, descriere, URL-uri de imagini și clipuri YouTube.
- Pornește animația; la waypoint-uri, animația se oprește automat.
- Exportă proiectul în JSON și importă-l ulterior cu butonul Încarcă Rută.

## Fișiere

- \`index.html\`: structura aplicației.
- \`styles.css\`: interfața vizuală.
- \`app.js\`: harta, importul, exportul, zilele și waypoint-urile.
- \`animation.js\`: motorul de animație.
- \`readme.md\`: documentația completă.

Pentru documentația completă, deschide fișierul \`readme.md\` din folderul aplicației.`;
}

function markdownToHtml(markdown) {
  const escaped = escapeHtml(markdown);
  return escaped
    .replace(/^### (.*)$/gm, "<h3>$1</h3>")
    .replace(/^## (.*)$/gm, "<h2>$1</h2>")
    .replace(/^# (.*)$/gm, "<h1>$1</h1>")
    .replace(/```([\s\S]*?)```/g, "<pre><code>$1</code></pre>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/^\- (.*)$/gm, "<p>• $1</p>")
    .replace(/\n{2,}/g, "</p><p>")
    .replace(/^/, "<p>")
    .replace(/$/, "</p>");
}

function fitRoute(options = {}) {
  if (!routeCoords.length) {
    return;
  }
  fitRouteRange(0, routeCoords.length - 1, options);
}

function fitActiveRoute(options = {}) {
  if (!routeCoords.length) {
    return;
  }

  const selectedDay = state.days.find((day) => Number(day.dayNumber) === Number(selectedStatsDayNumber));
  if (selectedDay) {
    fitRouteRange(selectedDay.startIndex, selectedDay.endIndex, options);
    return;
  }

  fitRoute(options);
}

function fitRouteRange(startIndex, endIndex, options = {}) {
  const start = Math.max(0, Number(startIndex) || 0);
  const end = Math.min(routeCoords.length - 1, Number(endIndex) || routeCoords.length - 1);
  const segment = routeCoords.slice(start, end + 1);
  if (!segment.length) {
    return;
  }

  const bounds = L.latLngBounds(segment);
  if (options.animate) {
    map.flyToBounds(bounds, {
      padding: [35, 35],
      duration: options.duration || 2
    });
    return;
  }

  map.fitBounds(bounds, { padding: [35, 35] });
}

function slugify(value) {
  return (value || "traseu")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeAttribute(value) {
  return escapeHtml(value);
}
