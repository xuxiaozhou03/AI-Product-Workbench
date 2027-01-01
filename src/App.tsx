import { useMemo, useState } from "react";
import {
  Activity, ArrowDown, ArrowLeft, ArrowRight, Bell, BookOpen, Bot, Check,
  CheckCheck, ChevronDown, ChevronRight, CircleHelp, Command, FileText,
  FolderKanban, Layers3, LayoutDashboard, Menu, MessageSquare, MoreHorizontal,
  PanelLeftClose, Plus, Search, Send, Settings2, Sparkles, WandSparkles,
  Workflow, X, Zap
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
  { id: "design", label: "设计规范", icon: Layers3 }
];
function App() {
  const [activeNav, setActiveNav] = useState("requirements");
  const [requirements, setRequirements] = useState(initialRequirements);
  const [selectedId, setSelectedId] = useState("REQ-024");
  const [query, setQuery] = useState("");
  const [workspaceTab, setWorkspaceTab] = useState<"prd" | "prototype">("prd");
  const [chat, setChat] = useState("");
  const [messages, setMessages] = useState(["我已经梳理了客户列表的核心需求。接下来可以继续补充筛选规则，或让我生成对应页面原型。"]);
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [showAgentMenu, setShowAgentMenu] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const selected = requirements.find(r => r.id === selectedId) ?? requirements[0];
  const filtered = useMemo(() => requirements.filter(r => (r.title + r.id + r.desc).toLowerCase().includes(query.toLowerCase())), [requirements, query]);
  const createRequirement = () => {
    if (!newTitle.trim()) return;
    const id = `REQ-${String(Math.max(...requirements.map(r => Number(r.id.slice(4))) + 1).padStart(3, "0"))}`;
    const item = { id, title: newTitle.trim(), desc: "新需求，等待进一步梳理。", status: "进行中" as const, updated: "刚刚", owner: "产品经理" };
    setRequirements([item, ...requirements]); setSelectedId(id); setNewTitle(""); setShowCreate(false); setActiveNav("requirements");
  };
  const sendMessage = () => {
    if (!chat.trim()) return;
    setMessages([...messages, chat.trim()]);
    setChat("");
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
          <div className="sidebar-bottom">
            <div className="usage-card"><div className="usage-head"><span>本项目进度</span><span>68%</span></div><div className="progress-track"><i/></div><p>4 项需求 · 2 项已完成</p></div>
            <button className="nav-item"><Settings2 size={18}/><span>项目设置</span></button>
            <div className="user-row"><div className="user-avatar">PM</div><div><strong>产品经理</strong><span>个人工作空间</span></div><MoreHorizontal size={17} className="muted"/></div>
          </div>
        </>}
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><span>客户管理系统</span><ChevronRight size={14}/><strong>{activeNav === "requirements" ? "需求管理" : activeNav === "design" ? "设计规范" : "项目概览"}</strong></div>
          <div className="top-actions"><div className="system-status"><i/> 所有变更已保存</div><button className="icon-btn"><Bell size={17}/><b/></button><div className="top-avatar">PM</div></div>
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
              <div className="document-toolbar"><div><span className="doc-live"><i/> 草稿</span><span className="doc-updated">最后编辑于 10 分钟前</span></div><button className="text-btn">查看版本 <ArrowRight size={13}/></button></div>
              <div className="prd-document"><div className="doc-eyebrow">PRODUCT REQUIREMENT DOCUMENT</div><h1>{selected.title}</h1><p className="doc-lead">{selected.desc}</p><div className="doc-divider"/><h3><span>01</span> 需求背景</h3><p>随着客户数量持续增长，业务人员需要在统一工作台中快速定位目标客户，减少重复查找和手动筛选成本。</p><h3><span>02</span> 核心目标</h3><ul><li>支持多条件组合筛选，快速定位目标客户。</li><li>筛选条件清晰可见，支持一键清空和条件调整。</li><li>保证筛选结果、列表统计和分页信息保持一致。</li></ul><h3><span>03</span> 功能规则</h3><div className="rule-card"><div><b>FR-001</b><span>关键词搜索</span></div><p>支持输入客户名称或手机号进行模糊匹配，输入后可主动搜索。</p></div><div className="rule-card"><div><b>FR-002</b><span>状态筛选</span></div><p>支持按客户状态筛选，状态选项来自统一状态定义。</p></div><div className="rule-card"><div><b>FR-003</b><span>组合筛选</span></div><p>多个筛选条件同时生效，点击重置后恢复默认列表。</p></div><div className="doc-footnote"><CheckCheck size={14}/> 本文档为演示内容，实际 PRD 将由产品 Agent 根据需求持续完善。</div></div>
            </div> : <div className="prototype-content">
              <div className="prototype-toolbar"><div><span className="live-pill"><i/> 可预览</span><span>原型 v0.3</span></div><button className="outline-btn"><ArrowRight size={14}/> 打开预览</button></div>
              <div className="prototype-preview"><div className="mock-browser"><div className="browser-bar"><span/><span/><span/><div>客户管理系统 / 客户列表</div></div><div className="mock-app"><div className="mock-sidebar"><b>CRM</b><i/><i/><i/><i/></div><div className="mock-main"><div className="mock-title">客户列表</div><div className="mock-subtitle">管理和维护您的客户信息</div><div className="mock-metrics"><span/><span/><span/></div><div className="mock-search"/><div className="mock-table"><div/><div/><div/><div/></div></div></div></div></div>
              <div className="prototype-note"><Sparkles size={15}/> 原型预览为当前需求的演示占位，真实页面由原型专家 Agent 生成。</div>
            </div>}
            <div className="agent-panel">
              <div className="agent-head"><div className="agent-avatar"><Sparkles size={16}/></div><div><strong>产品 Agent</strong><span>需求专家 · 随时协作</span></div><button className="agent-model" onClick={()=>setShowAgentMenu(!showAgentMenu)}>产品专家 <ChevronDown size={13}/></button></div>
              {showAgentMenu && <div className="agent-menu"><button onClick={()=>setShowAgentMenu(false)}><Bot size={14}/> 产品 Agent <Check size={13}/></button><button onClick={()=>{setShowAgentMenu(false);setMessages([...messages,"设计师 Agent 已切换（界面演示，尚未接入真实 Agent）。"]);}}><Layers3 size={14}/> 设计师 Agent</button><button onClick={()=>{setShowAgentMenu(false);setMessages([...messages,"原型专家 Agent 已切换（界面演示，尚未接入真实 Agent）。"]);}}><WandSparkles size={14}/> 原型专家 Agent</button></div>}
              <div className="chat-messages">{messages.slice(-3).map((m,i)=><div key={i} className={i===messages.length-1 && messages.length>1?"chat-user":"chat-assistant"}>{i===0 && <span className="chat-spark"><Sparkles size={12}/></span>}{m}</div>)}</div>
              <div className="chat-composer"><textarea value={chat} onChange={e=>setChat(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendMessage();}}} placeholder="描述你想调整的需求，或向 Agent 提问..." rows={2}/><div className="composer-footer"><div><button title="添加上下文"><Plus size={15}/></button><span><Zap size={12}/> Agent 自动理解上下文</span></div><button className="send-btn" onClick={sendMessage} disabled={!chat.trim()}><Send size={14}/></button></div></div>
              <div className="agent-disclaimer">AI 生成内容需要你确认后才会成为正式需求</div>
            </div>
          </section>
        </div> : activeNav === "design" ? <div className="simple-page"><div className="page-heading"><div><div className="eyebrow">PROJECT FOUNDATION <span>·</span> 02</div><h1>设计规范</h1><p>维护项目唯一的全局设计规范，为所有需求原型提供统一依据。</p></div><button className="primary-btn"><Plus size={16}/> 导入设计资料</button></div><div className="design-empty"><div className="design-icon"><Layers3 size={26}/></div><h2>建立你的第一套设计规范</h2><p>上传设计文件、粘贴在线地址，或接入现有组件库。<br/>设计师 Agent 将帮助你提取并整理规范，确认后供原型生成使用。</p><button className="primary-btn"><Plus size={15}/> 开始导入</button><div className="source-types"><span><FileText size={14}/> 设计文件</span><span><Workflow size={14}/> 在线设计地址</span><span><Layers3 size={14}/> 组件库</span></div></div></div> : <div className="simple-page"><div className="page-heading"><div><div className="eyebrow">PROJECT OVERVIEW <span>·</span> 00</div><h1>项目概览</h1><p>查看项目进度、Agent 工作状态和最近的交付成果。</p></div><button className="primary-btn" onClick={()=>setActiveNav("requirements")}><ArrowRight size={15}/> 进入需求管理</button></div><div className="overview-grid"><div className="overview-card"><span>需求总数</span><strong>{requirements.length}</strong><small>当前项目需求</small></div><div className="overview-card"><span>已完成</span><strong>{requirements.filter(r=>r.status==="已完成").length}</strong><small>已建立确认基线</small></div><div className="overview-card"><span>Agent 协作</span><strong>3</strong><small>产品 · 设计 · 原型</small></div></div><div className="overview-card wide"><h2>最近更新</h2>{requirements.slice(0,3).map(r=><button className="recent-row" key={r.id} onClick={()=>{setSelectedId(r.id);setActiveNav("requirements");}}><FileText size={16}/><span>{r.title}</span><small>{r.updated}</small><ChevronRight size={15}/></button>)}</div></div>}
      </main>
      {showCreate && <div className="modal-backdrop" onClick={()=>setShowCreate(false)}><div className="modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><span className="eyebrow">NEW REQUIREMENT</span><h2>新建需求</h2></div><button className="icon-btn" onClick={()=>setShowCreate(false)}><X size={18}/></button></div><label>需求名称</label><input autoFocus value={newTitle} onChange={e=>setNewTitle(e.target.value)} onKeyDown={e=>e.key==="Enter"&&createRequirement()} placeholder="例如：客户跟进记录"/><p>创建后会自动建立独立的 PRD 与原型工作区。</p><div className="modal-actions"><button className="outline-btn" onClick={()=>setShowCreate(false)}>取消</button><button className="primary-btn" onClick={createRequirement} disabled={!newTitle.trim()}><Plus size={15}/> 创建需求</button></div></div></div>}
    </div>
  );
}
export default App;