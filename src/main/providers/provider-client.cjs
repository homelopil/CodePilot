'use strict';

const DEFAULT_TIMEOUT_MS = 30000;
const REQUEST_ID_HEADERS = ['x-request-id', 'request-id', 'x-groq-request-id', 'cf-ray'];

function normalizeBaseUrl(input) {
  const raw = String(input || '').trim();
  if (!raw) throw new Error('Укажи адрес API в настройках.');
  let url;
  try { url = new URL(raw); }
  catch { throw new Error('Некорректный адрес API. Укажи полный адрес, например https://api.groq.com/openai/v1.'); }
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Адрес API должен использовать HTTPS (HTTP разрешён только для локальных серверов).');
  if (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('Для внешнего API требуется защищённое соединение HTTPS.');
  if (url.username || url.password || url.search || url.hash) throw new Error('В адресе API не должно быть логина, пароля, query-параметров или hash.');
  url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/(chat\/completions|models)$/i, '');
  return url.toString().replace(/\/+$/, '');
}

function buildEndpoint(baseUrl, resource) {
  const base = normalizeBaseUrl(baseUrl);
  const suffix = String(resource || '').replace(/^\/+/, '');
  if (!suffix || suffix.includes('..')) throw new Error('Некорректный путь API.');
  return base + '/' + suffix;
}

function getRequestId(headers) {
  for (const name of REQUEST_ID_HEADERS) {
    const value = headers && headers.get ? headers.get(name) : '';
    if (value) return name + ': ' + value;
  }
  return '';
}

function extractErrorDetails(data, raw) {
  const error = data && data.error;
  if (error && typeof error === 'object') {
    const message = typeof error.message === 'string' ? error.message.trim() : '';
    const type = typeof error.type === 'string' ? error.type.trim() : '';
    const code = typeof error.code === 'string' ? error.code.trim() : '';
    const details = [message, type && ('тип: ' + type), code && ('код: ' + code)].filter(Boolean);
    if (details.length) return { message: details.join(' | ').slice(0, 1800), code, type };
    try { return { message: JSON.stringify(error).slice(0, 1800), code, type }; } catch { /* use raw body */ }
  }
  const message = [data && data.message, data && data.detail].find(value => typeof value === 'string' && value.trim());
  return { message: String(message || raw || 'Сервер не вернул описание ошибки.').trim().slice(0, 1800), code: '', type: '' };
}

function explainForbidden(code, message, endpoint, requestId) {
  if (code === 'model_permission_blocked_org') {
    return 'Модель запрещена политикой организации Groq. Владелец организации должен разрешить её в Organization → Limits. CodePilot не может снять это ограничение.';
  }
  if (code === 'model_permission_blocked_project') {
    return 'Модель запрещена политикой проекта Groq. Проверь Project → Limits для проекта, которому принадлежит API-ключ. CodePilot не может снять это ограничение.';
  }
  const lower = String(message || '').trim().toLowerCase();
  const edgeId = String(requestId || '').toLowerCase();
  if (edgeId.startsWith('cf-ray:') && (lower === 'forbidden' || lower.includes('cloudflare'))) {
    return 'Получен обычный ответ Forbidden вместе с Cloudflare Ray ID, а не структурированная ошибка модели Groq. Это указывает на отказ на сетевом периметре/edge и само по себе НЕ доказывает, что модель запрещена. Следующий шаг — проверить тот же API-ключ, тот же проект, тот же endpoint и ту же модель вне CodePilot; если там запрос проходит, передать Cloudflare Ray ID в поддержку Groq и проверить сетевой фильтр.';
  }
  if (lower.includes('access denied') || lower.includes('network settings') || lower.includes('cloudflare')) {
    return 'Сервер или сетевой фильтр отклонил доступ. Сравни тот же ключ, проект и endpoint в другом клиенте; если там запрос проходит, передай ID запроса провайдеру.';
  }
  return 'Провайдер вернул HTTP 403 (доступ запрещён) для ' + endpoint + '. Проверь права ключа, проект/организацию и разрешения модели. Если Playground работает, убедись, что там выбран тот же проект и используется тот же ключ.';
}

