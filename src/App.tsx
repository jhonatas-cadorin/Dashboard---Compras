/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import * as XLSX from 'xlsx';
import { 
  Upload, 
  BarChart3, 
  LayoutDashboard, 
  AlertCircle, 
  RefreshCcw, 
  FileSpreadsheet, 
  Users, 
  LogIn,
  ClipboardList, 
  History,
  Package,
  ChevronRight,
  Filter,
  X,
  Maximize2,
  Minimize2,
  TrendingDown,
  TrendingUp,
  ShoppingCart,
  DollarSign,
  Clock,
  ArrowUpRight,
  ArrowDownRight,
  FileText,
  Box,
  Hash,
  FilePlus,
  CheckCircle2,
  EyeOff,
  Sparkles,
  Tag,
  ChevronLeft,
  Zap,
  ShieldCheck,
  BrainCircuit,
  AlertTriangle,
  Workflow,
  Terminal,
  FileDown,
  Share2,
  ArrowRight,
  Eye,
  Quote,
  Activity,
  ChevronDown,
  Plus,
  Cpu,
  BarChart2,
  PackageSearch,
  Sun,
  Moon,
  MapPin,
  RefreshCw,
  Ghost,
  Archive,
  Layers,
  Network,
  LayoutGrid,
  TableProperties,
  Search,
  ArrowRightLeft,
  Building2,
  PieChart,
  Settings,
  Printer,
  Trash2,
  Factory,
  Mail,
  Send,
  Check,
  MessageSquare,
  Phone,
  Calendar
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

import { AuthProvider, useAuth } from './lib/AuthContext';
import UsersManagement from './components/UsersManagement';
import AuditLogs from './components/AuditLogs';

type Module = 'dashboard' | 'predictive' | 'transfers' | 'purchases' | 'settings' | 'users' | 'audit' | 'logs' | 'permissions' | 'integrations';

const MONTH_NAMES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Cell,
  LineChart,
  Line,
  ComposedChart,
  AreaChart,
  Area
} from 'recharts';
import { DashboardData, PurchaseRecord, AppMode } from './types';
import { processFile, formatCurrency, formatFullCurrency } from './utils/processFile';

const GOOGLE_DRIVE_FILE_ID = "1hS4LpPqSavyxsK_B1PBiCxMcKnpNYyIT";
const CSV_URL = `https://drive.google.com/uc?export=download&id=${GOOGLE_DRIVE_FILE_ID}`;

/**
 * Normalizes and processes CSV or XLSX data from Google Drive
 */
async function carregarPlanilha(): Promise<DashboardData | null> {
  const CACHE_KEY = 'cortex_drive_cache_v1';
  console.log("Iniciando carregamento da planilha do Google Drive...");
  
  try {
    const tryFetch = async (url: string) => {
      try {
        const proxyUrl = `/api/proxy-drive?url=${encodeURIComponent(url)}`;
        console.log(`Buscando via proxy: ${proxyUrl.substring(0, 50)}...`);
        const response = await fetch(proxyUrl);
        
        if (!response.ok) {
          let errorInfo = "";
          try {
            const errorJson = await response.json();
            errorInfo = errorJson.error || JSON.stringify(errorJson);
          } catch (e) {
            errorInfo = response.statusText;
          }
          console.error(`Status de erro na resposta do proxy (${response.status}): ${errorInfo}`);
          return null;
        }
        
        const contentType = response.headers.get('content-type') || '';
        const arrayBuffer = await response.arrayBuffer();

        // If it looks like HTML, it's probably a Google Drive landing page/error/login
        if (contentType.includes('text/html')) {
          const text = new TextDecoder().decode(arrayBuffer);
          if (text.trim().toLowerCase().startsWith('<!doctype html') || text.trim().toLowerCase().startsWith('<html')) {
            console.warn("Recebido HTML em vez de Planilha. Verifique se o arquivo está público e se o link está correto. URL:", url);
            return null;
          }
        }
        
        return arrayBuffer;
      } catch (e: any) {
        console.error(`Erro de rede ao tentar buscar no proxy para URL ${url}:`, e.message);
        return null;
      }
    };

    // Priority 1: Google Sheets Export (More reliable for shared docs)
    const sheetsUrl = `https://docs.google.com/spreadsheets/d/${GOOGLE_DRIVE_FILE_ID}/export?format=xlsx&t=${Date.now()}`;
    let buffer = await tryFetch(sheetsUrl);

    // Priority 2: Direct UC Download (Fallback)
    if (!buffer) {
      console.log("Tentando fallback para UC download link...");
      buffer = await tryFetch(`${CSV_URL}&t=${Date.now()}`);
    }

    if (!buffer) {
      // Try to return from cache if fetch fails
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        console.log("Falha na rede - carregando do cache local");
        return JSON.parse(cached);
      }
      throw new Error("Erro ao baixar planilha do Google Drive. Verifique se o arquivo está público (Qualquer pessoa com o link).");
    }

    console.log("Planilha recebida com sucesso. Tamanho:", buffer.byteLength, "bytes");

    const workbook = XLSX.read(buffer, { type: 'array' });
    console.log("Workbook lido. Abas encontradas:", workbook.SheetNames);
    
    let bestData: any[] = [];
    let usedSheet = "";

    // Tentativa de encontrar a melhor aba (a que tem mais dados úteis)
    for (const sheetName of workbook.SheetNames) {
      const worksheet = workbook.Sheets[sheetName];
      const sheetData = XLSX.utils.sheet_to_json(worksheet, { defval: "" }) as any[];
      
      // Prioriza abas que parecem conter dados (pelo nome)
      const nameLower = sheetName.toLowerCase();
      const isDataSheet = nameLower.includes('dado') || nameLower.includes('estoq') || 
                          nameLower.includes('prod') || nameLower.includes('mov') || 
                          nameLower.includes('geral') || nameLower.includes('itens');
      
      if (isDataSheet && sheetData.length > 5) {
        bestData = sheetData;
        usedSheet = sheetName;
        break; 
      }

      if (sheetData.length > bestData.length) {
        bestData = sheetData;
        usedSheet = sheetName;
      }
    }

    if (bestData.length === 0) {
      console.warn("Nenhum dado encontrado em nenhuma aba da planilha.");
      return null;
    }

    console.log(`Usando aba: "${usedSheet}" com ${bestData.length} linhas.`);

    const targetWorksheet = workbook.Sheets[usedSheet];
    // Encontrar os cabeçalhos reais (procurar linha com Código e Descrição)
    let headerRowIdx = -1;
    const rawData = XLSX.utils.sheet_to_json(targetWorksheet, { header: 1, defval: "" }) as any[][];
    
    for (let r = 0; r < Math.min(rawData.length, 20); r++) {
      const row = rawData[r].map(v => String(v || '').toLowerCase().trim());
      const hasCod = row.some(c => c.includes('cod') || c.includes('material') || c.includes('item'));
      const hasDesc = row.some(c => c.includes('desc') || c.includes('item') || c.includes('produto'));
      if (hasCod && hasDesc) {
        headerRowIdx = r;
        break;
      }
    }

    let saldoColIdx = -1;
    let fallbackSaldoIdx = -1;
    if (headerRowIdx >= 0) {
      const headerRowCells = rawData[headerRowIdx] || [];
      for (let c = 0; c < headerRowCells.length; c++) {
        const cellVal = String(headerRowCells[c] || '').toLowerCase().trim()
          .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]/g, '_')
          .replace(/_+/g, '_')
          .replace(/^_+|_+$/g, '');
        
        if (cellVal === 'saldo_atual_fisico' || cellVal === 'saldo' || cellVal === 'estoque' || 
            cellVal === 'qtd' || cellVal === 'quantidade' || cellVal === 'saldo_atual' || 
            cellVal === 'estoque_atual' || cellVal.includes('fisico') || cellVal === 'saldo_fisico') {
          saldoColIdx = c;
          break;
        }
        if (cellVal.includes('saldo') || cellVal.includes('estoque') || cellVal.includes('qtd')) {
          fallbackSaldoIdx = c;
        }
      }
      if (saldoColIdx === -1 && fallbackSaldoIdx !== -1) {
        saldoColIdx = fallbackSaldoIdx;
      }
    }

    const sheetData = XLSX.utils.sheet_to_json(targetWorksheet, { 
      defval: "",
      range: headerRowIdx >= 0 ? headerRowIdx : 0
    }) as any[];
    
    // Normalização agressiva de cabeçalhos
    const normalizedData = sheetData.map(row => {
      const newRow: any = { _original: row };
      const keys = Object.keys(row);
      
      keys.forEach((key, index) => {
        // Remove acentos, caracteres especiais e espaços para facilitar o match
        const normKey = key.toLowerCase().trim()
          .normalize("NFD").replace(/[\u0300-\u036f]/g, "") 
          .replace(/[^a-z0-9]/g, '_') 
          .replace(/_+/g, '_') 
          .replace(/^_+|_+$/g, ''); 
        
        if (normKey) newRow[normKey] = row[key];
        // Mapeamento por posição (fallback se os nomes falharem)
        newRow[`col_${index}`] = row[key];
      });
      return newRow;
    });

    if (normalizedData.length > 0) {
      console.log("Colunas normalizadas identificadas:", Object.keys(normalizedData[0]).filter(k => !k.startsWith('_') && !k.startsWith('col_')));
    }

    // Helper para extrair numero de strings formatadas
    const parseNum = (v: any) => {
      if (typeof v === 'number') return v;
      if (v === null || v === undefined || v === "") return 0;
      if (typeof v === 'string') {
        const cleaned = v.replace(/[R$\s.]/g, '').replace(',', '.');
        const num = parseFloat(cleaned);
        return isNaN(num) ? 0 : num;
      }
      return parseFloat(v) || 0;
    };

    // Helper to parse month index and year from a key
    const parseMonthAndYear = (key: string): { monthIndex: number; year: number } | null => {
      if (!key) return null;
      let normKey = key.toLowerCase().trim()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "");

      // 1. Check for Excel Serial Dates
      const num = Number(normKey);
      if (!isNaN(num) && num >= 44000 && num <= 49000 && Number.isInteger(num)) {
        const dateObj = new Date((num - 25569) * 86400 * 1000);
        if (!isNaN(dateObj.getTime())) {
          return { monthIndex: dateObj.getUTCMonth(), year: dateObj.getUTCFullYear() };
        }
      }

      // 2. Check for standard Date parsing if it looks like a full Date string
      if (normKey.includes(' gmt') || normKey.includes(' utc')) {
        const parsedDate = new Date(key);
        if (!isNaN(parsedDate.getTime())) {
          const year = parsedDate.getFullYear();
          if (year >= 2020 && year <= 2035) {
            return { monthIndex: parsedDate.getMonth(), year };
          }
        }
      }

      // 3. Try to parse purely numeric dates with separators (e.g. 01/25, 01/01/25, 2025-01-01)
      const cleanKey = normKey.replace(/[-.\s]/g, '/');
      const parts = cleanKey.split('/').filter(p => p.length > 0);
      const allNumeric = parts.length > 0 && parts.every(p => /^\d+$/.test(p));

      if (allNumeric) {
        if (parts.length === 3) {
          const p1 = parseInt(parts[0], 10);
          const p2 = parseInt(parts[1], 10);
          let p3 = parseInt(parts[2], 10);
          
          if (p1 >= 2020 && p1 <= 2035) {
            if (p2 >= 1 && p2 <= 12) {
              return { monthIndex: p2 - 1, year: p1 };
            }
          }
          
          if (p3 < 100) p3 += 2000;
          if (p3 >= 2020 && p3 <= 2035) {
            let month = -1;
            if (p1 > 12 && p2 >= 1 && p2 <= 12) {
              month = p2;
            } else if (p2 > 12 && p1 >= 1 && p1 <= 12) {
              month = p1;
            } else if (p1 >= 1 && p1 <= 12 && p2 >= 1 && p2 <= 12) {
              month = p2;
            }
            if (month >= 1 && month <= 12) {
              return { monthIndex: month - 1, year: p3 };
            }
          }
        } else if (parts.length === 2) {
          const p1 = parseInt(parts[0], 10);
          const p2 = parseInt(parts[1], 10);
          
          if (p1 >= 2020 && p1 <= 2035 && p2 >= 1 && p2 <= 12) {
            return { monthIndex: p2 - 1, year: p1 };
          }
          if (p2 >= 2020 && p2 <= 2035 && p1 >= 1 && p1 <= 12) {
            return { monthIndex: p1 - 1, year: p2 };
          }
          
          let yr1 = p1;
          let yr2 = p2;
          if (yr1 < 100) yr1 += 2000;
          if (yr2 < 100) yr2 += 2000;
          
          if (yr2 >= 2020 && yr2 <= 2035 && p1 >= 1 && p1 <= 12) {
            return { monthIndex: p1 - 1, year: yr2 };
          } else if (yr1 >= 2020 && yr1 <= 2035 && p2 >= 1 && p2 <= 12) {
            return { monthIndex: p2 - 1, year: yr1 };
          }
        }
      }

      // 4. Text-based month names detection
      const monthTerms = [
        { index: 11, names: ['dezembro', 'dez', 'december', 'dec', 'mes_12', 'm12'] },
        { index: 10, names: ['novembro', 'nov', 'november', 'mes_11', 'm11'] },
        { index: 9, names: ['outubro', 'out', 'october', 'oct', 'mes_10', 'm10'] },
        { index: 8, names: ['setembro', 'set', 'september', 'sep', 'mes_9', 'm9'] },
        { index: 7, names: ['agosto', 'ago', 'august', 'aug', 'mes_8', 'm8'] },
        { index: 6, names: ['julho', 'jul', 'july', 'jul', 'mes_7', 'm7'] },
        { index: 5, names: ['junho', 'jun', 'june', 'mes_6', 'm6'] },
        { index: 4, names: ['maio', 'mai', 'may', 'mes_5', 'm5'] },
        { index: 3, names: ['abril', 'abr', 'april', 'apr', 'mes_4', 'm4'] },
        { index: 2, names: ['marco', 'mar', 'march', 'mes_3', 'm3'] },
        { index: 1, names: ['fevereiro', 'fev', 'february', 'feb', 'mes_2', 'm2'] },
        { index: 0, names: ['janeiro', 'jan', 'january', 'mes_1', 'm1'] }
      ];

      let foundMonthIndex = -1;
      for (const term of monthTerms) {
        for (const name of term.names) {
          const hasExactWord = normKey === name || 
                               normKey.startsWith(name + '_') || 
                               normKey.startsWith(name + '/') || 
                               normKey.startsWith(name + ' ') || 
                               normKey.startsWith(name + '-') || 
                               normKey.endsWith('_' + name) || 
                               normKey.endsWith('/' + name) || 
                               normKey.endsWith('-' + name) || 
                               normKey.includes('_' + name + '_') || 
                               normKey.includes('/' + name + '/') ||
                               normKey.includes('-' + name + '-') ||
                               (normKey.includes(name) && !normKey.includes('media') && !normKey.includes('meta'));
          
          if (hasExactWord) {
            foundMonthIndex = term.index;
            break;
          }
        }
        if (foundMonthIndex !== -1) break;
      }

      if (foundMonthIndex === -1) return null;

      const matchYear4 = normKey.match(/(?:^|[^0-9])(202[4-9]|203[0-5])(?:$|[^0-9])/);
      if (matchYear4) {
        return { monthIndex: foundMonthIndex, year: parseInt(matchYear4[1], 10) };
      }

      const matchYear2 = normKey.match(/(?:^|[^0-9])(2[4-9]|3[0-5])(?:$|[^0-9])/);
      if (matchYear2) {
        return { monthIndex: foundMonthIndex, year: 2000 + parseInt(matchYear2[1], 10) };
      }

      return { monthIndex: foundMonthIndex, year: null as any };
    };

    const globalDetectedYearsSet = new Set<number>();
    if (normalizedData.length > 0) {
      Object.keys(normalizedData[0]).forEach(key => {
        const parsed = parseMonthAndYear(key);
        if (parsed && parsed.year !== null) {
          globalDetectedYearsSet.add(parsed.year);
        }
      });
    }
    const availableYears = globalDetectedYearsSet.size > 0 
      ? Array.from(globalDetectedYearsSet).sort() 
      : [2025];

    const inventoryRecords = normalizedData.map((r, index) => {
       // Mapeamento extensivo de aliases + Fallback por posição
       const saldo = parseNum(r.saldo_atual_fisico || r.saldo || r.estoque || r.qtd || r.quantidade || r.saldo_atual || r.estoque_atual || r.col_2 || r.col_3);
       const media = parseNum(r.media || r.media_mensal || r.venda_media || r.saida_media || r.col_4 || r.col_5);
       const total_mov = parseNum(r.total_mov || r.movimento_12m || r.venda_12m || r.total_vendas || r.col_6);
       
       // Meses
       const meses = [
         parseNum(r.jan || r.janeiro || r.mes_1 || r.m1), 
         parseNum(r.fev || r.fevereiro || r.mes_2 || r.m2), 
         parseNum(r.mar || r.marco || r.mes_3 || r.m3), 
         parseNum(r.abr || r.abril || r.mes_4 || r.m4),
         parseNum(r.mai || r.maio || r.mes_5 || r.m5), 
         parseNum(r.jun || r.junho || r.mes_6 || r.m6), 
         parseNum(r.jul || r.julho || r.mes_7 || r.m7), 
         parseNum(r.ago || r.agosto || r.mes_8 || r.m8),
         parseNum(r.set || r.setembro || r.mes_9 || r.m9), 
         parseNum(r.out || r.outubro || r.mes_10 || r.m10), 
         parseNum(r.nov || r.novembro || r.mes_11 || r.m11), 
         parseNum(r.dez || r.dezembro || r.mes_12 || r.m12)
       ];

       // Meses by Year
       const mesesByYear: Record<number, number[]> = {};
       availableYears.forEach(yr => {
         mesesByYear[yr] = Array(12).fill(0);
       });

       Object.keys(r).forEach(key => {
         const parsed = parseMonthAndYear(key);
         if (parsed) {
           let yr = parsed.year;
           if (yr === null) {
             yr = availableYears[0] || 2025;
           }
           if (!mesesByYear[yr]) {
             mesesByYear[yr] = Array(12).fill(0);
           }
           mesesByYear[yr][parsed.monthIndex] = parseNum(r[key]);
         }
       });

       // Re-populate meses array with the sum across all years in mesesByYear
       for (let i = 0; i < 12; i++) {
         let sum = 0;
         Object.keys(mesesByYear).forEach(yrStr => {
           const yr = parseInt(yrStr, 10);
           sum += mesesByYear[yr][i] || 0;
         });
         meses[i] = sum;
       }

       // Fallback for default year if mesesByYear is still empty
       const defaultYear = availableYears[0] || 2025;
       if (!mesesByYear[defaultYear]) {
         mesesByYear[defaultYear] = [...meses];
       } else {
         const sumY = mesesByYear[defaultYear].reduce((a, b) => a + b, 0);
         if (sumY === 0) {
           mesesByYear[defaultYear] = [...meses];
         }
       }

       // Codigo e Descrição mais flexíveis
       const cod = String(r.n_do_item || r.n_item || r.cod || r.codigo || r.sku || r.ref || r.referencia || r.id || r.col_0 || '').trim();
       const desc = String(r.descricao_do_item || r.descricao || r.desc || r.descr || r.item || r.produto || r.nome || r.col_1 || 'N/I').trim();

       // Filtra linhas vazias ou de cabeçalho
       if ((!cod || cod === "0") && (desc === 'N/I' || desc === "" || desc.toLowerCase().includes('descricao'))) return null;

       const total_calc = total_mov || (meses.reduce((a, b) => a + b, 0)) || (media * 12);
       const media_calc = media || (total_calc / 12);
       const coverage = media_calc > 0 ? saldo / media_calc : (saldo > 0 ? 99 : 0);

       const statusText = String(r.criterio || r.status || r.situacao || '').toUpperCase();
       
       const normalizeCrit = (s: string, saldo: number, totalMov: number, coverage: number) => {
          if (totalMov === 0 && saldo === 0) return 'OK';
          if (totalMov === 0 && saldo > 0) return 'SEM_MOVIMENTO';
          if (saldo <= 0 && totalMov > 0) return 'URGENTE';
          if (saldo > totalMov && totalMov > 0) return 'ESTOQUE_ALTO';
          if (coverage <= 1.0) return 'COMPRAR_JA';
          if (coverage <= 2.0) return 'COMPRAR_BREVE';
          return 'OK';
       };

       const custo = parseNum(r.custo || r.vlr_custo || r.preco_custo || r.valor_custo);
       const preco = parseNum(r.preco || r.vlr_venda || r.tabela || r.valor_venda);
       const num_cat_fab = String(
         r.n_do_catalogo_do_fabricante ||
         r.num_cat_fab ||
         r.n_cat_fab ||
         r.num_cat ||
         r.n_cat ||
         r.cat_fab ||
         r.cat_fabricante ||
         r.catalogo ||
         r.num_catalogo ||
         r.catalogo_fabricante ||
         r.num_cat_fabricante ||
         r.num_catalogo_fabricante ||
         r.cod_fabricante ||
         r.ref_fabricante ||
         r.part_number ||
         r.partnumber ||
         r.p_n ||
         r.cod_fab ||
         r.codigo_fabricante ||
         r.referencia_fabricante ||
         r.n_catalogo ||
         r.col_7 ||
         ''
       ).trim();

       return {
         cod: cod || `S-${Math.random().toString(36).substr(2, 5)}`,
         num_cat_fab,
         desc,
         curva: String(r.curva_abc || r.curva || r.abc || r.classe || '').toUpperCase().slice(0, 1),
         filial: String(r.nome_da_filial || r.filial || r.unidade || r.loja || 'GERAL').toUpperCase(),
         grupo: String(r.grupo_de_itens || r.grupo_de_item || r.grupo || r.familia || r.categoria || 'OUTROS').toUpperCase(),
         fab: String(r.nome_do_fabricante || r.fabricante || r.marca || r.fornecedor || r.fab || 'N/I').toUpperCase(),
         un: String(r.un || r.unidade_medida || r.um || 'UN').toUpperCase(),
         saldo,
         media: media_calc,
         total_mov: total_calc,
         cobertura: parseNum(r.cobertura || coverage),
         meses_com_mov: meses.filter(m => m > 0).length,
         mov3: meses.slice(-3).reduce((a, b) => a + b, 0),
         custo,
         preco,
         valor_ruptura: ((saldo <= 0 && total_calc > 0) ? (media_calc * (preco || custo || 0)) : 0),
         capital_parado: ((saldo > total_calc && total_calc > 0) ? (saldo * custo) : 0),
         saldoTransferivel: Math.max(0, saldo - total_calc),
         sugestao: parseNum(r.sugestao || r.sugestao_compra || Math.max(0, (media_calc * 2) - saldo)),
         criterio: normalizeCrit(statusText, saldo, total_calc, coverage),
         meses,
         t1: meses.slice(0, 3).reduce((a, b) => a + b, 0),
         t2: meses.slice(3, 6).reduce((a, b) => a + b, 0),
         t3: meses.slice(6, 9).reduce((a, b) => a + b, 0),
         t4: meses.slice(9, 12).reduce((a, b) => a + b, 0),
         sheetName: usedSheet,
         sheetRowIdx: headerRowIdx + index + 2,
         mesesByYear,
         sheetColIdx: saldoColIdx
       };
    }).filter((r): r is any => r !== null); 

    console.log(`Processamento concluído. ${inventoryRecords.length} registros válidos encontrados.`);

    // --- ABC Classification Logic ---
    const sortedByMov = [...inventoryRecords].sort((a, b) => b.total_mov - a.total_mov);
    const globalTotalMov = sortedByMov.reduce((acc, rs) => acc + (rs.total_mov || 0), 0);
    let cumulativeMov = 0;

    sortedByMov.forEach(rs => {
      // Analyze ABC automatically as requested
      cumulativeMov += (rs.total_mov || 0);
      if (globalTotalMov > 0) {
        const pct = (cumulativeMov / globalTotalMov) * 100;
        // Classe A: 80% Top, B: 15% (80-95%), C: 5% (95-100%)
        if (pct <= 80) rs.curva = 'A';
        else if (pct <= 95) rs.curva = 'B';
        else rs.curva = 'C';
      } else {
        rs.curva = 'C';
      }
    });

    if (inventoryRecords.length === 0) {
      console.error("DEBUG - Cabeçalhos brutos da primeira linha:", Object.keys(bestData[0] || {}));
      console.error("Nenhum registro válido foi encontrado. Verifique se os nomes das colunas na planilha são mapeáveis (ex: Codigo, Produto, Saldo, etc).");
      return null;
    }

    const filiais = [...new Set(inventoryRecords.map(r => r.filial))].sort();
    const groups = [...new Set(inventoryRecords.map(r => r.grupo))].sort();
    const fabs = [...new Set(inventoryRecords.map(r => r.fab))].sort();

    const result: DashboardData = {
      mode: 'missing_items',
      filename: 'Google Drive Spreadsheet',
      rowCount: inventoryRecords.length,
      filiais,
      groups,
      fabs,
      availableYears,
      inventoryRecords
    };

    // Cache successfully parsed data
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(result));
    } catch (e) {
      console.warn("Storage quota exceeded, cache ignored.");
    }

    return result;
  } catch (error) {
    console.error("Erro carregarPlanilha:", error);
    // Try to return from cache if error occurs
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached) return JSON.parse(cached);
    return null;
  }
}

// Utility to clean filial names according to user preference
const cleanFilialName = (name: string) => {
  if (!name) return '';
  const cleaned = name
    .replace(/COOPERATIVA DE CAFEICULTORES E AGROPECUARISTAS/gi, '')
    .replace(/REDE COOXUPÉ\s*-\s*/gi, '')
    .replace(/COOXUPE\s*-\s*/gi, '')
    .trim();
    
  // If it has a hyphen, the part after it is usually the human-friendly name
  const parts = cleaned.split(' - ');
  if (parts.length > 1) {
    return parts[1].trim().toUpperCase();
  }
  
  // Fallback for simple hyphen
  const simpleParts = cleaned.split('-');
  if (simpleParts.length > 1 && simpleParts[0].length <= 5) {
    return simpleParts[1].trim().toUpperCase();
  }

  return cleaned.toUpperCase();
};

const getBranchId = (name: string) => {
  if (!name) return 'GERAL';
  // Use everything before " - " for unique identification if present, otherwise just trim and upper
  return name.split(' - ')[0].split('-')[0].trim().toUpperCase();
};

type Screen = 'selection' | 'upload' | 'processing' | 'dashboard' | 'error';

function fmtBRLSimple(v: number) {
  if (v >= 1000000) return `${(v / 1000000).toFixed(1)}M`;
  if (v >= 1000) return `${(v / 1000).toFixed(0)}k`;
  return v.toString();
}

/** 
 * Utility to remove accents and special characters for fuzzy/robust search 
 */
function normalizeString(str: string): string {
  if (!str) return '';
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}


function ItemDetailModal({ 
  item, 
  data, 
  onClose,
  theme,
  selectedFiliais = [],
  filterAno = '',
  addToCart,
  removeFromCart,
  isItemInCart,
  cartItems,
  allBranches = [],
  setCartItems,
  onOpenTransfers
}: { 
  item: any, 
  data: DashboardData, 
  onClose: () => void,
  theme: 'light' | 'dark',
  selectedFiliais?: string[],
  filterAno?: string,
  addToCart: (item: any, qty: number, sourceFilial?: string, forcePurchase?: boolean, autoSplit?: boolean) => void,
  removeFromCart: (key: string) => void,
  isItemInCart: (cod: string, filial: string) => boolean,
  cartItems: any,
  allBranches?: { code: string, fullName: string }[],
  setCartItems?: React.Dispatch<React.SetStateAction<Record<string, any>>>,
  onOpenTransfers?: () => void
}) {
  const sourceCode = item.filial ? item.filial.split(' - ')[0].trim() : '';

  const computedAllBranches = useMemo(() => {
    if (allBranches && allBranches.length > 0) return allBranches;
    if (!data?.inventoryRecords) return [];
    const map = new Map<string, string>();
    data.inventoryRecords.forEach((ir: any) => {
      if (!ir.filial) return;
      const code = ir.filial.split(' - ')[0].trim();
      if (code && !map.has(code)) {
        map.set(code, ir.filial);
      }
    });
    return Array.from(map.entries()).map(([code, fullName]) => ({ code, fullName }));
  }, [allBranches, data]);

  const availableDestinations = useMemo(() => {
    return computedAllBranches.filter(b => b.code !== sourceCode);
  }, [computedAllBranches, sourceCode]);

  const [globalTransferQty, setGlobalTransferQty] = useState<number>(() => {
    return item.suggestedPurchase > 0 ? item.suggestedPurchase : (item.saldo > 0 ? item.saldo : 1);
  });

  const [destSelections, setDestSelections] = useState<Record<string, { selected: boolean, qty: number }>>(() => {
    const initial: Record<string, { selected: boolean, qty: number }> = {};
    const defaultQty = item.suggestedPurchase > 0 ? item.suggestedPurchase : (item.saldo > 0 ? item.saldo : 1);
    availableDestinations.forEach((b, idx) => {
      initial[b.code] = { selected: false, qty: defaultQty };
    });
    return initial;
  });

  const handleToggleBranch = (code: string) => {
    setDestSelections(prev => {
      const current = prev[code] || { selected: false, qty: 0 };
      const nextSelected = !current.selected;
      const defaultQty = globalTransferQty > 0 ? globalTransferQty : 1;
      return {
        ...prev,
        [code]: {
          selected: nextSelected,
          qty: nextSelected ? (current.qty > 0 ? current.qty : defaultQty) : 0
        }
      };
    });
  };

  const handleBranchQtyChange = (code: string, newQty: number) => {
    setDestSelections(prev => ({
      ...prev,
      [code]: {
        selected: newQty > 0 ? true : (prev[code]?.selected || false),
        qty: Math.max(0, newQty)
      }
    }));
  };

  const handleDistributeEqually = () => {
    const selectedCodes = Object.entries(destSelections).filter(([_, v]) => (v as any).selected).map(([k]) => k);
    if (selectedCodes.length === 0) return;
    const share = Math.max(1, Math.floor(globalTransferQty / selectedCodes.length));
    setDestSelections(prev => {
      const updated = { ...prev };
      selectedCodes.forEach(code => {
        updated[code] = { selected: true, qty: share };
      });
      return updated;
    });
  };

  const totalAllocated = (Object.values(destSelections) as { selected: boolean, qty: number }[]).reduce((acc, v) => acc + (v.selected ? Number(v.qty || 0) : 0), 0);
  const countSelected = Object.values(destSelections).filter((v: any) => v.selected && v.qty > 0).length;

  const handleConfirmTransfer = () => {
    if (countSelected === 0) {
      alert("Selecione pelo menos uma filial de destino e defina a quantidade.");
      return;
    }

    if (totalAllocated <= 0) {
      alert("A quantidade total a transferir deve ser maior que zero.");
      return;
    }

    const newEntries: Record<string, any> = {};
    const successDetails: string[] = [];

    Object.entries(destSelections).forEach(([code, dataBranch]: [string, any]) => {
      if (dataBranch.selected && dataBranch.qty > 0) {
        const branchObj = availableDestinations.find(b => b.code === code);
        const destFullName = branchObj?.fullName || `${code} - NÚCLEO`;

        const destRecord = (data?.inventoryRecords || []).find(
          (ir: any) => ir.cod === item.cod && (
            ir.filial.startsWith(code) || 
            getBranchId(ir.filial) === getBranchId(code) || 
            cleanFilialName(ir.filial) === cleanFilialName(destFullName)
          )
        ) || {
          ...item,
          filial: destFullName,
          saldo: 0,
          total_mov: 0
        };

        const cartKey = `${item.cod}-${destRecord.filial}-${sourceCode}`;
        newEntries[cartKey] = {
          item: {
            ...destRecord,
            sourceSaldo: item.saldo
          },
          qty: dataBranch.qty,
          sourceFilial: item.filial,
          reason: item.total_mov === 0 ? 'Transferência - Item Sem Movimentação' : 'Transferência entre Unidades'
        };

        successDetails.push(`${dataBranch.qty} ${item.un || 'UN'} → Núcleo ${code}`);
      }
    });

    if (setCartItems) {
      setCartItems(prev => ({
        ...prev,
        ...newEntries
      }));
    }

    alert(`✅ Transferência adicionada com sucesso!\n\nItem: #${item.cod} - ${item.desc}\nOrigem: ${cleanFilialName(item.filial)}\n\nDestinos:\n• ${successDetails.join('\n• ')}\n\nOs itens foram adicionados à lista de transferências.`);
    
    onClose();
  };

  const networkOptions = useMemo(() => {
    const rawOptions = (data.inventoryRecords || [])
      .filter(r => r.cod === item.cod && r.filial.split(' - ')[0] !== item.filial.split(' - ')[0]);

    return rawOptions.map((rOriginal: any) => {
      let r = { ...rOriginal };
      if (filterAno && r.mesesByYear && r.mesesByYear[parseInt(filterAno, 10)]) {
        const yearInt = parseInt(filterAno, 10);
        r.meses = r.mesesByYear[yearInt];
        r.total_mov = r.meses.reduce((a: number, b: number) => a + b, 0);
        r.saldoTransferivel = Math.max(0, r.saldo - r.total_mov);
      } else if (!filterAno && r.mesesByYear) {
        const years = Object.keys(r.mesesByYear).map(y => parseInt(y, 10));
        if (years.length > 0) {
          const sumMeses = Array(12).fill(0);
          years.forEach(yr => {
            const yrMeses = r.mesesByYear![yr];
            if (yrMeses) {
              for (let m = 0; m < 12; m++) {
                sumMeses[m] += yrMeses[m] || 0;
              }
            }
          });
          r.meses = sumMeses;
          r.total_mov = r.meses.reduce((a: number, b: number) => a + b, 0);
          r.saldoTransferivel = Math.max(0, r.saldo - r.total_mov);
        }
      }
      return r;
    }).filter(r => r.saldoTransferivel > 0)
      .sort((a, b) => b.saldoTransferivel - a.saldoTransferivel);
  }, [data.inventoryRecords, item, filterAno]);

  const chartColors = useMemo(() => ({
    stroke: theme === 'dark' ? "#3b82f6" : "#1d4ed8",
    grid: theme === 'dark' ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)",
    text: theme === 'dark' ? "#9ca3af" : "#334155",
    tooltipBg: theme === 'dark' ? "#1f2937" : "#ffffff",
    tooltipText: theme === 'dark' ? "#f9fafb" : "#0f172a"
  }), [theme]);

  const stats = [
    { label: 'Saldo Atual', value: item.saldo.toLocaleString(), sub: item.un, icon: Package, color: 'text-brand-blue' },
    { label: 'Movimento 12M', value: (item.total_mov || 0).toLocaleString(), sub: 'un', icon: RefreshCcw, color: 'text-brand-purple' },
    { label: 'Média Mensal', value: ((item.total_mov || 0) / 12).toFixed(1), sub: 'un/mês', icon: Activity, color: 'text-brand-cyan' },
    { label: 'Necessidade (4m)', value: (item.suggestedPurchase || 0).toLocaleString(), sub: 'sugestão', icon: ShoppingCart, color: 'text-brand-orange' },
    { label: 'Cobertura', value: (item.cobertura || 0).toFixed(1), sub: 'meses', icon: Cpu, color: (item.cobertura || 0) < 1 ? 'text-brand-red' : 'text-brand-green' },
  ];

  const [recommendation, setRecommendation] = useState<string>(item.recommendation || 'Gerando recomendação inteligente...');
  const [loadingAI, setLoadingAI] = useState(false);
  const [selectedBranch, setSelectedBranch] = useState<any>(null);
  const [localQty, setLocalQty] = useState<number>(item.suggestedPurchase || 1);

  const selectedBranchesRecords = useMemo(() => {
    if (!selectedFiliais || selectedFiliais.length === 0) return [];
    const filtered = (data.inventoryRecords || []).filter(r => 
      r.cod === item.cod && 
      selectedFiliais.includes(r.filial)
    );

    return filtered.map((rOriginal: any) => {
      let r = { ...rOriginal };
      if (filterAno && r.mesesByYear && r.mesesByYear[parseInt(filterAno, 10)]) {
        const yearInt = parseInt(filterAno, 10);
        r.meses = r.mesesByYear[yearInt];
        r.total_mov = r.meses.reduce((a: number, b: number) => a + (b || 0), 0);
        r.media = r.total_mov / 12;
        r.cobertura = r.media > 0 ? r.saldo / r.media : (r.saldo > 0 ? 99 : 0);
      } else if (!filterAno && r.mesesByYear) {
        const years = Object.keys(r.mesesByYear).map(y => parseInt(y, 10));
        if (years.length > 0) {
          const sumMeses = Array(12).fill(0);
          years.forEach(yr => {
            const yrMeses = r.mesesByYear![yr];
            if (yrMeses) {
              for (let m = 0; m < 12; m++) {
                sumMeses[m] += yrMeses[m] || 0;
              }
            }
          });
          r.meses = sumMeses;
          r.total_mov = r.meses.reduce((a: number, b: number) => a + (b || 0), 0);
          r.media = r.total_mov / 12;
          r.cobertura = r.media > 0 ? r.saldo / r.media : (r.saldo > 0 ? 99 : 0);
        }
      }
      return r;
    });
  }, [data.inventoryRecords, item.cod, selectedFiliais, filterAno]);

  useEffect(() => {
    if (!item.recommendation && !loadingAI) {
      setLoadingAI(true);
      fetch('/api/ai/recommendation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item })
      })
      .then(res => {
        if (!res.ok) {
          throw new Error('Serviço de IA indisponível tempórariamente.');
        }
        return res.json();
      })
      .then(data => {
        setRecommendation(data.recommendation || 'Não foi possível gerar uma recomendação no momento.');
      })
      .catch(err => {
        console.error('AI Fetch Error:', err);
        // Robust front-end semantic heuristic fallback if the backend completely fails or isn't reachable
        const desc = item.desc || 'item';
        const status = item.statusSignal || '';
        const curva = item.curva || 'C';
        const cobertura = parseFloat(item.cobertura) || 0;
        
        let localFallback = `Estoque equilibrado. Cobertura de ${cobertura.toFixed(1)} meses. Giro dentro do previsto para este item.`;
        if (status === 'RUPTURA') {
          localFallback = `Alerta de ruptura para ${desc}! Priorizar transferência imediata de outras filiais ou solicitar nova compra de urgência.`;
        } else if (status === 'EXCESSO') {
          localFallback = `Estoque em excesso detectado (${cobertura.toFixed(1)} meses). Suspender novos pedidos e focar na transferência para filiais necessitadas.`;
        } else if (status === 'CRITICO') {
          localFallback = `Giro de estoque crítico. Cobertura muito baixa (${cobertura.toFixed(1)} meses). Efetuar transferência urgente das filiais parcerias.`;
        } else if (curva === 'A') {
          localFallback = `Item estratégico Curva A. Manter nível ideal e programar reposição preventiva para evitar paradas operacionais.`;
        } else if (status === 'SAUDAVEL') {
          localFallback = `Item com estoque equilibrado. Manter acompanhamento regular de consumo sem necessidade de intervenção imediata.`;
        }
        setRecommendation(localFallback);
      })
      .finally(() => setLoadingAI(false));
    }
  }, [item]);

  return (
    <div 
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/40 dark:bg-black/80 backdrop-blur-md" 
      onClick={onClose}
    >
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="bg-brand-container border border-brand-border w-full max-w-4xl max-h-[85vh] overflow-hidden rounded-[2rem] shadow-2xl flex flex-col premium-glass"
        onClick={e => e.stopPropagation()}
      >
        {/* Compact Executive Header */}
        <div className="flex items-start md:items-center justify-between px-8 py-5 border-b border-brand-border bg-black/[0.02] dark:bg-black/20">
          <div className="flex items-start md:items-center gap-5 flex-1 min-w-0 mr-4">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-sm shadow-sm border shrink-0 ${
              item.curva === 'A' ? 'bg-brand-purple text-white border-purple-400/20' :
              item.curva === 'B' ? 'bg-brand-blue text-white border-blue-400/20' :
              'bg-black/5 dark:bg-black/40 border-brand-border text-brand-text-secondary'
            }`}>
              {item.curva}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-3 mb-0.5">
                <span className="text-[9px] font-black text-brand-text-secondary opacity-40 uppercase tracking-widest font-mono">CODE: #{item.cod}</span>
                {item.num_cat_fab && (
                  <>
                    <div className="h-1 w-1 rounded-full bg-brand-border hidden sm:block" />
                    <span className="text-[9px] font-black text-brand-blue uppercase tracking-widest font-mono bg-brand-blue/10 px-2 py-0.5 rounded border border-brand-blue/20">
                      CATÁLOGO FAB: {item.num_cat_fab}
                    </span>
                  </>
                )}
                <div className="h-1 w-1 rounded-full bg-brand-border hidden sm:block" />
                <span className="text-[9px] font-black text-brand-blue uppercase tracking-widest font-mono">
                  {cleanFilialName(item.filial)}
                </span>
              </div>
              <h2 className="text-base md:text-[20px] font-black text-brand-text-primary leading-tight break-words py-1 select-all" title={item.desc}>{item.desc}</h2>
            </div>
          </div>
          <div className="flex items-center gap-4">
             <div className="hidden md:flex gap-2">
                {item.statusSignal && (
                  <span className="px-3 py-1 rounded-full bg-brand-blue/10 text-brand-blue text-[8px] font-black uppercase tracking-wider border border-brand-blue/20">
                    {item.statusSignal}
                  </span>
                )}
             </div>
             <button 
                onClick={onClose}
                className="p-2 hover:bg-black/5 dark:hover:bg-white/5 rounded-xl transition-colors text-brand-text-secondary hover:text-brand-text-primary"
              >
                <X className="w-5 h-5" />
              </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar">
          {/* Mini Cards Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {stats.map((stat, idx) => (
              <div key={idx} className="bg-brand-card dark:bg-brand-card/30 border border-brand-border dark:border-white/5 p-3.5 rounded-2xl flex flex-col hover:border-brand-blue/20 transition-all group shadow-sm">
                 <div className="flex justify-between items-start mb-2">
                    <span className="text-[7px] font-black text-brand-text-secondary uppercase tracking-[0.1em] font-mono opacity-80 dark:opacity-60">{stat.label}</span>
                    <stat.icon className={`w-3.5 h-3.5 ${stat.color} opacity-60 dark:opacity-40 group-hover:opacity-100 transition-opacity`} />
                 </div>
                 <div className="flex items-baseline gap-1">
                    <span className={`text-[17px] font-black tracking-tight ${stat.color}`}>{stat.value}</span>
                    <span className="text-[8px] font-black text-brand-text-secondary uppercase opacity-30 truncate">{stat.sub}</span>
                 </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Chart Area */}
            <div className="lg:col-span-12 xl:col-span-7 bg-brand-card dark:bg-brand-card/20 border border-brand-border rounded-[1.5rem] p-5 shadow-sm">
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-[9px] font-black text-brand-text-secondary uppercase tracking-widest flex items-center gap-2">
                   <BarChart2 className="w-3.5 h-3.5 text-brand-blue" />
                   Evolução Histórica (12 Meses) — {selectedBranch ? cleanFilialName(selectedBranch.filial) : cleanFilialName(item.filial)}
                </h3>
                {selectedBranch && (
                  <button 
                    onClick={() => setSelectedBranch(null)}
                    className="text-[9px] font-black text-brand-blue uppercase tracking-widest hover:underline hover:brightness-110 active:scale-95 transition-all"
                  >
                    Ver Origem ({cleanFilialName(item.filial)})
                  </button>
                )}
              </div>
              <div className="h-[180px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={(selectedBranch ? selectedBranch.meses : item.meses)?.map((v: number, i: number) => ({ name: MONTH_NAMES[i], value: v })) || []}>
                    <defs>
                      <linearGradient id="detailHist" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={selectedBranch ? "#10b981" : "#3b82f6"} stopOpacity={0.2}/>
                        <stop offset="95%" stopColor={selectedBranch ? "#10b981" : "#3b82f6"} stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} vertical={false} />
                    <XAxis 
                       dataKey="name" 
                       axisLine={false} 
                       tickLine={false} 
                       tick={{ fill: chartColors.text, fontSize: 8, fontWeight: 700 }}
                    />
                    <YAxis hide />
                    <Tooltip 
                       contentStyle={{ backgroundColor: chartColors.tooltipBg, border: `1px solid ${chartColors.grid}`, borderRadius: '12px', color: chartColors.tooltipText }}
                       itemStyle={{ color: chartColors.tooltipText, fontSize: '10px', fontWeight: 700 }}
                    />
                    <Area 
                       type="monotone" 
                       dataKey="value" 
                       stroke={selectedBranch ? "#10b981" : chartColors.stroke} 
                       strokeWidth={2}
                       fillOpacity={1} 
                       fill="url(#detailHist)" 
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Network Area */}
            <div className="lg:col-span-12 xl:col-span-5 bg-brand-card dark:bg-brand-card/20 border border-brand-border rounded-[1.5rem] p-5 shadow-sm flex flex-col">
              <h3 className="text-[9px] font-black text-brand-text-secondary uppercase tracking-widest mb-5 flex items-center gap-2">
                 <Zap className="w-3.5 h-3.5 text-brand-green" />
                 Oportunidade na Rede (CLIQUE PARA VER GRÁFICO)
              </h3>
              <div className="flex-1 space-y-2 overflow-y-auto max-h-[180px] pr-2 custom-scrollbar">
                {networkOptions.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full opacity-40 dark:opacity-30 text-center py-4">
                    <PackageSearch className="w-6 h-6 mb-2" />
                    <span className="text-[8px] font-black uppercase tracking-widest">Sem saldo integrado</span>
                  </div>
                ) : (
                  <React.Fragment>
                    {networkOptions.map((opt, i) => {
                      const isSelected = selectedBranch?.filial === opt.filial;
                      return (
                        <button 
                          key={i} 
                          type="button"
                          onClick={() => {
                            setSelectedBranch(prev => prev?.filial === opt.filial ? null : opt);
                          }}
                          className={`w-full flex justify-between items-center px-3 py-2.5 rounded-xl border transition-all text-left group ${
                            isSelected 
                              ? 'border-brand-blue bg-brand-blue/[0.04] dark:bg-brand-blue/[0.08] shadow-sm' 
                              : 'border-brand-border dark:border-white/5 bg-brand-bg/40 dark:bg-white/5 hover:border-brand-green/30 hover:bg-brand-hover dark:hover:bg-white/[0.05]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <div className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center transition-colors ${
                              isSelected ? 'border-brand-blue bg-brand-blue' : 'border-brand-border'
                            }`}>
                              {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                            </div>
                            <span className="text-[10px] font-bold text-brand-text-primary uppercase">{cleanFilialName(opt.filial)}</span>
                          </div>
                          <div className="flex items-center gap-1.5 min-w-[60px] justify-end font-mono">
                             <span className="text-xs font-black text-brand-green">{opt.saldoTransferivel.toLocaleString()}</span>
                             <span className="text-[7px] font-black text-brand-text-secondary opacity-40 dark:opacity-30 uppercase">{opt.un}</span>
                          </div>
                        </button>
                      );
                    })}
                  </React.Fragment>
                )}
              </div>
              {networkOptions.length > 0 && (
                <div className="mt-4 pt-3 border-t border-brand-border flex justify-between items-center">
                  <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-[0.1em] opacity-50 dark:opacity-40">Total Transferível</span>
                  <div className="flex items-baseline gap-1 text-brand-text-primary font-black">
                     <span className="text-base tracking-tighter">{networkOptions.reduce((acc, curr) => acc + curr.saldoTransferivel, 0).toLocaleString()}</span>
                     <span className="text-[8px] uppercase opacity-50 dark:opacity-40">{item.un}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* AI Recommendation Section */}
          <div className="p-5 rounded-2xl bg-brand-blue/[0.03] border border-brand-blue/10 relative overflow-hidden group">
             <div className="absolute top-0 right-0 p-4 opacity-[0.03] group-hover:scale-110 transition-transform">
                <Sparkles className="w-12 h-12 text-brand-blue" />
             </div>
             <div className="flex items-start gap-4 relative z-10">
                <div className="w-10 h-10 bg-brand-blue/5 rounded-xl flex items-center justify-center shrink-0 border border-brand-blue/20">
                  {loadingAI ? <RefreshCw className="w-5 h-5 text-brand-blue animate-spin" /> : <ShieldCheck className="w-5 h-5 text-brand-blue" />}
                </div>
                <div>
                  <h4 className="text-[8px] font-black text-brand-blue uppercase tracking-[0.2em] font-mono mb-1.5 flex items-center gap-1.5">
                    <Cpu className="w-3 h-3" /> ESTRATÉGIA RECOMENDADA
                  </h4>
                  <p className={`text-sm font-medium text-brand-text-primary italic leading-snug transition-opacity duration-500 ${loadingAI ? 'opacity-40' : 'opacity-90'}`}>
                    "{recommendation}"
                  </p>
                </div>
             </div>
          </div>

          {/* Movimentação das Filiais Selecionadas no Filtro */}
          <AnimatePresence>
            {selectedBranchesRecords.length > 0 && (
              <motion.div 
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.3 }}
                className="p-5 rounded-2xl bg-brand-purple/[0.03] border border-brand-purple/20 space-y-4 relative overflow-hidden group"
              >
                <div className="flex justify-between items-center">
                  <h4 className="text-[10px] font-black text-brand-purple uppercase tracking-[0.2em] font-mono flex items-center gap-1.5">
                    <Activity className="w-4 h-4" /> MOVIMENTAÇÃO DAS FILIAIS DO FILTRO
                  </h4>
                  <span className="text-[8px] font-black bg-brand-purple/10 text-brand-purple px-2 py-0.5 rounded-full uppercase tracking-wider font-mono">
                    {selectedBranchesRecords.length} filiais ativas
                  </span>
                </div>

                <div className="space-y-4 max-h-[350px] overflow-y-auto pr-1 custom-scrollbar">
                  {selectedBranchesRecords.map((br, index) => (
                    <div 
                      key={index} 
                      className="p-4 rounded-xl bg-white/5 dark:bg-black/20 border border-brand-border dark:border-white/5 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2 border-b border-brand-border dark:border-white/5 pb-2">
                        <span className="text-[10px] font-black text-brand-text-primary dark:text-white uppercase font-mono">
                          {cleanFilialName(br.filial)}
                        </span>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[9px] font-bold text-brand-text-secondary uppercase">
                          <span>Estoque: <strong className="text-brand-text-primary dark:text-white font-black">{br.saldo.toLocaleString()} {br.un}</strong></span>
                          <span>Média: <strong className="text-brand-text-primary dark:text-white font-black">{(br.media || 0).toFixed(1)}/mês</strong></span>
                          <span>Cobertura: <strong className={`${br.cobertura < 1 ? 'text-brand-red' : 'text-brand-green'} font-black`}>{(br.cobertura || 0).toFixed(1)} meses</strong></span>
                        </div>
                      </div>
                      
                      {/* Monthly columns */}
                      <div className="overflow-x-auto custom-scrollbar">
                        <div className="flex gap-1.5 pb-1 min-w-[550px] justify-between">
                          {MONTH_NAMES.map((name, i) => {
                            const val = br.meses?.[i] || 0;
                            return (
                              <div key={i} className="flex-1 min-w-[40px] text-center bg-white/5 dark:bg-black/10 py-1.5 rounded-lg border border-brand-border/10">
                                <div className="text-[7px] font-black text-brand-text-secondary/55 uppercase font-mono">{name}</div>
                                <div className={`text-[9px] font-black mt-0.5 ${val > 0 ? 'text-brand-purple' : 'text-brand-text-secondary opacity-30'}`}>
                                  {val.toLocaleString()}
                                </div>
                              </div>
                            );
                          })}
                          <div className="flex-1 min-w-[50px] text-center bg-brand-purple/10 dark:bg-brand-purple/20 py-1.5 rounded-lg border border-brand-purple/30">
                            <div className="text-[7px] font-black text-brand-purple uppercase font-mono">ANUAL</div>
                            <div className="text-[9px] font-black mt-0.5 text-brand-purple font-mono">
                              {(br.meses?.reduce((a: number, b: number) => a + (b || 0), 0) || 0).toLocaleString()}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Detailed Selected Branch Movement Section */}
          <AnimatePresence>
            {selectedBranch && (
              <motion.div 
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.3 }}
                className="p-5 rounded-2xl bg-brand-green/[0.03] border border-brand-green/20 relative overflow-hidden group space-y-4"
              >
                <div className="flex justify-between items-center">
                  <h4 className="text-[10px] font-black text-brand-green uppercase tracking-[0.2em] font-mono flex items-center gap-1.5">
                    <Activity className="w-4 h-4" /> MOVIMENTAÇÃO DETALHADA — {cleanFilialName(selectedBranch.filial)}
                  </h4>
                  <button 
                    onClick={() => setSelectedBranch(null)}
                    className="text-[9px] font-black text-brand-red uppercase tracking-widest hover:underline hover:brightness-110 active:scale-95 transition-all flex items-center gap-1"
                  >
                    <X className="w-3 h-3" /> Limpar Filtro
                  </button>
                </div>

                {/* Sub-KPIs grid of the selected branch */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-white/5 dark:bg-black/10 p-3 rounded-xl border border-brand-border dark:border-white/5">
                  <div className="flex flex-col">
                    <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-wider">Estoque Atual</span>
                    <span className="text-sm font-black text-brand-text-primary dark:text-white">
                      {selectedBranch.saldo.toLocaleString()} <span className="text-[9px] font-bold text-brand-text-secondary">{selectedBranch.un}</span>
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-wider">Movimentação 12M</span>
                    <span className="text-sm font-black text-brand-text-primary dark:text-white">
                      {selectedBranch.total_mov.toLocaleString()} <span className="text-[9px] font-bold text-brand-text-secondary">{selectedBranch.un}</span>
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-wider">Média Mensal</span>
                    <span className="text-sm font-black text-brand-text-primary dark:text-white">
                      {(selectedBranch.media || 0).toFixed(1)} <span className="text-[9px] font-bold text-brand-text-secondary">{selectedBranch.un}/mês</span>
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-wider">Cobertura</span>
                    <span className="text-sm font-black text-brand-text-primary dark:text-white">
                      {(selectedBranch.cobertura || 0).toFixed(1)} <span className="text-[9px] font-bold text-brand-text-secondary">meses</span>
                    </span>
                  </div>
                </div>

                {/* Monthly details of selected branch */}
                <div className="overflow-x-auto custom-scrollbar">
                  <div className="flex gap-2 pb-1 min-w-[600px] justify-between">
                    {MONTH_NAMES.map((name, i) => {
                      const val = selectedBranch.meses?.[i] || 0;
                      return (
                        <div key={i} className="flex-1 min-w-[45px] text-center bg-white/5 dark:bg-black/20 py-2 rounded-lg border border-brand-border dark:border-white/5">
                          <div className="text-[8px] font-black text-brand-text-secondary/60 uppercase font-mono">{name}</div>
                          <div className={`text-[10px] font-black mt-1 ${val > 0 ? 'text-brand-green' : 'text-brand-text-secondary opacity-40'}`}>
                            {val.toLocaleString()}
                          </div>
                        </div>
                      );
                    })}
                    <div className="flex-1 min-w-[55px] text-center bg-brand-green/10 dark:bg-brand-green/20 py-2 rounded-lg border border-brand-green/30">
                      <div className="text-[8px] font-black text-brand-green uppercase font-mono">ANUAL</div>
                      <div className="text-[10px] font-black mt-1 text-brand-green font-mono">
                        {(selectedBranch.meses?.reduce((a: number, b: number) => a + (b || 0), 0) || 0).toLocaleString()}
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Options for multi-branch transfer in product history modal */}
          <div className="p-6 rounded-2xl bg-brand-green/[0.03] dark:bg-brand-green/[0.05] border border-brand-green/20 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-brand-green/20 text-brand-green rounded-xl flex items-center justify-center border border-brand-green/30 shrink-0">
                  <RefreshCcw className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-[11px] font-black text-brand-green uppercase tracking-[0.2em] font-mono">
                    SOLICITAR TRANSFERÊNCIA ENTRE FILIAIS
                  </h4>
                  <p className="text-[10px] font-bold text-brand-text-secondary opacity-80">
                    Escolha as filiais de destino e quantidades para enviar a partir de <strong className="text-brand-text-primary dark:text-white">{cleanFilialName(item.filial)}</strong>:
                  </p>
                </div>
              </div>

              {countSelected > 0 && (
                <button
                  type="button"
                  onClick={handleDistributeEqually}
                  className="px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider bg-brand-green/10 text-brand-green hover:bg-brand-green hover:text-white border border-brand-green/30 transition-all self-start sm:self-auto cursor-pointer"
                >
                  Distribuir Igualmente ({globalTransferQty})
                </button>
              )}
            </div>

            {/* Branch Selection Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {availableDestinations.map((b) => {
                const sel = destSelections[b.code] || { selected: false, qty: 0 };
                const isSelected = sel.selected;
                const currentBranchQty = sel.qty;

                const destRec = (data?.inventoryRecords || []).find(
                  (ir: any) => ir.cod === item.cod && (
                    ir.filial.startsWith(b.code) || 
                    getBranchId(ir.filial) === getBranchId(b.code) || 
                    cleanFilialName(ir.filial) === cleanFilialName(b.fullName)
                  )
                );
                const destSaldo = destRec ? destRec.saldo : 0;

                return (
                  <div
                    key={b.code}
                    onClick={() => handleToggleBranch(b.code)}
                    className={`p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                      isSelected
                        ? 'border-brand-green bg-brand-green/10 dark:bg-brand-green/20 shadow-md ring-1 ring-brand-green/50'
                        : 'border-brand-border/40 dark:border-white/10 bg-white/50 dark:bg-black/20 hover:border-brand-green/40'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}} // Driven by parent div click
                          className="w-4 h-4 rounded text-brand-green focus:ring-brand-green accent-brand-green cursor-pointer"
                        />
                        <span className="text-xs font-black uppercase text-brand-text-primary dark:text-white">
                          Núcleo {b.code}
                        </span>
                      </div>
                      <span className="text-[9px] font-mono text-brand-text-secondary">
                        Saldo: <b className="text-brand-text-primary dark:text-white">{destSaldo}</b>
                      </span>
                    </div>

                    {isSelected && (
                      <div
                        className="flex items-center justify-between pt-2 border-t border-brand-green/20"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="text-[9px] font-black text-brand-green uppercase tracking-widest">Qtd a mandar:</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleBranchQtyChange(b.code, currentBranchQty - 1)}
                            className="w-6 h-6 rounded bg-brand-green/20 text-brand-green font-black text-xs hover:bg-brand-green hover:text-white transition-all flex items-center justify-center cursor-pointer"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min={1}
                            value={currentBranchQty}
                            onChange={(e) => handleBranchQtyChange(b.code, parseInt(e.target.value) || 0)}
                            className="w-14 text-center text-xs font-black bg-white dark:bg-black/60 border border-brand-green/40 rounded-lg py-0.5 outline-none focus:ring-1 focus:ring-brand-green text-brand-text-primary dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleBranchQtyChange(b.code, currentBranchQty + 1)}
                            className="w-6 h-6 rounded bg-brand-green/20 text-brand-green font-black text-xs hover:bg-brand-green hover:text-white transition-all flex items-center justify-center cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Action Bar inside Transfer Section */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-brand-green/20">
              <div className="text-xs text-brand-text-secondary font-bold">
                Total selecionado: <b className="text-brand-green font-black text-sm">{totalAllocated} {item.un || 'UN'}</b> para <b className="text-brand-text-primary dark:text-white">{countSelected} filial(ais)</b>
              </div>

              <button
                type="button"
                onClick={handleConfirmTransfer}
                disabled={countSelected === 0 || totalAllocated <= 0}
                className="w-full sm:w-auto px-6 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest text-white bg-brand-green hover:brightness-110 active:scale-95 transition-all shadow-lg shadow-brand-green/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <RefreshCcw className="w-4 h-4" /> Adicionar para Transferência
              </button>
            </div>
          </div>
        </div>

        <div className="px-8 py-4 border-t border-brand-border bg-black/[0.02] dark:bg-black/20 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex flex-col gap-0.5">
              <span className="text-[8px] font-bold text-brand-text-secondary uppercase tracking-widest opacity-60">Qtd. Desejada</span>
              <input 
                type="number"
                className="w-20 bg-white/50 dark:bg-black/40 border border-brand-border dark:border-white/5 rounded-xl px-2.5 py-1.5 text-xs font-black text-brand-text-primary dark:text-white focus:border-brand-blue outline-none transition-all shadow-sm"
                value={localQty}
                onChange={(e) => setLocalQty(Math.max(0, parseInt(e.target.value) || 0))}
              />
            </div>

            {isItemInCart(item.cod, item.filial) ? (
              <button 
                onClick={() => {
                  removeFromCart(`${item.cod}-${item.filial}`);
                }}
                className="px-6 h-[34px] bg-brand-red text-white rounded-xl text-[9px] font-black uppercase tracking-widest transition-all shadow-md hover:brightness-110 flex items-center gap-2"
              >
                <X className="w-3.5 h-3.5" /> Remover do Carrinho
              </button>
            ) : (
              <button 
                onClick={() => {
                  if (selectedBranch) {
                    // select item for transfer when filial is selected
                    addToCart(item, localQty, selectedBranch.filial);
                  } else {
                    // add item to purchase when it is to be purchased
                    addToCart(item, localQty, undefined, true);
                  }
                }}
                className={`px-6 h-[34px] text-white rounded-xl text-[9px] font-black uppercase tracking-widest transition-all shadow-md hover:brightness-110 flex items-center gap-2 ${
                  selectedBranch ? 'bg-brand-green' : 'bg-brand-blue'
                }`}
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                {selectedBranch ? `Adicionar Transferência (${cleanFilialName(selectedBranch.filial)})` : 'Adicionar Compra'}
              </button>
            )}
          </div>

          <div className="flex gap-2">
            <button 
              onClick={onClose}
              className="px-6 py-2 bg-black/5 dark:bg-white/5 border border-brand-border hover:bg-black/10 dark:hover:bg-white/10 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all text-brand-text-secondary"
            >
              Fechar Visualização
            </button>
            <button 
              onClick={onClose}
              className="px-8 py-2 bg-brand-blue text-white rounded-xl text-[9px] font-black uppercase tracking-widest transition-all shadow-md hover:brightness-110"
            >
              Exportar Análise
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

const CRIT_LABELS: Record<string, string> = {
  URGENTE: 'Ruptura',
  RUPTURA: 'Ruptura',
  COMPRAR_JA: 'Crítico',
  'REPOSIÇÃO': 'Reposição',
  COMPRAR_BREVE: 'Preventivo',
  OK: 'Saudável',
  'SAUDÁVEL': 'Saudável',
  ESTOQUE_ALTO: 'Excesso',
  EXCESSO: 'Excesso',
  SEM_MOVIMENTO: 'Sem Movimento',
  SEM_DEMANDA: 'Sem Demanda',
  'CRÍTICO': 'Risco Crítico',
  'MÉDIO': 'Risco Médio',
  'BAIXO': 'Risco Baixo'
};

const CRIT_COLORS_LIGHT: Record<string, string> = {
  URGENTE: '#b91c1c',       // Red 700 (High contrast)
  RUPTURA: '#b91c1c',       // Red 700
  COMPRAR_JA: '#b45309',     // Amber 700
  'REPOSIÇÃO': '#b45309',    // Amber 700
  COMPRAR_BREVE: '#0f766e',  // Teal 700
  OK: '#15803d',             // Green 700
  'SAUDÁVEL': '#15803d',     // Green 700
  ESTOQUE_ALTO: '#6d28d9',   // Purple 700
  EXCESSO: '#6d28d9',        // Purple 700
  SEM_MOVIMENTO: '#475569',  // Slate 600
  SEM_DEMANDA: '#64748b',    // Slate 500
  'CRÍTICO': '#be123c',      // Rose 700
  'MÉDIO': '#b45309',        // Amber 700
  'BAIXO': '#15803d'         // Green 700
};

const CRIT_COLORS_DARK: Record<string, string> = {
  URGENTE: '#f87171',       // Red 400
  RUPTURA: '#f87171',       // Red 400
  COMPRAR_JA: '#fbbf24',     // Amber 400
  'REPOSIÇÃO': '#fbbf24',    // Amber 400
  COMPRAR_BREVE: '#22d3ee',  // Cyan 400
  OK: '#34d399',             // Emerald 400
  'SAUDÁVEL': '#34d399',     // Emerald 400
  ESTOQUE_ALTO: '#a78bfa',   // Purple 400
  EXCESSO: '#a78bfa',        // Purple 400
  SEM_MOVIMENTO: '#94a3b8',  // Slate 400
  SEM_DEMANDA: '#94a3b8',    // Slate 400
  'CRÍTICO': '#fb7185',      // Rose 400
  'MÉDIO': '#fbbf24',        // Amber 400
  'BAIXO': '#34d399'         // Emerald 400
};

// Standard fallback color map for any un-themed references
const CRIT_COLORS = CRIT_COLORS_DARK;

const CRIT_ICONS: Record<string, any> = {
  URGENTE: AlertCircle,
  RUPTURA: AlertCircle,
  COMPRAR_JA: AlertTriangle,
  'REPOSIÇÃO': AlertTriangle,
  COMPRAR_BREVE: Clock,
  OK: CheckCircle2,
  'SAUDÁVEL': CheckCircle2,
  ESTOQUE_ALTO: TrendingUp,
  EXCESSO: TrendingUp,
  SEM_MOVIMENTO: EyeOff,
  SEM_DEMANDA: EyeOff,
  'CRÍTICO': AlertCircle,
  'MÉDIO': Activity,
  'BAIXO': CheckCircle2
};

function StatusPill({ status, theme }: { status: string, theme: 'light' | 'dark' }) {
  const normStatus = (status || '').toUpperCase();
  const label = CRIT_LABELS[normStatus] || status;
  const isDark = theme === 'dark';
  const colorMap = isDark ? CRIT_COLORS_DARK : CRIT_COLORS_LIGHT;
  const color = colorMap[normStatus] || (isDark ? '#a1a1aa' : '#71717a');
  const Icon = CRIT_ICONS[normStatus] || Activity;

  // Background is slightly more solid in light mode to provide depth and beautiful visual hierarchy
  const bgOpacity = isDark ? '15' : '12';
  const borderOpacity = isDark ? '30' : '20';

  return (
    <span 
      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-[0.1em] border shadow-sm transition-all hover:scale-105"
      style={{ 
        backgroundColor: `${color}${bgOpacity}`, 
        color: color, 
        borderColor: `${color}${borderOpacity}`
      }}
    >
      <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ backgroundColor: color }} />
      <Icon className="w-3 h-3" />
      {label}
    </span>
  );
}

function TransferStatusBadge({ label }: { label: string }) {
  if (!label || label === '-') return null;
  const isPartial = label.includes('Parcial') || label.includes('Compra');
  
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[8px] font-black uppercase tracking-widest border transition-all hover:brightness-110 cursor-default ${
      isPartial 
        ? 'bg-brand-orange/10 text-brand-orange border-brand-orange/20 shadow-orange-500/5' 
        : 'bg-brand-green/10 text-brand-green border-brand-green/20 shadow-green-500/5'
    }`}>
      {isPartial ? <RefreshCcw className="w-2.5 h-2.5" /> : <ShieldCheck className="w-2.5 h-2.5" />}
      {label}
    </span>
  );
}

function InventoryDashboardView({ 
  data, 
  filteredData,
  filters,
  setFilters,
  selectedFiliais,
  onToggleFilial,
  onClearFilials,
  theme,
  onExportExcel,
  onExportPDF,
  onPrint,
  activeModule,
  setActiveModule,
  viewType: propViewType,
  setViewType: propSetViewType,
  setData,
  filterAno = ''
}: { 
  data: DashboardData, 
  filteredData: any,
  filters: { filial: string, group: string, fab: string, criterio: string, search: string, abc: string },
  setFilters: { 
    setFilial: (v: string) => void, 
    setGroup: (v: string) => void, 
    setFab: (v: string) => void,
    setCriterio: (v: string) => void, 
    setSearch: (v: string) => void,
    setAbc: (v: string) => void
  },
  selectedFiliais: string[],
  onToggleFilial: (f: string) => void,
  onClearFilials: () => void,
  theme: 'light' | 'dark',
  onExportExcel: (items: any[], type: string) => void,
  onExportPDF: (items: any[], type: string) => void,
  onPrint: () => void,
  activeModule?: Module,
  setActiveModule?: (m: Module) => void,
  viewType?: 'grid' | 'table',
  setViewType?: (vt: 'grid' | 'table') => void,
  setData?: React.Dispatch<React.SetStateAction<DashboardData | null>>,
  filterAno?: string
}) {
  const [page, setPage] = useState(0);
  const [selectedItem, setSelectedItem] = useState<any | null>(null);
  const [desiredQtys, setDesiredQtys] = useState<Record<string, number>>({});

  const { loginWithGoogle, googleAccessToken } = useAuth();
  const [updateSheets, setUpdateSheets] = useState(true);

  const getColumnLetter = (colIndex: number): string => {
    let temp = colIndex;
    let letter = '';
    while (temp >= 0) {
      letter = String.fromCharCode((temp % 26) + 65) + letter;
      temp = Math.floor(temp / 26) - 1;
    }
    return letter;
  };

  const chartColors = useMemo(() => ({
    grid: theme === 'dark' ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)",
    text: theme === 'dark' ? "#9ca3af" : "#334155",
    tooltipBg: theme === 'dark' ? "#1f2937" : "#ffffff",
    tooltipText: theme === 'dark' ? "#f9fafb" : "#0f172a"
  }), [theme]);
  const perPage = 80;

  const transferableMap = filteredData?.inventory?.transferableMap || {};

  const getTransferFiliais = useCallback((r: any) => {
    const isSaida = r.transferDirection === 'SAIDA';
    const originRaw = isSaida ? r.filial : r.transferIdealFilial;
    const destRaw = isSaida ? r.transferIdealFilial : r.filial;

    const originName = cleanFilialName(originRaw || '');
    const destName = cleanFilialName(destRaw || '');
    
    const originSaldo = isSaida ? r.saldo : r.saldoDestino;
    const destSaldo = isSaida ? r.saldoDestino : r.saldo;

    return { originRaw, destRaw, originName, destName, originSaldo, destSaldo };
  }, []);
  
  // Reset page when filters change
  useEffect(() => {
    setPage(0);
  }, [filters]);

  if (!filteredData) {
    return (
      <div className="flex flex-col items-center justify-center p-20 text-center bg-brand-card/30 border border-brand-border/20 rounded-[3rem] backdrop-blur-3xl premium-glass premium-shadow">
        <div className="w-24 h-24 bg-brand-yellow/10 rounded-[2rem] flex items-center justify-center mb-8 glow-orange">
          <AlertCircle className="w-12 h-12 text-brand-yellow animate-pulse" />
        </div>
        <h3 className="text-3xl font-black mb-4 tracking-tighter text-brand-text-primary">DADOS INEXISTENTES</h3>
        <p className="text-brand-text-secondary max-w-sm mb-10 font-medium leading-relaxed opacity-80">
          A planilha carregada não possui a estrutura necessária para este modo de visualização. Verifique os títulos das colunas ou altere o tipo de dashboard.
        </p>
        <button 
          onClick={() => window.location.reload()}
          className="px-10 py-4 bg-brand-blue text-white rounded-2xl font-black tracking-widest hover:scale-105 active:scale-95 transition-all shadow-2xl shadow-brand-blue/20 flex items-center gap-3 group"
        >
          <RefreshCcw className="w-5 h-5 group-hover:rotate-180 transition-transform duration-700" /> RECARREGAR SISTEMA
        </button>
      </div>
    );
  }
  
  const { metrics } = filteredData;
  const {
    totalSaldo,
    totalMov,
    totalValorRuptura,
    totalCapitalExcesso,
    totalSemGiroValue,
    totalTransferableVolume,
    totalItemsCount,
    stockoutHighABC,
    uniqueItems,
    uniqueGroups,
    itemsInStockoutCount,
    excessCount,
    semGiroCount,
    filialAgg,
    totalSugestaoSemestre,
    avgCoverage,
    criticalFiliaisCount,
    transferableCount,
    lowMovCount
  } = metrics;

  // Insights Logic
  const insights = useMemo(() => {
    const list: { type: 'critical' | 'warn' | 'info' | 'success', text: string }[] = [];
    
    // Critical Concentration
    if (stockoutHighABC > 0) {
      list.push({ type: 'critical', text: `${stockoutHighABC} SKUs de curva A estão em ruptura crítica.` });
    }

    // Branch risk (we can use filteredData.metrics.filialAgg but wait, App calculated it)
    const stockoutByFilial = filialAgg; // simplified
    const topRisk = Object.entries(stockoutByFilial).sort((a, b) => (b[1] as number) - (a[1] as number))[0];
    if (topRisk) {
        // list.push({ type: 'warn', text: `Risco Concentrado: ${cleanFilialName(topRisk[0])} detém maior volume em estoque.` });
    }

    // Capital Imobilizado
    if (totalSemGiroValue > 0) {
      list.push({ type: 'warn', text: `Capital Imobilizado: ${formatCurrency(totalSemGiroValue)} em itens sem giro há > 12 meses.` });
    }
    
    // Efficiency
    const healthyCount = totalItemsCount - (itemsInStockoutCount + excessCount + semGiroCount);
    const efficiency = (totalItemsCount > 0 ? (healthyCount / totalItemsCount) * 100 : 0).toFixed(1);
    list.push({ type: 'info', text: `Eficiência de Estoque: ${efficiency}% da base operando em níveis saudáveis.` });

    return list;
  }, [metrics]);

  const monthlyData = useMemo(() => {
    const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    return months.map((name, i) => {
      const value = filteredData.filtered.reduce((acc: number, r: any) => acc + (r.meses[i] || 0), 0);
      return {
        name,
        value,
        average: totalItemsCount > 0 ? (totalMov / 12) : 0
      };
    });
  }, [filteredData.filtered, totalMov, totalItemsCount]);

  const topGrupos = useMemo(() => {
    const agg: Record<string, number> = {};
    filteredData.filtered.forEach((r: any) => {
      agg[r.grupo] = (agg[r.grupo] || 0) + r.total_mov;
    });
    return Object.entries(agg)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, value]) => ({ name, value }));
  }, [filteredData.filtered]);

  const COLORS = ['#8b5cf6', '#6366f1', '#06b6d4', '#10b981', '#f59e0b', '#ef4444'];

  const [viewMode, setViewModeInternal] = useState<'standard' | 'predictive' | 'strategic' | 'purchases' | 'transfers'>('standard');

  const setViewMode = (mode: 'standard' | 'predictive' | 'strategic' | 'purchases' | 'transfers') => {
    setViewModeInternal(mode);
    if (setActiveModule) {
      if (mode === 'standard') setActiveModule('dashboard');
      else if (mode === 'predictive') setActiveModule('predictive');
      else if (mode === 'transfers') setActiveModule('transfers');
      else if (mode === 'purchases') setActiveModule('purchases');
    }
  };

  useEffect(() => {
    if (activeModule === 'dashboard') {
      setViewModeInternal('standard');
    } else if (activeModule === 'predictive') {
      setViewModeInternal('predictive');
    } else if (activeModule === 'transfers') {
      setViewModeInternal('transfers');
    } else if (activeModule === 'purchases') {
      setViewModeInternal('purchases');
    }
  }, [activeModule]);

  const predictions = useMemo(() => {
    const base = filteredData?.filtered || [];
    let list = base;
    if (viewMode === 'predictive') {
      list = base.filter((r: any) => {
        const act = (['RUPTURA', 'REPOSIÇÃO'].includes(r.statusSignal) || (r.suggestedPurchase > 0 && r.statusSignal === 'SAUDÁVEL')) && r.total_mov > 0;
        return act;
      });
    }
    return [...list].sort((a: any, b: any) => {
      const descA = a.desc || '';
      const descB = b.desc || '';
      return descA.localeCompare(descB, 'pt-BR', { sensitivity: 'base' });
    });
  }, [filteredData?.filtered, viewMode]);

  const slice = predictions.slice(page * perPage, (page + 1) * perPage);
  const totalPages = Math.ceil(predictions.length / perPage);

  const maxTotalMov = useMemo(() => {
    if (predictions.length === 0) return 1;
    let max = 0;
    for (const r of predictions) {
      if (r.total_mov > max) max = r.total_mov;
    }
    return Math.max(max, 1);
  }, [predictions]);

  // Predictive Logic
  const currentMonthIdx = filteredData.currentMonthIdx || 0;

  const predictiveInsights = useMemo(() => {
    const list: string[] = [];
    if (predictions.length > 0) {
      list.push(`Analisando ${predictions.length.toLocaleString()} itens filtrados.`);
    }
    const totalSuggestedQty = predictions.reduce((acc: number, r: any) => acc + r.suggestedPurchase, 0);
    const criticalRuptureCount = predictions.filter((r: any) => r.statusSignal === 'RUPTURA').length;

    if (criticalRuptureCount > 0) list.push(`${criticalRuptureCount} itens com alto risco de ruptura nos próximos 30 dias.`);
    if (totalSuggestedQty > 0) list.push(`Total de ${totalSuggestedQty.toLocaleString()} unidades sugeridas para reposição.`);

    return list;
  }, [predictions]);

  const totalFilialSaldo = useMemo(() => Object.values(filialAgg).reduce((a: number, b: number) => a + (b as number), 0), [filialAgg]);
  
  const [localViewType, setLocalViewType] = useState<'grid' | 'table'>('table');
  const viewType = propViewType !== undefined ? propViewType : localViewType;
  const setViewType = propSetViewType !== undefined ? propSetViewType : setLocalViewType;
  const [cartItems, setCartItems] = useState<Record<string, { item: any, qty: number, sourceFilial?: string, reason?: string }>>({});
  const [transferModalItem, setTransferModalItem] = useState<{ item: any, qty?: number } | null>(null);
  const [transferSelection, setTransferSelection] = useState<{ item: any, qty: number, options: any[] } | null>(null);
  const [separationModal, setSeparationModal] = useState<{ isOpen: boolean, destBranch: string, email: string, phone: string } | null>(null);
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [isSendingEmail, setIsSendingEmail] = useState(false);

  // Formats WhatsApp message nicely for the destination manager
  const getWhatsAppMessage = (destBranch: string, items: any[]) => {
    let text = `*📦 Solicitação de Separação para Transferência*\n`;
    text += `*Destino:* _${destBranch}_\n\n`;
    text += `*Itens a Serem Separados:*\n`;
    
    items.forEach((it: any, idx: number) => {
      text += `*${idx + 1}.* ${it.desc}\n`;
      text += `   • *Código:* \`${it.cod}\`\n`;
      text += `   • *Qtd:* *${it.qty}* ${it.un || 'UN'}\n`;
      text += `   • *Origem:* ${it.source}\n`;
      text += `   • *Motivo:* ${it.reason}\n\n`;
    });
    
    text += `_Disparado pelo Cortex Inteligência Logística_`;
    return text;
  };

  const handleConfirmAndSend = async (method: 'email' | 'whatsapp' | 'pdf' | 'excel') => {
    if (!separationModal) return;
    const { destBranch, email, phone } = separationModal;
    
    if (method === 'email' && (!email || !email.includes('@'))) {
      alert('Por favor, informe um e-mail válido.');
      return;
    }

    setIsSendingEmail(true);

    let token = googleAccessToken;
    if (updateSheets) {
      if (!token) {
        const confirmConnect = window.confirm(
          "Você escolheu atualizar a planilha do Google Sheets. Para prosseguir, precisamos que você se conecte com sua conta Google. Deseja fazer login agora?"
        );
        if (confirmConnect) {
          try {
            token = await loginWithGoogle();
          } catch (loginErr: any) {
            alert(`Falha no login com o Google: ${loginErr.message || loginErr}. Prosseguindo com o envio sem atualização automática no Google Sheets.`);
          }
        } else {
          console.log("Sem permissão ou login do Google recusado pelo usuário.");
        }
      }
    }

    // Get all items in this group
    const itemsInGroup = groupedTransfers[destBranch] || [];
    
    const itemsPayload = itemsInGroup.map(r => ({
      cod: r.cod,
      desc: r.desc,
      qty: r.desiredQty,
      un: r.un,
      source: r.sourceFilial,
      reason: r.originReason || r.statusSignal || 'Reposição'
    }));

    let emailSentSuccessfully = false;
    let emailMessage = '';

    if (method === 'email') {
      const emailContent = {
        destination: destBranch,
        email: email,
        items: itemsPayload
      };

      try {
        const res = await fetch('/api/send-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(emailContent)
        });
        
        const resData = await res.json();
        if (!res.ok) {
          throw new Error(resData.error || 'Erro do servidor ao enviar e-mail');
        }
        emailSentSuccessfully = true;
        emailMessage = resData.message || `Solicitação de separação enviada com sucesso para ${email}!`;
      } catch (error: any) {
        console.error('Error sending email:', error);
        alert(`Erro ao tentar enviar e-mail de separação: ${error.message || error}.\n\nPara agilizar a operação você pode utilizar o botão "Confirmar e Enviar por WhatsApp", que envia sua lista de materiais instantaneamente.`);
        setIsSendingEmail(false);
        return;
      }
    } else if (method === 'pdf') {
      try {
        onExportPDF(itemsInGroup, 'Transferencia');
      } catch (err: any) {
        console.error("Erro ao gerar PDF:", err);
      }
    } else if (method === 'excel') {
      try {
        onExportExcel(itemsInGroup, 'Transferencia');
      } catch (err: any) {
        console.error("Erro ao gerar Excel:", err);
      }
    }

    // Se "updateSheets" estiver ativo, persistimos as alterações na planilha no Google Sheets via API de forma não-bloqueante
    let sheetsSuccessStr = "";
    if (updateSheets && token && data && data.inventoryRecords) {
      try {
        const batchUpdates: any[] = [];
        
        data.inventoryRecords.forEach((img: any) => {
          let newSaldo = img.saldo;
          let changed = false;
          
          itemsInGroup.forEach(r => {
            if (img.cod === r.cod) {
              const myFilialCode = img.filial.split(' - ')[0].trim();
              const cleanSourceCode = r.sourceFilial?.split(' - ')[0].trim();
              const cleanDestCode = r.filial?.split(' - ')[0].trim();
              
              const matchesSource = myFilialCode === cleanSourceCode;
              const matchesDest = myFilialCode === cleanDestCode;
              
              if (matchesSource) {
                newSaldo = Math.max(0, newSaldo - (r.desiredQty || 0));
                changed = true;
              } else if (matchesDest) {
                newSaldo = newSaldo + (r.desiredQty || 0);
                changed = true;
              }
            }
          });
          
          if (changed && img.sheetName && img.sheetRowIdx && img.sheetColIdx !== -1) {
            const rangeStr = `'${img.sheetName}'!${getColumnLetter(img.sheetColIdx)}${img.sheetRowIdx}`;
            batchUpdates.push({
              range: rangeStr,
              values: [[newSaldo]]
            });
          }
        });

        if (batchUpdates.length > 0) {
          console.log("Enviando atualizações para o Google Sheets:", batchUpdates);
          const sheetsRes = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${GOOGLE_DRIVE_FILE_ID}/values:batchUpdate`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${token}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              valueInputOption: 'USER_ENTERED',
              data: batchUpdates
            })
          });

          if (!sheetsRes.ok) {
            const errBody = await sheetsRes.text();
            console.error("Erro Google Sheets API:", errBody);
            sheetsSuccessStr = " (Nota: Ocorreu um erro ao atualizar a planilha no Google Sheets automaticamente. Por favor, verifique suas permissões.)";
          } else {
            sheetsSuccessStr = " E a planilha do Google Sheets foi atualizada automaticamente com as novas quantidades!";
            console.log("Sucesso ao atualizar planilha no Sheets API!");
          }
        }
      } catch (sheetsErr: any) {
        console.error("Erro ao tentar atualizar Google Sheets:", sheetsErr);
        sheetsSuccessStr = " (Nota: Ocorreu um erro ao conectar com o Google Sheets API para atualizar as quantidades.)";
      }
    }

    // Update inventory records stock levels (Movimentação física de estoque na planilha/dashboard)
    if (setData) {
      setData(prevData => {
        if (!prevData || !prevData.inventoryRecords) return prevData;
        const updatedRecords = prevData.inventoryRecords.map((img: any) => {
          let newSaldo = img.saldo;
          let changed = false;
          
          itemsInGroup.forEach(r => {
            if (img.cod === r.cod) {
              const myFilialCode = img.filial.split(' - ')[0].trim();
              const cleanSourceCode = r.sourceFilial?.split(' - ')[0].trim();
              const cleanDestCode = r.filial?.split(' - ')[0].trim();
              
              const matchesSource = myFilialCode === cleanSourceCode;
              const matchesDest = myFilialCode === cleanDestCode;
              
              if (matchesSource) {
                newSaldo = Math.max(0, newSaldo - (r.desiredQty || 0));
                changed = true;
              } else if (matchesDest) {
                newSaldo = newSaldo + (r.desiredQty || 0);
                changed = true;
              }
            }
          });
          
          if (changed) {
            return {
              ...img,
              saldo: newSaldo
            };
          }
          return img;
        });
        
        return {
          ...prevData,
          inventoryRecords: updatedRecords
        };
      });
    }

    // Remove individual items from cartItems (limpar a lista de transferência)
    setCartItems(prev => {
      const next = { ...prev };
      itemsInGroup.forEach(r => {
        if (r.cartKey && next[r.cartKey]) {
          delete next[r.cartKey];
        } else {
          const key1 = `${r.cod}-${r.filial}`;
          delete next[key1];
          Object.keys(next).forEach(k => {
            if (k.startsWith(`${key1}-`) && !k.includes("AUTO-PURCHASE")) {
              delete next[k];
            }
          });
        }
      });
      return next;
    });

    if (method === 'whatsapp') {
      const waText = getWhatsAppMessage(destBranch, itemsPayload);
      const cleanPhone = phone ? phone.replace(/\D/g, '') : '';
      const waUrl = cleanPhone 
        ? `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(waText)}`
        : `https://api.whatsapp.com/send?text=${encodeURIComponent(waText)}`;
      
      window.open(waUrl, '_blank');
      
      alert(`Quantidade atualizada nos estoques locais com sucesso!${sheetsSuccessStr}\n\nO WhatsApp com a mensagem formatada contendo a lista de ${itemsPayload.length} itens foi preparado e aberto em uma nova aba.`);
    } else if (method === 'pdf') {
      alert(`Lista de separação para ${destBranch} gerada em arquivo PDF com sucesso! Os estoques correspondentes foram atualizados e a lista foi limpa.${sheetsSuccessStr}`);
    } else if (method === 'excel') {
      alert(`Lista de separação para ${destBranch} gerada em planilha Excel com sucesso! Os estoques correspondentes foram atualizados e a lista foi limpa.${sheetsSuccessStr}`);
    } else {
      alert((emailMessage || `Solicitação de separação enviada com sucesso para ${destBranch} e e-mail ${email}! Os estoques correspondentes foram atualizados e os itens removidos da lista de transferências.`) + sheetsSuccessStr);
    }

    setSeparationModal(null);
    setIsSendingEmail(false);
  };

  useEffect(() => {
    if (transferSelection) {
      setSelectedSources([]);
    }
  }, [transferSelection]);

  const isItemInCart = useCallback((cod: string, filial: string) => {
    return `${cod}-${filial}` in cartItems || Object.keys(cartItems).some(k => k.startsWith(`${cod}-${filial}-`));
  }, [cartItems]);

  const allBranches = useMemo(() => {
    if (!data?.inventoryRecords) return [];
    const map = new Map<string, string>();
    data.inventoryRecords.forEach((ir: any) => {
      if (!ir.filial) return;
      const code = ir.filial.split(' - ')[0].trim();
      if (code && !map.has(code)) {
        map.set(code, ir.filial);
      }
    });
    return Array.from(map.entries()).map(([code, fullName]) => ({ code, fullName }));
  }, [data]);

  const transferToNucleus = (item: any, qty: number, destFilialCode: string) => {
    if (!destFilialCode) return;
    const sourceFilialCode = item.filial ? item.filial.split(' - ')[0].trim() : '';
    if (sourceFilialCode === destFilialCode) {
      alert("O núcleo de destino não pode ser igual ao núcleo de origem.");
      return;
    }

    // Encontrar o registro de inventário para a filial de destino ou construir um
    const destRecord = (data?.inventoryRecords || []).find(
      (ir: any) => ir.cod === item.cod && ir.filial.split(' - ')[0].trim() === destFilialCode
    ) || {
      ...item,
      filial: `${destFilialCode} - NÚCLEO`,
      saldo: 0,
      total_mov: 0
    };

    const transferQty = qty > 0 ? qty : (item.saldo > 0 ? item.saldo : 1);
    const cartKey = `${item.cod}-${destRecord.filial}`;

    setCartItems(prev => ({
      ...prev,
      [cartKey]: {
        item: destRecord,
        qty: transferQty,
        sourceFilial: item.filial,
        reason: item.total_mov === 0 ? 'Redistribuição - Item Sem Movimentação' : 'Redistribuição de Estoque'
      }
    }));
  };

  const handleConfirmMultiTransfer = () => {
    if (!transferSelection || selectedSources.length === 0) return;

    const item = transferSelection.item;
    const myFilial = item.filial.split(' - ')[0];
    let reason = item.statusSignal === 'RUPTURA' ? 'Ruptura' : item.saldo <= 0 ? 'Estoque zerado' : 'Reposição Estratégica';

    setCartItems(prev => {
      const next = { ...prev };

      // Calculate distribution
      let remaining = transferSelection.qty;
      selectedSources.forEach(sourceFilialName => {
        if (remaining <= 0) return;
        const opt = transferSelection.options.find(o => o.filial === sourceFilialName);
        if (opt) {
          const available = opt.saldo;
          const taken = Math.min(remaining, available);
          if (taken > 0) {
            const cartKey = `${item.cod}-${item.filial}-${sourceFilialName.split(' - ')[0]}`;
            next[cartKey] = {
              item,
              qty: taken,
              sourceFilial: sourceFilialName,
              reason: 'Redistribuição de Estoque'
            };
            remaining -= taken;
          }
        }
      });

      // If there is still remaining quantity, add to purchase
      if (remaining > 0) {
        const purchaseKey = `${item.cod}-${item.filial}-AUTO-PURCHASE`;
        next[purchaseKey] = {
          item,
          qty: remaining,
          sourceFilial: myFilial,
          reason: 'Transferência insuficiente'
        };
      }

      return next;
    });

    setTransferSelection(null);
  };

  const addToCart = (item: any, qty: number, sourceFilial?: string, forcePurchase: boolean = false, autoSplit: boolean = false) => {
    const key = `${item.cod}-${item.filial}`;
    const myFilial = item.filial.split(' - ')[0];
    let reason = item.statusSignal === 'RUPTURA' ? 'Ruptura' : item.saldo <= 0 ? 'Estoque zerado' : 'Reposição Estratégica';

    if (forcePurchase) {
      sourceFilial = myFilial;
    }

    // Lógica para divisão automática entre transferência e compra (Direcionados para Transferência)
    if (autoSplit && !sourceFilial) {
      let remainingNeed = qty;
      const newItems: Record<string, any> = {};

      const sources = (transferableMap[item.cod] || [])
        .map(o => ({
          ...o,
          surplusAvailable: Math.max(0, Math.floor(o.saldo - (o.total_mov / 12) * 2.5))
        }))
        .filter(o => o.filial !== myFilial && o.surplusAvailable > 0)
        .sort((a, b) => b.surplusAvailable - a.surplusAvailable);

      sources.forEach(source => {
        if (remainingNeed <= 0) return;
        const take = Math.min(remainingNeed, source.surplusAvailable);
        const cartKey = `${item.cod}-${item.filial}-${source.filial}`;
        newItems[cartKey] = { item, qty: take, sourceFilial: source.filial, reason: 'Redistribuição de Estoque' };
        remainingNeed -= take;
      });

      if (remainingNeed > 0) {
        newItems[`${item.cod}-${item.filial}-AUTO-PURCHASE`] = {
          item,
          qty: remainingNeed,
          sourceFilial: myFilial,
          reason: qty > remainingNeed ? 'Transferência insuficiente' : reason
        };
      }

      setCartItems(prev => ({ ...prev, ...newItems }));
      setTransferSelection(null);
      return;
    }
    
    // If it's a potential transfer item and no source filial is provided yet, check for options
    if (!sourceFilial) {
      const options = (transferableMap[item.cod] || [])
        .filter((opt: any) => opt.filial !== myFilial && opt.saldo > 0)
        .sort((a: any, b: any) => {
          if (a.total_mov === 0 && b.total_mov !== 0) return -1;
          if (b.total_mov === 0 && a.total_mov !== 0) return 1;
          return b.saldo - a.saldo; 
        });

      if (options.length > 0) {
        setTransferSelection({ item, qty, options });
        return;
      }
    }

    // Split logic: If qty > sourceSaldo, the difference goes to a separate purchase entry
    const chosenSourceData = sourceFilial && sourceFilial !== myFilial 
      ? (transferableMap[item.cod] || []).find((opt: any) => opt.filial === sourceFilial)
      : null;

    const availableToTransfer = chosenSourceData ? chosenSourceData.saldo : 0;
    
    if (chosenSourceData && qty > availableToTransfer) {
      const transferQty = availableToTransfer;
      const purchaseQty = qty - availableToTransfer;

      // Add both parts in one go
      setCartItems(prev => ({
        ...prev,
        [key]: { item, qty: transferQty, sourceFilial, reason: 'Redistribuição Parcial' },
        [`${key}-AUTO-PURCHASE`]: { item, qty: purchaseQty, sourceFilial: myFilial, reason: 'Transferência insuficiente' }
      }));
    } else {
      setCartItems(prev => ({
        ...prev,
        [key]: { item, qty, sourceFilial, reason: sourceFilial && sourceFilial !== myFilial ? 'Redistribuição de Estoque' : reason }
      }));
    }
    
    setTransferSelection(null);
  };

  const removeFromCart = (key: string) => {
    setCartItems(prev => {
      const newCart = { ...prev };
      delete newCart[key];
      Object.keys(newCart).forEach(k => {
        if (k.startsWith(`${key}-`)) {
          delete newCart[k];
        }
      });
      return newCart;
    });
  };

  const updateCartQty = (key: string, newQty: number) => {
    const val = Math.max(1, newQty || 1);
    setCartItems(prev => {
      if (!prev[key]) return prev;
      return {
        ...prev,
        [key]: {
          ...prev[key],
          qty: val
        }
      };
    });
  };

  const clearCartByMode = () => {
    const isTransferMode = viewMode === 'transfers';
    setCartItems(prev => {
      const newCart = { ...prev };
      Object.entries(newCart).forEach(([key, value]: [string, any]) => {
        if (!value || !value.item) return;
        const itemBranch = getBranchId(value.item.filial || '');
        const sourceBranch = value.sourceFilial ? getBranchId(value.sourceFilial) : itemBranch;
        const isTransferItem = sourceBranch !== itemBranch;
        
        if (isTransferMode && isTransferItem) {
          delete newCart[key];
        } else if (!isTransferMode && !isTransferItem) {
          delete newCart[key];
        }
      });
      return newCart;
    });
  };

  const processAllTransfers = () => {
    const newCart = { ...cartItems };
    let transferCount = 0;
    let purchaseCount = 0;
    
    predictions.filter((p: any) => p.transferDirection !== 'NENHUMA').forEach((r: any) => {
      const desiredQty = desiredQtys[`${r.cod}-${r.filial}`] ?? r.recommendedTransferQty;
      if (desiredQty <= 0) return;

      const myFilialCode = r.filial.split(' - ')[0];
      
      if (r.transferDirection === 'SAIDA') {
        // Current filial is the source (Outputting surplus)
        const key = `${r.cod}-${r.filial}-OUT`;
        if (!newCart[key]) {
          // In SAIDA mode, filial destination is r.transferIdealFilial
          // But our cart structure uses [itemKey]: { item, qty, sourceFilial }
          // item is the DESTINATION record (because cart items are usually needs)
          // find the destination record in data.inventoryRecords
          const destRecord = data.inventoryRecords.find((ir: any) => ir.cod === r.cod && ir.filial.startsWith(r.transferIdealFilial)) || r;
          
          newCart[`${r.cod}-${destRecord.filial}`] = { 
            item: destRecord, 
            qty: desiredQty, 
            sourceFilial: myFilialCode 
          };
          transferCount++;
        }
      } else {
        // ENTRADA: Current filial has a need. We need to find sources.
        let remainingNeed = desiredQty;
        
        // Use transferables (refined with surplus rule)
        const sources = (transferableMap[r.cod] || [])
          .map(o => ({
            ...o,
            surplusAvailable: Math.max(0, Math.floor(o.saldo - (o.total_mov / 12) * 2.5))
          }))
          .filter(o => o.filial !== myFilialCode && o.surplusAvailable > 0)
          .sort((a, b) => b.surplusAvailable - a.surplusAvailable);

        sources.forEach(source => {
          if (remainingNeed <= 0) return;
          const take = Math.min(remainingNeed, source.surplusAvailable);
          
          const cartKey = `${r.cod}-${r.filial}-${source.filial}`;
          if (!newCart[cartKey]) {
            newCart[cartKey] = {
              item: r,
              qty: take,
              sourceFilial: source.filial
            };
            remainingNeed -= take;
            transferCount++;
          }
        });

        // Remaining need goes to purchase
        if (remainingNeed > 0) {
          const purchaseKey = `${r.cod}-${r.filial}-AUTO-PURCHASE`;
          if (!newCart[purchaseKey]) {
            newCart[purchaseKey] = {
              item: r,
              qty: remainingNeed,
              sourceFilial: myFilialCode // Marked as local purchase
            };
            purchaseCount++;
          }
        }
      }
    });

    setCartItems(newCart);
    alert(`Processamento concluído: ${transferCount} transferências e ${purchaseCount} compras automáticas geradas.`);
  };

  const { purchaseItems, transferItems } = useMemo(() => {
    const itemsInCart = Object.entries(cartItems) as [string, { item: any, qty: number, sourceFilial?: string, reason?: string }][];

    const pItems = itemsInCart.filter(([key, value]) => {
      if (!value || !value.item) return false;
      const myFilial = getBranchId(value.item.filial);
      const srcFilial = value.sourceFilial ? getBranchId(value.sourceFilial) : myFilial;
      return srcFilial === myFilial;
    }).map(([key, value]) => ({ 
      ...value.item, 
      desiredQty: value.qty, 
      originReason: value.reason,
      cartKey: key 
    })).sort((a: any, b: any) => (a.desc || '').localeCompare(b.desc || '', 'pt-BR', { sensitivity: 'base' }));

    const tItems = itemsInCart.filter(([key, value]) => {
      if (!value || !value.item) return false;
      const myFilial = getBranchId(value.item.filial);
      const srcFilial = value.sourceFilial ? getBranchId(value.sourceFilial) : myFilial;
      return srcFilial !== myFilial;
    }).map(([key, value]) => {
      const destFilialId = getBranchId(value.item.filial);
      const chosenSource = value.sourceFilial || '?';
      const srcFilialId = getBranchId(chosenSource);

      const srcRecord = (data?.inventoryRecords || []).find(
        (ir: any) => ir.cod === value.item.cod && (
          getBranchId(ir.filial) === srcFilialId ||
          cleanFilialName(ir.filial) === cleanFilialName(chosenSource)
        )
      );

      const destRecord = (data?.inventoryRecords || []).find(
        (ir: any) => ir.cod === value.item.cod && (
          getBranchId(ir.filial) === destFilialId ||
          cleanFilialName(ir.filial) === cleanFilialName(value.item.filial)
        )
      );

      const realSourceSaldo = value.item.sourceSaldo ?? srcRecord?.saldo ?? 0;
      const realDestSaldo = destRecord?.saldo ?? value.item.saldo ?? 0;

      return { 
        ...value.item, 
        saldo: realDestSaldo,
        sourceFilial: chosenSource,
        sourceSaldo: realSourceSaldo,
        desiredQty: value.qty,
        originReason: value.reason,
        cartKey: key
      };
    }).sort((a: any, b: any) => (a.desc || '').localeCompare(b.desc || '', 'pt-BR', { sensitivity: 'base' }));
    
    return { purchaseItems: pItems, transferItems: tItems };
  }, [cartItems, transferableMap]);

  // Group transfer items by destination filial
  const groupedTransfers = useMemo(() => {
    const groups: Record<string, any[]> = {};
    transferItems.forEach(item => {
      const dest = item.filial.split(' - ')[0];
      if (!groups[dest]) groups[dest] = [];
      groups[dest].push(item);
    });
    Object.keys(groups).forEach(k => {
      groups[k].sort((a: any, b: any) => (a.desc || '').localeCompare(b.desc || '', 'pt-BR', { sensitivity: 'base' }));
    });
    return groups;
  }, [transferItems]);

  const groupedPurchases = useMemo(() => {
    const groups: Record<string, Record<string, any[]>> = {};
    purchaseItems.forEach(item => {
      const vendor = item.fab || 'NÃO INFORMADO';
      const branch = item.filial ? item.filial.split(' - ')[0] : 'GERAL';
      if (!groups[vendor]) groups[vendor] = {};
      if (!groups[vendor][branch]) groups[vendor][branch] = [];
      groups[vendor][branch].push(item);
    });
    Object.keys(groups).forEach(vendor => {
      Object.keys(groups[vendor]).forEach(branch => {
        groups[vendor][branch].sort((a: any, b: any) =>
          (a.desc || '').localeCompare(b.desc || '', 'pt-BR', { sensitivity: 'base' })
        );
      });
    });
    return groups;
  }, [purchaseItems]);

  const actionFilteredData = slice;

  return (
    <React.Fragment>
      <AnimatePresence>
        {transferSelection && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/40 dark:bg-black/80 backdrop-blur-md">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-brand-container border border-brand-border w-full max-w-xl overflow-hidden rounded-[2.5rem] shadow-2xl flex flex-col premium-glass premium-shadow"
            >
              <div className="px-8 py-6 border-b border-brand-border bg-black/[0.02] dark:bg-black/20 flex justify-between items-center">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 bg-brand-green/10 rounded-xl flex items-center justify-center border border-brand-green/20">
                    <RefreshCcw className="w-5 h-5 text-brand-green" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-brand-text-primary tracking-tight uppercase">Origem da Transferência</h3>
                    <p className="text-[10px] text-brand-text-secondary font-black tracking-widest opacity-60 uppercase font-mono">#{transferSelection.item.cod} • SELECIONE AS FILIAIS</p>
                  </div>
                </div>
                <button onClick={() => setTransferSelection(null)} className="p-2 hover:bg-black/5 dark:hover:bg-white/5 rounded-xl transition-colors">
                  <X className="w-5 h-5 text-brand-text-secondary" />
                </button>
              </div>

              <div className="p-8 space-y-4 max-h-[400px] overflow-y-auto custom-scrollbar">
                <div className="p-4 rounded-2xl bg-brand-blue/5 border border-brand-blue/10 mb-2">
                  <span className="text-[9px] font-black text-brand-blue uppercase tracking-widest opacity-80 block mb-1">Destino</span>
                  <div className="text-[13px] font-black text-brand-text-primary">{transferSelection.item.filial}</div>
                </div>

                <div className="flex items-center justify-between mb-4">
                  <div className="text-[10px] font-black text-brand-text-secondary uppercase tracking-[0.2em] opacity-40">Filiais Disponíveis (Selecione uma ou mais)</div>
                </div>
                
                <div className="space-y-2">
                  {transferSelection.options.map((opt, i) => {
                    const isSelected = selectedSources.includes(opt.filial);
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          setSelectedSources(prev => 
                            prev.includes(opt.filial) 
                              ? prev.filter(f => f !== opt.filial) 
                              : [...prev, opt.filial]
                          );
                        }}
                        className={`w-full text-left p-4 rounded-2xl border transition-all flex items-center justify-between relative overflow-hidden ${
                          isSelected 
                            ? 'border-brand-green bg-brand-green/[0.04]' 
                            : 'border-brand-border hover:border-brand-green/30 hover:bg-gray-50 dark:hover:bg-white/[0.02]'
                        }`}
                      >
                        {opt.total_mov === 0 && (
                          <div className="absolute top-0 right-0 px-3 py-1 bg-brand-green text-white text-[7px] font-black rounded-bl-lg tracking-widest uppercase">
                            SEM MOVIMENTAÇÃO
                          </div>
                        )}
                        <div className="flex items-center gap-3">
                          <div className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                            isSelected 
                              ? 'border-brand-green bg-brand-green text-white' 
                              : 'border-brand-border bg-transparent'
                          }`}>
                            {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </div>
                          <div className="flex flex-col">
                            <span className="text-[14px] font-black text-brand-text-primary uppercase tracking-tight">{opt.filial}</span>
                            <div className="flex items-center gap-3 mt-1">
                              <span className="text-[9px] font-black text-brand-text-secondary opacity-40 uppercase font-mono tracking-widest">Saldo: {opt.saldo.toLocaleString()}</span>
                              <div className="w-1 h-1 rounded-full bg-brand-border" />
                              <span className={`text-[9px] font-black uppercase font-mono tracking-widest ${opt.total_mov === 0 ? 'text-brand-green' : 'text-brand-text-secondary opacity-40'}`}>
                                Mov 12M: {opt.total_mov.toLocaleString()}
                              </span>
                            </div>
                          </div>
                        </div>
                        <ArrowRight className="w-5 h-5 text-brand-text-secondary opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
                      </button>
                    );
                  })}
                </div>

                {selectedSources.length > 0 && (
                  <div className="p-5 rounded-2xl bg-zinc-50 dark:bg-black/20 border border-brand-border/60 space-y-3 mt-4">
                    <span className="text-[9px] font-black text-brand-text-secondary uppercase tracking-[0.2em] opacity-40 block">Divisão de Transferência</span>
                    <div className="space-y-2">
                      {(() => {
                        let remaining = transferSelection.qty;
                        const itemsList: React.ReactNode[] = [];
                        
                        selectedSources.forEach(sourceName => {
                          if (remaining <= 0) return;
                          const o = transferSelection.options.find(opt => opt.filial === sourceName);
                          if (o) {
                            const taken = Math.min(remaining, o.saldo);
                            if (taken > 0) {
                              itemsList.push(
                                <div key={sourceName} className="flex justify-between items-center text-xs font-bold text-brand-text-primary">
                                  <span>{cleanFilialName(sourceName)}</span>
                                  <span className="text-brand-blue font-black">{taken.toLocaleString()} <span className="text-[8px] text-brand-text-secondary opacity-70">{transferSelection.item.un}</span></span>
                                </div>
                              );
                              remaining -= taken;
                            }
                          }
                        });

                        if (remaining > 0) {
                          itemsList.push(
                            <div key="purchase-part" className="flex justify-between items-center text-xs font-bold text-brand-red">
                              <span>Requisitar Compra (Falta)</span>
                              <span className="font-black">{remaining.toLocaleString()} <span className="text-[8px]">{transferSelection.item.un}</span></span>
                            </div>
                          );
                        }

                        return itemsList;
                      })()}
                    </div>
                  </div>
                )}
              </div>

              <div className="p-6 bg-black/[0.01] dark:bg-black/10 border-t border-brand-border flex justify-between items-center">
                <button 
                  onClick={() => setTransferSelection(null)}
                  className="px-6 py-2.5 text-[10px] font-black text-brand-text-secondary hover:text-brand-text-primary uppercase tracking-widest transition-colors"
                >
                  CANCELAR
                </button>
                <div className="flex gap-2">
                  {selectedSources.length === 0 ? (
                    <button 
                      onClick={() => addToCart(transferSelection.item, transferSelection.qty, undefined, true)}
                      className="px-6 py-2.5 bg-brand-red/10 text-brand-red border border-brand-red/20 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-brand-red hover:text-white transition-all shadow-sm"
                    >
                      COMPRAR TUDO
                    </button>
                  ) : (
                    <button 
                      onClick={handleConfirmMultiTransfer}
                      className="px-6 py-2.5 bg-brand-green text-white rounded-xl text-[10px] font-black uppercase tracking-widest hover:brightness-110 active:scale-95 transition-all shadow-lg shadow-brand-green/20"
                    >
                      CONFIRMAR DIVISÃO ({selectedSources.length})
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <div className="space-y-10">
        {/* Interactive Criteria Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-9 gap-3">
            {[
              { id: '', label: 'Panorama', count: filteredData.counts.ALL, color: 'brand-blue', icon: LayoutDashboard },
              { id: 'COMPRA', label: 'Compra', count: filteredData.counts.COMPRA, color: 'brand-red', icon: ShoppingCart },
              { id: 'TRANSFERENCIA', label: 'Transferir', count: filteredData.counts.TRANSFERENCIA, color: 'brand-green', icon: ArrowRightLeft },
              { id: 'URGENTE', label: 'Ruptura', count: filteredData.counts.URGENTE, color: 'brand-red', icon: AlertCircle },
              { id: 'COMPRAR_JA', label: 'Crítico', count: filteredData.counts.COMPRAR_JA, color: 'brand-orange', icon: RefreshCcw },
              { id: 'COMPRAR_BREVE', label: 'Atenção', count: filteredData.counts.COMPRAR_BREVE, color: 'brand-blue', icon: FilePlus },
              { id: 'OK', label: 'Saudável', count: filteredData.counts.OK, color: 'brand-green', icon: CheckCircle2 },
              { id: 'ESTOQUE_ALTO', label: 'Excesso', count: filteredData.counts.ESTOQUE_ALTO, color: 'brand-purple', icon: Package },
              { id: 'SEM_MOVIMENTO', label: 'Sem Movimento', count: filteredData.counts.SEM_MOVIMENTO, color: 'brand-text-secondary', icon: EyeOff },
            ].map((card, idx) => {
              const isActive = filters.criterio === card.id;
              const Icon = card.icon as any;
              const colorClass = 
                card.color === 'brand-blue' ? 'text-brand-blue' :
                card.color === 'brand-red' ? 'text-brand-red' :
                card.color === 'brand-green' ? 'text-brand-green' :
                card.color === 'brand-orange' ? 'text-brand-orange' :
                card.color === 'brand-purple' ? 'text-brand-purple' :
                card.color === 'brand-text-secondary' ? 'text-brand-text-secondary' : 'text-brand-text-primary';
              
              return (
                <motion.button
                  key={card.id || 'all'}
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: idx * 0.02 }}
                  onClick={() => setFilters.setCriterio(isActive ? '' : card.id)}
                  className={`p-4 rounded-xl border-2 transition-all flex flex-col justify-between min-h-[110px] relative overflow-hidden group shadow-soft ${
                    isActive 
                    ? 'bg-brand-card border-brand-blue/60 shadow-xl ring-4 ring-brand-blue/5 scale-[1.02] z-20' 
                    : 'bg-brand-card dark:bg-brand-card/30 border-brand-border dark:border-white/5 hover:border-brand-blue/40 hover:bg-brand-hover hover:shadow-md'
                  }`}
                >
                  <div className="flex items-center justify-between w-full relative z-10">
                    <Icon className={`w-4 h-4 ${colorClass}`} />
                    {isActive && <div className="w-1.5 h-1.5 rounded-full bg-brand-blue animate-pulse" />}
                  </div>
                  
                  <div className="mt-3 relative z-10 text-left">
                    <div className={`text-3xl font-black tracking-tighter leading-tight mb-0.5 ${colorClass}`}>
                      {card.count.toLocaleString()}
                    </div>
                    <div className={`text-[11px] font-black uppercase tracking-[0.1em] opacity-80 ${colorClass}`}>
                      {card.label}
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </div>
        
        {/* Performance por Unidade - Fixed in all tabs */}
        <div className="bg-brand-container/20 border-y border-brand-border/5 py-6 premium-shadow relative">
            <div className="max-w-7xl mx-auto px-4 mb-4 flex items-center justify-between gap-6 relative z-20">
              <div>
                <h3 className="text-[9px] font-black uppercase tracking-[0.4em] text-brand-text-secondary mb-0.5 font-mono flex items-center gap-2">
                  <div className="w-4 h-0.5 bg-brand-purple rounded-full" />
                  Performance por Unidade
                </h3>
              </div>
            </div>
            
            <div className="w-full px-6 pb-12">
              <div className="flex flex-wrap gap-2.5 justify-center max-w-full mx-auto">
              {data.filiais.map((f: string, idx: number) => {
                const isSelected = selectedFiliais.includes(f);
                const active = selectedFiliais.length === 0 || isSelected;
                
                return (
                  <motion.div 
                    whileHover={{ y: -4, scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    key={f} 
                    initial={{ opacity: 0, y: 15 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.01 }}
                                        onClick={() => onToggleFilial(f)}
                    className={`px-6 py-4 rounded-xl border-2 transition-all cursor-pointer group flex items-center justify-center min-w-[140px] max-w-[200px] flex-1 min-h-[70px] relative overflow-hidden backdrop-blur-xl shadow-soft ${
                      isSelected 
                      ? 'bg-brand-purple shadow-[0_20px_40px_rgba(168,85,247,0.4)] border-brand-purple ring-2 ring-white/10' 
                      : 'bg-brand-bg/40 dark:bg-white/5 border-brand-border dark:border-white/10 hover:border-brand-purple/50 hover:bg-brand-hover hover:shadow-md'
                    } ${!active ? 'opacity-30 grayscale' : 'opacity-100'}`}
                  >
                    <div className="relative z-10 text-center">
                      <div className={`text-[12px] font-black tracking-tighter uppercase line-clamp-1 transition-all ${isSelected ? 'text-white' : 'text-brand-text-primary dark:text-brand-text-secondary dark:group-hover:text-white'}`}>
                        {f.split(' - ')[0]}
                      </div>
                    </div>

                    {isSelected && (
                      <motion.div 
                        layoutId="glow-bg"
                        className="absolute inset-0 bg-gradient-to-tr from-white/20 via-transparent to-transparent pointer-events-none" 
                      />
                    )}
                  </motion.div>
                );
              })}
              </div>
            </div>
          </div>



        {/* Predictive Control Bar */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-brand-container/30 border border-brand-border/20 p-3 rounded-[1.5rem] premium-shadow premium-glass">
          <div className="flex items-center gap-4 w-full md:w-auto">
            <div className="flex p-1 bg-brand-card dark:bg-black/60 rounded-xl border border-brand-border dark:border-white/5 backdrop-blur-md transition-colors w-full md:w-auto overflow-x-auto custom-scrollbar flex-nowrap gap-1 shadow-inner">
              <button 
                onClick={() => setViewMode('standard')}
                className={`flex items-center gap-2 px-5 py-2 rounded-lg text-[10px] font-black uppercase tracking-[0.2em] transition-all shrink-0 ${
                  viewMode === 'standard' 
                    ? 'bg-brand-blue text-white shadow-lg shadow-brand-blue/30 scale-[1.02] z-10' 
                    : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                }`}
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                Operacional
              </button>
              <button 
                onClick={() => setViewMode('predictive')}
                className={`flex items-center gap-2 px-5 py-2 rounded-lg text-[10px] font-black uppercase tracking-[0.2em] transition-all shrink-0 ${
                  viewMode === 'predictive' 
                    ? 'bg-brand-purple text-white shadow-lg shadow-brand-purple/30 scale-[1.02] z-10' 
                    : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                Inteligência Preditiva
              </button>
              <button 
                onClick={() => setViewMode('purchases')}
                className={`flex items-center gap-2 px-5 py-2 rounded-lg text-[10px] font-black uppercase tracking-[0.2em] transition-all relative shrink-0 ${
                  viewMode === 'purchases' 
                    ? 'bg-brand-red text-white shadow-lg shadow-brand-red/30 scale-[1.02] z-10' 
                    : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                }`}
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                Compras
                {purchaseItems.length > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-brand-red text-[8px] font-black text-white ring-2 ring-brand-card dark:ring-zinc-950">
                    {purchaseItems.length}
                  </span>
                )}
              </button>
              <button 
                onClick={() => setViewMode('transfers')}
                className={`flex items-center gap-2 px-5 py-2 rounded-lg text-[10px] font-black uppercase tracking-[0.2em] transition-all relative shrink-0 ${
                  viewMode === 'transfers' 
                    ? 'bg-brand-green text-white shadow-lg shadow-brand-green/30 scale-[1.02] z-10' 
                    : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                }`}
              >
                <RefreshCcw className="w-3.5 h-3.5" />
                Transferências
                {transferItems.length > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-brand-red text-[8px] font-black text-white ring-2 ring-brand-card dark:ring-zinc-950">
                    {transferItems.length}
                  </span>
                )}
              </button>
              <button 
                onClick={() => setViewMode('strategic')}
                className={`flex items-center gap-2 px-5 py-2 rounded-lg text-[10px] font-black uppercase tracking-[0.2em] transition-all shrink-0 ${
                  viewMode === 'strategic' 
                    ? 'bg-brand-blue text-white shadow-lg shadow-brand-blue/30 scale-[1.02] z-10' 
                    : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                KPIs Estratégicos
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3">

          </div>
        </div>

      <div className="bg-brand-container/40 border border-brand-border/30 rounded-[2.5rem] overflow-hidden shadow-2xl relative premium-glass backdrop-blur-[40px]">
        <div className="flex flex-col md:flex-row md:items-center justify-between px-8 py-6 gap-6 border-b border-brand-border bg-brand-card/10 backdrop-blur-3xl sticky top-0 z-[30]">
                <div className="flex flex-wrap items-center gap-4">
                  {viewMode === 'standard' && (
                    <div className="flex items-center gap-3.5 bg-brand-blue/5 dark:bg-brand-blue/10 border border-brand-blue/10 dark:border-brand-blue/20 px-4 py-2 rounded-xl">
                      <div className="h-2 w-2 rounded-full bg-brand-blue animate-pulse shadow-[0_0_10px_rgba(37,99,235,0.4)]" />
                      <span className="text-[10px] font-black font-mono text-brand-blue uppercase tracking-widest">
                        {filteredData.filtered.length.toLocaleString()} SKUs INDEXADOS
                      </span>
                    </div>
                  )}

                  {/* Active Filter Indicators */}
                  {(filters.filial || filters.group || filters.fab || filters.abc || filters.criterio) && (
                    <div className="flex items-center gap-2">
                      <div className="h-4 w-px bg-brand-border mx-1" />
                      <span className="text-[9px] font-black text-brand-text-secondary uppercase">Ativos:</span>
                      <div className="flex flex-wrap gap-1.5">
                        {filters.filial && <span className="px-2 py-0.5 bg-brand-blue/10 text-brand-blue text-[8px] font-black rounded-lg border border-brand-blue/20">Filial</span>}
                        {filters.group && <span className="px-2 py-0.5 bg-brand-blue/10 text-brand-blue text-[8px] font-black rounded-lg border border-brand-blue/20">Grupo</span>}
                        {filters.fab && <span className="px-2 py-0.5 bg-brand-blue/10 text-brand-blue text-[8px] font-black rounded-lg border border-brand-blue/20">Fabricante</span>}
                        {filters.abc && <span className="px-2 py-0.5 bg-brand-purple/10 text-brand-purple text-[8px] font-black rounded-lg border border-brand-purple/20">Curva {filters.abc}</span>}
                        {filters.criterio && <span className="px-2 py-0.5 bg-brand-yellow/10 text-brand-yellow text-[8px] font-black rounded-lg border border-brand-yellow/20">Status</span>}
                        
                        <button 
                          onClick={() => {
                            setFilters.setFilial('');
                            setFilters.setGroup('');
                            setFilters.setFab('');
                            setFilters.setAbc('');
                            setFilters.setCriterio('');
                          }}
                          className="ml-1 p-1 hover:bg-black/10 rounded-full transition-colors group"
                          title="Limpar filtros da lista"
                        >
                          <X className="w-3 h-3 text-brand-text-secondary opacity-50 group-hover:opacity-100" />
                        </button>
                      </div>
                    </div>
                  )}
                  


                  {(viewMode === 'standard' || viewMode === 'predictive') && (
                    <div className="flex items-center gap-1.5 p-1 bg-brand-card dark:bg-black/60 rounded-2xl border border-brand-border dark:border-white/5 backdrop-blur-xl shadow-inner w-full md:w-auto overflow-x-auto custom-scrollbar flex-nowrap">
                      {[
                        { id: '', label: 'Panorama Geral', icon: Layers, color: 'brand-blue' },
                        { id: 'COMPRA', label: 'Direcionados para Compra', icon: ShoppingCart, color: 'brand-red' },
                        { id: 'TRANSFERENCIA', label: 'Direcionados para Transferência', icon: ArrowRightLeft, color: 'brand-green' },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          onClick={() => setFilters.setCriterio(tab.id)}
                          className={`flex items-center gap-3 px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all relative overflow-hidden group shrink-0 ${
                            filters.criterio === tab.id 
                            ? `${
                                tab.color === 'brand-blue' ? 'bg-brand-blue shadow-lg shadow-brand-blue/30' :
                                tab.color === 'brand-red' ? 'bg-brand-red shadow-lg shadow-brand-red/30' :
                                tab.color === 'brand-green' ? 'bg-brand-green shadow-lg shadow-brand-green/30' : 'bg-brand-blue'
                              } text-white scale-[1.02] z-10` 
                            : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                          }`}
                        >
                          <tab.icon className={`w-4 h-4 ${filters.criterio === tab.id ? 'animate-pulse' : ''}`} />
                          {tab.label}
                          {filters.criterio === tab.id && (
                            <motion.div 
                              layoutId="activeTabGlow"
                              className="absolute inset-0 bg-white/10 pointer-events-none" 
                            />
                          )}
                        </button>
                      ))}
                    </div>
                  )}

                  {(viewMode === 'standard' || viewMode === 'predictive') && filters.criterio === '' && (
                    <>
                      <div className="h-6 w-px bg-brand-border mx-2" />
                      
                      <div className="flex bg-brand-card dark:bg-black/60 border border-brand-border dark:border-white/5 rounded-xl p-0.5 gap-0.5 shadow-inner">
                        <button
                          onClick={() => setViewMode('standard')}
                          className={`px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all shrink-0 ${
                            viewMode === 'standard' 
                              ? 'bg-brand-blue text-white shadow-lg shadow-brand-blue/30 scale-[1.02] z-10' 
                              : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                          }`}
                        >
                          Padrão
                        </button>
                        <button
                          onClick={() => setViewMode('predictive')}
                          className={`px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all shrink-0 ${
                            viewMode === 'predictive' 
                              ? 'bg-brand-purple text-white shadow-lg shadow-brand-purple/30 scale-[1.02] z-10' 
                              : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                          }`}
                        >
                          Preditivo
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {selectedFiliais.length > 0 && (
                  <button 
                    onClick={onClearFilials}
                    className="flex items-center gap-2 text-brand-blue hover:text-brand-blue/80 transition-colors"
                  >
                    <X className="w-4 h-4" />
                    <span className="text-[10px] font-black uppercase tracking-widest">Limpar Filtros ({selectedFiliais.length})</span>
                  </button>
                )}
              </div>
            </div>

        {predictions.length === 0 && (
          <div className="flex flex-col items-center justify-center py-32 px-10 text-center animate-in fade-in duration-700 bg-brand-card/20 rounded-[3rem] border border-brand-border/20 backdrop-blur-xl">
            <div className="w-24 h-24 bg-brand-border/20 rounded-[2.5rem] flex items-center justify-center mb-8 border-2 border-brand-border/10">
              <Search className="w-10 h-10 text-brand-text-secondary opacity-30" />
            </div>
            <h3 className="text-2xl font-black text-brand-text-primary uppercase tracking-tighter mb-4">Item não localizado na planilha.</h3>
            <p className="text-brand-text-secondary max-w-sm font-medium opacity-60 leading-relaxed uppercase text-[10px] tracking-widest font-mono">
              Não encontramos nenhum registro que corresponda aos filtros atuais ou ao termo de pesquisa digitado.
            </p>
            {filters.search && (
               <button 
                onClick={() => setFilters.setSearch('')}
                className="mt-8 px-8 py-3 bg-brand-blue/10 text-brand-blue rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-brand-blue hover:text-white transition-all border border-brand-blue/20"
               >
                 Limpar Pesquisa
               </button>
            )}
          </div>
        )}

        {predictions.length > 0 && viewMode === 'predictive' && (
          <motion.div 
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-8"
          >
            {filters.criterio === 'TRANSFERENCIA' && (
              <div className="bg-brand-blue/5 border border-brand-blue/20 rounded-[2rem] p-6 flex flex-col md:flex-row items-center justify-between gap-4 shadow-sm animate-in fade-in slide-in-from-top-2 duration-700">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-brand-blue/20 rounded-2xl flex items-center justify-center border border-brand-blue/30 shadow-inner">
                    <Zap className="w-6 h-6 text-brand-blue animate-pulse" />
                  </div>
                  <div>
                    <h4 className="text-sm font-black text-brand-text-primary uppercase tracking-tight">Automação de Transferência Inteligente</h4>
                    <p className="text-[10px] text-brand-text-secondary font-medium opacity-70">Identificamos {predictions.filter((p:any) => p.transferDirection !== 'NENHUMA').length} oportunidades de otimização de estoque.</p>
                  </div>
                </div>
                <button 
                  onClick={processAllTransfers}
                  className="w-full md:w-auto px-8 py-3 bg-brand-blue text-white text-[10px] font-black rounded-2xl uppercase tracking-[0.2em] hover:brightness-110 active:scale-95 transition-all shadow-xl shadow-brand-blue/20 flex items-center justify-center gap-3"
                >
                  <RefreshCcw className="w-4 h-4" /> Processar Todas as Sugestões
                </button>
              </div>
            )}

            {viewType === 'grid' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
                {predictions.slice(0, 100).map((r: any, idx: number) => {
                  const s = r.ruptureRisk;
                  const color = s === 'CRÍTICO' ? '#ef4444' : s === 'MÉDIO' ? '#f59e0b' : '#10b981';
                  
                  return (
                    <motion.div 
                      initial={{ opacity: 0, scale: 0.95 }}
                      whileInView={{ opacity: 1, scale: 1 }}
                      viewport={{ once: true }}
                      transition={{ delay: (idx % 12) * 0.02 }}
                      key={`${r.cod}-${r.filial}-${idx}`} 
                      onClick={() => setSelectedItem(r)}
                      className="group relative bg-brand-card dark:bg-brand-card/30 border border-brand-border dark:border-white/5 rounded-[2rem] overflow-hidden hover:border-brand-purple/40 dark:hover:border-brand-purple/30 transition-all duration-300 cursor-pointer shadow-md hover:shadow-2xl hover:shadow-brand-purple/10 dark:hover:shadow-brand-purple/5 hover:scale-[1.01] flex flex-col h-full"
                    >
                      {/* Status Bar */}
                      <div className="h-1.5 w-full flex">
                        <div className="h-full flex-1" style={{ backgroundColor: color }} />
                        <div className="h-full w-24 bg-brand-border/30 dark:bg-white/5" />
                      </div>

                      <div className="p-6 flex-1 flex flex-col">
                        <div className="flex justify-between items-start mb-4">
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded-lg bg-brand-purple text-white font-black text-[9px] tracking-widest shadow-sm border border-white/10">
                                {r.curva}
                              </span>
                              <span className="font-mono text-[9px] text-brand-text-secondary font-medium opacity-40">
                                #{r.cod}
                              </span>
                            </div>
                            <h4 className="text-[14px] font-bold text-brand-text-primary leading-snug break-words h-auto group-hover:text-brand-purple transition-colors select-all" title={r.desc}>
                              {r.desc}
                            </h4>
                          </div>
                          
                          <div 
                            className="shrink-0 flex flex-col items-end"
                          >
                            <StatusPill status={r.ruptureRisk} theme={theme} />
                            <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-tighter opacity-40 mt-1">
                              {cleanFilialName(r.filial)}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3 mb-6">
                          <div className="p-3 rounded-2xl bg-brand-bg/50 dark:bg-black/40 border border-brand-border/30 dark:border-white/5 flex flex-col relative overflow-hidden group/item">
                            <div className="absolute top-0 right-0 w-8 h-8 bg-brand-text-secondary/5 -mr-4 -mt-4 rounded-full group-hover/item:scale-150 transition-transform" />
                            <span className="text-[8px] font-bold text-brand-text-secondary uppercase tracking-widest mb-1.5 opacity-60">Saldo Atual</span>
                            <div className="flex items-baseline gap-1 relative z-10">
                              <span className="text-[18px] font-black tracking-tighter text-brand-text-primary">
                                {r.saldo.toLocaleString()}
                              </span>
                              <span className="text-[9px] font-medium text-brand-text-secondary uppercase font-mono opacity-40">{r.un}</span>
                            </div>
                          </div>
                          <div className="p-3 rounded-2xl bg-brand-purple/5 border border-brand-purple/10 dark:border-brand-purple/20 flex flex-col relative overflow-hidden group/item">
                            <div className="absolute top-0 right-0 w-8 h-8 bg-brand-purple/5 -mr-4 -mt-4 rounded-full group-hover/item:scale-150 transition-transform" />
                            <span className="text-[8px] font-bold text-brand-purple uppercase tracking-widest mb-1.5 opacity-70">Sugestão AI</span>
                            <div className="relative z-10">
                              <span className="text-[18px] font-black tracking-tighter text-brand-purple">
                                {r.suggestedPurchase.toLocaleString()}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4 pt-4 border-t border-brand-border dark:border-white/5">
                          <div className="flex flex-col">
                             <span className="text-[8px] font-bold text-brand-text-secondary uppercase opacity-50 tracking-widest mb-1">Demanda 4M (Proj)</span>
                             <div className="flex items-center gap-2">
                               <TrendingUp className="w-3 h-3 text-brand-blue" />
                               <span className="text-[13px] font-black text-brand-blue">{Math.round(r.totalProjected).toLocaleString()}</span>
                             </div>
                          </div>
                          <div className="flex flex-col items-end">
                             <span className="text-[8px] font-bold text-brand-text-secondary uppercase opacity-50 tracking-widest mb-1">Média 12M</span>
                             <div className="flex items-center gap-2">
                               <Activity className="w-3 h-3 text-brand-text-primary opacity-30" />
                               <span className="text-[13px] font-black text-brand-text-primary">{Math.round(r.total_mov / 12).toLocaleString()}</span>
                             </div>
                          </div>
                        </div>

                        {/* Transfer Options & Nucleus Destination Selector */}
                        <div className="mt-4 pt-4 border-t border-brand-border dark:border-white/5 flex flex-col gap-2" onClick={e => e.stopPropagation()}>
                          {r.total_mov === 0 && (
                            <div className="px-2.5 py-1 text-[8px] font-black rounded-lg bg-brand-green/10 text-brand-green border border-brand-green/20 flex items-center justify-between gap-1.5">
                              <span className="flex items-center gap-1.5">
                                <Package className="w-3 h-3 text-brand-green shrink-0 animate-pulse" />
                                <span>SEM MOVIMENTAÇÃO ({r.saldo.toLocaleString()} {r.un})</span>
                              </span>
                              <span className="text-[7px] bg-brand-green text-white px-1 py-0.5 rounded font-black">SEM GIRO 12M</span>
                            </div>
                          )}

                          <button 
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const qty = desiredQtys[`${r.cod}-${r.filial}`] ?? (r.saldo > 0 ? r.saldo : 1);
                              setTransferModalItem({ item: r, qty });
                            }}
                            className="w-full py-2 bg-brand-green/10 hover:bg-brand-green text-brand-green hover:text-white border border-brand-green/30 rounded-xl font-black text-[10px] uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-sm cursor-pointer active:scale-95 mt-1"
                          >
                            <RefreshCcw className="w-3.5 h-3.5" />
                            Transferir p/ Filiais
                          </button>

                          {(transferableMap[r.cod] || []).filter(opt => opt.filial !== r.filial.split(' - ')[0] && opt.saldo > 0).length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              <span className="text-[7px] font-semibold text-brand-text-secondary opacity-50 block w-full">Fontes de estoque na rede:</span>
                              {(transferableMap[r.cod] || [])
                                .filter(opt => opt.filial !== r.filial.split(' - ')[0] && opt.saldo > 0)
                                .slice(0, 3)
                                .map((opt, i) => (
                                  <button 
                                    key={i} 
                                    onClick={() => {
                                      addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase, opt.filial);
                                    }}
                                    className={`px-2 py-0.5 text-[7px] font-black rounded-lg border flex items-center gap-1 hover:scale-105 transition-all ${
                                      opt.total_mov === 0 
                                        ? 'bg-brand-green/10 text-brand-green border-brand-green/30' 
                                        : 'bg-brand-blue/10 text-brand-blue border-brand-blue/20'
                                    }`}
                                    title="Puxar transferência desta filial"
                                  >
                                    <MapPin className="w-2.5 h-2.5 opacity-50" />
                                    {cleanFilialName(opt.filial)} {opt.total_mov === 0 ? '• SM' : `(S:${opt.saldo})`}
                                  </button>
                                ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Footer Actions */}
                      <div className="px-6 py-4 bg-brand-bg/30 dark:bg-black/20 border-t border-brand-border dark:border-white/5 flex items-center justify-between gap-4 mt-auto" onClick={e => e.stopPropagation()}>
                        <div className="flex flex-col gap-1">
                          <span className="text-[8px] font-bold text-brand-text-secondary uppercase tracking-widest opacity-60">Qtd.</span>
                          <input 
                            type="number"
                            className="w-[84px] bg-brand-bg/50 dark:bg-black/40 border border-brand-border dark:border-white/5 rounded-xl px-3 py-1.5 text-[12px] font-black text-brand-purple dark:text-white focus:border-brand-purple outline-none transition-all shadow-sm"
                            value={desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase}
                            onChange={(e) => setDesiredQtys({
                              ...desiredQtys,
                              [`${r.cod}-${r.filial}`]: parseInt(e.target.value) || 0
                            })}
                          />
                        </div>
                        {isItemInCart(r.cod, r.filial) ? (
                          <button 
                            className="flex-1 bg-brand-red text-white h-10 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:brightness-110 active:scale-95 transition-all flex items-center justify-center gap-2 shadow-lg shadow-brand-red/20"
                            onClick={() => removeFromCart(`${r.cod}-${r.filial}`)}
                          >
                            <X className="w-4 h-4" /> Remover
                          </button>
                        ) : (
                          <button 
                            className="flex-1 bg-brand-purple text-white h-10 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:brightness-110 active:scale-95 transition-all flex items-center justify-center gap-2 shadow-lg shadow-brand-purple/20"
                            onClick={() => addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? (filters.criterio === 'TRANSFERENCIA' ? r.recommendedTransferQty : r.suggestedPurchase), undefined, false, true)}
                          >
                            <Sparkles className="w-4 h-4" /> Requisitar
                          </button>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            ) : (
              /* Predictive Table */
              <div className="bg-brand-container/40 border border-brand-border/10 rounded-2xl overflow-hidden shadow-2xl relative premium-glass backdrop-blur-3xl">
                <div className="overflow-x-auto max-h-[600px] hide-scrollbar">
                  <table className="w-full text-left text-xs border-separate border-spacing-0">
                    <thead className="sticky top-0 bg-brand-card/90 backdrop-blur-3xl z-20">
                      <tr>
                        <th className="px-6 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono">Cód</th>
                        <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono">Descrição</th>
                        {filters.criterio === 'TRANSFERENCIA' ? (
                          <>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Filial Origem</th>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono">Saldo Origem</th>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Filial Destino</th>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono">Saldo Destino</th>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Qtd. Recomendada</th>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Qtd. Desejada</th>
                            <th className="px-6 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono">Status / Justificativa</th>
                          </>
                        ) : (
                          <>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono text-center">Filial</th>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Saldo</th>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Mov. 12M</th>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Demanda 4m</th>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Sugestão</th>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Qtd. Desejada</th>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono text-center">Transferência / Núcleos</th>
                          </>
                        )}
                        <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center whitespace-nowrap font-mono">Ação</th>
</tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {predictions.slice(0, 100).map((r: any, idx: number) => {
                        const transferInfo = getTransferFiliais(r);
                        return (
                          <tr key={`${r.cod}-${r.filial}-${idx}`} 
                            className="hover:bg-brand-purple/[0.03] transition-all group duration-300 cursor-pointer"
                            onClick={() => setSelectedItem(r)}
                          >
                            <td className="px-6 py-4 font-mono font-black text-[10px] text-brand-purple opacity-80">#{r.cod}</td>
                            <td className="px-4 py-4">
                              <div className="text-[13px] font-black text-brand-text-primary break-words max-w-[320px] group-hover:text-brand-purple transition-colors select-all" title={r.desc}>{r.desc}</div>
                              <div className="text-[9px] uppercase font-bold text-brand-text-secondary mt-0.5 opacity-60 tracking-widest">{r.curva} • {r.grupo}</div>
                            </td>
                            {filters.criterio === 'TRANSFERENCIA' ? (
                              <>
                                <td className="px-4 py-4 text-center font-black text-[11px] text-brand-text-secondary uppercase tracking-tight">
                                  {transferInfo.originName}
                                </td>
                                <td className="px-4 py-4 text-right font-black text-[12px] text-brand-text-primary">
                                  {transferInfo.originSaldo.toLocaleString()}
                                </td>
                                <td className="px-4 py-4 text-center font-black text-[11px] text-brand-blue uppercase tracking-tight">
                                  {transferInfo.destName}
                                </td>
                                <td className="px-4 py-4 text-right font-black text-[12px] text-brand-text-primary">
                                  {transferInfo.destSaldo.toLocaleString()}
                                </td>
                              <td className="px-4 py-4 text-center">
                                <div className="px-2 py-1 bg-brand-orange/10 text-brand-orange text-[11px] font-black rounded border border-brand-orange/20">
                                  {r.recommendedTransferQty}
                                </div>
                              </td>
                              <td className="px-4 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                                <input 
                                  type="number"
                                  className="w-16 bg-brand-bg/50 dark:bg-black/40 border border-brand-border dark:border-white/5 rounded-xl px-2 py-1 text-[11px] font-black text-center text-brand-text-primary dark:text-white focus:border-brand-blue outline-none transition-all shadow-inner"
                                  value={desiredQtys[`${r.cod}-${r.filial}`] ?? r.recommendedTransferQty}
                                  onChange={(e) => setDesiredQtys({
                                    ...desiredQtys,
                                    [`${r.cod}-${r.filial}`]: parseInt(e.target.value) || 0
                                  })}
                                />
                              </td>
                              <td className="px-6 py-4">
                                <div className="space-y-1.5 leading-tight">
                                  <TransferStatusBadge label={r.transferStatusLabel} />
                                  <div className="text-[10px] font-semibold text-brand-text-secondary italic max-w-[250px]">
                                    {r.transferJustification}
                                  </div>
                                </div>
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="px-4 py-4 text-center font-black text-[11px] text-brand-text-secondary dark:text-zinc-400 uppercase tracking-tight">
                                {r.filial.split(' - ')[0]}
                              </td>
                              <td className="px-4 py-4 text-center font-black text-brand-text-primary text-[13px]">
                                {r.saldo.toLocaleString()} <span className="text-[9px] text-brand-text-secondary opacity-40 font-mono italic">{r.un}</span>
                              </td>
                              <td className="px-4 py-4 text-center">
                                <div className="font-black text-brand-text-primary text-[12px]">{Math.round(r.total_mov).toLocaleString()}</div>
                                {r.total_mov === 0 && (
                                  <span className="text-[7px] font-black text-brand-green bg-brand-green/10 px-1 py-0.5 rounded border border-brand-green/20 uppercase tracking-tight block mt-0.5">
                                    SEM GIRO
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-4 text-center">
                                <div className="font-black text-brand-blue text-[13px] tracking-tight">{Math.round(r.totalProjected).toLocaleString()}</div>
                                <div className="text-[8px] text-brand-text-secondary font-black tracking-widest uppercase mt-0.5 opacity-50 font-mono">SCORE 4M</div>
                              </td>
                              <td className="px-4 py-4 text-center">
                                <div className={`text-[14px] font-black ${r.suggestedPurchase > 0 ? 'text-brand-orange' : 'text-brand-green opacity-20'}`}>
                                  {r.suggestedPurchase.toLocaleString()}
                                </div>
                              </td>
                              <td className="px-4 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                                <input 
                                  type="number"
                                  className="w-16 bg-brand-bg/50 dark:bg-black/40 border border-brand-border dark:border-white/5 rounded-xl px-2 py-1 text-[11px] font-black text-center text-brand-text-primary dark:text-white focus:border-brand-blue outline-none transition-all shadow-inner"
                                  value={desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase}
                                  onChange={(e) => setDesiredQtys({
                                    ...desiredQtys,
                                    [`${r.cod}-${r.filial}`]: parseInt(e.target.value) || 0
                                  })}
                                />
                              </td>
                              <td className="px-4 py-4" onClick={(e) => e.stopPropagation()}>
                                <div className="flex flex-col gap-1.5 items-center justify-center max-w-[210px] mx-auto">
                                  <button 
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const qty = desiredQtys[`${r.cod}-${r.filial}`] ?? (r.saldo > 0 ? r.saldo : 1);
                                      setTransferModalItem({ item: r, qty });
                                    }}
                                    className="px-3 py-1.5 bg-brand-green/10 hover:bg-brand-green text-brand-green hover:text-white border border-brand-green/30 rounded-lg font-black text-[9px] uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm active:scale-95"
                                  >
                                    <RefreshCcw className="w-3 h-3" />
                                    Transferir
                                  </button>

                                  <div className="flex flex-wrap gap-1 justify-center">
                                    {(transferableMap[r.cod] || [])
                                      .filter(opt => opt.filial !== r.filial.split(' - ')[0] && opt.saldo > 0)
                                      .map((opt, i) => {
                                        const isSelected = cartItems[`${r.cod}-${r.filial}`]?.sourceFilial === opt.filial || cartItems[`${r.cod}-${r.filial}-${opt.filial.split(' - ')[0]}`]?.sourceFilial === opt.filial;
                                        return (
                                          <button 
                                            key={i} 
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase, opt.filial);
                                            }}
                                            className={`px-1.5 py-0.5 text-[7px] font-black rounded border uppercase transition-all ${
                                              isSelected 
                                                ? 'bg-brand-green text-white border-brand-green shadow-sm scale-105 z-10' 
                                                : opt.total_mov === 0 
                                                  ? 'bg-brand-green/10 text-brand-green border-brand-green/20' 
                                                  : 'bg-brand-blue/10 text-brand-blue border-brand-blue/20'
                                            }`}
                                            title={`Puxar estoque da filial ${opt.filial}`}
                                          >
                                            ← {opt.filial} {opt.total_mov === 0 && '• SM'}
                                          </button>
                                        );
                                      })}
                                  </div>
                                </div>
                              </td>
                            </>
                          )}
                          <td className="px-4 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                            {isItemInCart(r.cod, r.filial) ? (
                              <button 
                                onClick={() => removeFromCart(`${r.cod}-${r.filial}`)}
                                className="p-2 bg-brand-red/10 hover:bg-brand-red text-brand-red hover:text-white rounded-lg transition-all"
                                title="Remover item"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            ) : (
                              <button 
                                onClick={() => addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? (filters.criterio === 'TRANSFERENCIA' ? r.recommendedTransferQty : r.suggestedPurchase), filters.criterio === 'TRANSFERENCIA' ? transferInfo.originRaw : undefined, false, true)}
                                className="p-2 bg-brand-blue/10 hover:bg-brand-blue text-brand-blue hover:text-white rounded-lg transition-all"
                                title="Adicionar item"
                              >
                                <ShoppingCart className="w-4 h-4" />
                              </button>
                            )}
                          </td>
                        </tr>
                      )})}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </motion.div>
        )}

        {viewMode === 'purchases' && (
          <div className="p-8 space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="max-w-4xl mx-auto">
              {/* CARD: COMPRA INTERNA */}
              <div className="bg-brand-card status-ruptura border-2 border-brand-red/20 dark:border-brand-red/10 rounded-[2.5rem] p-8 shadow-soft flex flex-col min-h-[600px] hover:shadow-xl hover:border-brand-red/30 hover:shadow-brand-red/5 transition-all duration-300">
                <div className="flex justify-between items-start mb-8">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-brand-red/10 rounded-2xl flex items-center justify-center border border-brand-red/20 shadow-lg glow-red">
                      <ShoppingCart className="w-6 h-6 text-brand-red" />
                    </div>
                    <div>
                      <h3 className="text-xl font-black text-brand-text-primary tracking-tight mb-1 uppercase">Requisição de Compra</h3>
                      <p className="text-[10px] text-brand-text-secondary font-black uppercase tracking-widest opacity-60">Sem estoque transferível na rede</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={() => onExportExcel(purchaseItems, 'Compra')}
                      className="flex items-center gap-2 px-3 py-2 bg-black/[0.03] dark:bg-white/[0.04] hover:bg-brand-blue/10 rounded-xl text-[9px] font-black text-brand-text-secondary hover:text-brand-blue uppercase tracking-widest transition-all border border-brand-border/30 dark:border-white/10"
                    >
                      <FileSpreadsheet className="w-4 h-4" /> EXCEL
                    </button>
                    <button 
                      onClick={() => onExportPDF(purchaseItems, 'Compra')}
                      className="flex items-center gap-2 px-3 py-2 bg-black/[0.03] dark:bg-white/[0.04] hover:bg-brand-red/10 rounded-xl text-[9px] font-black text-brand-text-secondary hover:text-brand-red uppercase tracking-widest transition-all border border-brand-border/30 dark:border-white/10"
                    >
                      <FileText className="w-4 h-4" /> PDF
                    </button>
                    <button 
                      onClick={onPrint}
                      className="flex items-center gap-2 px-3 py-2 bg-black/[0.03] dark:bg-white/[0.04] hover:bg-brand-purple/10 rounded-xl text-[9px] font-black text-brand-text-secondary hover:text-brand-purple uppercase tracking-widest transition-all border border-brand-border/30 dark:border-white/10"
                    >
                      <Printer className="w-4 h-4" /> IMPRIMIR
                    </button>
                    {purchaseItems.length > 0 && (
                      <button 
                        onClick={clearCartByMode}
                        className="flex items-center gap-2 px-3 py-2 bg-brand-red/5 hover:bg-brand-red/20 rounded-xl text-[9px] font-black text-brand-red uppercase tracking-widest transition-all border border-brand-red/20 ml-2"
                      >
                        <Trash2 className="w-4 h-4" /> Limpar Todos
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex-1 overflow-auto max-h-[600px] space-y-6 pr-2 custom-scrollbar">
                  {Object.keys(groupedPurchases).length === 0 ? (
                    <div className="h-[400px] flex flex-col items-center justify-center p-10 text-center opacity-40">
                      <CheckCircle2 className="w-16 h-16 mb-4 text-brand-red animate-pulse" />
                      <p className="text-sm font-black uppercase tracking-widest">Nenhuma compra adicionada</p>
                      <p className="text-[10px] mt-2 max-w-[250px]">Adicione itens na aba operacional ou use a inteligência para reposição.</p>
                    </div>
                  ) : (
                    (Object.entries(groupedPurchases) as [string, Record<string, any[]>][]).map(([vendor, branchMap]) => {
                      const totalVendorItems = Object.values(branchMap).reduce((acc, items) => acc + items.length, 0);
                      const branchCount = Object.keys(branchMap).length;

                      return (
                        <div key={vendor} className="bg-white dark:bg-brand-card border border-brand-border/40 dark:border-white/10 rounded-3xl overflow-hidden hover:border-brand-red/30 transition-all shadow-sm">
                          {/* Vendor Header */}
                          <div className="px-6 py-3.5 bg-brand-red/5 border-b border-brand-border/30 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 bg-brand-red/10 rounded-xl flex items-center justify-center border border-brand-red/20 shadow-sm">
                                <Factory className="w-4 h-4 text-brand-red" />
                              </div>
                              <div>
                                <h4 className="text-[11px] font-black text-brand-text-primary uppercase tracking-tight">Fornecedor: {vendor}</h4>
                                <p className="text-[9px] text-brand-text-secondary font-bold opacity-60 uppercase">
                                  {totalVendorItems} {totalVendorItems === 1 ? 'item' : 'itens'} para pedido • {branchCount} {branchCount === 1 ? 'filial' : 'filiais'}
                                </p>
                              </div>
                            </div>
                            <div className="px-2.5 py-1 rounded-lg bg-brand-red/10 border border-brand-red/20 text-brand-red text-[8px] font-black uppercase tracking-widest">
                              Pendente
                            </div>
                          </div>
                          
                          {/* Branch Sub-sections */}
                          <div className="p-4 space-y-4">
                            {Object.entries(branchMap).map(([branch, branchItems]) => (
                              <div key={branch} className="rounded-2xl border border-brand-border/30 dark:border-white/5 bg-black/[0.01] dark:bg-white/[0.01] overflow-hidden">
                                {/* Filial Sub-Header */}
                                <div className="px-4 py-2.5 bg-brand-blue/5 border-b border-brand-border/20 flex items-center justify-between">
                                  <div className="flex items-center gap-2">
                                    <Building2 className="w-3.5 h-3.5 text-brand-blue" />
                                    <span className="text-[10px] font-black text-brand-text-primary uppercase tracking-wider">
                                      FILIAL: {branch}
                                    </span>
                                  </div>
                                  <span className="px-2 py-0.5 rounded-md bg-brand-blue/10 border border-brand-blue/20 text-brand-blue text-[8px] font-black uppercase tracking-widest">
                                    {branchItems.length} {branchItems.length === 1 ? 'item' : 'itens'}
                                  </span>
                                </div>

                                {/* Items Table for this Filial */}
                                <table className="w-full text-left border-collapse">
                                  <thead>
                                    <tr className="bg-black/[0.02] dark:bg-white/[0.02]">
                                      <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10">Item</th>
                                      <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-center font-mono">Saldo</th>
                                      <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-center font-mono">Reposição</th>
                                      <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-center">Origem</th>
                                      <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-center">Ação</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-brand-border/20 dark:divide-white/5">
                                    {branchItems.map((r: any, idx: number) => (
                                      <tr key={`${r.cod}-${r.filial}-${idx}`} className="hover:bg-brand-hover/40 transition-colors group">
                                        <td className="px-4 py-2.5">
                                          <div className="text-[10px] font-black text-brand-text-primary uppercase group-hover:text-brand-blue transition-colors line-clamp-1 truncate max-w-[220px]">{r.desc}</div>
                                          <div className="text-[8px] font-mono text-brand-text-secondary opacity-60">#{r.cod}</div>
                                        </td>
                                        <td className="px-4 py-2.5 text-center">
                                          <div className="text-[11px] font-black text-brand-text-primary">{r.saldo.toLocaleString()}</div>
                                          <div className="text-[8px] font-mono text-brand-text-secondary opacity-40 uppercase">{r.un}</div>
                                        </td>
                                        <td className="px-4 py-2.5 text-center">
                                          <div className="flex items-center justify-center gap-1">
                                            <button
                                              type="button"
                                              onClick={() => updateCartQty(r.cartKey || `${r.cod}-${r.filial}`, Math.max(1, (r.desiredQty || 1) - 1))}
                                              className="w-5 h-5 rounded bg-brand-red/10 text-brand-red font-black text-xs hover:bg-brand-red hover:text-white transition-all flex items-center justify-center border border-brand-red/20 active:scale-95 cursor-pointer"
                                              title="Diminuir quantidade"
                                            >
                                              -
                                            </button>
                                            <input 
                                              type="number"
                                              min={1}
                                              value={r.desiredQty || 1}
                                              onChange={(e) => updateCartQty(r.cartKey || `${r.cod}-${r.filial}`, parseInt(e.target.value) || 1)}
                                              className="w-16 text-center text-[11px] font-black text-brand-red bg-brand-bg/60 dark:bg-black/50 border border-brand-red/30 rounded-lg py-0.5 px-1 focus:outline-none focus:ring-1 focus:ring-brand-red"
                                            />
                                            <button
                                              type="button"
                                              onClick={() => updateCartQty(r.cartKey || `${r.cod}-${r.filial}`, (r.desiredQty || 0) + 1)}
                                              className="w-5 h-5 rounded bg-brand-red/10 text-brand-red font-black text-xs hover:bg-brand-red hover:text-white transition-all flex items-center justify-center border border-brand-red/20 active:scale-95 cursor-pointer"
                                              title="Aumentar quantidade"
                                            >
                                              +
                                            </button>
                                          </div>
                                          <div className="text-[8px] font-mono text-brand-red/50 uppercase mt-0.5">Sug: {r.suggestedPurchase.toLocaleString()}</div>
                                        </td>
                                        <td className="px-4 py-2.5 text-center">
                                          <div className={`px-2 py-0.5 inline-block rounded text-[7px] font-black uppercase tracking-widest ${r.originReason?.includes('insuficiente') ? 'bg-orange-100 text-orange-600 border border-orange-200' : 'bg-brand-red/10 text-brand-red border border-brand-red/20'}`}>
                                            {r.originReason || r.statusSignal || 'Ruptura'}
                                          </div>
                                        </td>
                                        <td className="px-4 py-2.5 text-center">
                                          <button 
                                            onClick={() => removeFromCart(r.cartKey || `${r.cod}-${r.filial}`)}
                                            className="p-1.5 bg-brand-red/10 text-brand-red rounded border border-brand-red/20 hover:bg-brand-red hover:text-white transition-all shadow-sm"
                                            title="Remover item"
                                          >
                                            <X className="w-3 h-3" />
                                          </button>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {viewMode === 'transfers' && (
          <div className="p-8 space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="max-w-4xl mx-auto">
              {/* CARD: TRANSFERÊNCIA */}
              <div className="bg-brand-card status-saudavel border-2 border-brand-green/20 dark:border-brand-green/10 rounded-[2.5rem] p-8 shadow-soft flex flex-col min-h-[600px] hover:shadow-xl hover:border-brand-green/30 hover:shadow-brand-green/5 transition-all duration-300">
                <div className="flex justify-between items-start mb-8">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-brand-green/10 rounded-2xl flex items-center justify-center border border-brand-green/20 shadow-lg glow-green">
                      <RefreshCcw className="w-6 h-6 text-brand-green" />
                    </div>
                    <div>
                      <h3 className="text-xl font-black text-brand-text-primary tracking-tight mb-1 uppercase">Solicitação de Transferência</h3>
                      <p className="text-[10px] text-brand-text-secondary font-black uppercase tracking-widest opacity-60">Equilíbrio de estoque entre unidades</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={() => onExportExcel(transferItems, 'Transferencia')}
                      className="flex items-center gap-2 px-3 py-2 bg-black/[0.03] dark:bg-white/[0.04] hover:bg-brand-blue/10 rounded-xl text-[9px] font-black text-brand-text-secondary hover:text-brand-blue uppercase tracking-widest transition-all border border-brand-border/30 dark:border-white/10"
                    >
                      <FileSpreadsheet className="w-4 h-4" /> EXCEL
                    </button>
                    <button 
                      onClick={() => onExportPDF(transferItems, 'Transferencia')}
                      className="flex items-center gap-2 px-3 py-2 bg-black/[0.03] dark:bg-white/[0.04] hover:bg-brand-red/10 rounded-xl text-[9px] font-black text-brand-text-secondary hover:text-brand-red uppercase tracking-widest transition-all border border-brand-border/30 dark:border-white/10"
                    >
                      <FileText className="w-4 h-4" /> PDF
                    </button>
                    <button 
                      onClick={onPrint}
                      className="flex items-center gap-2 px-3 py-2 bg-black/[0.03] dark:bg-white/[0.04] hover:bg-brand-purple/10 rounded-xl text-[9px] font-black text-brand-text-secondary hover:text-brand-purple uppercase tracking-widest transition-all border border-brand-border/30 dark:border-white/10"
                    >
                      <Printer className="w-4 h-4" /> IMPRIMIR
                    </button>
                    {transferItems.length > 0 && (
                      <button 
                        onClick={clearCartByMode}
                        className="flex items-center gap-2 px-3 py-2 bg-brand-red/5 hover:bg-brand-red/20 rounded-xl text-[9px] font-black text-brand-red uppercase tracking-widest transition-all border border-brand-red/20 ml-2"
                      >
                        <Trash2 className="w-4 h-4" /> Limpar Todos
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex-1 overflow-auto max-h-[700px] space-y-6 pr-2 custom-scrollbar">
                  {Object.keys(groupedTransfers).length === 0 ? (
                    <div className="h-[400px] flex flex-col items-center justify-center p-10 text-center opacity-40">
                      <Package className="w-16 h-16 mb-4 text-brand-green animate-pulse" />
                      <p className="text-sm font-black uppercase tracking-widest">Nenhuma transferência vinculada</p>
                      <p className="text-[10px] mt-2 max-w-[250px]">Adicione itens na aba operacional ou use a automação inteligente.</p>
                    </div>
                  ) : (
                    (Object.entries(groupedTransfers) as [string, any[]][]).map(([destBranch, items]) => (
                      <div key={destBranch} className="bg-white dark:bg-brand-card border border-brand-border/40 dark:border-white/10 rounded-3xl overflow-hidden hover:border-brand-green/30 transition-all shadow-sm">
                        <div className="px-6 py-4 bg-brand-green/5 border-b border-brand-border/30 flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 bg-brand-green/10 rounded-xl flex items-center justify-center border border-brand-green/20">
                              <MapPin className="w-4 h-4 text-brand-green" />
                            </div>
                            <div>
                              <h4 className="text-[12px] font-black text-brand-text-primary uppercase tracking-tight">Destino: {destBranch}</h4>
                              <p className="text-[9px] text-brand-text-secondary font-bold opacity-60 uppercase">{items.length} itens prontos para separação</p>
                            </div>
                          </div>
                          <TransferStatusBadge label="Aguardando Separação" />
                        </div>
                        
                        <div className="p-4">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr>
                                <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10">Item</th>
                                <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-center">Origem</th>
                                <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-center font-mono">Saldo Origem</th>
                                <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-center font-mono">Saldo Destino</th>
                                <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-center">Qtd</th>
                                <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-center">Ação</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-brand-border/30 dark:divide-white/5">
                              {items.map((r: any, idx: number) => (
                                <tr key={`${r.cod}-${r.filial}-${idx}`} className="hover:bg-brand-hover/40 transition-colors group">
                                  <td className="px-4 py-3">
                                    <div className="text-[10px] font-black text-brand-text-primary uppercase group-hover:text-brand-blue transition-colors line-clamp-1 truncate max-w-[200px]">{r.desc}</div>
                                    <div className="text-[8px] font-mono text-brand-text-secondary opacity-60">#{r.cod}</div>
                                  </td>
                                  <td className="px-4 py-3 text-center">
                                    <button 
                                      onClick={() => {
                                        const originalItem = cartItems[r.cartKey || `${r.cod}-${r.filial}`]?.item || r;
                                        setTransferSelection({ item: originalItem, qty: r.desiredQty, options: transferableMap[r.cod] || [] });
                                      }}
                                      className="px-2 py-0.5 bg-brand-green/10 text-brand-green text-[8px] font-black rounded border border-brand-green/20 uppercase hover:bg-brand-green hover:text-white transition-all flex items-center gap-1 mx-auto"
                                    >
                                      {r.sourceFilial} <Search className="w-2.5 h-2.5" />
                                    </button>
                                  </td>
                                  <td className="px-4 py-3 text-center font-mono font-black text-[11px] text-brand-text-primary dark:text-white">
                                    {(r.sourceSaldo || 0).toLocaleString('pt-BR')}
                                  </td>
                                  <td className="px-4 py-3 text-center font-mono font-black text-[11px] text-brand-blue">
                                    {(r.saldo || 0).toLocaleString('pt-BR')}
                                  </td>
                                  <td className="px-4 py-3 text-center">
                                    <div className="flex items-center justify-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => updateCartQty(r.cartKey || `${r.cod}-${r.filial}`, Math.max(1, (r.desiredQty || 1) - 1))}
                                        className="w-5 h-5 rounded bg-brand-green/10 text-brand-green font-black text-xs hover:bg-brand-green hover:text-white transition-all flex items-center justify-center border border-brand-green/20 active:scale-95 cursor-pointer"
                                        title="Diminuir quantidade"
                                      >
                                        -
                                      </button>
                                      <input 
                                        type="number"
                                        min={1}
                                        value={r.desiredQty || 1}
                                        onChange={(e) => updateCartQty(r.cartKey || `${r.cod}-${r.filial}`, parseInt(e.target.value) || 1)}
                                        className="w-16 text-center text-[11px] font-black text-brand-green bg-brand-bg/60 dark:bg-black/50 border border-brand-green/30 rounded-lg py-0.5 px-1 focus:outline-none focus:ring-1 focus:ring-brand-green"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => updateCartQty(r.cartKey || `${r.cod}-${r.filial}`, (r.desiredQty || 0) + 1)}
                                        className="w-5 h-5 rounded bg-brand-green/10 text-brand-green font-black text-xs hover:bg-brand-green hover:text-white transition-all flex items-center justify-center border border-brand-green/20 active:scale-95 cursor-pointer"
                                        title="Aumentar quantidade"
                                      >
                                        +
                                      </button>
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-center">
                                    <button 
                                      onClick={() => removeFromCart(r.cartKey || `${r.cod}-${r.filial}`)}
                                      className="p-1.5 bg-brand-red/10 text-brand-red rounded border border-brand-red/20 hover:bg-brand-red hover:text-white transition-all"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        
                        <div className="px-6 py-3 bg-black/[0.03] dark:bg-white/[0.02] border-t border-brand-border/30 dark:border-white/5 flex justify-end">
                            <button 
                              className="px-4 py-1.5 bg-brand-green text-white text-[9px] font-black rounded-xl uppercase tracking-widest hover:brightness-110 active:scale-95 transition-all shadow-lg shadow-brand-green/20 flex items-center gap-2"
                              onClick={() => {
                                setSeparationModal({ isOpen: true, destBranch, email: '', phone: '' });
                              }}
                            >
                              <ShieldCheck className="w-3.5 h-3.5" /> Confirmar Separação
                            </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {viewMode === 'strategic' && (
          <React.Fragment>
      {/* Risk & Opportunity Heatmap */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-brand-card/40 border border-brand-border/30 rounded-[3rem] p-10 premium-shadow relative overflow-hidden group premium-glass backdrop-blur-3xl">
          <div className="absolute top-0 right-0 p-10 opacity-[0.03] group-hover:opacity-[0.08] transition-all duration-1000 transform group-hover:scale-150 rotate-12 pointer-events-none">
            <Package className="w-48 h-48 text-brand-blue" />
          </div>
          <div className="flex items-center justify-between mb-10 relative z-10">
            <div className="space-y-1">
              <h3 className="text-[10px] font-black uppercase tracking-[0.4em] text-brand-text-secondary font-mono flex items-center gap-4">
                <div className="w-10 h-px bg-brand-blue/40" />
                DENSIDADE DE VOLUME
              </h3>
              <div className="text-[13px] font-black text-brand-text-primary tracking-tight">CONCENTRAÇÃO EM ESTOQUE</div>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-2.5 h-2.5 rounded-full bg-brand-blue animate-pulse glow-blue" />
              <span className="text-[9px] font-black text-brand-blue uppercase tracking-[0.2em] bg-brand-blue/10 px-4 py-2 rounded-xl border border-brand-blue/20">LIVE DATA FEED</span>
            </div>
          </div>
          <div className="space-y-6 relative z-10">
            {Object.entries(data.inventoryRecords?.reduce((acc: Record<string, number>, r) => {
              const volumeEstoque = (r.saldo || 0);
              acc[r.filial] = (acc[r.filial] || 0) + volumeEstoque;
              return acc;
            }, {}) || {})
              .sort((a, b) => (b[1] as number) - (a[1] as number))
              .slice(0, 6)
              .map(([filial, value], i, arr) => {
                const max = Math.max(...arr.map(x => x[1] as number)) || 1;
                const isSelected = selectedFiliais.includes(filial);
                const isAnySelected = selectedFiliais.length > 0;
                const percentageOfMax = ((value as number) / max) * 100;
                
                return (
                  <motion.div 
                    key={i} 
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.1 }}
                    className={`group cursor-pointer p-4 rounded-2xl transition-all duration-500 ${isSelected ? 'bg-brand-blue/10 scale-[1.02] border border-brand-blue/20 glow-blue' : isAnySelected ? 'opacity-30 grayscale-[0.8]' : 'hover:bg-white/5 border border-transparent hover:border-white/5'}`}
                    onClick={() => onToggleFilial(filial)}
                  >
                    <div className="flex justify-between items-center mb-3 px-2">
                      <div className="flex items-center gap-3">
                        <span className={`text-[10px] font-black font-mono px-2 py-1 rounded-lg border-2 transition-all ${isSelected ? 'bg-brand-blue border-brand-blue shadow-lg text-white' : 'bg-brand-bg dark:bg-black/40 border-brand-border dark:border-white/5 text-brand-text-secondary'}`}>
                          #{i + 1}
                        </span>
                        <span className={`text-[13px] font-black uppercase tracking-tight transition-colors ${isSelected ? 'text-brand-blue' : 'text-brand-text-primary'}`}>
                          {cleanFilialName(filial)}
                        </span>
                      </div>
                      <div className="flex items-baseline gap-1">
                        <span className={`text-[14px] font-black font-mono transition-colors ${isSelected ? 'text-brand-blue' : 'text-brand-text-primary'}`}>
                          {Math.round(value as number).toLocaleString()}
                        </span>
                        <span className="text-[9px] font-black text-brand-text-secondary opacity-40 uppercase">QTY</span>
                      </div>
                    </div>
                    <div className="h-2.5 bg-gray-100 dark:bg-black/60 rounded-full overflow-hidden p-0.5 border border-brand-border dark:border-white/5 shadow-inner">
                      <motion.div 
                        initial={{ width: 0 }}
                        animate={{ width: `${percentageOfMax}%` }}
                        transition={{ duration: 1.5, ease: "easeOut" }}
                        className={`h-full rounded-full transition-all duration-1000 ${isSelected ? 'bg-brand-blue glow-blue shadow-[0_0_15px_rgba(59,130,246,0.6)]' : 'bg-gradient-to-r from-brand-blue/20 to-brand-blue shadow-[0_0_10px_rgba(59,130,246,0.3)]'}`}
                      />
                    </div>
                  </motion.div>
                );
            })}
          </div>
        </div>

        <div className="bg-brand-card/20 border border-brand-border/10 rounded-2xl p-6 relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-8 opacity-[0.02] group-hover:opacity-[0.05] transition-all duration-1000 transform group-hover:scale-110 -rotate-6 pointer-events-none">
            <TrendingUp className="w-40 h-40 text-brand-purple" />
          </div>
          <div className="flex items-center justify-between mb-8 relative z-10">
            <div className="space-y-1">
              <h3 className="text-[9px] font-black uppercase tracking-[0.3em] text-brand-text-secondary font-mono flex items-center gap-3">
                <div className="w-8 h-px bg-brand-purple/40" />
                CAPACIDADE DE ESCOAMENTO
              </h3>
              <div className="text-xs font-black text-brand-text-primary tracking-tight">SCORE DE GIRO PREVENTIVO</div>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-brand-purple animate-pulse" />
              <span className="text-[8px] font-black text-brand-purple uppercase tracking-widest bg-brand-purple/10 px-3 py-1.5 rounded-lg border border-brand-purple/20">CORTEX PREDICTION</span>
            </div>
          </div>
          <div className="space-y-4 relative z-10">
            {Object.entries(filteredData.filtered.reduce((acc: Record<string, number>, r: any) => {
              const turnoverPotential = (r.total_mov / 12) * (1 / (r.coverage + 0.1));
              acc[r.filial] = (acc[r.filial] || 0) + turnoverPotential;
              return acc;
            }, {}) || {})
              .sort((a, b) => (b[1] as number) - (a[1] as number))
              .slice(0, 6)
              .map(([filial, value], i, arr) => {
                const max = Math.max(...arr.map(x => x[1] as number)) || 1;
                const isSelected = selectedFiliais.includes(filial);
                const isAnySelected = selectedFiliais.length > 0;
                const percentageOfMax = ((value as number) / max) * 100;
                
                return (
                  <motion.div 
                    key={i} 
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.1 }}
                    className={`group cursor-pointer p-4 rounded-2xl transition-all duration-500 ${isSelected ? 'bg-brand-purple/10 scale-[1.02] border border-brand-purple/20 glow-purple' : isAnySelected ? 'opacity-30 grayscale-[0.8]' : 'hover:bg-white/5 border border-transparent hover:border-white/5'}`}
                    onClick={() => onToggleFilial(filial)}
                  >
                    <div className="flex justify-between items-center mb-3 px-2">
                      <div className="flex items-center gap-3">
                        <span className={`text-[10px] font-black font-mono px-2 py-1 rounded-lg border-2 transition-all ${isSelected ? 'bg-brand-purple border-brand-purple shadow-lg text-white' : 'bg-brand-bg dark:bg-black/40 border-brand-border dark:border-white/5 text-brand-text-secondary'}`}>
                          #{i + 1}
                        </span>
                        <span className={`text-[13px] font-black uppercase tracking-tight transition-colors ${isSelected ? 'text-brand-purple' : 'text-brand-text-primary'}`}>
                          {cleanFilialName(filial)}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className={`text-[14px] font-black font-mono transition-colors ${isSelected ? 'text-brand-purple' : 'text-brand-text-primary'}`}>
                          {Math.round(value as number).toLocaleString()}
                        </span>
                        <div className={`w-2 h-2 rounded-full ${isSelected ? 'bg-brand-purple glow-purple shadow-lg' : 'bg-brand-purple/30'}`} />
                      </div>
                    </div>
                    <div className="h-2.5 bg-gray-100 dark:bg-black/60 rounded-full overflow-hidden p-0.5 border border-brand-border dark:border-white/5 shadow-inner">
                      <motion.div 
                        initial={{ width: 0 }}
                        animate={{ width: `${percentageOfMax}%` }}
                        transition={{ duration: 1.5, ease: "easeOut" }}
                        className={`h-full rounded-full transition-all duration-1000 ${isSelected ? 'bg-brand-purple glow-purple shadow-[0_0_15px_rgba(139,92,246,0.6)]' : 'bg-gradient-to-r from-brand-purple/20 to-brand-purple shadow-[0_0_10px_rgba(139,92,246,0.3)]'}`}
                      />
                    </div>
                  </motion.div>
                );
            })}
          </div>
        </div>
      </div>

      {/* Executive Summary Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-brand-card/40 border border-brand-border rounded-[2.5rem] p-8 shadow-2xl premium-glass relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-8 opacity-5">
             <Activity className="w-16 h-16 text-brand-blue" />
          </div>
          <h3 className="text-[10px] font-black text-brand-text-secondary uppercase tracking-[0.3em] font-mono mb-8 flex items-center gap-3">
            <div className="h-1.5 w-1.5 rounded-full bg-brand-blue" />
            Sincronismo de Demanda (12 Meses)
          </h3>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorValueInventory" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.2}/>
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartColors.grid} />
                <XAxis 
                  dataKey="name" 
                  axisLine={false} 
                  tickLine={false} 
                  tick={{ fill: chartColors.text, fontSize: 10, fontWeight: 700 }}
                />
                <YAxis 
                  axisLine={false} 
                  tickLine={false} 
                  tick={{ fill: chartColors.text, fontSize: 10, fontWeight: 700 }}
                  tickFormatter={(v) => fmtBRLSimple(v)}
                />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: chartColors.tooltipBg, 
                    borderColor: chartColors.grid,
                    borderRadius: '16px',
                    boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
                    color: chartColors.tooltipText 
                  }}
                  itemStyle={{ color: chartColors.tooltipText, fontSize: '11px', fontWeight: 700 }}
                />
                <Area 
                  type="monotone" 
                  dataKey="value" 
                  stroke="#3b82f6" 
                  strokeWidth={4} 
                  fillOpacity={1} 
                  fill="url(#colorValueInventory)" 
                  animationDuration={2000}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-brand-card/40 border border-brand-border rounded-[2.5rem] p-8 shadow-2xl premium-glass relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-8 opacity-5">
             <Layers className="w-16 h-16 text-brand-purple" />
          </div>
          <h3 className="text-[10px] font-black text-brand-text-secondary uppercase tracking-[0.3em] font-mono mb-8 flex items-center gap-3">
            <div className="h-1.5 w-1.5 rounded-full bg-brand-purple" />
            Ranking de Volume por Segmento
          </h3>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topGrupos} layout="vertical" margin={{ top: 0, right: 40, left: 40, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} stroke={chartColors.grid} />
                <XAxis type="number" hide />
                <YAxis 
                  dataKey="name" 
                  type="category" 
                  axisLine={false} 
                  tickLine={false} 
                  width={100}
                  tick={{ fill: chartColors.text, fontSize: 10, fontWeight: 700 }}
                />
                <Tooltip 
                  cursor={{ fill: 'rgba(255,255,255,0.02)' }}
                  contentStyle={{ 
                    backgroundColor: chartColors.tooltipBg, 
                    borderColor: chartColors.grid,
                    borderRadius: '16px',
                    color: chartColors.tooltipText 
                  }}
                />
                <Bar 
                  dataKey="value" 
                  radius={[0, 10, 10, 0]} 
                  barSize={18}
                  onClick={(data) => setFilters.setGroup(filters.group === data.name ? '' : data.name)}
                >
                  {topGrupos.map((entry, index) => (
                    <Cell 
                      key={`cell-${index}`} 
                      fill={COLORS[index % COLORS.length]} 
                      fillOpacity={filters.group === entry.name ? 1 : filters.group ? 0.2 : 0.8}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
      </React.Fragment>
      )}

              {viewMode === 'standard' && (
                <>
                  {viewType === 'grid' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4 p-6 bg-brand-bg">
                  {actionFilteredData.map((r_raw: any, idx: number) => {
                    const r = r_raw;
                    const transferInfo = getTransferFiliais(r);
                    const isCritical = r.statusSignal === 'RUPTURA' || (r.curva === 'A' && r.coverage < 1);
                    const s = r.statusSignal;
                    const label = CRIT_LABELS[s] || s;
                    const color = CRIT_COLORS[s] || '#cbd5e1';
                    
                    // Determine logic-based action labels
                    const needsPurchase = r.saldo <= 0 && r.total_mov > 5;
                    const isTransferable = r.saldo <= 0 && transferableMap[r.cod]?.some(opt => opt.filial !== r.filial.split(' - ')[0] && opt.saldo > 0);
                    const isDeadStock = r.saldo > 0 && r.total_mov === 0;
                    const isExcess = r.statusSignal === 'ESTOQUE_ALTO';

                    return (
                      <motion.div 
                        initial={{ opacity: 0, scale: 0.95 }}
                        whileInView={{ opacity: 1, scale: 1 }}
                        viewport={{ once: true }}
                        transition={{ delay: (idx % 12) * 0.02 }}
                        key={`${r.cod}-${r.filial}-${idx}`} 
                        onClick={() => setSelectedItem(r)}
                        className="group relative bg-brand-card dark:bg-brand-card/30 border border-brand-border dark:border-white/5 rounded-[2rem] overflow-hidden hover:border-brand-blue/40 dark:hover:border-brand-blue/30 transition-all duration-300 cursor-pointer shadow-md hover:shadow-2xl hover:shadow-brand-blue/10 dark:hover:shadow-brand-blue/5 hover:scale-[1.01] flex flex-col h-full"
                      >
                        {/* Status Bar at the top */}
                        <div className="h-1.5 w-full flex">
                          <div className="h-full flex-1" style={{ backgroundColor: color }} />
                          <div className="h-full w-24 bg-brand-border/30 dark:bg-white/5" />
                        </div>

                        <div className="p-6 flex-1 flex flex-col">
                          <div className="flex justify-between items-start mb-4">
                            <div className="flex flex-col gap-1.5">
                              <div className="flex items-center gap-2">
                                <span className={`px-2 py-0.5 rounded-lg font-black text-[9px] tracking-widest transition-all ${
                                  r.curva === 'A' ? 'bg-brand-purple/10 text-brand-purple border border-brand-purple/20' :
                                  r.curva === 'B' ? 'bg-brand-blue/10 text-brand-blue border border-brand-blue/20' :
                                  'bg-brand-bg/40 dark:bg-white/5 text-brand-text-secondary border border-brand-border/50'
                                }`}>
                                  CURVA {r.curva}
                                </span>
                                <span className="font-mono text-[9px] text-brand-text-secondary font-medium opacity-40">
                                  #{r.cod}
                                </span>
                                {r.num_cat_fab && (
                                  <span className="font-mono text-[9px] font-semibold text-brand-blue bg-brand-blue/10 px-1.5 py-0.5 rounded border border-brand-blue/20" title="N° Catálogo Fabricante">
                                    Cat: {r.num_cat_fab}
                                  </span>
                                )}
                              </div>
                              <h4 className="text-[14px] font-bold text-brand-text-primary leading-snug break-words h-auto group-hover:text-brand-blue transition-colors select-all" title={r.desc}>
                                {r.desc}
                              </h4>
                            </div>
                            
                            <div 
                              className="shrink-0 flex flex-col items-end"
                            >
                              <StatusPill status={r.statusSignal} theme={theme} />
                              <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-tighter opacity-70 mt-1">
                                {filters.criterio === 'TRANSFERENCIA' 
                                  ? `${transferInfo.originName} → ${transferInfo.destName}`
                                  : cleanFilialName(r.filial)}
                              </span>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-3 mb-6">
                            {filters.criterio === 'TRANSFERENCIA' ? (
                              <>
                                <div className="p-3 rounded-2xl bg-brand-bg/50 dark:bg-black/40 border border-brand-border/30 dark:border-white/5 flex flex-col relative overflow-hidden group/item">
                                  <span className="text-[8px] font-bold text-brand-text-secondary uppercase tracking-widest mb-1.5 opacity-60">Origem: {transferInfo.originName}</span>
                                  <div className="flex items-baseline gap-1 relative z-10">
                                    <span className="text-[16px] font-black tracking-tighter text-brand-text-primary">
                                      {transferInfo.originSaldo.toLocaleString()}
                                    </span>
                                    <span className="text-[9px] font-medium text-brand-text-secondary uppercase font-mono opacity-40">{r.un}</span>
                                  </div>
                                </div>
                                <div className="p-3 rounded-2xl bg-brand-bg/50 dark:bg-black/40 border border-brand-border/30 dark:border-white/5 flex flex-col relative overflow-hidden group/item">
                                  <span className="text-[8px] font-bold text-brand-blue uppercase tracking-widest mb-1.5 opacity-60">Destino: {transferInfo.destName}</span>
                                  <div className="flex items-baseline gap-1 relative z-10">
                                    <span className="text-[16px] font-black tracking-tighter text-brand-blue">
                                      {r.recommendedTransferQty.toLocaleString()}
                                    </span>
                                    <span className="text-[9px] font-medium text-brand-text-secondary uppercase font-mono opacity-40">{r.un}</span>
                                  </div>
                                </div>
                              </>
                            ) : filters.criterio === 'COMPRA' ? (
                              <>
                                <div className="p-3 rounded-2xl bg-brand-bg/50 dark:bg-black/40 border border-brand-border/30 dark:border-white/5 flex flex-col relative overflow-hidden group/item">
                                  <span className="text-[8px] font-bold text-brand-text-secondary uppercase tracking-widest mb-1.5 opacity-60">Saldo ({cleanFilialName(r.filial)})</span>
                                  <div className="flex items-baseline gap-1 relative z-10">
                                    <span className={`text-[18px] font-black tracking-tighter ${r.saldo <= 0 ? 'text-brand-red' : 'text-brand-text-primary'}`}>
                                      {r.saldo.toLocaleString()}
                                    </span>
                                    <span className="text-[9px] font-medium text-brand-text-secondary uppercase font-mono opacity-40">{r.un}</span>
                                  </div>
                                </div>
                                <div className="p-3 rounded-2xl bg-brand-bg/50 dark:bg-black/40 border border-brand-border/30 dark:border-white/5 flex flex-col relative overflow-hidden group/item">
                                  <span className="text-[8px] font-bold text-brand-red uppercase tracking-widest mb-1.5 opacity-60">Sugestão Compra</span>
                                  <div className="flex items-baseline gap-1 relative z-10">
                                    <span className="text-[18px] font-black tracking-tighter text-brand-red">
                                      {r.suggestedPurchase.toLocaleString()}
                                    </span>
                                    <span className="text-[9px] font-medium text-brand-text-secondary uppercase font-mono opacity-40">{r.un}</span>
                                  </div>
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="p-3 rounded-2xl bg-brand-bg/50 dark:bg-black/40 border border-brand-border/30 dark:border-white/5 flex flex-col relative overflow-hidden group/item">
                                  <div className="absolute top-0 right-0 w-8 h-8 bg-brand-text-secondary/5 -mr-4 -mt-4 rounded-full group-hover/item:scale-150 transition-transform" />
                                  <span className="text-[8px] font-bold text-brand-text-secondary uppercase tracking-widest mb-1.5 opacity-60">Saldo Atual</span>
                                  <div className="flex items-baseline gap-1 relative z-10">
                                    <span className={`text-[18px] font-black tracking-tighter ${r.saldo <= 0 ? 'text-brand-red' : 'text-brand-text-primary'}`}>
                                      {r.saldo.toLocaleString()}
                                    </span>
                                    <span className="text-[9px] font-medium text-brand-text-secondary uppercase font-mono opacity-40">{r.un}</span>
                                  </div>
                                </div>
                                <div className="p-3 rounded-2xl bg-brand-bg/50 dark:bg-black/40 border border-brand-border/30 dark:border-white/5 flex flex-col relative overflow-hidden group/item">
                                  <div className="absolute top-0 right-0 w-8 h-8 bg-brand-blue/5 -mr-4 -mt-4 rounded-full group-hover/item:scale-150 transition-transform" />
                                  <span className="text-[8px] font-bold text-brand-text-secondary uppercase tracking-widest mb-1.5 opacity-60">Movim. 12M</span>
                                  <div className="flex items-baseline gap-1 relative z-10">
                                    <span className="text-[18px] font-black tracking-tighter text-brand-blue">
                                      {Math.round(r.total_mov).toLocaleString()}
                                    </span>
                                  </div>
                                </div>
                              </>
                            )}
                          </div>

                          {/* Quick Badges */}
                          <div className="flex flex-wrap gap-2 mb-6">
                            {needsPurchase && (
                              <div className="flex items-center gap-1.5 bg-brand-orange/5 text-brand-orange text-[8px] font-black px-2.5 py-1 rounded-lg uppercase border border-brand-orange/10">
                                <div className="w-1 h-1 rounded-full bg-brand-orange animate-pulse" />
                                <ShoppingCart className="w-3 h-3" /> Compra
                              </div>
                            )}
                            {isTransferable && (
                              <div className="flex items-center gap-1.5 bg-brand-green/5 text-brand-green text-[8px] font-black px-2.5 py-1 rounded-lg uppercase border border-brand-green/10">
                                <div className="w-1 h-1 rounded-full bg-brand-green animate-pulse" />
                                <ArrowRightLeft className="w-3 h-3" /> Transferência
                              </div>
                            )}
                            {isDeadStock && (
                              <div className="flex items-center gap-1.5 bg-brand-bg/40 dark:bg-black/40 text-brand-text-secondary text-[8px] font-black px-2.5 py-1 rounded-lg uppercase border border-brand-border/30 dark:border-white/5">
                                <Ghost className="w-3 h-3" /> Estoque Parado
                              </div>
                            )}
                            {isExcess && (
                              <div className="flex items-center gap-1.5 bg-brand-purple/5 text-brand-purple text-[8px] font-black px-2.5 py-1 rounded-lg uppercase border border-brand-purple/10">
                                <TrendingDown className="w-3 h-3" /> Excesso
                              </div>
                            )}
                          </div>

                          {/* Transfer Section if available */}
                          {(transferableMap[r.cod] || []).filter(opt => opt.filial !== r.filial.split(' - ')[0] && opt.saldo > 0).length > 0 && (
                            <div className="mb-6">
                              <span className="text-[8px] font-bold text-brand-text-secondary uppercase tracking-[0.2em] mb-3 block opacity-50">Transferir de:</span>
                              <div className="flex flex-wrap gap-2">
                                {(transferableMap[r.cod] || [])
                                  .filter(opt => opt.filial !== r.filial.split(' - ')[0] && opt.saldo > 0)
                                  .slice(0, 4)
                                  .map((opt, i) => {
                                    const isSelected = cartItems[`${r.cod}-${r.filial}`]?.sourceFilial === opt.filial || cartItems[`${r.cod}-${r.filial}-${opt.filial.split(' - ')[0]}`]?.sourceFilial === opt.filial;
                                    return (
                                      <button 
                                        key={i} 
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase, opt.filial);
                                        }}
                                        className={`px-2.5 py-1.5 text-[8px] font-bold rounded-xl border transition-all flex items-center gap-2 group/btn ${
                                          isSelected 
                                            ? 'bg-brand-green text-white border-brand-green shadow-md shadow-brand-green/20' 
                                            : opt.total_mov === 0 
                                              ? 'bg-brand-green/5 text-brand-green border border-brand-green/10 dark:border-brand-green/20 hover:bg-brand-green hover:text-white' 
                                              : 'bg-brand-bg/40 dark:bg-black/40 text-brand-text-primary border border-brand-border dark:border-white/5 hover:border-brand-blue hover:text-brand-blue'
                                        }`}
                                      >
                                        <span className="tracking-tight">{opt.filial}</span>
                                        <div className={`w-1 h-1 rounded-full ${isSelected ? 'bg-white' : opt.total_mov === 0 ? 'bg-brand-green' : 'bg-brand-blue'}`} />
                                      </button>
                                    );
                                  })}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Action Footer */}
                        <div className="px-6 py-4 bg-brand-bg/30 dark:bg-black/20 border-t border-brand-border dark:border-white/5 flex items-center justify-between gap-4 mt-auto" onClick={e => e.stopPropagation()}>
                          <div className="flex flex-col gap-1">
                            <span className="text-[8px] font-bold text-brand-text-secondary uppercase tracking-widest opacity-60">Qtd.</span>
                            <div className="relative group/input">
                              <input 
                                type="number"
                                className="w-[84px] bg-brand-bg/50 dark:bg-black/40 border border-brand-border dark:border-white/5 rounded-xl px-3 py-1.5 text-[12px] font-black text-brand-text-primary dark:text-white focus:border-brand-blue outline-none transition-all shadow-sm"
                                value={desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase}
                                onChange={(e) => setDesiredQtys({
                                  ...desiredQtys,
                                  [`${r.cod}-${r.filial}`]: parseInt(e.target.value) || 0
                                })}
                              />
                            </div>
                          </div>

                          {isItemInCart(r.cod, r.filial) ? (
                            <button 
                              className="flex-1 bg-brand-red text-white h-10 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:brightness-110 active:scale-95 transition-all flex items-center justify-center gap-2 shadow-lg shadow-brand-red/20"
                              onClick={() => removeFromCart(`${r.cod}-${r.filial}`)}
                            >
                              <X className="w-4 h-4" /> Remover
                            </button>
                          ) : (
                            <button 
                              className="flex-1 bg-brand-blue text-white h-10 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:brightness-110 active:scale-95 transition-all flex items-center justify-center gap-2 shadow-lg shadow-brand-blue/20"
                              onClick={() => {
                                if (filters.criterio === 'TRANSFERENCIA') {
                                  addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? r.recommendedTransferQty, r.transferIdealFilial);
                                } else {
                                  addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase, undefined, true);
                                }
                              }}
                            >
                              <ShoppingCart className="w-4 h-4" /> Adicionar
                            </button>
                          )}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              ) : (
                <div className="overflow-x-auto p-4 bg-black/[0.02]">
                  <table className="w-full text-left text-xs border-separate border-spacing-0">
                      <thead>
                        <tr className="bg-black/5 dark:bg-white/5">
                          <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono">Cód</th>
                          <th className="px-6 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono">Item / Descrição</th>
                          {filters.criterio === 'TRANSFERENCIA' ? (
                            <>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Filial Origem</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono">Saldo Origem</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Filial Destino</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono">Saldo Destino</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Qtd. Recomendada</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Qtd. Desejada</th>
                              <th className="px-6 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono">Status / Justificativa</th>
                            </>
                          ) : filters.criterio === 'COMPRA' ? (
                            <>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono">Filial</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono">Saldo</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono">Mvto 12M</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono">Méd. Mes</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Curva</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Status</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Qtd. Sugerida Compra</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Qtd. Desejada</th>
                              <th className="px-6 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono">Status / Justificativa</th>
                            </>
                          ) : (
                            <>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono">Filial</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono">Saldo</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono">Mvto 12M</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono">Méd. Mes</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Curva</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Status</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono">Disponível Tranf.</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Qtd. Desejada</th>
                              <th className="px-6 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono">Onde Encontrar / Seleção</th>
                            </>
                          )}
                          <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center whitespace-nowrap font-mono">Ação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-brand-border">
                        {actionFilteredData.map((r: any, idx: number) => {
                          const color = CRIT_COLORS[r.statusSignal] || '#cbd5e1';
                          
                          // Clean filial name
                          const cleanFilial = cleanFilialName(r.filial);
                          const transferInfo = getTransferFiliais(r);

                          // Get transfer options (excluding current filial)
                          const others = (transferableMap[r.cod] || [])
                            .filter(opt => opt.filial !== r.filial.split(' - ')[0] && opt.saldo > 0);
                          
                          const totalOthers = others.reduce((acc, curr) => acc + curr.saldo, 0);

                          return (
                            <tr 
                              key={`${r.cod}-${r.filial}-${idx}`} 
                              onClick={() => setSelectedItem(r)}
                              className="hover:bg-brand-blue/[0.03] transition-all cursor-pointer group"
                            >
                                <td className="px-4 py-3">
                                  <div className="text-[10px] font-black text-brand-blue font-mono">#{r.cod}</div>
                                </td>
                                <td className="px-6 py-3">
                                  <div className="text-[11px] font-black text-brand-text-primary group-hover:text-brand-blue transition-colors break-words select-all" title={r.desc}>{r.desc}</div>
                                </td>
                                {filters.criterio === 'TRANSFERENCIA' ? (
                                  <>
                                    <td className="px-4 py-3 text-center">
                                      <div className="text-[9px] font-black text-brand-text-primary uppercase tracking-tight">
                                        {transferInfo.originName}
                                      </div>
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                      <span className="font-black text-[11px] text-brand-text-primary">
                                        {transferInfo.originSaldo.toLocaleString()}
                                      </span>
                                    </td>
                                    <td className="px-4 py-3 text-center">
                                      <div className="text-[9px] font-black text-brand-blue uppercase tracking-tight">
                                        {transferInfo.destName}
                                      </div>
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                      <span className="font-black text-[11px] text-brand-text-primary">
                                        {transferInfo.destSaldo.toLocaleString()}
                                      </span>
                                    </td>
                                    <td className="px-4 py-3 text-center">
                                      <div className="px-2 py-1 bg-brand-orange/10 text-brand-orange text-[11px] font-black rounded border border-brand-orange/20">
                                        {r.recommendedTransferQty}
                                      </div>
                                    </td>
                                    <td className="px-4 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                                      <input 
                                        type="number"
                                        className="w-16 bg-brand-bg/50 dark:bg-black/40 border border-brand-border dark:border-white/5 rounded-xl px-2 py-1 text-[11px] font-black text-center text-brand-text-primary dark:text-white focus:border-brand-blue outline-none transition-all shadow-inner"
                                        value={desiredQtys[`${r.cod}-${r.filial}`] ?? r.recommendedTransferQty}
                                        onChange={(e) => setDesiredQtys({
                                          ...desiredQtys,
                                          [`${r.cod}-${r.filial}`]: parseInt(e.target.value) || 0
                                        })}
                                      />
                                    </td>
                                    <td className="px-6 py-3">
                                      <div className="space-y-1.5 leading-tight">
                                        <TransferStatusBadge label={r.transferStatusLabel} />
                                        <div className="text-[10px] font-semibold text-brand-text-secondary italic max-w-[200px]">
                                          {r.transferJustification}
                                        </div>
                                      </div>
                                    </td>
                                  </>
                                ) : filters.criterio === 'COMPRA' ? (
                                  <>
                                    <td className="px-4 py-3">
                                      <div className="text-[9px] font-black text-brand-text-primary uppercase tracking-tight group-hover:text-brand-blue transition-colors">
                                        {cleanFilial}
                                      </div>
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                      <span className={`font-black text-[11px] ${r.saldo <= 0 ? 'text-brand-red' : 'text-brand-text-primary'}`}>{r.saldo.toLocaleString()}</span>
                                      <span className="ml-1 text-[7px] font-black text-brand-text-secondary opacity-50 uppercase font-mono">{r.un}</span>
                                    </td>
                                    <td className="px-4 py-3 text-right font-black text-brand-text-primary/80">{Math.round(r.total_mov).toLocaleString()}</td>
                                    <td className="px-4 py-3 text-right font-black text-brand-blue">{(r.total_mov / 12).toFixed(1)}</td>
                                    <td className="px-4 py-3 text-center">
                                      <span className={`px-2 py-0.5 rounded text-[8px] font-black ${
                                          r.curva === 'A' ? 'bg-brand-purple/10 text-brand-purple border border-brand-purple/20' :
                                          r.curva === 'B' ? 'bg-brand-blue/10 text-brand-blue border border-brand-blue/20' :
                                          'bg-brand-bg border border-brand-border text-brand-text-secondary'
                                      }`}>{r.curva}</span>
                                    </td>
                                    <td className="px-4 py-3 text-center">
                                      <StatusPill status={r.statusSignal} theme={theme} />
                                    </td>
                                    <td className="px-4 py-3 text-center font-black text-brand-red text-[11px]">
                                      <span className="px-2 py-1 bg-brand-red/10 text-brand-red rounded border border-brand-red/20 font-black">
                                        {r.suggestedPurchase.toLocaleString()}
                                      </span>
                                    </td>
                                    <td className="px-4 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                                      <input 
                                        type="number"
                                        className="w-16 bg-brand-bg/50 dark:bg-black/40 border border-brand-border dark:border-white/5 rounded-xl px-2 py-1 text-[11px] font-black text-center text-brand-text-primary dark:text-white focus:border-brand-blue outline-none transition-all shadow-inner"
                                        value={desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase}
                                        onChange={(e) => setDesiredQtys({
                                          ...desiredQtys,
                                          [`${r.cod}-${r.filial}`]: parseInt(e.target.value) || 0
                                        })}
                                      />
                                    </td>
                                    <td className="px-6 py-3">
                                      <div className="space-y-1.5 leading-tight">
                                        <span className="text-[10px] font-bold text-brand-red uppercase">Direcionado para Compra</span>
                                        <div className="text-[10px] font-semibold text-brand-text-secondary italic max-w-[200px]">
                                          Necessidade: {r.suggestedPurchase.toLocaleString()} un.
                                        </div>
                                      </div>
                                    </td>
                                  </>
                                ) : (
                                  <>
                                    <td className="px-4 py-3">
                                      <div className="text-[9px] font-black text-brand-text-primary uppercase tracking-tight group-hover:text-brand-blue transition-colors">
                                        {cleanFilial}
                                      </div>
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                      <span className={`font-black text-[11px] ${r.saldo <= 0 ? 'text-brand-red' : 'text-brand-text-primary'}`}>{r.saldo.toLocaleString()}</span>
                                      <span className="ml-1 text-[7px] font-black text-brand-text-secondary opacity-50 uppercase font-mono">{r.un}</span>
                                    </td>
                                    <td className="px-4 py-3 text-right font-black text-brand-text-primary/80">{Math.round(r.total_mov).toLocaleString()}</td>
                                    <td className="px-4 py-3 text-right font-black text-brand-blue">{(r.total_mov / 12).toFixed(1)}</td>
                                    <td className="px-4 py-3 text-center">
                                      <span className={`px-2 py-0.5 rounded text-[8px] font-black ${
                                          r.curva === 'A' ? 'bg-brand-purple/10 text-brand-purple border border-brand-purple/20' :
                                          r.curva === 'B' ? 'bg-brand-blue/10 text-brand-blue border border-brand-blue/20' :
                                          'bg-brand-bg border border-brand-border text-brand-text-secondary'
                                      }`}>{r.curva}</span>
                                    </td>
                                    <td className="px-4 py-3 text-center">
                                      <StatusPill status={r.statusSignal} theme={theme} />
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                      <span className={`font-black text-[11px] ${r.transferBalance > 0 ? 'text-brand-green' : 'text-brand-text-secondary opacity-20'}`}>
                                        {r.transferBalance > 0 ? r.transferBalance.toLocaleString() : '-'}
                                      </span>
                                    </td>
                                    <td className="px-4 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                                      <input 
                                        type="number"
                                        className="w-16 bg-brand-bg/50 dark:bg-black/40 border border-brand-border dark:border-white/5 rounded-xl px-2 py-1 text-[11px] font-black text-center text-brand-text-primary dark:text-white focus:border-brand-blue outline-none transition-all shadow-inner"
                                        value={desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase}
                                        onChange={(e) => setDesiredQtys({
                                          ...desiredQtys,
                                          [`${r.cod}-${r.filial}`]: parseInt(e.target.value) || 0
                                        })}
                                      />
                                    </td>
                                    <td className="px-6 py-3" onClick={(e) => e.stopPropagation()}>
                                      {others.length > 0 ? (
                                        <div className="flex flex-wrap gap-1 max-w-[250px]">
                                          {others.filter(o => o.saldo > 0).map((o, idx) => {
                                            const isSelected = cartItems[`${r.cod}-${r.filial}`]?.sourceFilial === o.filial || cartItems[`${r.cod}-${r.filial}-${o.filial.split(' - ')[0]}`]?.sourceFilial === o.filial;
                                            return (
                                              <button 
                                                key={idx} 
                                                onClick={() => {
                                                  addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase, o.filial);
                                                }}
                                                className={`px-1.5 py-0.5 rounded-[4px] text-[7px] font-black uppercase transition-all border ${
                                                  isSelected 
                                                  ? 'bg-brand-green text-white border-brand-green shadow-sm scale-110 z-10' 
                                                  : o.total_mov === 0
                                                    ? 'bg-brand-green/10 text-brand-green border-brand-green/20 hover:bg-brand-green/20'
                                                    : 'bg-brand-blue/5 text-brand-blue border-brand-blue/10 hover:bg-brand-blue/10'
                                                }`}
                                                title={`Saldo: ${o.saldo} • Mov 12M: ${o.total_mov}`}
                                              >
                                                {cleanFilialName(o.filial)} {o.total_mov === 0 && '• SM'}
                                              </button>
                                            );
                                          })}
                                        </div>
                                      ) : (
                                        <span className="text-[7px] font-black text-brand-text-secondary opacity-20 uppercase">Sem saldo na rede</span>
                                      )}
                                    </td>
                                  </>
                                )}
                                <td className="px-4 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                                  {isItemInCart(r.cod, r.filial) ? (
                                    <button 
                                      onClick={() => removeFromCart(`${r.cod}-${r.filial}`)}
                                      className="p-1.5 bg-brand-red/10 text-brand-red rounded border border-brand-red/20 hover:bg-brand-red hover:text-white transition-all"
                                      title="Remover do carrinho"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  ) : (
                                    <button 
                                      onClick={() => {
                                        if (filters.criterio === 'TRANSFERENCIA') {
                                          addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? r.recommendedTransferQty, r.transferIdealFilial);
                                        } else {
                                          addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase, undefined, true);
                                        }
                                      }}
                                      className="p-1.5 bg-brand-blue/10 text-brand-blue rounded border border-brand-blue/20 hover:bg-brand-blue hover:text-white transition-all"
                                      title="Adicionar ao carrinho"
                                    >
                                      <ShoppingCart className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </td>
                            </tr>
                          );
                        })}
                      </tbody>
                  </table>
                </div>
              )}

              <div className="p-6 border-t border-brand-border/30 dark:border-white/5 bg-black/[0.03] dark:bg-white/[0.02] backdrop-blur-3xl flex justify-between items-center">
                <div className="text-[9px] text-brand-text-secondary font-black font-mono uppercase tracking-[0.1em]">
                  PÁGINA {page + 1} DE {Math.max(1, totalPages)}
                  <span className="mx-3 opacity-20">|</span> {filteredData.filtered.length.toLocaleString()} SKUs INDEXADOS
                </div>
                <div className="flex gap-3">
                  <button 
                    disabled={page === 0}
                    onClick={() => setPage(p => p - 1)}
                    className="px-6 py-2.5 rounded-xl border border-brand-border/30 dark:border-white/10 hover:border-brand-blue hover:text-brand-blue transition-all uppercase font-black text-[9px] tracking-widest bg-black/[0.03] dark:bg-white/[0.04] group shadow-sm disabled:opacity-30 overflow-hidden relative"
                  >
                    <div className="relative z-10 flex items-center gap-2">
                      <ChevronLeft className="w-3.5 h-3.5" /> ANTERIOR
                    </div>
                  </button>
                  <button 
                    disabled={page >= totalPages - 1}
                    onClick={() => setPage(p => p + 1)}
                    className="px-6 py-2.5 rounded-xl border border-brand-border/30 dark:border-white/10 hover:border-brand-blue hover:text-brand-blue transition-all uppercase font-black text-[9px] tracking-widest bg-black/[0.03] dark:bg-white/[0.04] group shadow-sm disabled:opacity-30 overflow-hidden relative"
                  >
                    <div className="relative z-10 flex items-center gap-2">
                      PRÓXIMO <ChevronRight className="w-3.5 h-3.5" />
                    </div>
                  </button>
                </div>
              </div>
          </>
        )}
      </div>

          <AnimatePresence>
        {transferModalItem && (
          <TransferModal
            item={transferModalItem.item}
            initialQty={transferModalItem.qty}
            data={data}
            allBranches={allBranches}
            onClose={() => setTransferModalItem(null)}
            setCartItems={setCartItems}
            onOpenTransfers={() => {
              setActiveModule('transfers');
              setViewModeInternal('transfers');
            }}
          />
        )}
        {selectedItem && (
          <ItemDetailModal
            item={selectedItem}
            data={data}
            onClose={() => setSelectedItem(null)}
            theme={theme}
            selectedFiliais={selectedFiliais}
            filterAno={filterAno}
            addToCart={addToCart}
            removeFromCart={removeFromCart}
            isItemInCart={isItemInCart}
            cartItems={cartItems}
            allBranches={allBranches}
            setCartItems={setCartItems}
            onOpenTransfers={() => {
              if (setActiveModule) setActiveModule('transfers');
              setViewModeInternal('transfers');
            }}
          />
        )}
        {separationModal?.isOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-300">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white dark:bg-brand-card w-full max-w-md rounded-[2.5rem] border border-brand-border/20 shadow-2xl overflow-hidden"
            >
              <div className="p-8">
                <div className="flex gap-4 mb-6">
                  <div className="w-12 h-12 bg-brand-green/10 rounded-2xl flex items-center justify-center border border-brand-green/20 shadow-inner">
                    <Mail className="w-6 h-6 text-brand-green" />
                  </div>
                  <div className="w-12 h-12 bg-green-500/10 rounded-2xl flex items-center justify-center border border-green-500/20 shadow-inner">
                    <MessageSquare className="w-6 h-6 text-green-500" />
                  </div>
                </div>
                
                <h3 className="text-xl font-black text-brand-text-primary uppercase tracking-tight mb-2">Enviar para Separação</h3>
                <p className="text-xs text-brand-text-secondary mb-6 leading-relaxed">
                  Deseja confirmar a separação de materiais para <span className="font-bold text-brand-green">{separationModal.destBranch}</span>? 
                  Escolha enviar por <span className="font-bold text-brand-green">E-mail</span> ou instantaneamente via <span className="font-bold text-green-500">WhatsApp</span>.
                </p>

                <div className="space-y-4">
                  {/* Campo de E-mail */}
                  <div>
                    <label className="text-[10px] font-black text-brand-text-secondary uppercase tracking-widest ml-1 mb-2 block">E-mail de Destino</label>
                    <div className="relative group">
                      <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-text-secondary group-focus-within:text-brand-green transition-colors" />
                      <input 
                        type="email"
                        placeholder="exemplo@empresa.com.br"
                        className="w-full bg-black/5 dark:bg-white/5 border border-brand-border/10 h-14 rounded-2xl pl-12 pr-6 text-sm font-bold focus:border-brand-green/50 focus:ring-4 focus:ring-brand-green/5 outline-none transition-all placeholder:opacity-30"
                        value={separationModal.email}
                        onChange={(e) => setSeparationModal({ ...separationModal, email: e.target.value })}
                        autoFocus
                      />
                    </div>
                  </div>

                  {/* Campo de WhatsApp */}
                  <div>
                    <label className="text-[10px] font-black text-brand-text-secondary uppercase tracking-widest ml-1 mb-2 block">WhatsApp de Destino (Opcional)</label>
                    <div className="relative group">
                      <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-text-secondary group-focus-within:text-green-500 transition-colors" />
                      <input 
                        type="tel"
                        placeholder="+55 (11) 99999-0000"
                        className="w-full bg-black/5 dark:bg-white/5 border border-brand-border/10 h-14 rounded-2xl pl-12 pr-6 text-sm font-bold focus:border-green-500/50 focus:ring-4 focus:ring-green-500/5 outline-none transition-all placeholder:opacity-30"
                        value={separationModal.phone}
                        onChange={(e) => setSeparationModal({ ...separationModal, phone: e.target.value })}
                      />
                    </div>
                    <p className="text-[9px] text-brand-text-secondary opacity-60 ml-1 mt-1 font-bold">
                      Se deixado em branco, o WhatsApp abrirá para você selecionar o contato na hora de enviar.
                    </p>
                  </div>

                  {/* Google Sheets Checkbox */}
                  <div className="flex items-center gap-3 p-4 bg-brand-green/5 dark:bg-brand-green/10 border border-brand-green/10 rounded-2xl mt-4">
                    <input 
                      type="checkbox"
                      id="update-sheets-checkbox"
                      className="w-5 h-5 rounded-md border-zinc-300 dark:border-zinc-700 text-brand-green focus:ring-brand-green focus:ring-opacity-20 cursor-pointer accent-brand-green"
                      checked={updateSheets}
                      onChange={(e) => setUpdateSheets(e.target.checked)}
                    />
                    <label htmlFor="update-sheets-checkbox" className="text-xs font-bold text-brand-text-secondary cursor-pointer select-none">
                      Atualizar planilha do Google Sheets automaticamente
                    </label>
                  </div>
                </div>

                <div className="space-y-3 mt-8">
                  <div className="flex gap-3">
                    <button 
                      type="button"
                      disabled={isSendingEmail}
                      onClick={() => handleConfirmAndSend('email')}
                      className="flex-1 h-12 bg-brand-green text-white rounded-2xl text-[10px] font-black uppercase tracking-widest hover:brightness-110 active:scale-95 transition-all shadow-lg shadow-brand-green/30 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {isSendingEmail ? (
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )} 
                      Via E-mail
                    </button>

                    <button 
                      type="button"
                      disabled={isSendingEmail}
                      onClick={() => handleConfirmAndSend('whatsapp')}
                      className="flex-1 h-12 bg-green-600 hover:bg-green-500 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest active:scale-95 transition-all shadow-lg shadow-green-600/30 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      <MessageSquare className="w-4 h-4" />
                      Via WhatsApp
                    </button>
                  </div>

                  {/* PDF or Excel Direct Option inside Separation Modal */}
                  <div className="flex gap-3">
                    <button 
                      type="button"
                      disabled={isSendingEmail}
                      onClick={() => handleConfirmAndSend('pdf')}
                      className="flex-1 h-12 bg-rose-600 hover:bg-rose-500 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest active:scale-95 transition-all shadow-lg shadow-rose-600/20 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      <FileText className="w-4 h-4" />
                      Baixar PDF
                    </button>

                    <button 
                      type="button"
                      disabled={isSendingEmail}
                      onClick={() => handleConfirmAndSend('excel')}
                      className="flex-1 h-12 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest active:scale-95 transition-all shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4" />
                      Baixar Excel
                    </button>
                  </div>

                  <p className="text-[9px] text-brand-text-secondary opacity-60 text-center font-bold px-4 py-1">
                    Nota: O download conterá apenas os itens para separação desta filial ({separationModal.destBranch}).
                  </p>

                  <button 
                    type="button"
                    disabled={isSendingEmail}
                    onClick={() => setSeparationModal(null)}
                    className="w-full h-11 rounded-xl text-[10px] font-black uppercase tracking-widest text-brand-text-secondary bg-black/5 dark:bg-white/5 hover:bg-black/10 transition-all border border-brand-border/10 disabled:opacity-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </React.Fragment>
  );
}

function FinanceDashboardView({ 
  data, 
  filteredData, 
  dashboardConfig,
  onOpenPartner,
  onOpenGroup,
  selectedFiliais,
  onToggleFilial,
  onClearFilials,
  filters,
  setFilters,
  theme
}: { 
  data: DashboardData, 
  filteredData: any, 
  dashboardConfig: any,
  onOpenPartner: (p: string) => void,
  onOpenGroup: (g: string) => void,
  selectedFiliais: string[],
  onToggleFilial: (f: string) => void,
  onClearFilials: () => void,
  filters: { group: string },
  setFilters: { setGroup: (v: string) => void },
  theme: 'light' | 'dark'
}) {
  const [activeTab, setActiveTab] = useState<'evolution' | 'distribution' | 'partners'>('evolution');
  const chartColors = useMemo(() => ({
    grid: theme === 'dark' ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)",
    text: theme === 'dark' ? "#9ca3af" : "#334155",
    tooltipBg: theme === 'dark' ? "#1f2937" : "#ffffff",
    tooltipText: theme === 'dark' ? "#f9fafb" : "#0f172a"
  }), [theme]);

  const kpis = [
    { 
      label: `Total de ${dashboardConfig.actionLabel}`, 
      value: formatCurrency(filteredData.kpis.total), 
      sub: 'Período completo', 
      icon: FileSpreadsheet, 
      color: dashboardConfig.color, 
      bar: dashboardConfig.barColor,
      delta: filteredData.kpis.deltaTotal,
      deltaSuffix: '% MoM'
    },
    { 
      label: dashboardConfig.partnersLabel, 
      value: filteredData.kpis.partners, 
      sub: 'Parceiros ativos', 
      icon: Users, 
      color: 'text-brand-green', 
      bar: 'bg-brand-green',
      delta: filteredData.kpis.deltaPartners,
      deltaSuffix: ' novos'
    },
    { 
      label: 'Notas Fiscais', 
      value: filteredData.kpis.nfs, 
      sub: 'Notas Únicas', 
      icon: ClipboardList, 
      color: 'text-brand-yellow', 
      bar: 'bg-brand-yellow',
      delta: filteredData.kpis.deltaNFs,
      deltaSuffix: ' canais'
    },
    { 
      label: 'SKUs Únicos', 
      value: filteredData.kpis.items.toLocaleString(), 
      sub: 'Códigos de material distintos', 
      icon: Package, 
      color: 'text-brand-purple', 
      bar: 'bg-brand-purple' 
    },
  ];

  return (
    <div className="space-y-8">
      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi, idx) => (
          <motion.div 
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.05 }}
            key={kpi.label} 
            className="bg-brand-card dark:bg-brand-card/30 border border-brand-border dark:border-white/5 rounded-[2rem] p-6 relative overflow-hidden group hover:border-brand-blue/40 transition-all shadow-soft"
          >
            <div className={`absolute left-0 top-0 w-1 h-full ${kpi.bar} opacity-60 dark:opacity-40 group-hover:opacity-100 transition-opacity`} />
            <div className="flex justify-between items-start mb-4">
              <span className={`text-[9px] font-black uppercase tracking-[0.3em] font-mono leading-none ${kpi.color} opacity-80 dark:opacity-70`}>{kpi.label}</span>
              <div className={`p-2.5 rounded-lg ${kpi.bar}/10`}>
                <kpi.icon className={`w-4 h-4 ${kpi.color}`} />
              </div>
            </div>
            <div className="flex items-end gap-2.5">
              <div className={`text-2xl font-black tracking-tighter leading-none ${kpi.color}`}>{kpi.value}</div>
              {kpi.delta !== undefined && kpi.delta !== 0 && (
                <div className={`flex items-center text-[9px] font-black mb-0.5 px-2 py-0.5 rounded border ${kpi.delta > 0 ? 'bg-brand-green/10 text-brand-green border-brand-green/20' : 'bg-brand-red/10 text-brand-red border-brand-red/20'}`}>
                  {kpi.delta > 0 ? <ArrowUpRight className="w-3 h-3 mr-0.5" /> : <ArrowDownRight className="w-3 h-3 mr-0.5" />}
                  {Math.abs(kpi.delta || 0).toFixed(idx === 0 ? 1 : 0)}{kpi.deltaSuffix}
                </div>
              )}
            </div>
            <div className="text-[8px] text-brand-text-secondary font-bold tracking-widest mt-3 uppercase opacity-50 dark:opacity-30 font-mono">{kpi.sub}</div>
          </motion.div>
        ))}
      </div>

      {/* Performance por Unidade - Fixed in all tabs */}
      <div className="bg-brand-container/20 border-y border-brand-border/5 py-4 premium-shadow relative overflow-hidden">
          <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-brand-purple/5 blur-[100px] -mr-32 -mt-32 opacity-20 pointer-events-none" />
          
          <div className="max-w-7xl mx-auto px-4 mb-4 flex items-center justify-between gap-6 relative z-20">
            <div className="flex items-center gap-4">
              <h3 className="text-[9px] font-black uppercase tracking-[0.4em] text-brand-text-secondary font-mono flex items-center gap-2">
                <div className="w-4 h-0.5 bg-brand-purple rounded-full" />
                Performance por Unidade
              </h3>
            </div>
          </div>
          
          <div className="w-full px-6 pb-4 relative z-20">
            <div className="flex flex-wrap gap-2.5 justify-center max-w-full mx-auto">
            {data.filiais.map((f: string, idx: number) => {
              const isSelected = selectedFiliais.includes(f);
              const active = selectedFiliais.length === 0 || isSelected;
              
              return (
                <motion.div 
                  whileHover={{ y: -4, scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  key={f} 
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: idx * 0.01 }}
                  onClick={() => onToggleFilial(f)}
                  className={`px-6 py-4 rounded-xl border-2 transition-all cursor-pointer group flex items-center justify-center min-w-[140px] max-w-[200px] flex-1 min-h-[70px] relative overflow-hidden backdrop-blur-xl shadow-soft ${
                    isSelected 
                    ? 'bg-brand-purple shadow-[0_20px_40px_rgba(168,85,247,0.4)] border-brand-purple ring-2 ring-white/10' 
                    : 'bg-brand-bg/40 dark:bg-white/5 border-brand-border dark:border-white/10 hover:border-brand-purple/50 hover:bg-brand-hover hover:shadow-md'
                  } ${!active ? 'opacity-30 grayscale' : 'opacity-100'}`}
                >
                  <div className="relative z-10 text-center">
                    <div className={`text-[12px] font-black tracking-tighter uppercase line-clamp-1 transition-all ${isSelected ? 'text-white' : 'text-brand-text-primary dark:text-brand-text-secondary dark:group-hover:text-white'}`}>
                      {f.split(' - ')[0]}
                    </div>
                  </div>

                  {isSelected && (
                    <motion.div 
                      layoutId="glow-bg"
                      className="absolute inset-0 bg-gradient-to-tr from-white/20 via-transparent to-transparent pointer-events-none" 
                    />
                  )}
                </motion.div>
              );
            })}
            </div>
          </div>
        </div>

      <div className="flex flex-wrap gap-2 mb-8 bg-brand-card dark:bg-brand-card/30 p-2 rounded-3xl border border-brand-border/40 dark:border-brand-border/20 w-fit shadow-sm">
        {[
          { id: 'evolution', label: 'Evolução Mensal', icon: BarChart3 },
          { id: 'distribution', label: 'Top Categorias', icon: Box },
          { id: 'partners', label: `Principais ${dashboardConfig.partnersLabel}`, icon: Users }
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`flex items-center gap-3 px-6 py-3 rounded-2xl text-[11px] font-black uppercase tracking-widest transition-all ${
              activeTab === tab.id 
              ? 'bg-brand-blue text-white shadow-lg shadow-brand-blue/20 translate-y-[-2px]' 
              : 'bg-transparent text-brand-text-secondary hover:bg-brand-hover/60 hover:text-brand-text-primary'
            }`}
          >
            <tab.icon className={`w-4 h-4 ${activeTab === tab.id ? 'text-white' : 'text-brand-text-secondary'}`} />
            {tab.label}
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'evolution' && (
          <motion.div 
            key="evolution"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="grid grid-cols-1 gap-8"
          >
            {/* Main Chart */}
            <div className="bg-brand-card dark:bg-brand-container border border-brand-border dark:border-white/5 rounded-[3rem] p-6 lg:p-10 premium-shadow premium-glass relative overflow-hidden group">
              <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-brand-blue/5 blur-[100px] -mr-32 -mt-32 opacity-20 pointer-events-none" />
              <div className="flex items-center justify-between mb-12 relative z-10">
                <div className="space-y-1">
                  <h3 className="text-[10px] font-black uppercase tracking-[0.4em] text-brand-text-secondary font-mono flex items-center gap-4">
                    <div className="w-10 h-px bg-brand-blue/40" />
                    Evolução Mensal
                  </h3>
                  <div className="text-[13px] font-black text-brand-text-primary tracking-tight">FLUXO DE {dashboardConfig.actionLabel.toUpperCase()}</div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-2.5 h-2.5 rounded-full bg-brand-blue animate-pulse glow-blue" />
                  <span className="text-[9px] font-black text-brand-blue uppercase tracking-[0.2em] bg-brand-blue/10 px-4 py-2 rounded-xl border border-brand-blue/20">SINCRONIZAÇÃO EM TEMPO REAL</span>
                </div>
              </div>
              <div className="h-[500px] w-full relative z-10">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={filteredData.monthly} margin={{ top: 20, right: 10, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="buyingGradientFinance" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={dashboardConfig.actionLabel === 'Vendas' ? '#38e2a0' : '#4f7cff'} stopOpacity={0.8}/>
                        <stop offset="95%" stopColor={dashboardConfig.actionLabel === 'Vendas' ? '#38e2a0' : '#4f7cff'} stopOpacity={0.1}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartColors.grid} />
                    <XAxis 
                      dataKey="name" 
                      axisLine={false} 
                      tickLine={false} 
                      tick={{ fontSize: 10, fill: chartColors.text, fontWeight: 900, textTransform: 'uppercase' }} 
                      dy={15}
                    />
                    <YAxis 
                      axisLine={false} 
                      tickLine={false} 
                      tick={{ fontSize: 9, fill: chartColors.text, fontFamily: 'JetBrains Mono', fontWeight: 700 }}
                      tickFormatter={(v) => `R$ ${v >= 1000 ? (v/1000).toFixed(0) + 'k' : v}`}
                    />
                    <Tooltip 
                      cursor={{ fill: theme === 'dark' ? 'rgba(255, 255, 255, 0.03)' : 'rgba(0, 0, 0, 0.04)', radius: 12 }}
                      contentStyle={{ 
                        backgroundColor: chartColors.tooltipBg, 
                        border: `1px solid ${theme === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)'}`, 
                        borderRadius: '20px',
                        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.2)',
                        backdropFilter: 'blur(12px)',
                        padding: '16px',
                        color: chartColors.tooltipText
                      }}
                      itemStyle={{ fontSize: '14px', color: chartColors.tooltipText, fontWeight: '900' }}
                      labelStyle={{ color: chartColors.text, marginBottom: '10px', fontWeight: '900', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.2em' }}
                      formatter={(v: number) => [formatFullCurrency(v), 'Consolidado']}
                    />
                    <Bar 
                      dataKey="value" 
                      fill="url(#buyingGradientFinance)" 
                      radius={[12, 12, 4, 4]} 
                      barSize={48}
                      animationDuration={2000}
                      className="cursor-pointer hover:filter hover:brightness-125 transition-all"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </motion.div>
        )}

        {activeTab === 'distribution' && (
          <motion.div 
            key="distribution"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="grid grid-cols-1 gap-8"
          >
            {/* Top Categories List View */}
            <div className="bg-brand-card dark:bg-brand-container border border-brand-border dark:border-white/5 rounded-[3rem] p-6 lg:p-10 premium-shadow premium-glass relative overflow-hidden">
              <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-brand-purple/5 blur-[100px] -mr-32 -mt-32 opacity-20 pointer-events-none" />
              
              <div className="flex items-center justify-between mb-12 relative z-10">
                <div className="space-y-1">
                  <h3 className="text-[10px] font-black uppercase tracking-[0.3em] text-brand-text-secondary font-mono flex items-center gap-4">
                    <div className="w-10 h-px bg-brand-purple/40" />
                    DISTRIBUIÇÃO
                  </h3>
                  <div className="text-[13px] font-black text-brand-text-primary tracking-tight">TOP 15 CATEGORIAS</div>
                </div>
                <div className="p-4 bg-brand-purple/10 rounded-2xl border border-brand-purple/20 shadow-lg glow-purple">
                  <Box className="w-6 h-6 text-brand-purple" />
                </div>
              </div>

              <div className="relative z-10 overflow-hidden border border-brand-border dark:border-white/5 rounded-2xl bg-brand-bg/30 dark:bg-brand-card/20 backdrop-blur-sm shadow-sm">
                 <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                       <thead>
                          <tr className="bg-brand-bg/50 dark:bg-brand-card/40 border-b border-brand-border dark:border-white/5">
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono w-20">RANK</th>
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono uppercase truncate">NOME DA CATEGORIA ERP</th>
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono text-right whitespace-nowrap">VOLUME TOTAL</th>
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono text-center w-[250px]">REPRESENTatividade</th>
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono text-center w-24">AÇÃO</th>
                          </tr>
                       </thead>
                       <tbody className="divide-y divide-brand-border opacity-95">
                          {filteredData.top15Groups.map((group: any, idx: number) => {
                             const max = filteredData.top15Groups[0].value;
                             const ratio = (group.value / max) * 100;
                             return (
                               <motion.tr 
                                 key={group.fullName}
                                 initial={{ opacity: 0, x: -10 }}
                                 animate={{ opacity: 1, x: 0 }}
                                 transition={{ delay: idx * 0.03 }}
                                 className="group hover:bg-brand-purple/[0.04] transition-all cursor-pointer"
                                 onClick={() => onOpenGroup(group.fullName)}
                               >
                                  <td className="px-6 py-4">
                                     <span className="inline-flex items-center justify-center w-8 h-8 text-[10px] font-black font-mono text-brand-text-primary dark:text-brand-text-secondary bg-gray-100 dark:bg-brand-bg/50 rounded-lg border border-brand-border shadow-sm group-hover:bg-brand-purple group-hover:text-white group-hover:border-brand-purple transition-all duration-300">
                                       {String(idx + 1).padStart(2, '0')}
                                     </span>
                                  </td>
                                  <td className="px-6 py-4">
                                     <div className="flex flex-col">
                                        <div className="text-[13px] font-black text-brand-text-primary group-hover:text-brand-purple transition-colors uppercase tracking-tight line-clamp-1">
                                           {group.fullName}
                                        </div>
                                        <div className="text-[8px] font-black text-brand-text-secondary opacity-60 dark:opacity-40 uppercase tracking-widest mt-0.5 font-mono">
                                           ESTRATÉGICO • ERP_GRP_{idx + 1}
                                        </div>
                                     </div>
                                  </td>
                                  <td className="px-6 py-4 text-right">
                                     <span className="text-[16px] font-black text-brand-text-primary group-hover:text-brand-purple transition-colors font-mono tracking-tighter">
                                        {formatCurrency(group.value)}
                                     </span>
                                  </td>
                                  <td className="px-6 py-4">
                                     <div className="flex items-center gap-4">
                                        <div className="flex-1 h-1.5 bg-gray-100 dark:bg-black/40 rounded-full overflow-hidden p-0.5 shadow-inner border border-brand-border">
                                           <motion.div 
                                             initial={{ width: 0 }}
                                             animate={{ width: `${ratio}%` }}
                                             transition={{ duration: 1.5, ease: "easeOut" }}
                                             className="h-full bg-gradient-to-r from-brand-purple/40 to-brand-purple rounded-full shadow-[0_0_8px_rgba(139,92,246,0.3)] group-hover:shadow-[0_0_12px_rgba(139,92,246,0.5)] transition-all"
                                           />
                                        </div>
                                        <span className="text-[10px] font-black font-mono text-brand-purple w-10 text-right">{Math.round(ratio)}%</span>
                                     </div>
                                  </td>
                                  <td className="px-6 py-4 text-center">
                                     <button className="w-10 h-10 inline-flex items-center justify-center bg-brand-purple/10 text-brand-purple rounded-xl border border-brand-purple/20 group-hover:bg-brand-purple group-hover:text-white group-hover:border-brand-purple group-hover:shadow-lg group-hover:shadow-brand-purple/20 transition-all duration-300">
                                        <ChevronRight className="w-5 h-5 group-hover:translate-x-0.5 transition-transform" />
                                     </button>
                                  </td>
                               </motion.tr>
                             );
                          })}
                       </tbody>
                    </table>
                 </div>
              </div>
            </div>
          </motion.div>
        )}

        {activeTab === 'partners' && (
          <motion.div 
            key="partners"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="grid grid-cols-1 gap-8"
          >
            {/* Ranking / Concentration List View */}
            <div className="bg-brand-card dark:bg-brand-container border border-brand-border dark:border-white/5 rounded-[3rem] p-6 lg:p-10 premium-shadow premium-glass relative overflow-hidden">
              <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-brand-green/5 blur-[100px] -mr-32 -mt-32 opacity-20 pointer-events-none" />
              
              <div className="flex items-center justify-between mb-12 relative z-10">
                <div className="space-y-1">
                  <h3 className="text-[10px] font-black uppercase tracking-[0.3em] text-brand-text-secondary font-mono flex items-center gap-4">
                    <div className="w-10 h-px bg-brand-green/40" />
                    RANKING E CONCENTRAÇÃO
                  </h3>
                  <div className="text-[13px] font-black text-brand-text-primary tracking-tight uppercase">PRINCIPAIS {dashboardConfig.partnersLabel}</div>
                </div>
                <div className="flex items-center gap-3 bg-brand-green/10 px-5 py-2.5 rounded-2xl border border-brand-green/20 shadow-lg glow-green">
                  <Users className="w-4 h-4 text-brand-green" />
                  <span className="text-[10px] font-black text-brand-green uppercase tracking-[0.2em]">{filteredData.topPartners.length} LÍDERES</span>
                </div>
              </div>

              <div className="relative z-10 overflow-hidden border border-brand-border dark:border-white/5 rounded-2xl bg-brand-bg/30 dark:bg-brand-card/20 backdrop-blur-sm shadow-sm">
                 <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                       <thead>
                          <tr className="bg-brand-bg/50 dark:bg-brand-card/40 border-b border-brand-border dark:border-white/5">
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono w-20">RANK</th>
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono uppercase truncate">NOME DO {dashboardConfig.partnersLabel}</th>
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono text-right whitespace-nowrap">VOLUME TOTAL</th>
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono text-center w-[250px]">REPRESENTatividade</th>
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono text-center w-24">AÇÃO</th>
                          </tr>
                       </thead>
                       <tbody className="divide-y divide-brand-border opacity-95">
                          {filteredData.topPartners.map((partner: any, idx: number) => {
                             const max = filteredData.topPartners[0].value;
                             const ratio = (partner.value / max) * 100;
                             return (
                               <motion.tr 
                                 key={partner.name}
                                 initial={{ opacity: 0, x: -10 }}
                                 animate={{ opacity: 1, x: 0 }}
                                 transition={{ delay: idx * 0.03 }}
                                 className="group hover:bg-brand-green/[0.04] transition-all cursor-pointer"
                                 onClick={() => onOpenPartner(partner.name)}
                               >
                                  <td className="px-6 py-4">
                                     <span className="inline-flex items-center justify-center w-8 h-8 text-[10px] font-black font-mono text-brand-text-primary dark:text-brand-text-secondary bg-gray-100 dark:bg-brand-bg/50 rounded-lg border border-brand-border shadow-sm group-hover:bg-brand-green group-hover:text-white group-hover:border-brand-green transition-all duration-300">
                                       {String(idx + 1).padStart(2, '0')}
                                     </span>
                                  </td>
                                  <td className="px-6 py-4">
                                     <div className="flex flex-col">
                                        <div className="text-[13px] font-black text-brand-text-primary group-hover:text-brand-green transition-colors uppercase tracking-tight line-clamp-1">
                                           {partner.name}
                                        </div>
                                        <div className="text-[8px] font-black text-brand-text-secondary opacity-60 dark:opacity-40 uppercase tracking-widest mt-0.5">
                                           ID: {(idx + 1000).toString(16).toUpperCase()} • PREPOSTO
                                        </div>
                                     </div>
                                  </td>
                                  <td className="px-6 py-4 text-right">
                                     <span className="text-[16px] font-black text-brand-text-primary group-hover:text-brand-green transition-colors font-mono tracking-tighter">
                                        {formatCurrency(partner.value)}
                                     </span>
                                  </td>
                                  <td className="px-6 py-4">
                                     <div className="flex items-center gap-4">
                                        <div className="flex-1 h-1.5 bg-gray-100 dark:bg-black/40 rounded-full overflow-hidden p-0.5 shadow-inner border border-brand-border">
                                           <motion.div 
                                             initial={{ width: 0 }}
                                             animate={{ width: `${ratio}%` }}
                                             transition={{ duration: 1.5, ease: "easeOut" }}
                                             className="h-full bg-gradient-to-r from-brand-green/40 to-brand-green rounded-full shadow-[0_0_8px_rgba(34,197,94,0.3)] group-hover:shadow-[0_0_12px_rgba(34,197,94,0.5)] transition-all"
                                           />
                                        </div>
                                        <span className="text-[10px] font-black font-mono text-brand-green w-10 text-right">{Math.round(ratio)}%</span>
                                     </div>
                                  </td>
                                  <td className="px-6 py-4 text-center">
                                     <button className="w-10 h-10 inline-flex items-center justify-center bg-brand-green/10 text-brand-green rounded-xl border border-brand-green/20 group-hover:bg-brand-green group-hover:text-white group-hover:border-brand-green group-hover:shadow-lg group-hover:shadow-brand-green/20 transition-all duration-300">
                                        <ChevronRight className="w-5 h-5 group-hover:translate-x-0.5 transition-transform" />
                                     </button>
                                  </td>
                               </motion.tr>
                             );
                          })}
                       </tbody>
                    </table>
                 </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function TransferModal({
  item,
  initialQty,
  data,
  allBranches,
  onClose,
  setCartItems,
  onOpenTransfers
}: {
  item: any,
  initialQty?: number,
  data: DashboardData | null,
  allBranches: { code: string, fullName: string }[],
  onClose: () => void,
  setCartItems: React.Dispatch<React.SetStateAction<Record<string, any>>>,
  onOpenTransfers?: () => void
}) {
  const sourceCode = item.filial ? item.filial.split(' - ')[0].trim() : '';
  const availableDestinations = useMemo(() => {
    return allBranches.filter(b => b.code !== sourceCode);
  }, [allBranches, sourceCode]);

  const [globalQty, setGlobalQty] = useState<number>(() => {
    if (initialQty && initialQty > 0) return initialQty;
    return item.saldo > 0 ? item.saldo : 1;
  });

  const [destSelections, setDestSelections] = useState<Record<string, { selected: boolean, qty: number }>>(() => {
    const initial: Record<string, { selected: boolean, qty: number }> = {};
    const defaultQty = initialQty || (item.saldo > 0 ? item.saldo : 1);
    availableDestinations.forEach((b, idx) => {
      initial[b.code] = { selected: idx === 0, qty: idx === 0 ? defaultQty : 0 };
    });
    return initial;
  });

  const handleToggleBranch = (code: string) => {
    setDestSelections(prev => {
      const current = prev[code] || { selected: false, qty: 0 };
      const nextSelected = !current.selected;
      return {
        ...prev,
        [code]: {
          selected: nextSelected,
          qty: nextSelected ? (current.qty > 0 ? current.qty : globalQty) : 0
        }
      };
    });
  };

  const handleBranchQtyChange = (code: string, newQty: number) => {
    setDestSelections(prev => ({
      ...prev,
      [code]: {
        selected: newQty > 0 ? true : (prev[code]?.selected || false),
        qty: Math.max(0, newQty)
      }
    }));
  };

  const handleDistributeEqually = () => {
    const selectedCodes = Object.entries(destSelections).filter(([_, v]) => (v as any).selected).map(([k]) => k);
    if (selectedCodes.length === 0) return;
    const share = Math.max(1, Math.floor(globalQty / selectedCodes.length));
    setDestSelections(prev => {
      const updated = { ...prev };
      selectedCodes.forEach(code => {
        updated[code] = { selected: true, qty: share };
      });
      return updated;
    });
  };

  const totalAllocated = (Object.values(destSelections) as { selected: boolean, qty: number }[]).reduce((acc, v) => acc + (v.selected ? Number(v.qty || 0) : 0), 0);
  const countSelected = Object.values(destSelections).filter((v: any) => v.selected && v.qty > 0).length;

  const handleConfirmTransfer = () => {
    if (countSelected === 0) {
      alert("Selecione pelo menos uma filial de destino e defina a quantidade.");
      return;
    }

    if (totalAllocated <= 0) {
      alert("A quantidade total a transferir deve ser maior que zero.");
      return;
    }

    const newEntries: Record<string, any> = {};
    const successDetails: string[] = [];

    Object.entries(destSelections).forEach(([code, dataBranch]: [string, any]) => {
      if (dataBranch.selected && dataBranch.qty > 0) {
        const branchObj = availableDestinations.find(b => b.code === code);
        const destFullName = branchObj?.fullName || `${code} - NÚCLEO`;

        const destRecord = (data?.inventoryRecords || []).find(
          (ir: any) => ir.cod === item.cod && (
            ir.filial.startsWith(code) || 
            getBranchId(ir.filial) === getBranchId(code) || 
            cleanFilialName(ir.filial) === cleanFilialName(destFullName)
          )
        ) || {
          ...item,
          filial: destFullName,
          saldo: 0,
          total_mov: 0
        };

        const cartKey = `${item.cod}-${destRecord.filial}-${sourceCode}`;
        newEntries[cartKey] = {
          item: {
            ...destRecord,
            sourceSaldo: item.saldo
          },
          qty: dataBranch.qty,
          sourceFilial: item.filial,
          reason: item.total_mov === 0 ? 'Transferência - Item Sem Movimentação' : 'Transferência entre Unidades'
        };

        successDetails.push(`${dataBranch.qty} ${item.un || 'UN'} → Núcleo ${code}`);
      }
    });

    setCartItems(prev => ({
      ...prev,
      ...newEntries
    }));

    alert(`✅ Transferência adicionada com sucesso!\n\nItem: #${item.cod} - ${item.desc}\nOrigem: ${cleanFilialName(item.filial)}\n\nDestinos:\n• ${successDetails.join('\n• ')}\n\nOs itens foram adicionados à lista de transferências.`);
    
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-in fade-in duration-200">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="bg-white dark:bg-[#121827] w-full max-w-3xl rounded-[2.5rem] border border-brand-border/40 dark:border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="p-6 bg-brand-green/10 border-b border-brand-border/30 dark:border-white/10 flex justify-between items-start">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-brand-green/20 rounded-2xl flex items-center justify-center border border-brand-green/30 shadow-inner">
              <RefreshCcw className="w-6 h-6 text-brand-green" />
            </div>
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="px-2 py-0.5 bg-brand-green text-white text-[9px] font-black rounded uppercase tracking-wider">
                  SOLICITAR TRANSFERÊNCIA
                </span>
                <span className="text-xs font-mono text-brand-text-secondary font-black">#{item.cod}</span>
              </div>
              <h3 className="text-lg font-black text-brand-text-primary dark:text-white uppercase tracking-tight line-clamp-1">
                {item.desc}
              </h3>
              <p className="text-[10px] text-brand-text-secondary font-bold uppercase tracking-widest mt-0.5">
                Origem do Produto: <span className="text-brand-green font-black">{cleanFilialName(item.filial)}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-black/10 dark:hover:bg-white/10 rounded-xl transition-all text-brand-text-secondary"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 custom-scrollbar">
          {/* Origin Item Overview Banner */}
          <div className="p-4 bg-brand-bg/60 dark:bg-black/40 rounded-2xl border border-brand-border/30 dark:border-white/5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
            <div>
              <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-widest opacity-60">Saldo na Origem</span>
              <div className="text-lg font-black text-brand-text-primary dark:text-white mt-0.5">{item.saldo?.toLocaleString() || 0} {item.un || 'UN'}</div>
            </div>
            <div>
              <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-widest opacity-60">Giro 12M Origem</span>
              <div className="text-lg font-black text-brand-text-primary dark:text-white mt-0.5">{Math.round(item.total_mov || 0).toLocaleString()} {item.un || 'UN'}</div>
            </div>
            <div>
              <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-widest opacity-60">Fabricante</span>
              <div className="text-xs font-black text-brand-text-primary dark:text-white truncate mt-1">{item.fab || 'N/I'}</div>
            </div>
            <div>
              <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-widest opacity-60">Movimentação</span>
              <div className="mt-1">
                {item.total_mov === 0 ? (
                  <span className="px-2 py-0.5 bg-brand-green/20 text-brand-green text-[9px] font-black rounded border border-brand-green/30 uppercase tracking-widest">
                    SEM MOVIMENTAÇÃO
                  </span>
                ) : (
                  <span className="px-2 py-0.5 bg-brand-blue/20 text-brand-blue text-[9px] font-black rounded border border-brand-blue/30 uppercase tracking-widest">
                    COM GIRO
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Preset Global Quantity Adjustment */}
          <div className="bg-white dark:bg-black/20 p-5 rounded-2xl border border-brand-border/30 dark:border-white/5 space-y-3">
            <div className="flex justify-between items-center">
              <label className="text-[10px] font-black text-brand-text-secondary uppercase tracking-widest flex items-center gap-2">
                <Package className="w-3.5 h-3.5 text-brand-green" /> 1. DIGITE OU AJUSTE A QUANTIDADE A TRANSFERIR
              </label>
              <span className="text-[9px] font-bold text-brand-text-secondary opacity-60">
                Estoque disponível: {item.saldo} {item.un || 'UN'}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center border border-brand-border dark:border-white/10 rounded-2xl overflow-hidden bg-brand-bg/40 dark:bg-black/40">
                <button
                  type="button"
                  onClick={() => {
                    const next = Math.max(1, globalQty - 1);
                    setGlobalQty(next);
                  }}
                  className="px-4 py-2.5 hover:bg-black/5 dark:hover:bg-white/10 font-black text-brand-green text-sm transition-all"
                >
                  -
                </button>
                <input
                  type="number"
                  min={1}
                  value={globalQty}
                  onChange={(e) => setGlobalQty(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-20 text-center font-black text-sm bg-transparent outline-none text-brand-text-primary dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setGlobalQty(globalQty + 1)}
                  className="px-4 py-2.5 hover:bg-black/5 dark:hover:bg-white/10 font-black text-brand-green text-sm transition-all"
                >
                  +
                </button>
              </div>

              {/* Quick Presets */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setGlobalQty(1)}
                  className="px-3 py-1.5 text-[9px] font-black rounded-xl bg-black/5 dark:bg-white/5 hover:bg-brand-green/20 hover:text-brand-green border border-brand-border/20 transition-all uppercase"
                >
                  1 UN
                </button>
                <button
                  type="button"
                  onClick={() => setGlobalQty(5)}
                  className="px-3 py-1.5 text-[9px] font-black rounded-xl bg-black/5 dark:bg-white/5 hover:bg-brand-green/20 hover:text-brand-green border border-brand-border/20 transition-all uppercase"
                >
                  5 UN
                </button>
                <button
                  type="button"
                  onClick={() => setGlobalQty(10)}
                  className="px-3 py-1.5 text-[9px] font-black rounded-xl bg-black/5 dark:bg-white/5 hover:bg-brand-green/20 hover:text-brand-green border border-brand-border/20 transition-all uppercase"
                >
                  10 UN
                </button>
                {item.saldo > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setGlobalQty(Math.max(1, Math.floor(item.saldo / 2)))}
                      className="px-3 py-1.5 text-[9px] font-black rounded-xl bg-brand-green/10 text-brand-green border border-brand-green/20 hover:bg-brand-green hover:text-white transition-all uppercase"
                    >
                      50% ({Math.max(1, Math.floor(item.saldo / 2))})
                    </button>
                    <button
                      type="button"
                      onClick={() => setGlobalQty(item.saldo)}
                      className="px-3 py-1.5 text-[9px] font-black rounded-xl bg-brand-green/10 text-brand-green border border-brand-green/20 hover:bg-brand-green hover:text-white transition-all uppercase"
                    >
                      Tudo ({item.saldo})
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Destination Filiais Selector */}
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <label className="text-[10px] font-black text-brand-text-secondary uppercase tracking-widest flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-brand-green" /> 2. ESCOLHA PARA QUAIS FILIAIS MANDAR
              </label>
              <button
                type="button"
                onClick={handleDistributeEqually}
                className="text-[9px] font-black text-brand-green hover:underline uppercase tracking-wider flex items-center gap-1 cursor-pointer"
              >
                <RefreshCcw className="w-2.5 h-2.5" /> Dividir igualmente
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[280px] overflow-y-auto pr-1 custom-scrollbar">
              {availableDestinations.map((b) => {
                const destRecord = (data?.inventoryRecords || []).find(
                  (ir: any) => ir.cod === item.cod && (
                    ir.filial.startsWith(b.code) || 
                    getBranchId(ir.filial) === getBranchId(b.code) || 
                    cleanFilialName(ir.filial) === cleanFilialName(b.fullName)
                  )
                );
                const destSaldo = destRecord?.saldo || 0;
                const destMov = destRecord?.total_mov || 0;
                const isSelected = destSelections[b.code]?.selected || false;
                const currentBranchQty = destSelections[b.code]?.qty || 0;

                return (
                  <div
                    key={b.code}
                    onClick={() => handleToggleBranch(b.code)}
                    className={`p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                      isSelected
                        ? 'bg-brand-green/10 border-brand-green shadow-md dark:shadow-brand-green/5'
                        : 'bg-brand-bg/40 dark:bg-black/30 border-brand-border/30 dark:border-white/5 hover:border-brand-green/40'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                          className="w-4 h-4 rounded text-brand-green focus:ring-brand-green accent-brand-green cursor-pointer"
                        />
                        <div>
                          <div className="text-[11px] font-black text-brand-text-primary dark:text-white uppercase leading-tight">
                            Núcleo {b.code} - {cleanFilialName(b.fullName)}
                          </div>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-[9px] font-bold text-brand-text-secondary opacity-70">
                              Saldo Destino: <b className="text-brand-text-primary dark:text-white">{destSaldo} {item.un || 'UN'}</b>
                            </span>
                            <span className="text-[9px] font-bold text-brand-text-secondary opacity-70">
                              • Giro: <b className="text-brand-text-primary dark:text-white">{Math.round(destMov)}</b>
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Demand Badges */}
                      {destMov > 0 && destSaldo === 0 && (
                        <span className="px-2 py-0.5 bg-brand-red/20 text-brand-red text-[8px] font-black rounded border border-brand-red/30 uppercase tracking-widest shrink-0">
                          🔥 ALTA DEMANDA
                        </span>
                      )}
                      {destMov > 0 && destSaldo > 0 && (
                        <span className="px-2 py-0.5 bg-brand-blue/20 text-brand-blue text-[8px] font-black rounded border border-brand-blue/30 uppercase tracking-widest shrink-0">
                          COM GIRO
                        </span>
                      )}
                    </div>

                    {/* Quantity for this specific branch */}
                    {isSelected && (
                      <div className="flex items-center justify-between pt-2 border-t border-brand-green/20" onClick={e => e.stopPropagation()}>
                        <span className="text-[9px] font-black text-brand-green uppercase tracking-widest">Qtd a mandar:</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleBranchQtyChange(b.code, currentBranchQty - 1)}
                            className="w-6 h-6 rounded bg-brand-green/20 text-brand-green font-black text-xs hover:bg-brand-green hover:text-white transition-all flex items-center justify-center"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min={1}
                            value={currentBranchQty}
                            onChange={(e) => handleBranchQtyChange(b.code, parseInt(e.target.value) || 0)}
                            className="w-14 text-center text-xs font-black bg-white dark:bg-black/60 border border-brand-green/40 rounded-lg py-0.5 outline-none focus:ring-1 focus:ring-brand-green text-brand-text-primary dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleBranchQtyChange(b.code, currentBranchQty + 1)}
                            className="w-6 h-6 rounded bg-brand-green/20 text-brand-green font-black text-xs hover:bg-brand-green hover:text-white transition-all flex items-center justify-center"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-6 bg-black/[0.03] dark:bg-black/40 border-t border-brand-border/30 dark:border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-xs text-brand-text-secondary font-bold">
            Total a enviar: <b className="text-brand-green font-black text-sm">{totalAllocated} {item.un || 'UN'}</b> para <b className="text-brand-text-primary dark:text-white">{countSelected} filial(ais)</b>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest text-brand-text-secondary hover:bg-black/5 dark:hover:bg-white/5 transition-all border border-brand-border/20 flex-1 sm:flex-initial cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmTransfer}
              className="px-6 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest text-white bg-brand-green hover:brightness-110 active:scale-95 transition-all shadow-lg shadow-brand-green/20 flex items-center justify-center gap-2 flex-1 sm:flex-initial cursor-pointer"
            >
              <RefreshCcw className="w-4 h-4" /> Confirmar Transferência
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

function Dashboard() {
  const { logout, user, profile, isAdmin } = useAuth();
  const [activeModule, setActiveModule] = useState<Module>(() => {
    const saved = localStorage.getItem('cortex-activeModule') as Module;
    return ['dashboard', 'predictive', 'transfers', 'purchases', 'settings', 'users', 'audit', 'logs', 'permissions', 'integrations'].includes(saved) ? saved : 'dashboard';
  });
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('cortex-theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    if ((document as any).startViewTransition) {
      (document as any).startViewTransition(() => {
        setTheme(next);
        localStorage.setItem('cortex-theme', next);
      });
    } else {
      setTheme(next);
      localStorage.setItem('cortex-theme', next);
    }
  };

  useEffect(() => {
    // Adiciona classe de transição temporária para suavizar a troca de cores nas variáveis CSS
    document.documentElement.classList.add('theme-transitioning');
    
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    
    const timer = setTimeout(() => {
      document.documentElement.classList.remove('theme-transitioning');
    }, 500);
    
    return () => clearTimeout(timer);
  }, [theme]);

  const [appMode, setAppMode] = useState<AppMode>(() => {
    const saved = localStorage.getItem('cortex-appMode') as AppMode;
    return (saved === 'missing_items' || saved === 'purchases' || saved === 'sales') ? saved : 'missing_items';
  });
  const [screen, setScreen] = useState<Screen>(() => {
    const saved = localStorage.getItem('cortex-screen');
    if (!saved) return 'selection';
    const cached = localStorage.getItem('cortex_drive_cache_v1');
    if (saved === 'dashboard' && !cached && appMode === 'missing_items') return 'selection';
    return (saved === 'selection' || saved === 'upload' || saved === 'processing' || saved === 'error' || saved === 'dashboard') ? (saved as Screen) : 'selection';
  });
  const [loadingDrive, setLoadingDrive] = useState(false);

  const [viewType, setViewType] = useState<'grid' | 'table'>(() => {
    const saved = localStorage.getItem('cortex-viewType');
    return (saved === 'grid' || saved === 'table') ? saved : 'table';
  });

  const adminRedirected = useRef(false);

  useEffect(() => {
    if (profile?.role === 'Admin Master' && !adminRedirected.current) {
      adminRedirected.current = true;
      const cached = localStorage.getItem('cortex_drive_cache_v1');
      if (cached) {
        setScreen('dashboard');
      } else {
        setScreen('selection');
      }
      setActiveModule('dashboard');
    }
  }, [profile]);

  useEffect(() => {
    localStorage.setItem('cortex-viewType', viewType);
  }, [viewType]);

  useEffect(() => {
    localStorage.setItem('cortex-screen', screen);
  }, [screen]);

  useEffect(() => {
    localStorage.setItem('cortex-appMode', appMode);
  }, [appMode]);

  useEffect(() => {
    localStorage.setItem('cortex-activeModule', activeModule);
  }, [activeModule]);

  const fetchDriveData = useCallback(async (isInitial = false) => {
    const hasCache = !!localStorage.getItem('cortex_drive_cache_v1');
    if (isInitial && !hasCache) {
      setScreen('processing');
    } else if (isInitial && hasCache) {
      // If we have cached data, load silently and ensure screen is dashboard
      setScreen('dashboard');
    }
    setLoadingDrive(true);
    
    try {
      const newData = await carregarPlanilha();
      if (newData) {
        setData(newData);
        if (isInitial) setScreen('dashboard');
      } else if (isInitial && !hasCache) {
        setError('Falha crítica ao conectar com o Google Drive. Verifique a conexão e se o arquivo (CSV ou XLSX) está público.');
        setScreen('error');
      }
    } catch (err) {
      console.error('Refresh Error:', err);
      if (isInitial && !hasCache) {
        setError('Erro inesperado ao carregar dados remotos.');
        setScreen('error');
      }
    } finally {
      setLoadingDrive(false);
    }
  }, []);

  const [data, setData] = useState<DashboardData | null>(() => {
    try {
      const cached = localStorage.getItem('cortex_drive_cache_v1');
      if (cached) {
        console.log("Restores cached inventory data instantly on startup for super fast loading!");
        return JSON.parse(cached);
      }
    } catch (e) {
      console.warn("Could not parse cached data from localStorage:", e);
    }
    return null;
  });


  const [error, setError] = useState<string | null>(null);
  const [processingStep, setProcessingStep] = useState(0);
  
  // State for file upload
  const [file1, setFile1] = useState<File | null>(null); 
  
  const [selectedFiliais, setSelectedFiliais] = useState<string[]>([]);
  const [filterPartner, setFilterPartner] = useState<string>('');
  const [filterGroup, setFilterGroup] = useState<string>('');
  const [filterFab, setFilterFab] = useState<string>('');
  const [filterComprador, setFilterComprador] = useState<string>(() => {
    return localStorage.getItem('cortex-filterComprador') || '';
  });
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');

  useEffect(() => {
    localStorage.setItem('cortex-filterGroup', filterGroup);
  }, [filterGroup]);

  useEffect(() => {
    localStorage.setItem('cortex-filterFab', filterFab);
  }, [filterFab]);

  useEffect(() => {
    localStorage.setItem('cortex-filterComprador', filterComprador);
  }, [filterComprador]);

  useEffect(() => {
    localStorage.setItem('cortex-searchTerm', searchTerm);
  }, [searchTerm]);

  const [filterCriterio, setFilterCriterio] = useState<string>('');
  const [filterABC, setFilterABC] = useState<string>('');
  const [filterAno, setFilterAno] = useState<string>(() => {
    return localStorage.getItem('cortex-filterAno') || '';
  });

  useEffect(() => {
    localStorage.setItem('cortex-filterCriterio', filterCriterio);
  }, [filterCriterio]);

  useEffect(() => {
    localStorage.setItem('cortex-filterABC', filterABC);
  }, [filterABC]);

  useEffect(() => {
    localStorage.setItem('cortex-filterAno', filterAno);
  }, [filterAno]);

  // Clean all filters, searches, and branches when returning to the spreadsheet selection page
  useEffect(() => {
    if (screen === 'selection') {
      if (filterPartner !== '') setFilterPartner('');
      if (filterGroup !== '') setFilterGroup('');
      if (filterFab !== '') setFilterFab('');
      if (filterComprador !== '') setFilterComprador('');
      if (searchTerm !== '') setSearchTerm('');
      if (debouncedSearchTerm !== '') setDebouncedSearchTerm('');
      if (filterCriterio !== '') setFilterCriterio('');
      if (filterABC !== '') setFilterABC('');
      if (filterAno !== '') setFilterAno('');
      if (selectedFiliais.length > 0) setSelectedFiliais([]);
      
      localStorage.removeItem('cortex-filterGroup');
      localStorage.removeItem('cortex-filterFab');
      localStorage.removeItem('cortex-filterComprador');
      localStorage.removeItem('cortex-searchTerm');
      localStorage.removeItem('cortex-filterCriterio');
      localStorage.removeItem('cortex-filterABC');
      localStorage.removeItem('cortex-filterAno');
    }
  }, [screen]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchTerm]);
  const [selectedPartnerDetails, setSelectedPartnerDetails] = useState<string | null>(null);
  const [selectedGroupDetails, setSelectedGroupDetails] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const toggleFullScreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => {
        console.warn(`Fullscreen error: ${err.message}`);
      });
    } else {
      document.exitFullscreen();
    }
  };

  useEffect(() => {
    const handleFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Limpeza de cache e dados das planilhas para total privacidade ao sair ou fechar a página
  useEffect(() => {
    const handleCleanUp = () => {
      localStorage.removeItem('cortex_drive_cache_v1');
      localStorage.removeItem('cortex-screen');
      localStorage.removeItem('cortex-filterGroup');
      localStorage.removeItem('cortex-filterFab');
      localStorage.removeItem('cortex-filterComprador');
      localStorage.removeItem('cortex-searchTerm');
      localStorage.removeItem('cortex-filterCriterio');
      localStorage.removeItem('cortex-filterABC');
    };

    window.addEventListener('beforeunload', handleCleanUp);
    window.addEventListener('unload', handleCleanUp);
    return () => {
      window.removeEventListener('beforeunload', handleCleanUp);
      window.removeEventListener('unload', handleCleanUp);
    };
  }, []);

  const resetToSelection = () => {
    setScreen('selection');
    setFile1(null);
    // Reset all filters
    setSelectedFiliais([]);
    setFilterPartner('');
    setFilterGroup('');
    setFilterFab('');
    setFilterComprador('');
    setSearchTerm('');
    setFilterCriterio('');
    setFilterABC('');
    setSelectedPartnerDetails(null);
    setSelectedGroupDetails(null);
  };

  const steps = useMemo(() => {
    if (appMode === 'purchases' || appMode === 'sales') {
      return [
        'Detectando estrutura de ERP',
        'Filtrando transações NFE',
        'Agregando dados financeiros',
        'Finalizando visualizações'
      ];
    }
    return [
      'Lendo arquivo com SheetJS',
      'Processando níveis de estoque',
      'Analisando cobertura e rupturas',
      'Finalizando visualizações'
    ];
  }, [appMode]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement> | React.DragEvent) => {
    let file: File | undefined;
    
    if (e && 'dataTransfer' in e) {
      // DragEvent
      e.preventDefault();
      file = e.dataTransfer?.files?.[0];
    } else if (e) {
      // ChangeEvent
      file = (e.target as HTMLInputElement).files?.[0];
    }

    if (!file) return;

    await startProcessing([file]);
  };

  const startProcessing = async (files: File[]) => {
    setScreen('processing');
    setProcessingStep(0);

    try {
      // Process each file and merge results
      let mergedData: DashboardData | null = null;

      for (const file of files) {
        // Simulate steps for UI polish
        for (let i = 0; i < steps.length; i++) {
          setProcessingStep(i);
          await new Promise(r => setTimeout(r, 200));
        }

        const result = await processFile(file, appMode);
        
        if (!mergedData) {
          mergedData = result;
        } else {
          // Merge logic
          if (result.records) {
             mergedData.records = [...(mergedData.records || []), ...result.records];
          }
          if (result.inventoryRecords) {
             mergedData.inventoryRecords = [...(mergedData.inventoryRecords || []), ...result.inventoryRecords];
          }
          if (result.groups) mergedData.groups = [...new Set([...(mergedData.groups || []), ...result.groups])];
          if (result.fabs) mergedData.fabs = [...new Set([...(mergedData.fabs || []), ...result.fabs])];
          if (result.filiais) mergedData.filiais = [...new Set([...(mergedData.filiais || []), ...result.filiais])];
          mergedData.rowCount += result.rowCount;
        }
      }

      if (!mergedData) throw new Error("No data processed");

      setData(mergedData);
      
      // Auto-switch mode if the uploaded file contains only the opposite data type
      if (appMode === 'missing_items' && (!mergedData.inventoryRecords || mergedData.inventoryRecords.length === 0) && mergedData.records && mergedData.records.length > 0) {
        setAppMode('purchases');
      } else if (appMode !== 'missing_items' && (!mergedData.records || mergedData.records.length === 0) && mergedData.inventoryRecords && mergedData.inventoryRecords.length > 0) {
        setAppMode('missing_items');
      }

      setScreen('dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro desconhecido');
      setScreen('error');
    }
  };

  const onToggleFilial = (filial: string) => {
    setSelectedFiliais(prev => {
      const id = getBranchId(filial);
      const exists = prev.some(f => getBranchId(f) === id);
      if (exists) {
        return prev.filter(f => getBranchId(f) !== id);
      } else {
        return [...prev, filial];
      }
    });
  };

  const expandUnitAbbreviation = (un: string): string => {
    if (!un) return 'Unidade';
    const clean = un.trim().toUpperCase();
    const mapper: Record<string, string> = {
      'UN': 'Unidade',
      'UND': 'Unidade',
      'CX': 'Caixa',
      'CAIXA': 'Caixa',
      'FD': 'Fardo',
      'FARDO': 'Fardo',
      'PCT': 'Pacote',
      'PACOTE': 'Pacote',
      'PT': 'Pacote',
      'KG': 'Quilograma',
      'KILO': 'Quilograma',
      'QUILOGRAMA': 'Quilograma',
      'LT': 'Litro',
      'LITRO': 'Litro',
      'PAR': 'Par',
      'DZ': 'Dúzia',
      'DUZIA': 'Dúzia',
      'PC': 'Peça',
      'PEÇA': 'Peça',
      'M': 'Metro',
      'MT': 'Metro',
      'METRO': 'Metro',
      'RL': 'Rolo',
      'ROLO': 'Rolo',
      'SC': 'Saca',
      'SACA': 'Saca',
      'FR': 'Frasco',
      'FRASCO': 'Frasco',
      'BD': 'Balde',
      'BALDE': 'Balde',
      'GL': 'Galão',
      'GALAO': 'Galão',
      'BG': 'Bisnaga',
      'BISNAGA': 'Bisnaga',
      'CJ': 'Conjunto',
      'CONJUNTO': 'Conjunto',
      'MIL': 'Milheiro'
    };
    return mapper[clean] || un;
  };

  const handleExportExcel = (items: any[], type: string) => {
    const isTrans = type === 'Transferencia';
    let dataToExport: any[] = [];

    if (isTrans) {
      // Transferências: Agrupar por Núcleo Origem (Saída) e depois Núcleo Destino (Entrada)
      const tGroups: Record<string, Record<string, any[]>> = {};
      items.forEach(item => {
        const source = item.sourceFilial ? item.sourceFilial.split(' - ')[0] : 'REDE';
        const dest = item.filial ? item.filial.split(' - ')[0] : 'GERAL';
        if (!tGroups[source]) tGroups[source] = {};
        if (!tGroups[source][dest]) tGroups[source][dest] = [];
        tGroups[source][dest].push(item);
      });

      Object.entries(tGroups).forEach(([source, destMap]) => {
        Object.entries(destMap).forEach(([dest, groupItems]) => {
          groupItems.forEach(r => {
            dataToExport.push({
              'Núcleo Origem (Saída)': source,
              'Núcleo Destino (Entrada)': dest,
              'Agrupamento': `SAÍDA (ORIGEM): ${source} | DESTINO: ${dest}`,
              'Código': r.cod,
              'Produto': r.desc,
              'Grupo': r.grupo || '',
              'Curva': r.curva || '',
              'Unidade': expandUnitAbbreviation(r.un),
              'Saldo Origem': r.sourceSaldo || 0,
              'Saldo Destino': r.saldo || 0,
              'Quantidade Recomendada': r.recommendedTransferQty || 0,
              'Quantidade Desejada': r.desiredQty || 0,
              'Status': (r.transferStatusLabel || 'Transferível').replace('Parcial', 'Parcial').replace('TRANSF. INSUF.', 'Transferência Insuficiente'),
              'Observação': r.transferJustification || '',
              'Compra Complementar': r.transferStatusLabel?.includes('Compra') ? 'SIM' : 'NÃO'
            });
          });
        });
      });
    } else {
      // Purchases - Agrupar por Fornecedor (r.fab) e depois por Filial/Núcleo
      const pGroups: Record<string, Record<string, any[]>> = {};
      items.forEach(item => {
        const vendor = item.fab || 'NÃO INFORMADO';
        const branch = item.filial ? item.filial.split(' - ')[0] : 'GERAL';
        if (!pGroups[vendor]) pGroups[vendor] = {};
        if (!pGroups[vendor][branch]) pGroups[vendor][branch] = [];
        pGroups[vendor][branch].push(item);
      });

      Object.entries(pGroups).forEach(([vendor, branchMap]) => {
        Object.entries(branchMap).forEach(([branch, groupItems]) => {
          groupItems.forEach(r => {
            dataToExport.push({
              'Fornecedor': vendor,
              'Filial / Núcleo': branch,
              'Agrupamento': `FORNECEDOR: ${vendor} | FILIAL: ${branch}`,
              'Código': r.cod,
              'Produto': r.desc,
              'Unidade': expandUnitAbbreviation(r.un),
              'Saldo Atual': r.saldo || 0,
              'Quantidade Sugerida': r.suggestedPurchase || 0,
              'Quantidade Desejada': r.desiredQty || 0,
              'Quantidade Aprovada': r.desiredQty || 0,
              'Origem da Necessidade': r.transferStatusLabel?.includes('Parcial') ? 'Transferência Insuficiente' : (r.originReason || r.statusSignal || 'Ruptura'),
              'Curva': r.curva || '',
              'Status': r.statusSignal || 'Pendente'
            });
          });
        });
      });
    }

    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, type);
    XLSX.writeFile(wb, `Cortex_${type}_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const handleExportPDF = (items: any[], type: string) => {
    const doc = new jsPDF('l', 'mm', 'a4');
    const isTrans = type === 'Transferencia';
    
    const drawHeader = () => {
      doc.setFillColor(15, 23, 42); 
      doc.rect(0, 0, 297, 25, 'F');
      doc.setFontSize(18);
      doc.setTextColor(255, 255, 255);
      doc.text(`CORTEX - RELATÓRIO DE ${type.toUpperCase()}`, 14, 15);
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(`GERADO EM: ${new Date().toLocaleString('pt-BR')}`, 14, 21);
    };

    drawHeader();
    let currentY = 32;

    if (isTrans) {
      // Transferências: Agrupar por Núcleo Origem (Saída) e depois Núcleo Destino (Entrada)
      const tGroups: Record<string, Record<string, any[]>> = {};
      items.forEach(item => {
        const source = item.sourceFilial ? item.sourceFilial.split(' - ')[0] : 'REDE';
        const dest = item.filial ? item.filial.split(' - ')[0] : 'GERAL';
        if (!tGroups[source]) tGroups[source] = {};
        if (!tGroups[source][dest]) tGroups[source][dest] = [];
        tGroups[source][dest].push(item);
      });

      Object.entries(tGroups).forEach(([source, destMap]) => {
        Object.entries(destMap).forEach(([dest, groupItems]) => {
          if (currentY > 165) {
             doc.addPage();
             drawHeader();
             currentY = 32;
          }

          const totalQty = groupItems.reduce((acc, r) => acc + (r.desiredQty || 0), 0);

          // Sub-header for Source (Saída) + Destination
          doc.setFillColor(240, 253, 244); // light emerald
          doc.rect(14, currentY, 269, 8, 'F');
          doc.setFontSize(10);
          doc.setTextColor(4, 120, 87); // brand green
          doc.setFont('helvetica', 'bold');
          doc.text(`NÚCLEO ORIGEM (SAÍDA): ${source}   |   DESTINO: ${dest}   (${groupItems.length} ${groupItems.length === 1 ? 'item' : 'itens'})`, 18, currentY + 5.5);
          doc.setFont('helvetica', 'normal');
          currentY += 10;

          autoTable(doc, {
            startY: currentY,
            head: [['CÓDIGO', 'PRODUTO', 'UN', 'GRUPO', 'CURVA', 'SALDO ORIGEM', 'SALDO DESTINO', 'QTD. DESEJADA', 'STATUS']],
            body: groupItems.map(r => [
              r.cod, 
              r.desc, 
              expandUnitAbbreviation(r.un),
              r.grupo || '-',
              r.curva || '-',
              (r.sourceSaldo || 0).toLocaleString('pt-BR'), 
              (r.saldo || 0).toLocaleString('pt-BR'), 
              (r.desiredQty || 0).toLocaleString('pt-BR'), 
              (r.transferStatusLabel || 'OK').replace('Parcial', 'Parcial').replace('TRANSF. INSUF.', 'Transferência Insuficiente')
            ]),
            foot: [['TOTAL DA ROTA', `${groupItems.length} itens`, '', '', '', '', '', totalQty.toLocaleString('pt-BR'), '']],
            theme: 'grid',
            headStyles: { fillColor: [4, 120, 87], textColor: [255, 255, 255], fontSize: 7, halign: 'center', fontStyle: 'bold' },
            footStyles: { fillColor: [236, 253, 245], textColor: [4, 120, 87], fontSize: 7, halign: 'center', fontStyle: 'bold' },
            styles: { fontSize: 7, cellPadding: 2, halign: 'center' },
            columnStyles: { 
              0: { cellWidth: 20 },
              1: { cellWidth: 75, halign: 'left' },
              2: { cellWidth: 15 },
              3: { cellWidth: 30, halign: 'left' },
              4: { cellWidth: 12 },
              5: { cellWidth: 22 },
              6: { cellWidth: 22 },
              7: { cellWidth: 25 },
              8: { cellWidth: 38 }
            }
          });
          currentY = (doc as any).lastAutoTable.finalY + 8;
        });
      });
    } else {
      // Purchases: Agrupar por Fornecedor e depois por Filial / Núcleo
      const pGroups: Record<string, Record<string, any[]>> = {};
      items.forEach(item => {
        const vendor = item.fab || 'NÃO INFORMADO';
        const branch = item.filial ? item.filial.split(' - ')[0] : 'GERAL';
        if (!pGroups[vendor]) pGroups[vendor] = {};
        if (!pGroups[vendor][branch]) pGroups[vendor][branch] = [];
        pGroups[vendor][branch].push(item);
      });

      Object.entries(pGroups).forEach(([vendor, branchMap]) => {
        Object.entries(branchMap).forEach(([branch, groupItems]) => {
          if (currentY > 165) {
             doc.addPage();
             drawHeader();
             currentY = 32;
          }

          const totalQty = groupItems.reduce((acc, r) => acc + (r.desiredQty || 0), 0);

          // Sub-header for Vendor + Filial
          doc.setFillColor(254, 242, 242); // light red
          doc.rect(14, currentY, 269, 8, 'F');
          doc.setFontSize(10);
          doc.setTextColor(185, 28, 28); // brand red
          doc.setFont('helvetica', 'bold');
          doc.text(`FORNECEDOR: ${vendor}   |   FILIAL / NÚCLEO: ${branch}   (${groupItems.length} ${groupItems.length === 1 ? 'item' : 'itens'})`, 18, currentY + 5.5);
          doc.setFont('helvetica', 'normal');
          currentY += 10;

          autoTable(doc, {
            startY: currentY,
            head: [['CÓDIGO', 'PRODUTO', 'UNIDADE', 'SALDO ATUAL', 'SUGESTÃO', 'QTD. COMPRA', 'ORIGEM NECESSIDADE']],
            body: groupItems.map(r => [
              r.cod, 
              r.desc, 
              expandUnitAbbreviation(r.un), 
              (r.saldo || 0).toLocaleString('pt-BR'), 
              (r.suggestedPurchase || 0).toLocaleString('pt-BR'), 
              (r.desiredQty || 0).toLocaleString('pt-BR'), 
              r.transferStatusLabel?.includes('Parcial') ? 'TRANSFERÊNCIA INSUFICIENTE' : (r.originReason || r.statusSignal || 'RUPTURA')
            ]),
            foot: [['TOTAL DA FILIAL', `${groupItems.length} itens`, '', '', '', totalQty.toLocaleString('pt-BR'), '']],
            theme: 'grid',
            headStyles: { fillColor: [185, 28, 28], textColor: [255, 255, 255], fontSize: 7, halign: 'center', fontStyle: 'bold' },
            footStyles: { fillColor: [254, 242, 242], textColor: [185, 28, 28], fontSize: 7, halign: 'center', fontStyle: 'bold' },
            styles: { fontSize: 7, cellPadding: 2, halign: 'center' },
            columnStyles: { 
              0: { cellWidth: 22 },
              1: { cellWidth: 95, halign: 'left' },
              2: { cellWidth: 22 },
              3: { cellWidth: 25 },
              4: { cellWidth: 25 },
              5: { cellWidth: 30 },
              6: { cellWidth: 50 }
            }
          });
          currentY = (doc as any).lastAutoTable.finalY + 8;
        });
      });
    }

    doc.save(`Cortex_${type}_${new Date().toISOString().split('T')[0]}.pdf`);
  };

  const handlePrint = () => {
    window.print();
  };

  const dashboardConfig = useMemo(() => {
    if (appMode === 'purchases') {
      return {
        title: 'Dashboard de Compras',
        partnerLabel: 'Fornecedor',
        partnersLabel: 'Fornecedores',
        actionLabel: 'Compras',
        icon: TrendingDown,
        color: 'text-brand-blue',
        barColor: 'bg-brand-blue'
      };
    }
    if (appMode === 'missing_items') {
      return {
        title: 'Dashboard de Itens em Falta',
        partnerLabel: 'Fornecedor',
        partnersLabel: 'Fornecedores',
        actionLabel: 'Reposição',
        icon: AlertCircle,
        color: 'text-brand-yellow',
        barColor: 'bg-brand-yellow'
      };
    }
    return {
      title: 'Dashboard de Vendas',
      partnerLabel: 'Cliente',
      partnersLabel: 'Clientes',
      actionLabel: 'Vendas',
      icon: TrendingUp,
      color: 'text-brand-green',
      barColor: 'bg-brand-green'
    };
  }, [appMode]);

  const transferableMap = useMemo(() => {
    if (!data?.inventoryRecords) return {};
    const map: Record<string, { filial: string, saldo: number, total_mov: number }[]> = {};
    for (const rOriginal of data.inventoryRecords) {
      let r = { ...rOriginal };
      if (filterAno && r.mesesByYear && r.mesesByYear[parseInt(filterAno, 10)]) {
        const yearInt = parseInt(filterAno, 10);
        const meses = r.mesesByYear[yearInt];
        const total_mov = meses.reduce((a: number, b: number) => a + b, 0);
        r.total_mov = total_mov;
        r.saldoTransferivel = Math.max(0, r.saldo - total_mov);
      } else if (!filterAno && r.mesesByYear) {
        const years = Object.keys(r.mesesByYear).map(y => parseInt(y, 10));
        if (years.length > 0) {
          let sumTotal = 0;
          years.forEach(yr => {
            const yrMeses = r.mesesByYear![yr];
            if (yrMeses) {
              sumTotal += yrMeses.reduce((a: number, b: number) => a + b, 0);
            }
          });
          r.total_mov = sumTotal;
          r.saldoTransferivel = Math.max(0, r.saldo - sumTotal);
        }
      }
      
      if (r.saldoTransferivel > 0) {
        if (!map[r.cod]) map[r.cod] = [];
        map[r.cod].push({ 
          filial: r.filial.split(' - ')[0], 
          saldo: r.saldoTransferivel,
          total_mov: r.total_mov || 0
        });
      }
    }
    
    // Sort each item's options: SM (total_mov === 0) first, then by highest saldo
    Object.values(map).forEach(options => {
      options.sort((a, b) => {
        if (a.total_mov === 0 && b.total_mov !== 0) return -1;
        if (b.total_mov === 0 && a.total_mov !== 0) return 1;
        return b.saldo - a.saldo;
      });
    });

    return map;
  }, [data?.inventoryRecords, filterAno]);

  const staticInventoryFilters = useMemo(() => {
    if (!data?.inventoryRecords) return { groups: [], fabs: [], filiais: [] };
    const groups = new Set<string>();
    const fabs = new Set<string>();
    const filiais = new Set<string>();
    for (const r of data.inventoryRecords) {
      if (r.grupo) groups.add(r.grupo);
      if (r.fab) fabs.add(r.fab);
      if (r.filial) filiais.add(r.filial);
    }
    return {
      groups: Array.from(groups).sort(),
      fabs: Array.from(fabs).sort(),
      filiais: Array.from(filiais).sort()
    };
  }, [data?.inventoryRecords]);

  const currentMonthIdx = useMemo(() => {
    if (!data?.inventoryRecords) return 0;
    let lastMonthIdx = 0;
    for (let i = 11; i >= 0; i--) {
      const sum = data.inventoryRecords.slice(0, 500).reduce((acc: number, r: any) => acc + (r.meses[i] || 0), 0);
      if (sum > 0) { lastMonthIdx = i; break; }
    }
    return (lastMonthIdx + 1) % 12;
  }, [data?.inventoryRecords]);

  const enrichedInventoryRecords = useMemo(() => {
    if (!data?.inventoryRecords) return [];
    
    return data.inventoryRecords.map((rOriginal: any) => {
      let r = { ...rOriginal };
      if (filterAno && r.mesesByYear && r.mesesByYear[parseInt(filterAno, 10)]) {
        const yearInt = parseInt(filterAno, 10);
        r.meses = r.mesesByYear[yearInt];
        r.total_mov = r.meses.reduce((a: number, b: number) => a + b, 0);
        r.media = r.total_mov / 12;
        r.t1 = r.meses.slice(0, 3).reduce((a: number, b: number) => a + b, 0);
        r.t2 = r.meses.slice(3, 6).reduce((a: number, b: number) => a + b, 0);
        r.t3 = r.meses.slice(6, 9).reduce((a: number, b: number) => a + b, 0);
        r.t4 = r.meses.slice(9, 12).reduce((a: number, b: number) => a + b, 0);
        r.cobertura = r.media > 0 ? r.saldo / r.media : (r.saldo > 0 ? 99 : 0);
        r.sugestao = Math.max(0, (r.media * 2) - r.saldo);
        r.saldoTransferivel = Math.max(0, r.saldo - r.total_mov);
      } else if (!filterAno && r.mesesByYear) {
        const years = Object.keys(r.mesesByYear).map(y => parseInt(y, 10));
        if (years.length > 0) {
          const sumMeses = Array(12).fill(0);
          years.forEach(yr => {
            const yrMeses = r.mesesByYear![yr];
            if (yrMeses) {
              for (let m = 0; m < 12; m++) {
                sumMeses[m] += yrMeses[m] || 0;
              }
            }
          });
          r.meses = sumMeses;
          r.total_mov = r.meses.reduce((a: number, b: number) => a + b, 0);
          r.media = r.total_mov / 12;
          r.t1 = r.meses.slice(0, 3).reduce((a: number, b: number) => a + b, 0);
          r.t2 = r.meses.slice(3, 6).reduce((a: number, b: number) => a + b, 0);
          r.t3 = r.meses.slice(6, 9).reduce((a: number, b: number) => a + b, 0);
          r.t4 = r.meses.slice(9, 12).reduce((a: number, b: number) => a + b, 0);
          r.cobertura = r.media > 0 ? r.saldo / r.media : (r.saldo > 0 ? 99 : 0);
          r.sugestao = Math.max(0, (r.media * 2) - r.saldo);
          r.saldoTransferivel = Math.max(0, r.saldo - r.total_mov);
        }
      }

      const avg = r.total_mov / 12;
      let last3 = 0, prev3 = 0;
      for (let i = 1; i <= 3; i++) {
        last3 += r.meses[(currentMonthIdx - i + 12) % 12] || 0;
        prev3 += r.meses[(currentMonthIdx - i - 3 + 12) % 12] || 0;
      }

      const trend = prev3 > 0 ? (last3 / prev3) - 1 : 0;
      const trendFactor = 1 + Math.max(-0.5, Math.min(0.5, trend));
      
      let totalProjected = 0;
      const projectedDemand = [];
      for (let i = 0; i < 4; i++) {
        const val = r.meses[(currentMonthIdx + i) % 12] !== undefined ? r.meses[(currentMonthIdx + i) % 12] : avg;
        const demand = avg > 0 ? (val / avg) * avg * trendFactor : avg * trendFactor;
        projectedDemand.push(demand);
        totalProjected += demand;
      }

      const targetStock = totalProjected * 1.2; 
      const minStockOrigin = avg * 2.5;
      const availableSurplus = Math.max(0, Math.floor(r.saldo - minStockOrigin));
      
      const suggestedPurchase = Math.max(0, Math.ceil(targetStock - r.saldo));
      const coverage = avg > 0 ? r.saldo / (avg * trendFactor) : (r.saldo > 0 ? 99 : 0);

      let statusSignal = 'SAUDÁVEL';
      if (r.total_mov === 0 && r.saldo > 0) statusSignal = 'SEM_MOVIMENTO';
      else if (r.total_mov === 0 && r.saldo <= 0) statusSignal = 'SEM_DEMANDA';
      else if (coverage < 0.5 && r.total_mov > 0) statusSignal = 'RUPTURA';
      else if (coverage < 1.2 && r.total_mov > 0) statusSignal = 'REPOSIÇÃO';
      else if (r.saldo > r.total_mov) statusSignal = 'EXCESSO';

      const others = (transferableMap[r.cod] || []).filter(opt => opt.filial !== r.filial.split(' - ')[0]);
      const transferables = others.map(o => ({
        ...o,
        surplus: Math.max(0, Math.floor(o.saldo - (o.total_mov / 12) * 2.5))
      })).filter(o => o.surplus > 0);
      
      const totalNetworkSurplus = transferables.reduce((acc, curr) => acc + curr.surplus, 0);
      const hasTransfer = totalNetworkSurplus > 0;
      const hasDemandElsewhere = others.some(o => o.total_mov > 0);

      let transferIdealFilial = '-';
      let recommendedTransferQty = 0;
      let transferJustification = '-';
      let transferDirection: 'ENTRADA' | 'SAIDA' | 'NENHUMA' = 'NENHUMA';
      let transferStatusLabel = '';
      let saldoDestino = 0;

      const isLocalNeed = (['RUPTURA', 'REPOSIÇÃO'].includes(statusSignal) || (suggestedPurchase > 0 && statusSignal === 'SAUDÁVEL')) && r.total_mov > 0;
      if (isLocalNeed && hasTransfer) {
        transferDirection = 'ENTRADA';
        const bestSource = transferables[0]; 
        transferIdealFilial = bestSource.filial;
        recommendedTransferQty = Math.min(suggestedPurchase, totalNetworkSurplus);
        
        if (recommendedTransferQty < suggestedPurchase) {
          transferStatusLabel = 'Transferência Parcial + Compra';
        } else {
          transferStatusLabel = 'Direcionado para Transferência';
        }
        
        transferJustification = recommendedTransferQty < suggestedPurchase
          ? `Necessidade: ${suggestedPurchase}. Sobra rede: ${totalNetworkSurplus}. Compra complementar: ${suggestedPurchase - totalNetworkSurplus}.`
          : `Item em ${statusSignal.toLowerCase()}. Sobra disponível na rede.`;
        
        saldoDestino = r.saldo;
      }
      else if (hasDemandElsewhere && availableSurplus > 0) {
        const destinations = others.filter(o => o.total_mov > 0).sort((a, b) => b.total_mov - a.total_mov);
        if (destinations.length > 0) {
          transferDirection = 'SAIDA';
          const bestDest = destinations[0];
          transferIdealFilial = bestDest.filial;
          const destNeed = Math.ceil((bestDest.total_mov / 12) * 4);
          recommendedTransferQty = Math.min(availableSurplus, destNeed);
          
          transferJustification = statusSignal === 'SEM_MOVIMENTO' 
            ? `Item sem giro local (Saldo: ${r.saldo}). Demanda em ${bestDest.filial}.`
            : `Excesso de estoque local. Enviando excedente para ${bestDest.filial}.`;
          
          saldoDestino = bestDest.saldo;
          transferStatusLabel = 'Redistribuição de Excedente';
        }
      }

      const transferBalance = transferables.reduce((acc, curr) => acc + curr.surplus, 0);

      return { 
        ...r, 
        _normCod: normalizeString(r.cod),
        _normCatFab: normalizeString(r.num_cat_fab || ''),
        _normDesc: normalizeString(r.desc),
        _normFab: normalizeString(r.fab),
        _normGrupo: normalizeString(r.grupo),
        suggestedPurchase, 
        totalProjected, 
        coverage, 
        trend, 
        statusSignal, 
        projectedDemand, 
        hasTransfer, 
        transferBalance, 
        hasDemandElsewhere,
        transferIdealFilial,
        recommendedTransferQty,
        transferJustification,
        transferDirection,
        transferStatusLabel,
        availableSurplus,
        saldoDestino,
        totalNetworkSurplus
      };
    }).filter(Boolean);
  }, [data?.inventoryRecords, transferableMap, currentMonthIdx, filterAno]);

  const filteredData = useMemo(() => {
    if (!data) return null;

    if ((appMode === 'missing_items')) {
      const rawSearch = debouncedSearchTerm?.trim() || '';
      const isExactContainsSearch = rawSearch.includes('*');
      const cleanSearchTerm = isExactContainsSearch ? rawSearch.replace(/\*/g, '').trim() : rawSearch;

      const lowerSearch = cleanSearchTerm.toLowerCase();
      const normSearch = lowerSearch ? normalizeString(cleanSearchTerm) : '';
      
      const isItemCodeMatch = (r: any) => {
        if (!normSearch) return false;
        const normCod = r._normCod || normalizeString(r.cod);
        const normCatFab = r._normCatFab || normalizeString(r.num_cat_fab || '');
        if (normCod === normSearch || normCatFab === normSearch) return true;

        const rawCod = String(r.cod || '').toLowerCase().trim();
        const rawCatFab = String(r.num_cat_fab || '').toLowerCase().trim();
        if (rawCod === lowerSearch || rawCatFab === lowerSearch) return true;

        const codTokens = rawCod.split(/[^a-z0-9]+/);
        const catTokens = rawCatFab.split(/[^a-z0-9]+/);
        if (codTokens.includes(lowerSearch) || catTokens.includes(lowerSearch)) return true;
        if (normSearch && (codTokens.map(normalizeString).includes(normSearch) || catTokens.map(normalizeString).includes(normSearch))) return true;

        return false;
      };

      const hasAsteriskCodeMatch = (isExactContainsSearch && normSearch)
        ? enrichedInventoryRecords.some((r: any) => isItemCodeMatch(r))
        : false;

      const hasExactCodeMatch = (!isExactContainsSearch && normSearch) ? enrichedInventoryRecords.some((r: any) => {
        const normCod = r._normCod || normalizeString(r.cod);
        const normCatFab = r._normCatFab || normalizeString(r.num_cat_fab || '');
        return normCod === normSearch || normCatFab === normSearch;
      }) : false;

      const hasExactDescMatch = (!isExactContainsSearch && normSearch) ? enrichedInventoryRecords.some((r: any) => {
        const normDesc = r._normDesc || normalizeString(r.desc);
        return normDesc === normSearch;
      }) : false;
      
      const processedBase = [];
      const criteriaCounts = { ALL: 0, COMPRA: 0, TRANSFERENCIA: 0, URGENTE: 0, COMPRAR_JA: 0, COMPRAR_BREVE: 0, OK: 0, ESTOQUE_ALTO: 0, SEM_MOVIMENTO: 0 };
      const abcMetrics = { A: { items: 0, mov: 0 }, B: { items: 0, mov: 0 }, C: { items: 0, mov: 0 } };
      
      const metricsSummary = {
        totalSaldo: 0,
        totalMov: 0,
        totalValorRuptura: 0,
        totalCapitalExcesso: 0,
        totalSemGiroValue: 0,
        totalTransferableVolume: 0,
        stockoutHighABC: 0,
        uniqueItems: new Set<string>(),
        uniqueGroups: new Set<string>(),
        itemsInStockoutCount: new Set<string>(),
        excessCount: 0,
        semGiroCount: 0,
        filialAgg: {} as Record<string, number>,
        totalSugestaoSemestre: 0,
        totalCoverageValue: 0,
        coverageCount: 0,
        transferableCount: 0,
        lowMovCount: new Set<string>()
      };

      const filialStats: Record<string, { skus: number, stock: number, skusWithStock: number, totalMatching: number }> = {};
      data.filiais.forEach(f => filialStats[f] = { totalMatching: 0, skus: 0, stock: 0, skusWithStock: 0 });

      for (const r of enrichedInventoryRecords) {
        if (filterGroup && r.grupo !== filterGroup) continue;
        if (filterFab && r.fab !== filterFab) continue;
        if (filterABC && r.curva !== filterABC) continue;

        let searchScore = 0;
        if (normSearch) {
          const normCod = (r as any)._normCod || normalizeString(r.cod);
          const normCatFab = (r as any)._normCatFab || normalizeString(r.num_cat_fab || '');
          const normDesc = (r as any)._normDesc || normalizeString(r.desc);
          const normFab = (r as any)._normFab || normalizeString(r.fab);
          const normGrupo = (r as any)._normGrupo || normalizeString(r.grupo);
          
          const rawCod = String(r.cod || '').toLowerCase();
          const rawCatFab = String(r.num_cat_fab || '').toLowerCase();
          const rawDesc = String(r.desc || '').toLowerCase();

          if (isExactContainsSearch) {
            if (hasAsteriskCodeMatch) {
              if (isItemCodeMatch(r)) {
                searchScore = 1000;
              } else {
                continue; // Strictly exclude non-matching item codes
              }
            } else {
              // When no item code matches the asterisk search term, search description strictly
              const searchWords = lowerSearch.split(/\s+/).map(w => normalizeString(w)).filter(Boolean);
              const matchDesc = normDesc.includes(normSearch) || rawDesc.includes(lowerSearch);
              const matchDescWords = searchWords.length > 0 && searchWords.every(w => normDesc.includes(w) || rawDesc.includes(w));

              if (matchDesc || matchDescWords) {
                if (normDesc === normSearch || rawDesc === lowerSearch) searchScore = 900;
                else if (normDesc.startsWith(normSearch)) searchScore = 700;
                else searchScore = 500;
              } else {
                continue; // Exclude items that do NOT contain the term in description
              }
            }
          } else if (hasExactCodeMatch) {
            if (normCod === normSearch || normCatFab === normSearch) {
              searchScore = 1000;
            } else {
              continue;
            }
          } else if (hasExactDescMatch) {
            if (normDesc === normSearch) {
              searchScore = 1000;
            } else {
              continue;
            }
          } else {
            // 1º → Correspondência exata do “N° do item” ou “N° Catálogo Fabricante”
            if (normCod === normSearch || normCatFab === normSearch) searchScore = 1000;
            // 2º → Correspondência parcial do “N° do item” ou “N° Catálogo Fabricante”
            else if (normCod.startsWith(normSearch) || normCatFab.startsWith(normSearch)) searchScore = 800;
            else if (normCod.includes(normSearch) || normCatFab.includes(normSearch)) searchScore = 600;
            // 3º → Correspondência exata da “Descrição do item”
            else if (normDesc === normSearch) searchScore = 400;
            // 4º → Correspondência parcial da “Descrição do item”
            else if (normDesc.startsWith(normSearch)) searchScore = 300;
            else if (normDesc.includes(normSearch)) searchScore = 200;
            // 5º → Correspondência aproximada / outros campos
            else if (normFab.includes(normSearch) || normGrupo.includes(normSearch)) searchScore = 50;
            
            if (searchScore === 0) continue;
          }
        }

        if (filialStats[r.filial]) {
          filialStats[r.filial].totalMatching++;
          filialStats[r.filial].skus++;
          filialStats[r.filial].stock += (r.saldo || 0);
          if (r.saldo > 0) filialStats[r.filial].skusWithStock++;
        }

        const isBranchMatch = selectedFiliais.length === 0 || selectedFiliais.some(f => getBranchId(f) === getBranchId(r.filial));
        if (isBranchMatch) {
          const { statusSignal, suggestedPurchase, hasTransfer, transferDirection, coverage } = r;
          let pass = true;
          if (filterCriterio) {
            const act = (['RUPTURA', 'REPOSIÇÃO'].includes(statusSignal) || (suggestedPurchase > 0 && statusSignal === 'SAUDÁVEL')) && r.total_mov > 0;
            if (filterCriterio === 'COMPRA') pass = act;
            else if (filterCriterio === 'TRANSFERENCIA') pass = transferDirection === 'SAIDA';
            else if (filterCriterio === 'URGENTE') pass = statusSignal === 'RUPTURA';
            else if (filterCriterio === 'COMPRAR_JA') pass = statusSignal === 'REPOSIÇÃO';
            else if (filterCriterio === 'COMPRAR_BREVE') pass = suggestedPurchase > 0 && statusSignal === 'SAUDÁVEL';
            else if (filterCriterio === 'OK') pass = statusSignal === 'SAUDÁVEL' && suggestedPurchase === 0;
            else if (filterCriterio === 'ESTOQUE_ALTO') pass = statusSignal === 'EXCESSO';
            else if (filterCriterio === 'SEM_MOVIMENTO') pass = statusSignal === 'SEM_MOVIMENTO';
          }
          
          if (pass) {
            processedBase.push({ ...r, _searchScore: searchScore });
          }

          criteriaCounts.ALL++;
          const act = (['RUPTURA', 'REPOSIÇÃO'].includes(statusSignal) || (suggestedPurchase > 0 && statusSignal === 'SAUDÁVEL')) && r.total_mov > 0;
          if (act) criteriaCounts.COMPRA++;
          if (transferDirection === 'SAIDA') criteriaCounts.TRANSFERENCIA++;
          if (statusSignal === 'RUPTURA') criteriaCounts.URGENTE++;
          if (statusSignal === 'REPOSIÇÃO') criteriaCounts.COMPRAR_JA++;
          if (suggestedPurchase > 0 && statusSignal === 'SAUDÁVEL') criteriaCounts.COMPRAR_BREVE++;
          if (statusSignal === 'SAUDÁVEL' && suggestedPurchase === 0) criteriaCounts.OK++;
          if (statusSignal === 'EXCESSO') criteriaCounts.ESTOQUE_ALTO++;
          if (statusSignal === 'SEM_MOVIMENTO') criteriaCounts.SEM_MOVIMENTO++;

          if (abcMetrics[r.curva as keyof typeof abcMetrics]) {
            abcMetrics[r.curva as keyof typeof abcMetrics].items++;
            abcMetrics[r.curva as keyof typeof abcMetrics].mov += r.total_mov;
          }

          metricsSummary.totalSaldo += r.saldo;
          metricsSummary.totalMov += r.total_mov;
          metricsSummary.totalValorRuptura += (r.valor_ruptura || 0);
          if (statusSignal === 'EXCESSO') { metricsSummary.totalCapitalExcesso += (r.capital_parado || 0); metricsSummary.excessCount++; }
          if (statusSignal === 'SEM_MOVIMENTO') { metricsSummary.totalSemGiroValue += (r.capital_parado || 0); metricsSummary.semGiroCount++; }
          metricsSummary.totalTransferableVolume += (r.saldoTransferivel || 0);
          metricsSummary.uniqueItems.add(r.cod);
          if (r.grupo) metricsSummary.uniqueGroups.add(r.grupo);
          metricsSummary.totalSugestaoSemestre += suggestedPurchase;
          if (coverage !== undefined) { metricsSummary.totalCoverageValue += coverage; metricsSummary.coverageCount++; }
          metricsSummary.filialAgg[r.filial] = (metricsSummary.filialAgg[r.filial] || 0) + r.saldo;
          if (r.curva === 'A' && r.saldo <= 0) metricsSummary.stockoutHighABC++;
          if (r.saldo <= 0 && r.total_mov > 0) metricsSummary.itemsInStockoutCount.add(r.cod);
          if (r.total_mov > 0 && r.total_mov < 5) metricsSummary.lowMovCount.add(r.cod);
          if (r.saldo <= 0 && hasTransfer) metricsSummary.transferableCount++;
        }
      }

      return {
        inventory: {
          filtered: normSearch 
            ? processedBase.sort((a, b) => b._searchScore - a._searchScore || (a.desc || '').localeCompare(b.desc || '', 'pt-BR', { sensitivity: 'base' }))
            : processedBase.sort((a, b) => (a.desc || '').localeCompare(b.desc || '', 'pt-BR', { sensitivity: 'base' })),
          counts: criteriaCounts,
          critDistribution: Object.entries(criteriaCounts).filter(([n]) => !['ALL', 'COMPRA', 'TRANSFERENCIA'].includes(n)).map(([name, value]) => ({ name, value })),
          abcData: Object.entries(abcMetrics).map(([name, data]) => ({ name, items: data.items, mov: data.mov })),
          currentMonthIdx,
          transferableMap,
          filialStats,
          metrics: {
            ...metricsSummary,
            uniqueItems: metricsSummary.uniqueItems.size,
            uniqueGroups: metricsSummary.uniqueGroups.size,
            itemsInStockoutCount: metricsSummary.itemsInStockoutCount.size,
            lowMovCount: metricsSummary.lowMovCount.size,
            avgCoverage: metricsSummary.coverageCount > 0 ? metricsSummary.totalCoverageValue / metricsSummary.coverageCount : 0,
            criticalFiliaisCount: Object.keys(metricsSummary.filialAgg).length,
            totalItemsCount: metricsSummary.uniqueItems.size
          },
          availableGroups: staticInventoryFilters.groups,
          availableFabs: staticInventoryFilters.fabs,
          availableFiliais: staticInventoryFilters.filiais
        }
      };
    }

    const availableYears = [...new Set((data.records || []).map(r => r.ano).filter(Boolean))].sort((a, b) => Number(b) - Number(a));

    const res = { total: 0, nfs: new Set(), partners: new Set(), totalVolume: 0, items: new Set(), partnerAgg: {} as any, groupAgg: {} as any, filialAgg: {} as any, monthly: Array.from({ length: 12 }, (_, i) => ({ name: MONTH_NAMES[i], value: 0 })) };
    (data.records || []).forEach(r => {
      const isBranchMatch = selectedFiliais.length === 0 || selectedFiliais.some(f => getBranchId(f) === getBranchId(r.filial));
      const match = isBranchMatch && 
                    (!filterPartner || r.parceiro === filterPartner) && 
                    (!filterGroup || r.grupo === filterGroup) &&
                    (!filterFab || r.fab === filterFab) &&
                    (!filterComprador || r.comprador === filterComprador) &&
                    (!filterAno || String(r.ano) === filterAno);
      if (match) {
        res.total += r.total;
        res.nfs.add(`${r.nf}|${r.parceiro}`);
        res.partners.add(r.parceiro);
        res.totalVolume += r.qtde;
        res.items.add(r.codItem);
        res.monthly[r.mes - 1].value += r.total;
        res.partnerAgg[r.parceiro] = (res.partnerAgg[r.parceiro] || 0) + r.total;
        const g = r.grupo || 'OUTROS';
        res.groupAgg[g] = (res.groupAgg[g] || 0) + r.total;
        res.filialAgg[r.filial] = (res.filialAgg[r.filial] || 0) + r.total;
      }
    });

    const topPartners = Object.entries(res.partnerAgg).sort((a: any, b: any) => b[1] - a[1]).slice(0, 15).map(([name, value]: any) => ({ name, value }));
    const top15Groups = Object.entries(res.groupAgg).sort((a: any, b: any) => b[1] - a[1]).slice(0, 15).map(([name, value]: any) => ({ name: name.length > 25 ? name.slice(0, 23) + '...' : name, fullName: name, value }));
    const availablePartners = [...new Set((data.records || []).map(r => r.parceiro))].sort();
    const availableGroups = [...new Set((data.records || []).map(r => r.grupo || 'OUTROS'))].sort();
    const availableFabs = [...new Set((data.records || []).filter(r => r.fab && r.fab !== 'N/I').map(r => r.fab!))].sort();
    const availableCompradores = [...new Set((data.records || []).map(r => r.comprador || 'Outros'))].sort();

    const latestMonth = data.latestMonth || 1;
    let deltas: any = {};
    if (appMode === 'sales' || appMode === 'purchases') {
      const cRecs = (data.records || []).filter(r => r.mes === latestMonth);
      const pRecs = (data.records || []).filter(r => r.mes === latestMonth - 1);
      const cTotal = cRecs.reduce((a, r) => a + r.total, 0);
      const pTotal = pRecs.reduce((a, r) => a + r.total, 0);
      deltas.deltaTotal = pTotal > 0 ? ((cTotal - pTotal) / pTotal) * 100 : 0;
      deltas.deltaPartners = new Set(cRecs.map(r => r.parceiro)).size - new Set(pRecs.map(r => r.parceiro)).size;
      deltas.deltaNFs = new Set(cRecs.map(r => `${r.nf}|${r.parceiro}`)).size - new Set(pRecs.map(r => `${r.nf}|${r.parceiro}`)).size;
    }

    return {
      kpis: { total: res.total, nfs: res.nfs.size, partners: res.partners.size, items: res.items.size, totalVolume: res.totalVolume, ...deltas },
      latestMonthLabel: MONTH_NAMES[latestMonth - 1],
      monthly: res.monthly,
      topPartners,
      top15Groups,
      filialAgg: res.filialAgg,
      availablePartners,
      availableGroups,
      availableFabs,
      availableCompradores,
      availableYears
    };
  }, [data, appMode, filterPartner, filterGroup, filterFab, filterComprador, filterCriterio, filterABC, filterAno, debouncedSearchTerm, selectedFiliais, staticInventoryFilters, transferableMap]);

  const shouldHideSidebar = true;

  return (
    <div className={`min-h-screen bg-brand-bg relative flex overflow-hidden ${theme === 'dark' ? 'dark' : ''}`}>
      {/* Main Content Area */}
      <div className="flex-1 flex flex-col relative overflow-hidden bg-brand-bg transition-all duration-300">
        <AnimatePresence mode="wait">
          {activeModule === 'users' && isAdmin ? (
            <motion.div key="users" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="flex-1 overflow-auto p-8">
               <UsersManagement />
            </motion.div>
          ) : activeModule === 'audit' && isAdmin ? (
            <motion.div key="audit" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="flex-1 overflow-auto p-8">
               <AuditLogs />
            </motion.div>
          ) : isAdmin && !['dashboard', 'predictive', 'transfers', 'purchases'].includes(activeModule) ? (
            <motion.div key="generic" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="flex-1 flex flex-col items-center justify-center p-8 text-center uppercase">
               <Cpu className="w-16 h-16 text-brand-blue mb-4 opacity-20" />
               <h2 className="text-2xl font-black mb-2 tracking-tight text-brand-text-primary dark:text-white">{activeModule}</h2>
               <p className="text-brand-text-secondary max-w-md font-mono text-[10px] tracking-widest leading-loose">
                 ESTE MÓDULO ESTÁ SENDO CONFIGURADO E ESTARÁ DISPONÍVEL EM BREVE.
               </p>
            </motion.div>
          ) : ['dashboard', 'predictive', 'transfers', 'purchases'].includes(activeModule) ? (
            <AnimatePresence mode="wait">
              {screen === 'selection' ? (
            <motion.div 
              key="selection"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.05 }}
              className="h-screen flex flex-col items-center justify-center p-6 text-center relative"
            >
              <div className="absolute top-8 right-8 flex items-center gap-3">
                <div className="flex flex-col items-end hidden xs:flex">
                  <span className="text-[10px] font-black text-brand-text-primary dark:text-gray-200 uppercase leading-none">{profile?.displayName}</span>
                  <span className="text-[8px] text-brand-text-secondary opacity-50 font-mono italic uppercase tracking-tighter">{profile?.role}</span>
                </div>
                <button 
                  onClick={toggleTheme}
                  className="p-3 bg-brand-container border border-brand-border rounded-2xl text-brand-text-secondary hover:text-brand-blue hover:bg-brand-blue/5 transition-all shadow-xl premium-glass backdrop-blur-xl"
                >
                  {theme === 'light' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
                </button>
              </div>
              <div className="w-16 h-16 bg-brand-blue rounded-2xl flex items-center justify-center mb-6 shadow-xl shadow-brand-blue/20 animate-float">
                <LayoutDashboard className="text-white w-8 h-8" />
              </div>
              <h1 className="text-4xl font-black tracking-tight mb-12 uppercase italic text-black dark:text-white font-sans">SELECIONE A DASHBOARD</h1>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 w-full max-w-6xl px-4">
                <DashboardOption 
                  onClick={() => { setAppMode('purchases'); setScreen('upload'); }}
                  icon={<TrendingDown className="text-brand-blue w-12 h-12" />}
                  label="FINANCEIRO"
                  title="DASHBOARD COMPRAS"
                  description="Análise profunda de fornecedores, redução de custos e otimização do mix."
                  accent="blue"
                  subIcon={<ShoppingCart className="w-32 h-32" />}
                />
                <DashboardOption 
                  onClick={() => { 
                    setAppMode('missing_items'); 
                    setScreen('upload');
                  }}
                  icon={<AlertCircle className="text-brand-yellow w-12 h-12" />}
                  label="LOGÍSTICA"
                  title="PRODUTOS EM FALTA"
                  description="Monitoramento inteligente de ruptura, excesso e sugestão de compras automático."
                  accent="yellow"
                  subIcon={<PackageSearch className="w-32 h-32" />}
                />
                <DashboardOption 
                  onClick={() => { setAppMode('sales'); setScreen('upload'); }}
                  icon={<TrendingUp className="text-brand-green w-12 h-12" />}
                  label="COMERCIAL"
                  title="DASHBOARD VENDAS"
                  description="Gestão estratégica de faturamento, canais e performance de produtos."
                  accent="green"
                  subIcon={<BarChart3 className="w-32 h-32" />}
                />
              </div>
            </motion.div>
          ) : screen === 'upload' ? (
            <motion.div 
              key="upload"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.05 }}
              className="h-screen flex flex-col items-center justify-center p-6 text-center relative"
            >
              {/* Back to selection */}
              <button 
                onClick={resetToSelection}
                className="absolute top-8 left-8 p-3 bg-brand-container border border-brand-border rounded-2xl text-brand-text-secondary hover:text-brand-blue hover:bg-brand-blue/5 transition-all shadow-xl"
              >
                <ArrowRight className="w-5 h-5 rotate-180" />
              </button>

              <div className="absolute top-8 right-8 flex items-center gap-3">
                <button 
                  onClick={toggleTheme}
                  className="p-3 bg-brand-container border border-brand-border rounded-2xl text-brand-text-secondary hover:text-brand-blue hover:bg-brand-blue/5 transition-all shadow-xl premium-glass backdrop-blur-xl"
                >
                  {theme === 'light' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
                </button>
              </div>

              <div className={`w-16 h-16 ${dashboardConfig.barColor} rounded-2xl flex items-center justify-center mb-6 shadow-xl animate-bounce-slow`}>
                <dashboardConfig.icon className="text-white w-8 h-8" />
              </div>
              <h1 className="text-3xl font-black tracking-tight mb-2 text-brand-text-primary dark:text-white uppercase">{dashboardConfig.title}</h1>
              <p className="text-brand-text-secondary max-w-md mb-8 font-mono text-[10px] uppercase tracking-widest leading-loose">
                TRANSFORME PLANILHAS BRUTAS DE ERP EM INSIGHTS ESTRATÉGICOS. 
                RECONCILIAÇÃO AUTOMÁTICA DE FILIAIS E {dashboardConfig.partnersLabel.toUpperCase()}.
              </p>
              
              <div 
                  className="w-full max-w-lg border-2 border-dashed border-brand-border rounded-[2.5rem] bg-brand-container/50 p-12 cursor-pointer hover:border-brand-blue/50 hover:bg-brand-blue/5 transition-all group relative premium-glass overflow-hidden"
                  onDragOver={e => e.preventDefault()}
                  onDrop={handleFileUpload}
                >
                  {/* Subtle Background Animation */}
                  <div className="absolute inset-0 bg-gradient-to-br from-brand-blue/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                  
                  <input 
                    type="file" 
                    className="absolute inset-0 opacity-0 cursor-pointer z-10" 
                    onChange={handleFileUpload}
                    accept=".xlsx,.xls,.csv"
                  />
                  <div className="relative z-0">
                    <div className="w-16 h-16 bg-brand-blue/10 rounded-2xl flex items-center justify-center mx-auto mb-6 group-hover:scale-110 transition-transform duration-500 border border-brand-blue/20">
                      <Upload className="w-8 h-8 text-brand-blue" />
                    </div>
                    <h3 className="text-xl font-black mb-1 text-brand-text-primary dark:text-white uppercase tracking-tight">Arraste sua planilha aqui</h3>
                    <p className="text-[10px] text-brand-text-secondary font-mono uppercase tracking-[0.2em] opacity-60">Suporte para .xlsx, .xls ou .csv</p>
                  </div>
                </div>

              <button 
                onClick={resetToSelection}
                className="mt-8 px-6 py-2 rounded-xl bg-brand-container border border-brand-border text-[9px] font-black text-brand-text-secondary hover:text-brand-blue hover:border-brand-blue/30 transition-all uppercase tracking-[0.3em] flex items-center gap-3"
              >
                <RefreshCcw className="w-3.5 h-3.5" /> ALTERAR MÓDULO DASHBOARD
              </button>
            </motion.div>
          ) : screen === 'processing' ? (
          <motion.div 
            key="processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="h-screen flex flex-col items-center justify-center p-6 relative"
          >
            <div className="absolute top-8 right-8 flex items-center gap-3">
              <div className="flex flex-col items-end hidden xs:flex">
                <span className="text-[10px] font-black text-brand-text-primary dark:text-gray-200 uppercase leading-none">{user?.displayName}</span>
                <span className="text-[8px] text-brand-text-secondary opacity-50 font-mono">{user?.email}</span>
              </div>
              <button 
                onClick={toggleTheme}
                className="p-3 bg-brand-container border border-brand-border rounded-2xl text-brand-text-secondary hover:text-brand-blue hover:bg-brand-blue/5 transition-all shadow-xl premium-glass backdrop-blur-xl"
                title={theme === 'light' ? "Modo Escuro" : "Modo Claro"}
              >
                {theme === 'light' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
              </button>
            </div>
            <div className="w-12 h-12 border-4 border-brand-card border-t-brand-blue rounded-full animate-spin mb-8" />
            <h2 className="text-xl font-semibold mb-6">
              {appMode === 'purchases' || appMode === 'sales' ? "Processando dados financeiros..." : "Processando dados de estoque..."}
            </h2>
            <div className="w-full max-w-sm space-y-2">
              {steps.map((step, idx) => (
                <div 
                  key={step} 
                  className={`flex items-center gap-3 p-3 rounded-lg border transition-all ${
                      idx === processingStep 
                        ? 'border-brand-blue bg-brand-blue/5 text-brand-blue' 
                        : idx < processingStep 
                          ? 'border-brand-green/20 text-brand-green' 
                          : 'border-brand-border text-brand-text-secondary'
                  }`}
                >
                  <div className={`w-2 h-2 rounded-full ${
                    idx === processingStep ? 'bg-brand-blue animate-pulse shadow-[0_0_8px_#4f7cff]' : idx < processingStep ? 'bg-brand-green' : 'bg-gray-700'
                  }`} />
                  <span className="text-sm">{step}</span>
                </div>
              ))}
            </div>
          </motion.div>
        ) : screen === 'error' ? (
          <motion.div 
            key="error"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="h-screen flex flex-col items-center justify-center p-6 text-center"
          >
            <AlertCircle className="w-16 h-16 text-brand-red mb-4" />
            <h2 className="text-2xl font-bold mb-2">Erro ao processar planilha</h2>
            <p className="text-gray-400 mb-8 max-w-md">{error}</p>
            <button 
              onClick={() => setScreen('upload')}
              className="px-6 py-2 bg-brand-blue text-white rounded-lg hover:bg-brand-blue/80 transition-colors flex items-center gap-2"
            >
              <RefreshCcw className="w-4 h-4" />
              Tentar Novamente
            </button>
          </motion.div>
        ) : screen === 'dashboard' && data && filteredData ? (
          <motion.div 
            key="dashboard"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex flex-col h-screen overflow-y-auto"
          >
            {loadingDrive && (
              <div className="fixed bottom-8 right-8 z-[200] bg-brand-blue text-white px-4 py-2 rounded-full text-[10px] font-black uppercase tracking-widest shadow-2xl flex items-center gap-2 animate-pulse border border-white/20">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                Atualizando Dados (Drive)
              </div>
            )}
            <header className="sticky top-0 z-50 bg-brand-bg/80 backdrop-blur-xl border-b border-brand-border/50">
              <div className={`mx-auto px-6 py-4 flex flex-col md:flex-row items-center justify-between gap-6 ${shouldHideSidebar ? 'max-w-full' : 'max-w-[1600px]'}`}>
                <div className="flex items-center gap-6">
                  <div className="flex items-center gap-4 group cursor-pointer" onClick={() => setScreen('selection')}>
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 ${dashboardConfig.barColor} rounded-xl flex items-center justify-center shadow-lg transition-transform group-hover:scale-110`}>
                        <dashboardConfig.icon className="w-6 h-6 text-white" />
                      </div>
                      <h1 className="text-lg font-black tracking-tight text-brand-text-primary dark:text-white leading-tight hidden xs:block">CORTEX<span className="text-brand-blue">.AI</span></h1>
                    </div>
                    
                    <div className="h-6 w-px bg-brand-border hidden md:block" />
                    
                    <div className="flex flex-col">
                      <h2 className="text-[15px] font-black text-brand-text-primary dark:text-white uppercase tracking-tighter leading-none mb-1">
                        {appMode === 'missing_items' ? 'Movimentação de Estoque' : 
                         appMode === 'purchases' ? 'Inteligência de Compras' : 'Inteligência de Vendas'}
                      </h2>
                      <div className="flex items-center gap-1.5">
                        <div className="w-1.5 h-1.5 bg-brand-green rounded-full shadow-[0_0_8px_#10b981]" />
                        <p className="text-[9px] font-bold text-brand-text-secondary uppercase tracking-[0.2em] font-mono opacity-50">Enterprise Engine</p>
                      </div>
                    </div>
                  </div>

                  <div className="h-8 w-px bg-brand-border mx-2 hidden lg:block" />

                  {/* Mode Switcher */}
                  {appMode === 'missing_items' && (
                    <div className="flex items-center gap-2.5 px-4 py-2 bg-brand-yellow/10 border border-brand-yellow/20 rounded-xl">
                      <AlertCircle className="w-4 h-4 text-brand-yellow" />
                      <span className="text-[10px] font-black uppercase tracking-widest text-brand-yellow">Estoque</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {/* Fixed Filters */}
                  <div className="flex items-center gap-2">
                    <div className="relative group">
                      <select 
                        className="bg-brand-card dark:bg-zinc-800 border-2 border-brand-border rounded-xl pl-8 pr-4 py-2.5 text-[10px] font-black uppercase tracking-wider outline-none transition-all appearance-none cursor-pointer focus:ring-4 focus:ring-brand-blue/10 w-[160px] text-brand-text-primary dark:text-white shadow-soft hover:border-brand-blue/40"
                        value={filterGroup}
                        onChange={e => setFilterGroup(e.target.value)}
                      >
                        <option value="" className="text-brand-text-primary dark:text-white">Grupo: Todos</option>
                        {(appMode === 'missing_items' ? (filteredData.inventory?.availableGroups || []) : (filteredData.availableGroups || [])).map((g: string) => (
                          <option key={g} value={g} className="text-brand-text-primary dark:text-white">{g}</option>
                        ))}
                      </select>
                      <Layers className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-brand-text-secondary opacity-60 group-focus-within:text-brand-blue transition-colors" />
                    </div>

                    {appMode === 'purchases' && (
                    <div className="relative group">
                      <select 
                        className="bg-brand-card dark:bg-zinc-800 border-2 border-brand-border rounded-xl pl-8 pr-4 py-2.5 text-[10px] font-black uppercase tracking-wider outline-none transition-all appearance-none cursor-pointer focus:ring-4 focus:ring-brand-blue/10 w-[180px] text-brand-text-primary dark:text-white shadow-soft hover:border-brand-blue/40"
                        value={filterComprador}
                        onChange={e => setFilterComprador(e.target.value)}
                      >
                        <option value="" className="text-brand-text-primary dark:text-white">Comprador: Todos</option>
                        {(filteredData.availableCompradores || []).map((c: string) => (
                          <option key={c} value={c} className="text-brand-text-primary dark:text-white">{c}</option>
                        ))}
                      </select>
                      <Users className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-brand-text-secondary opacity-60 group-focus-within:text-brand-blue transition-colors" />
                    </div>
                    )}

                    {appMode === 'missing_items' && (
                    <div className="relative group">
                      <select 
                        className="bg-brand-card dark:bg-zinc-800 border-2 border-brand-border rounded-xl pl-8 pr-4 py-2.5 text-[10px] font-black uppercase tracking-wider outline-none transition-all appearance-none cursor-pointer focus:ring-4 focus:ring-brand-blue/10 w-[160px] text-brand-text-primary dark:text-white shadow-soft hover:border-brand-blue/40"
                        value={filterFab}
                        onChange={e => setFilterFab(e.target.value)}
                      >
                        <option value="" className="text-brand-text-primary dark:text-white">Marca: Todos</option>
                        {(appMode === 'missing_items' ? (filteredData.inventory?.availableFabs || []) : (filteredData.availableFabs || [])).map((f: string) => (
                          <option key={f} value={f} className="text-brand-text-primary dark:text-white">{f}</option>
                        ))}
                      </select>
                      <Tag className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-brand-text-secondary opacity-60 group-focus-within:text-brand-blue transition-colors" />
                    </div>
                    )}

                    {appMode === 'missing_items' && (
                    <div className="relative group">
                      <select 
                        className="bg-brand-card dark:bg-zinc-800 border-2 border-brand-border rounded-xl pl-8 pr-4 py-2.5 text-[10px] font-black uppercase tracking-wider outline-none transition-all appearance-none cursor-pointer focus:ring-4 focus:ring-brand-blue/10 w-[120px] text-brand-text-primary dark:text-white shadow-soft hover:border-brand-blue/40"
                        value={filterABC}
                        onChange={e => setFilterABC(e.target.value)}
                      >
                        <option value="" className="text-brand-text-primary dark:text-white">Curva: Todas</option>
                        {['A', 'B', 'C'].map((abc) => (
                          <option key={abc} value={abc} className="text-brand-text-primary dark:text-white">Curva {abc}</option>
                        ))}
                      </select>
                      <PieChart className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-brand-text-secondary opacity-60 group-focus-within:text-brand-blue transition-colors" />
                    </div>
                    )}

                    {(appMode === 'sales' || appMode === 'purchases' || appMode === 'missing_items') && (
                    <div className="relative group">
                      <select 
                        className="bg-brand-card dark:bg-zinc-800 border-2 border-brand-border rounded-xl pl-8 pr-4 py-2.5 text-[10px] font-black uppercase tracking-wider outline-none transition-all appearance-none cursor-pointer focus:ring-4 focus:ring-brand-blue/10 w-[120px] text-brand-text-primary dark:text-white shadow-soft hover:border-brand-blue/40"
                        value={filterAno}
                        onChange={e => setFilterAno(e.target.value)}
                      >
                        <option value="" className="text-brand-text-primary dark:text-white">Ano: Todos</option>
                        {(appMode === 'missing_items' ? (data?.availableYears || []) : (filteredData?.availableYears || [])).map((yr: string | number) => (
                          <option key={yr} value={yr} className="text-brand-text-primary dark:text-white">{yr}</option>
                        ))}
                      </select>
                      <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-brand-text-secondary opacity-60 group-focus-within:text-brand-blue transition-colors" />
                    </div>
                    )}
                  </div>

                  <div className="h-8 w-px bg-white/10 mx-1 hidden xl:block" />

                  <div className="relative group">
                    <input 
                      type="text"
                      placeholder="Pesquisar (*palavra* para busca contida)..."
                      className="bg-brand-card dark:bg-zinc-800/50 border border-brand-border dark:border-white/5 rounded-xl pl-10 pr-10 py-2.5 text-[11px] font-black w-[310px] focus:w-[420px] focus:ring-4 focus:ring-brand-blue/10 focus:border-brand-blue/50 outline-none transition-all placeholder:text-brand-text-secondary/50 text-brand-text-primary dark:text-white shadow-soft hover:border-brand-blue/20"
                      value={searchTerm}
                      onChange={e => setSearchTerm(e.target.value)}
                      title="Pesquise por N° Catálogo, Código ou Descrição. Use *termo* ou **termo** para filtrar estritamente itens que contêm o termo."
                    />
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-text-secondary opacity-50 group-focus-within:text-brand-blue group-focus-within:opacity-100 transition-all" />
                    {searchTerm && (
                      <button 
                        onClick={() => setSearchTerm('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-black/10 dark:hover:bg-white/10 rounded-full transition-colors"
                        title="Limpar busca"
                      >
                        <X className="w-3 h-3 text-brand-text-secondary" />
                      </button>
                    )}
                  </div>

                  <div className="h-8 w-px bg-brand-border mx-1 hidden lg:block" />

                  <div className="flex bg-brand-card dark:bg-black/60 border border-brand-border dark:border-white/5 rounded-xl p-0.5 gap-0.5 shadow-inner">
                    <button
                      onClick={() => setTheme('light')}
                      className={`p-2 rounded-lg transition-all flex items-center gap-2 text-[9px] font-black uppercase tracking-widest shrink-0 ${
                        theme === 'light' 
                          ? 'bg-brand-blue text-white shadow-lg shadow-brand-blue/30 scale-[1.02] z-10' 
                          : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      Claro
                    </button>
                    <button
                      onClick={() => setTheme('dark')}
                      className={`p-2 rounded-lg transition-all flex items-center gap-2 text-[9px] font-black uppercase tracking-widest shrink-0 ${
                        theme === 'dark' 
                          ? 'bg-brand-blue text-white shadow-lg shadow-brand-blue/30 scale-[1.02] z-10' 
                          : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5" />
                      Escuro
                    </button>
                  </div>

                  <div className="h-8 w-px bg-brand-border mx-1 hidden lg:block" />

                  <div className="flex items-center gap-3">
                    <div className="flex flex-col items-end hidden xs:flex">
                      <span className="text-[9px] font-black text-brand-text-primary dark:text-white uppercase leading-none">{user?.displayName || 'Usuário'}</span>
                      <span className="text-[8px] text-brand-text-secondary opacity-50 font-mono">{user?.email}</span>
                    </div>
                  </div>

                  <div className="h-8 w-px bg-brand-border mx-1 hidden lg:block" />

                  {/* Controle de Layout: Grid vs Table view */}
                  {appMode === 'missing_items' && (
                    <div className="flex bg-brand-card dark:bg-black/60 border border-brand-border dark:border-white/5 rounded-xl p-0.5 gap-0.5 shadow-inner" title="Controle de Layout">
                      <button
                        onClick={() => setViewType('table')}
                        className={`p-2 rounded-lg transition-all flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest shrink-0 ${
                          viewType === 'table' 
                            ? 'bg-brand-blue text-white shadow-lg shadow-brand-blue/30 scale-[1.02] z-10' 
                            : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                        }`}
                        title="Visualização em Lista/Tabela"
                      >
                        <TableProperties className="w-3.5 h-3.5" />
                        Tabela
                      </button>
                      <button
                        onClick={() => setViewType('grid')}
                        className={`p-2 rounded-lg transition-all flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest shrink-0 ${
                          viewType === 'grid' 
                            ? 'bg-brand-blue text-white shadow-lg shadow-brand-blue/30 scale-[1.02] z-10' 
                            : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                        }`}
                        title="Visualização em Grade/Card"
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                        Grade
                      </button>
                    </div>
                  )}

                  <div className="h-8 w-px bg-brand-border mx-1 hidden lg:block" />

                  <button 
                    onClick={resetToSelection}
                    className="ml-2 px-4 py-2.5 bg-brand-blue/10 border border-brand-blue/20 hover:border-brand-blue/30 rounded-xl text-[10px] font-black text-brand-blue dark:text-blue-400 hover:bg-brand-blue/20 transition-all uppercase tracking-wider flex items-center gap-2"
                    title="Voltar ao menu inicial"
                  >
                    <RefreshCcw className="w-3.5 h-3.5 animate-pulse" />
                    Início
                  </button>
                </div>
              </div>
            </header>

            <main className={`p-6 mx-auto w-full flex-1 space-y-6 ${shouldHideSidebar ? 'max-w-full' : 'max-w-[1600px]'}`}>
              {appMode === 'missing_items' ? (
                <InventoryDashboardView 
                  data={data} 
                  setData={setData}
                  filteredData={filteredData.inventory!} 
                  selectedFiliais={selectedFiliais}
                  onToggleFilial={(f) => setSelectedFiliais(prev => prev.includes(f) ? prev.filter(x => x !== f) : [...prev, f])}
                  onClearFilials={() => setSelectedFiliais([])}
                  theme={theme}
                  onExportExcel={handleExportExcel}
                  onExportPDF={handleExportPDF}
                  onPrint={handlePrint}
                  filterAno={filterAno}
                  filters={{
                    filial: selectedFiliais.length === 1 ? selectedFiliais[0] : '',
                    group: filterGroup,
                    fab: filterFab,
                    criterio: filterCriterio,
                    search: searchTerm,
                    abc: filterABC
                  }}
                  setFilters={{
                    setFilial: (f) => f ? setSelectedFiliais([f]) : setSelectedFiliais([]),
                    setGroup: setFilterGroup,
                    setFab: setFilterFab,
                    setCriterio: setFilterCriterio,
                    setSearch: setSearchTerm,
                    setAbc: setFilterABC
                  }}
                  activeModule={activeModule}
                  setActiveModule={setActiveModule}
                  viewType={viewType}
                  setViewType={setViewType}
                />
              ) : (
                <FinanceDashboardView 
                  data={data} 
                  filteredData={filteredData} 
                  dashboardConfig={dashboardConfig}
                  onOpenPartner={(p) => setSelectedPartnerDetails(p)}
                  onOpenGroup={(g) => setSelectedGroupDetails(g)}
                  selectedFiliais={selectedFiliais}
                  onToggleFilial={(f) => setSelectedFiliais(prev => prev.includes(f) ? prev.filter(x => x !== f) : [...prev, f])}
                  onClearFilials={() => setSelectedFiliais([])}
                  filters={{ group: filterGroup }}
                  setFilters={{ setGroup: setFilterGroup }}
                  theme={theme}
                />
              )}
            </main>

            <footer className="bg-brand-card border-t border-brand-border p-4 text-[10px] text-brand-text-secondary opacity-70 font-mono">
              <div className={`mx-auto flex items-center gap-4 ${shouldHideSidebar ? 'max-w-full' : 'max-w-[1600px]'}`}>
                <div className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 bg-brand-green rounded-full shadow-[0_0_4px_#38e2a0]" />
                  <span>SISTEMA ATIVO</span>
                </div>
                <span>•</span>
                <span className="uppercase">Stack: React + Tailwind + Recharts + SheetJS</span>
                <span className="ml-auto">© 2024 AI STUDIO ANALYTICS</span>
              </div>
            </footer>

            {/* PartnerDetailsModal Call */}
            <AnimatePresence>
              {selectedPartnerDetails && (
                <PartnerDetailsModal 
                  partnerName={selectedPartnerDetails} 
                  filialName={selectedFiliais.length === 1 ? cleanFilialName(selectedFiliais[0]) : selectedFiliais.length > 1 ? `${selectedFiliais.length} Filiais` : 'Todas as Filiais'}
                  mode={appMode}
                  records={(data.records || []).filter(r => 
                    r.parceiro === selectedPartnerDetails && 
                    (selectedFiliais.length > 0 ? selectedFiliais.includes(r.filial) : true)
                  )}
                  onClose={() => setSelectedPartnerDetails(null)}
                />
              )}
              {selectedGroupDetails && (
                <GroupDetailsModal 
                  groupName={selectedGroupDetails} 
                  filialName={selectedFiliais.length === 1 ? cleanFilialName(selectedFiliais[0]) : selectedFiliais.length > 1 ? `${selectedFiliais.length} Filiais` : 'Todas as Filiais'}
                  mode={appMode}
                  records={(data.records || []).filter(r => 
                    (r.grupo || 'OUTROS') === selectedGroupDetails && 
                    (selectedFiliais.length > 0 ? selectedFiliais.includes(r.filial) : true)
                  )}
                  onClose={() => setSelectedGroupDetails(null)}
                  theme={theme}
                />
              )}
                </AnimatePresence>
              </motion.div>
            ) : null}
          </AnimatePresence>
        ) : (
          <motion.div key="unauthorized" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex-1 flex flex-col items-center justify-center p-8 text-center">
             <AlertTriangle className="w-16 h-16 text-brand-red mb-4" />
             <h2 className="text-2xl font-black mb-2 uppercase tracking-tight text-brand-text-primary dark:text-white">Acesso Restrito</h2>
             <p className="text-brand-text-secondary max-w-md font-mono text-[10px] uppercase tracking-widest leading-loose">
               ESTE MÓDULO É LIMITADO A ADMINISTRADORES MASTER. 
               SE VOCÊ ACREDITA QUE ISSO É UM ERRO, CONTATE O SUPORTE.
             </p>
             <button onClick={() => setActiveModule('dashboard')} className="mt-8 px-6 py-2 bg-brand-blue text-white rounded-xl font-black text-[10px] uppercase tracking-widest">
                VOLTAR AO DASHBOARD
             </button>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    </div>
  );
}

function PartnerDetailsModal({ partnerName, filialName, mode, records, onClose }: { partnerName: string, filialName: string, mode: AppMode, records: PurchaseRecord[], onClose: () => void }) {
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const labels = mode === 'purchases' ? {
    partner: 'Fornecedor',
    action: 'Negociado'
  } : mode === 'missing_items' ? {
    partner: 'Fornecedor',
    action: 'Reposição'
  } : {
    partner: 'Cliente',
    action: 'Faturado'
  };

  const sortedRecords = useMemo(() => [...records].sort((a, b) => b.total - a.total), [records]);

  const stats = useMemo(() => {
    const total = records.reduce((acc, r) => acc + r.total, 0);
    const nfs = [...new Set(records.map(r => `${r.nf}|${r.parceiro}`))].length;
    const items = [...new Set(records.map(r => r.codItem))].length;
    const totalQtde = records.reduce((acc, r) => acc + r.qtde, 0);
    const monthly = Array.from({ length: 12 }, (_, i) => ({
      name: ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'][i],
      value: records.filter(r => r.mes === i + 1).reduce((acc, r) => acc + r.total, 0)
    }));

    const groupsData = records.reduce((acc: Record<string, number>, r) => {
      const g = r.grupo || 'OUTROS';
      acc[g] = (acc[g] || 0) + r.total;
      return acc;
    }, {});
    
    const sortedGroups = Object.entries(groupsData)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    return { total, nfs, items, totalQtde, monthly, groups: sortedGroups };
  }, [records]);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 md:p-8">
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/60 dark:bg-black/90 backdrop-blur-3xl"
      />
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 30 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 30 }}
        className="w-full max-w-5xl max-h-[85vh] bg-brand-container border border-brand-border/30 rounded-[2rem] overflow-hidden shadow-[0_50px_100px_-20px_rgba(0,0,0,0.8)] relative z-10 flex flex-col premium-glass"
        onClick={e => e.stopPropagation()}
      >
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-brand-blue/40 to-transparent" />
        
        {/* Compact Header */}
        <div className="flex items-center justify-between px-8 py-5 border-b border-brand-border/20 bg-black/[0.02] dark:bg-black/20">
          <div className="flex items-center gap-6">
            <div className="w-12 h-12 bg-brand-blue/10 rounded-2xl flex items-center justify-center border border-brand-blue/20 shadow-sm relative">
              <Users className="text-brand-blue w-6 h-6" />
              <div className="absolute -top-0.5 -right-0.5 w-3 h-3 bg-brand-green rounded-full border-2 border-brand-container" />
            </div>
            <div>
              <div className="flex items-center gap-3 mb-0.5">
                <span className="text-[9px] font-black text-brand-blue uppercase tracking-widest font-mono">
                  {labels.partner.toUpperCase()}
                </span>
                <div className="h-1 w-1 rounded-full bg-brand-border" />
                <span className="text-[9px] font-black text-brand-text-secondary uppercase tracking-widest font-mono opacity-40">
                  {filialName}
                </span>
              </div>
              <h2 className="text-xl font-black text-brand-text-primary tracking-tight truncate max-w-[500px] uppercase">{partnerName}</h2>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="p-2 hover:bg-brand-red/10 border border-transparent hover:border-brand-red/20 rounded-xl transition-all group"
          >
            <X className="w-5 h-5 text-brand-text-secondary group-hover:text-brand-red" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-8 space-y-10 custom-scrollbar bg-gradient-to-b from-white/[0.01] to-brand-bg/10">
          {/* Stats Grid - More compact */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: `Total ${labels.action}`, value: formatFullCurrency(stats.total), icon: DollarSign, color: 'text-brand-blue', bar: 'bg-brand-blue' },
              { label: 'Doc. (NF)', value: stats.nfs, icon: ClipboardList, color: 'text-brand-yellow', bar: 'bg-brand-yellow' },
              { label: 'Mix SKU', value: stats.items, icon: Package, color: 'text-brand-green', bar: 'bg-brand-green' },
              { label: 'Volume', value: stats.totalQtde.toLocaleString(), icon: Hash, color: 'text-brand-purple', bar: 'bg-brand-purple' },
            ].map((s, i) => (
               <div key={i} className="bg-brand-card/40 border border-brand-border/20 p-5 rounded-2xl relative overflow-hidden group hover:border-brand-blue/20 transition-all shadow-sm flex flex-col justify-between">
                <div className={`absolute left-0 top-0 w-1 h-full ${s.bar} opacity-20 group-hover:opacity-60 transition-opacity`} />
                <div className="flex items-center justify-between mb-4">
                  <span className="text-[8px] text-brand-text-secondary font-black uppercase tracking-[0.2em] font-mono opacity-60">{s.label}</span>
                  <div className={`p-2 rounded-lg ${s.bar}/10`}>
                    <s.icon className={`w-3.5 h-3.5 ${s.color}`} />
                  </div>
                </div>
                <div className="text-xl font-black text-brand-text-primary tracking-tighter leading-none">{s.value}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Historical Chart */}
            <div className="lg:col-span-8 bg-brand-card/20 p-6 rounded-[1.5rem] border border-brand-border/10 flex flex-col premium-glass min-h-[350px]">
              <div className="flex items-center justify-between mb-8">
                <div className="space-y-1">
                  <h3 className="text-[9px] font-black uppercase tracking-[0.4em] text-brand-text-secondary font-mono flex items-center gap-4">
                    <div className="w-10 h-px bg-brand-blue/40" />
                    DESEMPENHO HISTÓRICO
                  </h3>
                </div>
              </div>
              <div className="flex-1 min-h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={stats.monthly} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorHistPartnerDetail" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={mode === 'purchases' ? '#4f7cff' : '#38e2a0'} stopOpacity={0.2}/>
                        <stop offset="95%" stopColor={mode === 'purchases' ? '#4f7cff' : '#38e2a0'} stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(255,255,255,0.03)" />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 9, fill: '#6b7280', fontWeight: 700 }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 9, fill: '#4b5563', fontFamily: 'JetBrains Mono' }} tickFormatter={(v) => `R$ ${v >= 1000 ? (v/1000).toFixed(0)+'k' : v}`} />
                    <Tooltip 
                      contentStyle={{ backgroundColor: 'rgba(15, 18, 24, 0.95)', border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: '15px', backdropFilter: 'blur(12px)' }}
                      formatter={(v: number) => [formatFullCurrency(v), 'Total']}
                      labelStyle={{ color: '#94a3b8', fontSize: '10px', fontWeight: 'bold', marginBottom: '4px' }}
                    />
                    <Area type="monotone" dataKey="value" stroke={mode === 'purchases' ? '#4f7cff' : '#38e2a0'} fillOpacity={1} fill="url(#colorHistPartnerDetail)" strokeWidth={3} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Groups Breakdown */}
            <div className="lg:col-span-4 bg-brand-card/20 p-6 rounded-[1.5rem] border border-brand-border/10 premium-glass">
              <div className="space-y-1 mb-8">
                <h3 className="text-[9px] font-black uppercase tracking-[0.4em] text-brand-text-secondary font-mono flex items-center gap-4">
                  <div className="w-10 h-px bg-brand-purple/40" />
                  MIX DE PRODUTOS
                </h3>
              </div>
              <div className="space-y-5 max-h-[250px] overflow-y-auto pr-2 custom-scrollbar">
                {stats.groups.map((g, i) => {
                  const max = stats.groups[0].value;
                  const ratio = (g.value / max) * 100;
                  return (
                    <div key={i} className="group cursor-default">
                      <div className="flex justify-between items-center text-[10px] mb-2">
                        <span className="truncate pr-4 font-black text-brand-text-primary uppercase tracking-tight opacity-80 group-hover:opacity-100 transition-opacity">{g.name}</span>
                        <span className="font-mono font-black text-brand-purple text-[9px]">{formatCurrency(g.value)}</span>
                      </div>
                      <div className="h-1.5 w-full bg-gray-100 dark:bg-black/40 rounded-full overflow-hidden p-0.5 border border-brand-border">
                        <motion.div 
                          initial={{ width: 0 }}
                          animate={{ width: `${ratio}%` }}
                          className="h-full bg-brand-purple rounded-full shadow-[0_0_8px_rgba(139,92,246,0.2)] transition-all"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Records Table Overlay */}
          <div className="space-y-6 pb-10">
             <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <h3 className="text-[9px] font-black uppercase tracking-[0.4em] text-brand-text-secondary font-mono flex items-center gap-4">
                    <div className="w-10 h-px bg-brand-blue/40" />
                    RELATÓRIO ANALÍTICO
                  </h3>
                </div>
                <div className="text-[8px] text-brand-text-secondary font-mono uppercase tracking-[0.2em] bg-gray-50 dark:bg-white/5 px-3 py-1.5 rounded-lg border border-brand-border">
                  {records.length} REGISTROS
                </div>
            </div>
            <div className="overflow-hidden rounded-2xl border border-brand-border/30 bg-white dark:bg-brand-card/30 backdrop-blur-sm">
              <div className="overflow-x-auto custom-scrollbar">
                <table className="w-full text-left text-[10px] border-collapse">
                  <thead>
                    <tr className="bg-gray-100 dark:bg-black/30 text-brand-text-secondary font-black uppercase tracking-[0.1em] border-b border-brand-border font-mono">
                      <th className="px-6 py-4">NF / DOC</th>
                      <th className="px-4 py-4">PERÍODO</th>
                      <th className="px-4 py-4">COD ITEM</th>
                      <th className="px-4 py-4">DESCRIÇÃO</th>
                      <th className="px-4 py-4">CATEGORIA</th>
                      <th className="px-4 py-4 text-right">QNT</th>
                      <th className="px-6 py-4 text-right">VALOR TOTAL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-border opacity-95">
                    {sortedRecords.map((r, i) => (
                      <tr key={i} className="hover:bg-brand-blue/[0.02] transition-colors group">
                        <td className="px-6 py-3.5">
                          <span className="font-mono font-black text-brand-blue opacity-90">{r.nf}</span>
                        </td>
                        <td className="px-4 py-3.5 text-brand-text-primary dark:text-brand-text-secondary font-black uppercase tracking-tighter">
                          {MONTH_NAMES[r.mes - 1]} / {r.ano}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-brand-text-secondary opacity-60 dark:opacity-40 font-black">{r.codItem}</td>
                        <td className="px-4 py-3.5 font-black uppercase tracking-tight line-clamp-1 opacity-90 group-hover:opacity-100 transition-opacity">
                           {r.itemDesc}
                        </td>
                        <td className="px-4 py-3.5">
                           <span className="px-2 py-0.5 bg-brand-purple/10 text-brand-purple rounded border border-brand-purple/20 text-[8px] font-black uppercase tracking-widest font-mono">
                              {r.grupo || 'OUTROS'}
                           </span>
                        </td>
                        <td className="px-4 py-3.5 text-right font-black text-brand-text-primary">
                           {r.qtde} <span className="text-[8px] opacity-50">{r.un}</span>
                        </td>
                        <td className="px-6 py-3.5 text-right font-black text-brand-text-primary group-hover:text-brand-blue transition-colors">
                           {formatFullCurrency(r.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        <div className="p-10 bg-gray-50 dark:bg-black/40 border-t border-brand-border flex items-center justify-center premium-glass">
          <button 
            onClick={onClose}
            className="px-12 py-4 bg-white dark:bg-brand-container hover:bg-brand-blue/5 border border-brand-border rounded-2xl text-[11px] text-brand-text-secondary hover:text-brand-blue font-black uppercase tracking-[0.3em] transition-all shadow-lg flex items-center gap-4"
          >
            FECHAR DETALHAMENTO ANALÍTICO <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </motion.div>
    </div>
  );
}

function GroupDetailsModal({ groupName, filialName, mode, records, onClose, theme }: { groupName: string, filialName: string, mode: AppMode, records: PurchaseRecord[], onClose: () => void, theme: 'light' | 'dark' }) {
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const stats = useMemo(() => {
    const total = records.reduce((acc, r) => acc + r.total, 0);
    const nfs = new Set(records.map(r => `${r.nf}|${r.parceiro}`)).size;
    const items = new Set(records.map(r => r.itemDesc)).size;
    const monthly = Array.from({ length: 12 }, (_, i) => ({
      name: ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'][i],
      value: records.filter(r => r.mes === i + 1).reduce((acc, r) => acc + r.total, 0)
    }));

    const products = records.reduce((acc: Record<string, { value: number, qtde: number, un: string }>, r) => {
      if (!acc[r.itemDesc]) acc[r.itemDesc] = { value: 0, qtde: 0, un: r.un || 'UN' };
      acc[r.itemDesc].value += r.total;
      acc[r.itemDesc].qtde += r.qtde;
      return acc;
    }, {});
    
    const topProducts = Object.entries(products)
      .map(([name, data]) => ({ name, value: data.value, qtde: data.qtde, un: data.un }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 15);

    return { total, nfs, items, monthly, topProducts };
  }, [records]);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/80 backdrop-blur-3xl"
      />
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 30 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 30 }}
        className="w-full max-w-5xl max-h-[85vh] bg-brand-container border border-brand-border/30 rounded-[2rem] overflow-hidden shadow-[0_50px_100px_-20px_rgba(0,0,0,0.8)] relative z-10 flex flex-col premium-glass"
        onClick={e => e.stopPropagation()}
      >
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-brand-purple/40 to-transparent" />
        
        {/* Compact Header */}
        <div className="flex items-center justify-between px-8 py-5 border-b border-brand-border/20 bg-black/[0.02] dark:bg-black/20">
          <div className="flex items-center gap-6">
            <div className="w-12 h-12 bg-brand-purple/10 rounded-2xl flex items-center justify-center border border-brand-purple/20 shadow-sm">
              <Package className="text-brand-purple w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-3 mb-0.5">
                <span className="text-[9px] font-black text-brand-purple uppercase tracking-widest font-mono">
                  CATEGORIA ERP
                </span>
                <div className="h-1 w-1 rounded-full bg-brand-border" />
                <span className="text-[9px] font-black text-brand-text-secondary uppercase tracking-widest font-mono opacity-40">
                  {filialName}
                </span>
              </div>
              <h2 className="text-xl font-black text-brand-text-primary tracking-tight truncate max-w-[500px] uppercase">{groupName}</h2>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="p-2 hover:bg-brand-red/10 border border-transparent hover:border-brand-red/20 rounded-xl transition-all group"
          >
            <X className="w-5 h-5 text-brand-text-secondary group-hover:text-brand-red" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-8 space-y-10 custom-scrollbar bg-gradient-to-b from-white/[0.01] to-brand-bg/10">
           {/* Summary Cards */}
           <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white dark:bg-brand-card/40 border border-brand-border/20 p-6 rounded-2xl relative overflow-hidden group shadow-sm">
              <div className="absolute left-0 top-0 w-1 h-full bg-brand-blue opacity-40 dark:opacity-20" />
              <div className="text-[9px] font-black text-brand-text-secondary uppercase tracking-[0.2em] mb-4 opacity-80 dark:opacity-60">VOLUME TOTAL</div>
              <div className="text-2xl font-black text-brand-text-primary tracking-tighter">{formatFullCurrency(stats.total)}</div>
            </div>
            <div className="bg-white dark:bg-brand-card/40 border border-brand-border/20 p-6 rounded-2xl relative overflow-hidden group shadow-sm">
              <div className="absolute left-0 top-0 w-1 h-full bg-brand-purple opacity-40 dark:opacity-20" />
              <div className="text-[9px] font-black text-brand-text-secondary uppercase tracking-[0.2em] mb-4 opacity-80 dark:opacity-60">FILIAL CONSOLIDADA</div>
              <div className="text-[13px] font-black text-brand-text-primary uppercase tracking-tight line-clamp-1">{filialName}</div>
            </div>
            <div className="bg-white dark:bg-brand-card/40 border border-brand-border/20 p-6 rounded-2xl relative overflow-hidden group shadow-sm">
              <div className="absolute left-0 top-0 w-1 h-full bg-brand-green opacity-40 dark:opacity-20" />
              <div className="text-[9px] font-black text-brand-text-secondary uppercase tracking-[0.2em] mb-4 opacity-80 dark:opacity-60">DIVERSIDADE MIX</div>
              <div className="text-2xl font-black text-brand-text-primary tracking-tighter">{stats.items} SKUS</div>
            </div>
          </div>

          {/* Charts & Top Mix Area */}
          <div className="space-y-10">
            {/* Monthly Trend Chart - Full Width */}
            <div className="h-[350px] bg-white dark:bg-brand-card/20 p-8 rounded-[1.5rem] border border-brand-border/30 dark:border-brand-border/10 premium-glass shadow-sm">
              <h3 className="text-[9px] font-black uppercase tracking-[0.4em] mb-8 text-brand-text-secondary opacity-80 dark:opacity-60 flex items-center gap-4">
                <div className="w-10 h-px bg-brand-purple/40" />
                DYNAMICS DE EVOLUÇÃO MENSAL
              </h3>
              <div className="h-[230px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={stats.monthly} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="groupGradDetailModal" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#ac75ff" stopOpacity={0.2}/>
                        <stop offset="95%" stopColor="#ac75ff" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={theme === 'dark' ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.05)"} />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 9, fill: theme === 'dark' ? '#6b7280' : '#475569', fontWeight: 700 }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 9, fill: theme === 'dark' ? '#4b5563' : '#475569', fontFamily: 'JetBrains Mono' }} tickFormatter={(v) => `R$ ${v >= 1000 ? (v/1000).toFixed(0)+'k' : v}`} />
                    <Tooltip 
                       contentStyle={{ backgroundColor: theme === 'dark' ? '#0f1218' : '#ffffff', border: `1px solid ${theme === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0,0,0,0.1)'}`, borderRadius: '15px', backdropFilter: 'blur(12px)', color: theme === 'dark' ? '#ffffff' : '#0f172a' }}
                       labelStyle={{ color: theme === 'dark' ? '#94a3b8' : '#475569', fontSize: '10px', fontWeight: 'bold' }}
                       formatter={(v: number) => [formatFullCurrency(v), 'Operado']}
                    />
                    <Area type="monotone" dataKey="value" stroke="#ac75ff" fill="url(#groupGradDetailModal)" strokeWidth={3} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* TOP Mix List - Below Chart, Full Visibility */}
            <div className="bg-white dark:bg-brand-card/20 p-8 rounded-[1.5rem] border border-brand-border/30 dark:border-brand-border/10 premium-glass shadow-sm">
              <div className="flex items-center justify-between mb-8">
                <h3 className="text-[9px] font-black uppercase tracking-[0.4em] text-brand-text-secondary opacity-80 dark:opacity-60 flex items-center gap-4">
                  <div className="w-10 h-px bg-brand-purple/40" />
                  RANKING TOP MIX (POR VALOR E VOLUME)
                </h3>
                <span className="text-[8px] font-black text-brand-text-secondary opacity-60 dark:opacity-40 font-mono tracking-widest uppercase">Análise dos Top 15 Itens</span>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-6">
                {stats.topProducts.map((p, i) => {
                  const maxVal = stats.topProducts[0].value;
                  const ratio = (p.value / maxVal) * 100;
                  return (
                    <div key={i} className="group cursor-default p-4 rounded-xl hover:bg-gray-50 dark:hover:bg-white/[0.02] transition-colors border border-transparent hover:border-brand-border/20">
                      <div className="flex justify-between items-start mb-3">
                        <div className="flex flex-col gap-1 max-w-[70%]">
                           <span className="text-[12px] font-black text-brand-text-primary uppercase tracking-tight line-clamp-1 group-hover:text-brand-purple transition-colors">
                              {p.name}
                           </span>
                           <div className="flex items-center gap-2">
                              <span className="text-[10px] font-black text-brand-purple font-mono">{formatCurrency(p.value)}</span>
                              <div className="w-1 h-1 rounded-full bg-brand-border" />
                              <span className="text-[9px] font-black text-brand-text-secondary opacity-60 dark:opacity-40 font-mono">
                                 {p.qtde.toLocaleString()} <span className="text-[7px] uppercase">{p.un}</span>
                              </span>
                           </div>
                        </div>
                        <span className="text-[10px] font-black font-mono text-brand-text-secondary opacity-30 dark:opacity-20">#{String(i+1).padStart(2, '0')}</span>
                      </div>
                      <div className="h-1.5 w-full bg-gray-100 dark:bg-black/40 rounded-full overflow-hidden p-0.5 border border-brand-border">
                        <motion.div 
                          initial={{ width: 0 }}
                          animate={{ width: `${ratio}%` }}
                          transition={{ duration: 1, delay: i * 0.05 }}
                          className="h-full bg-gradient-to-r from-brand-purple/40 to-brand-purple rounded-full shadow-[0_0_8px_rgba(172,117,255,0.2)]"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Records Table Overlay */}
          <div className="space-y-6 pb-10">
             <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <h3 className="text-[9px] font-black uppercase tracking-[0.4em] text-brand-text-secondary font-mono flex items-center gap-4">
                    <div className="w-10 h-px bg-brand-blue/40" />
                    RELATÓRIO ANALÍTICO ({groupName})
                  </h3>
                </div>
                <div className="text-[8px] text-brand-text-secondary font-mono uppercase tracking-[0.2em] bg-gray-50 dark:bg-white/5 px-3 py-1.5 rounded-lg border border-brand-border shadow-sm">
                  {records.length} REGISTROS
                </div>
            </div>
            <div className="overflow-hidden rounded-2xl border border-brand-border/30 bg-white dark:bg-brand-card/30 backdrop-blur-sm shadow-sm">
              <div className="overflow-x-auto custom-scrollbar">
                <table className="w-full text-left text-[10px] border-collapse">
                  <thead>
                    <tr className="bg-gray-100 dark:bg-black/30 text-brand-text-secondary font-black uppercase tracking-[0.1em] border-b border-brand-border font-mono">
                      <th className="px-6 py-4">NF / DOC</th>
                      <th className="px-4 py-4">PERÍODO</th>
                      <th className="px-4 py-4">COD ITEM</th>
                      <th className="px-4 py-4">DESCRIÇÃO</th>
                      <th className="px-4 py-4">FORNECEDOR</th>
                      <th className="px-4 py-4 text-right">QNT</th>
                      <th className="px-6 py-4 text-right">VALOR TOTAL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-border opacity-95">
                    {[...records].sort((a, b) => b.total - a.total).map((r, i) => (
                      <tr key={i} className="hover:bg-brand-blue/[0.02] transition-colors group">
                        <td className="px-6 py-3.5">
                          <span className="font-mono font-black text-brand-blue opacity-90">{r.nf}</span>
                        </td>
                        <td className="px-4 py-3.5 text-brand-text-primary dark:text-brand-text-secondary font-black uppercase tracking-tighter">
                          {MONTH_NAMES[r.mes - 1]} / {r.ano}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-brand-text-secondary opacity-60 dark:opacity-40 font-black">{r.codItem}</td>
                        <td className="px-4 py-3.5 font-black uppercase tracking-tight line-clamp-1 opacity-90 group-hover:opacity-100 transition-opacity">
                           {r.itemDesc}
                        </td>
                        <td className="px-4 py-3.5">
                           <span className="px-2 py-0.5 bg-brand-blue/10 text-brand-blue rounded border border-brand-blue/20 text-[8px] font-black uppercase tracking-widest font-mono">
                              {r.parceiro}
                           </span>
                        </td>
                        <td className="px-4 py-3.5 text-right font-black text-brand-text-primary">
                           {r.qtde} <span className="text-[8px] opacity-50">{r.un}</span>
                        </td>
                        <td className="px-6 py-3.5 text-right font-black text-brand-text-primary group-hover:text-brand-blue transition-colors">
                           {formatFullCurrency(r.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        <div className="p-10 bg-black/40 border-t border-brand-border/20 flex items-center justify-center premium-glass">
          <button 
            onClick={onClose}
            className="px-12 py-4 bg-brand-container hover:bg-brand-blue/10 border border-brand-border/30 hover:border-brand-blue/50 rounded-2xl text-[11px] text-brand-text-secondary hover:text-brand-blue font-black uppercase tracking-[0.3em] transition-all shadow-xl flex items-center gap-4"
          >
            FECHAR DETALHAMENTO ANALÍTICO <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </motion.div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

function AppContent() {
  return <Dashboard />;
}

function DashboardOption({ onClick, icon, label, title, description, accent, subIcon }: { onClick: () => void, icon: React.ReactNode, label: string, title: string, description: string, accent: 'blue' | 'yellow' | 'green', subIcon: React.ReactNode }) {
  const cardBorderAndShadow = {
    blue: 'border-slate-200 dark:border-slate-800/80 hover:border-brand-blue dark:hover:border-brand-blue hover:shadow-2xl hover:shadow-brand-blue/15',
    yellow: 'border-slate-200 dark:border-slate-800/80 hover:border-brand-yellow dark:hover:border-brand-yellow hover:shadow-2xl hover:shadow-brand-yellow/15',
    green: 'border-slate-200 dark:border-slate-800/80 hover:border-brand-green dark:hover:border-brand-green hover:shadow-2xl hover:shadow-brand-green/15'
  };

  const labelColors = {
    blue: 'text-brand-blue/80 dark:text-brand-blue',
    yellow: 'text-brand-yellow/80 dark:text-brand-yellow',
    green: 'text-brand-green/80 dark:text-brand-green'
  };

  return (
    <button 
      onClick={onClick}
      className={`group relative p-10 bg-white dark:bg-[#101524] border-2 rounded-[2rem] transition-all text-left overflow-hidden shadow-lg hover:-translate-y-1 duration-300 ${cardBorderAndShadow[accent]}`}
    >
      <div className={`absolute top-0 left-0 right-0 h-1.5 transition-all duration-300 ${
        accent === 'blue' ? 'bg-brand-blue' :
        accent === 'yellow' ? 'bg-brand-yellow' :
        'bg-brand-green'
      }`} />
      <div className={`absolute -right-4 -bottom-4 p-4 opacity-[0.03] dark:opacity-[0.06] transition-all transform group-hover:scale-125 group-hover:-translate-x-2 group-hover:-translate-y-2 duration-700 pointer-events-none ${
        accent === 'blue' ? 'text-brand-blue' :
        accent === 'yellow' ? 'text-brand-yellow' :
        'text-brand-green'
      }`}>
        {subIcon}
      </div>
      <div className={`w-20 h-20 rounded-[1.5rem] flex items-center justify-center mb-8 border transition-all duration-500 group-hover:scale-110 shadow-sm ${
        accent === 'blue' ? 'bg-brand-blue/10 border-brand-blue/20 text-brand-blue' :
        accent === 'yellow' ? 'bg-brand-yellow/10 border-brand-yellow/20 text-brand-yellow' :
        'bg-brand-green/10 border-brand-green/20 text-brand-green'
      }`}>
        {icon}
      </div>
      <div className={`text-[10px] font-black uppercase tracking-[0.4em] mb-4 font-mono ${labelColors[accent]}`}>{label}</div>
      <h3 className="text-2xl font-black mb-3 text-black dark:text-white tracking-tight leading-tight group-hover:translate-x-1 transition-transform">
        {title}
      </h3>
      <p className="text-[12px] text-brand-text-secondary leading-relaxed font-semibold opacity-90 group-hover:opacity-100 transition-opacity">
        {description}
      </p>
      <div className={`mt-10 flex items-center text-[10px] font-black uppercase tracking-[0.3em] gap-3 group-hover:gap-5 transition-all ${labelColors[accent]}`}>
        INICIAR SESSÃO <ArrowRight className="w-4 h-4" />
      </div>
    </button>
  );
}

function SidebarItem({ icon, label, active, onClick }: { icon: React.ReactNode, label: string, active?: boolean, onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200 group ${
        active 
          ? 'bg-brand-blue text-white shadow-lg shadow-brand-blue/20' 
          : 'text-brand-text-secondary hover:bg-brand-blue/5 hover:text-brand-blue'
      }`}
    >
      <div className={`transition-transform duration-200 ${active ? 'scale-110' : 'group-hover:scale-110'}`}>
        {icon}
      </div>
      <span className="text-[11px] font-black uppercase tracking-widest">{label}</span>
      {active && (
        <motion.div 
          layoutId="sidebar-active"
          className="ml-auto w-1 h-4 bg-white/40 rounded-full"
        />
      )}
    </button>
  );
}
