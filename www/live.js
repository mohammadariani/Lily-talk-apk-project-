/* Lily Live — real-time voice call with Gemini Live API (WebSocket, 16kHz PCM in / 24kHz PCM out) */
(() => {
  const MODELS = ["gemini-3.8-live", "gemini-3.1-flash-live-preview", "gemini-2.5-flash-native-audio-preview-12-2025"];
  const live = { ws: null, active: false, stream: null, micCtx: null, node: null, outCtx: null, next: 0, sources: new Set(),
                 muted: false, userEl: null, modelEl: null, userText: "", modelText: "" };
  const liveBtn = $("#liveBtn"), muteBtn = $("#liveMuteBtn");

  const customModel = () => (localStorage.getItem("lilyLiveModel") || "").trim();
  const wsUrl = () => {
    const base = cfg.base.replace(/^http/i, "ws");
    return `${base}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(cfg.key)}`;
  };
  const systemText = () => `You are Lily, a warm, encouraging English conversation partner on a live voice call, like a friendly tutor on a phone call.
The learner's English level is ${state.level}; speak clearly with simple, natural language suited to that level, at a relaxed pace.
Current topic: ${state.topic.title}. Stay on topic unless the learner wants to change it.
Keep every turn short: 1 to 3 spoken sentences, then one easy question to keep them talking. Never use lists, markdown or emojis.
${state.corrections ? "If the learner makes a meaningful mistake, after replying naturally add a very short spoken tip with the corrected sentence." : "Do not correct small mistakes; keep the conversation flowing."}
If the learner speaks Persian, briefly help them say it in English, then continue mostly in English.
If they are silent or unsure, encourage them kindly. Never claim to be a character from another app.`;
  const buildSetup = (model, variant) => {
    const setup = { model: "models/" + model, systemInstruction: { parts: [{ text: systemText() }] }, inputAudioTranscription: {}, outputAudioTranscription: {} };
    if (variant === "flat") setup.responseModalities = ["AUDIO"]; else setup.generationConfig = { responseModalities: ["AUDIO"] };
    return { setup };
  };

  const b64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => { const bin = atob(s), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8; };

  function setUi(on, status) {
    live.active = on; liveBtn.classList.toggle("on", on); muteBtn.hidden = !on;
    liveBtn.textContent = on ? "■ End call" : "📞 Live talk";
    if (status) $("#avatarStatus").textContent = status;
    if (!on) $("#lilyAvatar").classList.remove("talking");
  }

  // ---- playback ----
  function playPcm(u8) {
    const n = u8.length >> 1, f = new Float32Array(n), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    for (let i = 0; i < n; i++) f[i] = dv.getInt16(i * 2, true) / 32768;
    const buf = live.outCtx.createBuffer(1, n, 24000); buf.copyToChannel(f, 0);
    const src = live.outCtx.createBufferSource(); src.buffer = buf; src.connect(live.outCtx.destination);
    const t = Math.max(live.outCtx.currentTime + 0.02, live.next); src.start(t); live.next = t + buf.duration;
    live.sources.add(src); $("#lilyAvatar").classList.add("talking"); $("#avatarStatus").textContent = "Lily is speaking…";
    src.onended = () => { live.sources.delete(src); if (!live.sources.size) { $("#lilyAvatar").classList.remove("talking"); if (live.active) $("#avatarStatus").textContent = "Your turn — I'm listening…"; } };
  }
  function stopPlayback() { live.sources.forEach(s => { try { s.onended = null; s.stop(); } catch {} }); live.sources.clear(); live.next = 0; $("#lilyAvatar").classList.remove("talking"); }

  // ---- transcript bubbles ----
  function bubble(role, text) {
    const key = role === "user" ? "userEl" : "modelEl", tk = role === "user" ? "userText" : "modelText";
    live[tk] += text;
    if (!live[key]) live[key] = appendMessage(role === "user" ? "user" : "model", live[tk], role === "user" ? {} : { typing: true });
    live[key].querySelector("p").textContent = live[tk].trim();
    $("#chatArea").scrollTop = $("#chatArea").scrollHeight;
  }
  const endTurn = () => { live.userEl = live.modelEl = null; live.userText = live.modelText = ""; };

  // ---- microphone ----
  const workletSrc = `class P extends AudioWorkletProcessor{constructor(){super();this.buf=[];this.pos=0;this.ratio=sampleRate/16000;this.acc=0;this.cnt=0;this.out=new Int16Array(640);this.n=0}
process(inputs){const ch=inputs[0][0];if(!ch)return true;
for(let i=0;i<ch.length;i++){this.acc+=ch[i];this.cnt++;this.pos+=1;
if(this.pos>=this.ratio){this.pos-=this.ratio;const v=Math.max(-1,Math.min(1,this.acc/this.cnt));this.acc=0;this.cnt=0;this.out[this.n++]=v<0?v*32768:v*32767;
if(this.n===640){this.port.postMessage(this.out.slice().buffer);this.n=0}}}return true}}registerProcessor('p',P);`;
  async function startMic() {
    live.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    live.micCtx = new (window.AudioContext || window.webkitAudioContext)();
    await live.micCtx.resume();
    const url = URL.createObjectURL(new Blob([workletSrc], { type: "text/javascript" }));
    await live.micCtx.audioWorklet.addModule(url); URL.revokeObjectURL(url);
    const src = live.micCtx.createMediaStreamSource(live.stream);
    live.node = new AudioWorkletNode(live.micCtx, "p");
    live.node.port.onmessage = e => {
      if (!live.ws || live.ws.readyState !== 1 || live.muted) return;
      live.ws.send(JSON.stringify({ realtimeInput: { audio: { data: b64(new Uint8Array(e.data)), mimeType: "audio/pcm;rate=16000" } } }));
    };
    const mute = live.micCtx.createGain(); mute.gain.value = 0;
    src.connect(live.node); live.node.connect(mute); mute.connect(live.micCtx.destination);
  }

  // ---- connection (tries model / config variants until the server accepts) ----
  function openSocket(model, variant) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl()); let ready = false;
      ws.onopen = () => ws.send(JSON.stringify(buildSetup(model, variant)));
      ws.onmessage = async ev => {
        let msg; try { msg = JSON.parse(typeof ev.data === "string" ? ev.data : await ev.data.text()); } catch { return; }
        if (msg.setupComplete && !ready) { ready = true; resolve(ws); return; }
        if (ready) onServerMessage(msg);
      };
      ws.onerror = () => {};
      ws.onclose = ev => { if (!ready) reject({ code: ev.code, reason: ev.reason || "" }); else if (live.active) { toast("Call ended" + (ev.reason ? `: ${ev.reason}` : ".")); stop(); } };
    });
  }
  function onServerMessage(m) {
    const sc = m.serverContent; if (!sc) return;
    if (sc.interrupted) { stopPlayback(); live.modelEl = null; live.modelText = ""; }
    if (sc.inputTranscription?.text) bubble("user", sc.inputTranscription.text);
    if (sc.outputTranscription?.text) bubble("model", sc.outputTranscription.text);
    for (const p of sc.modelTurn?.parts || []) if (p.inlineData?.data) playPcm(unb64(p.inlineData.data));
    if (sc.turnComplete) { endTurn(); state.count++; localStorage.setItem("lilyPracticeCount", String(state.count)); }
  }

  async function start() {
    if (!cfg.key) { settingsDialog.showModal(); return toast("Add your Gemini API key first."); }
    if (!navigator.mediaDevices?.getUserMedia) return toast("Microphone isn't available here.");
    window.speechSynthesis?.cancel(); setUi(true, "Connecting to Lily…"); liveBtn.disabled = true;
    try {
      live.outCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 }); await live.outCtx.resume();
      await startMic();
      const cached = localStorage.getItem("lilyLiveWorking");
      const models = customModel() ? [customModel()] : MODELS;
      const attempts = []; for (const m of models) for (const v of ["flat", "nested"]) attempts.push([m, v]);
      if (cached && !customModel()) { const c = cached.split("|"); attempts.unshift([c[0], c[1]]); }
      let last = null;
      for (const [model, variant] of attempts) {
        try { live.ws = await openSocket(model, variant); localStorage.setItem("lilyLiveWorking", `${model}|${variant}`); last = null; break; }
        catch (e) {
          last = e;
          if (/api key|permission|denied|quota|billing|location|region/i.test(e.reason)) break;
          if (e.code === 1006 && !e.reason) break; // network failure
        }
      }
      if (!live.ws || live.ws.readyState !== 1) {
        const r = last?.reason || "";
        throw new Error(last?.code === 1006 && !r ? "Can't reach Gemini Live. Check your internet / VPN or the custom API address." : (r || "Gemini Live refused the connection. Check the API key and Live model name in Settings."));
      }
      setUi(true, "Connected — say hi to Lily!");
      live.ws.send(JSON.stringify({ realtimeInput: { text: `Start the call: greet me warmly in one short sentence and ask one easy opening question about "${state.topic.title}".` } }));
    } catch (e) {
      toast(e.name === "NotAllowedError" ? "Allow microphone access for Lily Talk in Android settings." : (e.message || "Couldn't start the call."));
      stop();
    } finally { liveBtn.disabled = false; }
  }
  function stop() {
    try { live.ws && live.ws.close(); } catch {} live.ws = null;
    try { live.node && live.node.disconnect(); } catch {} live.node = null;
    live.stream && live.stream.getTracks().forEach(t => t.stop()); live.stream = null;
    try { live.micCtx && live.micCtx.close(); } catch {} live.micCtx = null;
    stopPlayback(); try { live.outCtx && live.outCtx.close(); } catch {} live.outCtx = null;
    endTurn(); live.muted = false; muteBtn.textContent = "🎙 Mute"; setUi(false, "Call ended. Tap Live talk to start again.");
  }

  liveBtn.addEventListener("click", () => live.active ? stop() : start());
  muteBtn.addEventListener("click", () => { live.muted = !live.muted; muteBtn.textContent = live.muted ? "🔇 Unmute" : "🎙 Mute"; $("#avatarStatus").textContent = live.muted ? "Mic muted" : "Your turn — I'm listening…"; });
  $("#liveModel").value = customModel();
  $("#saveApiBtn").addEventListener("click", () => localStorage.setItem("lilyLiveModel", $("#liveModel").value.trim()));
  document.addEventListener("visibilitychange", () => { if (document.hidden && live.active) stop(); });
})();
