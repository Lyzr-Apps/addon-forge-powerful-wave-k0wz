'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import type { AIAgentResponse } from '@/lib/aiAgent'
import { SiWorldofwarcraft } from 'react-icons/si'
import { FiSettings, FiDownload, FiClock, FiCheck, FiX, FiChevronDown, FiChevronRight, FiFolder, FiFile, FiCode, FiLayout, FiMap, FiShield, FiZap, FiDollarSign, FiActivity, FiTerminal, FiAlertTriangle, FiRefreshCw, FiKey, FiLink, FiServer, FiCpu } from 'react-icons/fi'
import { HiOutlineSparkles } from 'react-icons/hi2'

// ============================================
// TYPES
// ============================================

interface GeneratedFile {
  filename: string
  path: string
  content: string
  type: string
}

interface LogEntry {
  id: number
  timestamp: string
  status: 'processing' | 'success' | 'error'
  message: string
}

interface HistoryEntry {
  id: number
  addonName: string
  timestamp: string
  model: string
  cost: string
  status: 'success' | 'failed'
  files: GeneratedFile[]
}

interface ProviderConfig {
  apiKey: string
  endpoint: string
  status: string
  testing: boolean
  modelName?: string
}

interface CostInfo {
  cost_per_1k_input?: string
  cost_per_1k_output?: string
  recommended_budget?: string
  model_capabilities?: string
}

// ============================================
// CONSTANTS
// ============================================

const ADDON_COORDINATOR_ID = '699a512bc0717306350423d9'
const API_CONFIG_AGENT_ID = '699a512cc0717306350423db'

const WOW_APIS = ['UNIT_AURA', 'COMBAT_LOG', 'BAG_UPDATE', 'CHAT_MSG', 'QUEST_ACCEPTED', 'PLAYER_LEVEL_UP']

const WOW_CLASSES = ['Warrior', 'Paladin', 'Hunter', 'Rogue', 'Priest', 'Shaman', 'Mage', 'Warlock', 'Monk', 'Druid', 'Demon Hunter', 'Death Knight', 'Evoker']

const FRAME_TYPES = [
  { value: 'minimap', label: 'Minimap Icon' },
  { value: 'panel', label: 'Panel/Frame' },
  { value: 'tooltip', label: 'Tooltip' },
  { value: 'dialog', label: 'Dialog' },
]

const INTERFACE_VERSIONS = [
  { value: '110000', label: '110000 (Retail)' },
  { value: '11503', label: '11503 (Classic)' },
  { value: '40400', label: '40400 (Cata Classic)' },
]

const EXPANSIONS = [
  { value: 'retail', label: 'Retail (Dragonflight/TWW)' },
  { value: 'classic', label: 'Classic' },
  { value: 'cata', label: 'Cata Classic' },
  { value: 'wotlk', label: 'WotLK' },
]

// ============================================
// ERROR BOUNDARY
// ============================================

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ============================================
// HELPER: Markdown renderer
// ============================================

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">
        {part}
      </strong>
    ) : (
      part
    )
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return <h4 key={i} className="font-semibold text-sm mt-3 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## '))
          return <h3 key={i} className="font-semibold text-base mt-3 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# '))
          return <h2 key={i} className="font-bold text-lg mt-4 mb-2">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* '))
          return <li key={i} className="ml-4 list-disc text-sm">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line))
          return <li key={i} className="ml-4 list-decimal text-sm">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm">{formatInline(line)}</p>
      })}
    </div>
  )
}

// ============================================
// HELPER: Spinner
// ============================================

function Spinner({ size = 16 }: { size?: number }) {
  return (
    <svg className="animate-spin" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <path d="M12 2a10 10 0 0 1 10 10" />
    </svg>
  )
}

// ============================================
// HELPER: Toggle Switch
// ============================================

function ToggleSwitch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <label className="flex items-center gap-2 cursor-pointer select-none">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${checked ? 'bg-[hsl(265,89%,72%)]' : 'bg-[hsl(232,16%,32%)]'}`}
      >
        <span className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${checked ? 'translate-x-[18px]' : 'translate-x-[3px]'}`} />
      </button>
      {label && <span className="text-sm text-[hsl(228,10%,62%)]">{label}</span>}
    </label>
  )
}

// ============================================
// SIDEBAR COMPONENT
// ============================================

