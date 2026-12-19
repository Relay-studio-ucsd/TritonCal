(() => {
  const features = globalThis.TritonCalFeatures;
  const sites = globalThis.TritonCalSitePreferences;
  const marker = "data-tritoncal-player";
  const controls = ".playkit-control-rewind, .playkit-control-forward, .playkit-control-closed-captions, .playkit-control-fullscreen";
  let player = null, frame = null;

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
    const root = document.fullscreenElement;
    const next = features.podcastPlayer() && root?.matches("#kaltura_player .kaltura-player-container")
      && !sites.excludedRoute(location.href) ? root : null;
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
