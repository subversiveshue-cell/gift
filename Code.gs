/**
 * 跨年交換禮物 · 不記名注音題目 — Google Apps Script 後端
 * ──────────────────────────────────────────
 * 玩法：你想要什麼不直接寫，寫成注音縮寫當謎題（保溫瓶 → ㄅㄨㄆ），
 *       再加 2–3 個提示。抽到你這張的人要自己解謎，解出什麼就買什麼。
 *       系統不存答案，所以提示寫得好不好直接決定你會收到什麼。
 *
 * 重點：
 *   ．每個人填暱稱 ＋ 1 個注音題目 ＋ 2–3 個提示，送出後拿到一組 6 碼密碼
 *   ．暱稱是公開的（進度和行程頁都會顯示），但「哪個暱稱出了哪一題」不會公開。
 *     暱稱和題目存在同一列，所以打開試算表的人（主揪）看得到對應；
 *     抽籤私訊時務必只發編號和題目，不要把暱稱一起貼出去。
 *   ．密碼是之後回來修改自己那一份用的
 *   ．另外有「行程」頁：每天依小時分格，大家都可以新增自己想排的行程
 *   ．大家都填好（收滿人數）時自動抽籤：每個人送一份、收一份，沒有人抽到自己。
 *     結果寫在「配對」分頁；每個人用密碼只看得到自己要準備的題目，
 *     完整配對清單要等「公布配對」的時間之後才顯示在網頁上
 *
 * 安裝（詳細步驟見 README.md）：
 *   1. 新開一份試算表 → 擴充功能 → Apps Script，把本檔貼到「程式碼.gs」
 *   2. 左側「檔案」旁的 ＋ → HTML，命名 index，貼上 index.html 的內容
 *   3. 上方函式選單選 setup → 執行（第一次要授權）
 *   4. 「部署 → 新增部署作業 → 網頁應用程式」，執行身分：我／誰可以存取：所有人
 */

const SHEET = {
  settings: '活動設定',
  wishes: '願望清單',
  schedule: '行程',
  pairs: '配對',
  stage: '上台順序',      // 交換禮物時「上台抽人」的紀錄（第一次抽的時候才建立）
  secrets: '住宿密碼',    // 信箱密碼、Wi-Fi 密碼這類不能公開的資訊：只有輸入有效的「出題密碼」才會回傳
};

// 「活動設定」分頁：程式用 A 欄的名稱對應，所以 A 欄請不要改字。
const SETTINGS = [
  { key: 'eyebrow', label: '小標', value: '2027 跨年 · 苗栗包棟', hint: '大標題上方的一行小字' },
  { key: 'title', label: '活動名稱', value: '跨年交換禮物', hint: '網頁大標題，也是瀏覽器分頁的標題' },
  { key: 'tagline', label: '一句話介紹', value: '把你想要的東西寫成注音謎題，再給幾個提示。抽到你的人要自己解。', hint: '' },
  { key: 'date', label: '交換日期', value: '2027/01/01', hint: '交換禮物那一天，格式：2027/01/01' },
  { key: 'place', label: '地點', value: '苗栗苑裡 · 包棟民宿', hint: '' },
  { key: 'people', label: '參加人數', value: '7', hint: '總共幾個人要填，收滿就不再收' },
  { key: 'budgetLow', label: '預算下限', value: '800', hint: '只填數字' },
  { key: 'budgetHigh', label: '預算上限', value: '1000', hint: '只填數字' },
  { key: 'deadline', label: '填寫截止', value: '2026/11/20 23:59', hint: '過了就不收新的題目；這個時間一過，系統會自動用已經填好的人抽籤（至少 2 人）。留空＝不截止，只在收滿人數時抽' },
  { key: 'roster', label: '參加名單', value: '阿酋\n泡泡\n15\n山青\nㄏㄨ\n葡萄\n奧斯卡',
    hint: '一人一行（或用逗號分開）。有填的話：暱稱只能用名單上的名字、名單上的人全部填完才會抽籤，截止了還沒填的人會被「通緝」在網頁上，補填完才抽籤和公布配對。留空＝不限制，截止時就用已經填好的人抽' },
  { key: 'couples', label: '情侶／夫妻（不互抽）', value: '',
    hint: '一對一行，兩個暱稱中間用 ＋ 或逗號分開（暱稱要跟大家填的一模一樣，英文大小寫和空白不分）。同一對的人不會抽到彼此；沒有就留空' },
  { key: 'host', label: '主揪', value: '', hint: '名字＋聯絡方式，忘記密碼的人要找他' },
  { key: 'revealAt', label: '公布配對', value: '2026/11/21 00:00', hint: '這個時間之後，完整的配對清單會顯示在網頁上（要先抽過籤）。填「現在」＝立刻公布；填「不公布」＝只有主揪看試算表。只寫日期沒寫時間會當成 22:00' },
  { key: 'scheduleDate', label: '行程第一天', value: '2027/01/01', hint: '行程頁的第一天，格式：2027/01/01' },
  { key: 'scheduleDays', label: '行程天數', value: '3', hint: '一共排幾天（最多 14）' },
  { key: 'scheduleFrom', label: '每天開始', value: '07:00', hint: '每天從幾點開始排，24 小時制' },
  { key: 'scheduleTo', label: '每天結束', value: '24:00', hint: '每天排到幾點；24:00 = 午夜' },
  { key: 'scheduleFirstFrom', label: '第一天開始', value: '08:00', hint: '第一天從幾點開始（還在路上的時間可以不排）' },
  { key: 'scheduleLastTo', label: '最後一天結束', value: '14:00', hint: '最後一天排到幾點（退房離開後就不用排了）' },
  { key: 'rules', label: '規則說明', value:
      '暱稱大家都看得到（進度和行程頁都會顯示），寫大家認得出來的名字\n' +
      '注音用縮寫，每個字取第一個注音符號：保溫瓶 → ㄅㄨㄆ、藍牙耳機 → ㄌㄧㄦㄐ\n' +
      '沒有正確答案可以對，抽到你的人解讀成什麼就買什麼，所以提示要寫得讓別人猜得到\n' +
      '提示不要直接把答案寫出來，也不要只有你自己看得懂\n' +
      '預算 800–1000，請照這個價位想，太貴太便宜都會讓準備的人為難\n' +
      '抽籤時不會抽到自己，情侶／夫妻也不會抽到彼此\n' +
      '名單上的人全部填好才會抽籤；截止了還沒填的人會被通緝在網頁上\n' +
      '抽完之後，公布配對的時間一到，網頁上大家都看得到「誰送誰」',
    hint: '一行一點（儲存格內換行：Ctrl+Enter，Mac 用 ⌘+Enter）' },
];

// 「願望清單」分頁：程式用第一列的標題找欄位，可以調整順序或在旁邊加自己的欄位。
const WISH_COLUMNS = [
  { key: 'label', header: '編號', width: 60 },
  { key: 'nick', header: '暱稱', width: 110 },
  { key: 'puzzle', header: '注音題目', width: 130 },
  { key: 'h1', header: '提示 1', width: 210 },
  { key: 'h2', header: '提示 2', width: 210 },
  { key: 'h3', header: '提示 3', width: 210 },
  { key: 'code', header: '密碼', width: 90 },
];

// 「行程」分頁：每一列是某個小時格裡的一項行程
const SCHEDULE_COLUMNS = [
  { key: 'day', header: '日期', width: 95 },
  { key: 'hour', header: '時段', width: 70 },
  { key: 'nick', header: '暱稱', width: 110 },
  { key: 'text', header: '行程內容', width: 380 },
  { key: 'fixed', header: '固定', width: 60 },
  { key: 'id', header: '項目ID', width: 100, hidden: true },
  { key: 'token', header: '編輯碼', width: 100, hidden: true },
  { key: 'end', header: '結束時段', width: 80 },        // 之後才加的欄位：舊試算表會自動補在最右邊；沒填＝只佔 1 小時
  { key: 'map', header: '地圖連結', width: 220 },
];

// 「配對」分頁：自動抽籤的結果（送禮者 → 收禮者）。最後兩欄是密碼，網頁用它們認人，所以隱藏起來
const PAIR_COLUMNS = [
  { key: 'giver', header: '送禮者', width: 110 },
  { key: 'receiver', header: '送給', width: 110 },
  { key: 'label', header: '題目編號', width: 80 },
  { key: 'puzzle', header: '注音題目', width: 130 },
  { key: 'giverCode', header: '送禮者密碼', width: 100, hidden: true },
  { key: 'receiverCode', header: '收禮者密碼', width: 100, hidden: true },
];

// 填表時會寫進去的欄位（label 由程式編號、code 另外產生）
const FIELDS = ['nick', 'puzzle', 'h1', 'h2', 'h3'];

