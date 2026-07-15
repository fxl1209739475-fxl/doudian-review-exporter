/**
 * 抖店评价采集器 · content script
 * 接 inject 截到的评价接口数据 → 本地解析 → 存 chrome.storage（去重累积）→ 悬浮窗显示 → 本地导出 CSV。
 * 全程不连任何服务器，数据只在浏览器本地。
 */
(function () {
  var running = false;

  chrome.storage.local.get(["dd_running"], function (s) { running = !!s.dd_running; refreshState(); applyVisibility(); });
  chrome.storage.onChanged.addListener(function (ch) {
    if (ch.dd_running) { running = !!ch.dd_running.newValue; refreshState(); applyVisibility(); }
    if (ch.dd_reviews) refreshCount();
  });

  // 接 inject 的评价数据 → 解析 → 存
  window.addEventListener("message", function (ev) {
    if (ev.source !== window) return;
    var d = ev.data;
    if (!d || d.__ddReview !== true) return;
    console.log("%c[抖店采集器] content 收到数据，running =", "color:#fbbf24", running);
    if (!running) { console.log("[抖店采集器] 未开始采集(running=false)，已跳过 — 去悬浮窗点「开始采集」变红"); return; }
    var list = parseReviews(d.payload);
    console.log("%c[抖店采集器] 解析出 " + list.length + " 条评价", "color:#34d399");
    if (list.length) saveReviews(list);
  });

  // —— 抖店 comment_info 解析（rank=星级，content/orig_content=正文）——
  function parseReviews(payload) {
    var root; try { root = JSON.parse(payload); } catch (e) { return []; }
    var ci = root.comment_info || (root.data && root.data.comment_info);
    var out = [];
    if (!Array.isArray(ci)) return out;
    ci.forEach(function (c) {
      if (!c || typeof c !== "object") return;
      var content = String(c.content || c.orig_content || "").trim();
      if (!content) return; // 纯星级无文字，跳过
      var star = parseInt(c.rank != null ? c.rank : c.rank_product, 10);
      if (isNaN(star) || star < 1 || star > 5) star = 0;
      var ts = Number(c.comment_time || c.create_time || 0);
      out.push({
        content: content.slice(0, 2000),
        star: star,
        sentiment: star >= 4 ? "好评" : (star === 3 ? "中评" : (star >= 1 ? "差评" : "")),
        username: String(c.user_name || "").slice(0, 60),
        time: ts ? new Date((ts + 28800) * 1000).toISOString().slice(0, 19).replace("T", " ") : "",
        sku: String(c.sku || "").slice(0, 120)
      });
    });
    return out;
  }

  function saveReviews(list) {
    chrome.storage.local.get(["dd_reviews"], function (s) {
      var all = s.dd_reviews || [];
      var seen = {};
      all.forEach(function (r) { seen[r.username + "|" + r.content] = 1; });
      var add = 0;
      list.forEach(function (r) { var k = r.username + "|" + r.content; if (!seen[k]) { all.push(r); seen[k] = 1; add++; } });
      if (add) chrome.storage.local.set({ dd_reviews: all });
    });
  }

  // ============ 悬浮球 + 面板（仅顶层主页面）============
  // 显隐规则：采集中→小球常驻（左下角）；停止→小球和面板都消失。
  // 交互：点小球=展开/收起面板（小球不消失）；面板 ×=收起回小球（不停止采集）。
  var panel = null, ball = null, expanded = false;
  var FONT = "-apple-system,'PingFang SC','Microsoft YaHei','Segoe UI',sans-serif"; // Mac 苹方 / Win 微软雅黑

  function onReviewPage() {
    // 只在抖店域名下出现，不会跑到别的网站
    return /fxg\.jinritemai/.test(location.host);
  }
  function ensure() {
    if (!document.body || window.top !== window) return;
    if (!onReviewPage()) return;
    if (!panel) buildPanel();
    if (!ball) buildBall();
    refreshState(); refreshCount(); applyVisibility();
  }
  // 小球/面板显隐统一走这里，跟随 running
  function applyVisibility() {
    if (!ball || !panel) return;
    if (running) {
      ball.style.display = "flex";
      panel.style.display = expanded ? "block" : "none";
    } else {
      ball.style.display = "none";
      panel.style.display = "none";
      expanded = false;
    }
  }
  function buildPanel() {
    panel = document.createElement("div");
    panel.id = "dd-panel";
    panel.style.cssText = "position:fixed;left:16px;bottom:80px;z-index:2147483647;width:224px;background:#1a1d27;color:#e2e8f0;border:1px solid #6366f1;border-radius:12px;font:13px " + FONT + ";box-shadow:0 8px 30px rgba(0,0,0,.45);overflow:hidden";
    panel.innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;padding:9px 10px 8px;user-select:none;background:#23263a">' +
        '<span style="font-weight:600">🍪 抖店评价采集</span>' +
        '<span id="dd-close" title="收起（小球还在，不停止采集）" style="cursor:pointer;color:#94a3b8;font-size:18px;line-height:1;padding:0 4px">×</span>' +
      '</div>' +
      '<div style="padding:10px 14px 12px">' +
        '<div id="dd-state" style="font-size:11px;margin-bottom:6px;color:#fbbf24">○ 未开始</div>' +
        '<div id="dd-count" style="font-size:30px;font-weight:700;color:#34d399;line-height:1.1">0</div>' +
        '<div style="font-size:11px;color:#94a3b8;margin-bottom:10px">已采评价（去重后）</div>' +
        '<button id="dd-toggle" style="width:100%;padding:8px;border:none;border-radius:6px;background:#7f1d1d;color:#fca5a5;cursor:pointer;font-size:13px;font-weight:600;margin-bottom:6px">■ 停止采集</button>' +
        '<div style="display:flex;gap:6px">' +
          '<button id="dd-export" style="flex:1;padding:7px;border:none;border-radius:6px;background:#3730a3;color:#fff;cursor:pointer;font-size:12px">📥 导出表格</button>' +
          '<button id="dd-clear" style="padding:7px 10px;border:none;border-radius:6px;background:#2a1518;color:#f87171;cursor:pointer;font-size:12px">清空</button>' +
        '</div>' +
        '<div style="font-size:10px;color:#64748b;margin-top:8px;line-height:1.5">翻页/切筛选/点查询就自动抓。数对上「共 X 条」≈ 抓全。</div>' +
      '</div>';
    document.body.appendChild(panel);
    panel.style.display = "none";
    panel.querySelector("#dd-close").onclick = function () { expanded = false; applyVisibility(); };
    panel.querySelector("#dd-toggle").onclick = function () { chrome.storage.local.set({ dd_running: !running }); };
    panel.querySelector("#dd-export").onclick = exportCsv;
    panel.querySelector("#dd-clear").onclick = function () { if (confirm("清空已采的全部评价？")) chrome.storage.local.set({ dd_reviews: [] }); };
  }
  function buildBall() {
    ball = document.createElement("div");
    ball.id = "dd-ball"; ball.title = "点击展开/收起抖店评价采集";
    ball.style.cssText = "position:fixed;left:18px;bottom:18px;z-index:2147483647;min-width:52px;height:52px;padding:0 8px;border-radius:26px;background:#059669;color:#fff;display:none;flex-direction:column;align-items:center;justify-content:center;font-family:" + FONT + ";cursor:pointer;box-shadow:0 6px 20px rgba(5,150,105,.5)";
    ball.innerHTML = '<span style="font-size:11px;line-height:1.1">🍪采</span><span id="dd-ball-n" style="font-size:17px;font-weight:700;line-height:1.15">0</span>';
    document.body.appendChild(ball);
    ball.onclick = function () { expanded = !expanded; applyVisibility(); };
  }
  function refreshState() {
    if (ball) ball.style.background = running ? "#059669" : "#6366f1";
    if (!panel) return;
    var el = panel.querySelector("#dd-state"), btn = panel.querySelector("#dd-toggle");
    if (el) { el.textContent = running ? "● 采集中" : "○ 未开始"; el.style.color = running ? "#34d399" : "#fbbf24"; }
    if (btn) { btn.textContent = running ? "■ 停止采集" : "▶ 开始采集"; btn.style.background = running ? "#7f1d1d" : "#0d2f24"; btn.style.color = running ? "#fca5a5" : "#34d399"; }
  }
  function refreshCount() {
    if (!panel && !ball) return;
    chrome.storage.local.get(["dd_reviews"], function (s) {
      var n = (s.dd_reviews || []).length;
      if (panel) { var c = panel.querySelector("#dd-count"); if (c) c.textContent = n; }
      if (ball) { var b = ball.querySelector("#dd-ball-n"); if (b) b.textContent = n; }
    });
  }
  function exportCsv() {
    chrome.storage.local.get(["dd_reviews"], function (s) {
      var rows = s.dd_reviews || [];
      if (!rows.length) { alert("还没采到评价，先点「开始采集」再翻页评价"); return; }
      var esc = function (v) { return '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"'; };
      var head = ["评论正文", "情感", "星级", "用户", "评论时间", "规格"];
      var lines = [head.map(esc).join(",")];
      rows.forEach(function (r) { lines.push([r.content, r.sentiment, r.star, r.username, r.time, r.sku].map(esc).join(",")); });
      var csv = "﻿" + lines.join("\r\n");
      var blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "抖店评价_" + new Date().toISOString().slice(0, 10) + ".csv";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    });
  }

  function tryInit() { try { ensure(); } catch (e) {} }
  if (document.body) tryInit();
  document.addEventListener("DOMContentLoaded", tryInit);
  setInterval(tryInit, 3000);
})();
