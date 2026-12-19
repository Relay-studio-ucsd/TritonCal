(() => {
  const features = globalThis.TritonCalFeatures;
  const sites = globalThis.TritonCalSitePreferences;
  const marker = "data-tritoncal-player";
  const controls = ".playkit-control-rewind, .playkit-control-forward, .playkit-control-closed-captions, .playkit-control-fullscreen";
  const videoSelector = "#kaltura_player .kaltura-player-container .playkit-video-player video.playkit-engine";
  const volumeKey = "@playkit-js/kaltura-player-js_volume";
  const mutedKey = "@playkit-js/kaltura-player-js_muted";
  let mutedAtZero = null;
  let player = null, frame = null;

  // PlayKit 从零音量取消静音时只保存 muted。仅补写同一视频实际恢复的音量。
  function onVolumeChange({ target: video, isTrusted }) {
    if (!isTrusted || !(video instanceof HTMLVideoElement) || !video.matches(videoSelector)) return;
    if (video.muted && video.volume === 0) {
      mutedAtZero.add(video);
      return;
    }
    if (!mutedAtZero.delete(video) || video.muted || video.volume === 0) return;
    try {
      // 不覆盖已由播放器或其他标签页保存的音量，也不改变当前播放状态。
      if (localStorage.getItem(volumeKey) === "0" && localStorage.getItem(mutedKey) === "false") {
        localStorage.setItem(volumeKey, String(video.volume));
      }
    } catch { /* 网站存储不可用时保留播放器原有行为。 */ }
  }

  // volumechange 不冒泡，捕获监听也能覆盖稍后加载或替换的播放器。
  function syncVolume(enabled) {
    if (enabled === Boolean(mutedAtZero)) return;
    if (!enabled) {
      document.removeEventListener("volumechange", onVolumeChange, true);
      mutedAtZero = null;
      return;
    }
    mutedAtZero = new WeakSet();
    for (const video of document.querySelectorAll(videoSelector)) {
      if (video.muted && video.volume === 0) mutedAtZero.add(video);
    }
    document.addEventListener("volumechange", onVolumeChange, true);
  }

  // 复用 PlayKit 原生快捷键。只在焦点仍属于本次操作时交还给可见的播放按钮。
  function focusPlayback(source) {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      frame = null;
      if (!player || document.fullscreenElement !== player) return;
      const active = document.activeElement;
      if (active !== document.body && active !== player && active !== source) return;
      const play = player.querySelector(".playkit-bottom-bar .playkit-control-play-pause button");
      if (play?.getClientRects().length && !play.disabled) play.focus({ preventScroll:true });
    });
  }

  // 不接管按键、菜单、进度条或键盘激活的按钮，保留原站的键盘导航。
  function onClick(event) {
    if (event.detail === 0 || !(event.target instanceof Element)) return;
    const button = event.target.closest("button");
    if (button ? button.closest(controls) : event.target.closest(".playkit-overlay-action")) {
      focusPlayback(button || event.target);
    }
  }

  // 每次全屏切换重新识别容器，退出或关闭功能时同步撤销样式和待执行的焦点调整。
  function sync() {
    const allowed = !sites.excludedRoute(location.href);
    syncVolume(allowed && features.podcastVolume());
    const root = document.fullscreenElement;
    const next = allowed && features.podcastFullscreen() && root?.matches("#kaltura_player .kaltura-player-container") ? root : null;
    if (next === player) return;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    player?.removeEventListener("click", onClick, true);
    player?.removeAttribute(marker);
    player = next;
    if (!player) return;
    player.setAttribute(marker, "");
    player.addEventListener("click", onClick, true);
    const active = document.activeElement;
    if (active === document.body || active === player || (player.contains(active) &&
        (active.matches("video, .playkit-overlay-action") || active.closest(controls)))) {
      focusPlayback(active);
    }
  }

  function start() {
    if (window !== window.top || sites.forUrl(location.href) !== "podcast" || !/^\/watch(?:\/|$)/i.test(location.pathname)) return;
    features.ready.then(() => {
      features.onChange(sync);
      document.addEventListener("fullscreenchange", sync);
      window.addEventListener("hashchange", sync);
      sync();
    });
  }
  globalThis.TritonCalPodcastPlayer = { start };
  start();
})();
