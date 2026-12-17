(() => {
  const spotLabel = document.getElementById('spot-label');
  const btnPrev = document.getElementById('btn-prev');
  const btnNext = document.getElementById('btn-next');
  const switcherToggle = document.getElementById('switcher-toggle');
  const spotSwitcher = document.getElementById('spot-switcher');
  const editToggle = document.getElementById('edit-toggle');
  const coordPanel = document.getElementById('coord-panel');
  const coordOutput = document.getElementById('coord-output');
  const copyCoordsBtn = document.getElementById('copy-coords');
  const panoramaEl = document.getElementById('panorama');
  const errorBanner = document.getElementById('error-banner');

  let viewer = null;
  let sceneIds = [];
  let currentSceneId = null;
  let editMode = false;
  let lastPickedCoords = null;
  let pointerDownPos = null;

  function showError(message) {
    errorBanner.textContent = message;
    errorBanner.hidden = false;
  }

  function setEditMode(enabled) {
    editMode = enabled;
    editToggle.setAttribute('aria-pressed', String(enabled));
    editToggle.classList.toggle('is-active', enabled);
    coordPanel.hidden = !enabled;
    panoramaEl.classList.toggle('edit-mode', enabled);
  }

  function updateHud(sceneId) {
    currentSceneId = String(sceneId);
    const index = sceneIds.indexOf(currentSceneId);
    const displayNum = index >= 0 ? index + 1 : currentSceneId;

    spotLabel.textContent = `Spot ${displayNum} of ${sceneIds.length}`;
    btnPrev.disabled = index <= 0;
    btnNext.disabled = index < 0 || index >= sceneIds.length - 1;

    const buttons = spotSwitcher.querySelectorAll('.spot-btn');
    buttons.forEach((btn) => {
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
        if (window.innerWidth <= 540) {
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
    if (!viewer || !currentSceneId) return;
    const index = sceneIds.indexOf(currentSceneId);
    const target = sceneIds[index + delta];
    if (target) {
      viewer.loadScene(target);
    }
  }

  function setupCoordinatePicker() {
    const params = new URLSearchParams(window.location.search);
    setEditMode(params.get('edit') === 'true');

    editToggle.addEventListener('click', () => {
      setEditMode(!editMode);
    });

    panoramaEl.addEventListener('pointerdown', (e) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    panoramaEl.addEventListener('pointerup', (e) => {
      if (!editMode || !viewer || !pointerDownPos) return;

      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      pointerDownPos = null;

      if (Math.hypot(dx, dy) > 6) return;
      if (e.target.closest('.pnlm-hotspot-base, .pnlm-controls-container')) return;

      const coords = viewer.mouseEventToCoords(e);
      if (!Array.isArray(coords) || coords.length < 2) return;

      const pitch = Number(coords[0].toFixed(1));
      const yaw = Number(coords[1].toFixed(1));
      lastPickedCoords = { pitch, yaw };

      coordOutput.textContent = `Pitch: ${pitch}  |  Yaw: ${yaw}`;
      copyCoordsBtn.disabled = false;
    });

    copyCoordsBtn.addEventListener('click', async () => {
      if (!lastPickedCoords) return;
      const snippet = `"pitch": ${lastPickedCoords.pitch},\n"yaw": ${lastPickedCoords.yaw}`;
      try {
        await navigator.clipboard.writeText(snippet);
        copyCoordsBtn.textContent = 'Copied!';
        setTimeout(() => {
          copyCoordsBtn.textContent = 'Copy snippet';
        }, 1200);
      } catch {
        coordOutput.textContent = snippet.replace('\n', ' ');
      }
    });
  }

  async function init() {
    if (typeof pannellum === 'undefined') {
      showError('Pannellum failed to load from cdnjs. Please check your internet connection.');
      return;
    }

    let config;
    try {
      const response = await fetch('./tour.json', { cache: 'no-cache' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      config = await response.json();
    } catch (err) {
      showError(
        `Could not load ./tour.json (${err.message}). If opening locally, serve this folder over HTTP (e.g. python -m http.server).`
      );
      return;
    }

    buildSpotSwitcher(config.scenes || {});
    viewer = pannellum.viewer('panorama', config);

    viewer.on('scenechange', (sceneId) => {
      updateHud(sceneId);
    });

    updateHud(config.default?.firstScene || sceneIds[0]);

    btnPrev.addEventListener('click', () => stepScene(-1));
    btnNext.addEventListener('click', () => stepScene(1));
    switcherToggle.addEventListener('click', () => toggleSwitcher());

    document.addEventListener('click', (e) => {
      if (!spotSwitcher.hidden && !e.target.closest('.hud-top-left')) {
        toggleSwitcher(false);
      }
    });

    setupCoordinatePicker();
  }

  init();
})();
