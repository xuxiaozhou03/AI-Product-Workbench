import { useEffect, useMemo, useRef, useState } from "react";
import { transitionAgentRun } from "./domain/agent-run-lifecycle";
import { parseAgentProposal } from "./domain/agent-proposal";
import { cancelLocalAgentProcess, startLocalAgentProcess, subscribeToAgentProcessEvents, type AgentProcessEvent, type LocalAgentId } from "./infrastructure/agent/local-agent-process";
import { discoverLocalAgents } from "./infrastructure/agent/local-agent-discovery";
import LocalAgentStatusPanel from "./components/LocalAgentStatusPanel";
import { invoke } from "@tauri-apps/api/core";
import type { AgentRun, Conversation, ConversationMessage, DesignSystemVersion, PRDVersion, PrototypeVersion, TechConfigVersion, Project, Requirement as DomainRequirement, RequirementUnit } from "./domain/model";
import type { PRDDocument } from "./domain/prd-document";
import { renderPRDMarkdown } from "./domain/prd-document";
import ReactMarkdown from "react-markdown";
import { sqliteWorkspaceRepository } from "./infrastructure/persistence/workspace-repository";
import { sqliteAgentRunRepository, sqliteConversationRepository, sqliteDesignSystemRepository, sqlitePrototypeRepository, sqliteRequirementUnitRepository, sqliteTechConfigRepository } from "./infrastructure/persistence/domain-repositories";
import { tauriAssetRepository } from "./infrastructure/persistence/asset-repository";
import {
  Activity, ArrowRight, Bell, Bot, Check, ChevronDown, ChevronRight,
  Command, FileText, FolderKanban, Layers3, LayoutDashboard, MessageSquare,
  MoreHorizontal, PanelLeftClose, Plus, Search, Settings2, Sparkles,
  WandSparkles, X, Upload, Link2, Palette, MousePointer2, Smartphone,
  CheckCircle2, Clock3, FileUp
} from "lucide-react";

type Requirement = { id: string; title: string; desc: string; status: "进行中" | "待确认" | "已完成"; updated: string; owner: string };
const initialRequirements: Requirement[] = [
  { id: "REQ-024", title: "客户列表与筛选", desc: "支持按客户名称、状态和负责人组合筛选客户，并保留筛选条件。", status: "进行中", updated: "10 分钟前", owner: "产品 Agent" },
  { id: "REQ-023", title: "客户详情与信息编辑", desc: "查看客户完整信息，支持编辑基础资料与跟进信息。", status: "待确认", updated: "昨天", owner: "产品经理" },
  { id: "REQ-022", title: "客户状态流转", desc: "定义潜在、跟进中、已成交、已流失等状态及变更规则。", status: "已完成", updated: "12 月 29 日", owner: "产品 Agent" },
  { id: "REQ-021", title: "客户数据概览", desc: "展示客户总量、状态分布和近期新增趋势。", status: "已完成", updated: "12 月 28 日", owner: "产品 Agent" }
];
const navItems = [
  { id: "overview", label: "项目概览", icon: LayoutDashboard },
  { id: "requirements", label: "需求管理", icon: FileText },
  { id: "design", label: "设计规范", icon: Layers3 },
  { id: "tech", label: "技术配置", icon: Settings2 }
];
const GridIcon = Layers3;

