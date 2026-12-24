// =============================================================
// 添付ファイル階層ZIP一括ダウンロード
// desktop.js  ─  GitHub Pages で配信する本体スクリプト
//
// ★ このファイルを GitHub に上げ直すだけで全施設に反映されます
//
// 一覧画面の流れ
//   ボタン → モーダル →（月を選んで）すぐ「ダウンロード」できる
//   「確認する」を押したときだけ、ステータス・添付ファイルの有無を表示
//   ・年月フィールドを設定している → モーダルで「対象月」を選ぶ
//   ・年月フィールドがない         → 今の一覧の絞り込み条件が対象
//   ・プロセス管理（ステータス）がないアプリでは、ステータスのチェックはしない
// 詳細画面
//   ボタン → 確認画面（ステータス・ファイル一覧）→ ZIP でダウンロード
// =============================================================

(function (PLUGIN_ID) {
  'use strict';

  var VERSION = '1.3.3';
  var CONCURRENCY = 6;          // 添付ファイルを同時に取得する数
  var COMPLETE_STATUS = '完了'; // 完了とみなすステータス名

  // --------------------------------------------------
  // プラグイン設定を読み込む
  // --------------------------------------------------
  function getConfig() {
    if (!PLUGIN_ID) {
      console.error('[bulk-download] プラグインIDが取得できませんでした。');
      return null;
    }
    var config = kintone.plugin.app.getConfig(PLUGIN_ID);
    return {
      attachmentFieldCode : config.attachmentFieldCode || '',
      folderFieldCode     : config.folderFieldCode     || '',
      personFieldCode     : config.personFieldCode     || '',
      zipFileName         : config.zipFileName         || '添付ファイル一括ダウンロード',
      buttonLabel         : config.buttonLabel         || '一括ダウンロード',
      allowedViewIds      : parseViewIds(config.allowedViewIds || ''),
    };
  }

  function parseViewIds(str) {
    if (!str || str.trim() === '') return [];
    return str.split(',').map(function (s) {
      return parseInt(s.trim(), 10);
    }).filter(function (n) {
      return !isNaN(n);
    });
  }

  function getCurrentViewId() {
    var match = location.search.match(/[?&]view=(\d+)/);
    return match ? parseInt(match[1], 10) : null;
  }

  function isAllowedView(allowedViewIds) {
    if (allowedViewIds.length === 0) return true;
    return allowedViewIds.indexOf(getCurrentViewId()) !== -1;
  }

  // HTMLに文字を入れるときの安全対策（< > などを無害化）
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  // --------------------------------------------------
  // 見た目（kintoneライク）
  // --------------------------------------------------
  function injectStyles() {
    if (document.getElementById('bulk-dl-plugin-style')) return;
    var style = document.createElement('style');
    style.id = 'bulk-dl-plugin-style';
    style.textContent = [
      // ボタンは連絡帳PDF作成プラグインのボタンと同じ見た目（2026-12-18 実測）
      //   白地・グレー枠1px・角丸4px・青文字16px・上下8px左右16px（高さ40px）・幅は文字に合わせる
      '#bulk-dl-plugin-btn, .bdl-detail-btn, .bdl-btn { display: inline-block; box-sizing: border-box;',
      '  padding: 8px 16px; height: auto; line-height: 22px; min-width: 0; margin: 0;',
      '  border: 1px solid #e3e7e8; border-radius: 4px; background-color: #fff; box-shadow: none;',
      '  color: #3498db; font-size: 16px; font-weight: normal; text-align: center; vertical-align: top;',
      '  outline: none; cursor: pointer; }',
      // 詳細画面のヘッダーの余白（上16px・右4px）
      '.bdl-detail-btn { margin: 16px 4px 0 0; }',
      // 一覧のボタンの位置と高さは alignIndexButton() が決める。ここは隣にボタンがないときの値
      //   （kintone標準のフィルター・集計アイコンと同じ上端・高さ48px）
      '#bulk-dl-plugin-btn { margin: 0 4px 0 0; padding: 0 16px; height: 48px; align-self: flex-start; flex-shrink: 0; white-space: nowrap; }',
      '#bulk-dl-plugin-btn:hover:not(:disabled), .bdl-detail-btn:hover:not(:disabled), .bdl-btn:hover:not(:disabled) {',
      '  background-color: #f7f9fa; }',
      '#bulk-dl-plugin-btn:disabled, .bdl-detail-btn:disabled, .bdl-btn:disabled {',
      '  background-color: #dbdcdd; border-color: #dbdcdd; color: #bababa; cursor: not-allowed; }',
      // ダウンロードが終わったら、3秒だけ文字を緑にする
      '#bulk-dl-plugin-btn.kt-done, .bdl-detail-btn.kt-done { color: #3f9142; }',

      '.bdl-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.45); z-index: 10000;',
      '  display: flex; align-items: center; justify-content: center; }',
      '.bdl-modal { background: #fff; width: 640px; max-width: 94vw; max-height: 88vh; border-radius: 4px;',
      '  box-shadow: 0 4px 24px rgba(0,0,0,0.3); display: flex; flex-direction: column; font-size: 14px; color: #333; }',
      '.bdl-head { padding: 16px 24px; border-bottom: 1px solid #e3e7e8; font-size: 18px; font-weight: bold; }',
      '.bdl-body { padding: 20px 24px; overflow-y: auto; }',
      '.bdl-foot { padding: 14px 24px; border-top: 1px solid #e3e7e8; display: flex; justify-content: flex-end; gap: 8px; }',
      '.bdl-row { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }',
      '.bdl-select { height: 40px; padding: 0 12px; font-size: 14px; border: 1px solid #e3e7e8; border-radius: 3px;',
      '  box-shadow: inset 0 1px 2px rgba(0,0,0,0.1); background: #fff; min-width: 180px; }',
      // モーダルの「ダウンロード」だけ主ボタン（青塗り）。形は通常ボタンと同じ
      '.bdl-btn-primary { background-color: #3498db; border-color: #3498db; color: #fff; }',
      '.bdl-btn-primary:hover:not(:disabled) { background-color: #1d6fa5; border-color: #1d6fa5; }',
      '.bdl-summary { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0 12px; }',
      '.bdl-chip { padding: 8px 12px; border-radius: 3px; background: #f7f9fa; border: 1px solid #e3e7e8; }',
      '.bdl-chip b { font-size: 16px; }',
      '.bdl-chip.ok { background: #eaf6ec; border-color: #b7dfbd; }',
      '.bdl-chip.ng { background: #fdecea; border-color: #f5c2bc; color: #b3261e; }',
      '.bdl-table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 13px; }',
      '.bdl-table th, .bdl-table td { border: 1px solid #e3e7e8; padding: 6px 8px; text-align: left; }',
      '.bdl-table th { background: #f7f9fa; }',
      '.bdl-h3 { font-weight: bold; margin: 14px 0 4px; }',
      '.bdl-msg { margin: 8px 0; }',
      '.bdl-msg.ok { color: #3f9142; font-weight: bold; }',
      '.bdl-msg.ng { color: #b3261e; font-weight: bold; }',
      '.bdl-check { display: flex; align-items: center; gap: 6px; margin-top: 12px; }',
      '.bdl-progress { margin-top: 10px; color: #666; }',
      '.bdl-hint { margin-top: 12px; font-size: 13px; color: #666; }',
      '.bdl-sub { font-size: 12px; color: #888; margin-left: 6px; }',
      '.bdl-files { margin: 4px 0 0; padding-left: 20px; }',
      '.bdl-files li { margin: 4px 0; }',
      '.bdl-warn { background: #fdecea; border: 1px solid #f5c2bc; color: #b3261e; padding: 8px 12px; border-radius: 3px; margin: 8px 0; }',
      '.bdl-okbox { background: #eaf6ec; border: 1px solid #b7dfbd; color: #3f9142; padding: 8px 12px; border-radius: 3px; margin: 8px 0; }',
      '.bdl-dl { display: grid; grid-template-columns: 90px 1fr; gap: 6px 12px; margin: 0 0 10px; }',
      '.bdl-dl dt { color: #888; }',
      '.bdl-dl dd { margin: 0; }',
    ].join('\n');
    document.head.appendChild(style);
  }

  // --------------------------------------------------
  // フォルダ名・ファイル名
  // --------------------------------------------------
  function toYearMonth(dateStr) {
    if (!dateStr) return '日付なし';
    var parts = dateStr.split('-');
    if (parts.length < 2) return '日付なし';
    return parts[0] + '年' + parts[1].padStart(2, '0') + '月';
  }

  function getFolderName(record, folderFieldCode) {
    if (!folderFieldCode) return '';
    var field = record[folderFieldCode];
    if (!field || !field.value) return '日付なし';
    return toYearMonth(field.value);
  }

  function getPersonName(record, personFieldCode) {
    if (!personFieldCode) return '';
    var field = record[personFieldCode];
    if (!field || !field.value) return '名前なし';
    return String(field.value).replace(/[/\\:*?"<>|]/g, '');
  }

  function deduplicateNames(files) {
    var countMap = {};
    return files.map(function (file) {
      var key   = file.zipPath;
      var count = countMap[key] || 0;
      countMap[key] = count + 1;
      if (count === 0) return file;
      var dot  = file.zipPath.lastIndexOf('.');
      var name = dot >= 0 ? file.zipPath.slice(0, dot) : file.zipPath;
      var ext  = dot >= 0 ? file.zipPath.slice(dot)    : '';
      return { zipPath: name + ' (' + count + ')' + ext, fileKey: file.fileKey };
    });
  }

  function collectFiles(records, config) {
    var files = [];
    records.forEach(function (record) {
      var attachField = record[config.attachmentFieldCode];
      if (!attachField || !attachField.value || attachField.value.length === 0) return;
      var folder = getFolderName(record, config.folderFieldCode);
      var person = getPersonName(record, config.personFieldCode);
      attachField.value.forEach(function (fileInfo) {
        var pathParts = [];
        if (folder) pathParts.push(folder);
        if (person) pathParts.push(person);
        pathParts.push(fileInfo.name);
        files.push({ zipPath: pathParts.join('/'), fileKey: fileInfo.fileKey });
      });
    });
    return files;
  }

  // --------------------------------------------------
  // レコード取得（指定した月だけ）
  // --------------------------------------------------
  function monthQuery(dateFieldCode, ym) {
    // ym = 'YYYY-MM'
    var y = parseInt(ym.slice(0, 4), 10);
    var m = parseInt(ym.slice(5, 7), 10);
    var lastDay = new Date(y, m, 0).getDate();
    return dateFieldCode + ' >= "' + ym + '-01" and ' +
           dateFieldCode + ' <= "' + ym + '-' + pad2(lastDay) + '"';
  }

  // 今の一覧の絞り込み条件（画面で絞り込んだ条件も含む）
  function getListCondition() {
    try {
      return kintone.app.getQueryCondition() || '';
    } catch (e) {
      console.error('[bulk-download] getQueryCondition() 失敗:', e);
      throw new Error('一覧の絞り込み条件を取得できませんでした。条件に削除済みのユーザー・選択肢などが含まれていないか確認してください。');
    }
  }

  async function getRecordsByQuery(appId, condition) {
    var allRecords = [];
    var offset = 0;
    var limit  = 500;
    while (true) {
      var query = (condition ? condition + ' ' : '') + 'order by $id asc limit ' + limit + ' offset ' + offset;
      var response = await kintone.api(
        kintone.api.url('/k/v1/records', true), 'GET', { app: appId, query: query }
      );
      allRecords = allRecords.concat(response.records);
      if (response.records.length < limit) break;
      offset += limit;
    }
    return allRecords;
  }

  // ステータス（プロセス管理）のフィールドを探す。無ければ null
  function getStatusValue(record) {
    var keys = Object.keys(record);
    for (var i = 0; i < keys.length; i++) {
      var f = record[keys[i]];
      if (f && f.type === 'STATUS') return f.value;
    }
    return null;
  }

  function getRecordId(record) {
    if (record.$id) return record.$id.value;
    var keys = Object.keys(record);
    for (var i = 0; i < keys.length; i++) {
      if (record[keys[i]] && record[keys[i]].type === 'RECORD_NUMBER') return record[keys[i]].value;
    }
    return '';
  }

  // --------------------------------------------------
  // チェック：ステータスが完了か・添付ファイルがあるか
  // --------------------------------------------------
  function checkRecords(records, config) {
    var result = {
      total: records.length,
      hasStatus: false,
      notComplete: [], // ステータスが完了でない
      noPdf: [],       // 添付ファイルが保存されていない
      statusCount: {}, // ステータス別の件数
    };
    records.forEach(function (r) {
      var status = getStatusValue(r);
      var attach = r[config.attachmentFieldCode];
      var hasPdf = !!(attach && attach.value && attach.value.length > 0);
      var info = {
        id     : getRecordId(r),
        date   : config.folderFieldCode && r[config.folderFieldCode] ? r[config.folderFieldCode].value : '',
        person : getPersonName(r, config.personFieldCode),
        status : status,
        hasPdf : hasPdf,
        record : r,
      };
      if (status !== null) {
        result.hasStatus = true;
        result.statusCount[status] = (result.statusCount[status] || 0) + 1;
        if (status !== COMPLETE_STATUS) result.notComplete.push(info);
      }
      if (!hasPdf) result.noPdf.push(info);
    });
    return result;
  }

  function sortByDatePerson(list) {
    return list.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return a.person < b.person ? -1 : (a.person > b.person ? 1 : 0);
    });
  }

  function renderTable(list, appId, opt) {
    var head = '<th>No.</th>' +
      (opt.hasDate   ? '<th>日付</th>'       : '') +
      (opt.hasPerson ? '<th>利用者</th>'     : '') +
      (opt.hasStatus ? '<th>ステータス</th>' : '') +
      '<th>添付ファイル</th><th></th>';
    var rows = sortByDatePerson(list).map(function (x) {
      var link = '/k/' + appId + '/show#record=' + encodeURIComponent(x.id);
      return '<tr>' +
        '<td>' + escapeHtml(x.id) + '</td>' +
        (opt.hasDate   ? '<td>' + escapeHtml(x.date || '-') + '</td>' : '') +
        (opt.hasPerson ? '<td>' + escapeHtml(x.person) + '</td>' : '') +
        (opt.hasStatus ? '<td>' + escapeHtml(x.status == null ? '-' : x.status) + '</td>' : '') +
        '<td>' + (x.hasPdf ? 'あり' : '<span style="color:#b3261e">なし</span>') + '</td>' +
        '<td><a href="' + link + '" target="_blank">開く</a></td>' +
        '</tr>';
    }).join('');
    return '<table class="bdl-table"><thead><tr>' + head +
      '</tr></thead><tbody>' + rows + '</tbody></table>';
  }

  // --------------------------------------------------
  // ZIP作成
  // --------------------------------------------------
  async function fetchFileBlob(fileKey) {
    var url = '/k/v1/file.json?fileKey=' + encodeURIComponent(fileKey);
    var response = await fetch(url, {
      method: 'GET',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    if (!response.ok) {
      throw new Error('ファイル取得失敗 (ステータス: ' + response.status + ')');
    }
    return await response.blob();
  }

  async function downloadAsZip(files, zipFileName, onProgress) {
    var dedupedFiles = deduplicateNames(files);
    var zip   = new JSZip(); // eslint-disable-line no-undef
    var total = dedupedFiles.length;
    // ファイルを同時に CONCURRENCY 件ずつ取得する（1件ずつより大幅に速い）
    var next = 0;
    var done = 0;
    onProgress('ファイル取得中... 0 / ' + total + ' 件');
    async function worker() {
      while (next < total) {
        var item = dedupedFiles[next++];
        var blob = await fetchFileBlob(item.fileKey);
        zip.file(item.zipPath, blob);
        done++;
        onProgress('ファイル取得中... ' + done + ' / ' + total + ' 件');
      }
    }
    var workers = [];
    for (var w = 0; w < Math.min(CONCURRENCY, total); w++) workers.push(worker());
    await Promise.all(workers);
    var zipCount = Object.keys(zip.files).filter(function (k) {
      return !zip.files[k].dir;
    }).length;
    onProgress('ZIP作成中...');
    var zipBlob = await zip.generateAsync({ type: 'blob' });
    var url = URL.createObjectURL(zipBlob);
    var a   = document.createElement('a');
    a.href     = url;
    a.download = zipFileName + '.zip';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
    return zipCount;
  }

  // --------------------------------------------------
  // モーダル
  // --------------------------------------------------
  function buildMonthOptions() {
    // 今月から24か月前まで。初期値は「前月」
    var now = new Date();
    var html = '';
    for (var i = 0; i < 24; i++) {
      var d  = new Date(now.getFullYear(), now.getMonth() - i, 1);
      var ym = d.getFullYear() + '-' + pad2(d.getMonth() + 1);
      var label = d.getFullYear() + '年' + pad2(d.getMonth() + 1) + '月';
      html += '<option value="' + ym + '"' + (i === 1 ? ' selected' : '') + '>' + label + '</option>';
    }
    return html;
  }

  // プロセス管理（ステータス）が有効なアプリかを調べる
  // ※ フォームのフィールド一覧はレコード閲覧権限で取れる（アプリ管理権限は不要）
  async function isStatusEnabled(appId) {
    try {
      var resp = await kintone.api(kintone.api.url('/k/v1/app/form/fields', true), 'GET', { app: appId });
      var props = resp.properties || {};
      return Object.keys(props).some(function (k) {
        return props[k].type === 'STATUS' && props[k].enabled;
      });
    } catch (e) {
      console.warn('[bulk-download] フィールド情報を取得できませんでした:', e);
      return false;
    }
  }

  // --------------------------------------------------
  // 一覧画面のモーダル
  //   月を選んで、すぐ「ダウンロード」できる。
  //   中身を先に見たいときだけ「確認する」を押す。
  // --------------------------------------------------
  async function openModal(config, mainButton) {
    if (document.getElementById('bdl-overlay')) return;
    var appId = kintone.app.getId();
    var useMonth = !!config.folderFieldCode; // 日付フィールドを設定していれば月で選ぶ
    var statusEnabled = await isStatusEnabled(appId);

    var overlay = document.createElement('div');
    overlay.id = 'bdl-overlay';
    overlay.className = 'bdl-overlay';
    overlay.innerHTML =
      '<div class="bdl-modal" role="dialog" aria-modal="true">' +
        '<div class="bdl-head">' + escapeHtml(config.buttonLabel) + '</div>' +
        '<div class="bdl-body">' +
          (useMonth
            ? '<div class="bdl-row"><label for="bdl-month">対象月</label>' +
              '<select id="bdl-month" class="bdl-select">' + buildMonthOptions() + '</select></div>'
            : '<div class="bdl-row">今の一覧の絞り込み条件に合うレコードが対象です。</div>') +
          (statusEnabled
            ? '<label class="bdl-check"><input type="checkbox" id="bdl-only-complete" checked>' +
              'ステータスが「' + COMPLETE_STATUS + '」のレコードだけダウンロードする</label>'
            : '') +
          '<div class="bdl-hint">すぐにダウンロードできます。先に中身を見たいときは「確認する」を押してください。</div>' +
          '<div id="bdl-result"></div>' +
          '<div id="bdl-progress" class="bdl-progress"></div>' +
        '</div>' +
        '<div class="bdl-foot">' +
          '<button id="bdl-close-btn" class="bdl-btn bdl-btn-normal">閉じる</button>' +
          '<button id="bdl-check-btn" class="bdl-btn bdl-btn-normal">確認する</button>' +
          '<button id="bdl-dl-btn" class="bdl-btn bdl-btn-primary">ダウンロード</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(overlay);

    var monthSel     = overlay.querySelector('#bdl-month');
    var onlyComplete = overlay.querySelector('#bdl-only-complete');
    var checkBtn     = overlay.querySelector('#bdl-check-btn');
    var closeBtn     = overlay.querySelector('#bdl-close-btn');
    var dlBtn        = overlay.querySelector('#bdl-dl-btn');
    var resultEl     = overlay.querySelector('#bdl-result');
    var progress     = overlay.querySelector('#bdl-progress');
    var busy         = false;
    var cache        = null; // { ym, records } 確認したときの取得結果を使い回す

    function close() {
      if (busy) return;
      overlay.remove();
    }
    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });

    function selectedYm() { return useMonth ? monthSel.value : null; }

    function resetView() {
      cache = null;
      resultEl.innerHTML = '';
      progress.textContent = '';
      dlBtn.textContent = 'ダウンロード';
    }
    if (monthSel) monthSel.addEventListener('change', resetView);

    function setBusy(on) {
      busy = on;
      dlBtn.disabled = on;
      checkBtn.disabled = on;
      closeBtn.disabled = on;
      if (monthSel) monthSel.disabled = on;
      if (onlyComplete) onlyComplete.disabled = on;
    }

    // 選んだ月（または一覧の条件）のレコードを取得する。確認済みなら使い回す
    async function loadRecords() {
      var ym = selectedYm();
      if (cache && cache.ym === ym) return cache.records;
      progress.textContent = 'レコードを取得中...';
      var condition = useMonth ? monthQuery(config.folderFieldCode, ym) : getListCondition();
      var records = await getRecordsByQuery(appId, condition);
      cache = { ym: ym, records: records };
      return records;
    }

    function targetRecords(records) {
      return records.filter(function (r) {
        var a = r[config.attachmentFieldCode];
        if (!(a && a.value && a.value.length > 0)) return false;
        if (onlyComplete && onlyComplete.checked) return getStatusValue(r) === COMPLETE_STATUS;
        return true;
      });
    }

    function updateDlLabel() {
      if (!cache) { dlBtn.textContent = 'ダウンロード'; return; }
      dlBtn.textContent = 'ダウンロード（' + collectFiles(targetRecords(cache.records), config).length + '件）';
    }
    if (onlyComplete) onlyComplete.addEventListener('change', updateDlLabel);

    checkBtn.addEventListener('click', async function () {
      if (busy) return;
      setBusy(true);
      resultEl.innerHTML = '';
      try {
        var records = await loadRecords();
        resultEl.innerHTML = renderResult(checkRecords(records, config), selectedYm(), appId, config);
        progress.textContent = '';
      } catch (error) {
        console.error('[bulk-download] エラー:', error);
        progress.textContent = '';
        resultEl.innerHTML = '<div class="bdl-msg ng">エラーが発生しました：' +
          escapeHtml(error.message || (error && error.code) || error) + '</div>';
      } finally {
        setBusy(false);
        updateDlLabel();
      }
    });

    dlBtn.addEventListener('click', async function () {
      if (busy) return;
      setBusy(true);
      try {
        var records = await loadRecords();
        var files = collectFiles(targetRecords(records), config);
        if (files.length === 0) {
          progress.innerHTML = '<span class="bdl-msg ng">ダウンロードできる添付ファイルがありません。' +
            '「確認する」で中身を確認してください。</span>';
          return;
        }
        var ym = selectedYm();
        var zipName = config.zipFileName + (ym ? '_' + ym.replace('-', '年') + '月' : '');
        var count = await downloadAsZip(files, zipName, function (msg) { progress.textContent = msg; });
        progress.innerHTML = '<span class="bdl-msg ok">ダウンロード完了（' + count + '件）</span>';
        mainButton.classList.add('kt-done');
        setTimeout(function () { mainButton.classList.remove('kt-done'); }, 3000);
      } catch (error) {
        console.error('[bulk-download] エラー:', error);
        progress.innerHTML = '<span class="bdl-msg ng">エラーが発生しました：' +
          escapeHtml(error.message || (error && error.code) || error) + '</span>';
      } finally {
        setBusy(false);
        updateDlLabel();
      }
    });
  }

  function renderResult(check, ym, appId, config) {
    var label = ym ? ym.replace('-', '年') + '月の' : '条件に合う';
    var opt = { hasDate: !!config.folderFieldCode, hasPerson: !!config.personFieldCode, hasStatus: check.hasStatus };
    if (check.total === 0) {
      return '<div class="bdl-msg ng">' + label + 'レコードはありません。</div>';
    }
    var html = '<div class="bdl-summary">' +
      '<div class="bdl-chip">対象レコード <b>' + check.total + '</b> 件</div>';
    if (check.hasStatus) {
      var done = check.total - check.notComplete.length;
      html += '<div class="bdl-chip ' + (check.notComplete.length ? 'ng' : 'ok') + '">' +
        COMPLETE_STATUS + ' <b>' + done + '</b> 件 / 未完了 <b>' + check.notComplete.length + '</b> 件</div>';
    }
    html += '<div class="bdl-chip ' + (check.noPdf.length ? 'ng' : 'ok') + '">添付ファイルなし <b>' +
      check.noPdf.length + '</b> 件</div></div>';

    if (check.hasStatus && check.notComplete.length) {
      var breakdown = Object.keys(check.statusCount).filter(function (s) {
        return s !== COMPLETE_STATUS;
      }).map(function (s) {
        return escapeHtml(s) + ' ' + check.statusCount[s] + '件';
      }).join('、');
      html += '<div class="bdl-h3">ステータスが「' + COMPLETE_STATUS + '」になっていないレコード（' +
        breakdown + '）</div>' + renderTable(check.notComplete, appId, opt);
    }
    var noPdfOnly = check.noPdf.filter(function (x) {
      return check.notComplete.indexOf(x) === -1;
    });
    if (noPdfOnly.length) {
      html += '<div class="bdl-h3">添付ファイルが保存されていないレコード' +
        (check.hasStatus ? '（' + COMPLETE_STATUS + '済み）' : '') + '</div>' +
        renderTable(noPdfOnly, appId, opt);
    }
    if ((!check.hasStatus || !check.notComplete.length) && !check.noPdf.length) {
      html += '<div class="bdl-msg ok">すべて' + (check.hasStatus ? COMPLETE_STATUS + 'で、' : '') +
        '添付ファイルも保存されています。</div>';
    }
    return html;
  }

  // --------------------------------------------------
  // 一覧のボタンの位置と高さを、隣のボタンにそろえる
  //   隣のボタンの余白や高さはアプリによって違うので、画面で実際に測って合わせる
  //   隣にボタンがなければ、kintone標準のアイコンの高さ（48px）にそろえる
  // --------------------------------------------------
  function alignIndexButton(button, headerSpace) {
    if (!button.isConnected) return;
    button.style.marginTop = '0px';
    button.style.height = '';

    var myTop = button.getBoundingClientRect().top;
    var others = headerSpace.querySelectorAll('button, input[type="button"], a[class*="button"]');
    for (var i = 0; i < others.length; i++) {
      if (others[i] === button) continue;
      var rect = others[i].getBoundingClientRect();
      if (rect.width === 0 || rect.height < 24 || rect.height > 60) continue; // 見えないもの・ボタンでないもの
      var diff = Math.round(rect.top - myTop);
      if (diff < -2 || diff > 24) continue; // 折り返して別の段にあるもの
      button.style.height = Math.round(rect.height) + 'px';
      button.style.marginTop = Math.max(0, diff) + 'px';
      return;
    }
  }

  function keepIndexButtonAligned(button, headerSpace) {
    var align = function () { alignIndexButton(button, headerSpace); };
    align();
    // ほかのプラグインのボタンがあとから出てきたとき・画面の幅が変わったときも合わせ直す
    new MutationObserver(align).observe(headerSpace, { childList: true, subtree: true });
    window.addEventListener('resize', align);
    [300, 1000, 3000].forEach(function (ms) { setTimeout(align, ms); });
  }

  // --------------------------------------------------
  // 一覧画面にボタンを置く
  // --------------------------------------------------
  kintone.events.on('app.record.index.show', function (event) {
    var config = getConfig();
    if (!config) return event;
    if (!config.attachmentFieldCode) return event;
    if (!isAllowedView(config.allowedViewIds)) return event;
    if (document.getElementById('bulk-dl-plugin-btn')) return event;

    injectStyles();

    var headerSpace = kintone.app.getHeaderMenuSpaceElement();
    if (!headerSpace) return event;

    var button = document.createElement('button');
    button.id          = 'bulk-dl-plugin-btn';
    button.textContent = config.buttonLabel;
    button.title       = 'bulk-download-plugin v' + VERSION;
    button.addEventListener('click', function () {
      var cfg = getConfig();
      if (cfg) openModal(cfg, button);
    });

    headerSpace.appendChild(button);
    keepIndexButtonAligned(button, headerSpace);
    return event;
  });

  // --------------------------------------------------
  // 詳細画面：ボタン → 確認画面 → ダウンロード
  // --------------------------------------------------
  function formatSize(bytes) {
    var n = parseInt(bytes, 10);
    if (isNaN(n)) return '';
    if (n >= 1048576) return (n / 1048576).toFixed(1) + 'MB';
    return Math.max(1, Math.round(n / 1024)) + 'KB';
  }

  function openDetailModal(config, mainButton) {
    if (document.getElementById('bdl-overlay')) return;
    // 画面を開いた後に更新されていても大丈夫なよう、今のレコードを使う
    var record = kintone.app.record.get().record;
    var attach = record[config.attachmentFieldCode];
    var list   = (attach && attach.value) || [];
    var status = getStatusValue(record); // プロセス管理がなければ null

    // ZIP名：設定のZIP名_利用者名_日付（設定していない項目は付けない）
    var parts = [config.zipFileName];
    if (config.personFieldCode) parts.push(getPersonName(record, config.personFieldCode));
    var dateVal = config.folderFieldCode && record[config.folderFieldCode] ? record[config.folderFieldCode].value : '';
    if (dateVal) parts.push(dateVal.replace(/-/g, ''));
    if (parts.length === 1) parts.push('No' + getRecordId(record));
    var zipName = parts.join('_').replace(/[/\\:*?"<>|]/g, '');

    // 上に出す情報（設定していない項目・ないものは出さない）
    var info = '';
    if (config.personFieldCode) info += '<dt>利用者</dt><dd>' + escapeHtml(getPersonName(record, config.personFieldCode)) + '</dd>';
    if (config.folderFieldCode) info += '<dt>日付</dt><dd>' + escapeHtml(dateVal || '-') + '</dd>';
    if (status !== null)        info += '<dt>ステータス</dt><dd>' + escapeHtml(status) + '</dd>';
    info = info ? '<dl class="bdl-dl">' + info + '</dl>' : '';

    var notes = '';
    if (status !== null && status !== COMPLETE_STATUS) {
      notes += '<div class="bdl-warn">ステータスが「' + COMPLETE_STATUS + '」になっていません（' + escapeHtml(status) + '）。</div>';
    }
    if (list.length === 0) {
      notes += '<div class="bdl-warn">添付ファイルが保存されていません。</div>';
    } else if (!notes) {
      notes += '<div class="bdl-okbox">' + (status !== null ? 'ステータスは「' + COMPLETE_STATUS + '」です。' : '') +
        '添付ファイルが' + list.length + '件あります。</div>';
    }

    var fileList = list.length
      ? '<div class="bdl-h3">ダウンロードするファイル</div><ul class="bdl-files">' +
        list.map(function (f) {
          return '<li>' + escapeHtml(f.name) + '<span class="bdl-sub">' + formatSize(f.size) + '</span></li>';
        }).join('') + '</ul>' +
        '<div class="bdl-hint">ZIP名：' + escapeHtml(zipName) + '.zip</div>'
      : '';

    var overlay = document.createElement('div');
    overlay.id = 'bdl-overlay';
    overlay.className = 'bdl-overlay';
    overlay.innerHTML =
      '<div class="bdl-modal" role="dialog" aria-modal="true" style="width:520px">' +
        '<div class="bdl-head">このレコードの添付ファイルをダウンロード</div>' +
        '<div class="bdl-body">' + info + notes + fileList +
          '<div id="bdl-progress" class="bdl-progress"></div>' +
        '</div>' +
        '<div class="bdl-foot">' +
          '<button id="bdl-close-btn" class="bdl-btn bdl-btn-normal">閉じる</button>' +
          '<button id="bdl-dl-btn" class="bdl-btn bdl-btn-primary"' + (list.length ? '' : ' disabled') + '>' +
            'ダウンロード（' + list.length + '件）</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(overlay);

    var closeBtn = overlay.querySelector('#bdl-close-btn');
    var dlBtn    = overlay.querySelector('#bdl-dl-btn');
    var progress = overlay.querySelector('#bdl-progress');
    var busy = false;

    function close() { if (!busy) overlay.remove(); }
    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });

    dlBtn.addEventListener('click', async function () {
      if (busy || list.length === 0) return;
      busy = true;
      dlBtn.disabled = true;
      closeBtn.disabled = true;
      try {
        var files = deduplicateNames(list.map(function (f) {
          return { zipPath: f.name, fileKey: f.fileKey };
        }));
        var count = await downloadAsZip(files, zipName, function (msg) { progress.textContent = msg; });
        progress.innerHTML = '<span class="bdl-msg ok">ダウンロード完了（' + count + '件）</span>';
        mainButton.classList.add('kt-done');
        setTimeout(function () { mainButton.classList.remove('kt-done'); }, 3000);
      } catch (error) {
        console.error('[bulk-download] エラー:', error);
        progress.innerHTML = '<span class="bdl-msg ng">エラーが発生しました：' + escapeHtml(error.message) + '</span>';
      } finally {
        busy = false;
        dlBtn.disabled = false;
        closeBtn.disabled = false;
      }
    });
  }

  kintone.events.on('app.record.detail.show', function (event) {
    var config = getConfig();
    if (!config) return event;
    if (!config.attachmentFieldCode) return event;
    if (document.getElementById('bulk-dl-plugin-detail-btn')) return event;

    injectStyles();

    var headerSpace = kintone.app.record.getHeaderMenuSpaceElement();
    if (!headerSpace) return event;

    var button = document.createElement('button');
    button.id          = 'bulk-dl-plugin-detail-btn';
    button.className   = 'bdl-detail-btn';
    button.textContent = config.buttonLabel;
    button.title       = 'bulk-download-plugin v' + VERSION;
    button.addEventListener('click', function () {
      var cfg = getConfig();
      if (cfg) openDetailModal(cfg, button);
    });

    headerSpace.appendChild(button);
    return event;
  });

})(window.__BULK_DOWNLOAD_PLUGIN_ID__ || kintone.$PLUGIN_ID);
