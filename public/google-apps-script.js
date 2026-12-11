/**
 * =========================================================================
 * PRZERWAPRO - SKRYPT GOOGLE APPS SCRIPT (ARKUSZ GOOGLE + POWIADOMIENIA PUSH)
 * =========================================================================
 *
 * Jeden wspólny skrypt obsługuje:
 * 1) Zapis i odczyt przerw w Twoim prywatnym Arkuszu Google (miesięczne zakładki)
 * 2) Prawdziwe powiadomienia Push w tle przez OneSignal (bez Cloudflare i bez serwerów!)
 *
 * Instrukcja wdrożenia w 2 minuty:
 * 1. Otwórz swój prywatny Arkusz Google na Dysku (lub utwórz sam skrypt na script.new).
 * 2. W menu górnym Arkusza kliknij: Rozszerzenia -> Apps Script.
 * 3. Skasuj wszystko co tam jest i wklej PONIŻSZY kod w całości.
 * 4. Kliknij ikonę dyskietki (Zapisz projekt).
 *
 * (OPCJONALNIE - dla prawdziwych powiadomień Push OneSignal):
 * 4a. W lewym menu Apps Script kliknij ikonę koła zębatego: "Ustawienia projektu".
 * 4b. Zjedź na sam dół do sekcji "Właściwości skryptu" (Script Properties).
 * 4c. Dodaj dwie właściwości i kliknij "Zapisz właściwości skryptu":
 *     - ONESIGNAL_APP_ID        -> Twój App ID z OneSignal (Settings -> Keys & IDs)
 *     - ONESIGNAL_REST_API_KEY  -> Twój REST API Key z OneSignal
 *
 * 5. W prawym górnym rogu kliknij: Wdróż (Deploy) -> Nowe wdrożenie (New deployment)
 *    (lub jeśli już wcześniej wdrażałeś: Zarządzaj wdrożeniami -> Ołówek -> Wersja: Nowa wersja).
 * 6. Wybierz typ: Aplikacja internetowa (Web app) i ustaw:
 *    - Wykonaj jako: Ja (Twój adres e-mail)
 *    - Kto ma dostęp: Każdy (Anyone)  <--- BARDZO WAŻNE!
 * 7. Kliknij "Wdróż", zaakceptuj uprawnienia Google i SKOPIUJ "Adres URL aplikacji internetowej" (/exec).
 * 8. Wklej ten adres w aplikacji PrzerwaPro w Ustawieniach. Gotowe!
 */

const POLISH_MONTHS = [
  'Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec',
  'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'
];

const RAW_DATA_SHEET_NAME = '_BazaDanych_';
const ONESIGNAL_API_URL = 'https://api.onesignal.com/notifications';
const ONESIGNAL_ID_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;

function getOneSignalConfig_() {
  const props = PropertiesService.getScriptProperties();
  const appId = (props.getProperty('ONESIGNAL_APP_ID') || '').trim();
  const restApiKey = (props.getProperty('ONESIGNAL_REST_API_KEY') || '').trim();
  return {
    appId: appId,
    restApiKey: restApiKey,
    configured: Boolean(appId && restApiKey)
  };
}

