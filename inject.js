/**
 * 注入抖店页面上下文(MAIN world)，patch fetch / XMLHttpRequest，
 * 截下「评价」接口的 JSON 响应，通过 window.postMessage 交给 content.js 本地解析。
 * 纯本地：不往任何服务器发数据。
 */
(function () {
  if (window.__ddReviewHooked) return;
  window.__ddReviewHooked = true;

  // 抖店评价接口（get_product_comment_detail 等）URL 关键词
  var KEY = /comment|review|评价|rate|evaluation|feedback/i;

  function report(url, text) {
    try {
      if (!text || text.length < 2) return;
      var t = text.trim();
      if (t.charAt(0) !== "{" && t.charAt(0) !== "[") return; // 只要 JSON
      if (!KEY.test(String(url))) return;
      console.log("%c[抖店采集器] ✓ 截到接口", "color:#34d399", String(url).slice(0, 90), "| 响应长度:", text.length);
      window.postMessage({ __ddReview: true, url: String(url), payload: text.slice(0, 300000) }, "*");
    } catch (e) {}
  }

  var of = window.fetch;
  if (of) {
    window.fetch = function () {
      var args = arguments;
      return of.apply(this, args).then(function (resp) {
        try {
          var u = (resp && resp.url) || (typeof args[0] === "string" ? args[0] : args[0] && args[0].url) || "";
          resp.clone().text().then(function (txt) { report(u, txt); }).catch(function () {});
        } catch (e) {}
        return resp;
      });
    };
  }

  var oOpen = XMLHttpRequest.prototype.open;
  var oSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, url) { this.__ddUrl = url; return oOpen.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () {
    var self = this;
    this.addEventListener("load", function () {
      try {
        var rt = self.responseType;
        if (rt === "" || rt === "text") report(self.__ddUrl || "", self.responseText);
        else if (rt === "json" && self.response) report(self.__ddUrl || "", JSON.stringify(self.response));
      } catch (e) {}
    });
    return oSend.apply(this, arguments);
  };

  console.log("[抖店评价采集器] 已挂载 @ " + location.host);
})();
