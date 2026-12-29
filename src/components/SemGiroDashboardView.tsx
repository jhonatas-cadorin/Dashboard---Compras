/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useRef } from 'react';
import * as XLSX from 'xlsx';
import { 
  FileSpreadsheet, 
  Upload, 
  Search, 
  Filter, 
  RefreshCcw, 
  Download, 
  AlertTriangle, 
  Package, 
  MapPin, 
  ArrowRightLeft, 
  TrendingUp, 
  CheckCircle2, 
  Info, 
  Sun, 
  Moon, 
  SlidersHorizontal,
  ChevronDown,
  Layers,
  Trash2,
  HelpCircle
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend, 
  Cell 
} from 'recharts';

export interface TransferRow {
  regiao: string; // 'SP' | 'MG'
  codItem: string;
  desc: string;
  grupo: string;
  fab: string;
  origem: string; // ex: 'MAT', 'PED', etc.
  destino: string;
  saldoOrigem: number;
  reservaOrigem: number;
  qtdTransferir: number;
  movOrigem2026: number;
  movTotal: number;
  movDestino2026: number;
  saldoDestino: number;
  prioridade: 'Alta' | 'Média' | 'Baixa' | string;
  destinoOriginal?: string;
}

export interface SemDestinoRow {
  regiao: string;
  codItem: string;
  desc: string;
  grupo: string;
  fab: string;
  filial: string;
  saldoFisico: number;
  movTotal: number;
}

const DEFAULT_BRANCHES = [
  { code: 'MAT', name: 'Matriz (Franca)', regiao: 'SP' },
  { code: 'PED', name: 'Pedregulho', regiao: 'SP' },
  { code: 'CAP', name: 'Capetinga', regiao: 'MG' },
  { code: 'CLA', name: 'Claraval', regiao: 'MG' },
  { code: 'DEL', name: 'Delfinópolis', regiao: 'MG' },
  { code: 'IBI', name: 'Ibiraci', regiao: 'MG' },
  { code: 'ITA', name: 'Itamogi', regiao: 'MG' },
  { code: 'STA', name: 'São Tomás de Aquino', regiao: 'MG' }
];

const normalizeBranchCode = (raw: string): string => {
  if (!raw) return 'MAT';
  const str = String(raw).trim().toUpperCase();
  if (str.includes('MATRIZ') || str === 'MAT' || str.includes('FRANCA')) return 'MAT';
  if (str.includes('PEDREGULHO') || str === 'PED') return 'PED';
  if (str.includes('CAPETINGA') || str === 'CAP') return 'CAP';
  if (str.includes('CLARAVAL') || str === 'CLA') return 'CLA';
  if (str.includes('DELFINÓPOLIS') || str.includes('DELFINOPOLIS') || str === 'DEL') return 'DEL';
  if (str.includes('IBIRACI') || str === 'IBI') return 'IBI';
  if (str.includes('ITAMOGI') || str === 'ITA') return 'ITA';
  if (str.includes('SÃO TOMÁS') || str.includes('SAO TOMAS') || str === 'STA') return 'STA';
  if (str.length <= 4) return str;
  return str.substring(0, 3);
};

