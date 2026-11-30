const { DUMMY_BOARD } = require('./configHelper');
const { createSummary, createMemberLines } = require('./boardProcessor');
const leaderboard = require('./aocFetch');
const notifier = require('./mattermostNotifier');
const POLLING_INTERVAL = DUMMY_BOARD ? 10 * 1000 : 15 * 60 * 1000;

async function postIfChanged(source = leaderboard, destination = notifier) {
    const oldBoard = source.getLastLeaderBoard();
    const newBoard = await source.getNewLeaderBoard();
    const message = createMemberLines(newBoard, oldBoard);
    if (message) {
        await destination.sendMessage(createSummary(newBoard, oldBoard), message,
            `Full [Leaderboard](${source.boardUrl})`);
    } else {
        console.log('No change detected.');
    }
    // A failed send must leave the previous checkpoint intact for the next poll.
    source.saveLeaderBoard(newBoard);
}

async function runBot() {
    console.log('AoC Mattermost notifier started.');
    async function poll() {
        try {
            await postIfChanged();
        } catch (error) {
            console.error(error.message);
        }
        // No overlapping fetches; errors are retried on the next scheduled poll.
        setTimeout(poll, POLLING_INTERVAL);
    }
    await poll();
}
module.exports = { runBot, postIfChanged };
