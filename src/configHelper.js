const configFromJson = require('../config.json');
require('dotenv').config({ quiet: true });

const config = {};
for (const key of ['mattermostWebhookUrl', 'aocCookie', 'leaderboardUrl']) {
    config[key] = process.env[key] || configFromJson[key] || '';
}
const DUMMY_BOARD = process.env.DUMMY_BOARD === 'true';
const DONT_USE_PERMANENT_STORAGE = process.env.DONT_USE_PERMANENT_STORAGE === 'true';
const KEEP_ALL_LEADERBOARDS = process.env.KEEP_ALL_LEADERBOARDS === 'true';

function validateConfig(values = config, dummyBoard = DUMMY_BOARD) {
    let webhook;
    try { webhook = new URL(values.mattermostWebhookUrl); } catch {}
    if (!webhook || !['https:', 'http:'].includes(webhook.protocol) ||
        !/\/hooks\/[^/]+\/?$/.test(webhook.pathname) || webhook.username || webhook.password) {
        throw new Error('Set mattermostWebhookUrl to your Mattermost incoming webhook URL.');
    }
    let leaderboard;
    try { leaderboard = new URL(values.leaderboardUrl); } catch {}
    if (!leaderboard || leaderboard.origin !== 'https://adventofcode.com' ||
        !/^\/\d{4}\/leaderboard\/private\/view\/\d+$/.test(leaderboard.pathname) ||
        leaderboard.search || leaderboard.hash || leaderboard.username || leaderboard.password) {
        throw new Error('Set leaderboardUrl to https://adventofcode.com/YEAR/leaderboard/private/view/ID (without .json).');
    }
    if (!dummyBoard && !/^session=\S+$/.test(values.aocCookie || '')) {
        throw new Error('Set aocCookie to session=YOUR_AOC_SESSION_COOKIE.');
    }
}
module.exports = { config, validateConfig, DUMMY_BOARD, DONT_USE_PERMANENT_STORAGE, KEEP_ALL_LEADERBOARDS };