function callOneSignalCreate_(appId, restApiKey, payload) {
  const body = Object.assign({ app_id: appId }, payload);
  const response = UrlFetchApp.fetch(ONESIGNAL_API_URL, {
    method: 'post',
    contentType: 'application/json; charset=utf-8',
    headers: {
      Authorization: 'Key ' + restApiKey,
      Accept: 'application/json'
    },
    payload: JSON.stringify(body),
    muteHttpExceptions: true
  });

  const status = response.getResponseCode();
  let data = {};
  try {
    data = JSON.parse(response.getContentText() || '{}');
  } catch (err) {
    data = { raw: response.getContentText() };
  }

  return {
    ok: status >= 200 && status < 300,
    status: status,
    data: data
  };
}

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const action = params.action || 'ping';
    const callback = params.callback;

    // 1. Sprawdzenie konfiguracji OneSignal (nigdy nie zwraca tajnego REST API Key!)
    if (action === 'onesignal_config') {
      const osCfg = getOneSignalConfig_();
      return jsonResponse({
        success: true,
        configured: osCfg.configured,
        appId: osCfg.configured ? osCfg.appId : null,
        provider: 'apps_script',
        message: osCfg.configured
          ? 'Połączenie z OneSignal przez Google Apps Script jest gotowe!'
          : 'Brak właściwości ONESIGNAL_APP_ID lub ONESIGNAL_REST_API_KEY w Ustawieniach projektu Apps Script.'
      }, callback);
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();

    if (action === 'ping') {
      const osCfg = getOneSignalConfig_();
      if (!ss) {
        return jsonResponse({
          success: true,
          message: 'Skrypt PrzerwaPro działa (tryb samodzielny bez Arkusza).',
          spreadsheetTitle: 'Skrypt samodzielny',
          sheets: [],
          oneSignalConfigured: osCfg.configured
        }, callback);
      }
      return jsonResponse({
        success: true,
        message: 'Połączenie z Arkuszem PrzerwaPro działa prawidłowo!',
        spreadsheetTitle: ss.getName(),
        sheets: ss.getSheets().map(function (s) { return s.getName(); }),
        oneSignalConfigured: osCfg.configured
      }, callback);
    }

    if (action === 'get_breaks') {
      if (!ss) {
        return jsonResponse({ success: false, message: 'Ten skrypt nie jest przypisany do Arkusza Google.' }, callback);
      }
      const targetUser = (params.userName || '').trim().toLowerCase();
      const rawSheet = ss.getSheetByName(RAW_DATA_SHEET_NAME);
      if (!rawSheet || rawSheet.getLastRow() < 2) {
        return jsonResponse({ success: true, breaks: [] }, callback);
      }

      const rows = rawSheet.getDataRange().getValues();
      // Nagłówki wiersz 1: ID, Użytkownik, Data, Start, Koniec, CzasSekundy, Notatka, DayKey, Timestamp
      const breaks = [];
      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        const rowUser = String(row[1] || '').trim().toLowerCase();

        // Filtruj według użytkownika lub zwróć wszystkie dla sektora
        if (!targetUser || targetUser === 'all' || rowUser === targetUser) {
          breaks.push({
            id: String(row[0] || ''),
            userName: String(row[1] || ''),
            startTime: String(row[3] || ''),
            endTime: String(row[4] || ''),
            durationSeconds: Number(row[5]) || 0,
            note: String(row[6] || ''),
            dayKey: String(row[7] || '')
          });
        }
      }

      // Sortuj od najnowszych
      breaks.sort(function (a, b) {
        return new Date(b.startTime).getTime() - new Date(a.startTime).getTime();
      });

      return jsonResponse({
        success: true,
        breaks: breaks.slice(0, 500)
      }, callback);
    }

    return jsonResponse({ success: false, message: 'Nieznana akcja: ' + action }, callback);
  } catch (err) {
    return jsonResponse({ success: false, message: 'Błąd skryptu: ' + err.toString() }, e && e.parameter ? e.parameter.callback : null);
  }
}

