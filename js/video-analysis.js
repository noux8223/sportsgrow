/*
 * Sports Grow 영상 분석 엔진 (프로토타입)
 * - OnForm의 분석 도구를 오픈 웹 API만으로 구현한 참조 구현입니다.
 * - 의존성 없음. 루트 화면 규칙과 같이 IIFE + "use strict" 입니다.
 * - window.VideoAnalysis.mount(container, options) 로 붙입니다.
 * - 주석은 영상에 굽지 않고 정규화 좌표 JSON으로 저장합니다.
 */
(function () {
  "use strict";

  var VERSION = "1.0.0";
  var NOTE_STORE_PREFIX = "sg.va.notes.";
  var DEFAULT_FPS = 30;

  /* ---------------------------------------------------------------- utils */

  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  function uid() {
    return "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function pad2(n) {
    return (n < 10 ? "0" : "") + n;
  }

  function fmtMs(ms) {
    var total = Math.max(0, ms);
    var s = Math.floor(total / 1000);
    var cs = Math.floor((total % 1000) / 10);
    return pad2(Math.floor(s / 60)) + ":" + pad2(s % 60) + "." + pad2(cs);
  }

  function hashKey(text) {
    var hash = 5381;
    for (var i = 0; i < text.length; i += 1) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
    return Math.abs(hash).toString(36);
  }

  function el(tag, className, attrs) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        if (key === "text") node.textContent = attrs[key];
        else if (key === "html") node.innerHTML = attrs[key];
        else if (key.slice(0, 2) === "on") node.addEventListener(key.slice(2), attrs[key]);
        else node.setAttribute(key, attrs[key]);
      });
    }
    return node;
  }

  function svgIcon(path) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + path + "</svg>";
  }

  var ICONS = {
    play: '<path d="M8 5l11 7-11 7z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M9 5v14M15 5v14"/>',
    stepBack: '<path d="M18 5v14L9 12z" fill="currentColor" stroke="none"/><path d="M6 5v14"/>',
    stepFwd: '<path d="M6 5v14l9-7z" fill="currentColor" stroke="none"/><path d="M18 5v14"/>',
    loop: '<path d="M17 3l3 3-3 3"/><path d="M20 6H8a5 5 0 0 0 0 10h1"/><path d="M7 21l-3-3 3-3"/><path d="M4 18h12a5 5 0 0 0 0-10h-1"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14M3 10h4M3 15h4M17 10h4M17 15h4"/>',
    compare: '<rect x="3" y="5" width="7" height="14" rx="1.5"/><rect x="14" y="5" width="7" height="14" rx="1.5"/>',
    undo: '<path d="M9 7L4 12l5 5"/><path d="M4 12h9a6 6 0 0 1 0 12"/>',
    trash: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/>',
    down: '<path d="M12 4v12"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/>',
    up: '<path d="M12 20V8"/><path d="M7 13l5-5 5 5"/><path d="M5 4h14"/>'
  };

  var TOOLS = [
    { id: "line", label: "선", icon: '<path d="M5 19L19 5"/>' },
    { id: "arrow", label: "화살표", icon: '<path d="M5 19L19 5"/><path d="M12 5h7v7"/>' },
    { id: "free", label: "자유", icon: '<path d="M4 16c4-9 6 2 9-4s3 6 7 1"/>' },
    { id: "free_arrow", label: "자유 화살표", icon: '<path d="M4 17c4-8 6 3 10-5"/><path d="M11 12h6v6"/>' },
    { id: "circle", label: "원", icon: '<circle cx="12" cy="12" r="7.5"/>' },
    { id: "box", label: "사각형", icon: '<rect x="4" y="6" width="16" height="12" rx="1.5"/>' },
    { id: "angle", label: "각도", icon: '<path d="M5 19l7-9 7 9"/>' },
    { id: "line_angle", label: "기울기", icon: '<path d="M4 18L20 8"/><path d="M4 18h9"/>' },
    { id: "text", label: "텍스트", icon: '<path d="M5 6h14"/><path d="M12 6v13"/>' }
  ];

  var COLORS = ["#ff3b30", "#ffd60a", "#34c759", "#0a84ff", "#ffffff"];

  var CSS = [
    ".va{--va-bg:#0b0f14;--va-panel:#121a23;--va-line:#1e2a36;--va-text:#e8eef5;--va-mute:#8698a9;",
    "--va-accent:#3ddc84;position:relative;color:var(--va-text);font-size:14px;line-height:1.45}",
    ".va *{box-sizing:border-box}",
    ".va-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px}",
    ".va-btn{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 11px;border-radius:8px;",
    "border:1px solid var(--va-line);background:#16202b;color:var(--va-text);font:inherit;font-size:13px;cursor:pointer}",
    ".va-btn:hover{background:#1c2836}",
    ".va-btn[aria-pressed='true']{border-color:var(--va-accent);background:rgba(61,220,132,.14);color:#c7f7dd}",
    ".va-btn:disabled{opacity:.45;cursor:not-allowed}",
    ".va-btn svg{width:16px;height:16px}",
    ".va-meta{margin-left:auto;display:flex;gap:12px;font-size:12px;color:var(--va-mute);flex-wrap:wrap}",
    ".va-meta b{color:#cddae6;font-weight:600}",
    ".va-stage{display:grid;gap:8px;grid-template-columns:1fr}",
    ".va-stage.va-compare{grid-template-columns:1fr 1fr}",
    ".va-pane{position:relative;border-radius:12px;overflow:hidden;background:#000;border:1px solid var(--va-line)}",
    ".va-frame{position:relative;width:100%;background:#000;touch-action:none}",
    ".va-frame video{display:block;width:100%;height:100%;object-fit:contain;background:#000}",
    ".va-frame canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair}",
    ".va-empty{position:absolute;inset:0;z-index:1;display:flex;align-items:center;justify-content:center;",
    "padding:24px;text-align:center;color:var(--va-mute);font-size:13px;background:#0d1319}",
    ".va-tag{position:absolute;top:8px;left:8px;z-index:2;padding:2px 8px;border-radius:999px;background:rgba(6,10,14,.72);",
    "font-size:11px;letter-spacing:.04em;color:#c4d3e0}",
    ".va-tools{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:10px;padding:8px;border-radius:10px;",
    "background:var(--va-panel);border:1px solid var(--va-line)}",
    ".va-tool{display:inline-flex;align-items:center;justify-content:center;width:36px;height:34px;border-radius:8px;",
    "border:1px solid transparent;background:#18232f;color:#c8d6e3;cursor:pointer}",
    ".va-tool svg{width:18px;height:18px}",
    ".va-tool[aria-pressed='true']{border-color:var(--va-accent);background:rgba(61,220,132,.16);color:#d3ffe7}",
    ".va-swatches{display:flex;gap:5px;margin-left:6px}",
    ".va-swatch{width:20px;height:20px;border-radius:50%;border:2px solid transparent;cursor:pointer;padding:0}",
    ".va-swatch[aria-pressed='true']{border-color:#fff;box-shadow:0 0 0 2px rgba(255,255,255,.25)}",
    ".va-sep{width:1px;height:22px;background:var(--va-line);margin:0 4px}",
    ".va-transport{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px;padding:8px;border-radius:10px;",
    "background:var(--va-panel);border:1px solid var(--va-line)}",
    ".va-range{flex:1 1 180px;min-width:140px;accent-color:#3ddc84}",
    ".va-time{font-variant-numeric:tabular-nums;font-size:12px;color:#cddae6;min-width:118px}",
    ".va-time span{color:var(--va-mute)}",
    ".va-select{height:32px;border-radius:8px;background:#18232f;color:var(--va-text);border:1px solid var(--va-line);",
    "font:inherit;font-size:12px;padding:0 6px}",
    ".va-notes{margin-top:10px;padding:10px;border-radius:10px;background:var(--va-panel);border:1px solid var(--va-line)}",
    ".va-notes h3{margin:0 0 8px;font-size:12px;letter-spacing:.04em;color:var(--va-mute);font-weight:600;text-transform:uppercase}",
    ".va-notelist{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;max-height:150px;overflow:auto}",
    ".va-notelist li{display:flex;align-items:center;gap:8px;font-size:12px;color:#c8d6e3}",
    ".va-note-time{font-variant-numeric:tabular-nums;color:#9fd0ff;cursor:pointer;background:none;border:0;padding:0;font:inherit}",
    ".va-note-tool{color:var(--va-mute)}",
    ".va-empty-note{color:var(--va-mute);font-size:12px}",
    ".va-voice{margin-top:10px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;color:var(--va-mute)}",
    ".va-voice audio{height:30px}",
    ".va-rec{color:#ff6b6b;font-weight:600}",
    ".va-textentry{position:absolute;z-index:5;min-width:120px;padding:4px 6px;border-radius:6px;border:1px solid #3ddc84;",
    "background:rgba(8,12,16,.92);color:#fff;font:inherit;font-size:13px}",
    ".va-toast{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);z-index:9;padding:8px 14px;border-radius:999px;",
    "background:rgba(10,16,22,.94);border:1px solid var(--va-line);font-size:12px;color:#dfeaf4;pointer-events:none}",
    "@media (max-width:720px){.va-stage.va-compare{grid-template-columns:1fr}.va-meta{width:100%;margin-left:0}}"
  ].join("");

  function injectStyles() {
    if (document.getElementById("va-style")) return;
    var style = document.createElement("style");
    style.id = "va-style";
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  /* ---------------------------------------------------------------- mount */

  function mount(root, options) {
    injectStyles();
    var opts = options || {};

    var state = {
      clipId: opts.clipId || null,
      clipName: "",
      fps: DEFAULT_FPS,
      fpsLocked: false,
      fpsSamples: [],
      durationMs: 0,
      notes: [],
      tool: "line",
      color: COLORS[0],
      width: 3,
      pinned: true,
      loop: false,
      compare: false,
      offsetMs: 0,
      drafting: null,
      voices: [],
      lastDrawTime: -1,
      dirty: true,
      rec: null,
      recStartMs: 0,
      chunks: []
    };

    var dom = buildDom(root, state);

    /* ------------------------------------------------------------ helpers */

    function activeVideo() {
      return dom.videoA;
    }

    function nowMs() {
      return Math.round((activeVideo().currentTime || 0) * 1000);
    }

    function frameIndex() {
      return Math.round((activeVideo().currentTime || 0) * state.fps);
    }

    function halfWindow() {
      return Math.max(16, 1000 / state.fps) * 0.75;
    }

    function toast(message) {
      var node = el("div", "va-toast", { text: message });
      dom.root.appendChild(node);
      window.setTimeout(function () {
        if (node.parentNode) node.parentNode.removeChild(node);
      }, 1600);
    }

    /* ------------------------------------------------------------- storage */

    function storeKey() {
      return NOTE_STORE_PREFIX + (state.clipId || "scratch");
    }

    function loadNotes() {
      state.notes = [];
      try {
        var raw = window.localStorage.getItem(storeKey());
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.notes)) state.notes = parsed.notes;
        }
      } catch (error) {
        state.notes = [];
      }
      renderNoteList();
    }

    function persistNotes() {
      try {
        window.localStorage.setItem(storeKey(), JSON.stringify({
          clipId: state.clipId,
          fps: state.fps,
          durationMs: state.durationMs,
          notes: state.notes
        }));
      } catch (error) {
        toast("저장 공간이 부족해 주석을 저장하지 못했습니다.");
      }
    }

    /* --------------------------------------------------------------- video */

    function loadFile(file, target) {
      if (!file) return;
      if (file.type && file.type.indexOf("video/") !== 0) {
        toast("영상 파일만 열 수 있습니다. (MP4/H.264 권장)");
        return;
      }
      var url = URL.createObjectURL(file);
      applySource(url, file.name, file.size, target);
    }

    function applySource(url, name, size, target) {
      var video = target === "b" ? dom.videoB : dom.videoA;
      video.src = url;
      video.load();
      if (target === "b") {
        dom.paneB.hidden = false;
        dom.paneBEmpty.hidden = true;
        setCompare(true);
        return;
      }
      state.clipName = name || "clip";
      state.clipId = state.clipId || "clip-" + hashKey(name + ":" + (size || 0));
      state.fpsSamples = [];
      state.notes = [];
      dom.empty.hidden = true;
      loadNotes();
      updateMeta();
    }

    function onMetadata() {
      var video = dom.videoA;
      var width = video.videoWidth || 16;
      var height = video.videoHeight || 9;
      dom.frameA.style.aspectRatio = width + " / " + height;
      state.durationMs = Math.round((video.duration || 0) * 1000);
      dom.scrub.max = String(Math.max(0, state.durationMs));
      dom.scrub.value = "0";
      if (!video.getVideoPlaybackQuality) {
        // No frame callback support: keep default fps.
      }
      updateMeta();
      render();
    }

    function sampleFps(mediaTime) {
      if (state.fpsLocked) return;
      var samples = state.fpsSamples;
      if (samples.length) {
        var delta = mediaTime - samples[samples.length - 1];
        if (delta > 0.0005 && delta < 0.5) {
          samples.push(mediaTime);
          if (samples.length > 40) samples.shift();
          var deltas = [];
          for (var i = 1; i < samples.length; i += 1) deltas.push(samples[i] - samples[i - 1]);
          deltas.sort(function (a, b) { return a - b; });
          var median = deltas[Math.floor(deltas.length / 2)];
          var guess = Math.round(1 / median);
          if (guess >= 15 && guess <= 240) {
            state.fps = guess;
            updateMeta();
          }
        }
        samples.push(mediaTime);
        if (samples.length > 40) samples.shift();
      } else {
        samples.push(mediaTime);
      }
    }

    function loopFrame(time) {
      var video = dom.videoA;
      if (typeof video.requestVideoFrameCallback === "function") {
        video.requestVideoFrameCallback(function (now, meta) {
          sampleFps(meta.mediaTime);
          render();
          loopFrame();
        });
      } else {
        window.requestAnimationFrame(function () {
          render();
          loopFrame();
        });
      }
    }

    function stepFrame(direction) {
      var video = dom.videoA;
      video.pause();
      var step = 1 / state.fps * direction;
      video.currentTime = clamp((video.currentTime || 0) + step, 0, Math.max(0, (video.duration || 0) - 0.001));
      state.dirty = true;
      render();
    }

    function setSpeed(value) {
      dom.videoA.playbackRate = value;
      if (state.compare) dom.videoB.playbackRate = value;
      dom.speedLabel.textContent = value + "x";
    }

    function togglePlay() {
      var video = dom.videoA;
      if (video.paused) {
        if (state.compare && dom.videoB.src) {
          dom.videoB.currentTime = clamp((video.currentTime || 0) + state.offsetMs / 1000, 0, dom.videoB.duration || 0);
          dom.videoB.play().catch(function () {});
        }
        video.play().catch(function () {});
      } else {
        video.pause();
        if (state.compare) dom.videoB.pause();
      }
    }

    function seek(ms) {
      var video = dom.videoA;
      video.currentTime = clamp(ms / 1000, 0, Math.max(0, (video.duration || 0) - 0.001));
      if (state.compare && dom.videoB.src) {
        dom.videoB.currentTime = clamp((video.currentTime || 0) + state.offsetMs / 1000, 0, dom.videoB.duration || 0);
      }
      state.dirty = true;
      render();
    }

    /* -------------------------------------------------------------- render */

    function render() {
      var video = dom.videoA;
      if (!video.src) return;
      var time = (video.currentTime || 0) * 1000;
      if (!video.paused || state.dirty || Math.abs(time - state.lastDrawTime) > 1) {
        drawPane(dom.canvasA, video, state.notes);
        state.lastDrawTime = time;
        state.dirty = false;
      }
      if (state.compare && dom.videoB.src) drawPane(dom.canvasB, dom.videoB, []);
      dom.scrub.value = String(Math.round(time));
      dom.timeLabel.innerHTML = fmtMs(time) + " <span>/ " + fmtMs(state.durationMs) + "</span>";
      dom.frameLabel.textContent = "F" + frameIndex() + " · " + state.fps + "fps";
      if (state.loop && !video.paused && video.duration && video.currentTime >= video.duration - 0.02) {
        video.currentTime = 0;
      }
      if (!video.paused) state.dirty = true;
    }

    function drawPane(canvas, video, notes) {
      var rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      var width = Math.round(rect.width * dpr);
      var height = Math.round(rect.height * dpr);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      var ctx = canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);

      var time = (video.currentTime || 0) * 1000;
      var tolerance = halfWindow();
      for (var i = 0; i < notes.length; i += 1) {
        var note = notes[i];
        if (note.pinned !== false && Math.abs(note.t_ms - time) > tolerance) continue;
        paintNote(ctx, note, rect.width, rect.height);
      }
      if (state.drafting && canvas === dom.canvasA) {
        paintNote(ctx, state.drafting, rect.width, rect.height);
      }
    }

    function paintNote(ctx, note, width, height) {
      var pts = note.points || [];
      if (!pts.length) return;
      ctx.save();
      ctx.strokeStyle = note.color || "#ff3b30";
      ctx.fillStyle = note.color || "#ff3b30";
      ctx.lineWidth = note.width || 3;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      function px(point) {
        return [point[0] * width, point[1] * height];
      }

      function label(text, x, y) {
        if (!text) return;
        ctx.font = "600 13px " + (getComputedStyle(document.body).fontFamily || "sans-serif");
        var metrics = ctx.measureText(text);
        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.fillStyle = "rgba(6,10,14,.85)";
        ctx.fillRect(x - 3, y - 13, metrics.width + 8, 18);
        ctx.restore();
        ctx.fillStyle = note.color || "#fff";
        ctx.fillText(text, x + 1, y);
      }

      if (note.tool === "line" && pts.length >= 2) {
        var a = px(pts[0]);
        var b = px(pts[1]);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
        var deg = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI);
        if (deg > 175) deg = 180 - deg;
        label(Math.round(deg) + "\u00b0", b[0] + 6, b[1] - 6);
      } else if (note.tool === "arrow" && pts.length >= 2) {
        drawArrow(ctx, px(pts[0]), px(pts[1]));
      } else if (note.tool === "free" || note.tool === "free_arrow") {
        ctx.beginPath();
        for (var i = 0; i < pts.length; i += 1) {
          var p = px(pts[i]);
          if (i === 0) ctx.moveTo(p[0], p[1]);
          else ctx.lineTo(p[0], p[1]);
        }
        ctx.stroke();
        if (note.tool === "free_arrow" && pts.length >= 2) {
          drawArrow(ctx, px(pts[pts.length - 2]), px(pts[pts.length - 1]), false);
        }
      } else if (note.tool === "circle" && pts.length >= 2) {
        var c = px(pts[0]);
        var edge = px(pts[1]);
        var radius = Math.hypot(edge[0] - c[0], edge[1] - c[1]);
        ctx.beginPath();
        ctx.arc(c[0], c[1], radius, 0, Math.PI * 2);
        ctx.stroke();
      } else if (note.tool === "box" && pts.length >= 2) {
        var p1 = px(pts[0]);
        var p2 = px(pts[1]);
        ctx.strokeRect(Math.min(p1[0], p2[0]), Math.min(p1[1], p2[1]), Math.abs(p2[0] - p1[0]), Math.abs(p2[1] - p1[1]));
      } else if (note.tool === "angle" && pts.length >= 2) {
        var v = px(pts[0]);
        var r1 = px(pts[1]);
        var r2 = pts[2] ? px(pts[2]) : [v[0] + 60, v[1]];
        ctx.beginPath();
        ctx.moveTo(r1[0], r1[1]);
        ctx.lineTo(v[0], v[1]);
        ctx.lineTo(r2[0], r2[1]);
        ctx.stroke();
        var deg1 = Math.atan2(r1[1] - v[1], r1[0] - v[0]);
        var deg2 = Math.atan2(r2[1] - v[1], r2[0] - v[0]);
        var open = Math.abs(deg1 - deg2);
        if (open > Math.PI) open = Math.PI * 2 - open;
        label(Math.round(open * 180 / Math.PI) + "\u00b0", v[0] + 8, v[1] - 8);
      } else if (note.tool === "line_angle" && pts.length >= 2) {
        var la = px(pts[0]);
        var lb = px(pts[1]);
        ctx.beginPath();
        ctx.moveTo(la[0], la[1]);
        ctx.lineTo(lb[0], lb[1]);
        ctx.stroke();
        ctx.setLineDash([4, 4]);
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.moveTo(la[0], la[1]);
        ctx.lineTo(lb[0], la[1]);
        ctx.stroke();
        ctx.restore();
        ctx.save();
        var angle = Math.atan2(lb[1] - la[1], lb[0] - la[0]) * -180 / Math.PI;
        label((angle > 0 ? "+" : "") + Math.round(angle) + "\u00b0", lb[0] + 8, lb[1] - 8);
      } else if (note.tool === "text" && pts.length >= 1) {
        var t = px(pts[0]);
        ctx.font = "700 15px " + (getComputedStyle(document.body).fontFamily || "sans-serif");
        label(note.label || "", t[0], t[1]);
      }
      ctx.restore();
    }

    function drawArrow(ctx, from, to, withHead) {
      ctx.beginPath();
      ctx.moveTo(from[0], from[1]);
      ctx.lineTo(to[0], to[1]);
      ctx.stroke();
      if (withHead === false) return;
      var angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
      var size = 11;
      ctx.beginPath();
      ctx.moveTo(to[0], to[1]);
      ctx.lineTo(to[0] - size * Math.cos(angle - 0.42), to[1] - size * Math.sin(angle - 0.42));
      ctx.moveTo(to[0], to[1]);
      ctx.lineTo(to[0] - size * Math.cos(angle + 0.42), to[1] - size * Math.sin(angle + 0.42));
      ctx.stroke();
    }

    /* --------------------------------------------------------------- notes */

    function noteWindow() {
      return halfWindow();
    }

    function notesAtCurrentFrame() {
      var time = nowMs();
      var window = noteWindow();
      return state.notes.filter(function (note) {
        return note.pinned !== false && Math.abs(note.t_ms - time) <= window;
      });
    }

    function commitNote(points) {
      var note = {
        id: uid(),
        t_ms: state.pinned ? nowMs() : -1,
        pinned: state.pinned,
        tool: state.tool,
        color: state.color,
        width: state.width,
        points: points,
        label: ""
      };
      state.notes.push(note);
      persistNotes();
      renderNoteList();
      state.dirty = true;
      render();
      return note;
    }

    function undo() {
      if (!state.notes.length) {
        toast("되돌릴 주석이 없습니다.");
        return;
      }
      state.notes.pop();
      persistNotes();
      renderNoteList();
      state.dirty = true;
      render();
      toast("주석 1개를 되돌렸습니다.");
    }

    function clearAll() {
      if (!state.notes.length) return;
      var count = state.notes.length;
      state.notes = [];
      persistNotes();
      renderNoteList();
      state.dirty = true;
      render();
      toast("주석 " + count + "개를 지웠습니다.");
    }

    function renderNoteList() {
      dom.noteList.innerHTML = "";
      var visible = notesAtCurrentFrame();
      if (!visible.length) {
        dom.noteList.appendChild(el("li", "va-empty-note", { text: "이 프레임에 주석이 없습니다. 도구를 골라 영상 위에 그려보세요." }));
        dom.noteCount.textContent = "전체 " + state.notes.length + "개";
        return;
      }
      visible.forEach(function (note) {
        var item = el("li");
        var button = el("button", "va-note-time", {
          type: "button",
          text: note.pinned === false ? "고정 없음" : fmtMs(note.t_ms),
          onclick: function () {
            seek(note.pinned === false ? nowMs() : note.t_ms);
          }
        });
        var label = TOOLS.filter(function (tool) { return tool.id === note.tool; })[0];
        item.appendChild(button);
        item.appendChild(el("span", "va-note-tool", { text: label ? label.label : note.tool }));
        dom.noteList.appendChild(item);
      });
      dom.noteCount.textContent = "전체 " + state.notes.length + "개";
    }

    function exportNotes() {
      var payload = {
        clipId: state.clipId,
        clipName: state.clipName,
        fps: state.fps,
        durationMs: state.durationMs,
        generatedAt: new Date().toISOString(),
        notes: state.notes
      };
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var link = el("a", "", { href: url, download: "annotations-" + (state.clipId || "clip") + ".json" });
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    }

    /* -------------------------------------------------------------- canvas */

    function pointFromEvent(canvas, event) {
      var rect = canvas.getBoundingClientRect();
      return [
        clamp((event.clientX - rect.left) / rect.width, 0, 1),
        clamp((event.clientY - rect.top) / rect.height, 0, 1)
      ];
    }

    function bindCanvas(canvas, pane) {
      canvas.addEventListener("pointerdown", function (event) {
        if (pane === "b") return;
        if (event.button !== undefined && event.button !== 0) return;
        var video = dom.videoA;
        if (!video.src) return;
        video.pause();
        var point = pointFromEvent(canvas, event);
        try { canvas.setPointerCapture(event.pointerId); } catch (error) { /* synthetic or inactive pointer */ }
        if (state.tool === "text") {
          state.drafting = { tool: "text", color: state.color, width: state.width, points: [point], label: "" };
          state.dirty = true;
          render();
          openTextEntry(canvas, point);
          return;
        }
        if (state.tool === "angle") {
          var start = point;
          state.drafting = {
            tool: "angle",
            color: state.color,
            width: state.width,
            points: [start, [start[0] - 0.12, start[1] + 0.12], [start[0] + 0.12, start[1] + 0.12]]
          };
        } else {
          state.drafting = { tool: state.tool, color: state.color, width: state.width, points: [point, point] };
        }
        state.dirty = true;
        render();
      });

      canvas.addEventListener("pointermove", function (event) {
        if (pane === "b" || !state.drafting) return;
        var point = pointFromEvent(canvas, event);
        var note = state.drafting;
        if (note.tool === "free" || note.tool === "free_arrow") {
          note.points.push(point);
        } else if (note.tool === "angle") {
          var vertex = note.points[0];
          var dx = point[0] - vertex[0];
          var dy = point[1] - vertex[1];
          note.points[1] = [vertex[0] - dx, vertex[1] - dy];
          note.points[2] = point;
        } else {
          note.points[1] = point;
        }
        state.dirty = true;
        render();
      });

      canvas.addEventListener("pointerup", function (event) {
        if (pane === "b" || !state.drafting) return;
        var note = state.drafting;
        if (note.tool === "text") return;
        state.drafting = null;
        if (note.tool === "angle") {
          // vertex = drag start, rays to both drag directions.
          commitNote([note.points[0], note.points[1], note.points[2]]);
        } else if (note.points.length >= 2) {
          commitNote(note.points);
        }
        state.dirty = true;
        render();
        try { if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId); } catch (error) { /* ignore */ }
      });

      canvas.addEventListener("pointercancel", function () {
        state.drafting = null;
        state.dirty = true;
        render();
      });
    }

    function openTextEntry(canvas, point) {
      var rect = canvas.getBoundingClientRect();
      var input = el("input", "va-textentry", { type: "text", maxlength: "60", placeholder: "메모 입력 후 Enter" });
      input.style.left = Math.max(4, point[0] * rect.width - 20) + "px";
      input.style.top = Math.max(4, point[1] * rect.height - 14) + "px";
      canvas.parentNode.appendChild(input);
      input.focus();
      function finish(commit) {
        var value = input.value.trim();
        if (input.parentNode) input.parentNode.removeChild(input);
        state.drafting = null;
        if (commit && value) {
          var note = commitNote([point]);
          note.label = value;
          note.tool = "text";
          persistNotes();
          renderNoteList();
        }
        state.dirty = true;
        render();
      }
      input.addEventListener("keydown", function (event) {
        if (event.key === "Enter") finish(true);
        if (event.key === "Escape") finish(false);
      });
      input.addEventListener("blur", function () { finish(true); });
    }

    /* -------------------------------------------------------------- voice */

    function startRecording() {
      if (state.rec) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        toast("이 브라우저에서는 녹음 API를 쓸 수 없습니다.");
        return;
      }
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        var mime = "";
        if (window.MediaRecorder && MediaRecorder.isTypeSupported("audio/mp4")) mime = "audio/mp4";
        else if (window.MediaRecorder && MediaRecorder.isTypeSupported("audio/webm")) mime = "audio/webm";
        var recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
        state.chunks = [];
        state.recStartMs = nowMs();
        recorder.ondataavailable = function (event) {
          if (event.data && event.data.size) state.chunks.push(event.data);
        };
        recorder.onstop = function () {
          stream.getTracks().forEach(function (track) { track.stop(); });
          if (state.chunks.length) {
            var blob = new Blob(state.chunks, { type: recorder.mimeType || "audio/webm" });
            state.voices.push({ start_ms: state.recStartMs, url: URL.createObjectURL(blob), bytes: blob.size });
            renderVoice();
            toast("음성 피드백을 저장했습니다. (" + Math.round(blob.size / 1024) + "KB)");
          }
          state.rec = null;
          dom.recBtn.setAttribute("aria-pressed", "false");
          dom.recStat.textContent = "";
        };
        state.rec = recorder;
        recorder.start();
        dom.recBtn.setAttribute("aria-pressed", "true");
        dom.recStat.textContent = "녹음 중";
        seek(0);
        togglePlay();
        window.setTimeout(function () {
          if (state.rec === recorder) stopRecording();
        }, Math.min(15000, state.durationMs || 15000));
      }).catch(function () {
        toast("마이크 권한이 필요합니다.");
      });
    }

    function stopRecording() {
      if (!state.rec) return;
      dom.videoA.pause();
      state.rec.stop();
    }

    function renderVoice() {
      dom.voiceWrap.innerHTML = "";
      if (!state.voices.length) {
        dom.voiceWrap.appendChild(el("span", "", { text: "녹음된 음성 피드백이 없습니다." }));
        return;
      }
      state.voices.forEach(function (voice, index) {
        var audio = el("audio", "", { controls: "controls", src: voice.url });
        var label = el("span", "", { text: "음성 " + (index + 1) + " · " + fmtMs(voice.start_ms) });
        dom.voiceWrap.appendChild(label);
        dom.voiceWrap.appendChild(audio);
      });
    }

    /* ------------------------------------------------------------- compare */

    function setCompare(on) {
      state.compare = Boolean(on) && Boolean(dom.videoB.src);
      dom.stage.className = "va-stage" + (state.compare ? " va-compare" : "");
      dom.paneB.hidden = !state.compare;
      dom.compareBtn.setAttribute("aria-pressed", state.compare ? "true" : "false");
      state.dirty = true;
      render();
    }

    function onMetadataB() {
      var width = dom.videoB.videoWidth || 16;
      var height = dom.videoB.videoHeight || 9;
      dom.frameB.style.aspectRatio = width + " / " + height;
    }

    /* ----------------------------------------------------------------- meta */

    function updateMeta() {
      dom.metaName.textContent = state.clipName || "클립 없음";
      dom.metaFps.textContent = state.fps + " fps" + (state.fpsLocked ? "" : " (추정)");
      dom.metaSize.textContent = state.durationMs ? fmtMs(state.durationMs) : "-";
      dom.fpsSelect.value = String(state.fps);
      dom.pinBtn.setAttribute("aria-pressed", state.pinned ? "true" : "false");
      dom.loopBtn.setAttribute("aria-pressed", state.loop ? "true" : "false");
    }

    /* ------------------------------------------------------------- bindings */

    dom.root.addEventListener("keydown", function (event) {
      var tag = (event.target.tagName || "").toLowerCase();
      if (tag === "input" || tag === "select" || tag === "textarea") return;
      if (event.key === " ") {
        event.preventDefault();
        togglePlay();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        stepFrame(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        stepFrame(1);
      } else if (event.key.toLowerCase() === "l") {
        state.loop = !state.loop;
        updateMeta();
      } else if (event.key === "[") {
        cycleSpeed(-1);
      } else if (event.key === "]") {
        cycleSpeed(1);
      }
    });

    function cycleSpeed(direction) {
      var speeds = [0.125, 0.25, 0.5, 1, 2];
      var index = speeds.indexOf(dom.videoA.playbackRate);
      if (index < 0) index = speeds.indexOf(1);
      index = clamp(index + direction, 0, speeds.length - 1);
      setSpeed(speeds[index]);
    }

    dom.fileInput.addEventListener("change", function () {
      loadFile(dom.fileInput.files[0], "a");
    });
    dom.fileInputB.addEventListener("change", function () {
      loadFile(dom.fileInputB.files[0], "b");
    });
    dom.openBtn.addEventListener("click", function () { dom.fileInput.click(); });
    dom.compareFileBtn.addEventListener("click", function () { dom.fileInputB.click(); });
    dom.demoBtn.addEventListener("click", function () { makeDemoClip().then(function (blob) {
      if (blob) applySource(URL.createObjectURL(blob), "demo-swing.webm", blob.size, "a");
    }); });

    dom.playBtn.addEventListener("click", togglePlay);
    dom.stepBackBtn.addEventListener("click", function () { stepFrame(-1); });
    dom.stepFwdBtn.addEventListener("click", function () { stepFrame(1); });
    dom.loopBtn.addEventListener("click", function () {
      state.loop = !state.loop;
      updateMeta();
    });
    dom.speedSelect.addEventListener("change", function () {
      setSpeed(parseFloat(dom.speedSelect.value));
    });
    dom.fpsSelect.addEventListener("change", function () {
      state.fps = parseInt(dom.fpsSelect.value, 10);
      state.fpsLocked = true;
      updateMeta();
      renderNoteList();
    });
    dom.offsetInput.addEventListener("change", function () {
      state.offsetMs = parseInt(dom.offsetInput.value, 10) || 0;
      if (state.compare && dom.videoB.src) {
        dom.videoB.currentTime = clamp(dom.videoA.currentTime + state.offsetMs / 1000, 0, dom.videoB.duration || 0);
      }
    });
    dom.scrub.addEventListener("input", function () {
      seek(parseInt(dom.scrub.value, 10) || 0);
    });
    dom.undoBtn.addEventListener("click", undo);
    dom.clearBtn.addEventListener("click", clearAll);
    dom.exportBtn.addEventListener("click", exportNotes);
    dom.pinBtn.addEventListener("click", function () {
      state.pinned = !state.pinned;
      updateMeta();
      toast(state.pinned ? "현재 프레임에 고정합니다." : "모든 프레임에 표시합니다.");
    });
    dom.compareBtn.addEventListener("click", function () {
      if (!dom.videoB.src) {
        dom.fileInputB.click();
        return;
      }
      setCompare(!state.compare);
    });
    dom.recBtn.addEventListener("click", function () {
      if (state.rec) stopRecording();
      else startRecording();
    });
    dom.playBtn.addEventListener("click", function () {
      dom.playIcon.innerHTML = dom.videoA.paused ? svgIcon(ICONS.play) : svgIcon(ICONS.pause);
    });

    dom.videoA.addEventListener("loadedmetadata", onMetadata);
    dom.videoB.addEventListener("loadedmetadata", onMetadataB);
    dom.videoA.addEventListener("timeupdate", render);
    dom.videoA.addEventListener("play", function () {
      dom.playIcon.innerHTML = svgIcon(ICONS.pause);
      if (state.compare && dom.videoB.src) dom.videoB.play().catch(function () {});
    });
    dom.videoA.addEventListener("pause", function () {
      dom.playIcon.innerHTML = svgIcon(ICONS.play);
      if (state.compare) dom.videoB.pause();
    });
    dom.videoA.addEventListener("seeked", function () {
      state.dirty = true;
      render();
    });
    dom.videoA.addEventListener("ratechange", function () {
      if (state.compare) dom.videoB.playbackRate = dom.videoA.playbackRate;
    });
    dom.videoA.addEventListener("loadedmetadata", function () { loopFrame(); });
    window.addEventListener("resize", function () {
      state.dirty = true;
      render();
    });

    /* ---------------------------------------------------------- demo clip  */

    function makeDemoClip() {
      if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
        toast("이 브라우저는 캔버스 녹화를 지원하지 않습니다. 영상 파일을 열어 주세요.");
        return Promise.resolve(null);
      }
      var canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 360;
      var ctx = canvas.getContext("2d");
      var stream = canvas.captureStream(30);
      var mime = "";
      var candidates = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];
      for (var i = 0; i < candidates.length; i += 1) {
        if (MediaRecorder.isTypeSupported(candidates[i])) { mime = candidates[i]; break; }
      }
      var recorder = mime ? new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 900000 }) : new MediaRecorder(stream);
      var chunks = [];
      recorder.ondataavailable = function (event) { if (event.data.size) chunks.push(event.data); };
      var duration = 3000;
      var start = performance.now();
      dom.demoBtn.disabled = true;
      dom.demoBtn.textContent = "생성 중...";

      function frame() {
        var t = (performance.now() - start) / duration;
        ctx.fillStyle = "#0d141b";
        ctx.fillRect(0, 0, 640, 360);
        ctx.strokeStyle = "#1d2b38";
        ctx.lineWidth = 1;
        for (var gx = 0; gx <= 640; gx += 32) {
          ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, 360); ctx.stroke();
        }
        for (var gy = 0; gy <= 360; gy += 32) {
          ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(640, gy); ctx.stroke();
        }
        var phase = clamp(t, 0, 1);
        var swing = Math.sin(phase * Math.PI * 1.6);
        var cx = 320 + swing * 26;
        var cy = 210 - Math.abs(swing) * 10;
        // bat
        ctx.save();
        ctx.translate(cx + 26, cy - 46);
        ctx.rotate(-2.1 + swing * 2.4);
        ctx.strokeStyle = "#c9d6e2";
        ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(96, 0); ctx.stroke();
        ctx.restore();
        // body
        ctx.fillStyle = "#3ddc84";
        ctx.beginPath(); ctx.arc(cx, cy - 74, 15, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#3ddc84";
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 60);
        ctx.lineTo(cx, cy - 6);
        ctx.moveTo(cx, cy - 46);
        ctx.lineTo(cx - 26, cy - 22);
        ctx.moveTo(cx, cy - 46);
        ctx.lineTo(cx + 26, cy - 22);
        ctx.moveTo(cx, cy - 6);
        ctx.lineTo(cx - 20, cy + 40);
        ctx.moveTo(cx, cy - 6);
        ctx.lineTo(cx + 20, cy + 40);
        ctx.stroke();
        ctx.fillStyle = "#B9C4CF";
        ctx.font = "600 15px sans-serif";
        ctx.fillText("DEMO SWING  " + (phase * 100).toFixed(0) + "%", 16, 28);
        if (performance.now() - start < duration) window.requestAnimationFrame(frame);
        else recorder.stop();
      }

      return new Promise(function (resolve) {
        recorder.onstop = function () {
          stream.getTracks().forEach(function (track) { track.stop(); });
          dom.demoBtn.disabled = false;
          dom.demoBtn.textContent = "테스트 클립";
          resolve(chunks.length ? new Blob(chunks, { type: recorder.mimeType || "video/webm" }) : null);
        };
        recorder.start();
        window.requestAnimationFrame(frame);
      });
    }

    /* ---------------------------------------------------------------- boot */

    loadNotes();
    updateMeta();
    renderVoice();
    bindCanvas(dom.canvasA, "a");
    bindCanvas(dom.canvasB, "b");

    if (opts.src) applySource(opts.src, opts.name || "clip", 0, "a");

    dom.root.__vaState = state;

    return {
      version: VERSION,
      state: state,
      loadFile: loadFile,
      makeDemoClip: makeDemoClip,
      setTool: function (tool) { state.tool = tool; },
      notes: function () { return state.notes.slice(); }
    };
  }

  /* ------------------------------------------------------------------- DOM */

  function buildDom(root, state) {
    root.innerHTML = "";
    var wrap = el("div", "va");
    wrap.tabIndex = 0;

    var bar = el("div", "va-bar");
    var openBtn = el("button", "va-btn", { type: "button", html: svgIcon(ICONS.folder) + "<span>클립 열기</span>" });
    var demoBtn = el("button", "va-btn", { type: "button", text: "테스트 클립" });
    var compareFileBtn = el("button", "va-btn", { type: "button", html: svgIcon(ICONS.compare) + "<span>비교 클립</span>" });
    var compareBtn = el("button", "va-btn", { type: "button", html: svgIcon(ICONS.film) + "<span>나란히 비교</span>" });
    var fileInput = el("input", "", { type: "file", accept: "video/*", hidden: "hidden" });
    var fileInputB = el("input", "", { type: "file", accept: "video/*", hidden: "hidden" });
    var meta = el("div", "va-meta");
    var metaName = el("span", "", { text: "클립 없음" });
    var metaFps = el("b", "", { text: "30 fps" });
    var metaSize = el("span", "", { text: "-" });
    meta.appendChild(metaName);
    meta.appendChild(metaFps);
    meta.appendChild(metaSize);
    bar.appendChild(openBtn);
    bar.appendChild(demoBtn);
    bar.appendChild(compareFileBtn);
    bar.appendChild(compareBtn);
    bar.appendChild(fileInput);
    bar.appendChild(fileInputB);
    bar.appendChild(meta);

    var stage = el("div", "va-stage");
    var paneA = el("div", "va-pane");
    var frameA = el("div", "va-frame");
    frameA.style.aspectRatio = "16 / 9";
    var videoA = el("video", "", { playsinline: "playsinline", preload: "metadata", crossorigin: "anonymous" });
    var canvasA = el("canvas", "");
    var empty = el("div", "va-empty", {
      text: "클립을 열거나 ‘테스트 클립’을 눌러 시작하세요. MP4/H.264 권장, 15초 이하."
    });
    frameA.appendChild(videoA);
    frameA.appendChild(canvasA);
    frameA.appendChild(empty);
    frameA.appendChild(el("span", "va-tag", { text: "A" }));
    paneA.appendChild(frameA);

    var paneB = el("div", "va-pane");
    paneB.hidden = true;
    var frameB = el("div", "va-frame");
    frameB.style.aspectRatio = "16 / 9";
    var videoB = el("video", "", { playsinline: "playsinline", preload: "metadata" });
    var canvasB = el("canvas", "");
    var paneBEmpty = el("div", "va-empty", { text: "비교할 클립을 선택하세요." });
    frameB.appendChild(videoB);
    frameB.appendChild(canvasB);
    frameB.appendChild(paneBEmpty);
    frameB.appendChild(el("span", "va-tag", { text: "B" }));
    paneB.appendChild(frameB);

    stage.appendChild(paneA);
    stage.appendChild(paneB);

    var tools = el("div", "va-tools");
    TOOLS.forEach(function (tool) {
      var button = el("button", "va-tool", {
        type: "button",
        title: tool.label,
        "aria-label": tool.label,
        "aria-pressed": tool.id === state.tool ? "true" : "false",
        html: svgIcon(tool.icon)
      });
      button.addEventListener("click", function () {
        state.tool = tool.id;
        tools.querySelectorAll(".va-tool").forEach(function (node) {
          node.setAttribute("aria-pressed", node === button ? "true" : "false");
        });
      });
      tools.appendChild(button);
    });
    var swatches = el("div", "va-swatches");
    COLORS.forEach(function (color) {
      var swatch = el("button", "va-swatch", {
        type: "button",
        "aria-label": color,
        "aria-pressed": color === state.color ? "true" : "false",
        style: "background:" + color
      });
      swatch.addEventListener("click", function () {
        state.color = color;
        swatches.querySelectorAll(".va-swatch").forEach(function (node) {
          node.setAttribute("aria-pressed", node === swatch ? "true" : "false");
        });
      });
      swatches.appendChild(swatch);
    });
    tools.appendChild(swatches);
    tools.appendChild(el("span", "va-sep"));
    var pinBtn = el("button", "va-btn", { type: "button", html: svgIcon(ICONS.up) + "<span>프레임 고정</span>", "aria-pressed": "true" });
    var undoBtn = el("button", "va-btn", { type: "button", html: svgIcon(ICONS.undo) + "<span>되돌리기</span>" });
    var clearBtn = el("button", "va-btn", { type: "button", html: svgIcon(ICONS.trash) + "<span>모두 지우기</span>" });
    var exportBtn = el("button", "va-btn", { type: "button", html: svgIcon(ICONS.down) + "<span>JSON 내보내기</span>" });
    tools.appendChild(pinBtn);
    tools.appendChild(undoBtn);
    tools.appendChild(clearBtn);
    tools.appendChild(exportBtn);

    var transport = el("div", "va-transport");
    var playBtn = el("button", "va-btn", { type: "button", "aria-label": "재생", html: svgIcon(ICONS.play) });
    var playIcon = playBtn;
    var stepBackBtn = el("button", "va-btn", { type: "button", "aria-label": "이전 프레임", html: svgIcon(ICONS.stepBack) });
    var stepFwdBtn = el("button", "va-btn", { type: "button", "aria-label": "다음 프레임", html: svgIcon(ICONS.stepFwd) });
    var loopBtn = el("button", "va-btn", { type: "button", html: svgIcon(ICONS.loop) + "<span>루프</span>", "aria-pressed": "false" });
    var scrub = el("input", "va-range", { type: "range", min: "0", max: "1000", value: "0", step: "1", "aria-label": "재생 위치" });
    var timeLabel = el("span", "va-time", { html: "00:00.00 <span>/ 00:00.00</span>" });
    var frameLabel = el("span", "va-time", { text: "F0" });
    var speedSelect = el("select", "va-select", { "aria-label": "재생 속도" });
    [0.125, 0.25, 0.5, 1, 2].forEach(function (speed) {
      var option = el("option", "", { value: String(speed), text: speed + "x" });
      if (speed === 1) option.selected = true;
      speedSelect.appendChild(option);
    });
    var speedLabel = el("span", "", { text: "1x" });
    var fpsSelect = el("select", "va-select", { "aria-label": "프레임 레이트" });
    [24, 25, 30, 60, 120, 240].forEach(function (fps) {
      var option = el("option", "", { value: String(fps), text: fps + "fps" });
      if (fps === DEFAULT_FPS) option.selected = true;
      fpsSelect.appendChild(option);
    });
    var offsetInput = el("input", "va-select", { type: "number", step: "10", value: "0", style: "width:74px", "aria-label": "비교 오프셋(ms)" });
    transport.appendChild(playBtn);
    transport.appendChild(stepBackBtn);
    transport.appendChild(stepFwdBtn);
    transport.appendChild(loopBtn);
    transport.appendChild(scrub);
    transport.appendChild(timeLabel);
    transport.appendChild(frameLabel);
    transport.appendChild(speedSelect);
    transport.appendChild(fpsSelect);
    transport.appendChild(offsetInput);

    var notes = el("div", "va-notes");
    var noteHead = el("h3", "", { text: "이 프레임의 주석" });
    var noteCount = el("span", "", { text: "전체 0개" });
    noteHead.appendChild(document.createTextNode(" "));
    noteHead.appendChild(noteCount);
    var noteList = el("ul", "va-notelist");
    notes.appendChild(noteHead);
    notes.appendChild(noteList);

    var voice = el("div", "va-voice");
    var recBtn = el("button", "va-btn", { type: "button", html: svgIcon(ICONS.mic) + "<span>음성 피드백 녹음</span>", "aria-pressed": "false" });
    var recStat = el("span", "va-rec");
    var voiceWrap = el("div", "va-voice");
    voice.appendChild(recBtn);
    voice.appendChild(recStat);
    voice.appendChild(voiceWrap);

    wrap.appendChild(bar);
    wrap.appendChild(stage);
    wrap.appendChild(tools);
    wrap.appendChild(transport);
    wrap.appendChild(notes);
    wrap.appendChild(voice);
    root.appendChild(wrap);

    return {
      root: wrap,
      stage: stage,
      paneB: paneB,
      paneBEmpty: paneBEmpty,
      frameA: frameA,
      frameB: frameB,
      videoA: videoA,
      videoB: videoB,
      canvasA: canvasA,
      canvasB: canvasB,
      empty: empty,
      fileInput: fileInput,
      fileInputB: fileInputB,
      openBtn: openBtn,
      demoBtn: demoBtn,
      compareFileBtn: compareFileBtn,
      compareBtn: compareBtn,
      metaName: metaName,
      metaFps: metaFps,
      metaSize: metaSize,
      pinBtn: pinBtn,
      undoBtn: undoBtn,
      clearBtn: clearBtn,
      exportBtn: exportBtn,
      playBtn: playBtn,
      playIcon: playIcon,
      stepBackBtn: stepBackBtn,
      stepFwdBtn: stepFwdBtn,
      loopBtn: loopBtn,
      scrub: scrub,
      timeLabel: timeLabel,
      frameLabel: frameLabel,
      speedSelect: speedSelect,
      speedLabel: speedLabel,
      fpsSelect: fpsSelect,
      offsetInput: offsetInput,
      noteList: noteList,
      noteCount: noteCount,
      recBtn: recBtn,
      recStat: recStat,
      voiceWrap: voiceWrap
    };
  }

  window.VideoAnalysis = { version: VERSION, mount: mount, TOOLS: TOOLS };
})();
