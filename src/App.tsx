import { useMemo, useState } from "react";
import {
  Activity, ArrowRight, Bell, Bot, Check, CheckCheck, ChevronDown, ChevronRight,
  Command, FileText, FolderKanban, Layers3, LayoutDashboard, MessageSquare,
  MoreHorizontal, PanelLeftClose, Plus, Search, Send, Settings2, Sparkles,
  WandSparkles, X, Zap, Upload, Link2, Palette, MousePointer2, Smartphone,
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
  { id: "design", label: "设计规范", icon: Layers3 }
];
const GridIcon = Layers3;\nfunction App() {
  const [activeNav, setActiveNav] = useState("requirements");
  const [requirements, setRequirements] = useState(initialRequirements);
  const [selectedId, setSelectedId] = useState("REQ-024");
  const [query, setQuery] = useState("");
  const [workspaceTab, setWorkspaceTab] = useState<"prd" | "prototype">("prd");
  const [prdView, setPrdView] = useState<"document" | "units" | "gaps" | "history">("document");
  const [confirmedUnits, setConfirmedUnits] = useState<string[]>(["FR-001"]);
  const [expandedUnit, setExpandedUnit] = useState("FR-001");
  const [prdEditMode, setPrdEditMode] = useState(false);
  const [prdNotes, setPrdNotes] = useState("支持按客户名称或手机号进行模糊匹配，输入后可主动搜索。");
  const [chat, setChat] = useState("");
  const [messages, setMessages] = useState(["我已经梳理了客户列表的核心需求。接下来可以继续补充筛选规则，或让我生成对应页面原型。"]);
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [showAgentMenu, setShowAgentMenu] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [designTab, setDesignTab] = useState<"overview" | "tokens" | "components" | "interaction" | "responsive">("overview");
  const [designStatus, setDesignStatus] = useState<"待整理" | "待确认" | "已确认">("待确认");
  const [showImport, setShowImport] = useState(false);
  const [sourceInput, setSourceInput] = useState("");
  const [sourceType, setSourceType] = useState<"file" | "url" | "library">("file");
  const [sources, setSources] = useState(["品牌视觉规范.pdf", "现有 Web 组件库"]);
  const [confirmedSpecs, setConfirmedSpecs] = useState<string[]>(["color-primary", "radius-card"]);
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
              <div className="document-toolbar"><div><span className="doc-live"><i/> 草稿</span><span className="doc-updated">最后编辑于 10 分钟前</span></div><div className="prd-toolbar-actions"><button className="text-btn" onClick={()=>setPrdView("history")}>版本记录 <ArrowRight size={13}/></button><button className="text-btn" onClick={()=>setPrdEditMode(!prdEditMode)}>{prdEditMode?"完成编辑":"编辑 PRD"} <FileText size={12}/></button></div></div>
              <div className="prd-subnav">{[{id:"document",label:"文档"},{id:"units",label:"需求单元"},{id:"gaps",label:"待确认项"},{id:"history",label:"版本记录"}].map(t=><button key={t.id} className={prdView===t.id?"prd-subnav-active":""} onClick={()=>setPrdView(t.id as typeof prdView)}>{t.label}{t.id==="units"&&<span>3</span>}{t.id==="gaps"&&<span className="gap-count">2</span>}</button>)}</div>
              {prdView==="document" ? <div className="prd-document"><div className="doc-eyebrow">PRODUCT REQUIREMENT DOCUMENT · {selected.id}</div><h1>{selected.title}</h1><p className="doc-lead">{selected.desc}</p><div className="doc-divider"/><div className="prd-section-title"><h3><span>01</span> 需求背景</h3>{prdEditMode&&<span>可编辑</span>}</div>{prdEditMode?<textarea className="prd-inline-editor" defaultValue="随着客户数量持续增长，业务人员需要在统一工作台中快速定位目标客户，减少重复查找和手动筛选成本。"/>:<p>随着客户数量持续增长，业务人员需要在统一工作台中快速定位目标客户，减少重复查找和手动筛选成本。</p>}<h3><span>02</span> 核心目标</h3><ul><li>支持多条件组合筛选，快速定位目标客户。</li><li>筛选条件清晰可见，支持一键清空和条件调整。</li><li>保证筛选结果、列表统计和分页信息保持一致。</li></ul><h3><span>03</span> 功能规则</h3><div className="rule-card"><div><b>FR-001</b><span>关键词搜索</span><em>已确认</em></div><p>支持输入客户名称或手机号进行模糊匹配，输入后可主动搜索。</p></div><div className="rule-card"><div><b>FR-002</b><span>状态筛选</span><em className="rule-pending">待确认</em></div><p>支持按客户状态筛选，状态选项来自统一状态定义。</p></div><div className="rule-card"><div><b>FR-003</b><span>组合筛选</span><em className="rule-pending">待确认</em></div><p>多个筛选条件同时生效，点击重置后恢复默认列表。</p></div><div className="doc-footnote"><CheckCheck size={14}/> PRD 采用固定核心数据模型，章节可随需求动态调整。</div></div>
              : prdView==="units" ? <div className="prd-detail-view"><div className="prd-view-heading"><div><h2>可追踪需求单元</h2><p>每条需求单元可独立确认，并映射到原型页面和交互。</p></div><button className="outline-btn" onClick={()=>setMessages([...messages,"请产品 Agent 将当前 PRD 拆解为更细的可追踪需求单元。"])}><Sparkles size={13}/> Agent 拆解</button></div>{[{id:"FR-001",name:"关键词搜索",desc:"用户输入客户名称或手机号后，系统按关键词匹配客户记录。",accept:"输入关键词并提交后，列表仅展示匹配记录；无结果时展示空状态。",page:"客户列表 · 搜索区",state:"已确认"},{id:"FR-002",name:"状态筛选",desc:"用户可按客户状态筛选列表，支持单选状态条件。",accept:"选择状态后列表更新；清除条件后恢复完整列表。",page:"客户列表 · 筛选区",state:"待确认"},{id:"FR-003",name:"组合筛选与重置",desc:"关键词、状态和负责人条件可组合生效，并支持一次性重置。",accept:"多条件按 AND 关系过滤；重置后恢复默认查询。",page:"客户列表 · 筛选区",state:"待确认"}].map(unit=><div className="unit-card" key={unit.id}><button className="unit-card-head" onClick={()=>setExpandedUnit(expandedUnit===unit.id?"":unit.id)}><span className="unit-id">{unit.id}</span><strong>{unit.name}</strong><span className={confirmedUnits.includes(unit.id)?"unit-confirmed":"unit-pending"}>{confirmedUnits.includes(unit.id)?"已确认":"待确认"}</span><ChevronDown size={14}/></button>{expandedUnit===unit.id&&<div className="unit-card-body"><p>{unit.desc}</p><div><b>验收标准</b><span>{unit.accept}</span></div><div><b>原型映射</b><span>{unit.page}</span></div><div className="unit-actions"><button onClick={()=>setMessages([...messages,`请产品 Agent 检查 ${unit.id}「${unit.name}」的边界和异常规则。`])}>让 Agent 检查</button>{confirmedUnits.includes(unit.id)?<button onClick={()=>setConfirmedUnits(confirmedUnits.filter(x=>x!==unit.id))}>撤销确认</button>:<button className="confirm-link" onClick={()=>setConfirmedUnits([...confirmedUnits,unit.id])}><Check size={12}/> 确认需求单元</button>}</div></div>}</div>)}</div>
              : prdView==="gaps" ? <div className="prd-detail-view"><div className="prd-view-heading"><div><h2>需求缺口与待确认项</h2><p>区分阻塞项、待确认项和建议完善项，不用单一完整度分数代替判断。</p></div></div><div className="gap-item gap-block"><span>阻塞项</span><div><strong>无</strong><p>当前没有阻止 PRD 继续推进的关键缺失信息。</p></div></div><div className="gap-item gap-review"><span>待确认项</span><div><strong>客户状态是否允许多选？</strong><p>当前筛选规则按单选设计，需要确认是否支持同时选择多个状态。</p><button onClick={()=>setMessages([...messages,"请帮我分析客户状态筛选采用单选还是多选更合理，并列出影响。"])}>交给 Agent 分析</button></div></div><div className="gap-item gap-review"><span>待确认项</span><div><strong>默认排序规则</strong><p>未明确首次进入列表时的默认排序字段与方向。</p><button onClick={()=>setMessages([...messages,"请分析客户列表默认排序规则，并提出建议供我确认。"])}>交给 Agent 分析</button></div></div><div className="gap-item gap-suggest"><span>建议完善</span><div><strong>空结果与异常反馈</strong><p>建议补充网络异常、无匹配结果和权限不足时的反馈规则。</p></div></div></div>
              : <div className="prd-detail-view"><div className="prd-view-heading"><div><h2>PRD 版本记录</h2><p>确认后的版本作为基线，后续修改保留差异，不静默覆盖。</p></div><button className="outline-btn" onClick={()=>setMessages([...messages,"请产品 Agent 总结当前 PRD 相对上一版本的变化。"])}>分析版本差异</button></div>{[{v:"v0.3",name:"需求单元拆解与验收标准补充",time:"今天 14:32",status:"当前草稿"},{v:"v0.2",name:"补充组合筛选规则",time:"昨天 17:10",status:"已确认基线"},{v:"v0.1",name:"初始需求描述",time:"12 月 28 日 10:05",status:"历史版本"}].map((v,i)=><div className="version-row" key={v.v}><div className="version-dot">{i===0?<Clock3 size={13}/>:<Check size={13}/>}</div><div><strong>{v.v} · {v.name}</strong><p>{v.time} · {v.status}</p></div><button onClick={()=>setMessages([...messages,`请展示 PRD ${v.v} 与当前草稿的差异。`])}>查看差异</button></div>)}</div>}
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
        </div> : activeNav === "design" ? <div className="simple-page design-page">
          <div className="page-heading"><div><div className="eyebrow">PROJECT FOUNDATION <span>·</span> 02</div><h1>设计规范</h1><p>沉淀项目唯一的设计语言，让每个需求的 PRD 与原型遵循同一套规则。</p></div><button className="primary-btn" onClick={()=>setShowImport(true)}><Upload size={15}/> 导入设计资料</button></div>
          <div className="design-summary">
            <div className="design-summary-main"><div className="design-summary-icon"><Palette size={19}/></div><div><strong>客户管理系统 · 全局设计规范</strong><p>规范版本 v0.1 · 最近整理于今天 · 来源资料 {sources.length} 份</p></div><span className={`design-state state-${designStatus}`}><i/>{designStatus}</span></div>
            <div className="design-summary-progress"><div><span>规范确认进度</span><strong>{confirmedSpecs.length}/8 项已确认</strong></div><div className="progress-track"><i style={{width:`${confirmedSpecs.length/8*100}%`}}/></div></div>
          </div>
          <div className="design-layout">
            <aside className="design-nav">
              <div className="design-nav-title">规范目录</div>
              {[{id:"overview",label:"规范总览",icon:Layers3},{id:"tokens",label:"基础变量",icon:Palette},{id:"components",label:"组件规范",icon:GridIcon},{id:"interaction",label:"交互与动效",icon:MousePointer2},{id:"responsive",label:"响应式与适配",icon:Smartphone}].map(item=><button key={item.id} className={designTab===item.id?"design-nav-active":""} onClick={()=>setDesignTab(item.id as typeof designTab)}><item.icon size={15}/>{item.label}<ChevronRight size={13}/></button>)}
              <div className="design-nav-divider"/>
              <div className="design-nav-title">资料来源 <button onClick={()=>setShowImport(true)}><Plus size={13}/></button></div>
              {sources.map((source,i)=><div className="source-item" key={source}><FileText size={13}/><span>{source}</span><CheckCircle2 size={12}/></div>)}
              <button className="source-add" onClick={()=>setShowImport(true)}><Plus size={13}/> 添加资料</button>
            </aside>
            <section className="design-workspace">
              {designTab==="overview" ? <>
                <div className="design-section-head"><div><h2>规范提取与确认</h2><p>设计师 Agent 已从资料中提取候选规范。推断内容需经你确认后才会成为生成依据。</p></div><button className="outline-btn" onClick={()=>setDesignStatus("待整理")}><WandSparkles size={13}/> 重新分析</button></div>
                <div className="extraction-banner"><div className="extraction-avatar"><Sparkles size={16}/></div><div><strong>设计师 Agent · 分析摘要</strong><p>已识别品牌主色、字体层级、卡片圆角和基础间距。部分组件状态与动效规则缺少明确资料，已标记为建议项。</p></div><span>刚刚</span></div>
                <div className="spec-group-head"><div><h3>核心规范</h3><span>从资料提取 / Agent 推断</span></div><div className="spec-legend"><i/> 已确认 <i/> 待确认</div></div>
                <div className="spec-cards">
                  {[{id:"color-primary",name:"品牌主色",value:"#625EE8",desc:"主要操作、选中态与品牌强调色",type:"资料提取",color:"#625EE8"},{id:"radius-card",name:"卡片圆角",value:"12 px",desc:"内容卡片、弹窗和分组容器",type:"资料提取"},{id:"font-body",name:"正文文字",value:"14 px / 1.6",desc:"默认正文尺寸与行高建议",type:"Agent 推断"},{id:"space-base",name:"基础间距",value:"8 px",desc:"基于 8px 网格的间距体系",type:"Agent 推断"}].map(spec=><div className="spec-card" key={spec.id}><div className="spec-card-top"><div><strong>{spec.name}</strong><span className="spec-origin">{spec.type}</span></div><span className={confirmedSpecs.includes(spec.id)?"spec-confirmed":"spec-pending"}>{confirmedSpecs.includes(spec.id)?"已确认":"待确认"}</span></div><div className="spec-value">{spec.color&&<i style={{background:spec.color}}/>}{spec.value}</div><p>{spec.desc}</p><div className="spec-card-actions">{confirmedSpecs.includes(spec.id)?<button onClick={()=>setConfirmedSpecs(confirmedSpecs.filter(x=>x!==spec.id))}>撤销确认</button>:<button className="confirm-link" onClick={()=>setConfirmedSpecs([...confirmedSpecs,spec.id])}><Check size={12}/> 确认规范</button>}<button onClick={()=>setMessages([...messages,`请设计师 Agent 解释「${spec.name}」的来源、适用范围和建议值。`])}>询问 Agent</button></div></div>)}
                </div>
                <div className="design-section-head lower"><div><h3>待补充的规范</h3><p>以下内容暂时缺少依据，建议在生成高保真原型前补充。</p></div></div>
                <div className="missing-spec"><div><Clock3 size={15}/><span><strong>表单校验状态</strong><small>错误、成功、禁用状态的视觉反馈尚未定义</small></span></div><span>建议完善</span></div>
                <div className="missing-spec"><div><Clock3 size={15}/><span><strong>页面过渡动效</strong><small>弹窗、抽屉和页面切换的动效时长待确认</small></span></div><span>建议完善</span></div>
              </> : <><div className="design-section-head"><div><h2>{{tokens:"基础变量",components:"组件规范",interaction:"交互与动效",responsive:"响应式与适配"}[designTab]}</h2><p>查看、确认并通过 Agent 对话持续维护这类设计规则。</p></div><button className="outline-btn" onClick={()=>setMessages([...messages,`请设计师 Agent 帮我梳理并完善「${({tokens:"基础变量",components:"组件规范",interaction:"交互与动效",responsive:"响应式与适配"} as Record<string,string>)[designTab]}」规范。`])}><MessageSquare size={13}/> 让 Agent 完善</button></div><div className="category-placeholder"><div className="design-icon">{designTab==="tokens"?<Palette size={23}/>:designTab==="components"?<GridIcon size={23}/>:designTab==="interaction"?<MousePointer2 size={23}/>:<Smartphone size={23}/>}</div><h3>这部分规范正在等待整理</h3><p>设计师 Agent 可以从已导入资料中提取相关规则，也可以根据现有规范提出建议。<br/>所有推断内容都会明确标注，不会自动成为已确认规范。</p><button className="primary-btn" onClick={()=>setMessages([...messages,"请设计师 Agent 分析现有资料，整理当前分类下的候选规范。"])}><Sparkles size={14}/> 请求 Agent 分析</button></div></>}
            </section>
          </div>
          <div className="design-bottom-bar"><span><CheckCircle2 size={13}/> 已确认规范将作为后续所有需求原型的统一约束</span><button className="primary-btn" onClick={()=>{setDesignStatus(confirmedSpecs.length>=8?"已确认":"待确认");setMessages([...messages,"设计规范状态已更新。后续原型生成将优先遵循已确认的规范。"]);}}>保存规范状态 <ArrowRight size={13}/></button></div>
        </div> : <div className="simple-page"><div className="page-heading"><div><div className="eyebrow">PROJECT OVERVIEW <span>·</span> 00</div><h1>项目概览</h1><p>查看项目进度、Agent 工作状态和最近的交付成果。</p></div><button className="primary-btn" onClick={()=>setActiveNav("requirements")}><ArrowRight size={15}/> 进入需求管理</button></div><div className="overview-grid"><div className="overview-card"><span>需求总数</span><strong>{requirements.length}</strong><small>当前项目需求</small></div><div className="overview-card"><span>已完成</span><strong>{requirements.filter(r=>r.status==="已完成").length}</strong><small>已建立确认基线</small></div><div className="overview-card"><span>Agent 协作</span><strong>3</strong><small>产品 · 设计 · 原型</small></div></div><div className="overview-card wide"><h2>最近更新</h2>{requirements.slice(0,3).map(r=><button className="recent-row" key={r.id} onClick={()=>{setSelectedId(r.id);setActiveNav("requirements");}}><FileText size={16}/><span>{r.title}</span><small>{r.updated}</small><ChevronRight size={15}/></button>)}</div></div>}
      </main>
      {showImport && <div className="modal-backdrop" onClick={()=>setShowImport(false)}><div className="modal import-modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><span className="eyebrow">DESIGN SOURCES</span><h2>导入设计资料</h2></div><button className="icon-btn" onClick={()=>setShowImport(false)}><X size={18}/></button></div><div className="import-types"><button className={sourceType==="file"?"chosen":""} onClick={()=>setSourceType("file")}><FileUp size={15}/> 设计文件</button><button className={sourceType==="url"?"chosen":""} onClick={()=>setSourceType("url")}><Link2 size={15}/> 在线地址</button><button className={sourceType==="library"?"chosen":""} onClick={()=>setSourceType("library")}><Layers3 size={15}/> 组件库</button></div><label>{sourceType==="file"?"文件名称（演示）":sourceType==="url"?"设计资料 URL":"组件库名称或文档地址"}</label><input autoFocus value={sourceInput} onChange={e=>setSourceInput(e.target.value)} placeholder={sourceType==="file"?"例如：品牌设计规范.pdf":sourceType==="url"?"https://...":"例如：Ant Design / 内部组件库"}/><p>当前为交互原型：资料仅记录名称，不会实际上传或解析文件。后续接入设计师 Agent 后，将执行内容提取与规范识别。</p><div className="modal-actions"><button className="outline-btn" onClick={()=>setShowImport(false)}>取消</button><button className="primary-btn" disabled={!sourceInput.trim()} onClick={()=>{setSources([...sources,sourceInput.trim()]);setSourceInput("");setShowImport(false);setMessages([...messages,"已登记一份设计资料。真实文件解析与规范提取能力将在后续接入。"]);}}>添加资料 <ArrowRight size={13}/></button></div></div></div>}
      {showCreate && <div className="modal-backdrop" onClick={()=>setShowCreate(false)}><div className="modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><span className="eyebrow">NEW REQUIREMENT</span><h2>新建需求</h2></div><button className="icon-btn" onClick={()=>setShowCreate(false)}><X size={18}/></button></div><label>需求名称</label><input autoFocus value={newTitle} onChange={e=>setNewTitle(e.target.value)} onKeyDown={e=>e.key==="Enter"&&createRequirement()} placeholder="例如：客户跟进记录"/><p>创建后会自动建立独立的 PRD 与原型工作区。</p><div className="modal-actions"><button className="outline-btn" onClick={()=>setShowCreate(false)}>取消</button><button className="primary-btn" onClick={createRequirement} disabled={!newTitle.trim()}><Plus size={15}/> 创建需求</button></div></div></div>}
    </div>
  );
}
export default App;