function doPost(e) {
  try {
    let data = {};
    const contents = e && e.postData ? e.postData.contents : '';
    if (contents) {
      try {
        data = JSON.parse(contents);
      } catch (err) {
        // Fallback for urlencoded
      }
    }

    // Support standard HTML form submission (allows browser to pass SSO credentials via hidden iframe)
    if (!data.action && e && e.parameter) {
      data = e.parameter;
      if (typeof data.break === 'string') {
        try {
          data.break = JSON.parse(data.break);
        } catch (err) {}
      }
    }

    const action = data.action || 'record_break';

    // =========================================================================
    // AKCJE ONESIGNAL WEB PUSH (Planowanie, Anulowanie, Test)
    // =========================================================================
    if (action === 'onesignal_schedule') {
      return handleOneSignalSchedule_(data);
    }

    if (action === 'onesignal_cancel') {
      return handleOneSignalCancel_(data);
    }

    if (action === 'onesignal_test') {
      return handleOneSignalTest_(data);
    }

    // =========================================================================
    // AKCJA ZAPISU PRZERWY DO ARKUSZA GOOGLE
    // =========================================================================
    if (action === 'record_break') {
      const userName = (data.userName || 'Pracownik').trim();
      const b = data.break || {};
      const startTime = b.startTime ? new Date(b.startTime) : new Date();
      const endTime = b.endTime ? new Date(b.endTime) : new Date();
      const durationSeconds = Number(b.durationSeconds) || Math.round((endTime.getTime() - startTime.getTime()) / 1000);
      const note = b.note || '';
      const dayKey = b.dayKey || startTime.toISOString().slice(0, 10);
      const breakId = b.id || ('brk_' + Date.now());

      const ss = SpreadsheetApp.getActiveSpreadsheet();
      if (!ss) {
        return jsonResponse({ success: false, message: 'Ten skrypt nie jest przypisany do Arkusza Google.' });
      }

      // 1. Zapis do technicznej bazy danych (do szybkiego pobierania historii)
      recordIntoRawDatabase(ss, breakId, userName, startTime, endTime, durationSeconds, note, dayKey);

      // 2. Zapis do ładnej wizualnej zakładki z miesiącem i kolumną dla pracownika
      recordIntoVisualMonthlySheet(ss, userName, startTime, endTime, durationSeconds, note);

      const respObj = {
        success: true,
        message: 'Zapisano przerwę dla: ' + userName + ' w Arkuszu Google!'
      };

      // Jeśli wywołanie przyszło z ukrytego formularza w ramce iframe, zwróć HTML z postMessage
      if (data.format === 'html' || (e && e.parameter && e.parameter.format === 'html')) {
        return HtmlService.createHtmlOutput(
          '<!DOCTYPE html><html><body><script>' +
          'window.parent.postMessage({ type: "PRZERWAPRO_SHEET_SAVED", success: true, message: "' + respObj.message + '" }, "*");' +
          '</script><h3>' + respObj.message + '</h3></body></html>'
        );
      }

      return jsonResponse(respObj);
    }

    return jsonResponse({ success: false, message: 'Nieznana akcja POST: ' + action });
  } catch (err) {
    return jsonResponse({ success: false, message: 'Błąd wykonania skryptu: ' + err.toString() });
  }
}