// 密碼用的字元：拿掉容易看錯的 0O 1IL 2Z 5S 8B 6G V
const CODE_ALPHABET = 'ACDEFHJKMNPQRTUWXY34679';
const CODE_LENGTH = 6;
const LIMITS = { nick: 20, puzzle: 12, hint: 40, code: 12, sched: 120, schedSlot: 8, schedTotal: 500, map: 300 };


/* ── 網頁入口 ─────────────────────────────── */

function doGet(e) {
  const params = (e && e.parameter) || {};
  if (params.action === 'board') return json_(getBoard());
  if (params.action === 'schedule') return json_(getSchedule());

  const board = getBoard();
  const sched = getSchedule();
  const boot = Object.assign({}, board, {
    schedule: sched.ok ? sched.schedule : null,
    page: params.page === 'schedule' ? 'schedule' : '',      // 分享「?page=schedule」直接開行程頁
  });
  const page = HtmlService.createTemplateFromFile('index');
  page.bootJson = JSON.stringify(boot).replace(/</g, '\\u003c');
  return page.evaluate()
    .setTitle((board.ok && board.event.title) || '交換禮物願望清單')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// 網頁放在 GitHub Pages 等其他網站時，送出和修改會走這裡。
function doPost(e) {
  let body = {};
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    body = {};
  }
  if (body.action === 'submit') return json_(submitWishes(body.payload));
  if (body.action === 'load') return json_(loadWishes(body.payload));
  if (body.action === 'update') return json_(updateWishes(body.payload));
  if (body.action === 'assignment') return json_(getAssignment(body.payload));
  if (body.action === 'secrets') return json_(getSecrets(body.payload));
  if (body.action === 'sched-add') return json_(addScheduleItem(body.payload));
  if (body.action === 'sched-update') return json_(updateScheduleItem(body.payload));
  if (body.action === 'sched-delete') return json_(deleteScheduleItem(body.payload));
  if (body.action === 'stage-draw') return json_(drawStage());
  if (body.action === 'stage-undo') return json_(undoStage());
  if (body.action === 'stage-reset') return json_(resetStage());
  return json_({ ok: false, error: '不支援的操作。' });
}

/** 網頁呼叫：讀活動資訊和進度。**不會回傳任何願望內容。** */
function getBoard() {
  return guard_(function () {
    const ss = spreadsheet_();
    ensureSheets_(ss);
    autoDrawIfDue_(ss);
    return board_(ss);
  });
}

/** 網頁呼叫：送出一份新的願望清單，回傳 6 碼密碼。 */
function submitWishes(payload) {
  return guard_(function () {
    const data = validate_(payload);
    const ss = spreadsheet_();
    ensureSheets_(ss);
    const event = event_(ss);
    const roster = event.roster || [];
    const late = !!(event.deadlineMs && Date.now() > event.deadlineMs);

    let code = '';
    withLock_(function () {
      const sheet = ss.getSheetByName(SHEET.wishes);
      const cols = columns_(sheet, true);
      const rows = readRows_(sheet, cols);
      if (roster.length) data.nick = rosterNick_(roster, data.nick);                     // 只能用名單上的名字，並統一成名單的寫法
      if (late) {
        // 截止之後只收「名單上還沒填的人」（被通緝的人），而且要在抽籤之前
        if (!roster.length || !missingNames_(roster, rows).some(function (n) { return sameNick_(n, data.nick); })) {
          throw userError_('填寫已經截止了，想補填的話直接跟主揪說。');
        }
      }
      if (!roster.length && event.people && rows.length >= event.people) {
        throw userError_('已經收滿 ' + event.people + ' 份了。如果這是你第二次填，請用密碼修改原本那一份；密碼忘了就找主揪。');
      }
      if (isDrawn_(ss)) {
        throw userError_('抽籤已經完成了，沒辦法再加入。晚到的話直接跟主揪說。');
      }
      if (rows.some(function (r) { return sameNick_(r.nick, data.nick); })) {
        throw userError_('「' + data.nick + '」已經有人用了。換一個暱稱，或是你要改自己那一份的話請用密碼。');
      }
      code = newCode_(rows);
      insertRandomly_(sheet, cols, rows, Object.assign({ code: code }, data));
      relabel_(sheet, cols);
      drawIfReady_(ss, readRows_(sheet, cols), event);     // 最後一個人填完的那一刻自動抽籤
    });
    return { ok: true, code: code, board: board_(ss) };
  });
}

/** 網頁呼叫：用密碼把自己那一份叫出來。 */
// 名單有設定時，暱稱一定要是名單上的人；回傳名單上的寫法（例如大小寫、空白統一）
function rosterNick_(roster, nick) {
  const hit = roster.filter(function (n) { return sameNick_(n, nick); })[0];
  if (!hit) throw userError_('暱稱要用名單上的名字：' + roster.join('、') + '。');
  return hit;
}

function loadWishes(payload) {
  return guard_(function () {
    const ss = spreadsheet_();
    ensureSheets_(ss);
    const row = findByCode_(ss, payload && payload.code);
    const wishes = {};
    FIELDS.forEach(function (k) { wishes[k] = row[k]; });
    return { ok: true, wishes: wishes, board: board_(ss) };
  });
}

/** 網頁呼叫：用密碼改自己那一份。 */
function updateWishes(payload) {
  return guard_(function () {
    const data = validate_(payload);
    const ss = spreadsheet_();
    ensureSheets_(ss);
    const event = event_(ss);
    if (event.deadlineMs && Date.now() > event.deadlineMs && !isDrawn_(ss)) {     // 抽完之後提示和暱稱還是可以補充
      throw userError_('填寫已經截止了，想改的話直接跟主揪說。');
    }
    if ((event.roster || []).length) data.nick = rosterNick_(event.roster, data.nick);
    withLock_(function () {
      const sheet = ss.getSheetByName(SHEET.wishes);
      const cols = columns_(sheet, true);
      const row = findByCode_(ss, payload && payload.code);
      const clash = readRows_(sheet, cols).filter(function (r) {
        return r._row !== row._row && sameNick_(r.nick, data.nick);
      })[0];
      if (clash) throw userError_('「' + data.nick + '」已經有人用了，換一個暱稱。');
      if (isDrawn_(ss) && data.puzzle !== row.puzzle) {
        throw userError_('抽籤已經完成了，注音題目不能再改（已經有人在準備了）。提示和暱稱還可以補充。');
      }
      FIELDS.forEach(function (key) {
        if (cols[key] >= 0) sheet.getRange(row._row, cols[key] + 1).setValue(asText_(data[key]));
      });
    });
    return { ok: true, board: board_(ss) };
  });
}

/** 第一次使用：在 Apps Script 編輯器選 setup → 執行。 */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('請從試算表的「擴充功能 → Apps Script」開啟這個專案，再執行 setup。');
  PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID', ss.getId());
  ensureSheets_(ss);
  console.log('✅ 完成！回到試算表，在「活動設定」分頁填好活動資訊，接著「部署 → 新增部署作業 → 網頁應用程式」。');
}


/* ── 讀取 ─────────────────────────────────── */

// 回傳「收到幾份」和「填過的暱稱」，讓大家知道還缺誰。
// 注意：題目和提示絕對不回傳；配對清單要等到「公布配對」的時間之後才會回傳。
function board_(ss) {
  const sheet = ss.getSheetByName(SHEET.wishes);
  const rows = readRows_(sheet, columns_(sheet, false));
  const event = event_(ss);
  const drawn = isDrawn_(ss);
  const revealed = drawn && isRevealed_(event);
  const roster = event.roster || [];
  const missing = roster.length && !drawn ? missingNames_(roster, rows) : [];
  return {
    ok: true,
    event: event,
    count: rows.length,
    names: rows.map(function (r) { return r.nick; }).filter(Boolean),
    missing: missing,                                 // 名單上還沒填的人（抽完籤就清空）；網頁截止後拿來「通緝」
    full: roster.length ? roster.length > 0 && !missingNames_(roster, rows).length : !!(event.people && rows.length >= event.people),
    drawn: drawn,
    revealed: revealed,
    pairs: revealed ? pairList_(ss) : [],      // 還沒公布就一個字都不給
    stage: drawn ? stageList_(ss) : [],        // 已經上台的順序（暱稱本來就公開）；舊版後端沒有這個欄位，網頁用它判斷有沒有上台紀錄功能
    serverTime: Date.now(),
  };
}

/* ── 上台抽人：交換禮物時隨機抽出下一位上台，紀錄寫在「上台順序」分頁 ─────────── */

// 已經上台的暱稱，依抽中的先後
function stageList_(ss) {
  const sheet = ss.getSheetByName(SHEET.stage);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 2, sheet.getLastRow() - 1, 1).getDisplayValues()
    .map(function (r) { return String(r[0]).trim(); })
    .filter(Boolean);
}

