/* The "الحاوي" bookmark button. It runs inside the visitor's own Facebook tab, on
   the album or post they are looking at, and hands its photos to /photos/, which
   it opens. It answers that page only, and sends nothing but the photos. */
(() => {
  const SITE = "https://www.elhawyai.com", BASE = location.origin;
  if (!/^(www|web)\.facebook\.com$/.test(location.hostname)) {
    alert("افتح الألبوم أو البوست على فيسبوك من متصفح الكمبيوتر، وبعدها دوس زرار الحاوي.");
    return;
  }
  const page = new URL(location.href), path = page.pathname, query = page.searchParams;
  const inPath = path.match(/\/photos\/((?:a|pcb|gm|oa|g|t|ms\.c)\.[\w.]+)/);
  const group = path.match(/^\/groups\/[^/]+\/(?:permalink|posts)\/(\d+)/) || (query.get("multi_permalinks") || "").match(/^(\d+)/);
  const isPost = /^\/[^/]+\/posts\/./.test(path) || /^\/(permalink|story)\.php/.test(path);
  let set = query.get("set") || (inPath && inPath[1]) || (group && "pcb." + group[1]), only = set ? null : query.get("fbid");
  if (!set && !only && !isPost) {
    alert("افتح الألبوم أو البوست نفسه الأول، وبعدها دوس زرار الحاوي.");
    return;
  }

  const site = window.open(SITE + "/photos/#go", "_blank");
  if (!site) { alert("المتصفح منع فتح صفحة الحاوي. اسمح بالنوافذ المنبثقة لفيسبوك ودوس تاني."); return; }

  const text = raw => { try { return JSON.parse('"' + raw + '"'); } catch { return ""; } };
  const find = (html, re) => (html.match(re) || [])[1] || "";
  const stop = reason => { throw { reason }; };
  async function open(url) {
    const answer = await fetch(BASE + url, { credentials: "include", headers: { Accept: "text/html" } });
    if (/^\/(login|checkpoint)/.test(new URL(answer.url).pathname)) stop("login");
    if (answer.status === 429) stop("blocked");
    const html = await answer.text();
    if (html.includes('{"__dr":"CometErrorRoot.react"}')) stop("blocked");
    return html;
  }

  let next, seen, count, user, run = 0;
  async function begin() {
    seen = new Set(); count = 0; next = null; user = "";
    let about = "";
    if (isPost && !set) {
      const html = await open(path + page.search);
      set = find(html, /"mediaset_token":"([^"]+)"/);
      if (!set) only = find(html, /"__isMedia":"Photo"[^]*?fbid=(\d+)/);
      about = text(find(html, /"message":\{[^{}]*?"text":"((?:[^"\\]|\\.)*)"/));
    }
    if (set) {
      const html = await open("/media/set/?set=" + encodeURIComponent(set));
      // Facebook writes the first photo in one of two ways
      const head = find(html, /\{"__typename":"Photo","__isMedia":"Photo",([^]*?)","creation_story"/);
      next = { id: find(head, /"id":"(\d+)$/) || find(html, /\{"__typename":"Photo","id":"(\d+)"/) };
      user = find(html, /"owner":\{"__typename":"User","id":"([^"]+)"/);
      about = text(find(html, /"title":\{"text":"((?:[^"\\]|\\.)*)"/)) || about;
    } else next = { id: only };
    if (!next.id) stop("empty");
    return about;
  }
  async function step() {
    while (next && next.id && !seen.has(next.id)) {
      const id = next.id;
      seen.add(id);
      const html = await open(next.video ? `/${user}/videos/${set}/${id}` : `/photo/?fbid=${id}&set=${set ? encodeURIComponent(set) : ""}`);
      const photo = find(html, /"nextMediaAfterNodeId":\{"__typename":"Photo","id":"(\d+)"/) || find(html, /"nextMedia":\{"edges":\[\{"node":\{"__typename":"Photo","id":"(\d+)"/);
      const video = photo ? "" : find(html, /"nextMedia":\{"edges":\[\{"node":\{"__typename":"Video","id":"(\d+)"/);
      const isVideo = next.video;
      next = set && (photo || video) ? { id: photo || video, video: !photo } : null;
      if (isVideo) continue;
      count++;
      const url = text(find(html, /,"image":\{"uri":"((?:[^"\\]|\\.)*)"/));
      if (!url) return { hawy: "missing", n: count };
      const name = String(count).padStart(4, "0") + "_" + id;
      try {
        const image = await fetch(url, { credentials: "omit" });
        if (!image.ok) throw 0;
        return { hawy: "photo", n: count, name, blob: await image.blob() };
      } catch { return { hawy: "photo", n: count, name, url }; }
    }
    return { hawy: "end" };
  }

  // the site's tab asks for each photo, because it is the one being watched
  if (window.hawyListener) removeEventListener("message", window.hawyListener);
  window.hawyListener = async event => {
    if (event.origin !== SITE || event.source !== site || !event.data) return;
    const ask = event.data.hawy, mine = ask === "hello" ? ++run : run;
    let answer;
    try {
      if (ask === "hello") answer = { hawy: "album", title: await begin() };
      else if (ask === "next" && next !== undefined) answer = await step();
      else return;
    } catch (problem) { answer = { hawy: "end", reason: problem && problem.reason || "network" }; }
    if (mine === run) site.postMessage(answer, SITE);
  };
  addEventListener("message", window.hawyListener);
})();