function handleOneSignalSchedule_(data) {
  const cfg = getOneSignalConfig_();
  if (!cfg.configured) {
    return jsonResponse({
      success: false,
      message: 'Dodaj właściwości ONESIGNAL_APP_ID i ONESIGNAL_REST_API_KEY w Ustawieniach projektu Apps Script.'
    });
  }

  const subscriptionId = String(data.subscriptionId || '').trim();
  if (!ONESIGNAL_ID_REGEX.test(subscriptionId)) {
    return jsonResponse({ success: false, message: 'Brak prawidłowego identyfikatora urządzenia (subscriptionId).' });
  }

  const safeWarningMin = Math.max(1, Math.min(60, Number(data.warningMinutes) || 3));
  const safeAllowanceMin = Math.max(1, Math.min(240, Number(data.allowanceMinutes) || 30));
  const safeRemainingMin = Math.max(0, Math.min(240, Number(data.remainingMinutes) || safeAllowanceMin));
  const safeStartTime = typeof data.startTimeLabel === 'string' ? data.startTimeLabel.slice(0, 10) : '';
  const safeReturnTime = typeof data.returnTimeLabel === 'string' ? data.returnTimeLabel.slice(0, 10) : '';
  const safeAppUrl = (typeof data.appUrl === 'string' && data.appUrl.indexOf('https://') === 0) ? data.appUrl : null;

  const now = Date.now();
  const maxFuture = now + 24 * 60 * 60 * 1000;
  const notificationIds = [];
  const errors = [];

  function sendNowOrSchedule(isoTime, title, message, topic, immediate) {
    let sendAfter = null;
    if (!immediate) {
      if (typeof isoTime !== 'string') return;
      const ts = Date.parse(isoTime);
      if (isNaN(ts) || ts <= now + 5000 || ts > maxFuture) return;
      sendAfter = new Date(ts).toISOString();
    }

    const payload = {
      include_subscription_ids: [subscriptionId],
      target_channel: 'push',
      headings: { pl: title, en: title },
      contents: { pl: message, en: message },
      priority: 10,
      ttl: 3600,
      web_push_topic: topic
    };
    if (sendAfter) {
      payload.send_after = sendAfter;
    }
    if (safeAppUrl) {
      payload.web_url = safeAppUrl;
    }

    const result = callOneSignalCreate_(cfg.appId, cfg.restApiKey, payload);
    if (result.ok && result.data && typeof result.data.id === 'string') {
      if (!immediate) {
        notificationIds.push(result.data.id);
      }
    } else {
      errors.push((result.data && result.data.errors) || ('HTTP ' + result.status));
    }
  }

  // 1. Natychmiastowe powiadomienie Push na START z dokładną godziną powrotu (zastępuje zamarzający pasek)
  if (data.sendStartPush && safeReturnTime) {
    sendNowOrSchedule(
      null,
      '☕ Przerwa w toku • Powrót o ' + safeReturnTime,
      (safeStartTime ? ('Start: ' + safeStartTime + ' • ') : '') +
        'Limit przerwy: ' + safeRemainingMin + ' min. Alarm załączy się ' + safeWarningMin + ' min przed końcem.',
      'przerwapro-status',
      true
    );
  }

  // 2. Ostrzeżenie przed końcem przerwy (np. 3 min przed limitem)
  sendNowOrSchedule(
    data.warningTimeIso,
    '⚠️ Zostały tylko ' + safeWarningMin + ' min przerwy!',
    (safeReturnTime ? ('Powrót o ' + safeReturnTime + ' • ') : '') +
      'Kończy się limit (' + safeAllowanceMin + ' min). Czas wracać!',
    'przerwapro-warning',
    false
  );

  // 3. Koniec limitu przerwy (0 min)
  sendNowOrSchedule(
    data.limitTimeIso,
    '⏰ Koniec przerwy! Limit wykorzystany!',
    'Twój limit ' + safeAllowanceMin + ' min właśnie się skończył' +
      (safeReturnTime ? (' (' + safeReturnTime + ')') : '') + '. Wracaj na stanowisko!',
    'przerwapro-limit',
    false
  );

  // 4. Przypomnienie po przekroczeniu czasu (+5 min po limicie, jeśli nie kliknięto STOP)
  sendNowOrSchedule(
    data.overtimeTimeIso,
    '🚨 Przekroczono czas przerwy o 5 min!',
    'Przerwa nadal trwa w PrzerwaPro — pamiętaj kliknąć STOP i wrócić na stanowisko!',
    'przerwapro-overtime',
    false
  );

  return jsonResponse({
    success: notificationIds.length > 0 || Boolean(data.sendStartPush),
    notificationIds: notificationIds,
    errors: errors.length > 0 ? errors : undefined
  });
}

function handleOneSignalCancel_(data) {
  const cfg = getOneSignalConfig_();
  if (!cfg.configured) {
    return jsonResponse({ success: false, cancelled: [] });
  }

  const rawIds = Array.isArray(data.notificationIds) ? data.notificationIds.slice(0, 10) : [];
  const cancelled = [];

  for (let i = 0; i < rawIds.length; i++) {
    const id = String(rawIds[i] || '').trim();
    if (!ONESIGNAL_ID_REGEX.test(id)) continue;
    try {
      const cancelUrl = ONESIGNAL_API_URL + '/' + encodeURIComponent(id) + '?app_id=' + encodeURIComponent(cfg.appId);
      const response = UrlFetchApp.fetch(cancelUrl, {
        method: 'delete',
        headers: {
          Authorization: 'Key ' + cfg.restApiKey,
          Accept: 'application/json'
        },
        muteHttpExceptions: true
      });
      if (response.getResponseCode() >= 200 && response.getResponseCode() < 300) {
        cancelled.push(id);
      }
    } catch (err) {
      // Powiadomienie mogło już zostać wysłane
    }
  }

  return jsonResponse({ success: true, cancelled: cancelled });
}

