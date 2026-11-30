const { config } = require('./configHelper');

// Below Mattermost's default 16,383-character post limit, including Markdown.
const MAX_POST_LENGTH = 16000;

function formatMessage(title, message, postFix) {
    // Keep leaderboard names from closing the fenced code block.
    const table = String(message).replace(/`/g, "'");
    const prefix = `${title}\n\n` + '```text\n';
    const suffix = '\n```\n\n' + postFix;
    const budget = MAX_POST_LENGTH - prefix.length - suffix.length;
    if (budget < 4) throw new Error('Mattermost message header/footer exceeds the post limit.');
    const body = table.length > budget ? table.slice(0, budget - 4) + '\n...' : table;
    return prefix + body + suffix;
}

async function sendMessage(title, message, postFix) {
    const text = formatMessage(title, message, postFix);
    let response;
    try {
        response = await fetch(config.mattermostWebhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text }),
            signal: AbortSignal.timeout(30000),
            redirect: 'error'
        });
    } catch {
        // Fetch errors can include the secret webhook URL; never log them.
        throw new Error('Mattermost webhook request failed or timed out.');
    }
    const body = await response.text();
    if (!response.ok || body.trim() !== 'ok') {
        throw new Error(`Mattermost webhook rejected the post (HTTP ${response.status}).`);
    }
    console.log('Posted leaderboard update to Mattermost.');
}
module.exports = { sendMessage, formatMessage, MAX_POST_LENGTH };
