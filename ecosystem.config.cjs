// PM2 process definition. Kept as .cjs (CommonJS) deliberately — package.json
// sets "type": "module" for the app itself, but PM2 loads config files with
// require(), which chokes on a bare .js file in an ESM package.
module.exports = {
    apps: [
        {
            name: 'barbelladmin',
            script: 'index.js',
            cwd: __dirname,
            exec_mode: 'fork',
            instances: 1,
            autorestart: true,
            max_restarts: 20,
            restart_delay: 5000,
            // max_restarts only counts *unstable* restarts — ones where the
            // process died inside min_uptime, which defaults to 1s. A logged-out
            // session takes ~10s to fail, so on 2026-08-20 every restart counted
            // as stable, the cap never engaged, and it looped 73 times. Raising
            // min_uptime makes a process that dies within a minute count as
            // flapping, so 20 really is the ceiling.
            min_uptime: 60_000,
            env: {
                NODE_ENV: 'production'
                // To capture Baileys' raw frames again — the only way to see
                // what the server actually sends around a failure — set
                // WA_LOG_LEVEL: 'trace' and WA_LOG_FILE: 'bot-baileys.log'
                // here and redeploy. It writes megabytes an hour and records
                // message content in clear, so take it back out afterwards.
                // See lib/waLogger.js.
            }
        }
    ]
};
