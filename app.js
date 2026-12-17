(() => {
  const OWNER_PASSWORD = 'lightmyway';
  const STORAGE_KEY = 'hospinav_custom_config_v1';

  const appRoot = document.getElementById('app');
  const welcomeView = document.getElementById('welcome-view');
  const mapView = document.getElementById('map-view');
  const pathView = document.getElementById('path-view');

  const btnGetStarted = document.getElementById('btn-get-started');
  const btnWalkPath = document.getElementById('btn-walk-path');
  const btnExpandMap = document.getElementById('btn-expand-map');

  const corridorMapCard = document.getElementById('corridor-map-card');
  const mapWorkspace = document.querySelector('.map-workspace');
  const minimapSlot = document.getElementById('minimap-slot');
  const mapStage = document.getElementById('map-stage');
  const sceneNodesLayer = document.getElementById('scene-nodes-layer');
  const mapLabelsLayer = document.getElementById('map-labels-layer');
  const userMarker = document.getElementById('user-marker');
  const routePathGlow = document.getElementById('route-path-glow');
  const routePathLine = document.getElementById('route-path-line');
  const mapNotice = document.getElementById('map-notice');
  const mapEditHint = document.getElementById('map-edit-hint');

  const destSelectMap = document.getElementById('dest-select-map');
  const destSelectPath = document.getElementById('dest-select-path');
  const pathCue = document.getElementById('path-cue');

  const btnCustomizeMap = document.getElementById('btn-customize-map');
  const btnCustomizePath = document.getElementById('btn-customize-path');
  const customToolbarMap = document.getElementById('custom-toolbar-map');
  const customToolbarPath = document.getElementById('custom-toolbar-path');
  const btnExportMap = document.getElementById('btn-export-map');
  const btnExportPath = document.getElementById('btn-export-path');
  const btnImportMap = document.getElementById('btn-import-map');
  const btnImportPath = document.getElementById('btn-import-path');
  const btnExitCustomMap = document.getElementById('btn-exit-custom-map');
  const btnExitCustomPath = document.getElementById('btn-exit-custom-path');
  const importFileInput = document.getElementById('import-file-input');

  const passwordModal = document.getElementById('password-modal');
  const passwordForm = document.getElementById('password-form');
  const passwordInput = document.getElementById('password-input');
  const passwordError = document.getElementById('password-error');
  const btnCancelPwd = document.getElementById('btn-cancel-pwd');

  const labelModal = document.getElementById('label-modal');
  const labelForm = document.getElementById('label-form');
  const labelModalTitle = document.getElementById('label-modal-title');
  const labelInput = document.getElementById('label-input');
  const btnCancelLabel = document.getElementById('btn-cancel-label');

  const panoramaEl = document.getElementById('panorama');
  const spotLabel = document.getElementById('spot-label');
  const btnPrev = document.getElementById('btn-prev');
  const btnNext = document.getElementById('btn-next');
  const switcherToggle = document.getElementById('switcher-toggle');
  const spotSwitcher = document.getElementById('spot-switcher');

  const coordPanel = document.getElementById('coord-panel');
  const coordOutput = document.getElementById('coord-output');
  const copyCoordsBtn = document.getElementById('copy-coords');

  const arrivedToast = document.getElementById('arrived-toast');
  const arrivedDetail = document.getElementById('arrived-detail');
  const btnChooseNewDest = document.getElementById('btn-choose-new-dest');
  const btnDismissArrived = document.getElementById('btn-dismiss-arrived');
  const errorBanner = document.getElementById('error-banner');

  let baseTourConfig = null;
  let viewer = null;
  let sceneIds = [];
  let currentSceneId = '1';
  let currentMode = 'welcome'; // 'welcome' | 'map' | 'path'
  let isCustomizing = false;
  let selectedDestination = '';
  let arrivedDismissedForKey = '';

  let customData = {
    version: 1,
    mapLabels: [],
    panoLabels: []
  };

  let pendingLabelAction = null;
  let dragState = null;
  let suppressNextMapClick = false;
  let pointerDownPano = null;
  let lastPickedCoords = null;
  let coordDebugMode = false;

  function normalizeText(value) {
    return String(value || '').trim().toLowerCase();
  }

  function uid(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function showError(message) {
    errorBanner.textContent = message;
    errorBanner.hidden = false;
  }

  // Corridor mapping: Scene 1 at bottom (50%, 90%) -> Scene 9 at top (50%, 10%)
  function sceneToMapPoint(sceneId) {
    const num = Math.min(9, Math.max(1, Number(sceneId) || 1));
    return { xPct: 50, yPct: 100 - num * 10 };
  }

  function yPctToNearestSceneId(yPct) {
    const num = Math.min(9, Math.max(1, Math.round((100 - yPct) / 10)));
    return String(num);
  }

  function loadStoredConfig(tourJson) {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.mapLabels) && Array.isArray(parsed.panoLabels)) {
          customData = {
            version: 1,
            mapLabels: parsed.mapLabels,
            panoLabels: parsed.panoLabels
          };
          return;
        }
      }
    } catch {
      // Ignore malformed localStorage and fall back cleanly
    }

    if (tourJson && tourJson.customConfig) {
      customData = {
        version: 1,
        mapLabels: Array.isArray(tourJson.customConfig.mapLabels) ? tourJson.customConfig.mapLabels : [],
        panoLabels: Array.isArray(tourJson.customConfig.panoLabels) ? tourJson.customConfig.panoLabels : []
      };
    }
  }

  function persistConfig() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(customData));
    } catch {
      // Ignore storage quota issues
    }
  }

  function findMapLabelByKeyword(keyword) {
    const target = normalizeText(keyword);
    if (!target) return null;
    return customData.mapLabels.find((l) => normalizeText(l.text) === target) || null;
  }

  function findPanoLabelByKeyword(keyword) {
    const target = normalizeText(keyword);
    if (!target) return null;
    return customData.panoLabels.find((l) => normalizeText(l.text) === target) || null;
  }

  function getEntrySceneId() {
    const entryMap = findMapLabelByKeyword('entry');
    if (entryMap) return yPctToNearestSceneId(entryMap.yPct);
    const entryPano = findPanoLabelByKeyword('entry');
    if (entryPano && sceneIds.includes(String(entryPano.sceneId))) {
      return String(entryPano.sceneId);
    }
    return sceneIds[0] || '1';
  }

  function getDestinationTargetInfo(dest) {
    if (!dest) return null;
    const mapMatch = findMapLabelByKeyword(dest);
    const panoMatch = findPanoLabelByKeyword(dest);
    if (!mapMatch && !panoMatch) {
      return { found: false, dest };
    }

    const endPoint = mapMatch
      ? { xPct: mapMatch.xPct, yPct: mapMatch.yPct }
      : sceneToMapPoint(panoMatch.sceneId);

    const targetSceneId = panoMatch && sceneIds.includes(String(panoMatch.sceneId))
      ? String(panoMatch.sceneId)
      : yPctToNearestSceneId(endPoint.yPct);

    return {
      found: true,
      dest,
      mapMatch,
      panoMatch,
      endPoint,
      targetSceneId
    };
  }

  function renderSceneNodes() {
    sceneNodesLayer.innerHTML = '';
    sceneIds.forEach((id) => {
      const pt = sceneToMapPoint(id);
      const node = document.createElement('div');
      node.className = 'scene-node';
      if (currentMode === 'path' && id === currentSceneId) {
        node.classList.add('is-current');
      }
      node.style.left = `${pt.xPct}%`;
      node.style.top = `${pt.yPct}%`;
      node.textContent = id;
      sceneNodesLayer.appendChild(node);
    });
  }

  function renderRouteAndNotices() {
    const destInfo = getDestinationTargetInfo(selectedDestination);

    if (!selectedDestination) {
      routePathGlow.hidden = true;
      routePathLine.hidden = true;
      mapNotice.hidden = true;
      pathCue.hidden = true;
      return;
    }

    if (!destInfo || !destInfo.found) {
      routePathGlow.hidden = true;
      routePathLine.hidden = true;
      mapNotice.textContent = 'Destination label not placed yet — owner can add it in Customize mode.';
      mapNotice.hidden = false;
      pathCue.textContent = `"${selectedDestination}" label not placed yet.`;
      pathCue.hidden = false;
      return;
    }

    mapNotice.hidden = true;

    const entryMap = findMapLabelByKeyword('entry');
    const startPt = entryMap
      ? { xPct: entryMap.xPct, yPct: entryMap.yPct }
      : sceneToMapPoint(getEntrySceneId());
    const endPt = destInfo.endPoint;

    const d = `M ${startPt.xPct} ${startPt.yPct} L 50 ${startPt.yPct} L 50 ${endPt.yPct} L ${endPt.xPct} ${endPt.yPct}`;
    routePathGlow.setAttribute('d', d);
    routePathLine.setAttribute('d', d);
    routePathGlow.hidden = false;
    routePathLine.hidden = false;

    if (currentMode === 'path') {
      const curNum = Number(currentSceneId);
      const targetNum = Number(destInfo.targetSceneId);
      if (curNum === targetNum) {
        pathCue.textContent = `Arrived at ${destInfo.dest} (Spot ${targetNum})`;
      } else if (curNum < targetNum) {
        pathCue.textContent = `To ${destInfo.dest}: Move Forward (Spot ${curNum} → ${targetNum})`;
      } else {
        pathCue.textContent = `To ${destInfo.dest}: Move Backward (Spot ${curNum} → ${targetNum})`;
      }
      pathCue.hidden = false;
    }
  }

  function renderMapLabels() {
    mapLabelsLayer.innerHTML = '';
    const destNorm = normalizeText(selectedDestination);

    customData.mapLabels.forEach((label) => {
      const norm = normalizeText(label.text);
      const el = document.createElement('div');
      el.className = 'map-text-box';
      if (norm === 'entry') el.classList.add('is-entry');
      if (norm === 'end') el.classList.add('is-end');
      if (destNorm && norm === destNorm) el.classList.add('is-destination');

      el.style.left = `${label.xPct}%`;
      el.style.top = `${label.yPct}%`;
      el.dataset.labelId = label.id;

      const textSpan = document.createElement('span');
      textSpan.textContent = label.text;
      el.appendChild(textSpan);

      if (norm === 'entry') {
        const tag = document.createElement('span');
        tag.className = 'label-tag label-tag-entry';
        tag.textContent = 'START';
        el.appendChild(tag);
      } else if (norm === 'end') {
        const tag = document.createElement('span');
        tag.className = 'label-tag label-tag-end';
        tag.textContent = 'END';
        el.appendChild(tag);
      }

      const actions = document.createElement('span');
      actions.className = 'label-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'label-act-btn';
      editBtn.title = 'Edit text';
      editBtn.textContent = '✎';
      editBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!isCustomizing) return;
        openLabelModal({
          title: 'Edit Map Label',
          initialText: label.text,
          onSave: (newText) => {
            label.text = newText;
            persistConfig();
            refreshAllViews();
          }
        });
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'label-act-btn label-act-del';
      delBtn.title = 'Delete label';
      delBtn.textContent = '×';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!isCustomizing) return;
        customData.mapLabels = customData.mapLabels.filter((item) => item.id !== label.id);
        persistConfig();
        refreshAllViews();
      });

      actions.appendChild(editBtn);
      actions.appendChild(delBtn);
      el.appendChild(actions);

      // Drag to reposition in Customize mode
      el.addEventListener('pointerdown', (e) => {
        if (!isCustomizing || e.target.closest('.label-act-btn')) return;
        e.stopPropagation();
        const rect = mapStage.getBoundingClientRect();
        dragState = {
          label,
          el,
          rect,
          startX: e.clientX,
          startY: e.clientY,
          moved: false
        };
      });

      el.addEventListener('dblclick', (e) => {
        if (!isCustomizing) return;
        e.stopPropagation();
        editBtn.click();
      });

      mapLabelsLayer.appendChild(el);
    });
  }

  function updateUserMarker() {
    if (currentMode === 'path') {
      const pt = sceneToMapPoint(currentSceneId);
      userMarker.style.left = `${pt.xPct}%`;
      userMarker.style.top = `${pt.yPct}%`;
      userMarker.hidden = false;
    } else {
      const entryMap = findMapLabelByKeyword('entry');
      if (entryMap) {
        userMarker.style.left = `${entryMap.xPct}%`;
        userMarker.style.top = `${entryMap.yPct}%`;
        userMarker.hidden = false;
      } else {
        userMarker.hidden = true;
      }
    }
  }

  function checkDestinationReached() {
    if (currentMode !== 'path' || !selectedDestination) {
      arrivedToast.hidden = true;
      return;
    }
    const info = getDestinationTargetInfo(selectedDestination);
    if (!info || !info.found || currentSceneId !== info.targetSceneId) {
      arrivedToast.hidden = true;
      return;
    }

    const key = `${selectedDestination}::${currentSceneId}`;
    if (arrivedDismissedForKey === key) return;

    arrivedDetail.textContent = `${info.dest} (Spot ${currentSceneId})`;
    arrivedToast.hidden = false;
  }

  function refreshAllViews() {
    renderSceneNodes();
    renderMapLabels();
    renderRouteAndNotices();
    updateUserMarker();
    refreshPanoLabelStyles();
    checkDestinationReached();
  }

  // Create custom DOM element for Pannellum 360° text box hotspot
  function createPanoLabelElement(hotSpotDiv, labelData) {
    hotSpotDiv.classList.add('pano-label-hotspot');
    const pill = document.createElement('div');
    pill.className = 'pano-label-pill';
    pill.dataset.panoLabelId = labelData.id;

    const textSpan = document.createElement('span');
    textSpan.className = 'pano-label-text';
    textSpan.textContent = labelData.text;
    pill.appendChild(textSpan);

    const actions = document.createElement('span');
    actions.className = 'label-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'label-act-btn';
    editBtn.title = 'Edit 360° label';
    editBtn.textContent = '✎';
    editBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!isCustomizing) return;
      const target = customData.panoLabels.find((p) => p.id === labelData.id);
      if (!target) return;
      openLabelModal({
        title: 'Edit 360° Label',
        initialText: target.text,
        onSave: (newText) => {
          target.text = newText;
          textSpan.textContent = newText;
          persistConfig();
          refreshAllViews();
        }
      });
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'label-act-btn label-act-del';
    delBtn.title = 'Delete 360° label';
    delBtn.textContent = '×';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!isCustomizing) return;
      customData.panoLabels = customData.panoLabels.filter((p) => p.id !== labelData.id);
      persistConfig();
      if (viewer) {
        viewer.removeHotSpot(`custom_${labelData.id}`, labelData.sceneId);
      }
      refreshAllViews();
    });

    actions.appendChild(editBtn);
    actions.appendChild(delBtn);
    pill.appendChild(actions);

    applyPanoPillBadgeClasses(pill, labelData.text);
    hotSpotDiv.appendChild(pill);
  }

  function applyPanoPillBadgeClasses(pill, text) {
    const norm = normalizeText(text);
    const destNorm = normalizeText(selectedDestination);
    pill.classList.toggle('is-entry', norm === 'entry');
    pill.classList.toggle('is-end', norm === 'end');
    pill.classList.toggle('is-destination', Boolean(destNorm && norm === destNorm));
  }

  function refreshPanoLabelStyles() {
    document.querySelectorAll('.pano-label-pill').forEach((pill) => {
      const id = pill.dataset.panoLabelId;
      const item = customData.panoLabels.find((p) => p.id === id);
      if (item) {
        const span = pill.querySelector('.pano-label-text');
        if (span) span.textContent = item.text;
        applyPanoPillBadgeClasses(pill, item.text);
      }
    });
  }

  function buildPanoHotSpotSpec(label) {
    return {
      id: `custom_${label.id}`,
      pitch: label.pitch,
      yaw: label.yaw,
      type: 'info',
      createTooltipFunc: createPanoLabelElement,
      createTooltipArgs: label
    };
  }

  function syncAllPanoHotSpotsToViewer() {
    if (!viewer) return;
    // Remove all existing custom_* hotspots then re-add from customData
    sceneIds.forEach((sid) => {
      const sceneCfg = viewer.getConfig().scenes[sid];
      if (!sceneCfg || !Array.isArray(sceneCfg.hotSpots)) return;
      const customIds = sceneCfg.hotSpots
        .filter((hs) => typeof hs.id === 'string' && hs.id.startsWith('custom_'))
        .map((hs) => hs.id);
      customIds.forEach((hid) => viewer.removeHotSpot(hid, sid));
    });
    customData.panoLabels.forEach((label) => {
      if (sceneIds.includes(String(label.sceneId))) {
        viewer.addHotSpot(buildPanoHotSpotSpec(label), String(label.sceneId));
      }
    });
  }

  // Customization Lock / Unlock
  function setCustomizationMode(enabled) {
    isCustomizing = enabled;
    appRoot.classList.toggle('is-customizing', enabled);

    btnCustomizeMap.hidden = enabled;
    btnCustomizePath.hidden = enabled;
    customToolbarMap.hidden = !enabled;
    customToolbarPath.hidden = !enabled;
    mapEditHint.hidden = !enabled;
  }

  function openPasswordModal() {
    passwordInput.value = '';
    passwordError.hidden = true;
    passwordModal.hidden = false;
    setTimeout(() => passwordInput.focus(), 20);
  }

  function openLabelModal({ title, initialText, onSave }) {
    labelModalTitle.textContent = title;
    labelInput.value = initialText || '';
    pendingLabelAction = onSave;
    labelModal.hidden = false;
    setTimeout(() => labelInput.focus(), 20);
  }

  function exportConfig() {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      mapLabels: customData.mapLabels,
      panoLabels: customData.panoLabels
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hospinav-config.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  function switchToMode(mode) {
    currentMode = mode;
    if (mode === 'welcome') {
      welcomeView.hidden = false;
      mapView.hidden = true;
      pathView.hidden = true;
      return;
    }

    welcomeView.hidden = true;

    if (mode === 'map') {
      pathView.hidden = true;
      mapView.hidden = false;
      if (corridorMapCard.parentElement !== mapWorkspace) {
        mapWorkspace.appendChild(corridorMapCard);
      }
      arrivedToast.hidden = true;
      refreshAllViews();
      return;
    }

    if (mode === 'path') {
      mapView.hidden = true;
      pathView.hidden = false;
      if (corridorMapCard.parentElement !== minimapSlot) {
        minimapSlot.appendChild(corridorMapCard);
      }

      const startScene = getEntrySceneId();
      if (!viewer) {
        initPannellumViewer(startScene);
      } else {
        viewer.loadScene(startScene);
      }
      requestAnimationFrame(() => {
        if (viewer) viewer.resize();
      });
      updateHud(startScene);
      refreshAllViews();
    }
  }

  function updateHud(sceneId) {
    currentSceneId = String(sceneId);
    const index = sceneIds.indexOf(currentSceneId);
    const displayNum = index >= 0 ? index + 1 : currentSceneId;

    spotLabel.textContent = `Spot ${displayNum} of ${sceneIds.length}`;
    btnPrev.disabled = index <= 0;
    btnNext.disabled = index < 0 || index >= sceneIds.length - 1;

    spotSwitcher.querySelectorAll('.spot-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.sceneId === currentSceneId);
    });
  }

  function buildSpotSwitcher(scenes) {
    sceneIds = Object.keys(scenes).sort((a, b) => Number(a) - Number(b));
    spotSwitcher.innerHTML = '';

    sceneIds.forEach((id) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'spot-btn';
      btn.dataset.sceneId = id;
      btn.textContent = id;
      btn.title = scenes[id].title || `Spot ${id}`;
      btn.addEventListener('click', () => {
        if (viewer && id !== currentSceneId) {
          viewer.loadScene(id);
        }
        if (window.innerWidth <= 640) {
          toggleSwitcher(false);
        }
      });
      spotSwitcher.appendChild(btn);
    });
  }

  function toggleSwitcher(forceOpen) {
    const isOpen = typeof forceOpen === 'boolean' ? forceOpen : spotSwitcher.hidden;
    spotSwitcher.hidden = !isOpen;
    switcherToggle.setAttribute('aria-expanded', String(isOpen));
  }

  function stepScene(delta) {
    if (!viewer) return;
    const index = sceneIds.indexOf(currentSceneId);
    const target = sceneIds[index + delta];
    if (target) viewer.loadScene(target);
  }

  function initPannellumViewer(startScene) {
    const cloned = JSON.parse(JSON.stringify(baseTourConfig));
    cloned.default = cloned.default || {};
    cloned.default.firstScene = startScene;

    customData.panoLabels.forEach((label) => {
      const scene = cloned.scenes[String(label.sceneId)];
      if (scene) {
        scene.hotSpots = scene.hotSpots || [];
        scene.hotSpots.push(buildPanoHotSpotSpec(label));
      }
    });

    viewer = pannellum.viewer('panorama', cloned);
    viewer.on('scenechange', (sid) => {
      updateHud(sid);
      refreshAllViews();
    });
  }

  function bindEvents() {
    btnGetStarted.addEventListener('click', () => switchToMode('map'));
    btnWalkPath.addEventListener('click', () => switchToMode('path'));
    btnExpandMap.addEventListener('click', () => switchToMode('map'));

    // Clicking minimap container (when not customizing) expands back to full 2D map
    corridorMapCard.addEventListener('click', (e) => {
      if (currentMode === 'path' && !isCustomizing && !e.target.closest('button')) {
        switchToMode('map');
      }
    });

    // Destination dropdowns stay synced across both modes
    function handleDestinationChange(value) {
      selectedDestination = value;
      destSelectMap.value = value;
      destSelectPath.value = value;
      arrivedDismissedForKey = '';
      refreshAllViews();
    }

    destSelectMap.addEventListener('change', (e) => handleDestinationChange(e.target.value));
    destSelectPath.addEventListener('change', (e) => handleDestinationChange(e.target.value));

    // Customize & Password Lock
    [btnCustomizeMap, btnCustomizePath].forEach((btn) => {
      btn.addEventListener('click', () => openPasswordModal());
    });

    [btnExitCustomMap, btnExitCustomPath].forEach((btn) => {
      btn.addEventListener('click', () => setCustomizationMode(false));
    });

    btnCancelPwd.addEventListener('click', () => {
      passwordModal.hidden = true;
    });

    passwordForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (passwordInput.value === OWNER_PASSWORD) {
        passwordModal.hidden = true;
        setCustomizationMode(true);
      } else {
        passwordError.hidden = false;
        passwordInput.select();
      }
    });

    // Label Create / Edit Modal
    btnCancelLabel.addEventListener('click', () => {
      pendingLabelAction = null;
      labelModal.hidden = true;
    });

    document.querySelectorAll('.chip-btn').forEach((chip) => {
      chip.addEventListener('click', () => {
        labelInput.value = chip.dataset.chip;
        labelInput.focus();
      });
    });

    labelForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = labelInput.value.trim();
      if (!text || !pendingLabelAction) return;
      const fn = pendingLabelAction;
      pendingLabelAction = null;
      labelModal.hidden = true;
      fn(text);
    });

    // 2D Map: Click to create text box + Drag to move
    mapStage.addEventListener('click', (e) => {
      if (!isCustomizing || currentMode !== 'map') return;
      if (suppressNextMapClick) {
        suppressNextMapClick = false;
        return;
      }
      if (e.target.closest('.map-text-box')) return;

      const rect = mapStage.getBoundingClientRect();
      const xPct = Number((((e.clientX - rect.left) / rect.width) * 100).toFixed(1));
      const yPct = Number((((e.clientY - rect.top) / rect.height) * 100).toFixed(1));

      openLabelModal({
        title: 'Add 2D Map Label',
        initialText: '',
        onSave: (text) => {
          customData.mapLabels.push({
            id: uid('m'),
            xPct: Math.min(94, Math.max(6, xPct)),
            yPct: Math.min(94, Math.max(6, yPct)),
            text
          });
          persistConfig();
          refreshAllViews();
        }
      });
    });

    document.addEventListener('pointermove', (e) => {
      if (!dragState) return;
      const dx = e.clientX - dragState.startX;
      const dy = e.clientY - dragState.startY;
      if (Math.hypot(dx, dy) > 3) dragState.moved = true;

      const xPct = Math.min(95, Math.max(5, ((e.clientX - dragState.rect.left) / dragState.rect.width) * 100));
      const yPct = Math.min(95, Math.max(5, ((e.clientY - dragState.rect.top) / dragState.rect.height) * 100));
      dragState.label.xPct = Number(xPct.toFixed(1));
      dragState.label.yPct = Number(yPct.toFixed(1));
      dragState.el.style.left = `${dragState.label.xPct}%`;
      dragState.el.style.top = `${dragState.label.yPct}%`;
      renderRouteAndNotices();
      updateUserMarker();
    });

    document.addEventListener('pointerup', () => {
      if (!dragState) return;
      if (dragState.moved) {
        suppressNextMapClick = true;
        persistConfig();
        refreshAllViews();
      }
      dragState = null;
    });

    // Export / Import Config
    [btnExportMap, btnExportPath].forEach((btn) => btn.addEventListener('click', exportConfig));
    [btnImportMap, btnImportPath].forEach((btn) => btn.addEventListener('click', () => importFileInput.click()));

    importFileInput.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        if (!Array.isArray(parsed.mapLabels) || !Array.isArray(parsed.panoLabels)) {
          throw new Error('Config JSON must contain mapLabels and panoLabels arrays.');
        }
        customData = {
          version: 1,
          mapLabels: parsed.mapLabels,
          panoLabels: parsed.panoLabels
        };
        persistConfig();
        syncAllPanoHotSpotsToViewer();
        refreshAllViews();
      } catch (err) {
        showError(`Failed to import config: ${err.message}`);
      }
    });

    // 360° Panorama click: Place text box (in Customize mode) & ?edit=true coordinate readout
    panoramaEl.addEventListener('pointerdown', (e) => {
      pointerDownPano = { x: e.clientX, y: e.clientY };
    });

    panoramaEl.addEventListener('pointerup', (e) => {
      if (!viewer || !pointerDownPano) return;
      const dx = e.clientX - pointerDownPano.x;
      const dy = e.clientY - pointerDownPano.y;
      pointerDownPano = null;

      if (Math.hypot(dx, dy) > 6) return;
      if (e.target.closest('.pnlm-hotspot-base, .pnlm-controls-container')) return;

      const coords = viewer.mouseEventToCoords(e);
      if (!Array.isArray(coords) || coords.length < 2) return;

      const pitch = Number(coords[0].toFixed(1));
      const yaw = Number(coords[1].toFixed(1));

      if (coordDebugMode) {
        lastPickedCoords = { pitch, yaw };
        coordOutput.textContent = `Pitch: ${pitch}  |  Yaw: ${yaw}`;
        copyCoordsBtn.disabled = false;
      }

      if (isCustomizing && currentMode === 'path') {
        const targetScene = currentSceneId;
        openLabelModal({
          title: `Add 360° Label (Spot ${targetScene})`,
          initialText: '',
          onSave: (text) => {
            const newLabel = {
              id: uid('p'),
              sceneId: targetScene,
              pitch,
              yaw,
              text
            };
            customData.panoLabels.push(newLabel);
            persistConfig();
            viewer.addHotSpot(buildPanoHotSpotSpec(newLabel), targetScene);
            refreshAllViews();
          }
        });
      }
    });

    copyCoordsBtn.addEventListener('click', async () => {
      if (!lastPickedCoords) return;
      const snippet = `"pitch": ${lastPickedCoords.pitch},\n"yaw": ${lastPickedCoords.yaw}`;
      try {
        await navigator.clipboard.writeText(snippet);
        copyCoordsBtn.textContent = 'Copied!';
        setTimeout(() => { copyCoordsBtn.textContent = 'Copy snippet'; }, 1200);
      } catch {
        coordOutput.textContent = snippet.replace('\n', ' ');
      }
    });

    // Path HUD controls
    btnPrev.addEventListener('click', () => stepScene(-1));
    btnNext.addEventListener('click', () => stepScene(1));
    switcherToggle.addEventListener('click', () => toggleSwitcher());

    document.addEventListener('click', (e) => {
      if (!spotSwitcher.hidden && !e.target.closest('.path-top-left')) {
        toggleSwitcher(false);
      }
    });

    // Destination arrived banner actions
    btnDismissArrived.addEventListener('click', () => {
      arrivedDismissedForKey = `${selectedDestination}::${currentSceneId}`;
      arrivedToast.hidden = true;
    });

    btnChooseNewDest.addEventListener('click', () => {
      arrivedToast.hidden = true;
      destSelectPath.focus();
    });
  }

  async function init() {
    if (typeof pannellum === 'undefined') {
      showError('Pannellum failed to load from cdnjs. Please check your internet connection.');
      return;
    }

    try {
      const response = await fetch('./tour.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      baseTourConfig = await response.json();
    } catch (err) {
      showError(
        `Could not load ./tour.json (${err.message}). If opening locally, serve this folder over HTTP (e.g. python -m http.server).`
      );
      return;
    }

    const params = new URLSearchParams(window.location.search);
    coordDebugMode = params.get('edit') === 'true';
    coordPanel.hidden = !coordDebugMode;
    panoramaEl.classList.toggle('edit-mode', coordDebugMode);

    loadStoredConfig(baseTourConfig);
    buildSpotSwitcher(baseTourConfig.scenes || {});
    bindEvents();
    refreshAllViews();
    switchToMode('welcome');
  }

  init();
})();
