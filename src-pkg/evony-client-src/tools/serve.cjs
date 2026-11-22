// Dev tool: run the local server on a scratch data folder for checking the new client.
//   node tools/serve.cjs <data dir> <http port> [game speed]   (game port = http port + 1000, policy port = http port + 2000)
const path = require('path'), fs = require('fs');
const dir = path.resolve(process.argv[2] || path.join(__dirname, 'data')), http = Number(process.argv[3] || 8080), speed = Number(process.argv[4] || 1);
fs.mkdirSync(dir, { recursive: true });
const SERVER = process.env.EVONY_SERVER_DIR || path.resolve(__dirname, '../../server');   // the server folder (next to this one)
process.chdir(SERVER);
require(path.join(SERVER, 'src/server.js')).main({ dataDir: dir, cacheDir: path.join(dir, 'cache'), httpPort: http, gamePort: http + 1000, policyPort: http + 2000, logLevel: 'info', assetCdn: '', speed });
