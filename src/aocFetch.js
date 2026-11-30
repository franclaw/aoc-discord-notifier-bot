const { readFileSync, writeFileSync, mkdirSync, renameSync } = require('fs');
const { getDummyBoard } = require('./test/dummyBoard');
const { config, KEEP_ALL_LEADERBOARDS, DUMMY_BOARD, DONT_USE_PERMANENT_STORAGE } = require('./configHelper');
const boardUrl = config.leaderboardUrl;
let lastLeaderBoard = '{}';

function getLastLeaderBoard() {
    if (DONT_USE_PERMANENT_STORAGE || DUMMY_BOARD) return lastLeaderBoard;
    try {
        return readFileSync('./data/aocleaderboard.json', 'utf8');
    } catch (error) {
        if (error.code === 'ENOENT') return '{}';
        throw error;
    }
}

async function getNewLeaderBoard() {
    let text;
    if (DUMMY_BOARD) {
        text = getDummyBoard();
    } else {
        console.log(`Requesting leaderboard from [${boardUrl}]`);
        let response;
        try {
            response = await fetch(boardUrl + '.json', {
                headers: { Cookie: config.aocCookie },
                signal: AbortSignal.timeout(30000),
                redirect: 'error'
            });
        } catch {
            throw new Error('AoC leaderboard request failed or timed out.');
        }
        if (!response.ok) throw new Error(`AoC leaderboard request failed (HTTP ${response.status}). Check your session cookie.`);
        text = await response.text();
    }
    let board;
    try { board = JSON.parse(text); } catch {}
    if (!board || !board.members || typeof board.members !== 'object' || Array.isArray(board.members)) {
        throw new Error('AoC returned an invalid leaderboard. Check your session cookie and leaderboard URL.');
    }
    return text;
}

function saveLeaderBoard(text) {
    if (DONT_USE_PERMANENT_STORAGE || DUMMY_BOARD) {
        lastLeaderBoard = text;
        return;
    }
    if (KEEP_ALL_LEADERBOARDS) {
        mkdirSync('./data/old', { recursive: true });
        writeFileSync(`./data/old/aocleaderboard-${Date.now()}.json`, getLastLeaderBoard());
    }
    mkdirSync('./data', { recursive: true });
    writeFileSync('./data/aocleaderboard.json.tmp', text);
    renameSync('./data/aocleaderboard.json.tmp', './data/aocleaderboard.json');
}
module.exports = { boardUrl, getLastLeaderBoard, getNewLeaderBoard, saveLeaderBoard };