export function SemGiroDashboardView() {
  const [transfers, setTransfers] = useState<TransferRow[]>([]);
  const [semDestino, setSemDestino] = useState<SemDestinoRow[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters state
  const [regiaoFilter, setRegiaoFilter] = useState<string>('TODAS');
  const [origemFilter, setOrigemFilter] = useState<string>('TODAS');
  const [destinoFilter, setDestinoFilter] = useState<string>('TODAS');
  const [grupoFilter, setGrupoFilter] = useState<string>('TODOS');
  const [fabFilter, setFabFilter] = useState<string>('TODOS');
  const [prioridadeFilter, setPrioridadeFilter] = useState<string>('TODAS');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Heatmap View mode: 'linhas' | 'quantidade'
  const [heatmapMode, setHeatmapMode] = useState<'linhas' | 'quantidade'>('linhas');

  // Pagination for table
  const [displayCount, setDisplayCount] = useState<number>(100);

  // Sorting for table
  const [sortField, setSortField] = useState<keyof TransferRow>('qtdTransferir');
  const [sortAsc, setSortAsc] = useState<boolean>(false);

  // Modal for Business Rules & Legend
  const [showRulesModal, setShowRulesModal] = useState(false);

  // Toggle theme
  const toggleTheme = () => {
    setTheme(prev => (prev === 'light' ? 'dark' : 'light'));
  };

  // Generate Sample Data for instant testing
  const loadSampleData = () => {
    const sampleTransfers: TransferRow[] = [
      { regiao: 'SP', codItem: '1001', desc: 'ADUPO NPK 04-14-08 50KG', grupo: 'FERTILIZANTES', fab: 'FMC BRASIL', origem: 'MAT', destino: 'PED', saldoOrigem: 450, reservaOrigem: 50, qtdTransferir: 400, movOrigem2026: 0, movTotal: 120, movDestino2026: 85, saldoDestino: 20, prioridade: 'Média' },
      { regiao: 'SP', codItem: '1002', desc: 'SEMENTE DE MILHO HÍBRIDO 20KG', grupo: 'SEMENTES', fab: 'BAYER', origem: 'PED', destino: 'MAT', saldoOrigem: 120, reservaOrigem: 20, qtdTransferir: 100, movOrigem2026: 0, movTotal: 340, movDestino2026: 210, saldoDestino: 0, prioridade: 'Alta' },
      { regiao: 'MG', codItem: '2001', desc: 'DEFENSIVO GLIFOSATO 20L', grupo: 'DEFENSIVOS', fab: 'SYNGENTA', origem: 'CAP', destino: 'CLA', saldoOrigem: 300, reservaOrigem: 0, qtdTransferir: 300, movOrigem2026: 0, movTotal: 890, movDestino2026: 410, saldoDestino: 15, prioridade: 'Média' },
      { regiao: 'MG', codItem: '2002', desc: 'FUNGICIDA SYSTEMIC 5L', grupo: 'DEFENSIVOS', fab: 'BASF', origem: 'DEL', destino: 'IBI', saldoOrigem: 180, reservaOrigem: 30, qtdTransferir: 150, movOrigem2026: 0, movTotal: 450, movDestino2026: 0, saldoDestino: 0, prioridade: 'Alta' },
      { regiao: 'MG', codItem: '2003', desc: 'INSETICIDA CORDEX 1L', grupo: 'DEFENSIVOS', fab: 'CORTEVA', origem: 'ITA', destino: 'STA', saldoOrigem: 90, reservaOrigem: 10, qtdTransferir: 80, movOrigem2026: 0, movTotal: 210, movDestino2026: 95, saldoDestino: 5, prioridade: 'Média' },
      { regiao: 'MG', codItem: '2004', desc: 'CORRETIVO DE SOLO CALCÁRIO 1T', grupo: 'CORRETIVOS', fab: 'CALCÁRIO MINAS', origem: 'CLA', destino: 'DEL', saldoOrigem: 600, reservaOrigem: 100, qtdTransferir: 500, movOrigem2026: 0, movTotal: 1500, movDestino2026: 620, saldoDestino: 40, prioridade: 'Baixa' },
      { regiao: 'MG', codItem: '2005', desc: 'ARRAME LISO 17/15 1000M', grupo: 'CERCAS', fab: 'BELGO', origem: 'IBI', destino: 'CAP', saldoOrigem: 75, reservaOrigem: 5, qtdTransferir: 70, movOrigem2026: 0, movTotal: 300, movDestino2026: 150, saldoDestino: 0, prioridade: 'Alta' },
      { regiao: 'SP', codItem: '1003', desc: 'ÓLEO PARA MOTOR DIESEL 15W40', grupo: 'LUBRIFICANTES', fab: 'COAMO', origem: 'MAT', destino: 'PED', saldoOrigem: 220, reservaOrigem: 20, qtdTransferir: 200, movOrigem2026: 0, movTotal: 500, movDestino2026: 180, saldoDestino: 10, prioridade: 'Média' }
    ];

    const sampleSemDestino: SemDestinoRow[] = [
      { regiao: 'MG', codItem: '9001', desc: 'PEÇA ESPECÍFICA COLHEITEIRA X9', grupo: 'PEÇAS', fab: 'JOHN DEERE', filial: 'DEL', saldoFisico: 2, movTotal: 0 },
      { regiao: 'SP', codItem: '9002', desc: 'IMPLEMENTO ANTIGO ARADO 3 DISCOS', grupo: 'IMPLEMENTOS', fab: 'MATTAR', filial: 'PED', saldoFisico: 1, movTotal: 0 }
    ];

    setTransfers(sampleTransfers);
    setSemDestino(sampleSemDestino);
    setIsLoaded(true);
    setErrorMsg(null);
  };

  // Handle Excel file upload (supports .xlsx, .xls, .xlsb)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    parseExcelFile(file);
  };

  const parseExcelFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const dataBuffer = new Uint8Array(evt.target?.result as ArrayBuffer);
        const workbook = XLSX.read(dataBuffer, { type: 'array' });

        let transferRows: TransferRow[] = [];
        let semDestinoRows: SemDestinoRow[] = [];

        const getVal = (obj: any, keys: string[]): any => {
          const objKeys = Object.keys(obj);
          for (const k of keys) {
            const normK = k.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
            const foundKey = objKeys.find(ok => ok.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(normK));
            if (foundKey !== undefined && obj[foundKey] !== undefined && obj[foundKey] !== '') {
              return obj[foundKey];
            }
          }
          return '';
        };

        // 1. Find Transfer sheet or fallback to sheets containing transfer/giro/estoque/dado or first sheet
        let transferSheetName = workbook.SheetNames.find(n => n.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes('transfer') || n.toLowerCase().includes('giro'));
        if (!transferSheetName) {
          transferSheetName = workbook.SheetNames.find(n => n.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes('estoq') || n.toLowerCase().includes('dado') || n.toLowerCase().includes('item'));
        }
        if (!transferSheetName && workbook.SheetNames.length > 0) {
          transferSheetName = workbook.SheetNames[0];
        }

        if (transferSheetName) {
          const ws = workbook.Sheets[transferSheetName];
          const rawData = XLSX.utils.sheet_to_json(ws, { defval: '' }) as any[];
          transferRows = rawData.map(r => {
            const regiao = String(getVal(r, ['região', 'regiao', 'uf']) || 'MG').trim().toUpperCase();
            const codItem = String(getVal(r, ['nº do item', 'cod item', 'codigo', 'cod', 'item', 'sku']) || '').trim();
            const desc = String(getVal(r, ['descrição do item', 'descricao do item', 'descrição', 'descricao', 'produto']) || '').trim();
            const grupo = String(getVal(r, ['grupo de itens', 'grupo', 'categoria']) || 'GERAL').trim().toUpperCase();
            const fab = String(getVal(r, ['fabricante', 'fab', 'marca']) || 'N/I').trim().toUpperCase();
            
            const origemRaw = String(getVal(r, ['origem', 'filial origem', 'remetente']) || 'MAT');
            const destinoRaw = String(getVal(r, ['destino', 'filial destino', 'destinatario']) || 'PED');
            
            const origem = normalizeBranchCode(origemRaw);
            const destino = normalizeBranchCode(destinoRaw);

            const saldoOrigem = Number(getVal(r, ['saldo físico (origem)', 'saldo origem', 'saldo_origem', 'saldo']) || 0);
            const reservaOrigem = Number(getVal(r, ['reserva (origem)', 'reserva', 'reserva_origem']) || 0);
            const qtdTransferir = Number(getVal(r, ['qtd a transferir', 'qtd transferir', 'quantidade', 'qtd']) || Math.max(0, saldoOrigem - reservaOrigem));
            const movOrigem2026 = Number(getVal(r, ['mov. 2026 (origem)', 'mov origem', 'vendas 2026']) || 0);
            const movTotal = Number(getVal(r, ['mov. total', 'mov total', 'total mov']) || 100);
            const movDestino2026 = Number(getVal(r, ['mov. 2026 (destino)', 'mov destino']) || 50);
            const saldoDestino = Number(getVal(r, ['saldo físico (destino)', 'saldo destino']) || 10);
            const prioridade = String(getVal(r, ['prioridade', 'urgencia', 'nivel']) || (saldoDestino === 0 ? 'Alta' : 'Média')).trim();

            return {
              regiao: regiao.includes('SP') ? 'SP' : 'MG',
              codItem,
              desc: desc || `Item ${codItem}`,
              grupo,
              fab,
              origem,
              destino,
              saldoOrigem,
              reservaOrigem,
              qtdTransferir: qtdTransferir > 0 ? qtdTransferir : Math.max(1, saldoOrigem - reservaOrigem),
              movOrigem2026,
              movTotal,
              movDestino2026,
              saldoDestino,
              prioridade
            };
          }).filter(r => r.codItem);
        }

        // 2. Find Sem Destino sheet if available
        const semDestinoSheetName = workbook.SheetNames.find(n => n.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes('sem destino') || n.toLowerCase().includes('sem_destino'));
        if (semDestinoSheetName) {
          const ws2 = workbook.Sheets[semDestinoSheetName];
          const rawData2 = XLSX.utils.sheet_to_json(ws2, { defval: '' }) as any[];
          semDestinoRows = rawData2.map(r => ({
            regiao: String(getVal(r, ['região', 'regiao']) || 'MG').trim().toUpperCase(),
            codItem: String(getVal(r, ['nº do item', 'cod item', 'codigo', 'cod', 'item']) || '').trim(),
            desc: String(getVal(r, ['descrição', 'descricao', 'produto']) || '').trim(),
            grupo: String(getVal(r, ['grupo', 'grupo de itens']) || 'GERAL').trim().toUpperCase(),
            fab: String(getVal(r, ['fabricante', 'fab']) || 'N/I').trim().toUpperCase(),
            filial: normalizeBranchCode(String(getVal(r, ['filial', 'unidade']) || 'MAT')),
            saldoFisico: Number(getVal(r, ['saldo físico', 'saldo']) || 0),
            movTotal: Number(getVal(r, ['mov. total', 'mov total']) || 0)
          })).filter(r => r.codItem);
        }

        if (transferRows.length === 0 && semDestinoRows.length === 0) {
          setErrorMsg('A planilha não contém dados válidos de itens. Verifique se o arquivo possui colunas de código e descrição.');
          return;
        }

        setTransfers(transferRows);
        setSemDestino(semDestinoRows);
        setIsLoaded(true);
        setErrorMsg(null);
      } catch (err: any) {
        console.error(err);
        setErrorMsg('Erro ao processar o arquivo (.xlsx, .xls, .xlsb): ' + (err.message || 'Arquivo corrompido ou formato incompatível'));
      }
    };
    reader.readAsArrayBuffer(file);
  };

  // Dropzone drag & drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) parseExcelFile(file);
  };

  // Dynamic Branches extracted from data + Default branches
  const activeBranches = useMemo(() => {
    const setB = new Set<string>();
    DEFAULT_BRANCHES.forEach(b => setB.add(b.code));
    transfers.forEach(t => {
      if (t.origem) setB.add(t.origem);
      if (t.destino) setB.add(t.destino);
    });
    semDestino.forEach(s => {
      if (s.filial) setB.add(s.filial);
    });
    return Array.from(setB).sort();
  }, [transfers, semDestino]);

  // Unique filter options extracted from data
  const availableGrupos = useMemo(() => {
    const setG = new Set<string>();
    transfers.forEach(t => { if (t.grupo) setG.add(t.grupo); });
    semDestino.forEach(s => { if (s.grupo) setG.add(s.grupo); });
    return Array.from(setG).sort();
  }, [transfers, semDestino]);

  const availableFabs = useMemo(() => {
    const setF = new Set<string>();
    transfers.forEach(t => { if (t.fab) setF.add(t.fab); });
    semDestino.forEach(s => { if (s.fab) setF.add(s.fab); });
    return Array.from(setF).sort();
  }, [transfers, semDestino]);

  // Filtered transfers
  const filteredTransfers = useMemo(() => {
    return transfers.filter(t => {
      if (regiaoFilter !== 'TODAS' && t.regiao !== regiaoFilter) return false;
      if (origemFilter !== 'TODAS' && t.origem !== origemFilter) return false;
      if (destinoFilter !== 'TODAS' && t.destino !== destinoFilter) return false;
      if (grupoFilter !== 'TODOS' && t.grupo !== grupoFilter) return false;
      if (fabFilter !== 'TODOS' && t.fab !== fabFilter) return false;
      if (prioridadeFilter !== 'TODAS' && t.prioridade.toLowerCase() !== prioridadeFilter.toLowerCase()) return false;

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchCod = t.codItem.toLowerCase().includes(q);
        const matchDesc = t.desc.toLowerCase().includes(q);
        const matchFab = t.fab.toLowerCase().includes(q);
        if (!matchCod && !matchDesc && !matchFab) return false;
      }
      return true;
    });
  }, [transfers, regiaoFilter, origemFilter, destinoFilter, grupoFilter, fabFilter, prioridadeFilter, searchTerm]);

  // Filtered Sem Destino (respecting regiao filter)
  const filteredSemDestino = useMemo(() => {
    return semDestino.filter(s => {
      if (regiaoFilter !== 'TODAS' && s.regiao !== regiaoFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchCod = s.codItem.toLowerCase().includes(q);
        const matchDesc = s.desc.toLowerCase().includes(q);
        const matchFab = s.fab.toLowerCase().includes(q);
        if (!matchCod && !matchDesc && !matchFab) return false;
      }
      return true;
    });
  }, [semDestino, regiaoFilter, searchTerm]);

  // KPIs
  const kpis = useMemo(() => {
    const totalLinhas = filteredTransfers.length;
    const totalUnidades = filteredTransfers.reduce((acc, r) => acc + (r.qtdTransferir || 0), 0);
    const distinctItens = new Set(filteredTransfers.map(r => r.codItem)).size;
    const totalAlta = filteredTransfers.filter(r => r.prioridade.toLowerCase() === 'alta').length;
    const totalSemDestinoCount = filteredSemDestino.length;

    return { totalLinhas, totalUnidades, distinctItens, totalAlta, totalSemDestinoCount };
  }, [filteredTransfers, filteredSemDestino]);

  // Heatmap Matrix (Origem × Destino) dynamically based on activeBranches
  const heatmapMatrix = useMemo(() => {
    const matrix: Record<string, Record<string, { count: number; qty: number }>> = {};
    activeBranches.forEach(orig => {
      matrix[orig] = {};
      activeBranches.forEach(dest => {
        matrix[orig][dest] = { count: 0, qty: 0 };
      });
    });

    filteredTransfers.forEach(t => {
      const orig = t.origem || 'MAT';
      const dest = t.destino || 'PED';
      if (!matrix[orig]) matrix[orig] = {};
      if (!matrix[orig][dest]) matrix[orig][dest] = { count: 0, qty: 0 };
      matrix[orig][dest].count += 1;
      matrix[orig][dest].qty += (t.qtdTransferir || 0);
    });

    return matrix;
  }, [filteredTransfers, activeBranches]);

  // Max value for heatmap color scaling
  const maxHeatmapVal = useMemo(() => {
    let max = 1;
    activeBranches.forEach(orig => {
      activeBranches.forEach(dest => {
        const cell = heatmapMatrix[orig]?.[dest];
        if (cell) {
          const val = heatmapMode === 'linhas' ? cell.count : cell.qty;
          if (val > max) max = val;
        }
      });
    });
    return max;
  }, [heatmapMatrix, heatmapMode, activeBranches]);

  // Chart 1: Bar chart for Origin
  const originChartData = useMemo(() => {
    const map: Record<string, { origem: string; qtd: number; linhas: number }> = {};
    activeBranches.forEach(b => { map[b] = { origem: b, qtd: 0, linhas: 0 }; });

    filteredTransfers.forEach(t => {
      const orig = t.origem || 'MAT';
      if (!map[orig]) map[orig] = { origem: orig, qtd: 0, linhas: 0 };
      map[orig].qtd += (t.qtdTransferir || 0);
      map[orig].linhas += 1;
    });

    return Object.values(map).filter(item => item.linhas > 0);
  }, [filteredTransfers, activeBranches]);

  // Chart 2: Top 10 Grupos by Qtd a Transferir
  const topGroupsData = useMemo(() => {
    const map: Record<string, number> = {};
    filteredTransfers.forEach(t => {
      const g = t.grupo || 'OUTROS';
      map[g] = (map[g] || 0) + (t.qtdTransferir || 0);
    });

    return Object.entries(map)
      .map(([grupo, qtd]) => ({ grupo: grupo.length > 18 ? grupo.substring(0, 16) + '...' : grupo, qtd, fullName: grupo }))
      .sort((a, b) => b.qtd - a.qtd)
      .slice(0, 10);
  }, [filteredTransfers]);

  // Chart 3: Prioridade (Alta/Média/Baixa) por Filial de Destino
  const priorityByDestData = useMemo(() => {
    const map: Record<string, { destino: string; Alta: number; Média: number; Baixa: number }> = {};
    activeBranches.forEach(b => { map[b] = { destino: b, Alta: 0, Média: 0, Baixa: 0 }; });

    filteredTransfers.forEach(t => {
      const dest = t.destino || 'PED';
      if (!map[dest]) map[dest] = { destino: dest, Alta: 0, Média: 0, Baixa: 0 };
      const p = t.prioridade.toLowerCase();
      if (p.includes('alta')) map[dest].Alta += 1;
      else if (p.includes('médi') || p.includes('medi')) map[dest].Média += 1;
      else map[dest].Baixa += 1;
    });

    return Object.values(map).filter(item => (item.Alta + item.Média + item.Baixa) > 0);
  }, [filteredTransfers, activeBranches]);

  // Sorting table data
  const sortedTransfers = useMemo(() => {
    const list = [...filteredTransfers];
    list.sort((a, b) => {
      let valA = a[sortField];
      let valB = b[sortField];
      if (typeof valA === 'string') valA = (valA as string).toLowerCase();
      if (typeof valB === 'string') valB = (valB as string).toLowerCase();

      if (valA! < valB!) return sortAsc ? -1 : 1;
      if (valA! > valB!) return sortAsc ? 1 : -1;
      return 0;
    });
    return list;
  }, [filteredTransfers, sortField, sortAsc]);

  const displayedTransfers = sortedTransfers.slice(0, displayCount);

  const handleSort = (field: keyof TransferRow) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  // Export CSV (separator ';', UTF-8 with BOM)
  const exportCSV = () => {
    const headers = ['Regiao', 'Cod Item', 'Descricao', 'Grupo', 'Fabricante', 'Origem', 'Destino', 'Saldo Origem', 'Reserva', 'Qtd Transferir', 'Mov Origem 2026', 'Mov Total', 'Mov Destino 2026', 'Saldo Destino', 'Prioridade'];
    const rows = sortedTransfers.map(t => [
      t.regiao,
      t.codItem,
      `"${t.desc.replace(/"/g, '""')}"`,
      t.grupo,
      t.fab,
      t.origem,
      t.destino,
      t.saldoOrigem,
      t.reservaOrigem,
      t.qtdTransferir,
      t.movOrigem2026,
      t.movTotal,
      t.movDestino2026,
      t.saldoDestino,
      t.prioridade
    ]);

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows.map(r => r.join(';'))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `itens_sem_giro_2026_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const clearFilters = () => {
    setRegiaoFilter('TODAS');
    setOrigemFilter('TODAS');
    setDestinoFilter('TODAS');
    setGrupoFilter('TODOS');
    setFabFilter('TODOS');
    setPrioridadeFilter('TODAS');
    setSearchTerm('');
  };

  const isDark = theme === 'dark';

  return (
    <div className={`min-h-screen ${isDark ? 'bg-[#0E1B1F] text-slate-100' : 'bg-[#F2F4F3] text-slate-800'} font-sans antialiased transition-colors duration-300`}>
      {/* 1. Header */}
      <header className={`sticky top-0 z-40 border-b ${isDark ? 'bg-[#15262B]/90 border-slate-800' : 'bg-white/90 border-slate-200'} backdrop-blur-md px-6 py-4 flex items-center justify-between`}>
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-500">
            <Package className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-black tracking-tight uppercase">Itens sem giro em 2026</h1>
            <p className="text-[11px] opacity-75 font-mono">Gestão de Estoque Parado & Sugestão de Transferências entre Filiais</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowRulesModal(true)}
            className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 ${isDark ? 'bg-slate-800 border-slate-700 hover:bg-slate-700' : 'bg-slate-100 border-slate-200 hover:bg-slate-200'}`}
          >
            <HelpCircle className="w-4 h-4 text-emerald-500" />
            <span>Regras de Negócio</span>
          </button>

          {isLoaded && (
            <button
              onClick={() => { setIsLoaded(false); setTransfers([]); setSemDestino([]); }}
              className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 ${isDark ? 'bg-rose-500/10 border-rose-500/20 text-rose-400 hover:bg-rose-500/20' : 'bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-100'}`}
            >
              <RefreshCcw className="w-4 h-4" />
              <span>Trocar Planilha</span>
            </button>
          )}

          <button
            onClick={toggleTheme}
            className={`p-2.5 rounded-xl border transition-all ${isDark ? 'bg-slate-800 border-slate-700 text-amber-400 hover:bg-slate-700' : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'}`}
            title="Alternar Tema"
          >
            {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-7xl mx-auto p-6 space-y-6">
        {!isLoaded ? (
          /* Dropzone / Initial Upload Screen */
          <div className="min-h-[70vh] flex flex-col items-center justify-center">
            <div 
              onDragOver={handleDragOver}
              onDrop={handleDrop}
              className={`w-full max-w-2xl p-12 rounded-3xl border-2 border-dashed text-center transition-all ${
                isDark 
                  ? 'bg-[#15262B] border-slate-700 hover:border-emerald-500/50' 
                  : 'bg-white border-slate-300 hover:border-emerald-500/50 shadow-xl'
              }`}
            >
              <div className="w-20 h-20 mx-auto mb-6 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-500 shadow-inner">
                <FileSpreadsheet className="w-10 h-10 animate-bounce" />
              </div>

              <h2 className="text-xl font-black mb-2 uppercase tracking-tight">Envie a planilha de transferências (.xlsx, .xls, .xlsb)</h2>
              <p className="text-xs opacity-70 mb-8 max-w-md mx-auto leading-relaxed font-mono">
                Arraste o arquivo Excel para esta área ou clique no botão abaixo para selecionar em seu computador (.xlsx, .xls, .xlsb). Processamento 100% seguro e local.
              </p>

              {errorMsg && (
                <div className="mb-6 p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs font-mono">
                  {errorMsg}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-4">
                <label className="px-8 py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl font-black text-xs uppercase tracking-widest cursor-pointer shadow-lg shadow-emerald-600/20 transition-all hover:scale-105 active:scale-95 flex items-center gap-2">
                  <Upload className="w-4 h-4" />
                  <span>Selecionar Planilha (.XLSX / .XLSB)</span>
                  <input type="file" accept=".xlsx, .xls, .xlsb" onChange={handleFileUpload} className="hidden" />
                </label>

                <button
                  onClick={loadSampleData}
                  className={`px-6 py-3.5 rounded-2xl font-black text-xs uppercase tracking-widest border transition-all hover:scale-105 active:scale-95 flex items-center gap-2 ${
                    isDark ? 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-200' : 'bg-slate-100 border-slate-300 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  <Package className="w-4 h-4 text-emerald-500" />
                  <span>Carregar Dados de Exemplo</span>
                </button>
              </div>

              <div className="mt-8 pt-6 border-t border-slate-700/30 flex items-center justify-center gap-6 text-[10px] opacity-60 font-mono">
                <span>Abas suportadas: "Transferência", "Sem Destino" (.xlsx, .xlsb)</span>
              </div>
            </div>
          </div>
        ) : (
          /* Dashboard Loaded View */
          <div className="space-y-6">
            {/* 2. Barra de Filtros */}
            <div className={`p-5 rounded-2xl border ${isDark ? 'bg-[#15262B] border-slate-800' : 'bg-white border-slate-200 shadow-sm'} space-y-4`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-emerald-500">
                  <Filter className="w-4 h-4" />
                  <span>Painel de Filtragem Global</span>
                </div>
                <button
                  onClick={clearFilters}
                  className="text-[11px] font-bold text-slate-400 hover:text-emerald-500 transition-colors flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Limpar Filtros</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-3">
                {/* Região */}
                <div>
                  <label className="block text-[10px] font-mono uppercase opacity-70 mb-1">Região</label>
                  <select
                    value={regiaoFilter}
                    onChange={e => setRegiaoFilter(e.target.value)}
                    className={`w-full p-2.5 rounded-xl text-xs font-bold border ${isDark ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-800'}`}
                  >
                    <option value="TODAS">Todas (SP & MG)</option>
                    <option value="SP">São Paulo (SP)</option>
                    <option value="MG">Minas Gerais (MG)</option>
                  </select>
                </div>

                {/* Origem */}
                <div>
                  <label className="block text-[10px] font-mono uppercase opacity-70 mb-1">Origem</label>
                  <select
                    value={origemFilter}
                    onChange={e => setOrigemFilter(e.target.value)}
                    className={`w-full p-2.5 rounded-xl text-xs font-bold border ${isDark ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-800'}`}
                  >
                    <option value="TODAS">Todas Origens</option>
                    {activeBranches.map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>

                {/* Destino */}
                <div>
                  <label className="block text-[10px] font-mono uppercase opacity-70 mb-1">Destino</label>
                  <select
                    value={destinoFilter}
                    onChange={e => setDestinoFilter(e.target.value)}
                    className={`w-full p-2.5 rounded-xl text-xs font-bold border ${isDark ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-800'}`}
                  >
                    <option value="TODAS">Todos Destinos</option>
                    {activeBranches.map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>

                {/* Grupo */}
                <div>
                  <label className="block text-[10px] font-mono uppercase opacity-70 mb-1">Grupo de Itens</label>
                  <select
                    value={grupoFilter}
                    onChange={e => setGrupoFilter(e.target.value)}
                    className={`w-full p-2.5 rounded-xl text-xs font-bold border ${isDark ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-800'}`}
                  >
                    <option value="TODOS">Todos os Grupos</option>
                    {availableGrupos.map(g => <option key={g} value={g}>{g}</option>)}
                  </select>
                </div>

                {/* Fabricante */}
                <div>
                  <label className="block text-[10px] font-mono uppercase opacity-70 mb-1">Fabricante</label>
                  <select
                    value={fabFilter}
                    onChange={e => setFabFilter(e.target.value)}
                    className={`w-full p-2.5 rounded-xl text-xs font-bold border ${isDark ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-800'}`}
                  >
                    <option value="TODOS">Todos Fabricantes</option>
                    {availableFabs.map(f => <option key={f} value={f}>{f}</option>)}
                  </select>
                </div>

                {/* Prioridade */}
                <div>
                  <label className="block text-[10px] font-mono uppercase opacity-70 mb-1">Prioridade</label>
                  <select
                    value={prioridadeFilter}
                    onChange={e => setPrioridadeFilter(e.target.value)}
                    className={`w-full p-2.5 rounded-xl text-xs font-bold border ${isDark ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-800'}`}
                  >
                    <option value="TODAS">Todas Prioridades</option>
                    <option value="Alta">Alta</option>
                    <option value="Média">Média</option>
                    <option value="Baixa">Baixa</option>
                  </select>
                </div>

                {/* Busca Textual */}
                <div>
                  <label className="block text-[10px] font-mono uppercase opacity-70 mb-1">Busca Rápida</label>
                  <div className="relative">
                    <Search className="absolute left-3 top-3 w-3.5 h-3.5 opacity-50" />
                    <input
                      type="text"
                      placeholder="Código, descrição..."
                      value={searchTerm}
                      onChange={e => setSearchTerm(e.target.value)}
                      className={`w-full pl-9 pr-3 py-2.5 rounded-xl text-xs font-bold border ${isDark ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-800'}`}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Cartões de Indicadores (KPIs) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              <div className={`p-5 rounded-2xl border ${isDark ? 'bg-[#15262B] border-slate-800' : 'bg-white border-slate-200 shadow-sm'} flex flex-col justify-between`}>
                <span className="text-[10px] font-mono uppercase opacity-70">Linhas de Transferência</span>
                <span className="text-2xl font-black mt-2 tabular-nums">{kpis.totalLinhas.toLocaleString('pt-BR')}</span>
              </div>

              <div className={`p-5 rounded-2xl border ${isDark ? 'bg-[#15262B] border-slate-800' : 'bg-white border-slate-200 shadow-sm'} flex flex-col justify-between`}>
                <span className="text-[10px] font-mono uppercase opacity-70">Unidades a Mover</span>
                <span className="text-2xl font-black text-emerald-500 mt-2 tabular-nums">{kpis.totalUnidades.toLocaleString('pt-BR')}</span>
              </div>

              <div className={`p-5 rounded-2xl border ${isDark ? 'bg-[#15262B] border-slate-800' : 'bg-white border-slate-200 shadow-sm'} flex flex-col justify-between`}>
                <span className="text-[10px] font-mono uppercase opacity-70">Itens Distintos</span>
                <span className="text-2xl font-black mt-2 tabular-nums">{kpis.distinctItens.toLocaleString('pt-BR')}</span>
              </div>

              <div className={`p-5 rounded-2xl border ${isDark ? 'bg-[#15262B] border-slate-800' : 'bg-white border-slate-200 shadow-sm'} flex flex-col justify-between relative overflow-hidden`}>
                <div className="absolute left-0 top-0 w-1.5 h-full bg-rose-500" />
                <span className="text-[10px] font-mono uppercase opacity-70">Prioridade Alta (Alerta)</span>
                <span className="text-2xl font-black text-rose-500 mt-2 tabular-nums">{kpis.totalAlta.toLocaleString('pt-BR')}</span>
              </div>

              <div className={`p-5 rounded-2xl border ${isDark ? 'bg-[#15262B] border-slate-800' : 'bg-white border-slate-200 shadow-sm'} flex flex-col justify-between`}>
                <span className="text-[10px] font-mono uppercase opacity-70">Linhas "Sem Destino"</span>
                <span className="text-2xl font-black text-amber-500 mt-2 tabular-nums">{kpis.totalSemDestinoCount.toLocaleString('pt-BR')}</span>
              </div>
            </div>

            {/* 4. Matriz de Calor Origem × Destino */}
            <div className={`p-6 rounded-2xl border ${isDark ? 'bg-[#15262B] border-slate-800' : 'bg-white border-slate-200 shadow-sm'} space-y-4`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-tight">Matriz de Calor Origem × Destino por Filial</h3>
                  <p className="text-[11px] opacity-70 font-mono">Fluxo logístico entre filiais (linhas = origem, colunas = destino). Clique em uma célula para filtrar.</p>
                </div>

                <div className="flex items-center gap-2 p-1 rounded-xl bg-slate-800/20 border border-slate-700/30">
                  <button
                    onClick={() => setHeatmapMode('linhas')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${heatmapMode === 'linhas' ? 'bg-emerald-600 text-white' : 'opacity-70 hover:opacity-100'}`}
                  >
                    Contagem de Linhas
                  </button>
                  <button
                    onClick={() => setHeatmapMode('quantidade')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${heatmapMode === 'quantidade' ? 'bg-emerald-600 text-white' : 'opacity-70 hover:opacity-100'}`}
                  >
                    Quantidade de Unidades
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-center text-xs border-collapse">
                  <thead>
                    <tr>
                      <th className="p-2 text-left font-mono opacity-50">Origem \ Dest</th>
                      {activeBranches.map(b => (
                        <th key={b} className="p-2 font-black uppercase font-mono text-emerald-500">{b}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {activeBranches.map(orig => (
                      <tr key={orig}>
                        <td className="p-2 text-left font-black uppercase font-mono text-emerald-500">{orig}</td>
                        {activeBranches.map(dest => {
                          const cell = heatmapMatrix[orig]?.[dest] || { count: 0, qty: 0 };
                          const val = heatmapMode === 'linhas' ? cell.count : cell.qty;
                          const ratio = maxHeatmapVal > 0 ? val / maxHeatmapVal : 0;
                          const isSelf = orig === dest;

                          return (
                            <td key={dest} className="p-1">
                              <button
                                disabled={isSelf || val === 0}
                                onClick={() => { setOrigemFilter(orig); setDestinoFilter(dest); }}
                                className={`w-full py-3 rounded-xl font-mono text-xs font-bold transition-all ${
                                  isSelf 
                                    ? 'bg-slate-800/10 opacity-25 cursor-not-allowed' 
                                    : val === 0 
                                      ? 'opacity-20 bg-slate-500/5' 
                                      : 'hover:scale-105 shadow-sm cursor-pointer'
                                }`}
                                style={!isSelf && val > 0 ? {
                                  backgroundColor: isDark 
                                    ? `rgba(16, 185, 129, ${Math.max(0.15, ratio)})` 
                                    : `rgba(16, 185, 129, ${Math.max(0.1, ratio * 0.8)})`,
                                  color: ratio > 0.5 ? '#ffffff' : (isDark ? '#e2e8f0' : '#0f172a')
                                } : {}}
                              >
                                {isSelf ? '—' : val}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 5, 6, 7. Gráficos Analíticos */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Gráfico 1: Por filial de origem */}
              <div className={`p-6 rounded-2xl border ${isDark ? 'bg-[#15262B] border-slate-800' : 'bg-white border-slate-200 shadow-sm'} flex flex-col`}>
                <h3 className="text-sm font-black uppercase tracking-tight mb-1">Volume por Filial de Origem</h3>
                <p className="text-[11px] opacity-70 font-mono mb-4">Total de unidades a transferir por unidade remetente</p>
                <div className="h-64 flex-1">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={originChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.1} />
                      <XAxis dataKey="origem" tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }} />
                      <YAxis tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }} />
                      <Tooltip contentStyle={{ backgroundColor: isDark ? '#0f172a' : '#ffffff', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)' }} />
                      <Bar dataKey="qtd" name="Qtd a Transferir" fill="#10b981" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Gráfico 2: Top 10 Grupos */}
              <div className={`p-6 rounded-2xl border ${isDark ? 'bg-[#15262B] border-slate-800' : 'bg-white border-slate-200 shadow-sm'} flex flex-col`}>
                <h3 className="text-sm font-black uppercase tracking-tight mb-1">Top 10 Grupos de Itens</h3>
                <p className="text-[11px] opacity-70 font-mono mb-4">Principais categorias de estoque parado</p>
                <div className="h-64 flex-1">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={topGroupsData} layout="vertical" margin={{ top: 5, right: 10, left: 20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.1} />
                      <XAxis type="number" tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }} />
                      <YAxis type="category" dataKey="grupo" tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }} width={90} />
                      <Tooltip contentStyle={{ backgroundColor: isDark ? '#0f172a' : '#ffffff', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)' }} />
                      <Bar dataKey="qtd" name="Qtd a Transferir" fill="#3b82f6" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Gráfico 3: Prioridade por Filial de Destino */}
              <div className={`p-6 rounded-2xl border ${isDark ? 'bg-[#15262B] border-slate-800' : 'bg-white border-slate-200 shadow-sm'} flex flex-col`}>
                <h3 className="text-sm font-black uppercase tracking-tight mb-1">Prioridade por Filial de Destino</h3>
                <p className="text-[11px] opacity-70 font-mono mb-4">Distribuição de urgência (Alta / Média / Baixa)</p>
                <div className="h-64 flex-1">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={priorityByDestData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.1} />
                      <XAxis dataKey="destino" tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }} />
                      <YAxis tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }} />
                      <Tooltip contentStyle={{ backgroundColor: isDark ? '#0f172a' : '#ffffff', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)' }} />
                      <Legend wrapperStyle={{ fontSize: '10px' }} />
                      <Bar dataKey="Alta" name="Alta" fill="#ef4444" stackId="a" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="Média" name="Média" fill="#f59e0b" stackId="a" />
                      <Bar dataKey="Baixa" name="Baixa" fill="#64748b" stackId="a" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* 8. Tabela Detalhada */}
            <div className={`p-6 rounded-2xl border ${isDark ? 'bg-[#15262B] border-slate-800' : 'bg-white border-slate-200 shadow-sm'} space-y-4`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-tight">Detalhamento de Itens para Transferência</h3>
                  <p className="text-[11px] opacity-70 font-mono">Exibindo {displayedTransfers.length} de {filteredTransfers.length} registros filtrados</p>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    onClick={exportCSV}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all shadow-md shadow-emerald-600/20"
                  >
                    <Download className="w-4 h-4" />
                    <span>Baixar CSV</span>
                  </button>
                </div>
              </div>

              {filteredTransfers.length === 0 ? (
                <div className="p-12 text-center opacity-60 font-mono text-xs">
                  Nenhum item com esses filtros. Limpe os filtros para ver a lista completa.
                </div>
              ) : (
                <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className={`sticky top-0 z-10 ${isDark ? 'bg-[#0E1B1F]' : 'bg-slate-100'}`}>
                      <tr className="border-b border-slate-700/30 font-mono opacity-80 uppercase text-[10px]">
                        <th onClick={() => handleSort('codItem')} className="p-3 cursor-pointer hover:text-emerald-500">Item</th>
                        <th onClick={() => handleSort('desc')} className="p-3 cursor-pointer hover:text-emerald-500">Descrição / Fabricante</th>
                        <th onClick={() => handleSort('grupo')} className="p-3 cursor-pointer hover:text-emerald-500">Grupo</th>
                        <th onClick={() => handleSort('origem')} className="p-3 cursor-pointer hover:text-emerald-500 text-center">Origem</th>
                        <th onClick={() => handleSort('destino')} className="p-3 cursor-pointer hover:text-emerald-500 text-center">Destino</th>
                        <th onClick={() => handleSort('qtdTransferir')} className="p-3 cursor-pointer hover:text-emerald-500 text-right">Qtd</th>
                        <th onClick={() => handleSort('movDestino2026')} className="p-3 cursor-pointer hover:text-emerald-500 text-right">Mov. Destino</th>
                        <th onClick={() => handleSort('saldoDestino')} className="p-3 cursor-pointer hover:text-emerald-500 text-right">Saldo Dest.</th>
                        <th onClick={() => handleSort('prioridade')} className="p-3 cursor-pointer hover:text-emerald-500 text-center">Prioridade</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-700/20">
                      {displayedTransfers.map((t, idx) => {
                        const pLower = t.prioridade.toLowerCase();
                        const badgeColor = pLower.includes('alta') 
                          ? 'bg-rose-500/10 text-rose-500 border-rose-500/20' 
                          : pLower.includes('médi') || pLower.includes('medi') 
                            ? 'bg-amber-500/10 text-amber-500 border-amber-500/20' 
                            : 'bg-slate-500/10 text-slate-400 border-slate-500/20';

                        return (
                          <tr key={idx} className={`hover:bg-emerald-500/[0.03] transition-colors`}>
                            <td className="p-3 font-mono font-bold text-emerald-500">{t.codItem}</td>
                            <td className="p-3">
                              <div className="font-bold uppercase line-clamp-1">{t.desc}</div>
                              <div className="text-[10px] opacity-60 font-mono uppercase">{t.fab}</div>
                            </td>
                            <td className="p-3 font-mono text-[11px] opacity-80 uppercase">{t.grupo}</td>
                            <td className="p-3 text-center font-mono font-black">{t.origem}</td>
                            <td className="p-3 text-center font-mono font-black text-emerald-500">{t.destino}</td>
                            <td className="p-3 text-right font-mono font-bold tabular-nums">{t.qtdTransferir.toLocaleString('pt-BR')}</td>
                            <td className="p-3 text-right font-mono tabular-nums">{t.movDestino2026.toLocaleString('pt-BR')}</td>
                            <td className="p-3 text-right font-mono tabular-nums">{t.saldoDestino.toLocaleString('pt-BR')}</td>
                            <td className="p-3 text-center">
                              <span className={`px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wider border ${badgeColor}`}>
                                {t.prioridade}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {displayedTransfers.length < filteredTransfers.length && (
                <div className="pt-4 text-center">
                  <button
                    onClick={() => setDisplayCount(prev => prev + 100)}
                    className={`px-6 py-2.5 rounded-xl font-bold text-xs uppercase border transition-all ${isDark ? 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-200' : 'bg-slate-100 border-slate-300 hover:bg-slate-200 text-slate-700'}`}
                  >
                    Mostrar mais 100 registros...
                  </button>
                </div>
              )}
            </div>

            {/* "Sem Destino" Section */}
            {filteredSemDestino.length > 0 && (
              <div className={`p-6 rounded-2xl border ${isDark ? 'bg-[#15262B] border-slate-800' : 'bg-white border-slate-200 shadow-sm'} space-y-4`}>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-tight text-amber-500">Itens Sem Destino na Região</h3>
                    <p className="text-[11px] opacity-70 font-mono">Itens parados em estoque que não encontraram filial de destino com giro na mesma região</p>
                  </div>
                  <span className="px-3 py-1 rounded-lg bg-amber-500/10 text-amber-500 font-mono text-xs font-bold border border-amber-500/20">
                    {filteredSemDestino.length} registros
                  </span>
                </div>

                <div className="overflow-x-auto max-h-60 overflow-y-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className={`sticky top-0 z-10 ${isDark ? 'bg-[#0E1B1F]' : 'bg-slate-100'}`}>
                      <tr className="border-b border-slate-700/30 font-mono opacity-80 uppercase text-[10px]">
                        <th className="p-3">Região</th>
                        <th className="p-3">Item</th>
                        <th className="p-3">Descrição / Fabricante</th>
                        <th className="p-3">Grupo</th>
                        <th className="p-3 text-center">Filial</th>
                        <th className="p-3 text-right">Saldo Físico</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-700/20">
                      {filteredSemDestino.map((sd, idx) => (
                        <tr key={idx} className="hover:bg-amber-500/[0.03]">
                          <td className="p-3 font-mono font-bold">{sd.regiao}</td>
                          <td className="p-3 font-mono font-bold text-amber-500">{sd.codItem}</td>
                          <td className="p-3">
                            <div className="font-bold uppercase">{sd.desc}</div>
                            <div className="text-[10px] opacity-60 font-mono uppercase">{sd.fab}</div>
                          </td>
                          <td className="p-3 font-mono text-[11px] opacity-80 uppercase">{sd.grupo}</td>
                          <td className="p-3 text-center font-mono font-black">{sd.filial}</td>
                          <td className="p-3 text-right font-mono font-bold text-amber-500 tabular-nums">{sd.saldoFisico.toLocaleString('pt-BR')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Rules & Business Logic Modal */}
      <AnimatePresence>
        {showRulesModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowRulesModal(false)}
              className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className={`w-full max-w-2xl p-8 rounded-3xl border ${isDark ? 'bg-[#15262B] border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-800'} relative z-10 shadow-2xl space-y-6`}
            >
              <div className="flex items-center justify-between border-b border-slate-700/30 pb-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-500">
                    <Info className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="text-base font-black uppercase tracking-tight">Regras de Negócio & Legenda</h2>
                    <p className="text-xs opacity-70 font-mono">Parâmetros do motor de transferência de estoque</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowRulesModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-500/10 hover:bg-slate-500/20 transition-all"
                >
                  Fechar
                </button>
              </div>

              <div className="space-y-4 text-xs leading-relaxed opacity-90 font-mono">
                <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 space-y-2">
                  <h4 className="font-bold uppercase text-emerald-500">Critério de Elegibilidade</h4>
                  <p>Item entra na transferência quando tem <strong>saldo físico &gt; 0</strong> e <strong>Mov. 2026 = 0</strong> na origem, e outra filial da mesma região teve movimentação em 2026.</p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-500/10 border border-slate-700/30 space-y-2">
                  <h4 className="font-bold uppercase">Definição de Destino & Regiões</h4>
                  <ul className="list-disc pl-4 space-y-1">
                    <li><strong>Destino:</strong> Filial da região com maior Mov. 2026 (em caso de empate, menor saldo).</li>
                    <li><strong>SP:</strong> Matriz (Franca) ⇄ Pedregulho.</li>
                    <li><strong>MG:</strong> As 6 filiais (CAP, CLA, DEL, IBI, ITA, STA) transferem entre si.</li>
                    <li><strong>Qtd a Transferir:</strong> Saldo Físico − Reserva.</li>
                  </ul>
                </div>

                <div className="p-4 rounded-2xl bg-slate-500/10 border border-slate-700/30 space-y-2">
                  <h4 className="font-bold uppercase">Classificação de Prioridade</h4>
                  <ul className="list-disc pl-4 space-y-1">
                    <li><strong className="text-rose-500">Alta:</strong> Destino sem saldo em estoque.</li>
                    <li><strong className="text-amber-500">Média:</strong> Saldo do destino menor que a movimentação de 2026 do destino.</li>
                    <li><strong className="text-slate-400">Baixa:</strong> Demais casos.</li>
                  </ul>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