function stageSheet_(ss) {
  let sheet = ss.getSheetByName(SHEET.stage);
  if (sheet) return sheet;
  sheet = ss.insertSheet(SHEET.stage);
  const headers = ['順序', '暱稱', '抽中時間'];
  sheet.getRange(1, 1, sheet.getMaxRows(), headers.length).setNumberFormat('@');
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  styleHeader_(sheet, headers.length);
  sheet.setColumnWidth(1, 60).setColumnWidth(2, 130).setColumnWidth(3, 170);
  sheet.getRange(1, 1).setNote('網頁上「上台抽人」按下去，抽到誰就會多一列。按「退回上一位」會清掉最後一列，「全部重來」會清掉全部。這張表是紀錄，想手動改也可以。');
  return sheet;
}

// 抽人的名單：有「參加名單」就用名單，沒有就用大家填的暱稱
function stagePool_(ss) {
  const roster = event_(ss).roster || [];
  if (roster.length) return roster;
  const sheet = ss.getSheetByName(SHEET.wishes);
  return readRows_(sheet, columns_(sheet, false)).map(function (r) { return r.nick; }).filter(Boolean);
}

function stageAssertDrawn_(ss) {
  if (!isDrawn_(ss)) throw userError_('還沒抽籤，等配對抽完再來決定誰先上台。');
}

/** 網頁呼叫：隨機抽出下一位上台的人（不會重複），寫進「上台順序」分頁。 */
function drawStage() {
  return guard_(function () {
    const ss = spreadsheet_();
    ensureSheets_(ss);
    stageAssertDrawn_(ss);
    let pick = '';
    withLock_(function () {
      const done = stageList_(ss);
      const left = stagePool_(ss).filter(function (n) { return !done.some(function (d) { return sameNick_(d, n); }); });
      if (!left.length) throw userError_('大家都上台過了。要重來的話按「全部重來」。');
      pick = left[Math.floor(Math.random() * left.length)];
      const sheet = stageSheet_(ss);
      const stamp = Utilities.formatDate(new Date(), event_(ss).tz, 'yyyy/MM/dd HH:mm:ss');
      const row = Math.max(sheet.getLastRow(), 1) + 1;
      if (row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), row - sheet.getMaxRows());
      sheet.getRange(row, 1, 1, 3).setValues([[String(done.length + 1), pick, stamp]]);
    });
    return { ok: true, pick: pick, stage: stageList_(ss) };
  });
}

/** 網頁呼叫：退回上一位（清掉最後一列）。 */
function undoStage() {
  return guard_(function () {
    const ss = spreadsheet_();
    ensureSheets_(ss);
    stageAssertDrawn_(ss);
    withLock_(function () {
      const sheet = ss.getSheetByName(SHEET.stage);
      if (!sheet || sheet.getLastRow() < 2) return;
      sheet.getRange(sheet.getLastRow(), 1, 1, 3).clearContent();
    });
    return { ok: true, stage: stageList_(ss) };
  });
}

/** 網頁呼叫：全部重來（清掉所有上台紀錄，標題列保留）。 */
function resetStage() {
  return guard_(function () {
    const ss = spreadsheet_();
    ensureSheets_(ss);
    stageAssertDrawn_(ss);
    withLock_(function () {
      const sheet = ss.getSheetByName(SHEET.stage);
      if (!sheet || sheet.getLastRow() < 2) return;
      sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).clearContent();
    });
    return { ok: true, stage: stageList_(ss) };
  });
}

// 「參加名單」設定 → 名字陣列（一行一個，或用 , ， 、 分開；重複的只留一個）
function parseRoster_(text) {
  const out = [];
  String(text || '').split(/[\r\n,，、]+/).forEach(function (x) {
    const n = x.trim();
    if (n && !out.some(function (o) { return sameNick_(o, n); })) out.push(n);
  });
  return out;
}

// 名單上、還沒有人用這個暱稱填的人
function missingNames_(roster, rows) {
  return roster.filter(function (n) { return !rows.some(function (r) { return sameNick_(r.nick, n); }); });
}

function event_(ss) {
  const tz = ss.getSpreadsheetTimeZone() || Session.getScriptTimeZone() || 'Asia/Taipei';
  const s = readSettings_(ss);
  const ev = Object.assign({}, s, { tz: tz, dateMs: null, deadlineMs: null });
  delete ev.couples;                                  // 誰跟誰是一對只給抽籤用，不放進網頁的資料
  ev.roster = parseRoster_(s.roster);                 // 網頁拿到的是名字陣列（本來就是公開的暱稱）
  ev.people = toInt_(s.people, 0, 200);
  ev.budgetLow = toInt_(s.budgetLow, 0, 1000000);
  ev.budgetHigh = toInt_(s.budgetHigh, 0, 1000000);

  const day = parseDate_(s.date);
  if (day) ev.dateMs = toMs_(day, { h: 0, m: 0 }, tz);
  const deadline = parseDate_(s.deadline);
  if (deadline) ev.deadlineMs = toMs_(deadline, parseTime_(deadline.rest) || { h: 23, m: 59 }, tz);
  ev.revealMs = revealTime_(settingOrDefault_(s, 'revealAt'), tz);
  return ev;
}

// 「公布配對」：現在／立刻＝0（永遠已公布）；不公布＝null（永遠不公布）；日期＋時間＝那一刻（沒寫時間就 22:00）
function revealTime_(text, tz) {
  const v = String(text || '').trim();
  if (/現在|立刻|馬上|now/i.test(v)) return 0;
  if (/不公布|never/i.test(v)) return null;
  const d = parseDate_(v);
  if (!d) return revealTime_(SETTINGS.filter(function (x) { return x.key === 'revealAt'; })[0].value, tz);
  return toMs_(d, parseTime_(d.rest) || { h: 22, m: 0 }, tz);
}

function readSettings_(ss) {
  const out = {};
  SETTINGS.forEach(function (s) { out[s.key] = ''; });
  const sheet = ss.getSheetByName(SHEET.settings);
  if (!sheet || sheet.getLastRow() < 2) return out;

  const byLabel = {};
  sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getDisplayValues().forEach(function (r) {
    const label = String(r[0]).trim();
    if (label) byLabel[label] = String(r[1]).trim();
  });
  SETTINGS.forEach(function (s) {
    if (Object.prototype.hasOwnProperty.call(byLabel, s.label)) out[s.key] = byLabel[s.label];
  });
  return out;
}

// 用第一列標題找欄位位置（0 起算，找不到是 -1）。repair＝true 時會把缺少的欄位補在最後面。
// defs 預設是「願望清單」的欄位；行程分頁傳 SCHEDULE_COLUMNS。
function columns_(sheet, repair, defs) {
  defs = defs || WISH_COLUMNS;
  const lastCol = sheet.getLastColumn();
  const headers = lastCol
    ? sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0].map(function (h) { return String(h).trim(); })
    : [];
  const cols = {};
  defs.forEach(function (c) {
    let i = headers.indexOf(c.header);
    if (i < 0 && repair) {
      i = headers.length;
      headers.push(c.header);
      if (i + 1 > sheet.getMaxColumns()) sheet.insertColumnsAfter(sheet.getMaxColumns(), i + 1 - sheet.getMaxColumns());
      sheet.getRange(1, i + 1).setValue(c.header)
        .setFontWeight('bold').setBackground('#241c44').setFontColor('#e9c877');
      sheet.setColumnWidth(i + 1, c.width);
      if (c.hidden) sheet.hideColumns(i + 1);
    }
    cols[c.key] = i;
  });
  cols.width = Math.max(headers.length, 1);
  return cols;
}

// 讀出所有列（不篩選）。每一列多帶一個 _row＝試算表的列號。
function readRowsOf_(sheet, cols, defs) {
  const last = sheet.getLastRow();
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, cols.width).getDisplayValues().map(function (row, i) {
    const r = { _row: i + 2 };
    defs.forEach(function (c) {
      const idx = cols[c.key];
      r[c.key] = idx >= 0 && idx < row.length ? String(row[idx]).trim() : '';
    });
    return r;
  });
}

// 願望清單：只回傳「有密碼」的列，主揪手動加的空列不算
function readRows_(sheet, cols) {
  if (cols.code < 0) return [];
  return readRowsOf_(sheet, cols, WISH_COLUMNS).filter(function (r) { return r.code; });
}

function findByCode_(ss, raw) {
  const code = clean_(raw, LIMITS.code).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!code) throw userError_('請輸入密碼。');
  const sheet = ss.getSheetByName(SHEET.wishes);
  const hit = readRows_(sheet, columns_(sheet, true)).filter(function (r) {
    return r.code.toUpperCase() === code;
  })[0];
  if (!hit) throw userError_('找不到這組密碼。檢查一下有沒有打錯，真的忘了就找主揪。');
  return hit;
}


/* ── 寫入 ─────────────────────────────────── */

