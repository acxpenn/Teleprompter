/* ========================================
   TelePrompt Pro — Application Logic
   ======================================== */

(function () {
  'use strict';

  // ---- DOM Refs ----
  const editorView = document.getElementById('editor-view');
  const prompterView = document.getElementById('prompter-view');
  const scriptInput = document.getElementById('script-input');
  const startBtn = document.getElementById('start-btn');

  const speedSlider = document.getElementById('speed-slider');
  const speedValue = document.getElementById('speed-value');
  const fontSizeSlider = document.getElementById('font-size-slider');
  const fontSizeValue = document.getElementById('font-size-value');
  const countdownSlider = document.getElementById('countdown-slider');
  const countdownValue = document.getElementById('countdown-value');
  const rotationSlider = document.getElementById('rotation-slider');
  const rotationValue = document.getElementById('rotation-value');
  const mirrorToggle = document.getElementById('mirror-toggle');
  const colorToggle = document.getElementById('color-toggle');

  const scrollWrapper = document.getElementById('scroll-wrapper');
  const promptText = document.getElementById('prompt-text');
  const countdownOverlay = document.getElementById('countdown-overlay');
  const countdownNumber = document.getElementById('countdown-number');
  const controlBar = document.getElementById('control-bar');
  const ctrlSpeedVal = document.getElementById('ctrl-speed-val');

  const ctrlExit = document.getElementById('ctrl-exit');
  const ctrlRestart = document.getElementById('ctrl-restart');
  const ctrlSlower = document.getElementById('ctrl-slower');
  const ctrlPlayPause = document.getElementById('ctrl-playpause');
  const ctrlFaster = document.getElementById('ctrl-faster');
  const ctrlMirror = document.getElementById('ctrl-mirror');
  const ctrlFullscreen = document.getElementById('ctrl-fullscreen');

  const iconPlay = document.getElementById('icon-play');
  const iconPause = document.getElementById('icon-pause');

  // ---- State ----
  let speed = 5;          // 1–20
  let fontSize = 36;
  let countdown = 3;
  let rotation = 0;
  let mirrored = false;
  let lightText = true;
  let scrollPos = 0;
  let isPlaying = false;
  let animFrameId = null;
  let hideBarTimer = null;

  // ---- Persistence ----
  function saveSettings() {
    const data = {
      script: scriptInput.value,
      speed, fontSize, countdown, rotation, mirrored, lightText
    };
    try { localStorage.setItem('tp_settings', JSON.stringify(data)); } catch (e) { }
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem('tp_settings');
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d.script != null) scriptInput.value = d.script;
      if (d.speed != null) { speed = d.speed; speedSlider.value = speed; }
      if (d.fontSize != null) { fontSize = d.fontSize; fontSizeSlider.value = fontSize; }
      if (d.countdown != null) { countdown = d.countdown; countdownSlider.value = countdown; }
      if (d.rotation != null) { rotation = d.rotation; rotationSlider.value = rotation; }
      if (d.mirrored != null) { mirrored = d.mirrored; }
      if (d.lightText != null) { lightText = d.lightText; }
      syncSliderLabels();
      syncToggles();
    } catch (e) { }
  }

  function syncSliderLabels() {
    speedValue.textContent = speed;
    fontSizeValue.textContent = fontSize + 'px';
    countdownValue.textContent = countdown;
    rotationValue.textContent = rotation + '°';
    ctrlSpeedVal.textContent = speed;
  }

  function syncToggles() {
    mirrorToggle.classList.toggle('active', mirrored);
    mirrorToggle.setAttribute('aria-pressed', mirrored);
    colorToggle.classList.toggle('active', lightText);
    colorToggle.setAttribute('aria-pressed', lightText);
  }

  // ---- Slider events ----
  speedSlider.addEventListener('input', () => { speed = +speedSlider.value; syncSliderLabels(); saveSettings(); });
  fontSizeSlider.addEventListener('input', () => { fontSize = +fontSizeSlider.value; syncSliderLabels(); saveSettings(); });
  countdownSlider.addEventListener('input', () => { countdown = +countdownSlider.value; syncSliderLabels(); saveSettings(); });
  rotationSlider.addEventListener('input', () => { rotation = +rotationSlider.value; syncSliderLabels(); saveSettings(); });

  mirrorToggle.addEventListener('click', () => { mirrored = !mirrored; syncToggles(); saveSettings(); });
  colorToggle.addEventListener('click', () => { lightText = !lightText; syncToggles(); saveSettings(); });

  // Save script on change (debounced)
  let saveTimer;
  scriptInput.addEventListener('input', () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveSettings, 500); });

  // ---- View switching ----
  function showPrompter() {
    const text = scriptInput.value.trim();
    if (!text) { scriptInput.focus(); return; }

    editorView.classList.remove('active');
    prompterView.classList.add('active');

    promptText.textContent = text;
    promptText.style.fontSize = fontSize + 'px';
    promptText.classList.toggle('dark-text', !lightText);
    applyTransforms();

    scrollPos = 0;
    scrollWrapper.scrollTop = 0;
    isPlaying = false;
    updatePlayIcon();

    if (countdown > 0) {
      runCountdown(countdown, () => { play(); });
    } else {
      play();
    }
    requestFullScreen();
  }

  function exitPrompter() {
    pause();
    exitFullScreen();
    prompterView.classList.remove('active');
    editorView.classList.add('active');
  }

  // ---- Transforms ----
  function applyTransforms() {
    const parts = [];
    if (rotation !== 0) parts.push(`rotate(${rotation}deg)`);
    if (mirrored) parts.push('scaleX(-1)');
    scrollWrapper.style.transform = parts.length ? parts.join(' ') : 'none';
  }

  // ---- Countdown ----
  function runCountdown(sec, cb) {
    countdownOverlay.classList.remove('hidden');
    let remaining = sec;
    function tick() {
      if (remaining <= 0) {
        countdownOverlay.classList.add('hidden');
        cb();
        return;
      }
      countdownNumber.textContent = remaining;
      // Reset animation
      countdownNumber.style.animation = 'none';
      void countdownNumber.offsetWidth; // reflow
      countdownNumber.style.animation = '';
      remaining--;
      setTimeout(tick, 1000);
    }
    tick();
  }

  // ---- Scroll engine ----
  function play() {
    if (isPlaying) return;
    isPlaying = true;
    updatePlayIcon();
    lastTimestamp = null;
    animFrameId = requestAnimationFrame(scrollStep);
    scheduleBarHide();
  }

  function pause() {
    isPlaying = false;
    updatePlayIcon();
    if (animFrameId) { cancelAnimationFrame(animFrameId); animFrameId = null; }
  }

  function togglePlay() {
    isPlaying ? pause() : play();
  }

  let lastTimestamp = null;
  function scrollStep(timestamp) {
    if (!isPlaying) return;
    if (lastTimestamp === null) lastTimestamp = timestamp;
    const delta = timestamp - lastTimestamp;
    lastTimestamp = timestamp;

    // speed maps 1–20 → ~0.3px–6px per 16ms
    const pxPerFrame = (speed / 20) * 6;
    const pxPerMs = pxPerFrame / 16;
    scrollPos += pxPerMs * delta;

    scrollWrapper.scrollTop = scrollPos;

    // Stop at the bottom
    const maxScroll = scrollWrapper.scrollHeight - scrollWrapper.clientHeight;
    if (scrollPos >= maxScroll) {
      pause();
      return;
    }

    animFrameId = requestAnimationFrame(scrollStep);
  }

  function restart() {
    pause();
    scrollPos = 0;
    scrollWrapper.scrollTop = 0;
    if (countdown > 0) {
      runCountdown(countdown, () => { play(); });
    } else {
      play();
    }
  }

  function updatePlayIcon() {
    iconPlay.classList.toggle('hidden', isPlaying);
    iconPause.classList.toggle('hidden', !isPlaying);
  }

  // ---- Speed control ----
  function adjustSpeed(delta) {
    speed = Math.min(20, Math.max(1, speed + delta));
    speedSlider.value = speed;
    syncSliderLabels();
    saveSettings();
    flashSpeedIndicator();
  }

  function flashSpeedIndicator() {
    const el = document.getElementById('speed-indicator');
    el.style.color = 'var(--accent)';
    setTimeout(() => { el.style.color = ''; }, 350);
  }

  // ---- Mirror from prompter ----
  function toggleMirrorFromPrompter() {
    mirrored = !mirrored;
    syncToggles();
    applyTransforms();
    ctrlMirror.classList.toggle('active', mirrored);
    saveSettings();
  }

  // ---- Fullscreen ----
  function requestFullScreen() {
    const el = document.documentElement;
    const rfs = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
    if (rfs) rfs.call(el).catch(() => { });
  }

  function exitFullScreen() {
    const efs = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
    if (efs && document.fullscreenElement) efs.call(document).catch(() => { });
  }

  function toggleFullScreen() {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      exitFullScreen();
    } else {
      requestFullScreen();
    }
  }

  // ---- Auto-hide control bar ----
  function scheduleBarHide() {
    clearTimeout(hideBarTimer);
    controlBar.classList.remove('faded');
    hideBarTimer = setTimeout(() => { if (isPlaying) controlBar.classList.add('faded'); }, 4000);
  }

  prompterView.addEventListener('click', (e) => {
    if (e.target.closest('.control-bar')) return;
    controlBar.classList.remove('faded');
    scheduleBarHide();
  });
  prompterView.addEventListener('mousemove', () => { controlBar.classList.remove('faded'); scheduleBarHide(); });
  prompterView.addEventListener('touchstart', () => { controlBar.classList.remove('faded'); scheduleBarHide(); }, { passive: true });

  // ---- Button events ----
  startBtn.addEventListener('click', showPrompter);
  ctrlExit.addEventListener('click', exitPrompter);
  ctrlRestart.addEventListener('click', restart);
  ctrlSlower.addEventListener('click', () => adjustSpeed(-1));
  ctrlFaster.addEventListener('click', () => adjustSpeed(1));
  ctrlPlayPause.addEventListener('click', togglePlay);
  ctrlMirror.addEventListener('click', toggleMirrorFromPrompter);
  ctrlFullscreen.addEventListener('click', toggleFullScreen);

  // ---- Keyboard shortcuts ----
  document.addEventListener('keydown', (e) => {
    if (!prompterView.classList.contains('active')) return;

    switch (e.key) {
      case ' ':
        e.preventDefault();
        togglePlay();
        scheduleBarHide();
        break;
      case 'ArrowUp':
        e.preventDefault();
        adjustSpeed(1);
        scheduleBarHide();
        break;
      case 'ArrowDown':
        e.preventDefault();
        adjustSpeed(-1);
        scheduleBarHide();
        break;
      case 'm':
      case 'M':
        toggleMirrorFromPrompter();
        scheduleBarHide();
        break;
      case 'f':
      case 'F':
        toggleFullScreen();
        scheduleBarHide();
        break;
      case 'Escape':
        exitPrompter();
        break;
    }
  });

  // ---- Init ----
  loadSettings();
  syncSliderLabels();
  syncToggles();

})();

// ---- Service Worker Registration ----
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => { });
}
