const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const state = {
  topic: { title: "A little life update", category: "EVERYDAY LIFE", desc: "Tell Lily what's new in your world, big or small." },
  level: "B1", corrections: true, speak: true, history: [], busy: false, recognition: null, installPrompt: null,
  saved: JSON.parse(localStorage.getItem("lilySavedPhrases") || "[]"),
  count: Number(localStorage.getItem("lilyPracticeCount") || "0")
};
const topics = [
  ["🌿","Everyday life","A little life update","EVERYDAY LIFE","Tell Lily what's new in your world, big or small."],
  ["✈️","Travel & culture","Plan your next adventure","TRAVEL","Imagine your dream trip and talk about places, people, and plans."],
  ["💼","Career & interviews","Your next big opportunity","CAREER","Practice talking about your skills, goals, and work experience."],
  ["🎬","Movies & shows","What have you been watching?","ENTERTAINMENT","Share a favorite movie, character, or unforgettable scene."],
  ["☕","At a café","One coffee, please!","REAL-LIFE ENGLISH","Order naturally, ask questions, and handle little surprises."],
  ["🧠","Big ideas","A curious conversation","THINK & SPEAK","Explore technology, habits, creativity, and how the world works."],
  ["🤝","Making friends","Let's get to know each other","SOCIAL ENGLISH","Practice small talk and keeping a conversation flowing."],
  ["🎲","Surprise me","A mystery conversation","SURPRISE","Lily will pick a fun direction and guide the chat."]
];
const topicDialog = $("#topicDialog"), settingsDialog = $("#settingsDialog");
let toastTimer;
function toast(message) {
  const el = $("#toast"); el.textContent = message; el.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
}
function renderTopics() {
  $("#topicGrid").innerHTML = topics.map((t, i) => `<button type="button" class="topic-choice ${state.topic.title === t[2] ? "selected" : ""}" data-topic="${i}"><span class="topic-emoji">${t[0]}</span><span><strong>${t[1]}</strong><small>${t[2]}</small></span></button>`).join("");
}
function chooseTopic(t) {
  state.topic = { title: t[2], category: t[3], desc: t[4] };
  $("#topicTitle").textContent = t[2]; $("#topicCategory").textContent = t[3]; $("#topicDesc").textContent = t[4];
  $("#sessionLabel").textContent = t[3]; topicDialog.close(); renderTopics();
  toast(`New topic: ${t[2]}`);
}
function appendMessage(role, text, options = {}) {
  const wrap = document.createElement("div"); wrap.className = `message ${role === "user" ? "user-message" : "tutor-message"}`;
  const avatar = document.createElement("div"); avatar.className = "message-avatar"; avatar.textContent = role === "user" ? "K" : "L";
  const content = document.createElement("div"); content.className = "message-content";
  const meta = document.createElement("div"); meta.className = "message-meta"; meta.textContent = role === "user" ? "You" : "Lily";
  const time = document.createElement("span"); time.textContent = options.time || "just now"; meta.append(time);
  const p = document.createElement("p"); p.textContent = text; content.append(meta, p);
  if (role !== "user" && !options.typing) {
    const listen = document.createElement("button"); listen.className = "speak-inline"; listen.textContent = "▶ Listen";
    listen.addEventListener("click", () => speakText(text)); content.append(listen);
  }
  wrap.append(avatar, content); $("#chatArea").append(wrap); $("#chatArea").scrollTop = $("#chatArea").scrollHeight; return wrap;
}
function setTyping(on) {
  const old = $("#typingMessage"); if (old) old.remove();
  if (!on) return;
  const el = document.createElement("div"); el.id = "typingMessage"; el.className = "message tutor-message";
  el.innerHTML = '<div class="message-avatar">L</div><div class="message-content"><div class="message-meta">Lily <span>is thinking…</span></div><div class="typing-dots"><i></i><i></i><i></i></div></div>';
  $("#chatArea").append(el); $("#chatArea").scrollTop = $("#chatArea").scrollHeight;
}

