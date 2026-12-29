/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type AppMode = 'purchases' | 'sales' | 'missing_items';

export interface PurchaseRecord {
  mes: number;
  ano: number;
  filial: string;
  parceiro: string;
  grupo?: string;
  fab?: string;
  nf: string;
  codItem: string;
  itemDesc: string;
  un: string;
  qtde: number;
  total: number;
  comprador?: string;
}

export interface InventoryRecord {
  cod: string;
  num_cat_fab?: string;
  desc: string;
  grupo: string;
  fab: string;
  filial: string;
  un: string;
  saldo: number;
  meses: number[];
  total_mov: number;
  media: number;
  cobertura: number;
  meses_com_mov: number;
  mov3: number;
  curva: string;
  criterio: string;
  sugestao: number;
  custo: number;
  preco: number;
  valor_ruptura: number;
  capital_parado: number;
  saldoTransferivel: number;
  t1: number;
  t2: number;
  t3: number;
  t4: number;
  mesesByYear?: Record<number, number[]>;
  vendasAnosAnteriores?: number;
  vendasAnoAtual?: number;
  vendas2025?: number;
  vendasAnoAnterior?: number;
  vendasPorAno?: Record<number, number>;
  mediaAnosAnteriores?: number;
  mediaAnoAtual?: number;
  mediaMensalPonderada?: number;
  estoqueMin?: number;
  estoqueMax?: number;
  variacaoVendasPct?: number;
  sigmaD?: number;
  estoqueSeguranca?: number;
  nivelServicoZ?: number;
}

export interface MinMaxRecord {
  cod: string;
  num_cat_fab?: string;
  desc: string;
  filial: string;
  grupo: string;
  fab: string;
  curva: string;
  un: string;
  saldo: number;
  estoqueMin: number;
  estoqueMax: number;
  pontoPedido?: number;
  mediaMensal: number;
  leadTimeDias: number;
  custo: number;
  preco: number;
  status: 'ABAIXO_MINIMO' | 'PROXIMO_MINIMO' | 'FAIXA_IDEAL' | 'ACIMA_MAXIMO' | 'SEM_PARAMETRO' | 'RUPTURA' | 'SEM_MOVIMENTO';
  sugestaoCompra: number;
  excessoQtd: number;
  capitalEmRisco: number;
  isEdited?: boolean;
  // Multi-year sales analysis & confrontation
  vendasAnosAnteriores?: number;
  vendasAnoAtual?: number;
  vendas2025?: number;
  vendasAnoAnterior?: number;
  vendasPorAno?: Record<number, number>;
  mesesByYear?: Record<number, number[]>;
  mediaAnosAnteriores?: number;
  mediaAnoAtual?: number;
  mediaMensalPonderada?: number;
  coberturaMeses?: number;
  variacaoVendasPct?: number;
  diagnosticoConfronto?: string;
  sigmaD?: number;
  estoqueSeguranca?: number;
  nivelServicoZ?: number;
}

export interface DashboardData {
  mode: AppMode;
  filename: string;
  rowCount: number;
  filiais: string[];
  availableYears?: number[];
  yearColumnsInfo?: { year: number; type: 'annual' | 'monthly'; columns: string[] }[];
  
  // For Min/Max Stock Limit Dashboard
  minMaxRecords?: MinMaxRecord[];

  // For Purchases/Sales
  records?: PurchaseRecord[];
  kpis?: {
    totalGeral: number;
    numParceiros: number;
    numNFs: number;
    numItens: number;
    deltaTotal?: number;
    deltaPartners?: number;
    deltaNFs?: number;
  };
  latestMonth?: number;
  partners?: string[];
  globalMonthly?: { name: string; value: number }[];
  filialTotals?: Record<string, number>;
  filialMonthly?: Record<string, { name: string; value: number }[]>;
  topPartners?: { name: string; value: number }[];
  compradores?: string[];

  // For Missing Items
  inventoryRecords?: InventoryRecord[];
  groups?: string[];
  fabs?: string[];
}