function handleOneSignalTest_(data) {
  const cfg = getOneSignalConfig_();
  if (!cfg.configured) {
    return jsonResponse({
      success: false,
      message: 'Brak właściwości ONESIGNAL_APP_ID i ONESIGNAL_REST_API_KEY w Ustawieniach projektu Apps Script.'
    });
  }

  const subscriptionId = String(data.subscriptionId || '').trim();
  if (!ONESIGNAL_ID_REGEX.test(subscriptionId)) {
    return jsonResponse({ success: false, message: 'Brak prawidłowego identyfikatora urządzenia (subscriptionId).' });
  }

  const clampedDelay = Math.max(0, Math.min(60, Number(data.delaySeconds) || 0));
  const safeAppUrl = (typeof data.appUrl === 'string' && data.appUrl.indexOf('https://') === 0) ? data.appUrl : null;

  const payload = {
    include_subscription_ids: [subscriptionId],
    target_channel: 'push',
    headings: {
      pl: '🔔 Test Push PrzerwaPro działa!',
      en: '🔔 Test Push PrzerwaPro works!'
    },
    contents: {
      pl: clampedDelay > 0
        ? 'Powiadomienie dotarło z opóźnieniem ' + clampedDelay + 's — działa nawet przy zminimalizowanej aplikacji!'
        : 'Prawdziwe powiadomienia Push (OneSignal) są aktywne z dźwiękiem systemowym!',
      en: 'OneSignal Push notifications are active!'
    },
    priority: 10,
    ttl: 300
  };

  if (clampedDelay > 0) {
    payload.send_after = new Date(Date.now() + clampedDelay * 1000).toISOString();
  }
  if (safeAppUrl) {
    payload.web_url = safeAppUrl;
  }

  const result = callOneSignalCreate_(cfg.appId, cfg.restApiKey, payload);
  if (result.ok && result.data && result.data.id) {
    return jsonResponse({
      success: true,
      notificationId: result.data.id,
      message: clampedDelay > 0
        ? 'Zaplanowano testowe powiadomienie za ' + clampedDelay + ' sekund! Teraz zminimalizuj aplikację i poczekaj na dźwięk.'
        : 'Wysłano testowe powiadomienie Push!'
    });
  }

  return jsonResponse({
    success: false,
    message: 'Błąd OneSignal (' + result.status + '): ' + JSON.stringify((result.data && result.data.errors) || result.data)
  });
}

/**
 * 1. Zapis do bazy danych (ukrytej lub na końcu) dla szybkiego odczytu przez aplikację
 */
function recordIntoRawDatabase(ss, breakId, userName, startTime, endTime, durationSeconds, note, dayKey) {
  let sheet = ss.getSheetByName(RAW_DATA_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(RAW_DATA_SHEET_NAME);
    sheet.hideSheet(); // ukryta przed przypadkowym zepsuciem
    sheet.appendRow([
      'ID', 'Użytkownik', 'Data_ISO', 'Start_ISO', 'Koniec_ISO',
      'Czas_Sekundy', 'Notatka', 'DayKey', 'Data_Utworzenia'
    ]);
    sheet.getRange(1, 1, 1, 9).setFontWeight('bold').setBackground('#334155').setFontColor('#ffffff');
  }

  // Zapobiegaj dublom jeśli ten sam ID już istnieje
  const ids = sheet.getRange('A:A').getValues();
  for (let i = 1; i < ids.length; i++) {
    if (ids[i][0] === breakId) {
      return; // już zapisane
    }
  }

  sheet.appendRow([
    breakId,
    userName,
    startTime.toISOString().slice(0, 10),
    startTime.toISOString(),
    endTime.toISOString(),
    durationSeconds,
    note,
    dayKey,
    new Date().toISOString()
  ]);
}

/**
 * 2. Zapis do elegancko sformatowanej zakładki z bieżącym miesiącem
 */
