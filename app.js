(function () {
  "use strict";

  var STORAGE_KEY = "oura_display_proxy_v1";
  var CACHE_KEY = "oura_display_proxy_cache_v1";
  var SCREENS = {};

  var demoData = {
    mode: "demo",
    updatedAt: null,
    readiness: { score: 82, date: "Demo", temperature: "+0.1 C", recovery: "Good" },
    sleep: { score: 91, duration: 27720, hrv: 58, restingHr: 49, efficiency: 88 },
    activity: { score: 78, steps: 8200, activeCalories: 490, equivalentWalkingDistance: 6.4 },
    trend: [75, 78, 80, 82, 77, 84, 82],
    ring: { battery: "Unknown" }
  };

  var state = {
    currentScreen: "dashboard",
    history: [],
    proxyUrl: "",
    pin: "",
    data: demoData,
    toastTimer: null
  };

  function $(id) {
    return document.getElementById(id);
  }

  function collectScreens() {
    document.querySelectorAll(".screen").forEach(function (screen) {
      SCREENS[screen.id] = screen;
    });
  }

  function showToast(message) {
    var toast = $("toast");
    toast.textContent = message;
    toast.classList.add("visible");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      toast.classList.remove("visible");
    }, 3200);
  }

  function escapeHtml(text) {
    return String(text == null ? "" : text).replace(/[&<>"']/g, function (char) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "\"": "&quot;",
        "'": "&#039;"
      }[char];
    });
  }

  function saveSettings() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      proxyUrl: state.proxyUrl,
      pin: state.pin
    }));
  }

  function loadSettings() {
    try {
      var saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      state.proxyUrl = saved.proxyUrl || "";
      state.pin = saved.pin || "";
      var cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
      if (cached) state.data = cached;
    } catch (error) {
      state.data = demoData;
    }
  }

  function saveCache(data) {
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  }

  function consumeConnectionFromHash() {
    var hash = window.location.hash || "";
    if (!hash) return;
    var params = new URLSearchParams(hash.replace(/^#/, ""));
    var proxy = params.get("proxy");
    var pin = params.get("pin");
    if (!proxy && !pin) return;
    if (proxy) state.proxyUrl = proxy.trim();
    if (pin) state.pin = pin.trim();
    saveSettings();
    history.replaceState(null, "", window.location.pathname + window.location.search);
    showToast("Proxy settings saved");
  }

  function focusFirst(screen) {
    var first = screen.querySelector(".focusable:not([disabled])");
    if (first) first.focus();
  }

  function navigateTo(screenId, addHistory) {
    if (addHistory !== false && state.currentScreen && state.currentScreen !== screenId) {
      state.history.push(state.currentScreen);
    }
    Object.keys(SCREENS).forEach(function (id) {
      SCREENS[id].classList.toggle("hidden", id !== screenId);
    });
    state.currentScreen = screenId;
    onScreenEnter(screenId);
    focusFirst(SCREENS[screenId]);
  }

  function navigateBack() {
    navigateTo(state.history.pop() || "dashboard", false);
  }

  function visibleFocusables() {
    var screen = SCREENS[state.currentScreen];
    return Array.prototype.slice.call(screen.querySelectorAll(".focusable:not([disabled])"))
      .filter(function (el) { return el.offsetParent !== null; });
  }

  function moveFocus(direction) {
    var focusables = visibleFocusables();
    if (!focusables.length) return;
    var index = focusables.indexOf(document.activeElement);
    var next;
    if (index === -1) {
      next = 0;
    } else if (direction === "up" || direction === "left") {
      next = index === 0 ? focusables.length - 1 : index - 1;
    } else {
      next = index === focusables.length - 1 ? 0 : index + 1;
    }
    focusables[next].focus();
    focusables[next].scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }

  function loadOuraData() {
    if (!state.proxyUrl || !state.pin) {
      state.data = demoData;
      renderDashboard();
      $("status-line").textContent = "Setup needed";
      showToast("Enter proxy URL and PIN");
      return Promise.resolve();
    }

    $("status-line").textContent = "Refreshing...";
    return fetch(cleanProxyUrl(state.proxyUrl) + "/summary", {
      method: "GET",
      headers: {
        "X-App-Pin": state.pin
      }
    }).then(function (response) {
      return response.json().then(function (body) {
        if (!response.ok || !body.ok) {
          throw new Error(body.error || "Proxy request failed");
        }
        return body;
      });
    }).then(function (body) {
      state.data = Object.assign({ updatedAt: body.updatedAt }, body.summary || demoData);
      saveCache(state.data);
      renderDashboard();
      showToast(body.failures && body.failures.length ? "Oura partial update" : "Oura updated");
    }).catch(function (error) {
      renderDashboard();
      $("status-line").textContent = "Proxy error";
      showToast(error.message || "Proxy error");
    });
  }

  function cleanProxyUrl(url) {
    return String(url || "").trim().replace(/\/+$/, "");
  }

  function renderDashboard() {
    var data = state.data || demoData;
    var readinessScore = valueOr(data.readiness.score, "--");
    var scoreNumber = Number(data.readiness.score || 0);

    $("readiness-score").textContent = readinessScore;
    $("readiness-ring").style.setProperty("--score-angle", Math.round(scoreNumber * 3.6) + "deg");
    $("readiness-ring").style.background =
      "radial-gradient(circle at center, #101816 57%, transparent 58%), conic-gradient(" +
      scoreColor(scoreNumber) + " var(--score-angle), rgba(255,255,255,.09) 0)";

    $("sleep-score").textContent = valueOr(data.sleep.score, "--");
    $("sleep-detail").textContent = secondsToHours(data.sleep.duration);
    $("hrv-value").textContent = valueOr(data.sleep.hrv, "--");
    $("steps-value").textContent = shortNumber(data.activity.steps);
    $("activity-score").textContent = "Activity " + valueOr(data.activity.score, "--");

    var live = data.mode === "live";
    $("status-line").textContent = live ? ("Updated " + formatTime(data.updatedAt)) : (state.proxyUrl ? "Ready to refresh" : "Setup needed");
    $("headline").textContent = live ? readinessHeadline(scoreNumber) : "Balanced recovery";
    $("subhead").textContent = live ? ("Temp " + valueOr(data.readiness.temperature, "--") + " | RHR " + valueOr(data.sleep.restingHr, "--")) : "Connect the proxy to show live Oura data.";
    renderTrend(data.trend || []);
  }

  function scoreColor(score) {
    if (score >= 85) return "#34e7a4";
    if (score >= 70) return "#e7c65f";
    return "#ff9c5b";
  }

  function secondsToHours(seconds) {
    if (!seconds && seconds !== 0) return "--";
    var h = Math.floor(seconds / 3600);
    var m = Math.round((seconds % 3600) / 60);
    return h + "h " + String(m).padStart(2, "0") + "m";
  }

  function shortNumber(value) {
    if (value == null) return "--";
    if (value >= 1000) return (value / 1000).toFixed(value >= 10000 ? 0 : 1) + "k";
    return String(value);
  }

  function valueOr(value, fallback) {
    return value == null || value === "" ? fallback : value;
  }

  function formatTime(iso) {
    if (!iso) return "now";
    return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }

  function readinessHeadline(score) {
    if (!score) return "Latest Oura data";
    if (score >= 85) return "Strong recovery";
    if (score >= 70) return "Steady today";
    return "Take it easy";
  }

  function renderTrend(values) {
    var bars = $("trend-bars");
    bars.innerHTML = "";
    var clean = values.length ? values : demoData.trend;
    var avg = Math.round(clean.reduce(function (sum, v) { return sum + Number(v || 0); }, 0) / clean.length);
    $("trend-label").textContent = avg >= 85 ? "High" : avg >= 70 ? "Stable" : "Low";

    clean.slice(-7).forEach(function (value) {
      var bar = document.createElement("div");
      var height = Math.max(8, Math.min(44, Math.round(Number(value || 0) * 0.44)));
      bar.className = "trend-bar";
      bar.style.height = height + "px";
      bar.style.background = "linear-gradient(180deg, " + scoreColor(Number(value || 0)) + ", #178a6a)";
      bars.appendChild(bar);
    });
  }

  function renderDetail(type) {
    var data = state.data || demoData;
    var items;
    if (type === "activity") {
      $("detail-title").textContent = "Activity";
      $("detail-date").textContent = data.readiness.date || "Latest data";
      items = [
        ["Activity score", valueOr(data.activity.score, "--")],
        ["Steps", shortNumber(data.activity.steps)],
        ["Active calories", valueOr(data.activity.activeCalories, "--")],
        ["Walk distance", formatDistance(data.activity.equivalentWalkingDistance)]
      ];
    } else {
      $("detail-title").textContent = "Sleep";
      $("detail-date").textContent = data.readiness.date || "Latest data";
      items = [
        ["Sleep score", valueOr(data.sleep.score, "--")],
        ["Sleep duration", secondsToHours(data.sleep.duration)],
        ["HRV average", valueOr(data.sleep.hrv, "--") + " ms"],
        ["Resting HR", valueOr(data.sleep.restingHr, "--") + " bpm"],
        ["Efficiency", valueOr(data.sleep.efficiency, "--") + "%"]
      ];
    }

    $("detail-list").innerHTML = items.map(function (item) {
      return "<article class=\"detail-card focusable\" tabindex=\"0\"><span>" +
        escapeHtml(item[0]) + "</span><strong>" + escapeHtml(item[1]) + "</strong></article>";
    }).join("");
  }

  function formatDistance(value) {
    if (value == null) return "--";
    var km = Number(value) / 1000;
    if (Number.isNaN(km)) return String(value);
    return km.toFixed(1) + " km";
  }

  function saveConnectionFromInput() {
    var proxyUrl = $("proxy-input").value.trim();
    var pin = $("pin-input").value.trim();
    if (!proxyUrl || !pin) {
      showToast("Enter URL and PIN");
      return;
    }
    state.proxyUrl = proxyUrl;
    state.pin = pin;
    saveSettings();
    showToast("Connection saved");
    navigateTo("dashboard", false);
    loadOuraData();
  }

  function clearConnection() {
    state.proxyUrl = "";
    state.pin = "";
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(CACHE_KEY);
    $("proxy-input").value = "";
    $("pin-input").value = "";
    state.data = demoData;
    renderDashboard();
    showToast("Connection cleared");
  }

  function handleAction(action) {
    switch (action) {
      case "refresh":
        loadOuraData();
        break;
      case "setup":
        navigateTo("setup", true);
        break;
      case "save-connection":
        saveConnectionFromInput();
        break;
      case "clear-connection":
        clearConnection();
        break;
      case "sleep":
        renderDetail("sleep");
        navigateTo("detail", true);
        break;
      case "activity":
        renderDetail("activity");
        navigateTo("detail", true);
        break;
      case "back":
        navigateBack();
        break;
    }
  }

  function onScreenEnter(screenId) {
    if (screenId === "setup") {
      $("proxy-input").value = state.proxyUrl;
      $("pin-input").value = state.pin;
      $("setup-status").textContent = state.proxyUrl ? "Proxy saved on this device" : "Oura token stays in Worker secrets";
    }
  }

  function setupEvents() {
    document.addEventListener("click", function (event) {
      var actionEl = event.target.closest("[data-action]");
      if (actionEl) handleAction(actionEl.dataset.action);
    });

    document.addEventListener("keydown", function (event) {
      var active = document.activeElement;
      var isText = active && (active.tagName === "TEXTAREA" || active.tagName === "INPUT");
      if (isText && event.key !== "Escape" && event.key !== "Enter") return;

      switch (event.key) {
        case "ArrowUp":
          moveFocus("up");
          event.preventDefault();
          break;
        case "ArrowDown":
          moveFocus("down");
          event.preventDefault();
          break;
        case "ArrowLeft":
          moveFocus("left");
          event.preventDefault();
          break;
        case "ArrowRight":
          moveFocus("right");
          event.preventDefault();
          break;
        case "Enter":
          if (active && active.classList.contains("focusable")) active.click();
          event.preventDefault();
          break;
        case "Escape":
          navigateBack();
          event.preventDefault();
          break;
      }
    });
  }

  function registerWorker() {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("sw.js").catch(function (error) {
      console.warn("Service worker registration failed", error);
    });
  }

  function init() {
    collectScreens();
    loadSettings();
    setupEvents();
    consumeConnectionFromHash();
    registerWorker();
    document.body.classList.add("app-ready");
    navigateTo("dashboard", false);
    renderDashboard();
    if (state.proxyUrl && state.pin) loadOuraData();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