function newCode_(rows) {
  const used = {};
  rows.forEach(function (r) { used[r.code.toUpperCase()] = true; });
  for (let attempt = 0; attempt < 200; attempt++) {
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i++) {
      code += CODE_ALPHABET.charAt(Math.floor(Math.random() * CODE_ALPHABET.length));
    }
    if (!used[code]) return code;
  }
  throw new Error('產生密碼失敗，請再試一次。');
}

// 隨機插進現有的列中間：這樣從試算表的上下順序看不出填寫先後
function insertRandomly_(sheet, cols, rows, rec) {
  const first = 2;
  const target = rows.length
    ? first + Math.floor(Math.random() * (rows.length + 1))
    : first;
  if (target <= sheet.getLastRow()) {
    sheet.insertRowBefore(target);
  } else if (target > sheet.getMaxRows()) {
    sheet.insertRowsAfter(sheet.getMaxRows(), target - sheet.getMaxRows());
  }
  const row = [];
  for (let i = 0; i < cols.width; i++) row.push('');
  WISH_COLUMNS.forEach(function (c) {
    if (cols[c.key] >= 0 && c.key in rec) row[cols[c.key]] = asText_(rec[c.key]);
  });
  sheet.getRange(target, 1, 1, cols.width).setValues([row]);
}

// 由上而下重新編號 A、B、C…，主揪抽籤時好指認
function relabel_(sheet, cols) {
  if (cols.label < 0) return;
  const rows = readRows_(sheet, cols);
  rows.forEach(function (r, i) {
    const label = i < 26
      ? String.fromCharCode(65 + i)
      : String.fromCharCode(65 + Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26));
    if (r.label !== label) sheet.getRange(r._row, cols.label + 1).setValue(asText_(label));
  });
}

// 開頭加 ' 讓試算表把內容當純文字：「=…」不會變公式、「3/4」不會變日期。
function asText_(v) {
  const s = String(v == null ? '' : v);
  return s ? "'" + s : '';
}


/* ── 建立分頁 ─────────────────────────────── */

function ensureSheets_(ss) {
  const have = function (name) { return !!ss.getSheetByName(name); };
  if (have(SHEET.settings) && have(SHEET.wishes) && have(SHEET.schedule) && have(SHEET.pairs) && !settingsMissing_(ss)) return;
  withLock_(function () {
    if (!have(SHEET.settings)) buildSettingsSheet_(ss);
    else addMissingSettings_(ss);                                   // 舊版試算表：補上新增的設定列
    if (!have(SHEET.wishes)) buildWishSheet_(ss);
    if (!have(SHEET.schedule)) buildScheduleSheet_(ss);
    if (!have(SHEET.pairs)) buildPairsSheet_(ss);
    dropBlankDefaultSheet_(ss);
  });
}

// 設定表是不是少了這一版新增的列（舊試算表更新後第一次打開會補上）
function settingsMissing_(ss) {
  const sheet = ss.getSheetByName(SHEET.settings);
  const last = sheet.getLastRow();
  const have = {};
  if (last >= 2) sheet.getRange(2, 1, last - 1, 1).getDisplayValues().forEach(function (r) { have[String(r[0]).trim()] = true; });
  return SETTINGS.some(function (s) { return !have[s.label]; });
}

function buildSettingsSheet_(ss) {
  const sheet = ss.insertSheet(SHEET.settings, 0);
  const rows = [['項目', '內容（改這一欄）', '說明']].concat(SETTINGS.map(function (s) { return [s.label, s.value, s.hint]; }));
  sheet.getRange(1, 1, sheet.getMaxRows(), 3).setNumberFormat('@'); // 純文字：日期照你打的字保存
  sheet.getRange(1, 1, rows.length, 3).setValues(rows).setVerticalAlignment('top');
  styleHeader_(sheet, 3);
  sheet.getRange(2, 1, SETTINGS.length, 1).setFontWeight('bold').setBackground('#f3eee0');
  sheet.getRange(2, 2, sheet.getMaxRows() - 1, 1).setWrap(true);
  sheet.getRange(2, 3, SETTINGS.length, 1).setFontColor('#80868b').setWrap(true);
  sheet.setColumnWidth(1, 120).setColumnWidth(2, 380).setColumnWidth(3, 320);
  sheet.getRange(2, 1, SETTINGS.length, 1).protect()
    .setDescription('A 欄是程式對應用的名稱，請不要修改')
    .setWarningOnly(true);
}

function buildWishSheet_(ss) {
  const sheet = ss.insertSheet(SHEET.wishes, Math.min(1, ss.getSheets().length));
  sheet.getRange(1, 1, sheet.getMaxRows(), WISH_COLUMNS.length).setNumberFormat('@');
  sheet.getRange(1, 1, 1, WISH_COLUMNS.length).setValues([WISH_COLUMNS.map(function (c) { return c.header; })]);
  styleHeader_(sheet, WISH_COLUMNS.length);
  WISH_COLUMNS.forEach(function (c, i) { sheet.setColumnWidth(i + 1, c.width); });
  sheet.getRange(1, 1).setNote(
    '「注音題目」是禮物名稱的注音縮寫，系統不存答案 — 抽到的人解讀成什麼就送什麼。\n' +
    '「密碼」是填的人自己留著的，用來回來修改自己那一份。\n' +
    '⚠️ 抽籤私訊時只發編號、題目和提示，千萬不要把「暱稱」欄一起貼出去。');
}

function styleHeader_(sheet, width) {
  sheet.getRange(1, 1, 1, width).setFontWeight('bold').setBackground('#241c44').setFontColor('#e9c877');
  sheet.setFrozenRows(1);
}

// 新試算表預設的空白「工作表1」用不到，建好分頁後順手刪掉。
function dropBlankDefaultSheet_(ss) {
  ss.getSheets().forEach(function (sheet) {
    const name = sheet.getName();
    const ours = name === SHEET.settings || name === SHEET.wishes || name === SHEET.schedule || name === SHEET.pairs;
    if (!ours && /^(Sheet|工作表)\s*\d+$/i.test(name) && sheet.getLastRow() === 0 &&
        sheet.getLastColumn() === 0 && ss.getSheets().length > 1) {
      ss.deleteSheet(sheet);
    }
  });
}


/* ── 抽籤配對 ─────────────────────────────── */
// 大家都填好（收滿人數）的那一刻自動抽：每個人送一份、收一份，而且沒有人會抽到自己。
// 配對結果寫在「配對」分頁（主揪看得到）。網頁上：
//   ．每個人用自己的密碼，只看得到「自己要準備的那一題」，不會看到出題的人是誰
//   ．完整的配對清單要等到「公布配對」的時間之後才顯示

// 隨機排列，而且沒有任何人排在自己的位置上（n 至少要 2）
// 隨機排列：每個人抽一個人，沒有人抽到自己，也沒有 bad(i, j) 為真的組合（例如情侶）。
// 有給 bad 而完全排不出來（例如只有一對情侶兩個人）就回傳 null；沒給 bad 一定有結果。
function derange_(n, bad) {
  const ok = function (i, j) { return i !== j && !(bad && bad(i, j)); };
  const shuffled = function () {
    const a = [];
    for (let i = 0; i < n; i++) a.push(i);
    for (let i = n - 1; i > 0; i--) {                       // Fisher–Yates 洗牌
      const k = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[k]; a[k] = t;
    }
    return a;
  };
  for (let attempt = 0; attempt < 2000; attempt++) {          // 整個洗牌再檢查：每一種合格排法機率一樣
    const a = shuffled();
    if (a.every(function (v, i) { return ok(i, v); })) return a;
  }
  if (bad) {                                                  // 運氣不好或根本排不出來：逐個人試，找不到就放棄
    const used = [], res = [];
    let steps = 0;
    const go = function (i) {
      if (i === n) return true;
      if (++steps > 200000) return false;
      const cand = shuffled();
      for (let c = 0; c < cand.length; c++) {
        const v = cand[c];
        if (used[v] || !ok(i, v)) continue;
        used[v] = true; res[i] = v;
        if (go(i + 1)) return true;
        used[v] = false;
      }
      return false;
    };
    return go(0) ? res : null;
  }
  return Array.from({ length: n }, function (_, i) { return (i + 1) % n; });   // 理論上用不到：整圈往後挪一位
}

// 「情侶／夫妻」設定 → [[暱稱, 暱稱], …]。一行一組，用 ＋ + , ， 、 & ＆ 分開
function parseCouples_(text) {
  return String(text || '').split(/\r?\n/).map(function (line) {
    return line.split(/[＋+,，、&＆]/).map(function (x) { return x.trim(); }).filter(Boolean);
  }).filter(function (g) { return g.length >= 2; });
}

