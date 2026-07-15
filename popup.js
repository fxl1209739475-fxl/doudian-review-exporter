const $ = (id) => document.getElementById(id);

async function refresh() {
  const s = await chrome.storage.local.get(["dd_running", "dd_reviews"]);
  const running = !!s.dd_running;
  $("toggle").textContent = running ? "■ 停止采集" : "▶ 开始采集";
  $("toggle").style.background = running ? "#7f1d1d" : "#0d2f24";
  $("toggle").style.color = running ? "#fca5a5" : "#34d399";
  $("state").textContent = running ? "● 采集中 — 去评价页翻页/点查询" : "○ 未开始 — 点上面「开始采集」";
  $("state").style.color = running ? "#34d399" : "#94a3b8";
  $("cnt").textContent = (s.dd_reviews || []).length;
}

$("toggle").onclick = async () => {
  const s = await chrome.storage.local.get(["dd_running"]);
  await chrome.storage.local.set({ dd_running: !s.dd_running });
  refresh();
};

$("export").onclick = async () => {
  const s = await chrome.storage.local.get(["dd_reviews"]);
  const rows = s.dd_reviews || [];
  if (!rows.length) { $("state").textContent = "还没采到评价，先开始采集再翻页评价"; return; }
  const esc = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
  const head = ["评论正文", "情感", "星级", "用户", "评论时间", "规格"];
  const lines = [head.map(esc).join(",")];
  rows.forEach((r) => lines.push([r.content, r.sentiment, r.star, r.username, r.time, r.sku].map(esc).join(",")));
  const csv = "﻿" + lines.join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "抖店评价_" + new Date().toISOString().slice(0, 10) + ".csv";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

$("clear").onclick = async () => {
  if (!confirm("清空已采的全部评价数据？")) return;
  await chrome.storage.local.set({ dd_reviews: [] });
  refresh();
};

chrome.storage.onChanged.addListener(refresh);
refresh();
