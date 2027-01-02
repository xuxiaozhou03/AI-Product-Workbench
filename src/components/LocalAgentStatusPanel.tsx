import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, CircleAlert, CircleDashed, RefreshCw, Terminal } from "lucide-react";
import { discoverLocalAgents, type LocalAgentStatus } from "../infrastructure/agent/local-agent-discovery";

const statusLabel: Record<LocalAgentStatus["status"], string> = {
  ready: "可使用",
  not_installed: "未安装",
  unavailable: "不可用",
  not_authenticated: "未登录",
  check_failed: "检测失败",
};

export default function LocalAgentStatusPanel() {
  const [agents, setAgents] = useState<LocalAgentStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setAgents(await discoverLocalAgents());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <section aria-label="本机 AI 助手" style={{ margin: "16px 12px 12px", padding: 12, border: "1px solid var(--border, #e5e7eb)", borderRadius: 10 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 650 }}>
          <Terminal size={14}/> 本机 AI 助手
        </div>
        <button type="button" onClick={() => void refresh()} disabled={loading} aria-label="重新检测本机 AI 助手" title="重新检测" style={{ border: 0, background: "transparent", cursor: loading ? "wait" : "pointer", padding: 3, color: "inherit" }}>
          <RefreshCw size={13} className={loading ? "animate-spin" : ""}/>
        </button>
      </div>
      {loading && <div style={{ fontSize: 12, color: "var(--muted-foreground, #6b7280)" }}>正在检测本机环境…</div>}
      {!loading && error && <div role="status" style={{ fontSize: 12, color: "#b45309" }}>{error}</div>}
      {!loading && !error && agents.map((agent) => {
        const ready = agent.status === "ready";
        const Icon = ready ? CheckCircle2 : agent.status === "not_installed" ? CircleDashed : CircleAlert;
        return (
          <div key={agent.id} style={{ display: "flex", alignItems: "flex-start", gap: 8, padding: "7px 0" }}>
            <Icon size={14} color={ready ? "#16a34a" : "#9ca3af"} style={{ marginTop: 1, flexShrink: 0 }}/>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 6, fontSize: 12 }}>
                <strong>{agent.name}</strong>
                <span style={{ color: ready ? "#16a34a" : "var(--muted-foreground, #6b7280)", whiteSpace: "nowrap" }}>{statusLabel[agent.status]}</span>
              </div>
              <div style={{ marginTop: 3, fontSize: 11, lineHeight: 1.45, color: "var(--muted-foreground, #6b7280)" }}>{agent.status === "not_installed" ? "未发现官方命令行工具，可从官方渠道安装后重新检测。" : agent.status === "not_authenticated" ? "请在官方 CLI 终端完成登录，再回到这里重新检测。" : agent.detail}</div>
              {agent.version && <div style={{ marginTop: 2, fontSize: 10, color: "var(--muted-foreground, #9ca3af)" }}>{agent.version}</div>}
            </div>
          </div>
        );
      })}
      {!loading && !error && <p style={{ margin: "8px 0 0", fontSize: 10, lineHeight: 1.5, color: "var(--muted-foreground, #9ca3af)" }}>直接复用官方 CLI 登录状态；工作台不会读取或保存账号凭据。</p>}
    </section>
  );
}