// 依參加的人（願望清單的列）算出一個 bad(i, j)：同一組的兩個人不能互抽
function coupleRule_(rows, groups) {
  const member = rows.map(function (r) {
    const ids = [];
    groups.forEach(function (g, gi) { if (g.some(function (n) { return sameNick_(n, r.nick); })) ids.push(gi); });
    return ids;
  });
  return function (i, j) { return member[i].some(function (g) { return member[j].indexOf(g) >= 0; }); };
}

// 抽籤。回傳 { perm, relaxed, missing }：relaxed＝情侶限制排不出來所以放寬了；missing＝設定裡有、但沒人用這個暱稱的名字
function drawPerm_(ss, rows) {
  const groups = parseCouples_(readSettings_(ss).couples);
  const missing = [];
  groups.forEach(function (g) {
    g.forEach(function (n) { if (!rows.some(function (r) { return sameNick_(n, r.nick); })) missing.push(n); });
  });
  let perm = groups.length ? derange_(rows.length, coupleRule_(rows, groups)) : derange_(rows.length);
  let relaxed = false;
  if (!perm) { perm = derange_(rows.length); relaxed = true; }
  return { perm: perm, relaxed: relaxed, missing: missing };
}

// 抽完之後給主揪看的補充說明（drawNow／redraw 的執行紀錄）
function drawNotes_(drawn) {
  let t = '';
  if (drawn.relaxed) t += '\n⚠️ 情侶／夫妻的限制在這個人數下排不出來，這次只避開了抽到自己。';
  if (drawn.missing.length) t += '\n⚠️ 「情侶／夫妻」設定裡的 ' + drawn.missing.join('、') + ' 目前沒有人用這個暱稱填（還沒填，或暱稱不一樣），所以限制還沒生效。';
  return t;
}

function pairRows_(ss) {
  const sheet = ss.getSheetByName(SHEET.pairs);
  if (!sheet) return [];
  return readRowsOf_(sheet, columns_(sheet, false, PAIR_COLUMNS), PAIR_COLUMNS)
    .filter(function (r) { return r.giverCode && r.receiverCode; });
}

function isDrawn_(ss) {
  return pairRows_(ss).length > 0;
}

function isRevealed_(ev) {
  return ev.revealMs !== null && ev.revealMs !== undefined && Date.now() >= ev.revealMs;
}

// 抽籤並寫進「配對」分頁（會先清掉舊的）。rows＝要參加抽籤的人（願望清單的列）
function writePairs_(ss, rows) {
  if (rows.length < 2) throw userError_('至少要兩個人才能抽籤。');
  const drawn = drawPerm_(ss, rows);
  const perm = drawn.perm;
  const sheet = ss.getSheetByName(SHEET.pairs);
  const cols = columns_(sheet, true, PAIR_COLUMNS);
  const old = sheet.getLastRow();
  for (let r = old; r >= 2; r--) sheet.deleteRow(r);
  const out = rows.map(function (giver, i) {
    const receiver = rows[perm[i]];
    const rec = { giver: giver.nick, receiver: receiver.nick, label: receiver.label, puzzle: receiver.puzzle,
                  giverCode: giver.code, receiverCode: receiver.code };
    const line = [];
    for (let k = 0; k < cols.width; k++) line.push('');
    PAIR_COLUMNS.forEach(function (c) { if (cols[c.key] >= 0) line[cols[c.key]] = asText_(rec[c.key]); });
    return line;
  });
  const need = 1 + out.length - sheet.getMaxRows();
  if (need > 0) sheet.insertRowsAfter(sheet.getMaxRows(), need);
  sheet.getRange(2, 1, out.length, cols.width).setValues(out);
  const notes = drawNotes_(drawn);
  if (notes) console.warn(notes.trim());
  return drawn;
}

// 收滿人數就自動抽（在 submitWishes 的鎖裡呼叫）。回傳這次有沒有抽
function drawIfReady_(ss, rows, event) {
  const roster = event.roster || [];
  if (rows.length < 2) return false;
  if (roster.length ? missingNames_(roster, rows).length : (!event.people || rows.length < event.people)) return false;
  if (isDrawn_(ss)) return false;
  writePairs_(ss, rows);
  return true;
}

// 有人打開網頁時順便檢查要不要抽：
// 有「參加名單」→ 名單上的人全部填完就抽（不看截止時間，遲到的人補填完才會抽）；
// 沒有名單 → 填寫截止一過，就用已經填好的人抽。至少 2 人，已經抽過不會動。
function autoDrawIfDue_(ss) {
  try {
    if (isDrawn_(ss)) return false;
    const ev = event_(ss);
    const roster = ev.roster || [];
    if (!roster.length && !(ev.deadlineMs && Date.now() > ev.deadlineMs)) return false;
    let done = false;
    withLock_(function () {
      if (isDrawn_(ss)) return;
      const sheet = ss.getSheetByName(SHEET.wishes);
      const rows = readRows_(sheet, columns_(sheet, false));
      if (rows.length < 2) return;
      if (roster.length && missingNames_(roster, rows).length) return;
      writePairs_(ss, rows);
      done = true;
    });
    return done;
  } catch (err) {
    console.warn('自動抽籤失敗：' + (err && err.message));
    return false;
  }
}

// 網頁要顯示的完整配對（只有公布之後才會用到）
function pairList_(ss) {
  const sheet = ss.getSheetByName(SHEET.wishes);
  const byCode = {};
  readRows_(sheet, columns_(sheet, false)).forEach(function (r) { byCode[r.code.toUpperCase()] = r; });
  return pairRows_(ss).map(function (p) {
    const g = byCode[p.giverCode.toUpperCase()], r = byCode[p.receiverCode.toUpperCase()];
    return { giver: g ? g.nick : p.giver, receiver: r ? r.nick : p.receiver, label: r ? r.label : p.label, puzzle: r ? r.puzzle : p.puzzle,
             hints: r ? [r.h1, r.h2, r.h3].filter(Boolean) : [] };      // 公布之後連提示也公開（公布之前整份清單一個字都不給）
  });
}

/** 網頁呼叫：用密碼查「我抽到的題目」。送禮的人只會看到題目，看不到是誰出的（公布之後才會顯示）。 */
function getAssignment(payload) {
  return guard_(function () {
    const ss = spreadsheet_();
    ensureSheets_(ss);
    const me = findByCode_(ss, payload && payload.code);
    autoDrawIfDue_(ss);
    const pairs = pairRows_(ss);
    if (!pairs.length) return { ok: true, drawn: false, assignment: null, board: board_(ss) };
    const mine = pairs.filter(function (p) { return p.giverCode.toUpperCase() === me.code.toUpperCase(); })[0];
    let assignment = null;
    if (mine) {
      const sheet = ss.getSheetByName(SHEET.wishes);
      const target = readRows_(sheet, columns_(sheet, false)).filter(function (r) {
        return r.code.toUpperCase() === mine.receiverCode.toUpperCase();
      })[0];
      if (target) {
        assignment = { label: target.label, puzzle: target.puzzle, h1: target.h1, h2: target.h2, h3: target.h3,
                       recipient: isRevealed_(event_(ss)) ? target.nick : '' };
      }
    }
    return { ok: true, drawn: true, assignment: assignment, board: board_(ss) };
  });
}

/**
 * 網頁呼叫：用「出題密碼」換「住宿密碼」分頁裡的內容（信箱密碼、Wi-Fi 密碼…）。
 * 這張分頁不會出現在 board / schedule 的任何回傳裡，只有這裡會在密碼正確時給。
 * 分頁格式：A 欄＝項目名稱、B 欄＝內容、C 欄＝說明（給主揪看的，不回傳）。內容留空的列不會顯示。
 */
function getSecrets(payload) {
  return guard_(function () {
    const ss = spreadsheet_();
    findByCode_(ss, payload && payload.code);           // 密碼不對會直接丟「找不到這組密碼」
    const sheet = ss.getSheetByName(SHEET.secrets);
    const items = [];
    if (sheet && sheet.getLastRow() >= 2) {
      sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getDisplayValues().forEach(function (r) {
        const label = String(r[0]).trim(), value = String(r[1]).trim();
        if (label && value) items.push({ label: label, value: value });
      });
    }
    return { ok: true, items: items };
  });
}

/** 主揪在編輯器執行：人數沒到齊（有人不來）時，用現在已經填的人直接抽籤。已經抽過的不會動。 */
function drawNow() {
  const ss = spreadsheet_();
  ensureSheets_(ss);
  let result = '';
  withLock_(function () {
    const sheet = ss.getSheetByName(SHEET.wishes);
    const rows = readRows_(sheet, columns_(sheet, true));
    if (isDrawn_(ss)) { result = '已經抽過了。要重抽請執行 redraw。'; return; }
    result = '✅ 抽籤完成，共 ' + rows.length + ' 人。結果在「配對」分頁。' + drawNotes_(writePairs_(ss, rows));
  });
  console.log(result);
}