type CustomerStatus = "潜在客户" | "跟进中" | "已成交" | "已流失";
type Customer = { id: string; name: string; company: string; phone: string; owner: string; status: CustomerStatus; amount: number; updated: string; region: string };
type PrototypeSnapshot = { id?:string; version:string; note:string; time:string; data:Customer[]; regionFilterEnabled:boolean };
type PrototypePatch = { operation:"enable_region_filter"; target:"CustomerList.filters"; summary:string; before:string; after:string; validation:string };
const initialCustomers: Customer[] = [
  { id:"CUS-1008", name:"林晓", company:"星河科技", phone:"138 0000 1008", owner:"陈经理", status:"跟进中", amount:128000, updated:"今天 10:24", region:"上海" },
  { id:"CUS-1007", name:"周宁", company:"远山设计", phone:"139 0000 1007", owner:"王经理", status:"潜在客户", amount:56000, updated:"今天 09:12", region:"北京" },
  { id:"CUS-1006", name:"许清", company:"知行教育", phone:"136 0000 1006", owner:"陈经理", status:"已成交", amount:216000, updated:"昨天 16:40", region:"杭州" },
  { id:"CUS-1005", name:"顾言", company:"木棉文化", phone:"137 0000 1005", owner:"李经理", status:"跟进中", amount:88000, updated:"昨天 14:18", region:"深圳" },
  { id:"CUS-1004", name:"沈禾", company:"北辰医疗", phone:"135 0000 1004", owner:"王经理", status:"已流失", amount:32000, updated:"12 月 30 日", region:"北京" },
  { id:"CUS-1003", name:"唐可", company:"青禾零售", phone:"138 0000 1003", owner:"李经理", status:"潜在客户", amount:74000, updated:"12 月 29 日", region:"上海" }
];
function PrototypeWorkspace({ onAskAgent, requirementId }: { onAskAgent: (prompt: string) => void; requirementId: string | null }) {
  const [customers, setCustomers] = useState(initialCustomers);
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState("全部状态");
  const [owner, setOwner] = useState("全部负责人");
  const [region, setRegion] = useState("全部地区");
  const [regionFilterEnabled, setRegionFilterEnabled] = useState(false);
  const [page, setPage] = useState<"list" | "detail" | "form">("list");
  const [selected, setSelected] = useState<Customer>(initialCustomers[0]);
  const [expanded, setExpanded] = useState(false);
  const [form, setForm] = useState({ name:"", company:"", phone:"", owner:"陈经理", status:"潜在客户" as CustomerStatus, amount:"", region:"上海" });
  const [editing, setEditing] = useState(false);
  const [prototypePanel, setPrototypePanel] = useState<"preview" | "versions" | "checks" | "proposal">("preview");
  const [changeRequest, setChangeRequest] = useState("");
  const [proposal, setProposal] = useState<{goal:string;scope:string;pages:string[];requirements:string[];risk:string;changes:string[];patch:PrototypePatch|null;status:"待确认"|"已应用"}|null>(null);
  const [appliedChange, setAppliedChange] = useState("");
  const [prototypeVersion, setPrototypeVersion] = useState(4);
  const [prototypeParentId, setPrototypeParentId] = useState<string | null>(null);
  const [prototypePersistence, setPrototypePersistence] = useState<"loading" | "ready" | "error">("loading");
  const [prototypePersistenceError, setPrototypePersistenceError] = useState("");
  const [snapshots, setSnapshots] = useState<PrototypeSnapshot[]>([{version:"v0.4",note:"客户列表筛选与客户信息维护",time:"当前版本",data:initialCustomers,regionFilterEnabled:false}]);
  const [checks, setChecks] = useState(["页面可正常打开","关键词搜索可用","状态与负责人可组合筛选","详情页可返回列表"]);
  const [checkedItems, setCheckedItems] = useState<string[]>(["页面可正常打开","关键词搜索可用"]);
  useEffect(() => {
    if (!requirementId) return;
    let active = true;
    const load = async () => {
      try {
        setPrototypePersistence("loading");
        const parent = await sqlitePrototypeRepository.ensureForRequirement(requirementId, crypto.randomUUID(), new Date().toISOString());
        const versions = await sqlitePrototypeRepository.listVersions(parent.id);
        const restored: PrototypeSnapshot[] = [];
        for (const version of versions) {
          const dataAsset = version.assetManifest.find((asset) => asset.relativePath.endsWith("mock-data.json"));
          if (!dataAsset) continue;
          const bytes = await tauriAssetRepository.read(dataAsset.relativePath);
          const snapshot = JSON.parse(new TextDecoder().decode(bytes)) as { data: Customer[]; regionFilterEnabled: boolean; note?: string };
          restored.push({ id: version.id, version: "v0." + version.versionNumber, note: version.changeSummary || snapshot.note || "原型快照", time: new Date(version.createdAt).toLocaleString("zh-CN"), data: snapshot.data, regionFilterEnabled: snapshot.regionFilterEnabled });
        }
        if (!active) return;
        setPrototypeParentId(parent.id);
        if (restored.length) {
          setSnapshots(restored);
          setPrototypeVersion(Math.max(...versions.map((item) => item.versionNumber)));
          const current = restored.find((item) => item.id === parent.currentVersionId) ?? restored[0];
          setCustomers(current.data);
          setRegionFilterEnabled(current.regionFilterEnabled);
        }
        setPrototypePersistence("ready");
      } catch (error) {
        if (!active) return;
        setPrototypePersistence("error");
        setPrototypePersistenceError(error instanceof Error ? error.message : String(error));
      }
    };
    void load();
    return () => { active = false; };
  }, [requirementId]);
  const saveSnapshot = async (data: Customer[] = customers, regionEnabled: boolean = regionFilterEnabled, note = "保存当前原型快照") => {
    if (!requirementId) return false;
    try {
      setPrototypePersistence("loading");
      const parent = prototypeParentId
        ? { id: prototypeParentId }
        : await sqlitePrototypeRepository.ensureForRequirement(requirementId, crypto.randomUUID(), new Date().toISOString());
      const versionId = crypto.randomUUID();
      const payload = new TextEncoder().encode(JSON.stringify({ data, regionFilterEnabled: regionEnabled, note }));
      const asset = await tauriAssetRepository.put(requirementId, versionId, "mock-data.json", payload);
      const now = new Date().toISOString();
      const version: PrototypeVersion = {
        id: versionId, prototypeId: parent.id, versionNumber: 0, changeSummary: note,
        status: "draft", createdAt: now, createdBy: "user",
        assetManifest: [{ relativePath: asset.relativePath, mediaType: "application/json", sizeBytes: asset.sizeBytes, sha256: asset.sha256 }],
        entryPath: "mock-data.json",
      };
      const assignedVersion = await sqlitePrototypeRepository.appendVersion(parent.id, version);
      setPrototypeParentId(parent.id);
      setPrototypeVersion(assignedVersion);
      setSnapshots((current) => [{ id: versionId, version: "v0." + assignedVersion, note, time: "刚刚", data, regionFilterEnabled: regionEnabled }, ...current]);
      setPrototypePersistence("ready");
      setPrototypePanel("versions");
      return true;
    } catch (error) {
      setPrototypePersistence("error");
      setPrototypePersistenceError(error instanceof Error ? error.message : String(error));
      return false;
    }
  };
  const restoreSnapshot = async (snapshot: PrototypeSnapshot) => {
    const saved = await saveSnapshot(snapshot.data, snapshot.regionFilterEnabled, "从 " + snapshot.version + " 恢复");
    if (!saved) return;
    setCustomers(snapshot.data);
    setRegionFilterEnabled(snapshot.regionFilterEnabled);
    setRegion("全部地区");
    setPrototypePanel("preview");
    setPage("list");
  };
  const filtered = useMemo(() => customers.filter(c =>
    (c.name + c.company + c.phone).toLowerCase().includes(keyword.toLowerCase()) &&
    (status === "全部状态" || c.status === status) &&
    (owner === "全部负责人" || c.owner === owner) &&
    (!regionFilterEnabled || region === "全部地区" || c.region === region)
  ), [customers, keyword, status, owner, region, regionFilterEnabled]);
  const reset = () => { setKeyword(""); setStatus("全部状态"); setOwner("全部负责人"); setRegion("全部地区"); };
  const openCreate = () => { setSelected(initialCustomers[0]); setForm({name:"",company:"",phone:"",owner:"陈经理",status:"潜在客户",amount:"",region:"上海"}); setEditing(false); setPage("form"); };
  const openEdit = () => { setForm({name:selected.name,company:selected.company,phone:selected.phone,owner:selected.owner,status:selected.status,amount:String(selected.amount),region:selected.region}); setEditing(true); setPage("form"); };
  const saveCustomer = () => {
    if (!form.name.trim() || !form.company.trim()) return;
    if (editing) {
      const updated = {...selected,...form,amount:Number(form.amount)||0,updated:"刚刚"};
      setCustomers(customers.map(c=>c.id===selected.id?updated:c)); setSelected(updated);
    } else {
      const next = {...form,id:`CUS-${1009 + customers.length - initialCustomers.length}`,amount:Number(form.amount)||0,updated:"刚刚"};
      setCustomers([next,...customers]); setSelected(next);
    }
    setPage(editing?"detail":"list");
  };
  const analyzeChange = () => {
    const goal = changeRequest.trim();
    if (!goal) return;
    const broad = /全部|全局|所有页面|主流程|流程/.test(goal);
    const detail = /详情|编辑|表单/.test(goal);
    const scope = broad ? "流程级（需重点确认）" : detail ? "页面级" : "组件级 / 局部页面级";
    const pages = broad ? ["客户列表","客户详情","新建 / 编辑客户"] : detail ? ["客户详情","新建 / 编辑客户"] : ["客户列表"];
    const requirements = /筛选|搜索|地区|负责人|状态/.test(goal) ? ["FR-001 关键词搜索","FR-002 状态筛选","FR-003 组合筛选"] : ["REQ-024 客户列表与筛选"];
    const risk = broad ? "影响范围较大，可能改变多个页面或既有流程；应用前需要产品经理重点核对。" : detail ? "可能影响详情与表单之间的数据一致性，需回归编辑和返回路径。" : "预计为局部调整；仍需检查现有列表筛选和需求映射是否受影响。";
    const patch:PrototypePatch|null = /地区/.test(goal) ? {operation:"enable_region_filter",target:"CustomerList.filters",summary:"在客户列表筛选栏增加地区下拉框，并纳入现有组合筛选逻辑。",before:"仅支持关键词、客户状态、负责人筛选。",after:"新增地区筛选（上海、北京、杭州、深圳），与现有条件按 AND 关系组合。",validation:"切换地区后列表结果同步变化；与状态、负责人、关键词组合筛选；重置恢复全部地区。"} : null;
    setProposal({goal,scope,pages,requirements,risk,changes:[`目标：${goal}`,`影响范围：${pages.join("、")}`,`保留现有客户数据、导航结构及未涉及交互`],patch,status:"待确认"});
  };
  const applyProposal = async () => {
    if (!proposal || proposal.status !== "待确认" || !proposal.patch) return;
    const baselineSaved = await saveSnapshot(customers, regionFilterEnabled, "应用修改前自动保存");
    if (!baselineSaved) return;

    if (proposal.patch.operation === "enable_region_filter") {
      const proposedSaved = await saveSnapshot(customers, true, "应用修改提案：" + proposal.goal);
      if (!proposedSaved) return;
      setRegionFilterEnabled(true);
      setChecks(current => current.includes("地区筛选可用") ? current : [...current,"地区筛选可用"]);
    }
    setAppliedChange(proposal.goal);
    setProposal({...proposal,status:"已应用"});
    setPrototypePanel("preview");
    setPage("list");
    setKeyword(""); setStatus("全部状态"); setOwner("全部负责人"); setRegion("全部地区");
    setCheckedItems([]);
  };
  const money = (n:number) => "¥" + n.toLocaleString("zh-CN");
  return <div className={`prototype-stage ${expanded?"prototype-expanded":""}`}>
    <div className="prototype-toolbar">
      <div><span className="live-pill"><i/> 可交互预览</span><span>原型 v0.{prototypeVersion} · {prototypePersistence === "ready" ? "已持久化" : prototypePersistence === "loading" ? "持久化处理中" : "持久化异常"}</span></div>
      <div className="prototype-toolbar-actions"><button className="outline-btn" disabled={prototypePersistence === "loading" || !requirementId} onClick={() => void saveSnapshot()}><Plus size={12}/> 保存版本</button><button className="outline-btn" onClick={()=>setPrototypePanel(prototypePanel==="versions"?"preview":"versions")}>版本记录</button><button className="outline-btn" onClick={()=>setPrototypePanel(prototypePanel==="checks"?"preview":"checks")}>检查清单</button><button className="outline-btn" onClick={()=>setPrototypePanel("proposal")}>提出修改</button><span className="prototype-page-tag">{page==="list"?"客户列表":page==="detail"?"客户详情":"编辑客户"}</span><button className="outline-btn" onClick={()=>setExpanded(!expanded)}><ArrowRight size={13}/>{expanded?"退出放大":"放大预览"}</button></div>
    </div>
    {prototypePanel==="versions" && <div className="prototype-management-panel"><div className="prototype-panel-heading"><div><strong>原型版本记录</strong><small>保存快照用于回溯，恢复版本不会覆盖历史记录。</small></div><button onClick={()=>setPrototypePanel("preview")}>返回预览</button></div>{snapshots.map(snapshot=><div className="prototype-version-row" key={snapshot.version}><div><b>{snapshot.version}</b><strong>{snapshot.note}</strong><small>{snapshot.time} · {snapshot.data.length} 条 Mock 客户记录</small></div><button onClick={()=>restoreSnapshot(snapshot)}>恢复此版本</button></div>)}</div>}
    {prototypePanel==="checks" && <div className="prototype-management-panel"><div className="prototype-panel-heading"><div><strong>原型交付检查</strong><small>逐项验证页面、交互与需求映射，检查状态仅记录在当前演示会话。</small></div><span>{checkedItems.length}/{checks.length} 已检查</span></div>{checks.map(item=><label className="prototype-check-row" key={item}><input type="checkbox" checked={checkedItems.includes(item)} onChange={e=>setCheckedItems(e.target.checked?[...checkedItems,item]:checkedItems.filter(x=>x!==item))}/><span>{item}</span></label>)}<button className="prototype-agent-check" onClick={()=>onAskAgent("请原型专家 Agent 按当前交付检查清单逐项检查页面、交互、异常状态和 PRD 映射，并列出未通过项。")}>让原型专家执行检查</button></div>}
    {prototypePanel==="proposal" && <div className="prototype-management-panel"><div className="prototype-panel-heading"><div><strong>原型修改提案</strong><small>描述你希望 Agent 修改什么；先分析影响，再由你决定是否应用。</small></div><button onClick={()=>setPrototypePanel("preview")}>返回预览</button></div><textarea className="prototype-change-input" value={changeRequest} onChange={e=>setChangeRequest(e.target.value)} placeholder="例如：客户列表增加地区筛选，并支持与状态、负责人组合使用。"/><div className="prototype-proposal-actions"><button className="prototype-agent-check" disabled={!changeRequest.trim()} onClick={analyzeChange}>分析修改影响</button></div>{proposal && <div className="prototype-proposal-result"><div className="prototype-proposal-title"><b>影响分析结果</b><span>{proposal.status}</span></div><div className="prototype-proposal-grid"><div><small>修改目标</small><strong>{proposal.goal}</strong></div><div><small>影响级别</small><strong>{proposal.scope}</strong></div><div><small>影响页面</small><strong>{proposal.pages.join("、")}</strong></div><div><small>关联需求</small><strong>{proposal.requirements.join("、")}</strong></div></div><div className="prototype-proposal-risk"><b>风险提示</b><p>{proposal.risk}</p></div><div className="prototype-proposal-risk"><b>拟变更内容</b>{proposal.changes.map(item=><p key={item}>· {item}</p>)}</div>{proposal.patch ? <div className="prototype-patch-card"><div><b>可应用补丁</b><span>{proposal.patch.operation}</span></div><small>目标：{proposal.patch.target}</small><p>{proposal.patch.summary}</p><div className="prototype-patch-diff"><section><small>修改前</small><p>{proposal.patch.before}</p></section><section><small>修改后</small><p>{proposal.patch.after}</p></section></div><small>验收：{proposal.patch.validation}</small></div> : <div className="prototype-patch-unsupported">当前提案没有匹配到可安全应用的补丁类型。可以保留提案，但暂不能自动修改原型；不会执行任意代码。</div>}{proposal.status==="待确认" ? <div className="prototype-proposal-actions"><button onClick={()=>{setProposal(null);setChangeRequest("");}}>暂不应用</button><button className="prototype-agent-check" disabled={!proposal.patch} onClick={applyProposal}>确认并应用补丁</button></div> : <p className="prototype-proposal-applied">补丁已应用并创建新版本。请继续检查受影响页面与交互。</p>}</div>}</div>}
    {prototypePersistenceError && <div className="prototype-note">原型持久化失败：{prototypePersistenceError}</div>}
    <div className="prototype-frame">
      <div className="prototype-frame-bar"><div><i/><i/><i/></div><span>crm-demo.local / {page==="list"?"customers":page==="detail"?"customers/CUS-1008":"customers/edit"}</span><b>交互原型</b></div>
      <div className="crm-demo">
        <aside className="crm-demo-sidebar"><div className="crm-demo-brand"><span>C</span><b>客户中心</b></div><div className="crm-demo-nav active"><LayoutDashboard size={14}/>工作台</div><div className="crm-demo-nav"><FileText size={14}/>客户管理</div><div className="crm-demo-nav"><Activity size={14}/>跟进记录</div><div className="crm-demo-nav"><Settings2 size={14}/>设置</div><div className="crm-demo-profile"><span>陈</span><div><b>陈经理</b><small>销售顾问</small></div></div></aside>
        <main className="crm-demo-main">
          {page==="list" ? <>
            <div className="crm-demo-heading"><div><h3>客户列表</h3><p>管理和维护您的客户信息</p></div><button className="crm-primary" onClick={openCreate}><Plus size={13}/> 新建客户</button></div>
            <div className="crm-kpis"><div><small>客户总数</small><b>{customers.length}</b><span>全部客户</span></div><div><small>跟进中</small><b>{customers.filter(c=>c.status==="跟进中").length}</b><span>持续跟进</span></div><div><small>已成交</small><b>{customers.filter(c=>c.status==="已成交").length}</b><span>成功转化</span></div></div>
            <div className="crm-filter-panel"><div className="crm-filter-row"><label><Search size={13}/><input value={keyword} onChange={e=>setKeyword(e.target.value)} placeholder="搜索客户名称、公司或手机号"/></label><select value={status} onChange={e=>setStatus(e.target.value)}><option>全部状态</option><option>潜在客户</option><option>跟进中</option><option>已成交</option><option>已流失</option></select><select value={owner} onChange={e=>setOwner(e.target.value)}><option>全部负责人</option><option>陈经理</option><option>王经理</option><option>李经理</option></select>{regionFilterEnabled&&<select value={region} onChange={e=>setRegion(e.target.value)}><option>全部地区</option><option>上海</option><option>北京</option><option>杭州</option><option>深圳</option></select>}<button onClick={reset}>重置</button></div><small>共找到 <b>{filtered.length}</b> 位客户</small></div>
            <div className="crm-table-wrap"><table className="crm-table"><thead><tr><th>客户信息</th><th>联系电话</th><th>负责人</th><th>客户状态</th><th>意向金额</th><th>最近更新</th></tr></thead><tbody>{filtered.map(c=><tr key={c.id} onClick={()=>{setSelected(c);setPage("detail");}}><td><b>{c.name}</b><small>{c.company}</small></td><td>{c.phone}</td><td>{c.owner}</td><td><span className={`crm-status status-${c.status}`}>{c.status}</span></td><td>{money(c.amount)}</td><td>{c.updated}</td></tr>)}</tbody></table>{filtered.length===0&&<div className="crm-empty"><Search size={20}/><b>没有找到匹配的客户</b><span>调整筛选条件，或重置后重试</span><button onClick={reset}>清空筛选条件</button></div>}</div>
            <div className="crm-table-footer">显示 {filtered.length} 条记录 <span>数据为本地 Mock 演示</span></div>
          </> : page==="detail" ? <>
            <div className="crm-detail-top"><button onClick={()=>setPage("list")}>← 返回客户列表</button><button className="crm-primary" onClick={openEdit}>编辑客户</button></div>
            <div className="crm-customer-hero"><span>{selected.name.slice(0,1)}</span><div><h3>{selected.name}</h3><p>{selected.company} · {selected.id}</p></div><i className={`crm-status status-${selected.status}`}>{selected.status}</i></div>
            <div className="crm-detail-card"><h4>基础信息</h4><div className="crm-detail-grid"><div><small>联系电话</small><b>{selected.phone}</b></div><div><small>客户负责人</small><b>{selected.owner}</b></div><div><small>意向金额</small><b>{money(selected.amount)}</b></div><div><small>最近更新</small><b>{selected.updated}</b></div></div></div>
            <div className="crm-detail-card"><h4>跟进概况</h4><p>已建立初步联系，正在了解客户的业务场景与具体需求。</p><div className="crm-timeline"><i/>最近一次跟进 · 今天 10:24</div></div>
          </> : <>
            <div className="crm-detail-top"><button onClick={()=>setPage(editing?"detail":"list")}>← 取消并返回</button><b>{editing?"编辑客户":"新建客户"}</b></div>
            <div className="crm-form-card"><h3>{editing?"更新客户资料":"创建客户档案"}</h3><p>填写客户基础信息，保存后立即更新客户列表。</p><div className="crm-form-grid"><label>客户姓名<input value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="请输入客户姓名"/></label><label>所属公司<input value={form.company} onChange={e=>setForm({...form,company:e.target.value})} placeholder="请输入公司名称"/></label><label>联系电话<input value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})} placeholder="请输入手机号"/></label><label>负责人<select value={form.owner} onChange={e=>setForm({...form,owner:e.target.value})}><option>陈经理</option><option>王经理</option><option>李经理</option></select></label><label>客户状态<select value={form.status} onChange={e=>setForm({...form,status:e.target.value as CustomerStatus})}><option>潜在客户</option><option>跟进中</option><option>已成交</option><option>已流失</option></select></label><label>所在地区<select value={form.region} onChange={e=>setForm({...form,region:e.target.value})}><option>上海</option><option>北京</option><option>杭州</option><option>深圳</option></select></label><label>意向金额<input type="number" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} placeholder="请输入金额"/></label></div><div className="crm-form-actions"><button onClick={()=>setPage(editing?"detail":"list")}>取消</button><button className="crm-primary" disabled={!form.name.trim()||!form.company.trim()} onClick={saveCustomer}>保存客户</button></div></div>
          </>}
        </main>
      </div>
    </div>
    <div className="prototype-mapping"><span><CheckCircle2 size={12}/> PRD 映射</span><button onClick={()=>{setPage("list");setPrototypePanel("preview");onAskAgent("请检查 FR-001 关键词搜索，映射页面：客户列表 / 搜索区。");}}>FR-001 · 客户列表 / 搜索区</button><button onClick={()=>{setPage("list");setPrototypePanel("preview");onAskAgent("请检查 FR-002 状态筛选，映射页面：客户列表 / 筛选区。");}}>FR-002 · 客户列表 / 筛选区</button><button onClick={()=>{setPage("list");setPrototypePanel("preview");onAskAgent("请检查 FR-003 组合筛选与重置，映射页面：客户列表 / 筛选区。");}}>FR-003 · 客户列表 / 筛选区</button><button onClick={()=>{setPage("detail");setPrototypePanel("preview");onAskAgent("请检查客户详情页面的信息展示和返回路径。");}}>页面 · 客户详情</button><button onClick={()=>{setPage("form");setEditing(false);setPrototypePanel("preview");onAskAgent("请检查新建客户表单的字段、校验和保存反馈。");}}>页面 · 新建客户</button></div>
    <div className="prototype-note"><Sparkles size={14}/> 当前为本地可交互原型。搜索、筛选、详情、新建与编辑均使用 Mock 数据；{appliedChange ? `最近应用的修改提案：${appliedChange}。` : "可通过“提出修改”体验影响分析与人工确认流程。"} 当前提案分析为前端规则模拟，尚未调用真实 Agent。</div>
  </div>;
}