async function requestJson({ fetchImpl = globalThis.fetch, endpoint, operation, apiKey, method = 'GET', body, provider, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  if (typeof fetchImpl !== 'function') throw new Error('В этой версии Node.js недоступен fetch.');
  if (!apiKey || !String(apiKey).trim()) throw new Error('Добавь API-ключ в настройках.');
  const headers = { Authorization: 'Bearer ' + String(apiKey).trim(), Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (provider === 'OpenRouter') {
    headers['HTTP-Referer'] = 'https://codepilot.local';
    headers['X-Title'] = 'CodePilot';
  }

  let response;
  try {
    response = await fetchImpl(endpoint, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const detail = error && error.name === 'TimeoutError'
      ? 'Превышено время ожидания (' + Math.round(timeoutMs / 1000) + ' с).'
      : 'Не удалось подключиться к API: ' + (error && error.message || String(error));
    throw new Error(operation + ': ' + detail + '\nАдрес: ' + endpoint);
  }

  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : null; } catch { /* retain provider raw response */ }
  if (!response.ok) {
    const details = extractErrorDetails(data, raw);
    const requestId = getRequestId(response.headers);
    const lines = [
      operation + ': HTTP ' + response.status + (response.statusText ? ' (' + response.statusText + ')' : '') + '.',
      'Адрес: ' + endpoint,
      'Ответ сервера: ' + details.message,
    ];
    if (requestId) lines.push((requestId.toLowerCase().startsWith('cf-ray:') ? 'Cloudflare Ray ID: ' : 'ID запроса: ') + requestId.replace(/^cf-ray:\s*/i, ''));
    if (response.status === 403) lines.push('Диагностика: ' + explainForbidden(details.code, details.message, endpoint, requestId));
    /** @type {Error & { status: number; code?: string; type?: string; requestId?: string }} */
    const error = Object.assign(new Error(lines.join('\n')), {
      status: response.status,
      code: details.code,
      type: details.type,
      requestId,
    });
    throw error;
  }
  if (!data || typeof data !== 'object') {
    throw new Error(operation + ': сервер вернул не JSON.\nАдрес: ' + endpoint + '\nОтвет: ' + String(raw).slice(0, 500));
  }
  return data;
}

async function listModels({ baseUrl, apiKey, provider, fetchImpl, timeoutMs = undefined }) {
  const endpoint = buildEndpoint(baseUrl, 'models');
  const data = await requestJson({ fetchImpl, endpoint, operation: 'Получение списка моделей', apiKey, provider, body: undefined, timeoutMs });
  if (!Array.isArray(data.data)) throw new Error('Список моделей вернулся в неожиданном формате (' + endpoint + '). Ожидался массив data[].');
  return data.data
    .filter(model => model && typeof model.id === 'string' && model.id.trim())
    .map(model => ({ id: model.id, name: typeof model.name === 'string' && model.name ? model.name : model.id }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

async function createChatCompletion({ baseUrl, apiKey, provider, model, messages, tools, fetchImpl, timeoutMs = undefined }) {
  if (!String(model || '').trim()) throw new Error('Выбери модель в настройках.');
  if (!Array.isArray(messages) || messages.length === 0) throw new Error('Нет сообщений для отправки.');
  const endpoint = buildEndpoint(baseUrl, 'chat/completions');
  const body = { model: String(model).trim(), messages };
  if (Array.isArray(tools) && tools.length) {
    body.tools = tools;
    body.tool_choice = 'auto';
  }
  const data = await requestJson({
    fetchImpl, endpoint, operation: 'Запрос модели', apiKey, provider,
    method: 'POST', body, timeoutMs: timeoutMs || 60000,
  });
  const message = data && data.choices && data.choices[0] && data.choices[0].message;
  if (!message) {
    const detail = data && data.error && data.error.message || 'В ответе отсутствует choices[0].message.';
    throw new Error('Несовместимый формат Chat Completions API (' + endpoint + '): ' + String(detail).slice(0, 1000));
  }
  return message;
}


async function diagnoseConnection({ baseUrl, apiKey, provider, model, fetchImpl, timeoutMs = undefined }) {
  if (!String(model || '').trim()) throw new Error('Выбери модель в настройках.');
  let models;
  try {
    models = await listModels({ baseUrl, apiKey, provider, fetchImpl, timeoutMs });
  } catch (error) {
    // Некоторые OpenAI-совместимые серверы не реализуют /models. Для них проверяем chat напрямую.
    if (![404, 405, 501].includes(Number(error && error.status))) {
      error.message = 'ЭТАП 1/2 — проверка доступа к API завершилась ошибкой.\n' + (error.message || String(error));
      throw error;
    }
  }

  if (models) {
    const found = models.some(item => item.id === String(model).trim());
    if (!found) {
      const error = Object.assign(new Error('ЭТАП 1/2 — API доступен, но выбранная модель отсутствует в списке моделей этого ключа. Проверь точный ID модели и проект, к которому привязан ключ. Запрос чата не отправлялся.'), {
        code: 'MODEL_NOT_AVAILABLE',
      });
      throw error;
    }
  }

  try {
    await createChatCompletion({
      baseUrl, apiKey, provider, model,
      messages: [{ role: 'user', content: 'Ответь одним словом: подключение работает.' }],
      tools: undefined,
      fetchImpl, timeoutMs,
    });
  } catch (error) {
    error.message = 'ЭТАП 1/2 — доступ к API: ' + (models ? 'успешно.' : 'endpoint /models не поддерживается, продолжили проверку напрямую.') +
      '\nЭТАП 2/2 — проверка выбранной модели завершилась ошибкой.\n' + (error.message || String(error));
    throw error;
  }

  return 'ЭТАП 1/2 — доступ к API: ' + (models ? 'успешно, получено моделей: ' + models.length : 'endpoint /models не поддерживается; проверка продолжена напрямую.') +
    '\nЭТАП 2/2 — запрос выбранной модели: успешно. Подключение работает.';
}

module.exports = { normalizeBaseUrl, buildEndpoint, extractErrorDetails, explainForbidden, listModels, createChatCompletion, diagnoseConnection };