/** 主揪在編輯器執行：清掉舊的配對，用現在已經填的人重新抽一次。 */
function redraw() {
  const ss = spreadsheet_();
  ensureSheets_(ss);
  let n = 0, note = '';
  withLock_(function () {
    const sheet = ss.getSheetByName(SHEET.wishes);
    const rows = readRows_(sheet, columns_(sheet, true));
    note = drawNotes_(writePairs_(ss, rows));
    n = rows.length;
  });
  console.log('✅ 重抽完成，共 ' + n + ' 人。結果在「配對」分頁。（注意：已經看過自己題目的人要重新查。）' + note);
}

function buildPairsSheet_(ss) {
  const sheet = ss.insertSheet(SHEET.pairs, Math.min(3, ss.getSheets().length));
  sheet.getRange(1, 1, sheet.getMaxRows(), PAIR_COLUMNS.length).setNumberFormat('@');
  sheet.getRange(1, 1, 1, PAIR_COLUMNS.length).setValues([PAIR_COLUMNS.map(function (c) { return c.header; })]);
  styleHeader_(sheet, PAIR_COLUMNS.length);
  PAIR_COLUMNS.forEach(function (c, i) {
    sheet.setColumnWidth(i + 1, c.width);
    if (c.hidden) sheet.hideColumns(i + 1);
  });
  sheet.getRange(1, 1).setNote(
    '大家都填好（收滿人數），或「填寫截止」時間一過，系統自動抽出來的配對：「送禮者」要準備「送給」那個人出的題目。\n' +
    '⚠️ 公布時間以前這是答案，不要截圖貼到群組。網頁上每個人只看得到自己要準備的題目，完整清單要到「活動設定」的「公布配對」時間才會顯示。\n' +
    '如果想重新來過：把這個分頁第 2 列以下刪光，但截止時間已過的話，下次有人打開網頁就又會自動抽一次，所以要先把「填寫截止」改到之後。\n' +
    '人沒到齊時，在 Apps Script 編輯器選 drawNow 執行就會用現有的人抽；想重抽就執行 redraw。');
}


/* ── 行程 ─────────────────────────────────── */
// 行程頁：每天依「小時」分格，大家都可以在任何一格新增內容。
// 暱稱是公開的（行程旁邊就會顯示是誰排的），不像題目那樣有隱私要求。

// 把「7」「07:00」「下午3點」「24:00」轉成整數小時；看不懂就用預設值
function parseHour_(value, fallback) {
  const s = String(value == null ? '' : value).trim();
  if (/^24(\s*[:：]\s*0{1,2})?$/.test(s)) return 24;
  const t = parseTime_(s);
  return t ? t.h : fallback;
}

// 設定表沒填（或是舊版試算表還沒有這幾列）就用預設值
function settingOrDefault_(s, key) {
  if (s && s[key]) return s[key];
  const d = SETTINGS.filter(function (x) { return x.key === key; })[0];
  return d ? d.value : '';
}

// 2027/01/01 往後推 offset 天，回傳 2027/01/02 這樣的字串
function dayKey_(d, offset) {
  const t = new Date(Date.UTC(d.y, d.mo - 1, d.d + offset));
  return t.getUTCFullYear() + '/' + pad2_(t.getUTCMonth() + 1) + '/' + pad2_(t.getUTCDate());
}

// 試算表裡手打的日期（2027/1/1、1/1…）統一成 2027/01/01
function normDay_(v) {
  const d = parseDate_(v);
  return d ? d.y + '/' + pad2_(d.mo) + '/' + pad2_(d.d) : '';
}

// 行程有哪幾天、每天從幾點排到幾點
function scheduleConfig_(ss) {
  const tz = ss.getSpreadsheetTimeZone() || Session.getScriptTimeZone() || 'Asia/Taipei';
  const s = readSettings_(ss);
  const first = parseDate_(settingOrDefault_(s, 'scheduleDate')) || parseDate_(SETTINGS.filter(function (x) { return x.key === 'scheduleDate'; })[0].value);
  const n = Math.max(1, Math.min(14, toInt_(settingOrDefault_(s, 'scheduleDays'), 1, 14)));
  const hour = function (key, fallback) { return parseHour_(settingOrDefault_(s, key), fallback); };
  const from = Math.max(0, Math.min(23, hour('scheduleFrom', 7)));
  const to = Math.max(1, Math.min(24, hour('scheduleTo', 24)));
  const firstFrom = Math.max(0, Math.min(23, hour('scheduleFirstFrom', 8)));
  const lastTo = Math.max(1, Math.min(24, hour('scheduleLastTo', 14)));
  const days = [];
  for (let i = 0; i < n; i++) {
    let f = i === 0 ? firstFrom : from;
    let t = i === n - 1 ? lastTo : to;
    if (t <= f) { f = from; t = to; }         // 第一天／最後一天的設定不合理，就退回每天的設定
    if (t <= f) { f = 7; t = 24; }            // 連每天的設定都不合理，退回預設
    const key = dayKey_(first, i);
    days.push({ key: key, dateMs: toMs_(parseDate_(key), { h: 12, m: 0 }, tz), from: f, to: t });
  }
  return { tz: tz, days: days };
}

// 回傳給網頁的行程：不含編輯碼
function schedule_(ss) {
  const cfg = scheduleConfig_(ss);
  const sheet = ss.getSheetByName(SHEET.schedule);
  const byDay = {};
  cfg.days.forEach(function (d) { byDay[d.key] = d; });
  const items = readRowsOf_(sheet, columns_(sheet, false, SCHEDULE_COLUMNS), SCHEDULE_COLUMNS)
    .map(function (r) {
      const hour = parseHour_(r.hour, -1);
      const d = byDay[normDay_(r.day)];
      let map = '';
      try { map = cleanMapUrl_(r.map); } catch (err) { map = ''; }      // 試算表裡手填了奇怪的網址就不顯示
      return { id: r.id, row: r._row, day: normDay_(r.day), hour: hour, end: rowEnd_(r, hour, d ? d.to : hour + 1),
               nick: r.nick, text: r.text, fixed: !!r.fixed, map: map,
               shared: !r.fixed && !r.token };       // 共用行程：主揪直接寫在試算表、沒有編輯碼的列，大家都能改、能刪
    })
    .filter(function (it) {
      const d = byDay[it.day];
      return it.text && d && it.hour >= d.from && it.hour < d.to;     // 不在行程範圍內的列不顯示
    });
  return { days: cfg.days, items: items };
}

/** 網頁呼叫：讀行程。 */
function getSchedule() {
  return guard_(function () {
    const ss = spreadsheet_();
    ensureSheets_(ss);
    return { ok: true, schedule: schedule_(ss), serverTime: Date.now() };
  });
}

function validateSlot_(cfg, p) {
  p = p || {};
  const nick = clean_(p.nick, LIMITS.nick);
  if (!nick) throw userError_('請填暱稱，大家才知道是誰排的。');
  const text = cleanLines_(p.text, LIMITS.sched);
  if (!text) throw userError_('請寫下要做什麼。');
  const key = normDay_(p.day);
  const day = cfg.days.filter(function (d) { return d.key === key; })[0];
  if (!day) throw userError_('這一天不在行程範圍內。');
  const hour = parseInt(p.hour, 10);
  if (isNaN(hour) || hour < day.from || hour >= day.to) throw userError_('這個時段不在行程範圍內。');
  // 結束時間可以不給（＝只排這 1 小時）；給了就要晚於開始，而且不能超過這一天排到的時間
  const noEnd = p.end === undefined || p.end === null || p.end === '';
  const end = noEnd ? hour + 1 : parseInt(p.end, 10);
  if (isNaN(end) || end <= hour || end > day.to) throw userError_('結束時間要晚於開始時間，而且不能超過這一天排到的時間。');
  return { nick: nick, text: text, day: key, hour: hour, end: end, map: cleanMapUrl_(p.map) };
}

// 這一列行程的結束時間：沒填、填壞了、或是早於開始，就當作只佔 1 小時；超過這一天的結束就截在 limit
function rowEnd_(r, start, limit) {
  const raw = parseHour_(r.end, 0);
  const end = raw > start ? raw : start + 1;
  return Math.min(end, Math.max(limit, start + 1));
}

