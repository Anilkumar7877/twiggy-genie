const $ = (id) => document.getElementById(id),
  form = $("settings"),
  dialog = form.closest("dialog"),
  feed = $("feed");
let token = sessionStorage.token,
  current,
  spoken = false,
  watch,
  busy = false;
const defaults = { city: "Bengaluru", diet: "veg", allergens: [], budget: 500 };
async function api(path, body, onChunk) {
  const r = await fetch("/api/" + path, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw Error((await r.json()).error || "Please retry");
  if (!onChunk) return r.json();
  let buffer = "",
    result;
  for await (const chunk of r.body.pipeThrough(new TextDecoderStream())) {
    const rows = (buffer + chunk).split("\n");
    buffer = rows.pop();
    for (const row of rows) {
      const data = JSON.parse(row);
      if (data.reply) result = data;
      else onChunk(data);
    }
  }
  return result;
}
function node(parent, tag, text, cls = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = cls;
  parent.append(el);
  return el;
}
function button(parent, text, fn) {
  const b = node(parent, "button", text);
  b.onclick = fn;
  return b;
}
function render(c) {
  current = c;
  const p = c.profile;
  $("locationBtn").textContent = p.city + " ⌄";
  $("account").textContent = sessionStorage.member ? "Profile" : "Sign in";
  $("signup").hidden = !!sessionStorage.member;
  $("prefs").textContent = [
    p.address || p.city,
    p.diet,
    "₹" + p.budget + " limit",
    p.allergens.length ? "Avoid " + p.allergens.join(", ") : "No allergies set",
  ].join(" · ");
  $("count").textContent = c.items.reduce((s, d) => s + d.quantity, 0);
  const lines = $("lines");
  lines.replaceChildren();
  if (!c.items.length)
    lines.innerHTML =
      '<div class="empty"><svg width="94" height="84" viewBox="0 0 94 84" fill="none" stroke="#8a785f" stroke-width="2.3" stroke-linejoin="round"><ellipse cx="47" cy="75" rx="40" ry="5" stroke="none" fill="#f3ebe0"/><path d="M22 24h50l6 48H16Z" fill="#fff0d4"/><path d="M36 30V18a11 11 0 0 1 22 0v12M37 49q10 13 20 0M33 40v4m27-4v4" stroke-linecap="round"/></svg>Nothing in your bag yet</div>';
  for (const d of c.items) {
    const row = node(lines, "div", d.name + " · ₹" + d.price, "line");
    node(row, "br", "");
    const adjust = async (n) => {
      if (busy) return;
      try {
        render(
          await api("add_to_cart", {
            dish_id: d.id,
            quantity: n || 1,
            action: n ? "set" : "remove",
          }),
        );
      } catch (e) {
        node(feed, "div", e.message, "bot");
      }
    };
    button(row, "−", () => adjust(d.quantity - 1));
    node(row, "span", d.quantity);
    button(row, "+", () => adjust(d.quantity + 1));
  }
  $("total").textContent = c.total
    ? "Total ₹" + c.total + " · " + c.eta_minutes + " min"
    : "";
  if (c.total)
    button($("total"), "Review order", () => send("preview")).className =
      "primary";
}
function settings(which) {
  form.reset();
  form.dataset.path = which;
  const auth = which === "login" || which === "signup";
  const title =
    which === "login"
      ? "Sign in"
      : which === "signup"
        ? "Sign up"
        : "Delivery profile";
  $("formTitle").textContent = title;
  $("submitSettings").textContent = auth
    ? title
    : which === "profile" && current?.items.length
      ? "Save and clear cart"
      : "Save preferences";
  $("credentials").hidden = !auth;
  $("details").hidden = which === "login";
  $("logout").hidden = auth || !token;
  $("logout").textContent = sessionStorage.member
    ? "Sign out"
    : "End guest session";
  form.elements.password.autocomplete =
    which === "signup" ? "new-password" : "current-password";
  for (const el of form.querySelectorAll("input,select"))
    el.disabled = !!el.closest("[hidden]");
  for (const [key, value] of Object.entries(current?.profile || defaults))
    if (form.elements[key]) form.elements[key].value = value;
  $("error").textContent = "";
  dialog.showModal();
  if (auth) form.elements.email.focus();
}
$("signup").onclick = () => settings("signup");
$("edit").onclick = () => settings(token ? "profile" : "eval/token");
const picker = $("cityPicker");
$("cancelCity").onclick = () => picker.close();
$("locationBtn").onclick = () => {
  const options = $("cityOptions"),
    save = $("saveCity");
  options.replaceChildren();
  $("cityNote").textContent =
    "Changing city clears your cart and resets your delivery address.";
  save.disabled = true;
  for (const { value } of form.elements.city.options) {
    const choice = button(options, value, () => {
      for (const item of options.children)
        item.setAttribute("aria-pressed", String(item === choice));
      save.disabled = value === current.profile.city;
    });
    choice.setAttribute("aria-pressed", String(value === current.profile.city));
  }
  picker.showModal();
};
$("saveCity").onclick = async () => {
  const city = $("cityOptions").querySelector(
    "[aria-pressed=true]",
  ).textContent;
  $("saveCity").disabled = true;
  try {
    if (token) await api("profile", { city });
    else
      sessionStorage.token = (
        await api("eval/token", { ...defaults, city })
      ).token;
    location.reload();
  } catch (error) {
    $("cityNote").textContent = error.message;
    $("saveCity").disabled = false;
  }
};
$("account").onclick = () =>
  settings(sessionStorage.member ? "profile" : "login");
$("close").onclick = () => dialog.close();
const browseDialog = $("browseDialog"),
  filterForm = $("filterForm"),
  browseResults = $("browseResults"),
  browseStatus = $("browseStatus");
$("closeBrowse").onclick = () => browseDialog.close();
function activeFilters() {
  const f = new FormData(filterForm),
    filters = {};
  if (f.get("query")?.trim()) filters.query = f.get("query").trim();
  if (f.get("cuisine")) filters.cuisine = f.get("cuisine");
  if (f.get("max_price")) filters.max_price = Number(f.get("max_price"));
  if (f.get("min_rating")) filters.min_rating = Number(f.get("min_rating"));
  if (f.get("max_eta")) filters.max_eta = Number(f.get("max_eta"));
  if (filterForm.elements.veg.checked) filters.veg = true;
  if (filterForm.elements.jain.checked) filters.jain = true;
  return filters;
}
async function ensureToken() {
  if (!token)
    sessionStorage.token = token = (await api("eval/token", current.profile))
      .token;
}
async function runSearch() {
  browseStatus.textContent = "Searching open restaurants…";
  browseResults.replaceChildren();
  try {
    await ensureToken();
    const filters = activeFilters();
    const { restaurants } = await api("search_restaurants", filters);
    browseStatus.textContent = restaurants.length
      ? `${restaurants.length} open restaurant${restaurants.length === 1 ? "" : "s"} in ${current.profile.city}`
      : `No open restaurants in ${current.profile.city} match these filters.`;
    for (const r of restaurants) {
      const card = node(browseResults, "div", "", "browseCard");
      const info = node(card, "div", "");
      node(info, "div", r.name);
      node(
        info,
        "small",
        `${r.cuisine} · ★ ${r.rating} · ${r.eta_minutes} min · from ₹${r.min_price}`,
      );
      button(card, "View menu", () => openMenu(r, filters)).className =
        "browseAction";
    }
  } catch (e) {
    browseStatus.textContent = e.message;
  }
}
async function openMenu(r, filters) {
  browseStatus.textContent = `Loading ${r.name} menu…`;
  browseResults.replaceChildren();
  try {
    const menuArgs = { restaurant_id: r.id };
    for (const k of ["query", "max_price", "max_eta", "veg", "jain"])
      if (filters[k] !== undefined) menuArgs[k] = filters[k];
    const { dishes } = await api("get_menu", menuArgs);
    browseStatus.textContent = `${r.name} · ${dishes.length} eligible dish${dishes.length === 1 ? "" : "es"}`;
    const back = button(browseResults, "← Back to restaurants", runSearch);
    back.className = "browseAction";
    for (const d of dishes) {
      const card = node(browseResults, "div", "", "browseCard");
      const info = node(card, "div", "");
      node(info, "div", `${d.name} · ₹${d.price}`);
      node(
        info,
        "small",
        `${d.veg_type}${d.jain_friendly ? " · Jain" : ""} · Spice ${d.spice_level}/5 · ${d.eta_minutes} min`,
      );
      button(card, "Add", async () => {
        try {
          render(
            await api("add_to_cart", {
              dish_id: d.id,
              quantity: 1,
              action: "add",
            }),
          );
          browseStatus.textContent = `Added ${d.name} to your cart.`;
        } catch (e) {
          browseStatus.textContent = e.message;
        }
      }).className = "browseAction";
    }
  } catch (e) {
    browseStatus.textContent = e.message;
  }
}
$("browseBtn").onclick = () => {
  browseDialog.showModal();
  runSearch();
};
filterForm.onsubmit = (e) => {
  e.preventDefault();
  runSearch();
};
$("logout").onclick = async () => {
  try {
    await api("logout", {});
  } finally {
    sessionStorage.clear();
    location.reload();
  }
};
form.onsubmit = async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form)),
    path = form.dataset.path;
  if (path !== "login") {
    if (!data.address) delete data.address;
    data.budget = Number(data.budget) || 500;
    data.allergens = (data.allergens || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  try {
    const result = await api(path, data);
    if (result.token) {
      sessionStorage.token = result.token;
      sessionStorage.member = path === "eval/token" ? "" : "1";
    }
    location.reload();
  } catch (e) {
    $("error").textContent = e.message;
  }
};
function scroll() {
  feed.scrollTop = feed.scrollHeight;
}
function track(order) {
  watch?.abort();
  const controller = new AbortController();
  watch = controller;
  let last = "";
  function update(o) {
    if (last === o.status) return;
    last = o.status;
    $("orders").textContent = "Order · " + last.replaceAll("_", " ");
    node(feed, "div", $("orders").textContent, "bot");
    scroll();
  }
  update(order);
  async function listen() {
    while (
      !controller.signal.aborted &&
      !["DELIVERED", "CANCELLED"].includes(last)
    ) {
      const res = await fetch("/api/events", {
        headers: { Authorization: "Bearer " + token },
        signal: controller.signal,
      });
      if (!res.ok) return;
      let buffer = "";
      for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
        const lines = (buffer + chunk).split("\n");
        buffer = lines.pop();
        for (const line of lines)
          if (line.startsWith("data: ")) update(JSON.parse(line.slice(6)));
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  listen().catch(() => {});
}
async function send(text) {
  if (busy || activeMic?.finish || !text.trim()) return;
  const readReply = spoken && text === $("prompt").value;
  spoken = false;
  stopListening();
  busy = true;
  feed.querySelector(".choices")?.remove();
  $("send").disabled = true;
  $("prompt").value = "";
  $("intro")?.remove();
  node(feed, "div", text, "me");
  const details = node(feed, "details", ""),
    summary = node(details, "summary", "Checking your preferences…");
  const answer = node(feed, "div", "", "bot");
  scroll();
  let calls = 0;
  try {
    if (!token)
      sessionStorage.token = token = (await api("eval/token", current.profile))
        .token;
    const r = await api("chat", { text }, (data) => {
      if (data.call) {
        summary.textContent =
          ++calls + (calls === 1 ? " tool call" : " tool calls");
        node(
          details,
          "div",
          data.call.name + " " + JSON.stringify(data.call.args),
        );
      } else answer.textContent += data.word;
      scroll();
    });
    render(r.cart);
    const options =
      r.choices ||
      (["preview", "retry", "double"].includes(r.kind) ? ["Yes", "No"] : []);
    if (options.length) {
      const group = node(feed, "div", "", "choices");
      for (const option of options) button(group, option, () => send(option));
      scroll();
    }
    if (r.order) track(r.order);
    if (readReply && !activeMic && window.speechSynthesis)
      speechSynthesis.speak(new SpeechSynthesisUtterance(r.reply));
  } catch (e) {
    answer.textContent = e.message;
    summary.textContent = "Request failed";
  }
  busy = false;
  $("send").disabled = !!activeMic?.finish;
  scroll();
}
$("compose").onsubmit = (e) => {
  e.preventDefault();
  send($("prompt").value);
};
const hour = new Date().getHours();
$("timely").textContent =
  hour < 11
    ? "Idli for breakfast"
    : hour < 16
      ? "Paneer for lunch"
      : hour < 19
        ? "Street food"
        : "Mild dinner";
$("ideas").onclick = (e) => {
  if (e.target.tagName === "BUTTON") send(e.target.textContent);
};
const dictationLanguage = $("dictationLanguage");
dictationLanguage.value = localStorage.getItem("dictationLanguage") === "en-IN" ? "en-IN" : "hi-IN";
dictationLanguage.onchange = () => localStorage.setItem("dictationLanguage",dictationLanguage.value);
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
$("voice").hidden = !Speech;
let activeMic;
const draft = $("prompt");
function stopListening(message = "") {
  $("send").disabled = busy;
  const mic = activeMic;
  activeMic = null;
  mic?.abort();
  $("voiceBar").hidden = !message;
  $("voiceBar").classList.remove("listening");
  $("voiceStatus").textContent = message;
  $("voice").setAttribute("aria-pressed", "false");
}
draft.addEventListener("input", () => {
  stopListening();
  if (!draft.value) spoken = false;
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopListening();
});
$("voice").onclick = () => {
  if (activeMic) return finishListening();
  window.speechSynthesis?.cancel();
  if (useCloud) return cloudDictation();
  browserDictation();
};
function browserDictation(label = "Listening · auto-detect Hindi & English") {
  let prefix = draft.value.trimEnd();
  let rec;
  const session = (activeMic = {
    abort() {
      rec?.abort();
    },
    finish() {
      stopListening();
    },
  });
  $("voiceBar").hidden = false;
  $("voiceStatus").textContent = "Starting microphone…";
  $("voice").setAttribute("aria-pressed", "true");
  function startRecognition() {
    if (activeMic !== session) return;
    const mic = (rec = new Speech());
    mic.lang = dictationLanguage.value;
    mic.continuous = true;
    mic.interimResults = true;
    mic.onstart = () => {
      if (activeMic !== session || rec !== mic) return;
      $("voiceBar").classList.add("listening");
      $("voiceStatus").textContent = label;
    };
    mic.onend = () => {
      if (activeMic !== session || rec !== mic) return;
      // Keep live transcription active after pauses until the user turns mic off.
      prefix = draft.value.trimEnd();
      startRecognition();
    };
    mic.onerror = (event) => {
      if (activeMic !== session || rec !== mic) return;
      if (event.error === "no-speech") return;
      stopListening(
        event.error === "not-allowed"
          ? "Allow microphone access to dictate."
          : "Dictation stopped. Tap the mic to try again.",
      );
    };
    mic.onresult = (e) => {
      if (activeMic !== session || rec !== mic) return;
      const words = Array.from(e.results, (result) =>
        result[0].transcript.trim(),
      ).filter(Boolean);
      if (!words.length) return;
      spoken = true;
      const text = [prefix, ...words].filter(Boolean).join(" ");
      draft.value = text.slice(0, draft.maxLength);
      draft.scrollLeft = draft.scrollWidth;
      if (text.length >= draft.maxLength)
        stopListening("Message limit reached. Review your draft.");
    };
    try {
      mic.start();
    } catch {
      stopListening("Couldn’t start dictation. Please try again.");
    }
  }
  startRecognition();
}
// Capture audio continuously for Sarvam auto-detection and run browser
// interim text in parallel for instant live feedback in the text box.
async function pcm16(chunks) {
  const bytes = await new Blob(chunks).arrayBuffer();
  const decoder = new OfflineAudioContext(1, 1, 16000);
  const audio = await decoder.decodeAudioData(bytes);
  const samples = audio.getChannelData(0).subarray(0, 480000);
  const view = new DataView(new ArrayBuffer(samples.length * 2));
  for (let i = 0; i < samples.length; i++)
    view.setInt16(i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  return view.buffer;
}
let useCloud = false;
if (
  window.MediaRecorder &&
  navigator.mediaDevices?.getUserMedia &&
  window.OfflineAudioContext
) {
  fetch("/api/voice")
    .then((r) => r.json())
    .then(({ enabled }) => {
      if (!enabled) return;
      useCloud = true;
      $("voice").hidden = false;
      $("voice").title =
        "Live voice transcription (auto-detects Hindi, English & Hinglish)";
      $("voiceNotice").hidden = false;
    })
    .catch(() => {});
}
async function cloudDictation() {
  let prefix = draft.value.trimEnd();
  const controller = new AbortController();
  let guest,
    previewBusy = false,
    offset = 0,
    previewText = "";
  async function recognize(body, preview = false) {
    if (!token) {
      guest ??= api("eval/token", current.profile);
      const result = await guest;
      if (session !== activeMic) return;
      sessionStorage.token = token = result.token;
    }
    const response = await fetch("/api/transcribe?language="+dictationLanguage.value, {
      method: "POST",
      signal: AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(preview ? 5000 : 16000),
      ]),
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/octet-stream",
      },
      body,
    });
    if (!response.ok) throw Error();
    return (await response.json()).transcript?.trim();
  }
  let stream,
    recorder,
    backup,
    rotateTimer,
    partial = "",
    finishing = false,
    rotating = false;
  const release = () => {
    clearTimeout(rotateTimer);
    backup?.abort();
    stream?.getTracks().forEach((t) => t.stop());
  };
  const session = (activeMic = {
    abort() {
      controller.abort();
      release();
    },
    finish() {
      if (!recorder || finishing) return stopListening();
      finishing = true;
      $("send").disabled = true;
      $("voiceStatus").textContent = "Finalizing transcript…";
      clearTimeout(rotateTimer);
      recorder.stop();
      release();
    },
  });
  const write = (words) => {
    if (activeMic !== session) return;
    spoken = true;
    draft.value = [prefix, words]
      .filter(Boolean)
      .join(" ")
      .slice(0, draft.maxLength);
    draft.scrollLeft = draft.scrollWidth;
  };
  const fallback = () => {
    if (activeMic !== session) return;
    useCloud = false;
    $("voiceNotice").hidden = true;
    $("voice").title = "Live voice transcription";
    $("voice").hidden = !Speech;
    if (partial || previewText) {
      write(partial || previewText);
      stopListening();
    } else if (Speech) {
      stopListening();
      browserDictation("Listening · browser speech");
    } else stopListening("Voice unavailable. Please type your message.");
  };
  $("voiceBar").hidden = false;
  $("voiceStatus").textContent = "Starting microphone…";
  $("voice").setAttribute("aria-pressed", "true");
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1 },
    });
    if (session !== activeMic) return release();
    function startSegment() {
      if (session !== activeMic || finishing) return;
      const chunks = [];
      offset = 0;
      previewText = "";
      rotating = false;
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = async (e) => {
        chunks.push(e.data);
        if (finishing || rotating || session !== activeMic || previewBusy)
          return;
        previewBusy = true;
        try {
          // Decode with container header intact, upload only new samples.
          const audio = await pcm16(chunks);
          if (
            finishing ||
            rotating ||
            session !== activeMic ||
            audio.byteLength - offset < 32000
          )
            return;
          const start = offset;
          offset = audio.byteLength;
          const words = await recognize(audio.slice(start), true);
          if (!words || finishing || rotating || session !== activeMic) return;
          previewText = [previewText, words].filter(Boolean).join(" ");
          write(previewText);
        } catch {
          // Some browsers only decode a complete recording. Keep interim text.
        } finally {
          previewBusy = false;
        }
      };
      recorder.onerror = fallback;
      recorder.onstop = async () => {
        if (session !== activeMic) return;
        const wasRotating = rotating && !finishing;
        if (!wasRotating) release();
        try {
          const body = await pcm16(chunks);
          if (session !== activeMic) return;
          const transcript = await recognize(body);
          if (!transcript?.trim()) throw Error();
          if (session !== activeMic) return;
          write(transcript);
          if (wasRotating) {
            prefix = draft.value.trimEnd();
            partial = "";
            if (draft.value.length >= draft.maxLength)
              return stopListening("Message limit reached. Review your draft.");
            startSegment();
            return;
          }
          stopListening(
            draft.value.length === draft.maxLength
              ? "Message limit reached. Review your draft."
              : "",
          );
        } catch {
          if (wasRotating) {
            prefix = draft.value.trimEnd();
            partial = "";
            startSegment();
          } else fallback();
        }
      };
      recorder.start(1400);
      rotateTimer = setTimeout(() => {
        if (session !== activeMic || finishing || !recorder) return;
        rotating = true;
        recorder.stop();
      }, 25000);
    }
    startSegment();
    $("voiceBar").classList.add("listening");
    $("voiceStatus").textContent =
      "Listening · Tap mic to stop";
    function startBackup() {
      if (!Speech || finishing || activeMic !== session) return;
      try {
        backup = new Speech();
        backup.lang = dictationLanguage.value;
        backup.continuous = true;
        backup.interimResults = true;
        backup.onend = () => {
          if (!finishing && activeMic === session) startBackup();
        };
        backup.onresult = (e) => {
          if (finishing || activeMic !== session) return;
          partial = Array.from(e.results, (r) => r[0].transcript.trim())
            .join(" ")
            .trim();
          if (partial && !previewText) write(partial);
        };
        backup.start();
      } catch {
        backup = null;
      }
    }
    startBackup();
  } catch (e) {
    if (activeMic !== session) return;
    if (e.name === "NotAllowedError")
      stopListening("Allow microphone access to dictate.");
    else fallback();
  }
}
function finishListening() {
  if (activeMic?.finish) activeMic.finish();
  else stopListening();
}

render({ profile: defaults, items: [], total: 0 });
if (token)
  api("view_cart", {})
    .then(render)
    .catch((e) => {
      node(feed, "div", e.message, "bot");
      settings("login");
    });

