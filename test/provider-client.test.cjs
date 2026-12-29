'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeBaseUrl, buildEndpoint, explainForbidden, listModels, createChatCompletion,
} = require('../src/main/providers/provider-client.cjs');

test('normalizes API base URLs and removes endpoint suffixes', () => {
  assert.equal(normalizeBaseUrl('https://api.groq.com/openai/v1/'), 'https://api.groq.com/openai/v1');
  assert.equal(normalizeBaseUrl('https://api.groq.com/openai/v1/chat/completions'), 'https://api.groq.com/openai/v1');
  assert.equal(normalizeBaseUrl('https://api.groq.com/openai/v1/models'), 'https://api.groq.com/openai/v1');
});

test('builds models and chat endpoints exactly once', () => {
  const base = 'https://api.groq.com/openai/v1';
  assert.equal(buildEndpoint(base, 'models'), base + '/models');
  assert.equal(buildEndpoint(base + '/chat/completions', 'chat/completions'), base + '/chat/completions');
});

test('rejects insecure external HTTP and malformed URLs', () => {
  assert.throws(() => normalizeBaseUrl('http://api.groq.com/openai/v1'), /HTTPS/);
  assert.throws(() => normalizeBaseUrl('not-a-url'), /Некорректный адрес/);
});

test('explains Groq organization and project model restrictions', () => {
  assert.match(explainForbidden('model_permission_blocked_org', '', 'https://api.groq.com/openai/v1/chat/completions'), /организации Groq/);
  assert.match(explainForbidden('model_permission_blocked_project', '', 'https://api.groq.com/openai/v1/chat/completions'), /проекта Groq/);
});

test('lists models using the supplied key without exposing it', async () => {
  let captured;
  const models = await listModels({
    baseUrl: 'https://api.groq.com/openai/v1',
    apiKey: 'secret-test-key',
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return new Response(JSON.stringify({ data: [{ id: 'z-model' }, { id: 'a-model', name: 'A Model' }] }), { status: 200 });
    },
  });
  assert.equal(captured.url, 'https://api.groq.com/openai/v1/models');
  assert.equal(captured.options.headers.Authorization, 'Bearer secret-test-key');
  assert.deepEqual(models.map(item => item.id), ['a-model', 'z-model']);
});

test('surfaces Groq 403 error code and actionable explanation', async () => {
  await assert.rejects(
    listModels({
      baseUrl: 'https://api.groq.com/openai/v1',
      apiKey: 'secret-test-key',
      fetchImpl: async () => new Response(JSON.stringify({
        error: {
          message: 'The model is blocked at the project level.',
          type: 'permissions_error',
          code: 'model_permission_blocked_project',
        },
      }), { status: 403, headers: { 'x-request-id': 'req-test-123' } }),
    }),
    error => {
      assert.match(error.message, /HTTP 403/);
      assert.match(error.message, /model_permission_blocked_project/);
      assert.match(error.message, /Project → Limits/);
      assert.match(error.message, /req-test-123/);
      assert.equal(error.message.includes('secret-test-key'), false);
      return true;
    },
  );
});

test('connection test sends a minimal chat request without agent tools', async () => {
  let sent;
  const result = await createChatCompletion({
    baseUrl: 'https://api.groq.com/openai/v1',
    apiKey: 'secret-test-key',
    model: 'openai/gpt-oss-120b',
    messages: [{ role: 'user', content: 'ping' }],
    fetchImpl: async (url, options) => {
      sent = { url, options, body: JSON.parse(options.body) };
      return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'pong' } }] }), { status: 200 });
    },
  });
  assert.equal(result.content, 'pong');
  assert.equal(sent.url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal('tools' in sent.body, false);
  assert.equal('tool_choice' in sent.body, false);
});
