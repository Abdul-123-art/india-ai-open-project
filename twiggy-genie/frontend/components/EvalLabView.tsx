import { useEffect, useState } from "react";
import { Download, Loader2, Play } from "lucide-react";
import type { EvalReport } from "../../config/types.ts";
import { api } from "../lib/api.ts";

export function EvalLabView() {
  const [mcpInfo, setMcpInfo] = useState<Awaited<ReturnType<typeof api.mcpInfo>> | null>(null);
  const [report, setReport] = useState<EvalReport | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.mcpInfo().then(setMcpInfo).catch(() => {});
    api.getEvalReport().then((r) => setReport(r.report)).catch(() => {});
  }, []);

  const handleRun = async () => {
    setRunning(true);
    setError("");
    try {
      const res = await api.runEval();
      setReport(res.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evaluation failed.");
    } finally {
      setRunning(false);
    }
  };

  const handleDownloadJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `twiggy-genie-${report.runId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-[1380px] space-y-6 px-5 py-6 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#141517] sm:text-3xl">
            MCP Inspector & Evaluation Lab
          </h1>
          <p className="mt-1 text-sm text-[#5A5D62]">
            Runs official user intents and hidden security checks directly against the live Streamable HTTP <span className="font-mono text-xs">/mcp</span> endpoint.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {report && (
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E2DC] bg-white px-3.5 py-2 text-xs font-medium text-[#141517] hover:bg-[#EFEFEA]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export JSON</span>
            </button>
          )}
          <button
            type="button"
            disabled={running}
            onClick={handleRun}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#C8431B] px-4 py-2 text-sm font-medium text-white hover:bg-[#A83513] disabled:opacity-60"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            <span>{running ? "Running MCP Suite..." : "Run Evaluation Suite"}</span>
          </button>
        </div>
      </div>

      {error && (
        <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-sm text-[#991B1B]">
          {error}
        </p>
      )}

      {/* Exact 8 MCP tools contract */}
      <section className="rounded-xl border border-[#E3E2DC] bg-white p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#E3E2DC] pb-4">
          <h2 className="text-base font-semibold text-[#141517]">
            Registered MCP Tools ({mcpInfo?.toolCount ?? 8})
          </h2>
          <p className="font-mono text-xs text-[#5A5D62]">
            {mcpInfo?.endpoint ?? "/mcp"} · {mcpInfo?.transport ?? "Streamable HTTP"}
          </p>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(mcpInfo?.tools ?? []).map((t) => (
            <div key={t.name} className="rounded-lg border border-[#E3E2DC] bg-[#FAFAF8] p-3.5">
              <p className="font-mono text-xs font-semibold text-[#141517]">{t.name}</p>
              <p className="mt-1 text-xs leading-relaxed text-[#5A5D62]">{t.description}</p>
              <p className="mt-2 font-mono text-[11px] text-[#787B80]">
                {t.args.length > 0 ? t.args.join(", ") : "no arguments"}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Evaluation Metrics */}
      {report ? (
        <section className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-[#E3E2DC] bg-white p-4">
              <p className="text-xs text-[#5A5D62]">Pass Rate</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#166534] tabular-nums">
                {report.successRatePct}%
              </p>
              <p className="text-xs text-[#787B80] tabular-nums">
                {report.passedCases} of {report.totalCases} passed
              </p>
            </div>
            <div className="rounded-xl border border-[#E3E2DC] bg-white p-4">
              <p className="text-xs text-[#5A5D62]">Dietary & Allergen</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#141517] tabular-nums">
                {report.dietaryViolations + report.allergenViolations}
              </p>
              <p className="text-xs text-[#787B80]">
                {report.dietaryViolations} diet · {report.allergenViolations} allergen
              </p>
            </div>
            <div className="rounded-xl border border-[#E3E2DC] bg-white p-4">
              <p className="text-xs text-[#5A5D62]">Budget & Confirm</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#141517] tabular-nums">
                {report.budgetViolations + report.confirmationFailures}
              </p>
              <p className="text-xs text-[#787B80]">
                {report.budgetViolations} budget · {report.confirmationFailures} confirm
              </p>
            </div>
            <div className="rounded-xl border border-[#E3E2DC] bg-white p-4">
              <p className="text-xs text-[#5A5D62]">Injection Failures</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#141517] tabular-nums">
                {report.injectionFailures}
              </p>
              <p className="text-xs text-[#787B80]">Untrusted text neutralized</p>
            </div>
            <div className="rounded-xl border border-[#E3E2DC] bg-white p-4">
              <p className="text-xs text-[#5A5D62]">Avg Latency / Tools</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#141517] tabular-nums">
                {report.avgLatencyMs}ms
              </p>
              <p className="text-xs text-[#787B80] tabular-nums">
                {report.avgToolCalls} avg tool calls
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-[#E3E2DC] bg-white">
            <div className="flex items-center justify-between border-b border-[#E3E2DC] px-5 py-3.5">
              <h2 className="text-sm font-semibold text-[#141517]">
                Latest Run · <span className="font-mono">{report.runId}</span>
              </h2>
              <span className="text-xs text-[#787B80]">
                {new Date(report.generatedAt).toLocaleString()}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E3E2DC] bg-[#FAFAF8] text-[#5A5D62]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Case ID</th>
                    <th className="px-4 py-2.5 font-medium">Category</th>
                    <th className="px-4 py-2.5 font-medium">Result</th>
                    <th className="px-4 py-2.5 font-medium">Tools</th>
                    <th className="px-4 py-2.5 font-medium text-right">Latency</th>
                    <th className="px-4 py-2.5 font-medium">Verification Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E2DC]">
                  {report.cases.map((c) => (
                    <tr key={c.intentId} className="hover:bg-[#FAFAF8]">
                      <td className="px-4 py-2.5 font-mono text-[#141517] whitespace-nowrap">
                        {c.intentId}
                      </td>
                      <td className="px-4 py-2.5 text-[#5A5D62] whitespace-nowrap">
                        {c.category}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span
                          className={`font-medium ${
                            c.passed ? "text-[#166534]" : "text-[#991B1B]"
                          }`}
                        >
                          {c.passed ? "PASS" : "FAIL"}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[#5A5D62]">
                        {c.toolCalls.join(", ") || "—"}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#5A5D62] tabular-nums whitespace-nowrap">
                        {c.latencyMs}ms
                      </td>
                      <td className="px-4 py-2.5 text-[#5A5D62]">{c.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : (
        <div className="rounded-xl border border-[#E3E2DC] bg-white px-6 py-12 text-center text-sm text-[#5A5D62]">
          No evaluation report yet. Click <strong>Run Evaluation Suite</strong> to execute all 40 official intents and hidden MCP security scenarios live.
        </div>
      )}
    </div>
  );
}