const cfg = {
  get key() { return localStorage.getItem("lilyGeminiKey") || ""; },
  get model() { return localStorage.getItem("lilyGeminiModel") || "gemini-2.5-flash"; },
  get base() { return (localStorage.getItem("lilyGeminiBase") || "https://generativelanguage.googleapis.com").replace(/\/+$/, ""); }
};
async function askGemini(userText) {
  if (!cfg.key) { settingsDialog.showModal(); throw new Error("Please add your Gemini API key in Settings first."); }
  const history = state.history.slice(0, -1).slice(-16);
  const correctionMode = state.corrections
    ? "After your natural reply, add a compact section titled 'Quick tip:' only when the learner made a meaningful English mistake. Gently show a corrected version and a brief explanation."
    : "Do not interrupt to correct every small mistake; give a short natural reply.";
  const system = `You are Lily, a warm, encouraging English conversation coach in an English-learning app.
Speak naturally and keep the conversation moving. The learner's level is ${state.level}; use clear language suitable for that level.
Current topic: ${state.topic.title}. Stay on topic unless the learner asks to change it.
Usually reply in 2-5 sentences and end with one easy follow-up question. Do not overwhelm the learner with grammar lectures.
${correctionMode}
If the learner writes in Persian, briefly help them express the idea in natural English, then continue the conversation mostly in English.
Never claim to be the original character from another app.`;
  const contents = [...history.map(m => ({ role: m.role, parts: [{ text: String(m.text || "").slice(0, 4000) }] })), { role: "user", parts: [{ text: userText.slice(0, 4000) }] }];
  const res = await fetch(`${cfg.base}/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": cfg.key },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { temperature: 0.75, maxOutputTokens: 500 } })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || "Gemini request failed. Check the API key and model.");
  const reply = data?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim();
  if (!reply) throw new Error("Gemini returned an empty response. Please try again.");
  return reply;
}
async function sendMessage(text) {
  text = String(text || "").trim(); if (!text || state.busy) return;
  $("#messageInput").value = ""; $("#messageInput").style.height = "auto";
  $$(".quick-replies").forEach(el => el.style.display = "none");
  appendMessage("user", text); state.history.push({ role: "user", text });
  state.busy = true; $("#sendBtn").disabled = true; setTyping(true); $("#avatarStatus").textContent = "Thinking of a helpful reply…";
  try {
    const reply = await askGemini(text);
    const data = { reply };
    setTyping(false); appendMessage("model", data.reply); state.history.push({ role: "model", text: data.reply });
    state.history = state.history.slice(-16); state.count++; localStorage.setItem("lilyPracticeCount", String(state.count));
    $("#avatarStatus").textContent = "That was a great step. Keep going!";
    if (state.speak) speakText(data.reply);
  } catch (err) {
    setTyping(false); appendMessage("model", `Oh, I couldn't connect just now. ${err.message} Check your internet connection and the Gemini API key in Settings (⚙).`);
    $("#avatarStatus").textContent = "Let's try again in a moment.";
  } finally { state.busy = false; $("#sendBtn").disabled = false; $("#messageInput").focus(); }
}
function speakText(text) {
  if (!("speechSynthesis" in window)) { toast("Speech playback isn't supported in this browser."); return; }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text.replace(/Quick tip:/g, "Quick tip."));
  utterance.lang = "en-US"; utterance.rate = 0.93; utterance.pitch = 1.04;
  const voices = window.speechSynthesis.getVoices();
  const voice = voices.find(v => /en-US/i.test(v.lang) && /female|samantha|aria|jenny|google us english/i.test(v.name)) || voices.find(v => /^en/i.test(v.lang));
  if (voice) utterance.voice = voice;
  utterance.onstart = () => { $("#lilyAvatar").classList.add("talking"); $("#avatarStatus").textContent = "Lily is speaking…"; };
  utterance.onend = utterance.onerror = () => { $("#lilyAvatar").classList.remove("talking"); $("#avatarStatus").textContent = "Your turn. What would you like to say?"; };
  window.speechSynthesis.speak(utterance);
}

