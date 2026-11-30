const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { spawn } = require('node:child_process');
const { config, validateConfig } = require('../src/configHelper');
const { sendMessage, formatMessage, MAX_POST_LENGTH } = require('../src/mattermostNotifier');
const { postIfChanged } = require('../src/bot');
const leaderboard = require('../src/aocFetch');

const board = JSON.stringify({ members: {
    1: { id: '1', name: 'Ada Lovelace', stars: 1, local_score: 10,
        completion_day_level: { 1: { 1: { get_star_ts: '1796086800' } } } }
} });
const valid = {
    mattermostWebhookUrl: 'https://chat.example.com/hooks/secret',
    leaderboardUrl: 'https://adventofcode.com/2026/leaderboard/private/view/123',
    aocCookie: 'session=secret'
};

async function webhook(t, status = 200, body = 'ok') {
    const requests = [];
    const server = http.createServer(async (req, res) => {
        let payload = '';
        for await (const chunk of req) payload += chunk;
        requests.push({ method: req.method, url: req.url, headers: req.headers, payload: JSON.parse(payload) });
        res.writeHead(status);
        res.end(body);
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const previous = config.mattermostWebhookUrl;
    config.mattermostWebhookUrl = `http://127.0.0.1:${server.address().port}/hooks/test`;
    t.after(async () => {
        config.mattermostWebhookUrl = previous;
        await new Promise(resolve => server.close(resolve));
    });
    return requests;
}

test('validates Mattermost and AoC configuration, allowing cookie-free dummy mode', () => {
    assert.doesNotThrow(() => validateConfig(valid, false));
    assert.doesNotThrow(() => validateConfig({ ...valid, aocCookie: '' }, true));
    for (const [key, value] of [
        ['mattermostWebhookUrl', ''],
        ['mattermostWebhookUrl', 'ftp://chat.example.com/hooks/secret'],
        ['leaderboardUrl', 'https://example.com/2026/leaderboard/private/view/123'],
        ['leaderboardUrl', valid.leaderboardUrl + '.json'],
        ['aocCookie', '']
    ]) assert.throws(() => validateConfig({ ...valid, [key]: value }, false));
});

test('posts Mattermost JSON containing summary, fenced table, and leaderboard link', async t => {
    const requests = await webhook(t);
    const footer = `Full [Leaderboard](${valid.leaderboardUrl})`;
    await sendMessage('Ada: +1★', '1|Ada|10p|1★', footer);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].method, 'POST');
    assert.equal(requests[0].url, '/hooks/test');
    assert.equal(requests[0].headers['content-type'], 'application/json');
    assert.deepEqual(requests[0].payload, {
        text: `Ada: +1★\n\n\x60\x60\x60text\n1|Ada|10p|1★\n\x60\x60\x60\n\n${footer}`
    });
});

test('rejects webhook HTTP errors', async t => {
    await webhook(t, 403, 'rejected');
    await assert.rejects(sendMessage('update', 'table', 'link'), /HTTP 403/);
});

test('rejects unexpected webhook responses even with HTTP 200', async t => {
    await webhook(t, 200, '<html>login page</html>');
    await assert.rejects(sendMessage('update', 'table', 'link'), /HTTP 200/);
});

test('does not expose webhook secrets through network errors', async t => {
    t.mock.method(global, 'fetch', async () => { throw new Error('https://host/hooks/SECRET'); });
    await assert.rejects(sendMessage('update', 'table', 'link'), error => {
        assert.match(error.message, /failed or timed out/);
        assert.ok(!error.message.includes('SECRET'));
        return true;
    });
});

test('truncates oversized posts without losing closing fence or footer', () => {
    const text = formatMessage('summary', 'x'.repeat(20000), '[Leaderboard](https://adventofcode.com)');
    assert.equal(text.length, MAX_POST_LENGTH);
    assert.ok(text.endsWith('\n...\n```\n\n[Leaderboard](https://adventofcode.com)'));
    assert.equal(formatMessage('summary', 'name```', 'link').match(/```/g).length, 2);
});

test('failed delivery retains the checkpoint and retries the same update', async () => {
    let checkpoint = '{}';
    let saves = 0;
    let sends = 0;
    const source = {
        boardUrl: valid.leaderboardUrl,
        getLastLeaderBoard: () => checkpoint,
        getNewLeaderBoard: async () => board,
        saveLeaderBoard: value => { checkpoint = value; saves++; }
    };
    const destination = { sendMessage: async () => {
        if (++sends === 1) throw new Error('offline');
    } };
    await assert.rejects(postIfChanged(source, destination), /offline/);
    assert.equal(checkpoint, '{}');
    assert.equal(saves, 0);
    await postIfChanged(source, destination);
    assert.equal(checkpoint, board);
    assert.equal(sends, 2);
    await postIfChanged(source, destination);
    assert.equal(sends, 2, 'unchanged board must not be sent again');
});

test('a failed leaderboard fetch never posts or advances the snapshot', async () => {
    await assert.rejects(postIfChanged({
        getLastLeaderBoard: () => '{}',
        getNewLeaderBoard: async () => { throw new Error('AoC offline'); },
        saveLeaderBoard: () => assert.fail('must not save')
    }, { sendMessage: () => assert.fail('must not post') }), /AoC offline/);
});

test('fetches AoC JSON using its session cookie and rejects login pages', async t => {
    let calls = 0;
    t.mock.method(global, 'fetch', async (url, options) => {
        assert.equal(url, leaderboard.boardUrl + '.json');
        assert.equal(options.headers.Cookie, config.aocCookie);
        assert.equal(options.redirect, 'error');
        return new Response(++calls === 1 ? board : '<html>login</html>');
    });
    assert.equal(await leaderboard.getNewLeaderBoard(), board);
    await assert.rejects(leaderboard.getNewLeaderBoard(), /invalid leaderboard/);
});

test('creates missing storage and persists a reusable checkpoint', () => {
    const previous = process.cwd();
    const directory = mkdtempSync(join(tmpdir(), 'aoc-mattermost-test-'));
    try {
        process.chdir(directory);
        assert.equal(leaderboard.getLastLeaderBoard(), '{}');
        leaderboard.saveLeaderBoard(board);
        assert.equal(readFileSync('data/aocleaderboard.json', 'utf8'), board);
        assert.equal(leaderboard.getLastLeaderBoard(), board);
    } finally {
        process.chdir(previous);
        rmSync(directory, { recursive: true, force: true });
    }
});

test('entrypoint starts in dummy mode and posts a leaderboard to a local webhook', async t => {
    let receive;
    const received = new Promise(resolve => { receive = resolve; });
    const server = http.createServer(async (req, res) => {
        let body = '';
        for await (const chunk of req) body += chunk;
        res.end('ok');
        receive(JSON.parse(body));
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const child = spawn(process.execPath, ['src/index.js'], {
        env: { ...process.env, DUMMY_BOARD: 'true', aocCookie: '',
            mattermostWebhookUrl: `http://127.0.0.1:${server.address().port}/hooks/test`,
            leaderboardUrl: valid.leaderboardUrl },
        stdio: 'ignore'
    });
    let timer;
    t.after(async () => {
        clearTimeout(timer);
        const exited = once(child, 'exit');
        child.kill();
        await exited;
        await new Promise(resolve => server.close(resolve));
    });
    const payload = await Promise.race([received, new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Bot did not post within 5 seconds')), 5000);
    })]);
    assert.match(payload.text, /Francis/);
    assert.ok(payload.text.includes('```text\n'));
    assert.ok(payload.text.includes(valid.leaderboardUrl));
});
