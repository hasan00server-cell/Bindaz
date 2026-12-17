/* Bindaz Chat website widget.
 * Usage: <script src="https://API_HOST/widget.js" data-key="CHANNEL_KEY" data-title="Chat with us" defer></script>
 */
(function () {
  var script = document.currentScript;
  if (!script) return;
  var key = script.getAttribute("data-key");
  var title = script.getAttribute("data-title") || "আমাদের সাথে চ্যাট করুন";
  var color = script.getAttribute("data-color") || "#2563eb";
  var api = new URL(script.src).origin;
  if (!key) return console.error("Bindaz Chat: data-key is missing");

  var storeKey = "bindaz_chat_" + key;
  var visitorId = localStorage.getItem(storeKey);
  if (!visitorId) {
    visitorId = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
    localStorage.setItem(storeKey, visitorId);
  }

  var css = "#bz-btn{position:fixed;right:20px;bottom:20px;width:56px;height:56px;border-radius:50%;border:0;background:" + color + ";color:#fff;font-size:26px;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.2);z-index:2147483000}" +
    "#bz-box{position:fixed;right:20px;bottom:88px;width:340px;max-width:calc(100vw - 40px);height:460px;max-height:calc(100vh - 120px);background:#fff;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.2);display:none;flex-direction:column;overflow:hidden;font-family:system-ui,'Noto Sans Bengali',sans-serif;z-index:2147483000}" +
    "#bz-head{background:" + color + ";color:#fff;padding:14px 16px;font-weight:600}" +
    "#bz-log{flex:1;overflow-y:auto;padding:12px;background:#f7f7f8}" +
    ".bz-m{max-width:80%;padding:8px 12px;border-radius:12px;margin:4px 0;white-space:pre-wrap;word-wrap:break-word;font-size:14px;line-height:1.4}" +
    ".bz-me{background:" + color + ";color:#fff;margin-left:auto;border-bottom-right-radius:4px}.bz-them{background:#fff;color:#111;border:1px solid #e5e7eb;border-bottom-left-radius:4px}" +
    "#bz-form{display:flex;border-top:1px solid #e5e7eb}#bz-in{flex:1;border:0;padding:12px;font-size:14px;outline:none}#bz-send{border:0;background:none;color:" + color + ";font-weight:600;padding:0 14px;cursor:pointer}";
  var style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  var btn = document.createElement("button");
  btn.id = "bz-btn";
  btn.setAttribute("aria-label", title);
  btn.textContent = "💬";
  var box = document.createElement("div");
  box.id = "bz-box";
  box.innerHTML = '<div id="bz-head"></div><div id="bz-log" aria-live="polite"></div><form id="bz-form"><input id="bz-in" autocomplete="off" placeholder="মেসেজ লিখুন..." /><button id="bz-send" type="submit">পাঠান</button></form>';
  document.body.appendChild(btn);
  document.body.appendChild(box);
  box.querySelector("#bz-head").textContent = title;
  var log = box.querySelector("#bz-log");
  var input = box.querySelector("#bz-in");

  var historyKey = storeKey + "_log";
  var history = [];
  try { history = JSON.parse(sessionStorage.getItem(historyKey) || "[]"); } catch (e) {}
  history.forEach(function (m) { render(m.text, m.me); });

  function render(text, me) {
    var d = document.createElement("div");
    d.className = "bz-m " + (me ? "bz-me" : "bz-them");
    d.textContent = text;
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
  }
  function add(text, me) {
    render(text, me);
    history.push({ text: text, me: me });
    sessionStorage.setItem(historyKey, JSON.stringify(history.slice(-50)));
  }

  btn.onclick = function () {
    var open = box.style.display === "flex";
    box.style.display = open ? "none" : "flex";
    if (!open) input.focus();
  };

  box.querySelector("#bz-form").onsubmit = function (e) {
    e.preventDefault();
    var text = input.value.trim();
    if (!text) return;
    input.value = "";
    add(text, true);
    fetch(api + "/widget/" + encodeURIComponent(key) + "/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitorId: visitorId, text: text }),
    }).catch(function () { add("দুঃখিত, মেসেজ যায়নি। আবার চেষ্টা করুন।", false); });
  };

  var s = document.createElement("script");
  s.src = api + "/socket.io/socket.io.js";
  s.onload = function () {
    var socket = window.io(api, { auth: { channelKey: key, visitorId: visitorId } });
    socket.on("reply", function (m) { add(m.text, false); });
  };
  document.head.appendChild(s);
})();
