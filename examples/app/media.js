/*
 * Your own video or image, shown through effects that follow the music
 * (the "video" scene in presets/nature.js), or untouched in the Natural style.
 */
import { videoStyles } from "../../presets/nature.js";

export function createMedia(app) {
  const { $ } = app;
  const media = {
    element: null, // a <video> or an <img>
    isImage: false,
    aspect: 16 / 9,
    nextStyle,
  };

  // "changing" goes through the effect styles (Natural only when picked).
  const autoStyles = Object.keys(videoStyles).filter((k) => k !== "natural");
  let autoStyleIdx = -1;
  for (const [k, v] of Object.entries(videoStyles)) {
    const o = document.createElement("option");
    o.value = k; o.textContent = v.name;
    $("videoStyle").appendChild(o);
  }
  $("videoStyle").onchange = () => { if (media.element && app.director.mode() === "video") app.director.tick(); };

  function nextStyle(blend, intensity = app.director.autoChoice().intensity) {
    autoStyleIdx = (autoStyleIdx + 1) % autoStyles.length;
    app.stage.showScene("video", intensity, blend, autoStyles[autoStyleIdx]);
  }

  function use(el, aspect, isImage) {
    if (media.element) drop();
    media.aspect = aspect || 16 / 9;
    if (!app.visualizer) app.start();
    app.visualizer.setVideoTexture("video", el);
    el.id = "media";
    document.body.appendChild(el); // shown directly (full quality) in the Natural style
    media.element = el;
    media.isImage = isImage;
    $("videoMode").checked = true;
    app.director.markMode();
    $("videoStop").disabled = false;
    // An image looks best as a kaleidoscope; a video starts by going through the effects.
    if (isImage) $("videoStyle").value = "kaleido";
    app.current = null;
    app.director.tick();
  }
  function drop() {
    const el = media.element;
    app.visualizer.removeVideoTexture("video");
    if (el.pause) el.pause();
    URL.revokeObjectURL(el.src);
    el.remove();
    media.element = null;
    document.body.classList.remove("natural");
  }

  $("videoFile").onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const v = document.createElement("video");
    v.muted = true; // the music comes from elsewhere
    v.loop = true;
    v.playsInline = true;
    v.src = URL.createObjectURL(file);
    v.addEventListener("loadedmetadata", () => use(v, v.videoWidth / v.videoHeight, false), { once: true });
    v.play().catch(() => app.ui.setStatus("The video couldn't start. Try another file (mp4 works best).", true));
  };
  $("imageFile").onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => use(img, img.naturalWidth / img.naturalHeight, true);
    img.onerror = () => app.ui.setStatus("That image couldn't be opened. Try a JPG or PNG.", true);
    img.src = URL.createObjectURL(file);
  };
  $("videoStop").onclick = () => {
    if (!media.element) return;
    drop();
    $("videoStop").disabled = true;
    document.querySelector("input[value=classic]").checked = true;
    app.director.markMode();
    app.director.resetAuto();
    app.current = null;
    app.director.tick();
  };

  return media;
}