function AppSidebar({
  activeTab,
  setActiveTab,
}: {
  activeTab: string
  setActiveTab: (tab: 'main' | 'settings' | 'history') => void
}) {
  const navItems = [
    { id: 'main' as const, label: 'Main', icon: FiCode },
    { id: 'settings' as const, label: 'Settings', icon: FiSettings },
    { id: 'history' as const, label: 'History', icon: FiClock },
  ]

  return (
    <aside className="w-[220px] min-h-screen bg-[hsl(231,18%,12%)] border-r border-[hsl(232,16%,22%)] flex flex-col shrink-0">
      <div className="p-5 flex items-center gap-3">
        <div className="w-9 h-9 rounded-[0.875rem] bg-[hsl(265,89%,72%)] flex items-center justify-center shadow-[0_0_15px_rgba(169,112,255,0.3)]">
          <SiWorldofwarcraft className="text-white" size={20} />
        </div>
        <div>
          <h1 className="text-sm font-bold text-foreground leading-tight">WoW Addon</h1>
          <p className="text-xs text-[hsl(265,89%,72%)]">Forge</p>
        </div>
      </div>

      <nav className="flex-1 px-3 py-2 space-y-1">
        {navItems.map((item) => {
          const isActive = activeTab === item.id
          const Icon = item.icon
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${isActive ? 'bg-[hsl(265,89%,72%,0.15)] text-[hsl(265,89%,72%)] shadow-[0_0_10px_rgba(169,112,255,0.1)]' : 'text-[hsl(228,10%,62%)] hover:text-foreground hover:bg-[hsl(232,16%,20%)]'}`}
            >
              <Icon size={18} />
              {item.label}
            </button>
          )
        })}
      </nav>

      <div className="p-4 border-t border-[hsl(232,16%,22%)]">
        <div className="flex items-center gap-2 text-xs text-[hsl(228,10%,62%)]">
          <FiActivity size={12} />
          <span>2 Agents Active</span>
        </div>
      </div>
    </aside>
  )
}

// ============================================
// COLLAPSIBLE SECTION
// ============================================

function CollapsibleSection({
  title,
  icon,
  expanded,
  onToggle,
  children,
}: {
  title: string
  icon: React.ReactNode
  expanded: boolean
  onToggle: () => void
  children: React.ReactNode
}) {
  return (
    <div className="bg-[hsl(232,16%,18%)] rounded-[0.875rem] border border-[hsl(232,16%,28%)] overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-[hsl(232,16%,22%)] transition-colors"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          {icon}
          {title}
        </div>
        {expanded ? <FiChevronDown size={16} className="text-[hsl(228,10%,62%)]" /> : <FiChevronRight size={16} className="text-[hsl(228,10%,62%)]" />}
      </button>
      {expanded && <div className="px-4 pb-4 space-y-3 border-t border-[hsl(232,16%,28%)]">{children}</div>}
    </div>
  )
}

// ============================================
// INPUT COMPONENTS
// ============================================

function InputField({ label, value, onChange, type = 'text', placeholder, required, disabled }: {
  label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string; required?: boolean; disabled?: boolean
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium text-[hsl(228,10%,62%)] uppercase tracking-wide">
        {label}{required && <span className="text-[hsl(0,100%,62%)] ml-1">*</span>}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        className="w-full bg-[hsl(232,16%,32%)] border border-[hsl(232,16%,28%)] rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-[hsl(228,10%,42%)] focus:outline-none focus:ring-2 focus:ring-[hsl(265,89%,72%)] focus:border-transparent transition-all disabled:opacity-50"
      />
    </div>
  )
}

function TextareaField({ label, value, onChange, placeholder, rows = 4 }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; rows?: number
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium text-[hsl(228,10%,62%)] uppercase tracking-wide">{label}</label>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={rows}
        className="w-full bg-[hsl(232,16%,32%)] border border-[hsl(232,16%,28%)] rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-[hsl(228,10%,42%)] focus:outline-none focus:ring-2 focus:ring-[hsl(265,89%,72%)] focus:border-transparent transition-all resize-none"
      />
    </div>
  )
}

function SelectField({ label, value, onChange, options }: {
  label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium text-[hsl(228,10%,62%)] uppercase tracking-wide">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-[hsl(232,16%,32%)] border border-[hsl(232,16%,28%)] rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-[hsl(265,89%,72%)] focus:border-transparent transition-all appearance-none cursor-pointer"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    </div>
  )
}

function CheckboxField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 cursor-pointer select-none">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-4 h-4 rounded border-[hsl(232,16%,28%)] bg-[hsl(232,16%,32%)] text-[hsl(265,89%,72%)] focus:ring-[hsl(265,89%,72%)] cursor-pointer"
      />
      <span className="text-sm text-foreground">{label}</span>
    </label>
  )
}

function RadioGroup({ label, value, onChange, options }: {
  label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium text-[hsl(228,10%,62%)] uppercase tracking-wide">{label}</label>
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all border ${value === opt.value ? 'bg-[hsl(265,89%,72%,0.2)] border-[hsl(265,89%,72%)] text-[hsl(265,89%,72%)]' : 'bg-[hsl(232,16%,24%)] border-[hsl(232,16%,28%)] text-[hsl(228,10%,62%)] hover:border-[hsl(228,10%,42%)]'}`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  )
}

// ============================================
// BUDGET BAR
// ============================================

function BudgetBar({ spent, cap }: { spent: number; cap: number }) {
  const pct = cap > 0 ? Math.min((spent / cap) * 100, 100) : 0
  const barColor = pct < 50 ? 'bg-[hsl(135,94%,60%)]' : pct < 80 ? 'bg-[hsl(31,100%,65%)]' : 'bg-[hsl(0,100%,62%)]'
  return (
    <div className="flex items-center gap-2">
      <FiDollarSign size={14} className="text-[hsl(228,10%,62%)]" />
      <div className="flex-1 h-2 bg-[hsl(232,16%,28%)] rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-500 ${barColor}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-[hsl(228,10%,62%)] whitespace-nowrap">${spent.toFixed(2)} / ${cap}</span>
    </div>
  )
}

// ============================================
// GENERATION LOG
// ============================================

function GenerationLog({ entries, isGenerating }: { entries: LogEntry[]; isGenerating: boolean }) {
  const logEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [entries.length])

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-[hsl(232,16%,28%)]">
        <FiTerminal size={16} className="text-[hsl(265,89%,72%)]" />
        <h3 className="text-sm font-semibold text-foreground">Generation Log</h3>
        {isGenerating && <Spinner size={14} />}
      </div>
      <div className="flex-1 overflow-y-auto p-4 terminal-log bg-[hsl(231,18%,10%)]">
        {entries.length === 0 ? (
          <div className="flex items-center justify-center h-full">
            <p className="text-xs text-[hsl(228,10%,42%)]">Waiting for generation...</p>
          </div>
        ) : (
          <div className="space-y-1">
            {entries.map((entry) => (
              <div key={entry.id} className="flex items-start gap-2">
                <span className="text-[hsl(228,10%,42%)] text-xs shrink-0 mt-px">{entry.timestamp}</span>
                <span className="shrink-0 mt-px">
                  {entry.status === 'processing' && <Spinner size={12} />}
                  {entry.status === 'success' && <FiCheck size={12} className="text-[hsl(135,94%,60%)]" />}
                  {entry.status === 'error' && <FiX size={12} className="text-[hsl(0,100%,62%)]" />}
                </span>
                <span className={`text-xs ${entry.status === 'error' ? 'text-[hsl(0,100%,62%)]' : entry.status === 'success' ? 'text-[hsl(135,94%,60%)]' : 'text-foreground'}`}>
                  {entry.message}
                </span>
              </div>
            ))}
            <div ref={logEndRef} />
          </div>
        )}
      </div>
    </div>
  )
}

// ============================================
// DOWNLOAD CARD
// ============================================

function DownloadCard({ result, files }: { result: Record<string, any> | null; files: GeneratedFile[] }) {
  if (!result || files.length === 0) return null

  const handleDownload = () => {
    let content = ''
    const displayName = result?.addon_name || 'WoWAddon'
    content += `WoW Addon: ${displayName}\n`
    content += `Generated: ${new Date().toLocaleString()}\n`
    content += `Total Files: ${files.length}\n`
    content += `${'='.repeat(60)}\n\n`

    files.forEach((file) => {
      content += `${'='.repeat(60)}\n`
      content += `FILE: ${file.path || ''}${file.path ? '/' : ''}${file.filename}\n`
      content += `TYPE: ${file.type || 'lua'}\n`
      content += `${'='.repeat(60)}\n`
      content += `${file.content || '-- empty file'}\n\n`
    })

    const blob = new Blob([content], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${displayName.replace(/\s+/g, '_')}_addon_files.txt`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="bg-[hsl(232,16%,18%)] rounded-[0.875rem] border border-[hsl(135,94%,60%,0.3)] p-4 space-y-3 shadow-[0_0_15px_rgba(80,250,123,0.1)]">
      <div className="flex items-center gap-2">
        <FiCheck size={18} className="text-[hsl(135,94%,60%)]" />
        <h4 className="text-sm font-semibold text-foreground">Generation Complete</h4>
      </div>
      <div className="space-y-1">
        <div className="flex justify-between text-xs">
          <span className="text-[hsl(228,10%,62%)]">Addon Name</span>
          <span className="text-foreground font-medium">{result?.addon_name ?? 'Unknown'}</span>
        </div>
        <div className="flex justify-between text-xs">
          <span className="text-[hsl(228,10%,62%)]">Files Generated</span>
          <span className="text-foreground font-medium">{result?.total_files ?? files.length}</span>
        </div>
        <div className="flex justify-between text-xs">
          <span className="text-[hsl(228,10%,62%)]">Estimated Cost</span>
          <span className="text-foreground font-medium">{result?.estimated_cost ?? '$0.00'}</span>
        </div>
        <div className="flex justify-between text-xs">
          <span className="text-[hsl(228,10%,62%)]">Status</span>
          <span className="text-[hsl(135,94%,60%)] font-medium">{result?.status ?? 'complete'}</span>
        </div>
      </div>
      <button
        onClick={handleDownload}
        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[hsl(265,89%,72%)] hover:bg-[hsl(265,89%,65%)] text-white rounded-lg text-sm font-semibold transition-all shadow-[0_0_15px_rgba(169,112,255,0.2)]"
      >
        <FiDownload size={16} />
        Download Addon Files
      </button>
    </div>
  )
}

// ============================================
// FILE TREE VIEW
// ============================================

function FileTreeView({ files }: { files: GeneratedFile[] }) {
  const [expandedFile, setExpandedFile] = useState<number | null>(null)
  if (files.length === 0) return null

  return (
    <div className="bg-[hsl(232,16%,18%)] rounded-[0.875rem] border border-[hsl(232,16%,28%)] overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-[hsl(232,16%,28%)]">
        <FiFolder size={16} className="text-[hsl(31,100%,65%)]" />
        <h4 className="text-sm font-semibold text-foreground">Generated Files</h4>
        <span className="ml-auto text-xs text-[hsl(228,10%,62%)]">{files.length} files</span>
      </div>
      <div className="max-h-[300px] overflow-y-auto">
        {files.map((file, idx) => (
          <div key={idx} className="border-b border-[hsl(232,16%,28%)] last:border-b-0">
            <button
              type="button"
              onClick={() => setExpandedFile(expandedFile === idx ? null : idx)}
              className="w-full flex items-center gap-2 px-4 py-2 hover:bg-[hsl(232,16%,22%)] transition-colors text-left"
            >
              {expandedFile === idx ? <FiChevronDown size={14} className="text-[hsl(228,10%,62%)]" /> : <FiChevronRight size={14} className="text-[hsl(228,10%,62%)]" />}
              <FiFile size={14} className="text-[hsl(191,97%,70%)]" />
              <span className="text-xs text-foreground font-medium flex-1 truncate">{file.path ? `${file.path}/` : ''}{file.filename}</span>
              <span className="text-xs text-[hsl(228,10%,42%)] uppercase">{file.type || 'lua'}</span>
            </button>
            {expandedFile === idx && (
              <div className="px-4 pb-3">
                <pre className="bg-[hsl(231,18%,10%)] rounded-lg p-3 text-xs text-[hsl(135,94%,60%)] overflow-x-auto max-h-[200px] overflow-y-auto terminal-log">
                  {file.content || '-- empty file'}
                </pre>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

// ============================================
// MAIN SCREEN
// ============================================

function MainScreen({
  addonName, setAddonName,
  addonDescription, setAddonDescription,
  frameType, setFrameType,
  slashCommand, setSlashCommand,
  minimapButton, setMinimapButton,
  movableFrames, setMovableFrames,
  resizable, setResizable,
  apiRequirements, setApiRequirements,
  interfaceVersion, setInterfaceVersion,
  author, setAuthor,
  dependencies, setDependencies,
  savedVariables, setSavedVariables,
  expansion, setExpansion,
  faction, setFaction,
  wowClass, setWowClass,
  levelFrom, setLevelFrom,
  levelTo, setLevelTo,
  optimization, setOptimization,
  expandedSections, setExpandedSections,
  isGenerating,
  logEntries,
  generatedFiles,
  generationResult,
  handleGenerate,
  activeProvider,
  totalSpent,
  budgetCap,
  sampleData,
}: {
  addonName: string; setAddonName: (v: string) => void
  addonDescription: string; setAddonDescription: (v: string) => void
  frameType: string; setFrameType: (v: string) => void
  slashCommand: boolean; setSlashCommand: (v: boolean) => void
  minimapButton: boolean; setMinimapButton: (v: boolean) => void
  movableFrames: boolean; setMovableFrames: (v: boolean) => void
  resizable: boolean; setResizable: (v: boolean) => void
  apiRequirements: string; setApiRequirements: (v: string) => void
  interfaceVersion: string; setInterfaceVersion: (v: string) => void
  author: string; setAuthor: (v: string) => void
  dependencies: string; setDependencies: (v: string) => void
  savedVariables: boolean; setSavedVariables: (v: boolean) => void
  expansion: string; setExpansion: (v: string) => void
  faction: string; setFaction: (v: string) => void
  wowClass: string; setWowClass: (v: string) => void
  levelFrom: number; setLevelFrom: (v: number) => void
  levelTo: number; setLevelTo: (v: number) => void
  optimization: string; setOptimization: (v: string) => void
  expandedSections: Record<string, boolean>; setExpandedSections: (v: Record<string, boolean>) => void
  isGenerating: boolean
  logEntries: LogEntry[]
  generatedFiles: GeneratedFile[]
  generationResult: Record<string, any> | null
  handleGenerate: () => void
  activeProvider: string
  totalSpent: number
  budgetCap: number
  sampleData: boolean
}) {
  const toggleSection = (key: string) => {
    setExpandedSections({ ...expandedSections, [key]: !expandedSections[key] })
  }

  const addApiChip = (api: string) => {
    if (!apiRequirements.includes(api)) {
      setApiRequirements(apiRequirements ? `${apiRequirements}\n${api}` : api)
    }
  }

  const providerLabel = activeProvider === 'claude' ? 'Claude' : activeProvider === 'kimi' ? 'Kimi' : 'Custom'

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Header */}
      <header className="flex items-center justify-between px-6 py-3 border-b border-[hsl(232,16%,28%)] bg-[hsl(232,16%,18%)] shrink-0">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-bold text-foreground">WoW Addon Forge</h2>
          <span className="px-2.5 py-0.5 bg-[hsl(265,89%,72%,0.15)] text-[hsl(265,89%,72%)] text-xs font-semibold rounded-full border border-[hsl(265,89%,72%,0.3)]">
            {providerLabel}
          </span>
        </div>
        <div className="w-48">
          <BudgetBar spent={sampleData ? 3.47 : totalSpent} cap={budgetCap} />
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 flex min-h-0">
        {/* Left: Form Panel */}
        <div className="w-[60%] overflow-y-auto p-6 space-y-4">
          {/* Addon Identity */}
          <CollapsibleSection
            title="Addon Identity"
            icon={<FiShield size={16} className="text-[hsl(265,89%,72%)]" />}
            expanded={expandedSections.identity ?? true}
            onToggle={() => toggleSection('identity')}
          >
            <div className="pt-3 space-y-3">
              <InputField label="Addon Name" value={addonName} onChange={setAddonName} placeholder="e.g., DungeonTracker" required />
              <TextareaField label="Description" value={addonDescription} onChange={setAddonDescription} placeholder="Describe what your addon does..." rows={3} />
            </div>
          </CollapsibleSection>

          {/* UI Layout */}
          <CollapsibleSection
            title="UI Layout"
            icon={<FiLayout size={16} className="text-[hsl(191,97%,70%)]" />}
            expanded={expandedSections.ui ?? false}
            onToggle={() => toggleSection('ui')}
          >
            <div className="pt-3 space-y-3">
              <SelectField label="Frame Type" value={frameType} onChange={setFrameType} options={FRAME_TYPES} />
              <div className="grid grid-cols-2 gap-3">
                <CheckboxField label="Slash command" checked={slashCommand} onChange={setSlashCommand} />
                <CheckboxField label="Minimap button" checked={minimapButton} onChange={setMinimapButton} />
                <CheckboxField label="Movable frames" checked={movableFrames} onChange={setMovableFrames} />
                <CheckboxField label="Resizable" checked={resizable} onChange={setResizable} />
              </div>
            </div>
          </CollapsibleSection>

          {/* Behavior/API */}
          <CollapsibleSection
            title="Behavior / API"
            icon={<FiZap size={16} className="text-[hsl(31,100%,65%)]" />}
            expanded={expandedSections.behavior ?? false}
            onToggle={() => toggleSection('behavior')}
          >
            <div className="pt-3 space-y-3">
              <TextareaField label="API Requirements & Logic" value={apiRequirements} onChange={setApiRequirements} placeholder="Describe the WoW API events and logic your addon needs..." rows={5} />
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[hsl(228,10%,62%)] uppercase tracking-wide">Quick Add APIs</label>
                <div className="flex flex-wrap gap-2">
                  {WOW_APIS.map((api) => (
                    <button
                      key={api}
                      type="button"
                      onClick={() => addApiChip(api)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-all ${apiRequirements.includes(api) ? 'bg-[hsl(265,89%,72%,0.2)] border-[hsl(265,89%,72%)] text-[hsl(265,89%,72%)]' : 'bg-[hsl(232,16%,24%)] border-[hsl(232,16%,28%)] text-[hsl(228,10%,62%)] hover:border-[hsl(228,10%,42%)] hover:text-foreground'}`}
                    >
                      {api}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </CollapsibleSection>

          {/* TOC Options */}
          <CollapsibleSection
            title="TOC Options"
            icon={<FiFile size={16} className="text-[hsl(326,100%,68%)]" />}
            expanded={expandedSections.toc ?? false}
            onToggle={() => toggleSection('toc')}
          >
            <div className="pt-3 space-y-3">
              <SelectField label="Interface Version" value={interfaceVersion} onChange={setInterfaceVersion} options={INTERFACE_VERSIONS} />
              <InputField label="Author" value={author} onChange={setAuthor} placeholder="Your name or handle" />
              <InputField label="Dependencies" value={dependencies} onChange={setDependencies} placeholder="Ace3, LibStub, CallbackHandler-1.0" />
              <ToggleSwitch checked={savedVariables} onChange={setSavedVariables} label="SavedVariables" />
            </div>
          </CollapsibleSection>

          {/* Leveling Guide */}
          <CollapsibleSection
            title="Leveling Guide"
            icon={<FiMap size={16} className="text-[hsl(135,94%,60%)]" />}
            expanded={expandedSections.leveling ?? false}
            onToggle={() => toggleSection('leveling')}
          >
            <div className="pt-3 space-y-3">
              <SelectField label="Expansion" value={expansion} onChange={setExpansion} options={EXPANSIONS} />
              <RadioGroup label="Faction" value={faction} onChange={setFaction} options={[{ value: 'alliance', label: 'Alliance' }, { value: 'horde', label: 'Horde' }]} />
              <SelectField label="Class" value={wowClass} onChange={setWowClass} options={WOW_CLASSES.map(c => ({ value: c.toLowerCase().replace(/\s/g, '-'), label: c }))} />
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[hsl(228,10%,62%)] uppercase tracking-wide">Level From</label>
                  <input
                    type="number"
                    value={levelFrom}
                    onChange={(e) => setLevelFrom(parseInt(e.target.value) || 1)}
                    min={1}
                    max={80}
                    className="w-full bg-[hsl(232,16%,32%)] border border-[hsl(232,16%,28%)] rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-[hsl(265,89%,72%)] focus:border-transparent"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[hsl(228,10%,62%)] uppercase tracking-wide">Level To</label>
                  <input
                    type="number"
                    value={levelTo}
                    onChange={(e) => setLevelTo(parseInt(e.target.value) || 70)}
                    min={1}
                    max={80}
                    className="w-full bg-[hsl(232,16%,32%)] border border-[hsl(232,16%,28%)] rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-[hsl(265,89%,72%)] focus:border-transparent"
                  />
                </div>
              </div>
              <RadioGroup label="Optimization" value={optimization} onChange={setOptimization} options={[{ value: 'speed', label: 'Speed' }, { value: 'completionist', label: 'Completionist' }, { value: 'casual', label: 'Casual' }]} />
            </div>
          </CollapsibleSection>

          {/* Generate Button */}
          <button
            type="button"
            onClick={handleGenerate}
            disabled={!addonName.trim() || isGenerating}
            className={`w-full flex items-center justify-center gap-2 px-6 py-3.5 rounded-[0.875rem] text-sm font-bold transition-all ${!addonName.trim() || isGenerating ? 'bg-[hsl(232,16%,28%)] text-[hsl(228,10%,42%)] cursor-not-allowed' : 'bg-[hsl(265,89%,72%)] hover:bg-[hsl(265,89%,65%)] text-white shadow-[0_0_20px_rgba(169,112,255,0.3)] hover:shadow-[0_0_30px_rgba(169,112,255,0.5)]'} ${isGenerating ? 'generating-pulse' : ''}`}
          >
            {isGenerating ? (
              <>
                <Spinner size={18} />
                Generating Addon...
              </>
            ) : (
              <>
                <FiZap size={18} />
                Generate Addon
              </>
            )}
          </button>
        </div>

        {/* Right: Progress/Output Panel */}
        <div className="w-[40%] border-l border-[hsl(232,16%,28%)] flex flex-col min-h-0">
          <div className="flex-1 min-h-0">
            <GenerationLog entries={logEntries} isGenerating={isGenerating} />
          </div>
          {(generationResult || generatedFiles.length > 0) && (
            <div className="p-4 space-y-4 border-t border-[hsl(232,16%,28%)] overflow-y-auto max-h-[50%]">
              <DownloadCard result={generationResult} files={generatedFiles} />
              <FileTreeView files={generatedFiles} />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ============================================
// SETTINGS SCREEN
// ============================================

function SettingsScreen({
  providers, setProviders,
  activeProvider, setActiveProvider,
  budgetCap, setBudgetCap,
  totalSpent, setTotalSpent,
  costInfo, setCostInfo,
}: {
  providers: Record<string, ProviderConfig>
  setProviders: (v: Record<string, ProviderConfig>) => void
  activeProvider: string; setActiveProvider: (v: string) => void
  budgetCap: number; setBudgetCap: (v: number) => void
  totalSpent: number; setTotalSpent: (v: number) => void
  costInfo: CostInfo | null; setCostInfo: (v: CostInfo | null) => void
}) {
  const [showKeys, setShowKeys] = useState<Record<string, boolean>>({})
  const [testMessages, setTestMessages] = useState<Record<string, { type: string; text: string }>>({})

  const toggleKeyVisibility = (key: string) => {
    setShowKeys(prev => ({ ...prev, [key]: !prev[key] }))
  }

  const updateProvider = (key: string, field: string, value: string) => {
    setProviders({
      ...providers,
      [key]: { ...providers[key], [field]: value }
    })
  }

  const testConnection = async (providerKey: string) => {
    const provider = providers[providerKey]
    if (!provider) return

    setProviders({
      ...providers,
      [providerKey]: { ...provider, testing: true }
    })
    setTestMessages(prev => ({ ...prev, [providerKey]: { type: 'info', text: 'Testing connection...' } }))

    try {
      const providerLabel = providerKey === 'claude' ? 'Claude (Anthropic)' : providerKey === 'kimi' ? 'Kimi (Moonshot)' : 'Custom LLM'
      const result = await callAIAgent(
        `Test connection for provider: ${providerLabel}, API Key: ${provider.apiKey ? 'provided' : 'not provided'}, Endpoint: ${provider.endpoint}${provider.modelName ? `, Model: ${provider.modelName}` : ''}`,
        API_CONFIG_AGENT_ID
      )

      if (result.success) {
        const data = result?.response?.result
        const status = String(data?.status ?? 'unknown')
        const isConnected = status.toLowerCase().includes('success') || status.toLowerCase().includes('connected') || status.toLowerCase().includes('ok')

        setProviders({
          ...providers,
          [providerKey]: { ...provider, status: isConnected ? 'connected' : 'error', testing: false }
        })

        if (data?.cost_per_1k_input || data?.cost_per_1k_output) {
          setCostInfo({
            cost_per_1k_input: data?.cost_per_1k_input,
            cost_per_1k_output: data?.cost_per_1k_output,
            recommended_budget: data?.recommended_budget,
            model_capabilities: data?.model_capabilities,
          })
        }

        const msg = data?.message ?? (isConnected ? 'Connection successful' : 'Connection failed')
        const details = data?.error_details ? `\n${data.error_details}` : ''
        const fixes = data?.fix_suggestions ? `\nSuggestion: ${data.fix_suggestions}` : ''
        setTestMessages(prev => ({
          ...prev,
          [providerKey]: {
            type: isConnected ? 'success' : 'error',
            text: `${msg}${details}${fixes}`
          }
        }))
      } else {
        setProviders({
          ...providers,
          [providerKey]: { ...provider, status: 'error', testing: false }
        })
        setTestMessages(prev => ({
          ...prev,
          [providerKey]: { type: 'error', text: result?.error ?? 'Connection test failed' }
        }))
      }
    } catch (err: any) {
      setProviders({
        ...providers,
        [providerKey]: { ...provider, status: 'error', testing: false }
      })
      setTestMessages(prev => ({
        ...prev,
        [providerKey]: { type: 'error', text: err?.message ?? 'Network error' }
      }))
    }
  }

  const providerCards = [
    { key: 'claude', label: 'Claude (Anthropic)', icon: FiCpu, color: 'hsl(265,89%,72%)' },
    { key: 'kimi', label: 'Kimi (Moonshot)', icon: FiServer, color: 'hsl(191,97%,70%)' },
    { key: 'custom', label: 'Custom LLM', icon: FiLink, color: 'hsl(31,100%,65%)' },
  ]

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <header className="flex items-center px-6 py-3 border-b border-[hsl(232,16%,28%)] bg-[hsl(232,16%,18%)] shrink-0">
        <h2 className="text-lg font-bold text-foreground">Settings</h2>
      </header>
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-2xl mx-auto space-y-6">
          {/* Model Selection */}
          <div className="bg-[hsl(232,16%,18%)] rounded-[0.875rem] border border-[hsl(232,16%,28%)] p-4">
            <h3 className="text-sm font-semibold text-foreground mb-3">Active Provider</h3>
            <div className="flex gap-2">
              {providerCards.map((p) => {
                const isActive = activeProvider === p.key
                const providerStatus = providers[p.key]?.status
                const isDisabled = providerStatus !== 'connected' && p.key !== activeProvider
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setActiveProvider(p.key)}
                    disabled={isDisabled}
                    className={`flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold transition-all border ${isActive ? 'bg-[hsl(265,89%,72%,0.15)] border-[hsl(265,89%,72%)] text-[hsl(265,89%,72%)]' : isDisabled ? 'bg-[hsl(232,16%,22%)] border-[hsl(232,16%,28%)] text-[hsl(228,10%,42%)] cursor-not-allowed' : 'bg-[hsl(232,16%,24%)] border-[hsl(232,16%,28%)] text-[hsl(228,10%,62%)] hover:border-[hsl(228,10%,42%)]'}`}
                  >
                    <p.icon size={14} />
                    {p.label.split(' ')[0]}
                    {providerStatus === 'connected' && <FiCheck size={12} className="text-[hsl(135,94%,60%)]" />}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Provider Cards */}
          {providerCards.map((p) => {
            const provider = providers[p.key]
            if (!provider) return null
            const msg = testMessages[p.key]
            return (
              <div key={p.key} className="bg-[hsl(232,16%,18%)] rounded-[0.875rem] border border-[hsl(232,16%,28%)] shadow-[0_8px_32px_rgba(0,0,0,0.4)] overflow-hidden">
                <div className="flex items-center justify-between px-5 py-3 border-b border-[hsl(232,16%,28%)]">
                  <div className="flex items-center gap-2">
                    <p.icon size={18} style={{ color: p.color }} />
                    <h3 className="text-sm font-semibold text-foreground">{p.label}</h3>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${provider.status === 'connected' ? 'bg-[hsl(135,94%,60%,0.15)] text-[hsl(135,94%,60%)]' : provider.status === 'error' ? 'bg-[hsl(0,100%,62%,0.15)] text-[hsl(0,100%,62%)]' : 'bg-[hsl(232,16%,28%)] text-[hsl(228,10%,62%)]'}`}>
                    {provider.status === 'connected' ? 'Connected' : provider.status === 'error' ? 'Error' : 'Untested'}
                  </span>
                </div>
                <div className="p-5 space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[hsl(228,10%,62%)] uppercase tracking-wide flex items-center gap-1">
                      <FiKey size={12} /> API Key
                    </label>
                    <div className="relative">
                      <input
                        type={showKeys[p.key] ? 'text' : 'password'}
                        value={provider.apiKey}
                        onChange={(e) => updateProvider(p.key, 'apiKey', e.target.value)}
                        placeholder="Enter API key..."
                        className="w-full bg-[hsl(232,16%,32%)] border border-[hsl(232,16%,28%)] rounded-lg px-3 py-2 pr-16 text-sm text-foreground placeholder:text-[hsl(228,10%,42%)] focus:outline-none focus:ring-2 focus:ring-[hsl(265,89%,72%)] focus:border-transparent"
                      />
                      <button
                        type="button"
                        onClick={() => toggleKeyVisibility(p.key)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-[hsl(228,10%,62%)] hover:text-foreground px-2 py-1 rounded"
                      >
                        {showKeys[p.key] ? 'Hide' : 'Show'}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[hsl(228,10%,62%)] uppercase tracking-wide flex items-center gap-1">
                      <FiLink size={12} /> Endpoint URL
                    </label>
                    <input
                      type="text"
                      value={provider.endpoint}
                      onChange={(e) => updateProvider(p.key, 'endpoint', e.target.value)}
                      placeholder="https://..."
                      className="w-full bg-[hsl(232,16%,32%)] border border-[hsl(232,16%,28%)] rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-[hsl(228,10%,42%)] focus:outline-none focus:ring-2 focus:ring-[hsl(265,89%,72%)] focus:border-transparent"
                    />
                  </div>
                  {p.key === 'custom' && (
                    <InputField label="Model Name" value={provider.modelName || ''} onChange={(v) => updateProvider(p.key, 'modelName', v)} placeholder="e.g., gpt-4, llama-3" />
                  )}

                  {msg && (
                    <div className={`p-3 rounded-lg text-xs whitespace-pre-wrap ${msg.type === 'success' ? 'bg-[hsl(135,94%,60%,0.1)] text-[hsl(135,94%,60%)]' : msg.type === 'error' ? 'bg-[hsl(0,100%,62%,0.1)] text-[hsl(0,100%,62%)]' : 'bg-[hsl(232,16%,24%)] text-[hsl(228,10%,62%)]'}`}>
                      {msg.text}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => testConnection(p.key)}
                    disabled={provider.testing}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-[hsl(232,16%,24%)] hover:bg-[hsl(232,16%,28%)] text-foreground border border-[hsl(232,16%,28%)] rounded-lg text-sm font-medium transition-all disabled:opacity-50"
                  >
                    {provider.testing ? (
                      <>
                        <Spinner size={14} />
                        Testing...
                      </>
                    ) : (
                      <>
                        <FiRefreshCw size={14} />
                        Test Connection
                      </>
                    )}
                  </button>
                </div>
              </div>
            )
          })}

          {/* Budget Control */}
          <div className="bg-[hsl(232,16%,18%)] rounded-[0.875rem] border border-[hsl(232,16%,28%)] shadow-[0_8px_32px_rgba(0,0,0,0.4)] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <FiDollarSign size={18} className="text-[hsl(31,100%,65%)]" />
              <h3 className="text-sm font-semibold text-foreground">Budget Control</h3>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[hsl(228,10%,62%)] uppercase tracking-wide">Budget Cap ($)</label>
                <input
                  type="number"
                  value={budgetCap}
                  onChange={(e) => setBudgetCap(parseFloat(e.target.value) || 10)}
                  min={1}
                  className="w-full bg-[hsl(232,16%,32%)] border border-[hsl(232,16%,28%)] rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-[hsl(265,89%,72%)] focus:border-transparent"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[hsl(228,10%,62%)] uppercase tracking-wide">Spent</label>
                <div className="flex items-center gap-2 h-[38px]">
                  <span className="text-lg font-bold text-foreground">${totalSpent.toFixed(2)}</span>
                </div>
              </div>
            </div>
            {costInfo && (
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[hsl(232,16%,28%)]">
                {costInfo.cost_per_1k_input && (
                  <div className="text-xs">
                    <span className="text-[hsl(228,10%,62%)]">Input cost/1k: </span>
                    <span className="text-foreground font-medium">{costInfo.cost_per_1k_input}</span>
                  </div>
                )}
                {costInfo.cost_per_1k_output && (
                  <div className="text-xs">
                    <span className="text-[hsl(228,10%,62%)]">Output cost/1k: </span>
                    <span className="text-foreground font-medium">{costInfo.cost_per_1k_output}</span>
                  </div>
                )}
                {costInfo.recommended_budget && (
                  <div className="text-xs col-span-2">
                    <span className="text-[hsl(228,10%,62%)]">Recommended: </span>
                    <span className="text-foreground font-medium">{costInfo.recommended_budget}</span>
                  </div>
                )}
                {costInfo.model_capabilities && (
                  <div className="text-xs col-span-2">
                    <span className="text-[hsl(228,10%,62%)]">Capabilities: </span>
                    <span className="text-foreground">{costInfo.model_capabilities}</span>
                  </div>
                )}
              </div>
            )}
            <BudgetBar spent={totalSpent} cap={budgetCap} />
            <button
              type="button"
              onClick={() => setTotalSpent(0)}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-[hsl(0,100%,62%,0.1)] hover:bg-[hsl(0,100%,62%,0.2)] text-[hsl(0,100%,62%)] border border-[hsl(0,100%,62%,0.2)] rounded-lg text-sm font-medium transition-all"
            >
              <FiRefreshCw size={14} />
              Reset Usage
            </button>
          </div>

          {/* Agent Status */}
          <div className="bg-[hsl(232,16%,18%)] rounded-[0.875rem] border border-[hsl(232,16%,28%)] p-4">
            <h3 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
              <FiActivity size={16} className="text-[hsl(265,89%,72%)]" />
              Agent Status
            </h3>
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-[hsl(135,94%,60%)]" />
                  <span className="text-foreground">Addon Generation Coordinator</span>
                </div>
                <span className="text-[hsl(228,10%,62%)]">Manager Agent</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-[hsl(135,94%,60%)]" />
                  <span className="text-foreground">API Configuration Agent</span>
                </div>
                <span className="text-[hsl(228,10%,62%)]">Independent</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// ============================================
// HISTORY SCREEN
// ============================================

function HistoryScreen({
  history,
  setHistory,
  setActiveTab,
}: {
  history: HistoryEntry[]
  setHistory: (v: HistoryEntry[]) => void
  setActiveTab: (tab: 'main' | 'settings' | 'history') => void
}) {
  const handleRedownload = (entry: HistoryEntry) => {
    const files = Array.isArray(entry?.files) ? entry.files : []
    if (files.length === 0) return

    let content = ''
    content += `WoW Addon: ${entry.addonName}\n`
    content += `Generated: ${new Date(entry.timestamp).toLocaleString()}\n`
    content += `Model: ${entry.model}\n`
    content += `Cost: ${entry.cost}\n`
    content += `Total Files: ${files.length}\n`
    content += `${'='.repeat(60)}\n\n`

    files.forEach((file) => {
      content += `${'='.repeat(60)}\n`
      content += `FILE: ${file.path || ''}${file.path ? '/' : ''}${file.filename}\n`
      content += `TYPE: ${file.type || 'lua'}\n`
      content += `${'='.repeat(60)}\n`
      content += `${file.content || '-- empty file'}\n\n`
    })

    const blob = new Blob([content], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${entry.addonName.replace(/\s+/g, '_')}_addon_files.txt`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const clearHistory = () => {
    setHistory([])
    localStorage.removeItem('wow-addon-history')
  }

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <header className="flex items-center justify-between px-6 py-3 border-b border-[hsl(232,16%,28%)] bg-[hsl(232,16%,18%)] shrink-0">
        <h2 className="text-lg font-bold text-foreground">Generation History</h2>
        {history.length > 0 && (
          <button
            type="button"
            onClick={clearHistory}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[hsl(0,100%,62%)] hover:bg-[hsl(0,100%,62%,0.1)] rounded-lg transition-all"
          >
            <FiX size={14} />
            Clear All
          </button>
        )}
      </header>
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-2xl mx-auto">
          {history.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <FiClock size={48} className="text-[hsl(232,16%,28%)] mb-4" />
              <h3 className="text-lg font-semibold text-foreground mb-2">No Addons Generated Yet</h3>
              <p className="text-sm text-[hsl(228,10%,62%)] mb-6 max-w-sm">
                Generate your first WoW addon by heading to the Main tab and specifying your addon requirements.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('main')}
                className="flex items-center gap-2 px-4 py-2 bg-[hsl(265,89%,72%)] hover:bg-[hsl(265,89%,65%)] text-white rounded-lg text-sm font-semibold transition-all shadow-[0_0_15px_rgba(169,112,255,0.2)]"
              >
                <FiCode size={16} />
                Go to Main
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {history.map((entry) => {
                const fileCount = Array.isArray(entry?.files) ? entry.files.length : 0
                const dateStr = (() => {
                  try {
                    return new Date(entry.timestamp).toLocaleString()
                  } catch {
                    return entry.timestamp
                  }
                })()
                const providerLabel = entry.model === 'claude' ? 'Claude' : entry.model === 'kimi' ? 'Kimi' : 'Custom'

                return (
                  <div key={entry.id} className="bg-[hsl(232,16%,18%)] rounded-[0.875rem] border border-[hsl(232,16%,28%)] p-5 shadow-[0_8px_32px_rgba(0,0,0,0.4)]">
                    <div className="flex items-start justify-between mb-3">
                      <div>
                        <h3 className="text-base font-bold text-foreground">{entry.addonName}</h3>
                        <p className="text-xs text-[hsl(228,10%,62%)] mt-0.5">{dateStr}</p>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${entry.status === 'success' ? 'bg-[hsl(135,94%,60%,0.15)] text-[hsl(135,94%,60%)]' : 'bg-[hsl(0,100%,62%,0.15)] text-[hsl(0,100%,62%)]'}`}>
                        {entry.status === 'success' ? 'Success' : 'Failed'}
                      </span>
                    </div>
                    <div className="flex items-center gap-4 mb-3 text-xs text-[hsl(228,10%,62%)]">
                      <span className="flex items-center gap-1">
                        <FiCpu size={12} />
                        {providerLabel}
                      </span>
                      <span className="flex items-center gap-1">
                        <FiDollarSign size={12} />
                        {entry.cost}
                      </span>
                      <span className="flex items-center gap-1">
                        <FiFile size={12} />
                        {fileCount} files
                      </span>
                    </div>
                    {fileCount > 0 && (
                      <button
                        type="button"
                        onClick={() => handleRedownload(entry)}
                        className="flex items-center gap-2 px-3 py-1.5 bg-[hsl(232,16%,24%)] hover:bg-[hsl(232,16%,28%)] text-foreground border border-[hsl(232,16%,28%)] rounded-lg text-xs font-medium transition-all"
                      >
                        <FiDownload size={14} />
                        Re-download
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ============================================
// SAMPLE DATA
// ============================================

const SAMPLE_LOG_ENTRIES: LogEntry[] = [
  { id: 1, timestamp: '14:23:01', status: 'success', message: 'Initializing addon generation...' },
  { id: 2, timestamp: '14:23:02', status: 'success', message: 'Parsing addon specifications...' },
  { id: 3, timestamp: '14:23:04', status: 'success', message: 'Dispatching to Code Generation Agent...' },
  { id: 4, timestamp: '14:23:08', status: 'success', message: 'Dispatching to Layout & TOC Agent...' },
  { id: 5, timestamp: '14:23:12', status: 'success', message: 'Dispatching to Leveling Guide Agent...' },
  { id: 6, timestamp: '14:23:18', status: 'success', message: 'Assembling addon package...' },
  { id: 7, timestamp: '14:23:20', status: 'success', message: '5 files generated successfully' },
  { id: 8, timestamp: '14:23:20', status: 'success', message: 'Cost: $0.87 | Remaining: $9.13' },
]

const SAMPLE_FILES: GeneratedFile[] = [
  { filename: 'DungeonTracker.toc', path: 'DungeonTracker', content: '## Interface: 110000\n## Title: DungeonTracker\n## Author: ForgeUser\n## Version: 1.0.0\n## SavedVariables: DungeonTrackerDB\n\nDungeonTracker.lua\nConfig.lua\nUI.xml', type: 'toc' },
  { filename: 'DungeonTracker.lua', path: 'DungeonTracker', content: 'local addonName, ns = ...\nns.DungeonTracker = {}\n\nlocal frame = CreateFrame("Frame")\nframe:RegisterEvent("ZONE_CHANGED_NEW_AREA")\nframe:RegisterEvent("COMBAT_LOG_EVENT_UNFILTERED")\n\nframe:SetScript("OnEvent", function(self, event, ...)\n  if event == "ZONE_CHANGED_NEW_AREA" then\n    ns.DungeonTracker:OnZoneChanged()\n  end\nend)', type: 'lua' },
  { filename: 'Config.lua', path: 'DungeonTracker', content: 'local addonName, ns = ...\n\nns.defaults = {\n  showMinimap = true,\n  trackBosses = true,\n  autoReport = false,\n}', type: 'lua' },
  { filename: 'UI.xml', path: 'DungeonTracker', content: '<Ui xmlns="http://www.blizzard.com/wow/ui/">\n  <Frame name="DungeonTrackerFrame" parent="UIParent">\n    <Size x="300" y="400"/>\n    <Anchors>\n      <Anchor point="CENTER"/>\n    </Anchors>\n  </Frame>\n</Ui>', type: 'xml' },
  { filename: 'Localization.lua', path: 'DungeonTracker/Locales', content: 'local addonName, ns = ...\nns.L = {\n  ["DUNGEON_TRACKER"] = "Dungeon Tracker",\n  ["SETTINGS"] = "Settings",\n}', type: 'lua' },
]

const SAMPLE_RESULT: Record<string, any> = {
  addon_name: 'DungeonTracker',
  total_files: 5,
  estimated_cost: '$0.87',
  budget_remaining: '$9.13',
  status: 'complete',
}

const SAMPLE_HISTORY: HistoryEntry[] = [
  { id: 1, addonName: 'DungeonTracker', timestamp: '2026-02-22T14:23:20.000Z', model: 'claude', cost: '$0.87', status: 'success', files: SAMPLE_FILES },
  { id: 2, addonName: 'AuctionHelper', timestamp: '2026-02-21T10:15:00.000Z', model: 'kimi', cost: '$1.23', status: 'success', files: [] },
  { id: 3, addonName: 'PvPNotifier', timestamp: '2026-02-20T08:30:00.000Z', model: 'claude', cost: '$0.45', status: 'failed', files: [] },
]

// ============================================
// MAIN PAGE EXPORT
// ============================================

export default function Page() {
  // Navigation
  const [activeTab, setActiveTab] = useState<'main' | 'settings' | 'history'>('main')

  // Sample data toggle
  const [sampleData, setSampleData] = useState(false)

  // Form state
  const [addonName, setAddonName] = useState('')
  const [addonDescription, setAddonDescription] = useState('')
  const [frameType, setFrameType] = useState('panel')
  const [slashCommand, setSlashCommand] = useState(true)
  const [minimapButton, setMinimapButton] = useState(false)
  const [movableFrames, setMovableFrames] = useState(false)
  const [resizable, setResizable] = useState(false)
  const [apiRequirements, setApiRequirements] = useState('')
  const [interfaceVersion, setInterfaceVersion] = useState('110000')
  const [author, setAuthor] = useState('')
  const [dependencies, setDependencies] = useState('')
  const [savedVariables, setSavedVariables] = useState(true)
  const [expansion, setExpansion] = useState('retail')
  const [faction, setFaction] = useState('alliance')
  const [wowClass, setWowClass] = useState('warrior')
  const [levelFrom, setLevelFrom] = useState(1)
  const [levelTo, setLevelTo] = useState(70)
  const [optimization, setOptimization] = useState('speed')

  // Collapsible sections
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    identity: true, ui: false, behavior: false, toc: false, leveling: false,
  })

  // Generation state
  const [isGenerating, setIsGenerating] = useState(false)
  const [logEntries, setLogEntries] = useState<LogEntry[]>([])
  const [generatedFiles, setGeneratedFiles] = useState<GeneratedFile[]>([])
  const [generationResult, setGenerationResult] = useState<Record<string, any> | null>(null)

  // Settings state
  const [providers, setProviders] = useState<Record<string, ProviderConfig>>({
    claude: { apiKey: '', endpoint: 'https://api.anthropic.com/v1', status: 'untested', testing: false },
    kimi: { apiKey: '', endpoint: 'https://api.moonshot.cn/v1', status: 'untested', testing: false },
    custom: { apiKey: '', endpoint: '', modelName: '', status: 'untested', testing: false },
  })
  const [activeProvider, setActiveProvider] = useState('claude')
  const [budgetCap, setBudgetCap] = useState(10)
  const [totalSpent, setTotalSpent] = useState(0)
  const [costInfo, setCostInfo] = useState<CostInfo | null>(null)

  // History
  const [history, setHistory] = useState<HistoryEntry[]>([])

  // Log entry counter ref
  const logIdRef = useRef(0)

  // Load history from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem('wow-addon-history')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed)) {
          setHistory(parsed)
        }
      }
    } catch {
      // Ignore parse errors
    }
  }, [])

  // Sample data effect
  useEffect(() => {
    if (sampleData) {
      setAddonName('DungeonTracker')
      setAddonDescription('A comprehensive dungeon instance tracker that monitors boss kills, loot drops, and completion times across all dungeon difficulties.')
      setFrameType('panel')
      setSlashCommand(true)
      setMinimapButton(true)
      setMovableFrames(true)
      setResizable(false)
      setApiRequirements('COMBAT_LOG\nUNIT_AURA\nBAG_UPDATE')
      setInterfaceVersion('110000')
      setAuthor('ForgeUser')
      setDependencies('Ace3, LibStub')
      setSavedVariables(true)
      setExpansion('retail')
      setFaction('alliance')
      setWowClass('warrior')
      setLevelFrom(1)
      setLevelTo(70)
      setOptimization('speed')
      setExpandedSections({ identity: true, ui: true, behavior: true, toc: false, leveling: false })
      setLogEntries(SAMPLE_LOG_ENTRIES)
      setGeneratedFiles(SAMPLE_FILES)
      setGenerationResult(SAMPLE_RESULT)
    } else {
      setAddonName('')
      setAddonDescription('')
      setFrameType('panel')
      setSlashCommand(true)
      setMinimapButton(false)
      setMovableFrames(false)
      setResizable(false)
      setApiRequirements('')
      setInterfaceVersion('110000')
      setAuthor('')
      setDependencies('')
      setSavedVariables(true)
      setExpansion('retail')
      setFaction('alliance')
      setWowClass('warrior')
      setLevelFrom(1)
      setLevelTo(70)
      setOptimization('speed')
      setExpandedSections({ identity: true, ui: false, behavior: false, toc: false, leveling: false })
      setLogEntries([])
      setGeneratedFiles([])
      setGenerationResult(null)
    }
  }, [sampleData])

  // Add log entry helper
  const addLogEntry = useCallback((status: 'processing' | 'success' | 'error', message: string) => {
    logIdRef.current += 1
    const now = new Date()
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`
    setLogEntries((prev) => [...prev, { id: logIdRef.current, timestamp: ts, status, message }])
  }, [])

  // Generate handler
  const handleGenerate = useCallback(async () => {
    setIsGenerating(true)
    setGeneratedFiles([])
    setGenerationResult(null)
    setLogEntries([])
    logIdRef.current = 0

    const steps = [
      'Initializing addon generation...',
      'Parsing addon specifications...',
      'Dispatching to Code Generation Agent...',
      'Dispatching to Layout & TOC Agent...',
      'Dispatching to Leveling Guide Agent...',
      'Awaiting agent responses...',
    ]

    for (const step of steps) {
      addLogEntry('processing', step)
      await new Promise((r) => setTimeout(r, 800))
    }

    const message = `Generate a WoW addon with the following specifications:
Addon Name: ${addonName}
Description: ${addonDescription}
UI Layout: Frame type: ${frameType}, Slash command: ${slashCommand}, Minimap button: ${minimapButton}, Movable: ${movableFrames}, Resizable: ${resizable}
Behavior/API Requirements: ${apiRequirements}
TOC Options: Interface version: ${interfaceVersion}, Author: ${author}, Dependencies: ${dependencies}, SavedVariables: ${savedVariables}
Leveling Guide: Expansion: ${expansion}, Faction: ${faction}, Class: ${wowClass}, Level range: ${levelFrom}-${levelTo}, Optimization: ${optimization}
Active Provider: ${activeProvider}
Budget Cap: $${budgetCap}`

    try {
      const result = await callAIAgent(message, ADDON_COORDINATOR_ID)

      if (result.success) {
        const data = result?.response?.result
        addLogEntry('success', 'Addon generation complete!')

        if (Array.isArray(data?.generation_log)) {
          data.generation_log.forEach((log: any) => {
            addLogEntry(
              log?.status === 'success' ? 'success' : log?.status === 'error' ? 'error' : 'processing',
              `${log?.step ?? 'Step'}: ${log?.message ?? ''}`
            )
          })
        }

        const files = Array.isArray(data?.files) ? data.files : []
        if (files.length > 0) {
          setGeneratedFiles(files)
          addLogEntry('success', `${data?.total_files ?? files.length} files generated successfully`)
        }

        if (data?.estimated_cost) {
          const costNum = parseFloat(String(data.estimated_cost).replace('$', '')) || 0
          setTotalSpent((prev) => prev + costNum)
          addLogEntry('success', `Cost: ${data.estimated_cost} | Remaining: ${data?.budget_remaining ?? 'N/A'}`)
        }

        setGenerationResult(data ?? null)

        const entry: HistoryEntry = {
          id: Date.now(),
          addonName: data?.addon_name || addonName,
          timestamp: new Date().toISOString(),
          model: activeProvider,
          cost: data?.estimated_cost || '$0.00',
          status: 'success',
          files: files,
        }
        setHistory((prev) => {
          const newHistory = [entry, ...prev]
          try {
            localStorage.setItem('wow-addon-history', JSON.stringify(newHistory))
          } catch {
            // Ignore storage errors
          }
          return newHistory
        })
      } else {
        addLogEntry('error', `Generation failed: ${result?.error ?? 'Unknown error'}`)
      }
    } catch (err: any) {
      addLogEntry('error', `Error: ${err?.message ?? 'Unknown error'}`)
    } finally {
      setIsGenerating(false)
    }
  }, [addonName, addonDescription, frameType, slashCommand, minimapButton, movableFrames, resizable, apiRequirements, interfaceVersion, author, dependencies, savedVariables, expansion, faction, wowClass, levelFrom, levelTo, optimization, activeProvider, budgetCap, addLogEntry])

  // Current display data for sample mode
  const displayLogEntries = sampleData ? SAMPLE_LOG_ENTRIES : logEntries
  const displayFiles = sampleData ? SAMPLE_FILES : generatedFiles
  const displayResult = sampleData ? SAMPLE_RESULT : generationResult
  const displayHistory = sampleData ? SAMPLE_HISTORY : history

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background text-foreground flex">
        {/* Sidebar */}
        <AppSidebar activeTab={activeTab} setActiveTab={setActiveTab} />

        {/* Main Area */}
        <div className="flex-1 flex flex-col min-h-screen min-w-0 relative">
          {/* Sample Data Toggle - Fixed in top right */}
          <div className="absolute top-3 right-6 z-50 flex items-center gap-2">
            <ToggleSwitch checked={sampleData} onChange={setSampleData} label="Sample Data" />
          </div>

          {/* Tab Content */}
          {activeTab === 'main' && (
            <MainScreen
              addonName={addonName} setAddonName={setAddonName}
              addonDescription={addonDescription} setAddonDescription={setAddonDescription}
              frameType={frameType} setFrameType={setFrameType}
              slashCommand={slashCommand} setSlashCommand={setSlashCommand}
              minimapButton={minimapButton} setMinimapButton={setMinimapButton}
              movableFrames={movableFrames} setMovableFrames={setMovableFrames}
              resizable={resizable} setResizable={setResizable}
              apiRequirements={apiRequirements} setApiRequirements={setApiRequirements}
              interfaceVersion={interfaceVersion} setInterfaceVersion={setInterfaceVersion}
              author={author} setAuthor={setAuthor}
              dependencies={dependencies} setDependencies={setDependencies}
              savedVariables={savedVariables} setSavedVariables={setSavedVariables}
              expansion={expansion} setExpansion={setExpansion}
              faction={faction} setFaction={setFaction}
              wowClass={wowClass} setWowClass={setWowClass}
              levelFrom={levelFrom} setLevelFrom={setLevelFrom}
              levelTo={levelTo} setLevelTo={setLevelTo}
              optimization={optimization} setOptimization={setOptimization}
              expandedSections={expandedSections} setExpandedSections={setExpandedSections}
              isGenerating={isGenerating}
              logEntries={displayLogEntries}
              generatedFiles={displayFiles}
              generationResult={displayResult}
              handleGenerate={handleGenerate}
              activeProvider={activeProvider}
              totalSpent={totalSpent}
              budgetCap={budgetCap}
              sampleData={sampleData}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsScreen
              providers={providers} setProviders={setProviders}
              activeProvider={activeProvider} setActiveProvider={setActiveProvider}
              budgetCap={budgetCap} setBudgetCap={setBudgetCap}
              totalSpent={totalSpent} setTotalSpent={setTotalSpent}
              costInfo={costInfo} setCostInfo={setCostInfo}
            />
          )}

          {activeTab === 'history' && (
            <HistoryScreen
              history={displayHistory}
              setHistory={setHistory}
              setActiveTab={setActiveTab}
            />
          )}
        </div>
      </div>
    </ErrorBoundary>
  )
}