// 只收 Google 地圖的連結（避免大家把奇怪的網址貼進來變成釣魚連結）。空白＝沒有；不合格丟錯誤；合格回傳乾淨的 https 網址
function cleanMapUrl_(v) {
  let s = String(v == null ? '' : v).trim();
  if (!s) return '';
  const bad = userError_('地圖連結只接受 Google 地圖的網址（maps.app.goo.gl、google.com/maps 開頭的那種），請從 Google 地圖按「分享」複製。');
  if (/\s/.test(s)) throw bad;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  const m = s.match(/^https?:\/\/([a-z0-9.-]+)(?::443)?([\/?#].*)?$/i);
  if (!m) throw bad;
  const host = m[1].toLowerCase();
  const rest = m[2] || '';
  const google = /^(www\.)?google\.com(\.tw)?$/.test(host) && /^\/maps(\/|\?|#|$)/i.test(rest);
  const ok = google ||
    /^maps\.google\.com(\.tw)?$/.test(host) ||
    host === 'maps.app.goo.gl' ||
    (host === 'goo.gl' && /^\/maps(\/|\?|#|$)/i.test(rest));
  if (!ok) throw bad;
  try {
    // 空白、中文和會破壞網頁的符號一律轉成 %xx
    s = 'https://' + host + rest.replace(/[^\x21-\x7e]|["'<>`\\]/g, function (c) {
      return c.charCodeAt(0) < 128 ? '%' + ('0' + c.charCodeAt(0).toString(16).toUpperCase()).slice(-2) : encodeURIComponent(c);
    });
  } catch (err) {
    throw bad;
  }
  if (s.length > LIMITS.map) throw userError_('地圖連結太長了，請用 Google 地圖「分享」給的短網址。');
  return s;
}

// 這個項目佔住的每個小時，各自已經排了幾項；任何一個小時滿了就回傳那個小時，沒滿回傳 -1
function fullHour_(rows, day, start, end, exceptId) {
  for (let h = start; h < end; h++) {
    const n = rows.filter(function (r) {
      if (!r.text || r.id === exceptId || normDay_(r.day) !== day) return false;
      const s = parseHour_(r.hour, -1);
      return s <= h && h < rowEnd_(r, s, 24);
    }).length;
    if (n >= LIMITS.schedSlot) return h;
  }
  return -1;
}

function scheduleRows_(sheet, cols) {
  return readRowsOf_(sheet, cols, SCHEDULE_COLUMNS).filter(function (r) { return r.text; });
}

/** 網頁呼叫：在某個小時格新增一項行程，回傳編輯碼（網頁會記在這台裝置上）。 */
function addScheduleItem(payload) {
  return guard_(function () {
    const p = payload || {};
    if (p.website) throw userError_('送出失敗，請重新整理後再試一次。'); // 隱藏欄位被填＝機器人
    const ss = spreadsheet_();
    ensureSheets_(ss);
    const data = validateSlot_(scheduleConfig_(ss), p);
    const id = Utilities.getUuid();
    const token = Utilities.getUuid();
    withLock_(function () {
      const sheet = ss.getSheetByName(SHEET.schedule);
      const cols = columns_(sheet, true, SCHEDULE_COLUMNS);
      const rows = scheduleRows_(sheet, cols);
      if (rows.length >= LIMITS.schedTotal) throw userError_('行程已經排得太滿了，請主揪整理一下試算表。');
      const full = fullHour_(rows, data.day, data.hour, data.end, '');
      if (full >= 0) throw userError_(pad2_(full) + ':00 這個小時已經排了 ' + LIMITS.schedSlot + ' 項，換個時段吧。');
      appendScheduleRow_(sheet, cols, { day: data.day, hour: pad2_(data.hour) + ':00', end: pad2_(data.end) + ':00', map: data.map,
                                        nick: data.nick, text: data.text, fixed: '', id: id, token: token });
    });
    return { ok: true, id: id, token: token, schedule: schedule_(ss) };
  });
}

// 能不能動這一列：固定提醒一律不行；有編輯碼的只有排的那支手機（編輯碼對得上）；沒有編輯碼的「共用行程」大家都行
function canEditRow_(row, token) {
  if (row.fixed) return false;
  if (!row.token) return true;
  return !!token && row.token === token;
}

/** 網頁呼叫：改行程（內容、暱稱、時段都可以改）。自己排的靠編輯碼；共用行程（沒有編輯碼）大家都能改。 */
function updateScheduleItem(payload) {
  return guard_(function () {
    const p = payload || {};
    const id = clean_(p.id, 64);
    const token = clean_(p.token, 64);
    if (!id) throw userError_('找不到這一筆行程。');
    const ss = spreadsheet_();
    ensureSheets_(ss);
    const data = validateSlot_(scheduleConfig_(ss), p);
    withLock_(function () {
      const sheet = ss.getSheetByName(SHEET.schedule);
      const cols = columns_(sheet, true, SCHEDULE_COLUMNS);
      const rows = scheduleRows_(sheet, cols);
      const row = rows.filter(function (r) { return r.id === id; })[0];
      if (!row) throw userError_('這一筆已經不在行程上了。');
      if (!canEditRow_(row, token)) throw userError_(row.fixed ? '「主揪提醒」不能改。' : '只能改自己排的行程喔。');
      const full = fullHour_(rows, data.day, data.hour, data.end, id);
      if (full >= 0) throw userError_(pad2_(full) + ':00 這個小時已經排了 ' + LIMITS.schedSlot + ' 項，換個時段吧。');
      const put = function (key, value) { if (cols[key] >= 0) sheet.getRange(row._row, cols[key] + 1).setValue(asText_(value)); };
      put('day', data.day); put('hour', pad2_(data.hour) + ':00'); put('end', pad2_(data.end) + ':00'); put('map', data.map);
      put('nick', data.nick); put('text', data.text);
    });
    return { ok: true, schedule: schedule_(ss) };
  });
}

/** 網頁呼叫：刪掉行程。自己排的靠編輯碼；共用行程（沒有編輯碼）大家都能刪。 */
function deleteScheduleItem(payload) {
  return guard_(function () {
    const p = payload || {};
    const id = clean_(p.id, 64);
    const token = clean_(p.token, 64);
    if (!id) throw userError_('找不到這一筆行程。');
    const ss = spreadsheet_();
    ensureSheets_(ss);
    let removed = '';
    withLock_(function () {
      const sheet = ss.getSheetByName(SHEET.schedule);
      const cols = columns_(sheet, true, SCHEDULE_COLUMNS);
      const row = scheduleRows_(sheet, cols).filter(function (r) { return r.id === id; })[0];
      if (!row) throw userError_('這一筆已經不在行程上了。');
      if (!canEditRow_(row, token)) throw userError_(row.fixed ? '「主揪提醒」不能刪。' : '只能刪自己排的行程喔。');
      removed = row.text;
      sheet.deleteRow(row._row);
    });
    return { ok: true, removed: removed, schedule: schedule_(ss) };
  });
}

// 最後一列「真的有資料」的列號（某幾個關鍵欄位有填才算），不被往下拉滿的格式影響
function lastDataRow_(sheet, cols, keys) {
  const last = sheet.getLastRow();
  if (last < 2) return 1;
  const values = sheet.getRange(2, 1, last - 1, cols.width).getDisplayValues();
  for (let i = values.length - 1; i >= 0; i--) {
    const filled = keys.some(function (k) { return cols[k] >= 0 && String(values[i][cols[k]]).trim(); });
    if (filled) return i + 2;
  }
  return 1;
}

function appendScheduleRow_(sheet, cols, rec) {
  const row = [];
  for (let i = 0; i < cols.width; i++) row.push('');
  SCHEDULE_COLUMNS.forEach(function (c) {
    if (cols[c.key] >= 0 && c.key in rec) row[cols[c.key]] = asText_(rec[c.key]);
  });
  const start = lastDataRow_(sheet, cols, ['day', 'text']) + 1;
  if (start > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), start - sheet.getMaxRows());
  sheet.getRange(start, 1, 1, cols.width).setValues([row]);
}

// 新建行程分頁時先放幾則來自民宿須知的固定提醒（「固定」欄有填，網頁上不能改；不要就整列刪掉）
function seedSchedule_(sheet, cols, cfg) {
  const last = cfg.days.length - 1;
  const seeds = [
    [0, 15, '入住：15:00 之後才能進房。車停在左邊黃色柵欄的暫停區，鑰匙在信箱（密碼看民宿須知），領完記得拍照給房東'],
    [0, 17, '天黑前開上山：山路沒路燈、路窄、不好會車。16:30–18:30 是蚊子時間，先擦防蚊液'],
    [0, 19, '交換禮物（暫定）：在室內進行，輪流拆禮物、說說看這題當初是怎麼解的'],
    [0, 21, '21:30 前結束戶外活動：移到室內、關窗開冷氣、音量放小（房東會打電話提醒）'],
    [last, 10, '退房前整理：餐具洗好晾乾、垃圾分類打包放屋外、廚餘包好放加蓋垃圾桶；鑰匙遙控器放回信箱並拍照給房東（退房時間 10:30 或 11:00，待確認）'],
  ];
  seeds.forEach(function (sd) {
    const day = cfg.days[sd[0]];
    if (!day || sd[1] < day.from || sd[1] >= day.to) return;
    appendScheduleRow_(sheet, cols, { day: day.key, hour: pad2_(sd[1]) + ':00', nick: '主揪提醒', text: sd[2], fixed: 'Y', id: Utilities.getUuid(), token: '' });
  });
}

function buildScheduleSheet_(ss) {
  const sheet = ss.insertSheet(SHEET.schedule, Math.min(2, ss.getSheets().length));
  sheet.getRange(1, 1, sheet.getMaxRows(), SCHEDULE_COLUMNS.length).setNumberFormat('@');
  sheet.getRange(1, 1, 1, SCHEDULE_COLUMNS.length).setValues([SCHEDULE_COLUMNS.map(function (c) { return c.header; })]);
  styleHeader_(sheet, SCHEDULE_COLUMNS.length);
  SCHEDULE_COLUMNS.forEach(function (c, i) {
    sheet.setColumnWidth(i + 1, c.width);
    if (c.hidden) sheet.hideColumns(i + 1);
  });
  sheet.getRange(1, 1).setNote(
    '每一列是某個小時格裡的一項行程，網頁上大家排的都會出現在這裡。\n' +
    '「固定」欄有填的是主揪的固定提醒，網頁上不能改；不需要就整列刪掉。\n' +
    '自己加一列：日期寫 2027/01/01、時段寫 15:00（開始時間），暱稱和行程內容也要填。\n' +
    '「結束時段」寫 17:00 這樣的結束時間（沒寫＝只佔 1 小時）；「地圖連結」貼 Google 地圖的分享網址（沒有就空著）。\n' +
    '日期或時段不在「活動設定」的行程範圍內的列，網頁不會顯示。');
  seedSchedule_(sheet, columns_(sheet, true, SCHEDULE_COLUMNS), scheduleConfig_(ss));
}

// 舊版試算表升級：把這次新增的設定列補在「活動設定」最後面（已經有的不動）
function addMissingSettings_(ss) {
  const sheet = ss.getSheetByName(SHEET.settings);
  const have = {};
  const last = sheet.getLastRow();
  if (last >= 2) sheet.getRange(2, 1, last - 1, 1).getDisplayValues().forEach(function (r) { have[String(r[0]).trim()] = true; });
  const missing = SETTINGS.filter(function (s) { return !have[s.label]; });
  if (!missing.length) return;
  const start = last + 1;
  const need = start + missing.length - 1 - sheet.getMaxRows();
  if (need > 0) sheet.insertRowsAfter(sheet.getMaxRows(), need);
  sheet.getRange(start, 1, missing.length, 3).setNumberFormat('@')
    .setValues(missing.map(function (s) { return [s.label, s.value, s.hint]; }));
  sheet.getRange(start, 1, missing.length, 1).setFontWeight('bold').setBackground('#f3eee0');
  sheet.getRange(start, 3, missing.length, 1).setFontColor('#80868b').setWrap(true);
}


/* ── 檢查與小工具 ─────────────────────────── */

function validate_(p) {
  p = p || {};
  if (p.website) throw userError_('送出失敗，請重新整理後再試一次。'); // 隱藏欄位被填＝機器人
  const nick = clean_(p.nick, LIMITS.nick);
  if (!nick) throw userError_('請填暱稱，大家才知道還有誰沒填。');
  const puzzle = cleanBopomofo_(p.puzzle);
  if (!puzzle) throw userError_('注音題目要用注音符號，例如「保溫瓶」寫成 ㄅㄨㄆ。');
  const h = [clean_(p.h1, LIMITS.hint), clean_(p.h2, LIMITS.hint), clean_(p.h3, LIMITS.hint)];
  if (!h[0] || !h[1]) throw userError_('至少要寫兩個提示，不然別人解不出來。');
  if (h[0] === h[1] || (h[2] && (h[2] === h[0] || h[2] === h[1]))) {
    throw userError_('提示不要重複，每一個都要給到不一樣的線索。');
  }
  return { nick: nick, puzzle: puzzle, h1: h[0], h2: h[1], h3: h[2] };
}

// 比對暱稱時忽略大小寫和空白，免得「小美」和「小 美」變成兩個人
function sameNick_(a, b) {
  return String(a || '').replace(/\s+/g, '').toLowerCase() ===
         String(b || '').replace(/\s+/g, '').toLowerCase();
}

// 只留注音符號本身（ㄅ U+3105 到 ㄩ U+3129），聲調、空白、其他文字一律去掉。
// 這同時擋掉最常見的失誤：直接把答案用中文打進題目欄。
function cleanBopomofo_(v) {
  return Array.from(String(v == null ? '' : v))
    .filter(function (ch) {
      const c = ch.charCodeAt(0);
      return c >= 0x3105 && c <= 0x3129;
    })
    .slice(0, LIMITS.puzzle)
    .join('');
}

// 控制字元換成空白、連續空白縮成一個，並依「字」（不切斷 emoji）截斷長度
function clean_(v, max) {
  const s = Array.from(String(v == null ? '' : v)).map(function (ch) {
    const c = ch.charCodeAt(0);
    return c < 32 || (c >= 127 && c < 160) || c === 8232 || c === 8233 ? ' ' : ch;
  }).join('').replace(/\s+/g, ' ').trim();
  return Array.from(s).slice(0, max).join('');
}

// 跟 clean_ 一樣，但保留換行：每行各自整理空白、去掉空行、最多 6 行。行程用「第一行標題＋下面幾行重點」
function cleanLines_(v, max) {
  const lines = String(v == null ? '' : v).replace(/\r\n?/g, '\n').split('\n').map(function (line) {
    return Array.from(line).map(function (ch) {
      const c = ch.charCodeAt(0);
      return c < 32 || (c >= 127 && c < 160) || c === 8232 || c === 8233 ? ' ' : ch;
    }).join('').replace(/\s+/g, ' ').trim();
  }).filter(Boolean).slice(0, 6);
  return Array.from(lines.join('\n')).slice(0, max).join('');
}

function toInt_(v, min, max) {
  const n = parseInt(String(v).replace(/[^0-9-]/g, ''), 10);
  return isNaN(n) ? min : Math.max(min, Math.min(max, n));
}

// 2027/01/01、2027-1-1、2027年1月1日、1/1（沒寫年份就用今年）
function parseDate_(value) {
  const s = String(value || '');
  let m = s.match(/(\d{4})\s*[\/\-.年]\s*(\d{1,2})\s*[\/\-.月]\s*(\d{1,2})\s*日?/);
  let y, mo, d;
  if (m) {
    y = +m[1]; mo = +m[2]; d = +m[3];
  } else {
    m = s.match(/(\d{1,2})\s*[\/\-.月]\s*(\d{1,2})\s*日?/);
    if (!m) return null;
    y = new Date().getFullYear(); mo = +m[1]; d = +m[2];
  }
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return { y: y, mo: mo, d: d, rest: s.slice(m.index + m[0].length) };
}

// 23:59、11：30、2359、下午5點、5點半
function parseTime_(value) {
  const s = String(value || '').trim();
  if (!s) return null;
  let h, min, m;
  if ((m = s.match(/^(\d{1,2})(\d{2})$/))) {
    h = +m[1]; min = +m[2];
  } else if ((m = s.match(/(\d{1,2})\s*[:：]\s*(\d{1,2})/))) {
    h = +m[1]; min = +m[2];
  } else if ((m = s.match(/(\d{1,2})\s*[點点時时]\s*(半|\d{1,2})?/))) {
    h = +m[1]; min = m[2] === '半' ? 30 : (m[2] ? +m[2] : 0);
  } else if ((m = s.match(/^(\d{1,2})\s*(am|pm)?$/i))) {
    h = +m[1]; min = 0;
  } else {
    return null;
  }
  if (/下午|晚上|傍晚|pm/i.test(s) && h < 12) h += 12;
  if (/上午|早上|凌晨|am/i.test(s) && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return { h: h, m: min };
}

function toMs_(day, time, tz) {
  const text = day.y + '/' + pad2_(day.mo) + '/' + pad2_(day.d) + ' ' + pad2_(time.h) + ':' + pad2_(time.m);
  return Utilities.parseDate(text, tz, 'yyyy/MM/dd HH:mm').getTime();
}

function pad2_(n) {
  return (n < 10 ? '0' : '') + n;
}

function spreadsheet_() {
  let ss = null;
  try {
    ss = SpreadsheetApp.getActiveSpreadsheet();
  } catch (err) {
    ss = null;
  }
  if (ss) return ss;
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  throw userError_('還沒完成設定：請主揪到 Apps Script 編輯器執行一次 setup。');
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw userError_('現在太多人同時操作，請再試一次。');
  try {
    const result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

function guard_(fn) {
  try {
    return fn();
  } catch (err) {
    if (err && err.userFacing) return { ok: false, error: err.message };
    console.error(err && err.stack ? err.stack : err);
    return { ok: false, error: '系統出了點狀況，請稍後再試。（' + (err && err.message ? err.message : err) + '）' };
  }
}

function userError_(message) {
  const err = new Error(message);
  err.userFacing = true;
  return err;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
