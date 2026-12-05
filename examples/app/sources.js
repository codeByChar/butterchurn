/*
 * Where the sound comes from: what's playing on this computer (screen sharing with
 * audio), audio files, or an input device (a microphone, or Stereo Mix / a virtual
 * cable, which is the computer's own sound without the sharing bar).
 */
const loopbackName = /stereo ?mix|what u hear|wave out|loopback|cable output|voicemeeter|blackhole|soundflower|monitor of/i;

export function createSources(app) {
  const { audioContext, $, ui } = app;
  let source = null; // a playing file
  let captureStream = null;
  let liveNode = null;

  function stop() {
    if (source) { source.onended = null; try { source.stop(); } catch {} source.disconnect(); source = null; }
    if (liveNode) { liveNode.disconnect(); liveNode = null; }
    if (captureStream) { captureStream.getTracks().forEach((t) => t.stop()); captureStream = null; }
  }

  // How late the sound reaches this page compared with what you hear, per source.
  // Beats are fired that much early so they land on time. "timing" nudges it.
  let sourceKind = "capture";
  function setLead(kind) {
    if (kind) sourceKind = kind;
    const base = { capture: 0.11, input: 0.09, mic: 0.06,
      file: 0.02 - (audioContext.outputLatency || audioContext.baseLatency || 0.02) }[sourceKind];
    app.sense.state.lead = base + Number($("timing").value || 0);
  }
  $("timing").value = localStorage.getItem("bc-timing") || "0";
  $("timing").onchange = () => { localStorage.setItem("bc-timing", $("timing").value); setLead(); };

  function mark(id) {
    document.querySelectorAll(".src").forEach((el) => el.classList.toggle("on", el.id === id));
    $("inputRow").hidden = !id;
    $("inputDevWrap").hidden = id !== "micBtn" || $("inputDev").options.length < 2;
  }
  // Send a source to everything that listens.
  function use(node, { songStart = null } = {}) {
    app.visualizer.connectAudio(node);
    node.connect(app.listening.node);
    node.connect(app.sense.node);
    app.audioActive = true;
    app.listening.reset();
    app.lyrics.setSongStart(songStart);
    app.director.resetAuto();
  }

  async function playFiles(files, i = 0) {
    if (i >= files.length) { app.lyrics.setSongStart(null); return; }
    app.start();
    let buf;
    try {
      buf = await audioContext.decodeAudioData(await files[i].arrayBuffer());
    } catch {
      ui.setStatus(`Couldn't play ${files[i].name}, skipping it.`, true);
      return playFiles(files, i + 1);
    }
    stop();
    source = audioContext.createBufferSource();
    source.buffer = buf;
    source.connect(audioContext.destination);
    use(source, { songStart: audioContext.currentTime });
    source.onended = () => playFiles(files, i + 1);
    source.start();
    ui.setStatus(`Playing ${files[i].name}`);
    setLead("file");
    mark("filesLbl");
  }
  $("audioFiles").onchange = $("audioFiles2").onchange = (e) => {
    const files = [...e.target.files];
    if (files.length) playFiles(files);
  };

  async function listenToSystem() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      ui.setStatus("This browser can't listen to other apps. Please use Chrome or Edge.", true);
      return;
    }
    let stream;
    try {
      // Stay on this page after sharing a tab, instead of jumping to the shared tab.
      const controller = window.CaptureController ? new CaptureController() : undefined;
      try { controller && controller.setFocusBehavior("no-focus-change"); } catch {}
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: true, // required by browsers; the picture is never used
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        systemAudio: "include",
        selfBrowserSurface: "exclude",
        ...(controller ? { controller } : {}),
      });
      try { controller && controller.setFocusBehavior("no-focus-change"); } catch {}
    } catch {
      ui.setStatus("Sharing was cancelled, so there's nothing to listen to yet.", true);
      return;
    }
    app.start();
    if (stream.getAudioTracks().length === 0) {
      stream.getTracks().forEach((t) => t.stop());
      ui.setStatus("No sound was shared. Try again and turn on “Share system audio”.", true);
      return;
    }
    stop();
    captureStream = stream;
    stream.getVideoTracks().forEach((t) => { t.enabled = false; }); // keep alive, never used
    liveNode = audioContext.createMediaStreamSource(stream);
    use(liveNode); // not sent to the speakers: the music is already playing there
    ui.setStatus("Listening to what's playing on this computer.");
    setLead("capture");
    mark("listenBtn2");
    stream.getAudioTracks()[0].onended = () => {
      app.audioActive = false;
      ui.setStatus("Stopped listening. Click “this computer” to start again.", true);
      mark(null);
    };
  }
  $("listenBtn").onclick = $("listenBtn2").onclick = listenToSystem;

  // failed: devices that couldn't be opened, so they aren't tried again.
  async function useInput(deviceId, failed = new Set()) {
    if (typeof deviceId !== "string") deviceId = localStorage.getItem("bc-input") || undefined;
    const clean = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { ...clean, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) } });
    } catch {
      // That device is gone or busy: fall back to the default.
      if (deviceId) { failed.add(deviceId); localStorage.removeItem("bc-input"); return useInput("", failed); }
      ui.setStatus("The input wasn't allowed.", true);
      return;
    }
    // Now that we may see device names: prefer the computer's own sound if it exists.
    const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput" && d.deviceId !== "default" && d.deviceId !== "communications");
    const usedId = stream.getAudioTracks()[0].getSettings().deviceId;
    if (!deviceId) {
      const loop = inputs.find((d) => loopbackName.test(d.label) && !failed.has(d.deviceId));
      if (loop && loop.deviceId !== usedId) { stream.getTracks().forEach((t) => t.stop()); return useInput(loop.deviceId, failed); }
    }
    $("inputDev").innerHTML = "";
    for (const d of inputs) {
      const o = document.createElement("option");
      o.value = d.deviceId;
      o.textContent = d.label || "input";
      $("inputDev").appendChild(o);
    }
    $("inputDev").value = usedId;
    app.start();
    stop();
    captureStream = stream;
    const mic = audioContext.createMediaStreamSource(stream);
    liveNode = audioContext.createGain();
    liveNode.gain.value = 1.25;
    mic.connect(liveNode);
    use(liveNode);
    const label = stream.getAudioTracks()[0].label;
    ui.setStatus(loopbackName.test(label) ? "Listening to this computer's sound." : "Listening through the microphone.");
    setLead(loopbackName.test(label) ? "input" : "mic");
    mark("micBtn");
  }
  $("inputDev").onchange = () => {
    localStorage.setItem("bc-input", $("inputDev").value);
    useInput($("inputDev").value);
  };
  $("micBtn").onclick = $("micBtn2").onclick = () => useInput();

  return { playFiles, listenToSystem, useInput, stop };
}
