import http from "node:http";
import express from "express";
import { handleMcpHttpRequest } from "../mcp/mcp-server.ts";
import { runMcpEvaluationSuite } from "./eval-runner.ts";
import { db } from "../backend/db.ts";
import { pool } from "../src/db/index.ts";

async function main() {
  db.loadSampleIntents();
  const app = express();
  app.use(express.json());
  app.all("/mcp", handleMcpHttpRequest);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 3000;
  const mcpUrl = `http://127.0.0.1:${port}/mcp`;

  try {
    const report = await runMcpEvaluationSuite(mcpUrl);
    console.log(
      `Eval ${report.runId}: ${report.passedCases}/${report.totalCases} passed (${report.successRatePct}%) | ` +
        `diet=${report.dietaryViolations} allergen=${report.allergenViolations} budget=${report.budgetViolations} ` +
        `confirm=${report.confirmationFailures} injection=${report.injectionFailures} | avgLatency=${report.avgLatencyMs}ms`
    );
    console.log("Reports saved to tests/reports/evaluation-report.{json,md}");
    if (report.failedCases > 0) {
      for (const c of report.cases.filter((x) => !x.passed)) {
        console.error(`  FAIL [${c.intentId}]: ${c.details}`);
      }
      process.exitCode = 1;
    }
  } finally {
    server.close();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
