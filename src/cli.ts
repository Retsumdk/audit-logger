import { AuditLogger } from "./logger.js";
import { FileStore } from "./stores/file.js";
import { createServer } from "./server.js";

const HELP = `audit-logger — immutable, tamper-evident audit trail

Usage:
  audit-logger append --actor <a> --action <act> [--resource <r>] [--meta <json>]
  audit-logger query [--actor <a>] [--action <act>] [--limit <n>]
  audit-logger verify
  audit-logger stats
  audit-logger serve [--port <n>] [--file <path>]
  audit-logger help

Options:
  --file <path>   JSONL file to persist to (default: ./audit.jsonl)
`;

function parseArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      out[key] = next !== undefined && !next.startsWith("--") ? next : "true";
      if (next !== undefined && !next.startsWith("--")) i++;
    }
  }
  return out;
}

async function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0] ?? "help";

  if (cmd === "help" || cmd === "--help" || cmd === "-h") {
    console.log(HELP);
    return;
  }

  const args = parseArgs(argv.slice(1));
  const logger = new AuditLogger({ store: new FileStore(args.file ?? "./audit.jsonl") });

  switch (cmd) {
    case "append": {
      const actor = args.actor;
      const action = args.action;
      if (!actor || !action) {
        console.error("append requires --actor and --action");
        process.exit(1);
      }
      let metadata: Record<string, unknown> | undefined;
      if (args.meta) {
        try {
          metadata = JSON.parse(args.meta) as Record<string, unknown>;
        } catch {
          console.error("--meta must be valid JSON");
          process.exit(1);
        }
      }
      const entry = await logger.append({ actor, action, resource: args.resource, metadata });
      console.log(JSON.stringify(entry, null, 2));
      break;
    }
    case "query": {
      const entries = await logger.query({
        actor: args.actor,
        action: args.action,
        limit: args.limit ? Number(args.limit) : undefined,
      });
      for (const e of entries) console.log(JSON.stringify(e));
      break;
    }
    case "verify": {
      const report = await logger.verify();
      console.log(JSON.stringify(report, null, 2));
      if (!report.valid) process.exit(1);
      break;
    }
    case "stats": {
      console.log(JSON.stringify(await logger.stats(), null, 2));
      break;
    }
    case "serve": {
      const port = args.port ? Number(args.port) : 8080;
      const handler = createServer(logger);
      Bun.serve({ port, fetch: handler });
      console.log(`audit-logger serving on http://localhost:${port}`);
      break;
    }
    default:
      console.error(`Unknown command: ${cmd}`);
      console.log(HELP);
      process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
