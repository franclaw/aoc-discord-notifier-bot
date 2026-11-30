const { runBot } = require('./bot');
const { validateConfig } = require('./configHelper');

try {
    validateConfig();
    runBot().catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    });
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