function recordIntoVisualMonthlySheet(ss, userName, startTime, endTime, durationSeconds, note) {
  const monthName = POLISH_MONTHS[startTime.getMonth()] + ' ' + startTime.getFullYear();
  let sheet = ss.getSheetByName(monthName);

  if (!sheet) {
    sheet = ss.insertSheet(monthName, 0); // dodaj na początku jako pierwsza zakładka
    sheet.setTabColor('#f59e0b'); // elegancki bursztynowy kolor zakładki
  }

  // Szukaj kolumny przypisanej do tego pracownika w Wierszu 1
  let userStartCol = -1;
  const lastCol = Math.max(1, sheet.getLastColumn());
  const headerRow = sheet.getRange(1, 1, 1, Math.max(lastCol, 20)).getValues()[0];

  const targetHeader = ('Przerwy: ' + userName).toLowerCase();
  for (let c = 0; c < headerRow.length; c++) {
    if (String(headerRow[c] || '').trim().toLowerCase() === targetHeader) {
      userStartCol = c + 1; // 1-indexed
      break;
    }
  }

  // Jeśli pracownik nie ma jeszcze swoich kolumn w tym miesiącu -> stwórz ładny nagłówek
  if (userStartCol === -1) {
    // Znajdź pierwszą pustą kolumnę (z odstępem 1 kolumny jeśli to nie pierwsza)
    userStartCol = lastCol === 1 && sheet.getRange(1, 1).getValue() === '' ? 1 : lastCol + 2;

    // Nagłówek główny pracownika (scal 4 kolumny: Data, Start, Koniec, Czas)
    sheet.getRange(1, userStartCol, 1, 4).merge();
    const titleCell = sheet.getRange(1, userStartCol);
    titleCell.setValue('Przerwy: ' + userName);
    titleCell.setFontWeight('bold');
    titleCell.setFontSize(11);
    titleCell.setHorizontalAlignment('center');
    titleCell.setBackground('#0f172a'); // ciemny granat / Leroy slate
    titleCell.setFontColor('#f59e0b'); // bursztyn

    // Podnagłówki kolumn
    const subHeaders = [['Data', 'Od (Start)', 'Do (Koniec)', 'Czas trwania']];
    const subHeaderRange = sheet.getRange(2, userStartCol, 1, 4);
    subHeaderRange.setValues(subHeaders);
    subHeaderRange.setFontWeight('bold');
    subHeaderRange.setFontSize(10);
    subHeaderRange.setBackground('#1e293b');
    subHeaderRange.setFontColor('#f8fafc');
    subHeaderRange.setHorizontalAlignment('center');

    // Obramowanie nagłówków
    sheet.getRange(1, userStartCol, 2, 4).setBorder(
      true, true, true, true, true, true, '#475569', SpreadsheetApp.BorderStyle.SOLID
    );
  }

  // Znajdź kolejny wolny wiersz w kolumnie tego użytkownika
  const colValues = sheet.getRange(1, userStartCol, 500, 1).getValues();
  let nextRow = 3;
  for (let r = 2; r < colValues.length; r++) {
    if (!colValues[r][0]) {
      nextRow = r + 1;
      break;
    }
  }

  // Formatuj daty i godziny
  const pad = function (n) { return String(n).padStart(2, '0'); };
  const dateStr = startTime.getFullYear() + '-' + pad(startTime.getMonth() + 1) + '-' + pad(startTime.getDate());
  const startStr = pad(startTime.getHours()) + ':' + pad(startTime.getMinutes());
  const endStr = pad(endTime.getHours()) + ':' + pad(endTime.getMinutes());

  const minutes = Math.floor(durationSeconds / 60);
  const seconds = durationSeconds % 60;
  const durationStr = minutes + ' min' + (seconds > 0 ? (' ' + seconds + 's') : '') + (note ? (' (' + note + ')') : '');

  const rowData = [[dateStr, startStr, endStr, durationStr]];
  const dataRange = sheet.getRange(nextRow, userStartCol, 1, 4);
  dataRange.setValues(rowData);
  dataRange.setFontSize(10);
  dataRange.setHorizontalAlignment('center');

  // Naprzemienny kolor tła (zebra) dla czytelności
  if (nextRow % 2 === 0) {
    dataRange.setBackground('#f8fafc');
  } else {
    dataRange.setBackground('#ffffff');
  }

  // Eleganckie obramowanie wiersza
  dataRange.setBorder(
    true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID
  );

  // Wyróżnij kolumnę z czasem (pogrubienie)
  sheet.getRange(nextRow, userStartCol + 3).setFontWeight('bold');

  // Dopasuj szerokość kolumn dla czytelności
  for (let c = 0; c < 4; c++) {
    sheet.autoResizeColumn(userStartCol + c);
  }
}

function jsonResponse(data, callback) {
  if (callback && typeof callback === 'string' && /^[a-zA-Z0-9_]+$/.test(callback)) {
    return ContentService.createTextOutput(callback + '(' + JSON.stringify(data) + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
