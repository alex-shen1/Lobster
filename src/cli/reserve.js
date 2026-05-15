// CLI wrapper around reserveTennis. Outputs JSON on stdout for the bot to parse.
// Usage: node src/cli/reserve.js --date 2026-05-10 --time 18:00 [--dry-run]
import 'dotenv/config';
import { reserveTennis } from '../tools/reserveTennis.js';

function parseArgs(argv) {
  const out = { dryRun: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--date') out.date = argv[++i];
    else if (a === '--time') out.time = argv[++i];
    else if (a === '--dry-run') out.dryRun = true;
  }
  return out;
}

const args = parseArgs(process.argv);
if (!args.date || !args.time) {
  console.error('Usage: node src/cli/reserve.js --date YYYY-MM-DD --time HH:MM [--dry-run]');
  process.exit(2);
}

try {
  const result = await reserveTennis(args);
  console.log(JSON.stringify(result));
  process.exit(result.ok ? 0 : 1);
} catch (err) {
  console.log(JSON.stringify({ ok: false, message: `Error: ${err.message}` }));
  process.exit(1);
}
