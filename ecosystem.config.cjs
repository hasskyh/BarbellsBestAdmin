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
            env: {
                NODE_ENV: 'production'
            }
        }
    ]
};