function App() {
  const [projectId, setProjectId] = useState<string | null>(null);
  const [requirementDbIds, setRequirementDbIds] = useState<Record<string, string>>({});
  const [persistenceStatus, setPersistenceStatus] = useState<"loading" | "saved" | "saving" | "error">("loading");
  const [persistenceError, setPersistenceError] = useState("");
  const [prdDocument, setPrdDocument] = useState<PRDDocument | null>(null);
  const [prdSummary, setPrdSummary] = useState("");
  const [prdVersions, setPrdVersions] = useState<PRDVersion[]>([]);
  const [prdBaseVersionId, setPrdBaseVersionId] = useState<string | null>(null);
  const [prdSaving, setPrdSaving] = useState(false);
  const [activeNav, setActiveNav] = useState("requirements");
  const [requirements, setRequirements] = useState(initialRequirements);
  const [selectedId, setSelectedId] = useState("REQ-024");
  const [query, setQuery] = useState("");
  const [workspaceTab, setWorkspaceTab] = useState<"prd" | "prototype">("prd");
  const [prdView, setPrdView] = useState<"document" | "units" | "gaps" | "history">("document");
  const [requirementUnits, setRequirementUnits] = useState<RequirementUnit[]>([]);
  const [unitsLoading, setUnitsLoading] = useState(false);
  const [expandedUnit, setExpandedUnit] = useState("FR-001");
  const [prdEditMode, setPrdEditMode] = useState(false);
  const [messages, setMessages] = useState(["我已经梳理了客户列表的核心需求。接下来可以继续补充筛选规则，或让我生成对应页面原型。"]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [conversationReady, setConversationReady] = useState(false);
  const [persistedMessageCount, setPersistedMessageCount] = useState(0);
  const [agentRuns, setAgentRuns] = useState<AgentRun[]>([]);
  const [agentRunsLoading, setAgentRunsLoading] = useState(false);
  const [agentOutputByRun, setAgentOutputByRun] = useState<Record<string, string>>({});
  const agentOutputRef = useRef<Record<string, string>>({});
  const [localAgentChoice, setLocalAgentChoice] = useState<LocalAgentId>("codex");
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [designTab, setDesignTab] = useState<"overview" | "tokens" | "components" | "interaction" | "responsive">("overview");
  const [designStatus, setDesignStatus] = useState<"待整理" | "待确认" | "已确认">("待确认");
  const [showImport, setShowImport] = useState(false);
  const [sourceInput, setSourceInput] = useState("");
  const [sourceType, setSourceType] = useState<"file" | "url" | "library">("file");
  const [sources, setSources] = useState(["品牌视觉规范.pdf", "现有 Web 组件库"]);
  const [confirmedSpecs, setConfirmedSpecs] = useState<string[]>(["color-primary", "radius-card"]);
  const [designVersionNumber, setDesignVersionNumber] = useState(0);
  const [designVersions, setDesignVersions] = useState<DesignSystemVersion[]>([]);
  const [designSaving, setDesignSaving] = useState(false);
  const [techConfig, setTechConfig] = useState({ frontend: "React 19 + Vite", desktop: "Tauri 2", styling: "Tailwind CSS 4", language: "TypeScript", database: "SQLite", assetStorage: "本地文件资产目录", packageManager: "pnpm", notes: "单机优先；结构化 JSON 为 PRD 事实源，Markdown 为阅读呈现。" });
  const [techVersionNumber, setTechVersionNumber] = useState(0);
  const [techVersions, setTechVersions] = useState<TechConfigVersion[]>([]);
  const [techSaving, setTechSaving] = useState(false);
  useEffect(() => {
    let active = true;
    const initialize = async () => {
      try {
        setPersistenceStatus("loading");
        let project = await sqliteWorkspaceRepository.getCurrentProject();
        if (!project) {
          const now = new Date().toISOString();
          const created: Project = {
            id: crypto.randomUUID(),
            name: "客户管理系统",
            description: "工作台首次启动时创建的示例项目",
            createdAt: now,
            updatedAt: now,
          };
          await sqliteWorkspaceRepository.createProject(created);
          project = created;
        }
        let records = await sqliteWorkspaceRepository.listRequirements(project.id);
        if (records.length === 0) {
          const now = new Date().toISOString();
          const seeded: DomainRequirement[] = initialRequirements.map((item) => ({
            id: crypto.randomUUID(),
            projectId: project!.id,
            key: item.id,
            title: item.title,
            description: item.desc,
            status: item.status === "已完成" ? "completed" : item.status === "待确认" ? "pending_confirmation" : "in_progress",
            createdAt: now,
            updatedAt: now,
          }));
          for (const requirement of seeded) {
            await sqliteWorkspaceRepository.createRequirement(requirement);
          }
          records = seeded;
        }
        const designParent = await sqliteDesignSystemRepository.ensureForProject(project.id, crypto.randomUUID(), new Date().toISOString());
        const designVersions = await sqliteDesignSystemRepository.listVersions(designParent.id);
        const currentDesign = designVersions.find((item) => item.id === designParent.currentVersionId) ?? designVersions[0];
        const techParent = await sqliteTechConfigRepository.ensureForProject(project.id, crypto.randomUUID(), new Date().toISOString());
        const techVersions = await sqliteTechConfigRepository.listVersions(techParent.id);
        const currentTech = techVersions.find((item) => item.id === techParent.currentVersionId) ?? techVersions[0];
        if (!active) return;
        setDesignVersions(designVersions);
        setTechVersions(techVersions);
        if (currentDesign) {
          const content = currentDesign.structuredContent;
          if (Array.isArray(content.sources)) setSources(content.sources.filter((item): item is string => typeof item === "string"));
          if (Array.isArray(content.confirmedSpecs)) setConfirmedSpecs(content.confirmedSpecs.filter((item): item is string => typeof item === "string"));
          if (typeof content.designStatus === "string" && ["待整理", "待确认", "已确认"].includes(content.designStatus)) setDesignStatus(content.designStatus as "待整理" | "待确认" | "已确认");
          setDesignVersionNumber(currentDesign.versionNumber);
        }
        if (currentTech) {
          const content = currentTech.structuredContent;
          setTechConfig((current) => ({ ...current, ...Object.fromEntries(Object.entries(content).filter(([key, value]) => key in current && typeof value === "string")) }));
          setTechVersionNumber(currentTech.versionNumber);
        }
        setProjectId(project.id);
        setRequirementDbIds(Object.fromEntries(records.map((item) => [item.key, item.id])));
        setRequirements(records.map((item) => ({
          id: item.key,
          title: item.title,
          desc: item.description,
          status: item.status === "completed" ? "已完成" : item.status === "pending_confirmation" ? "待确认" : item.status === "archived" ? "已完成" : "进行中",
          updated: new Date(item.updatedAt).toLocaleDateString("zh-CN"),
          owner: "产品经理",
        })));
        setSelectedId((current) => records.some((item) => item.key === current) ? current : records[0]?.key ?? "");
        setPersistenceStatus("saved");
      } catch (error) {
        if (!active) return;
        setPersistenceStatus("error");
        setPersistenceError(error instanceof Error ? error.message : String(error));
      }
    };
    void initialize();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!projectId || !selectedId) return;
    let active = true;
    const loadPRD = async () => {
      try {
        const requirement = await sqliteWorkspaceRepository.getRequirementByKey(projectId, selectedId);
        if (!requirement) return;
        let prd = await sqliteWorkspaceRepository.getPRDByRequirement(requirement.id);
        let versions = prd ? await sqliteWorkspaceRepository.listPRDVersions(prd.id) : [];
        if (!prd || versions.length === 0) {
          const now = new Date().toISOString();
          const requirementView = requirements.find((item) => item.id === selectedId);
          const document: PRDDocument = {
            schemaVersion: 1,
            title: requirementView?.title ?? selectedId,
            summary: requirementView?.desc ?? "",
            goals: ["明确需求目标与用户价值", "定义可验证的功能行为与验收标准"],
            nonGoals: [],
            userRoles: [{ id: "ROLE-001", name: "业务人员", description: "使用工作台完成日常业务操作的用户。" }],
            scenarios: [],
            functionalRequirements: [],
            businessRules: [],
            dataDefinitions: [],
            exceptions: [],
            openQuestions: [],
            updatedAt: now,
          };
          const prdId = prd?.id ?? crypto.randomUUID();
          const version: PRDVersion = {
            id: crypto.randomUUID(),
            prdId,
            versionNumber: 1,
            changeSummary: "初始化结构化 PRD",
            status: "draft",
            structuredContent: document,
            markdownContent: renderPRDMarkdown(document),
            createdAt: now,
            createdBy: "user",
          };
          await sqliteWorkspaceRepository.appendPRDVersion(requirement.id, prdId, version);
          prd = await sqliteWorkspaceRepository.getPRDByRequirement(requirement.id);
          versions = prd ? await sqliteWorkspaceRepository.listPRDVersions(prd.id) : [version];
        }
        const current = versions.find((version) => version.id === prd?.currentVersionId) ?? versions[0];
        if (!active || !current) return;
        setPrdDocument(current.structuredContent);
        setPrdSummary(current.structuredContent.summary);
        setPrdEditMode(false);
        setPrdVersions(versions);
        setPrdBaseVersionId(current.id);
      } catch (error) {
        if (!active) return;
        setPersistenceStatus("error");
        setPersistenceError(error instanceof Error ? error.message : String(error));
      }
    };
    void loadPRD();
    return () => { active = false; };
  }, [projectId, selectedId, requirements]);

  const savePRDSummary = async () => {
    if (!projectId || !prdDocument || !selectedId) return;
    try {
      setPrdSaving(true);
      const requirement = await sqliteWorkspaceRepository.getRequirementByKey(projectId, selectedId);
      if (!requirement) throw new Error("找不到当前需求记录");
      const existing = await sqliteWorkspaceRepository.getPRDByRequirement(requirement.id);
      if (!existing) throw new Error("当前需求尚未初始化 PRD");
      const versions = await sqliteWorkspaceRepository.listPRDVersions(existing.id);
      const nextDocument: PRDDocument = { ...prdDocument, summary: prdSummary, updatedAt: new Date().toISOString() };
      const version: PRDVersion = {
        id: crypto.randomUUID(),
        prdId: existing.id,
        versionNumber: 0,
        changeSummary: "更新需求背景与概述",
        status: "draft",
        structuredContent: nextDocument,
        markdownContent: renderPRDMarkdown(nextDocument),
        createdAt: nextDocument.updatedAt,
        createdBy: "user",
        ...(prdBaseVersionId && prdBaseVersionId !== existing.currentVersionId ? { restoreFromVersionId: prdBaseVersionId } : {}),
      };
      const assignedVersion = await sqliteWorkspaceRepository.appendPRDVersion(requirement.id, existing.id, version);
      const savedVersion = { ...version, versionNumber: assignedVersion };
      setPrdDocument(nextDocument);
      setPrdVersions([savedVersion, ...versions]);
      setPrdBaseVersionId(version.id);
      setPrdEditMode(false);
      setPersistenceStatus("saved");
      setPersistenceError("");
    } catch (error) {
      setPersistenceStatus("error");
      setPersistenceError(error instanceof Error ? error.message : String(error));
    } finally {
      setPrdSaving(false);
    }
  };

  useEffect(() => {
    const requirementId = requirementDbIds[selectedId];
    if (!requirementId) return;
    let active = true;
    setUnitsLoading(true);
    const loadUnits = async () => {
      try {
        let units = await sqliteRequirementUnitRepository.listByRequirement(requirementId);
        if (units.length === 0) {
          const now = new Date().toISOString();
          units = [
            { id: crypto.randomUUID(), requirementId, key: "FR-001", type: "action", title: "关键词搜索", description: "用户输入客户名称或手机号后，系统按关键词匹配客户记录。", certainty: "confirmed", acceptanceCriteria: ["输入客户姓名、公司名称或手机号片段后，列表仅显示匹配记录。", "清空关键词后恢复完整列表。", "无匹配结果时展示空状态提示。"], prototypeMapping: ["客户列表 / 搜索区"], lifecycleStatus: "active", createdAt: now, updatedAt: now },
            { id: crypto.randomUUID(), requirementId, key: "FR-002", type: "rule", title: "状态筛选", description: "用户可按客户状态筛选列表，支持单选状态条件。", certainty: "pending", acceptanceCriteria: ["可选择潜在客户、跟进中、已成交、已流失。", "切换状态后列表结果即时更新。", "选择全部状态后恢复完整列表。"], prototypeMapping: ["客户列表 / 筛选区"], lifecycleStatus: "active", createdAt: now, updatedAt: now },
            { id: crypto.randomUUID(), requirementId, key: "FR-003", type: "action", title: "组合筛选与重置", description: "关键词、状态和负责人条件可组合生效，并支持一次性重置。", certainty: "pending", acceptanceCriteria: ["关键词、状态和负责人条件按 AND 关系组合。", "重置操作清空所有筛选条件。", "组合条件无匹配记录时展示空状态。"], prototypeMapping: ["客户列表 / 筛选区"], lifecycleStatus: "active", createdAt: now, updatedAt: now },
          ];
          await sqliteRequirementUnitRepository.saveMany(requirementId, units);
        }
        if (!active) return;
        setRequirementUnits(units);
      } catch (error) {
        if (!active) return;
        setPersistenceError(error instanceof Error ? error.message : String(error));
      } finally {
        if (active) setUnitsLoading(false);
      }
    };
    void loadUnits();
    return () => { active = false; };
  }, [requirementDbIds, selectedId]);

  useEffect(() => {
    const requirementId = requirementDbIds[selectedId];
    if (!requirementId) { setAgentRuns([]); return; }
    let active = true;
    setAgentRunsLoading(true);
    void sqliteAgentRunRepository.listByRequirement(requirementId)
      .then((runs) => { if (active) setAgentRuns(runs); })
      .catch((error) => { if (active) setPersistenceError(error instanceof Error ? error.message : String(error)); })
      .finally(() => { if (active) setAgentRunsLoading(false); });
    return () => { active = false; };
  }, [requirementDbIds, selectedId]);

  const queueAgentTask = async (
    prompt: string,
    agentType: AgentRun["agentType"] = "product",
    taskType = "analysis",
  ) => {
    const requirementId = requirementDbIds[selectedId];
    if (!requirementId) {
      setPersistenceError("当前需求尚未完成本地持久化，暂不能登记 Agent 任务。");
      return;
    }
    try {
      const now = new Date().toISOString();
      const [prd, prototype, designSystem, techConfig] = await Promise.all([
        sqliteWorkspaceRepository.getPRDByRequirement(requirementId),
        sqlitePrototypeRepository.getByRequirement(requirementId),
        projectId ? sqliteDesignSystemRepository.getByProject(projectId) : Promise.resolve(null),
        projectId ? sqliteTechConfigRepository.getByProject(projectId) : Promise.resolve(null),
      ]);
      const run: AgentRun = {
        id: crypto.randomUUID(),
        requirementId,
        ...(activeConversationId ? { conversationId: activeConversationId } : {}),
        agentType,
        taskType,
        status: "queued",
        inputPrompt: prompt,
        inputBaseline: {
          ...(prd?.currentVersionId ? { prdVersionId: prd.currentVersionId } : {}),
          ...(prototype?.currentVersionId ? { prototypeVersionId: prototype.currentVersionId } : {}),
          ...(designSystem?.currentVersionId ? { designSystemVersionId: designSystem.currentVersionId } : {}),
          ...(techConfig?.currentVersionId ? { techConfigVersionId: techConfig.currentVersionId } : {}),
        },
        outputArtifactIds: [],
        createdAt: now,
      };
      await sqliteAgentRunRepository.create(run);
      setAgentRuns((current) => [run, ...current]);
      setMessages((current) => [...current, `已登记 Agent 任务（待执行）：${prompt}`]);
      setPersistenceStatus("saved");
      setPersistenceError("");
    } catch (error) {
      setPersistenceStatus("error");
      setPersistenceError(error instanceof Error ? error.message : String(error));
    }
  };

  const runQueuedAgentRun = async (run: AgentRun) => {
    if (run.status !== "queued") return;
    try {
      const agents = await discoverLocalAgents();
      const selectedAgent = agents.find((agent) => agent.id === localAgentChoice);
      if (!selectedAgent || selectedAgent.status !== "ready") {
        throw new Error(selectedAgent?.detail || "所选本机 Agent 尚未安装并完成登录。");
      }
      const now = new Date().toISOString();
      const running = transitionAgentRun(run, "running", now, {
        modelProvider: localAgentChoice,
        modelName: selectedAgent.version ?? undefined,
      });
      const updated = await sqliteAgentRunRepository.updateIfStatus(running, "queued");
      if (!updated) throw new Error("任务状态已变化，请刷新后重试。");
      setAgentRuns((current) => current.map((item) => item.id === run.id ? running : item));
      agentOutputRef.current[run.id] = "";
      setAgentOutputByRun((current) => ({ ...current, [run.id]: "" }));
      const requirement = requirements.find((item) => item.id === selectedId);
      const executionPrompt = [
        "你正在 AI 产品经理工作台中执行一个只读分析任务。",
        "请勿尝试修改文件、执行写操作或调用外部服务；只输出结构化、可审阅的建议。",
        "项目：客户管理系统（当前工作区）",
        "需求：" + (requirement?.title ?? selectedId),
        "需求描述：" + (requirement?.desc ?? ""),
        "任务类型：" + run.taskType,
        "输入版本基线：" + JSON.stringify(run.inputBaseline),
        "用户任务：" + run.inputPrompt,
        "最终只输出一个 JSON 对象，不要 Markdown 代码围栏或 JSONL 包装。对象必须符合以下结构：",
        JSON.stringify({
          schemaVersion: 1,
          runId: run.id,
          requirementId: run.requirementId,
          artifactType: run.taskType.includes("prototype") || run.agentType === "prototype" || run.agentType === "designer" ? "prototype" : "prd",
          baselineVersionIds: run.inputBaseline,
          summary: "变更摘要",
          rationale: "分析依据",
          changes: [{ op: "replace", path: "/summary", value: "新内容", reason: "变更原因" }],
          risks: ["风险说明"],
          questions: ["待确认问题"],
        }),
        "changes 仅允许 op=replace/add/remove，path 使用 JSON Pointer；remove 不得提供 value。若无法提出可靠变更，changes 置空数组并在 questions 说明原因。不要输出任意代码、命令或声称已经修改正式产物。",
      ].join("\n\n");
      await startLocalAgentProcess(run.id, localAgentChoice, executionPrompt);
      setMessages((current) => [...current, `本机 ${selectedAgent.name} 已启动任务：${run.inputPrompt}`]);
    } catch (error) {
      const latest = await sqliteAgentRunRepository.getById(run.id).catch(() => null);
      if (latest?.status === "running") {
        const failed = transitionAgentRun(latest, "failed", new Date().toISOString(), {
          error: error instanceof Error ? error.message : String(error),
        });
        await sqliteAgentRunRepository.updateIfStatus(failed, "running").catch(() => false);
        setAgentRuns((current) => current.map((item) => item.id === run.id ? failed : item));
      }
      setPersistenceError(error instanceof Error ? error.message : String(error));
    }
  };

  const cancelRunningAgentRun = async (run: AgentRun) => {
    if (run.status !== "running") return;
    try {
      const cancelled = await cancelLocalAgentProcess(run.id);
      if (!cancelled) setPersistenceError("未找到运行中的本机 Agent 进程。");
    } catch (error) {
      setPersistenceError(error instanceof Error ? error.message : String(error));
    }
  };

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let active = true;
    void subscribeToAgentProcessEvents(async (event: AgentProcessEvent) => {
      if (!active) return;
      if (event.kind === "output" && event.text) {
        const accumulated = (agentOutputRef.current[event.runId] ?? "") + event.text;
        agentOutputRef.current[event.runId] = accumulated;
        setAgentOutputByRun((current) => ({ ...current, [event.runId]: accumulated }));
        return;
      }
      if (event.kind === "started" || event.kind === "output_truncated" || event.kind === "stream_error") {
        if (event.message) setPersistenceError(event.message);
        return;
      }
      if (!["succeeded", "failed", "cancelled", "timed_out"].includes(event.kind)) return;
      const current = await sqliteAgentRunRepository.getById(event.runId).catch(() => null);
      if (!current || current.status !== "running") return;
      const outputText = agentOutputRef.current[event.runId] ?? "";
      const nextStatus = event.kind === "timed_out" ? "failed" : event.kind as "succeeded" | "failed" | "cancelled";
      const next = transitionAgentRun(current, nextStatus, new Date().toISOString(), {
        ...(nextStatus === "failed" ? { error: event.message || (event.kind === "timed_out" ? "Agent 执行超时" : "本机 Agent 执行失败") } : {}),
      });
      const completed = { ...next, outputText };
      const saved = await sqliteAgentRunRepository.updateIfStatus(completed, "running").catch(() => false);
      if (saved) {
        setAgentRuns((items) => items.map((item) => item.id === event.runId ? completed : item));
        setMessages((items) => [...items, nextStatus === "succeeded"
          ? "本机 Agent 已完成任务，结果已保存为待审阅输出。"
          : nextStatus === "cancelled" ? "本机 Agent 任务已取消。" : "本机 Agent 执行失败：" + (event.message ?? "未知错误")]);
      }
    }).then((dispose) => { if (active) unlisten = dispose; else dispose(); })
      .catch((error) => setPersistenceError(error instanceof Error ? error.message : String(error)));
    return () => { active = false; unlisten?.(); };
  }, []);

  const cancelQueuedAgentRun = async (run: AgentRun) => {
    if (run.status !== "queued") return;
    let cancelled: AgentRun;
    try {
      cancelled = transitionAgentRun(run, "cancelled", new Date().toISOString());
    } catch {
      return;
    }
    try {
      const updated = await sqliteAgentRunRepository.updateIfStatus(cancelled, "queued");
      if (!updated) {
        const latest = await sqliteAgentRunRepository.getById(run.id);
        setAgentRuns((current) => current.map((item) => item.id === run.id
          ? latest ?? item
          : item));
        setPersistenceStatus("error");
        setPersistenceError("任务状态已发生变化，已重新读取最新状态；未覆盖其他操作。");
        return;
      }
      setAgentRuns((current) => current.map((item) => item.id === run.id ? cancelled : item));
      setPersistenceStatus("saved");
      setPersistenceError("");
    } catch (error) {
      setPersistenceStatus("error");
      setPersistenceError(error instanceof Error ? error.message : String(error));
    }
  };

  const updateUnitConfirmation = async (unitKey: string, confirmed: boolean) => {
    const requirementId = requirementDbIds[selectedId];
    if (!requirementId) return;
    const next = requirementUnits.map((unit) => unit.key === unitKey
      ? { ...unit, certainty: confirmed ? "confirmed" as const : "pending" as const, updatedAt: new Date().toISOString() }
      : unit);
    try {
      setPersistenceStatus("saving");
      await sqliteRequirementUnitRepository.saveMany(requirementId, next);
      setRequirementUnits(next);
      setPersistenceStatus("saved");
      setPersistenceError("");
    } catch (error) {
      setPersistenceStatus("error");
      setPersistenceError(error instanceof Error ? error.message : String(error));
    }
  };

  useEffect(() => {
    const requirementId = requirementDbIds[selectedId];
    if (!requirementId) return;
    let active = true;
    setConversationReady(false);
    setActiveConversationId(null);
    setPersistedMessageCount(0);
    const loadConversation = async () => {
      try {
        const conversations = await sqliteConversationRepository.listByRequirement(requirementId);
        let conversation = conversations[0];
        if (!conversation) {
          const now = new Date().toISOString();
          conversation = {
            id: crypto.randomUUID(),
            requirementId,
            title: requirements.find((item) => item.id === selectedId)?.title ?? selectedId,
            createdAt: now,
            updatedAt: now,
          } satisfies Conversation;
          await sqliteConversationRepository.create(conversation);
        }
        let records = await sqliteConversationRepository.listMessages(conversation.id);
        if (records.length === 0) {
          const initial: ConversationMessage = {
            id: crypto.randomUUID(),
            conversationId: conversation.id,
            role: "system",
            content: "需求工作区已初始化。当前尚未接入真实对话模型；你可以通过各功能入口登记 Agent 任务，任务会进入待执行队列。",
            attachmentRefs: [],
            createdAt: new Date().toISOString(),
          };
          await sqliteConversationRepository.appendMessage(initial);
          records = [initial];
        }
        if (!active) return;
        setActiveConversationId(conversation.id);
        setMessages(records.map((item) => item.content));
        setPersistedMessageCount(records.length);
        setConversationReady(true);
      } catch (error) {
        if (!active) return;
        setPersistenceError(error instanceof Error ? error.message : String(error));
      }
    };
    void loadConversation();
    return () => { active = false; };
  }, [requirementDbIds, selectedId]);

  useEffect(() => {
    if (!conversationReady || !activeConversationId || persistedMessageCount >= messages.length) return;
    let active = true;
    const appendPending = async () => {
      try {
        for (const content of messages.slice(persistedMessageCount)) {
          await sqliteConversationRepository.appendMessage({
            id: crypto.randomUUID(),
            conversationId: activeConversationId,
            role: "system",
            content,
            attachmentRefs: [],
            createdAt: new Date().toISOString(),
          });
        }
        if (active) {
          setPersistedMessageCount(messages.length);
        }
      } catch (error) {
        if (!active) return;
        setPersistenceError(error instanceof Error ? error.message : String(error));
      }
    };
    void appendPending();
    return () => { active = false; };
  }, [messages, activeConversationId, conversationReady, persistedMessageCount]);

  const restorePRDVersion = async (source: PRDVersion) => {
    if (!projectId || !selectedId || prdSaving) return;
    try {
      setPrdSaving(true);
      const requirement = await sqliteWorkspaceRepository.getRequirementByKey(projectId, selectedId);
      if (!requirement) throw new Error("找不到当前需求记录");
      const existing = await sqliteWorkspaceRepository.getPRDByRequirement(requirement.id);
      if (!existing) throw new Error("当前需求尚未初始化 PRD");
      const now = new Date().toISOString();
      const restoredDocument = { ...source.structuredContent, updatedAt: now };
      const version: PRDVersion = {
        id: crypto.randomUUID(), prdId: existing.id, versionNumber: 0,
        changeSummary: `从 v${source.versionNumber} 恢复`, status: "draft",
        structuredContent: restoredDocument, markdownContent: renderPRDMarkdown(restoredDocument),
        createdAt: now, createdBy: "user", restoreFromVersionId: source.id,
      };
      const assignedVersion = await sqliteWorkspaceRepository.appendPRDVersion(requirement.id, existing.id, version);
      const savedVersion = { ...version, versionNumber: assignedVersion };
      setPrdDocument(restoredDocument);
      setPrdSummary(restoredDocument.summary);
      setPrdVersions((current) => [savedVersion, ...current]);
      setPrdBaseVersionId(version.id);
      setPrdEditMode(false);
      setPrdView("document");
      setPersistenceStatus("saved");
      setPersistenceError("");
      setMessages((current) => [...current, `已将 PRD v${source.versionNumber} 恢复为新版本 v${assignedVersion}，原历史版本未被覆盖。`]);
    } catch (error) {
      setPersistenceStatus("error");
      setPersistenceError(error instanceof Error ? error.message : String(error));
    } finally {
      setPrdSaving(false);
    }
  };

  const saveDesignSystem = async (nextStatus: "待整理" | "待确认" | "已确认" = designStatus) => {
    if (!projectId) return;
    try {
      setDesignSaving(true);
      setPersistenceStatus("saving");
      const now = new Date().toISOString();
      const parent = await sqliteDesignSystemRepository.ensureForProject(projectId, crypto.randomUUID(), now);
      const version: DesignSystemVersion = {
        id: crypto.randomUUID(),
        designSystemId: parent.id,
        versionNumber: 0,
        changeSummary: "更新项目设计规范",
        status: nextStatus === "已确认" ? "confirmed" : "draft",
        structuredContent: { sources, confirmedSpecs, designStatus: nextStatus },
        sourceRefs: sources,
        createdAt: now,
        createdBy: "user",
      };
      const assignedVersion = await sqliteDesignSystemRepository.appendVersion(parent.id, version);
      setDesignVersionNumber(assignedVersion);
      setDesignVersions((current) => [{ ...version, versionNumber: assignedVersion }, ...current]);
      setPersistenceStatus("saved");
      setPersistenceError("");
      setMessages((current) => [...current, `设计规范已保存为 v${assignedVersion}，共 ${confirmedSpecs.length}/8 项确认。`]);
    } catch (error) {
      setPersistenceStatus("error");
      setPersistenceError(error instanceof Error ? error.message : String(error));
    } finally {
      setDesignSaving(false);
    }
  };

  const saveTechConfig = async () => {
    if (!projectId) return;
    try {
      setTechSaving(true);
      setPersistenceStatus("saving");
      const now = new Date().toISOString();
      const parent = await sqliteTechConfigRepository.ensureForProject(projectId, crypto.randomUUID(), now);
      const version: TechConfigVersion = {
        id: crypto.randomUUID(),
        techConfigId: parent.id,
        versionNumber: 0,
        changeSummary: "更新项目技术配置",
        status: "draft",
        structuredContent: techConfig,
        createdAt: now,
        createdBy: "user",
      };
      const assignedVersion = await sqliteTechConfigRepository.appendVersion(parent.id, version);
      setTechVersionNumber(assignedVersion);
      setTechVersions((current) => [{ ...version, versionNumber: assignedVersion }, ...current]);
      setPersistenceStatus("saved");
      setPersistenceError("");
      setMessages((current) => [...current, `项目技术配置已保存为 v${assignedVersion}。`]);
    } catch (error) {
      setPersistenceStatus("error");
      setPersistenceError(error instanceof Error ? error.message : String(error));
    } finally {
      setTechSaving(false);
    }
  };

  const restoreDesignVersion = async (source: DesignSystemVersion) => {
    if (!projectId || designSaving) return;
    try {
      setDesignSaving(true);
      const now = new Date().toISOString();
      const parent = await sqliteDesignSystemRepository.ensureForProject(projectId, crypto.randomUUID(), now);
      const version: DesignSystemVersion = { id: crypto.randomUUID(), designSystemId: parent.id, versionNumber: 0,
        changeSummary: `从 v${source.versionNumber} 恢复`, status: source.status, structuredContent: source.structuredContent,
        sourceRefs: source.sourceRefs, createdAt: now, createdBy: "user", restoreFromVersionId: source.id };
      const assignedVersion = await sqliteDesignSystemRepository.appendVersion(parent.id, version);
      const content = source.structuredContent;
      if (Array.isArray(content.sources)) setSources(content.sources.filter((item): item is string => typeof item === "string"));
      if (Array.isArray(content.confirmedSpecs)) setConfirmedSpecs(content.confirmedSpecs.filter((item): item is string => typeof item === "string"));
      if (typeof content.designStatus === "string" && ["待整理", "待确认", "已确认"].includes(content.designStatus)) setDesignStatus(content.designStatus as "待整理" | "待确认" | "已确认");
      setDesignVersionNumber(assignedVersion);
      setDesignVersions((current) => [{ ...version, versionNumber: assignedVersion }, ...current]);
      setPersistenceStatus("saved"); setPersistenceError("");
      setMessages((current) => [...current, `设计规范 v${source.versionNumber} 已恢复为新版本 v${assignedVersion}。`]);
    } catch (error) { setPersistenceStatus("error"); setPersistenceError(error instanceof Error ? error.message : String(error)); }
    finally { setDesignSaving(false); }
  };

  const restoreTechVersion = async (source: TechConfigVersion) => {
    if (!projectId || techSaving) return;
    try {
      setTechSaving(true);
      const now = new Date().toISOString();
      const parent = await sqliteTechConfigRepository.ensureForProject(projectId, crypto.randomUUID(), now);
      const version: TechConfigVersion = { id: crypto.randomUUID(), techConfigId: parent.id, versionNumber: 0,
        changeSummary: `从 v${source.versionNumber} 恢复`, status: source.status, structuredContent: source.structuredContent,
        createdAt: now, createdBy: "user", restoreFromVersionId: source.id };
      const assignedVersion = await sqliteTechConfigRepository.appendVersion(parent.id, version);
      setTechConfig((current) => ({ ...current, ...Object.fromEntries(Object.entries(source.structuredContent).filter(([key, value]) => key in current && typeof value === "string")) }));
      setTechVersionNumber(assignedVersion);
      setTechVersions((current) => [{ ...version, versionNumber: assignedVersion }, ...current]);
      setPersistenceStatus("saved"); setPersistenceError("");
      setMessages((current) => [...current, `技术配置 v${source.versionNumber} 已恢复为新版本 v${assignedVersion}。`]);
    } catch (error) { setPersistenceStatus("error"); setPersistenceError(error instanceof Error ? error.message : String(error)); }
    finally { setTechSaving(false); }
  };

  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMessage, setBackupMessage] = useState("");
  const exportWorkspaceBackup = async () => {
    if (backupBusy) return;
    try {
      setBackupBusy(true);
      setBackupMessage("");
      const backup = await invoke<{ format: string; createdAt: string; database: number[]; assets: Array<{ relativePath: string; contents: number[] }> }>("export_workspace_backup");
      const payload = JSON.stringify(backup);
      const blob = new Blob([payload], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `ai-product-workbench-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setBackupMessage(`备份已导出：数据库 ${(backup.database.length / 1024 / 1024).toFixed(2)} MB，文件资产 ${backup.assets.length} 个。请妥善保存备份文件。`);
    } catch (error) {
      setBackupMessage(`备份失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBackupBusy(false);
    }
  };


  const importWorkspaceBackup = async (file?: File) => {
    if (!file || backupBusy) return;
    try {
      setBackupBusy(true);
      setBackupMessage("");
      const parsed: unknown = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== "object" || (parsed as { format?: string }).format !== "ai-product-workbench-backup-v1") {
        throw new Error("文件不是受支持的工作区备份包。");
      }
      const message = await invoke<string>("stage_workspace_restore", { backup: parsed });
      setBackupMessage(`${message} 当前工作区将在下次启动时切换；原数据会保留在恢复备份目录中。`);
    } catch (error) {
      setBackupMessage(`导入校验失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBackupBusy(false);
    }
  };

  const selected = requirements.find(r => r.id === selectedId) ?? requirements[0];
  const filtered = useMemo(() => requirements.filter(r => (r.title + r.id + r.desc).toLowerCase().includes(query.toLowerCase())), [requirements, query]);
  const createRequirement = async () => {
    if (!newTitle.trim() || !projectId) return;
    const nextNumber = Math.max(0, ...requirements.map((r) => Number(r.id.slice(4)) || 0)) + 1;
    const id = `REQ-${String(nextNumber).padStart(3, "0")}`;
    const now = new Date().toISOString();
    const record: DomainRequirement = {
      id: crypto.randomUUID(),
      projectId,
      key: id,
      title: newTitle.trim(),
      description: "新需求，等待进一步梳理。",
      status: "in_progress",
      createdAt: now,
      updatedAt: now,
    };
    try {
      setPersistenceStatus("saving");
      await sqliteWorkspaceRepository.createRequirement(record);
      setRequirementDbIds((current) => ({ ...current, [id]: record.id }));
      const item = { id, title: record.title, desc: record.description, status: "进行中" as const, updated: "刚刚", owner: "产品经理" };
      setRequirements((current) => [item, ...current]);
      setSelectedId(id);
      setNewTitle("");
      setShowCreate(false);
      setActiveNav("requirements");
      setPersistenceStatus("saved");
      setPersistenceError("");
    } catch (error) {
      setPersistenceStatus("error");
      setPersistenceError(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
        <div className="brand-row">
          <div className="brand-mark"><Command size={19} strokeWidth={2.5}/></div>
          {!sidebarCollapsed && <div className="brand-copy"><strong>Workbench</strong><span>AI PRODUCT STUDIO</span></div>}
          <button className="icon-btn collapse-btn" onClick={() => setSidebarCollapsed(!sidebarCollapsed)} title="折叠侧边栏"><PanelLeftClose size={17}/></button>
        </div>
        {!sidebarCollapsed && <div className="project-switcher"><div className="project-avatar">C</div><div className="project-meta"><strong>客户管理系统</strong><span>当前项目</span></div><ChevronDown size={15} className="muted"/></div>}
        <div className="side-label">{!sidebarCollapsed && "工作空间"}</div>
        <nav className="main-nav">
          {navItems.map(item => <button key={item.id} className={`nav-item ${activeNav === item.id ? "active" : ""}`} onClick={() => setActiveNav(item.id)} title={item.label}><item.icon size={18}/>{!sidebarCollapsed && <span>{item.label}</span>}{!sidebarCollapsed && item.id === "requirements" && <span className="nav-count">{requirements.length}</span>}</button>)}
        </nav>
        {!sidebarCollapsed && <>
          <div className="side-label side-label-spaced">项目资产</div>
          <button className="nav-item" onClick={() => setActiveNav("requirements")}><FolderKanban size={18}/><span>原型与交付物</span></button>
          <button className="nav-item" onClick={() => setActiveNav("requirements")}><Activity size={18}/><span>变更记录</span></button>
          <LocalAgentStatusPanel />
          <div className="sidebar-bottom">
            <div className="usage-card"><div className="usage-head"><span>本项目进度</span><span>68%</span></div><div className="progress-track"><i/></div><p>4 项需求 · 2 项已完成</p></div>
            <button className="nav-item"><Settings2 size={18}/><span>项目设置</span></button>
            <div className="user-row"><div className="user-avatar">PM</div><div><strong>产品经理</strong><span>个人工作空间</span></div><MoreHorizontal size={17} className="muted"/></div>
          </div>
        </>}
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><span>客户管理系统</span><ChevronRight size={14}/><strong>{activeNav === "requirements" ? "需求管理" : activeNav === "design" ? "设计规范" : activeNav === "tech" ? "技术配置" : "项目概览"}</strong></div>
          <div className="top-actions"><div className={`system-status ${persistenceStatus === "error" ? "system-status-error" : ""}`} title={persistenceError}><i/> {persistenceStatus === "loading" ? "正在加载本地数据" : persistenceStatus === "saving" ? "正在保存" : persistenceStatus === "error" ? "本地保存失败" : "本地数据已保存"}</div><button className="icon-btn"><Bell size={17}/><b/></button><div className="top-avatar">PM</div></div>
        </header>

        {activeNav === "requirements" ? <div className="content-grid">
          <section className="list-pane">
            <div className="page-heading"><div><div className="eyebrow">PROJECT WORKSPACE <span>·</span> 01</div><h1>需求管理</h1><p>管理需求、梳理 PRD，并与 AI Agent 协作完成原型。</p></div><button className="primary-btn" onClick={() => setShowCreate(true)}><Plus size={16}/> 新建需求</button></div>
            <div className="stats-row">
              <div className="stat-card"><span>全部需求</span><strong>{requirements.length.toString().padStart(2,"0")}</strong><small>当前项目</small></div>
              <div className="stat-card"><span>进行中</span><strong>{requirements.filter(r=>r.status==="进行中").length.toString().padStart(2,"0")}</strong><small><i className="dot dot-blue"/> 正在推进</small></div>
              <div className="stat-card"><span>待确认</span><strong>{requirements.filter(r=>r.status==="待确认").length.toString().padStart(2,"0")}</strong><small><i className="dot dot-amber"/> 需要你的判断</small></div>
              <div className="stat-card"><span>已完成</span><strong>{requirements.filter(r=>r.status==="已完成").length.toString().padStart(2,"0")}</strong><small><i className="dot dot-green"/> 已建立基线</small></div>
            </div>
            <div className="section-toolbar"><div><h2>需求列表</h2><span className="subtle-count">{requirements.length} 个需求</span></div><div className="toolbar-actions"><div className="search-box"><Search size={15}/><input placeholder="搜索需求..." value={query} onChange={e=>setQuery(e.target.value)}/><kbd>⌘ K</kbd></div><button className="filter-btn">全部状态 <ChevronDown size={14}/></button></div></div>
            <div className="requirement-list">
              {filtered.map(item => <button key={item.id} className={`requirement-row ${selectedId===item.id ? "selected" : ""}`} onClick={()=>{setSelectedId(item.id);setWorkspaceTab("prd");}}>
                <div className="req-icon"><FileText size={17}/></div><div className="req-main"><div className="req-title-line"><strong>{item.title}</strong><span className={`status status-${item.status}`}><i/>{item.status}</span></div><p>{item.desc}</p><div className="req-meta"><span>{item.id}</span><span>更新于 {item.updated}</span><span className="owner-label"><Bot size={12}/>{item.owner}</span></div></div><ChevronRight size={16} className="req-arrow"/>
              </button>)}
              {filtered.length===0 && <div className="empty-state"><Search size={22}/><strong>没有找到匹配的需求</strong><span>试试其他关键词</span></div>}
            </div>
            <div className="list-footer"><span>显示 {filtered.length} 项需求</span><span>需求与 PRD、原型自动关联 <ArrowRight size={13}/></span></div>
          </section>

          <section className="detail-pane">
            <div className="detail-header"><div><div className="detail-kicker">{selected.id} <span className={`status status-${selected.status}`}><i/>{selected.status}</span></div><h2>{selected.title}</h2><p>{selected.desc}</p></div><button className="icon-btn"><MoreHorizontal size={18}/></button></div>
            <div className="asset-tabs"><button className={workspaceTab==="prd"?"tab-active":""} onClick={()=>setWorkspaceTab("prd")}><FileText size={15}/> PRD 文档 <span className="tab-check"><Check size={11}/></span></button><button className={workspaceTab==="prototype"?"tab-active":""} onClick={()=>setWorkspaceTab("prototype")}><Layers3 size={15}/> 交互原型 <span className="tab-count">2</span></button><button className="tab-spacer" aria-label="more"><MoreHorizontal size={17}/></button></div>
            {workspaceTab === "prd" ? <div className="asset-content">
              <div className="document-toolbar"><div><span className="doc-live"><i/> 草稿</span><span className="doc-updated">最后编辑于 10 分钟前</span></div><div className="prd-toolbar-actions"><button className="text-btn" onClick={()=>setPrdView("history")}>版本记录 <ArrowRight size={13}/></button><button className="text-btn" disabled={prdSaving || !prdDocument} onClick={prdEditMode ? savePRDSummary : () => setPrdEditMode(true)}>{prdSaving ? "保存中…" : prdEditMode ? "保存新版本" : "编辑 PRD"} <FileText size={12}/></button></div></div>
              <div className="prd-subnav">{[{id:"document",label:"文档"},{id:"units",label:"需求单元"},{id:"gaps",label:"待确认项"},{id:"history",label:"版本记录"}].map(t=><button key={t.id} className={prdView===t.id?"prd-subnav-active":""} onClick={()=>setPrdView(t.id as typeof prdView)}>{t.label}{t.id==="units"&&<span>3</span>}{t.id==="gaps"&&<span className="gap-count">2</span>}</button>)}</div>
              {prdView==="document" ? <div className="prd-document">
                <div className="doc-eyebrow">PRODUCT REQUIREMENT DOCUMENT · {selected.id}</div>
                {prdEditMode ? (
                  <div className="prd-summary-editor">
                    <label>需求概述</label>
                    <textarea className="prd-inline-editor" value={prdSummary} onChange={event=>setPrdSummary(event.target.value)}/>
                    <p>当前编辑项会保存为新的结构化 JSON 版本，Markdown 阅读稿由系统重新生成。</p>
                  </div>
                ) : prdDocument ? (
                  <ReactMarkdown>{renderPRDMarkdown(prdDocument)}</ReactMarkdown>
                ) : <p>正在加载结构化 PRD…</p>}
              </div>
              : prdView==="units" ? (
                <div className="prd-detail-view">
                  <div className="prd-view-heading">
                    <div><h2>可追踪需求单元</h2><p>需求单元从 SQLite 记录动态读取，可独立确认。{unitsLoading ? " 正在读取本地记录…" : " 确认状态已接入 SQLite。"}</p></div>
                    <button className="outline-btn" onClick={()=>void queueAgentTask("将当前 PRD 拆解为更细的可追踪需求单元。","product","decompose_requirement_units")}><Sparkles size={13}/> Agent 拆解</button>
                  </div>
                  <div className="gap-item">
                    <span>Agent 任务队列</span>
                    <div>
                      <strong>{agentRunsLoading ? "正在读取…" : `${agentRuns.length} 条任务记录`}</strong>
                      <p>任务通过本机已登录的官方 CLI 执行。当前采用只读权限；执行结果只保存为待审阅文本，不会自动改写 PRD 或原型。</p>
                      <div style={{display:"flex",alignItems:"center",gap:8,marginTop:8}}>
                        <label style={{fontSize:12,color:"var(--muted,#777)"}}>执行器</label>
                        <select value={localAgentChoice} onChange={(event)=>setLocalAgentChoice(event.target.value as LocalAgentId)} style={{padding:"6px 8px",border:"1px solid var(--border,#ddd)",borderRadius:6,background:"var(--surface,#fff)"}}>
                          <option value="codex">Codex CLI</option>
                          <option value="claude-code">Claude Code</option>
                        </select>
                      </div>
                      {agentRuns.slice(0,5).map(run=>(
                        <div key={run.id} style={{display:"grid",gap:6,marginTop:10,padding:"9px 10px",border:"1px solid var(--border,#e7e7ec)",borderRadius:8}}>
                          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12}}>
                            <small>{run.taskType} · {run.status==="queued"?"待执行":run.status==="running"?"执行中":run.status==="waiting_confirmation"?"待确认":run.status==="succeeded"?"已完成":run.status==="cancelled"?"已取消":"执行失败"} · {new Date(run.createdAt).toLocaleString("zh-CN")}</small>
                            <div style={{display:"flex",gap:8}}>
                              {run.status==="queued"&&<button className="confirm-link" onClick={()=>void runQueuedAgentRun(run)}>执行</button>}
                              {run.status==="queued"&&<button className="confirm-link" onClick={()=>void cancelQueuedAgentRun(run)}>取消</button>}
                              {run.status==="running"&&<button className="confirm-link" onClick={()=>void cancelRunningAgentRun(run)}>停止</button>}
                            </div>
                          </div>
                          <small style={{color:"var(--muted,#777)"}}>{run.inputPrompt}</small>
                          {run.status==="running"&&<pre style={{whiteSpace:"pre-wrap",maxHeight:140,overflowY:"auto",margin:0,fontSize:11}}>{agentOutputByRun[run.id]||"等待本机 Agent 输出…"}</pre>}
                          {run.outputText&&<div style={{display:"grid",gap:6}}>
                            {(() => {
                              const parsed = parseAgentProposal(run.outputText, { runId: run.id, requirementId: run.requirementId, baseline: run.inputBaseline });
                              return parsed.ok
                                ? <div style={{padding:9,border:"1px solid #86b99b",borderRadius:7,background:"rgba(22,163,74,.05)"}}>
                                    <strong style={{fontSize:12}}>结构化提案已通过格式校验 · 尚未审批</strong>
                                    <p style={{margin:"5px 0",fontSize:12}}>{parsed.proposal.summary}</p>
                                    <small>产物：{parsed.proposal.artifactType==="prd"?"PRD":"原型"} · 变更 {parsed.proposal.changes.length} 项 · 风险 {parsed.proposal.risks.length} 项 · 待确认 {parsed.proposal.questions.length} 项</small>
                                    {parsed.proposal.risks.map((risk,index)=><small key={index} style={{display:"block",color:"#a16207"}}>风险：{risk}</small>)}
                                    {parsed.proposal.questions.map((question,index)=><small key={index} style={{display:"block"}}>待确认：{question}</small>)}
                                  </div>
                                : <div style={{padding:9,border:"1px solid var(--border,#e7e7ec)",borderRadius:7}}>
                                    <small>尚未形成有效结构化提案：{parsed.errors.join(" ")}</small>
                                  </div>;
                            })()}
                            <details><summary style={{cursor:"pointer",fontSize:12}}>查看原始执行结果</summary><pre style={{whiteSpace:"pre-wrap",maxHeight:240,overflowY:"auto",fontSize:12}}>{run.outputText}</pre></details>
                          </div>}
                          {run.error&&<small style={{color:"#b45309"}}>{run.error}</small>}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="gap-item">
                    <span>会话活动记录</span>
                    <div>
                      <strong>{conversationReady ? `${messages.length} 条记录` : "正在加载会话…"}</strong>
                      <p>以下为当前需求关联的持久化系统事件与任务登记记录；真实用户/助手聊天输入尚未接入，不会把系统事件伪装成对话。</p>
                      <div style={{display:"grid",gap:8,marginTop:8,maxHeight:220,overflowY:"auto"}}>
                        {messages.map((message,index)=>(
                          <div key={index} style={{padding:"8px 10px",border:"1px solid var(--border, #e7e7ec)",borderRadius:8}}>
                            <small style={{display:"block",opacity:.65,marginBottom:3}}>系统记录 · {index < persistedMessageCount ? "已保存" : "待保存"}</small>
                            <span>{message}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                  {requirementUnits.map(unit=>(
                    <div className="unit-card" key={unit.id}>
                      <button className="unit-card-head" onClick={()=>setExpandedUnit(expandedUnit===unit.key?"":unit.key)}>
                        <span className="unit-id">{unit.key}</span>
                        <strong>{unit.title}</strong>
                        <span className={unit.certainty==="confirmed"?"unit-confirmed":"unit-pending"}>{unit.certainty==="confirmed"?"已确认":"待确认"}</span>
                        <ChevronDown size={14}/>
                      </button>
                      {expandedUnit===unit.key&&(
                        <div className="unit-card-body">
                          <p>{unit.description}</p>
                          <div><b>验收标准</b><span>{unit.acceptanceCriteria.length ? unit.acceptanceCriteria.map((item,index)=><span key={index} style={{display:"block"}}>{index+1}. {item}</span>) : "尚未补充验收标准。"}</span></div>
                          <div><b>原型映射</b><span>{unit.prototypeMapping.length ? unit.prototypeMapping.join("、") : "尚未建立页面与交互映射。"}</span></div>
                          <div className="unit-actions">
                            <button onClick={()=>void queueAgentTask(`检查 ${unit.key}「${unit.title}」的边界和异常规则。`,"product","review_requirement_unit")}>让 Agent 检查</button>
                            {unit.certainty==="confirmed"
                              ? <button onClick={()=>void updateUnitConfirmation(unit.key,false)}>撤销确认</button>
                              : <button className="confirm-link" onClick={()=>void updateUnitConfirmation(unit.key,true)}><Check size={12}/> 确认需求单元</button>}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )
              : prdView==="gaps" ? <div className="prd-detail-view"><div className="prd-view-heading"><div><h2>需求缺口与待确认项</h2><p>区分阻塞项、待确认项和建议完善项，不用单一完整度分数代替判断。</p></div></div><div className="gap-item gap-block"><span>阻塞项</span><div><strong>无</strong><p>当前没有阻止 PRD 继续推进的关键缺失信息。</p></div></div><div className="gap-item gap-review"><span>待确认项</span><div><strong>客户状态是否允许多选？</strong><p>当前筛选规则按单选设计，需要确认是否支持同时选择多个状态。</p><button onClick={()=>void queueAgentTask("分析客户状态筛选采用单选还是多选更合理，并列出影响。","product","analyze_open_question")}>交给 Agent 分析</button></div></div><div className="gap-item gap-review"><span>待确认项</span><div><strong>默认排序规则</strong><p>未明确首次进入列表时的默认排序字段与方向。</p><button onClick={()=>void queueAgentTask("分析客户列表默认排序规则，并提出建议供我确认。","product","analyze_open_question")}>交给 Agent 分析</button></div></div><div className="gap-item gap-suggest"><span>建议完善</span><div><strong>空结果与异常反馈</strong><p>建议补充网络异常、无匹配结果和权限不足时的反馈规则。</p></div></div></div>
              : <div className="prd-detail-view"><div className="prd-view-heading"><div><h2>PRD 版本记录</h2><p>确认后的版本作为基线，后续修改保留差异，不静默覆盖。</p></div><button className="outline-btn" onClick={()=>setMessages((current) => [...current,"请产品 Agent 总结当前 PRD 相对上一版本的变化。"])}>分析版本差异</button></div>{prdVersions.map((version,index)=><div className="version-row" key={version.id}><div className="version-dot">{index===0?<Clock3 size={13}/>:<Check size={13}/>}</div><div><strong>v{version.versionNumber} · {version.changeSummary}</strong><p>{new Date(version.createdAt).toLocaleString("zh-CN")} · {version.status}</p></div><button onClick={()=>{setPrdDocument(version.structuredContent);setPrdSummary(version.structuredContent.summary);setPrdBaseVersionId(version.id);setPrdView("document");}}>查看内容</button><button disabled={prdSaving} onClick={()=>void restorePRDVersion(version)}>恢复为新版本</button></div>)}</div>}
            </div> : <div className="prototype-content">
              <PrototypeWorkspace requirementId={requirementDbIds[selectedId] ?? null} onAskAgent={(prompt) => void queueAgentTask(prompt, "prototype", "prototype_change_request")} />
            </div>}

          </section>
        </div> : activeNav === "design" ? <div className="simple-page design-page">
          <div className="page-heading"><div><div className="eyebrow">PROJECT FOUNDATION <span>·</span> 02</div><h1>设计规范</h1><p>沉淀项目唯一的设计语言，让每个需求的 PRD 与原型遵循同一套规则。</p></div><button className="primary-btn" onClick={()=>setShowImport(true)}><Upload size={15}/> 导入设计资料</button></div>
          <div className="design-summary">
            <div className="design-summary-main"><div className="design-summary-icon"><Palette size={19}/></div><div><strong>客户管理系统 · 全局设计规范</strong><p>规范版本 v0.{designVersionNumber} · 来源资料 {sources.length} 份</p></div><span className={`design-state state-${designStatus}`}><i/>{designStatus}</span></div>
            <div className="design-summary-progress"><div><span>规范确认进度</span><strong>{confirmedSpecs.length}/8 项已确认</strong></div><div className="progress-track"><i style={{width:`${confirmedSpecs.length/8*100}%`}}/></div></div>
          </div>
          <div className="design-layout">
            <aside className="design-nav">
              <div className="design-nav-title">规范目录</div>
              {[{id:"overview",label:"规范总览",icon:Layers3},{id:"tokens",label:"基础变量",icon:Palette},{id:"components",label:"组件规范",icon:GridIcon},{id:"interaction",label:"交互与动效",icon:MousePointer2},{id:"responsive",label:"响应式与适配",icon:Smartphone}].map(item=><button key={item.id} className={designTab===item.id?"design-nav-active":""} onClick={()=>setDesignTab(item.id as typeof designTab)}><item.icon size={15}/>{item.label}<ChevronRight size={13}/></button>)}
              <div className="design-nav-divider"/>
              <div className="design-nav-title">资料来源 <button onClick={()=>setShowImport(true)}><Plus size={13}/></button></div>
              {sources.map(source=><div className="source-item" key={source}><FileText size={13}/><span>{source}</span><CheckCircle2 size={12}/></div>)}
              <button className="source-add" onClick={()=>setShowImport(true)}><Plus size={13}/> 添加资料</button>
            </aside>
            <section className="design-workspace">
              {designTab==="overview" ? <>
                <div className="design-section-head"><div><h2>规范提取与确认</h2><p>设计师 Agent 已从资料中提取候选规范。推断内容需经你确认后才会成为生成依据。</p></div><button className="outline-btn" onClick={()=>setDesignStatus("待整理")}><WandSparkles size={13}/> 重新分析</button></div>
                <div className="extraction-banner"><div className="extraction-avatar"><Sparkles size={16}/></div><div><strong>设计师 Agent · 分析摘要</strong><p>已识别品牌主色、字体层级、卡片圆角和基础间距。部分组件状态与动效规则缺少明确资料，已标记为建议项。</p></div><span>刚刚</span></div>
                <div className="spec-group-head"><div><h3>核心规范</h3><span>从资料提取 / Agent 推断</span></div><div className="spec-legend"><i/> 已确认 <i/> 待确认</div></div>
                <div className="spec-cards">
                  {[{id:"color-primary",name:"品牌主色",value:"#625EE8",desc:"主要操作、选中态与品牌强调色",type:"资料提取",color:"#625EE8"},{id:"radius-card",name:"卡片圆角",value:"12 px",desc:"内容卡片、弹窗和分组容器",type:"资料提取"},{id:"font-body",name:"正文文字",value:"14 px / 1.6",desc:"默认正文尺寸与行高建议",type:"Agent 推断"},{id:"space-base",name:"基础间距",value:"8 px",desc:"基于 8px 网格的间距体系",type:"Agent 推断"}].map(spec=><div className="spec-card" key={spec.id}><div className="spec-card-top"><div><strong>{spec.name}</strong><span className="spec-origin">{spec.type}</span></div><span className={confirmedSpecs.includes(spec.id)?"spec-confirmed":"spec-pending"}>{confirmedSpecs.includes(spec.id)?"已确认":"待确认"}</span></div><div className="spec-value">{spec.color&&<i style={{background:spec.color}}/>}{spec.value}</div><p>{spec.desc}</p><div className="spec-card-actions">{confirmedSpecs.includes(spec.id)?<button onClick={()=>setConfirmedSpecs(confirmedSpecs.filter(x=>x!==spec.id))}>撤销确认</button>:<button className="confirm-link" onClick={()=>setConfirmedSpecs([...confirmedSpecs,spec.id])}><Check size={12}/> 确认规范</button>}<button onClick={()=>setMessages((current) => [...current,`请设计师 Agent 解释「${spec.name}」的来源、适用范围和建议值。`])}>询问 Agent</button></div></div>)}
                </div>
                <div className="design-section-head lower"><div><h3>待补充的规范</h3><p>以下内容暂时缺少依据，建议在生成高保真原型前补充。</p></div></div>
                <div className="missing-spec"><div><Clock3 size={15}/><span><strong>表单校验状态</strong><small>错误、成功、禁用状态的视觉反馈尚未定义</small></span></div><span>建议完善</span></div>
                <div className="missing-spec"><div><Clock3 size={15}/><span><strong>页面过渡动效</strong><small>弹窗、抽屉和页面切换的动效时长待确认</small></span></div><span>建议完善</span></div>
              </> : <><div className="design-section-head"><div><h2>{{tokens:"基础变量",components:"组件规范",interaction:"交互与动效",responsive:"响应式与适配"}[designTab]}</h2><p>查看、确认并通过 Agent 对话持续维护这类设计规则。</p></div><button className="outline-btn" onClick={()=>setMessages((current) => [...current,`请设计师 Agent 帮我梳理并完善「${({tokens:"基础变量",components:"组件规范",interaction:"交互与动效",responsive:"响应式与适配"} as Record<string,string>)[designTab]}」规范。`])}><MessageSquare size={13}/> 让 Agent 完善</button></div><div className="category-placeholder"><div className="design-icon">{designTab==="tokens"?<Palette size={23}/>:designTab==="components"?<GridIcon size={23}/>:designTab==="interaction"?<MousePointer2 size={23}/>:<Smartphone size={23}/>}</div><h3>这部分规范正在等待整理</h3><p>设计师 Agent 可以从已导入资料中提取相关规则，也可以根据现有规范提出建议。<br/>所有推断内容都会明确标注，不会自动成为已确认规范。</p><button className="primary-btn" onClick={()=>setMessages((current) => [...current,"请设计师 Agent 分析现有资料，整理当前分类下的候选规范。"])}><Sparkles size={14}/> 请求 Agent 分析</button></div></>}
            </section>
          </div>
          <div className="design-workspace" style={{display:"block",padding:20,marginTop:16}}>
            <div className="design-section-head"><div><h3>设计规范版本历史</h3><p>恢复操作会创建新版本，不覆盖已有记录。</p></div></div>
            {designVersions.map(version=><div className="version-row" key={version.id}><div><strong>v{version.versionNumber} · {version.changeSummary}</strong><p>{new Date(version.createdAt).toLocaleString("zh-CN")} · {version.status}</p></div><button disabled={designSaving} onClick={()=>void restoreDesignVersion(version)}>恢复为新版本</button></div>)}
            {designVersions.length===0&&<p>尚无已保存的设计规范版本。</p>}
          </div>
          <div className="design-bottom-bar"><span><CheckCircle2 size={13}/> 已确认规范将作为后续所有需求原型的统一约束</span><button className="primary-btn" disabled={designSaving || !projectId} onClick={()=>{setDesignStatus(confirmedSpecs.length>=8?"已确认":"待确认");void saveDesignSystem(confirmedSpecs.length>=8?"已确认":"待确认");}}>{designSaving?"保存中…":"保存规范状态"} <ArrowRight size={13}/></button></div>
        </div> : activeNav === "tech" ? <div className="simple-page design-page">
          <div className="page-heading"><div><div className="eyebrow">PROJECT FOUNDATION <span>·</span> 03</div><h1>技术配置</h1><p>维护项目统一技术约束，供后续 PRD、原型生成与 Agent 执行读取。</p></div><span className="design-state state-待确认"><i/>版本 v{techVersionNumber}</span></div>
          <div className="design-summary"><div className="design-summary-main"><div className="design-summary-icon"><Settings2 size={19}/></div><div><strong>客户管理系统 · 项目技术基线</strong><p>当前版本 v{techVersionNumber} · 配置保存为不可变版本</p></div><span className="design-state state-已确认"><i/>本地持久化</span></div><div className="design-summary-progress"><div><span>配置完整度</span><strong>{Object.values(techConfig).filter(value => value.trim()).length}/8 项已填写</strong></div><div className="progress-track"><i style={{width:`${Object.values(techConfig).filter(value => value.trim()).length/8*100}%`}}/></div></div></div>
          <div className="design-workspace" style={{display:"block",padding:24}}>
            <div className="design-section-head"><div><h2>项目技术栈</h2><p>这些配置是项目级共享约束，不随需求切换而变化。</p></div></div>
            <div className="crm-form-grid">
              <label>前端框架<input value={techConfig.frontend} onChange={event=>setTechConfig(current=>({...current,frontend:event.target.value}))}/></label>
              <label>桌面容器<input value={techConfig.desktop} onChange={event=>setTechConfig(current=>({...current,desktop:event.target.value}))}/></label>
              <label>样式方案<input value={techConfig.styling} onChange={event=>setTechConfig(current=>({...current,styling:event.target.value}))}/></label>
              <label>开发语言<input value={techConfig.language} onChange={event=>setTechConfig(current=>({...current,language:event.target.value}))}/></label>
              <label>元数据数据库<input value={techConfig.database} onChange={event=>setTechConfig(current=>({...current,database:event.target.value}))}/></label>
              <label>文件资产存储<input value={techConfig.assetStorage} onChange={event=>setTechConfig(current=>({...current,assetStorage:event.target.value}))}/></label>
              <label>包管理器<input value={techConfig.packageManager} onChange={event=>setTechConfig(current=>({...current,packageManager:event.target.value}))}/></label>
            </div>
            <label style={{display:"block",marginTop:20}}>补充约束与说明<textarea className="prd-inline-editor" value={techConfig.notes} onChange={event=>setTechConfig(current=>({...current,notes:event.target.value}))}/></label>
            <div className="design-section-head lower"><div><h3>版本策略</h3><p>每次保存生成新版本；历史版本保留，不覆盖已有记录。版本回滚入口将在版本管理阶段补齐。</p></div></div>
            <div className="design-section-head lower"><div><h3>技术配置版本历史</h3><p>恢复会新增版本并记录来源版本。</p></div></div>
            {techVersions.map(version=><div className="version-row" key={version.id}><div><strong>v{version.versionNumber} · {version.changeSummary}</strong><p>{new Date(version.createdAt).toLocaleString("zh-CN")} · {version.status}</p></div><button disabled={techSaving} onClick={()=>void restoreTechVersion(version)}>恢复为新版本</button></div>)}
            {techVersions.length===0&&<p>尚无已保存的技术配置版本。</p>}
            <div className="design-workspace" style={{display:"block",padding:20,marginTop:16}}>
              <div className="design-section-head"><div><h3>项目数据备份</h3><p>导出 SQLite 数据库和独立文件资产，生成可携带的 JSON 备份包。</p></div><button className="primary-btn" disabled={backupBusy} onClick={()=>void exportWorkspaceBackup()}>{backupBusy?"正在处理…":"导出完整备份"}</button></div>
              <div style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap",marginTop:12}}>
                <label className="outline-btn" style={{cursor:backupBusy?"wait":"pointer",opacity:backupBusy?0.6:1}}>选择备份文件导入<input type="file" accept=".json,application/json" disabled={backupBusy} style={{display:"none"}} onChange={event=>{const file=event.currentTarget.files?.[0];void importWorkspaceBackup(file);event.currentTarget.value="";}}/></label>
                <span className="prototype-note">先校验数据库完整性与资产路径，再暂存恢复；重启应用后切换数据。</span>
              </div>
              <p className="prototype-note">应用恢复时会将当前数据库和资产目录保留为恢复前备份。请勿在暂存后、重启前继续修改工作区，以免这些修改未包含在待恢复数据中。</p>
              {backupMessage&&<p role="status">{backupMessage}</p>}
            </div>
            <div className="design-bottom-bar"><span><CheckCircle2 size={13}/> 技术配置将作为后续 Agent 生成与执行的项目约束</span><button className="primary-btn" disabled={techSaving || !projectId} onClick={()=>void saveTechConfig()}>{techSaving?"保存中…":"保存技术配置"} <ArrowRight size={13}/></button></div>
          </div>
        </div> : <div className="simple-page"><div className="page-heading"><div><div className="eyebrow">PROJECT OVERVIEW <span>·</span> 00</div><h1>项目概览</h1><p>查看项目进度、Agent 工作状态和最近的交付成果。</p></div><button className="primary-btn" onClick={()=>setActiveNav("requirements")}><ArrowRight size={15}/> 进入需求管理</button></div><div className="overview-grid"><div className="overview-card"><span>需求总数</span><strong>{requirements.length}</strong><small>当前项目需求</small></div><div className="overview-card"><span>已完成</span><strong>{requirements.filter(r=>r.status==="已完成").length}</strong><small>已建立确认基线</small></div><div className="overview-card"><span>Agent 协作</span><strong>3</strong><small>产品 · 设计 · 原型</small></div></div><div className="overview-card wide"><h2>最近更新</h2>{requirements.slice(0,3).map(r=><button className="recent-row" key={r.id} onClick={()=>{setSelectedId(r.id);setActiveNav("requirements");}}><FileText size={16}/><span>{r.title}</span><small>{r.updated}</small><ChevronRight size={15}/></button>)}</div></div>}
      </main>
      {showImport && <div className="modal-backdrop" onClick={()=>setShowImport(false)}><div className="modal import-modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><span className="eyebrow">DESIGN SOURCES</span><h2>导入设计资料</h2></div><button className="icon-btn" onClick={()=>setShowImport(false)}><X size={18}/></button></div><div className="import-types"><button className={sourceType==="file"?"chosen":""} onClick={()=>setSourceType("file")}><FileUp size={15}/> 设计文件</button><button className={sourceType==="url"?"chosen":""} onClick={()=>setSourceType("url")}><Link2 size={15}/> 在线地址</button><button className={sourceType==="library"?"chosen":""} onClick={()=>setSourceType("library")}><Layers3 size={15}/> 组件库</button></div><label>{sourceType==="file"?"文件名称（演示）":sourceType==="url"?"设计资料 URL":"组件库名称或文档地址"}</label><input autoFocus value={sourceInput} onChange={e=>setSourceInput(e.target.value)} placeholder={sourceType==="file"?"例如：品牌设计规范.pdf":sourceType==="url"?"https://...":"例如：Ant Design / 内部组件库"}/><p>当前为交互原型：资料仅记录名称，不会实际上传或解析文件。后续接入设计师 Agent 后，将执行内容提取与规范识别。</p><div className="modal-actions"><button className="outline-btn" onClick={()=>setShowImport(false)}>取消</button><button className="primary-btn" disabled={!sourceInput.trim()} onClick={()=>{setSources([...sources,sourceInput.trim()]);setSourceInput("");setShowImport(false);setMessages((current) => [...current,"已登记一份设计资料。真实文件解析与规范提取能力将在后续接入。"]);}}>添加资料 <ArrowRight size={13}/></button></div></div></div>}
      {showCreate && <div className="modal-backdrop" onClick={()=>setShowCreate(false)}><div className="modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><span className="eyebrow">NEW REQUIREMENT</span><h2>新建需求</h2></div><button className="icon-btn" onClick={()=>setShowCreate(false)}><X size={18}/></button></div><label>需求名称</label><input autoFocus value={newTitle} onChange={e=>setNewTitle(e.target.value)} onKeyDown={e=>e.key==="Enter"&&createRequirement()} placeholder="例如：客户跟进记录"/><p>创建后会自动建立独立的 PRD 与原型工作区。</p><div className="modal-actions"><button className="outline-btn" onClick={()=>setShowCreate(false)}>取消</button><button className="primary-btn" onClick={createRequirement} disabled={!newTitle.trim()}><Plus size={15}/> 创建需求</button></div></div></div>}
    </div>
  );
}
export default App;