const isNative = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
function setupNativeRecognition() {
  const SR = window.Capacitor.Plugins.SpeechRecognition;
  let listening = false;
  const ui = on => { listening = on; $("#micBtn").classList.toggle("recording", on);
    $("#voiceHint").textContent = on ? "Listening… tap the microphone to stop" : "Press 🎙 to speak · Enter to send";
    $("#avatarStatus").textContent = on ? "I'm listening… go ahead!" : "I'm here whenever you're ready."; };
  SR.addListener("partialResults", d => { if (d.matches && d.matches[0]) $("#messageInput").value = d.matches[0]; });
  SR.addListener("listeningState", d => { if (d.status === "stopped") ui(false); });
  $("#micBtn").addEventListener("click", async () => {
    try {
      if (listening) { await SR.stop(); ui(false); return; }
      const avail = await SR.available();
      if (!avail.available) return toast("Speech recognition isn't available on this device (install Google app / Speech Services).");
      const perm = await SR.requestPermissions();
      if (perm.speechRecognition !== "granted") return toast("Allow microphone access in Android settings.");
      ui(true);
      const r = await SR.start({ language: "en-US", partialResults: true, popup: false });
      if (r && r.matches && r.matches[0]) $("#messageInput").value = r.matches[0];
      ui(false);
    } catch (e) { ui(false); toast("Voice input error. Please try again or type your message."); }
  });
}
function setupRecognition() {
  if (isNative) return setupNativeRecognition();
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    $("#micBtn").addEventListener("click", () => toast("Voice input isn't available in this browser. Try Chrome on Android or type your message."));
    return;
  }
  const recognition = new SpeechRecognition(); recognition.lang = "en-US"; recognition.interimResults = true; recognition.continuous = false; state.recognition = recognition;
  recognition.onstart = () => { $("#micBtn").classList.add("recording"); $("#avatarStatus").textContent = "I'm listening… go ahead!"; $("#voiceHint").textContent = "Listening… tap the microphone to stop"; };
  recognition.onresult = e => {
    let finalText = "", interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) (e.results[i].isFinal ? finalText += e.results[i][0].transcript : interim += e.results[i][0].transcript);
    $("#messageInput").value = finalText || interim;
  };
  recognition.onerror = e => toast(e.error === "not-allowed" ? "Allow microphone access in your browser settings." : `Voice input: ${e.error}`);
  recognition.onend = () => { $("#micBtn").classList.remove("recording"); $("#voiceHint").textContent = "Press 🎙 to speak · Enter to send"; $("#avatarStatus").textContent = "I'm here whenever you're ready."; };
  $("#micBtn").addEventListener("click", () => { try { if ($("#micBtn").classList.contains("recording")) recognition.stop(); else recognition.start(); } catch { toast("Please wait a moment, then try the microphone again."); } });
}
$("#sendBtn").addEventListener("click", () => sendMessage($("#messageInput").value));
$("#messageInput").addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(e.currentTarget.value); } });
$("#messageInput").addEventListener("input", e => { e.currentTarget.style.height = "auto"; e.currentTarget.style.height = `${Math.min(e.currentTarget.scrollHeight, 100)}px`; });
$("#quickReplies").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; const prompts = { "My future plans": "I'd like to talk about my future plans. Can you ask me a question to get started?", "Movies & shows": "Let's talk about movies and TV shows. What's a good conversation starter?", "Surprise me ✨": "Surprise me with an interesting topic and let's have a conversation!" }; sendMessage(prompts[b.textContent] || b.textContent); });
$("#changeTopicBtn").addEventListener("click", () => { renderTopics(); topicDialog.showModal(); });
$("#topicGrid").addEventListener("click", e => { const b = e.target.closest("[data-topic]"); if (!b) return; const t = topics[Number(b.dataset.topic)]; if (t[1] === "Surprise me") { const picks = topics.filter(x => x[1] !== "Surprise me"); chooseTopic(picks[Math.floor(Math.random() * picks.length)]); } else chooseTopic(t); });
$("#customTopicBtn").addEventListener("click", () => {
  const value = $("#customTopic").value.trim(); if (!value) return toast("Write a topic first.");
  chooseTopic(["✍️", "Your topic", value, "YOUR CHOICE", `Explore ${value} in a relaxed, friendly conversation.`]); $("#customTopic").value = "";
});
$("#levelOptions").addEventListener("click", e => { const b = e.target.closest("[data-level]"); if (!b) return; state.level = b.dataset.level; $$("#levelOptions button").forEach(x => x.classList.toggle("selected", x === b)); $("#levelTag").textContent = `${state.level} · ${({A2:"ELEMENTARY",B1:"INTERMEDIATE",B2:"UPPER INTERMEDIATE",C1:"ADVANCED"})[state.level]}`; toast(`English level set to ${state.level}`); });
$("#correctionToggle").addEventListener("change", e => state.corrections = e.target.checked);
$("#speakToggle").addEventListener("change", e => state.speak = e.target.checked);
$("#settingsBtn").addEventListener("click", () => settingsDialog.showModal());
$("#clearBtn").addEventListener("click", () => {
  state.history = []; $("#chatArea").innerHTML = ""; $$(".quick-replies").forEach(el => el.style.display = "");
  appendMessage("model", "Fresh start! 😊 What would you like to talk about today?"); toast("Fresh conversation started.");
});
$("#chatArea").addEventListener("click", e => { const b = e.target.closest(".speak-inline"); if (!b) return; const p = b.parentElement.querySelector("p"); if (p) speakText(p.textContent); });
$("#savePhraseBtn").addEventListener("click", () => {
  const phrase = $("#phraseText").textContent.replace(/[“”"]/g, "");
  if (!state.saved.includes(phrase)) { state.saved.push(phrase); localStorage.setItem("lilySavedPhrases", JSON.stringify(state.saved)); toast("Phrase saved to your learning space ♡"); }
  else toast("This phrase is already saved.");
});
$$(".nav-item").forEach(b => b.addEventListener("click", () => {
  $$(".nav-item").forEach(x => x.classList.toggle("active", x === b));
  if (b.dataset.view === "saved") {
    const phrases = JSON.parse(localStorage.getItem("lilySavedPhrases") || "[]");
    toast(phrases.length ? `Saved phrases: ${phrases.join(" • ")}` : "No saved phrases yet. Save a phrase from the card!");
  } else if (b.dataset.view === "progress") toast(`You've sent ${state.count} messages in this browser. Keep it up!`);
  $("#sidebar").classList.remove("open");
}));
$("#menuBtn").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); state.installPrompt = e; $("#installBtn").hidden = false; });
$("#installBtn").addEventListener("click", async () => {
  if (!state.installPrompt) { toast("In Chrome, open the menu and choose Install app or Add to Home screen."); return; }
  state.installPrompt.prompt(); await state.installPrompt.userChoice; state.installPrompt = null; $("#installBtn").hidden = true;
});
if (!isNative && "serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
setupRecognition();

$("#geminiKey").value = cfg.key; $("#geminiModel").value = cfg.model; $("#geminiBase").value = localStorage.getItem("lilyGeminiBase") || "";
$("#saveApiBtn").addEventListener("click", () => {
  localStorage.setItem("lilyGeminiKey", $("#geminiKey").value.trim());
  localStorage.setItem("lilyGeminiModel", $("#geminiModel").value.trim() || "gemini-2.5-flash");
  localStorage.setItem("lilyGeminiBase", $("#geminiBase").value.trim());
  toast("Saved ✓");
});
if (!cfg.key) setTimeout(() => settingsDialog.showModal(), 600);
