/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import {
  X,
  History,
  ShoppingCart,
  RefreshCcw,
  FileSpreadsheet,
  FileText,
  Trash2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Calendar,
  Package,
} from 'lucide-react';
import { OrderHistoryEntry } from '../utils/orderHistory';
import { cleanFilialName, formatFullCurrency } from '../utils/processFile';

interface OrderHistoryModalProps {
  entries: OrderHistoryEntry[];
  onClose: () => void;
  onExportExcel: (items: any[], type: string) => void;
  onExportPDF: (items: any[], type: string) => void;
  onRestoreToCart: (entry: OrderHistoryEntry) => void;
  onDeleteEntry: (id: string) => void;
  onClearAll: () => void;
}

export function OrderHistoryModal({
  entries,
  onClose,
  onExportExcel,
  onExportPDF,
  onRestoreToCart,
  onDeleteEntry,
  onClearAll,
}: OrderHistoryModalProps) {
  const [filterType, setFilterType] = useState<'ALL' | 'Compra' | 'Transferencia'>('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(entries[0]?.id || null);

  const filteredEntries = useMemo(() => {
    if (filterType === 'ALL') return entries;
    return entries.filter((e) => e.type === filterType);
  }, [entries, filterType]);

  const toExportableItems = (entry: OrderHistoryEntry) =>
    entry.items.map((it) => ({
      ...it,
      desiredQty: it.qty,
      suggestedPurchase: it.suggestedPurchase ?? it.qty,
      custo: it.unitCost,
    }));

  const formatDateTime = (iso: string) => {
    try {
      const d = new Date(iso);
      return d.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-brand-container border border-brand-border rounded-[2rem] w-full max-w-4xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-brand-border bg-brand-card flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-brand-blue/10 border border-brand-blue/25 flex items-center justify-center text-brand-blue">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-brand-text-primary uppercase tracking-tight">
                Histórico de Pedidos & Transferências
              </h3>
              <p className="text-[11px] font-medium text-brand-text-secondary">
                Registros salvos automaticamente para consulta, reexportação e prevenção de duplicidade.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {entries.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="px-3 py-1.5 rounded-xl bg-brand-red/10 hover:bg-brand-red text-brand-red hover:text-white border border-brand-red/20 text-[10px] font-black uppercase tracking-wider transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Limpar Histórico
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-brand-bg hover:bg-brand-hover border border-brand-border text-brand-text-secondary hover:text-brand-text-primary transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="px-6 py-3 border-b border-brand-border bg-brand-bg/50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'ALL', label: `Todos (${entries.length})` },
                {
                  id: 'Compra',
                  label: `Compras (${entries.filter((e) => e.type === 'Compra').length})`,
                },
                {
                  id: 'Transferencia',
                  label: `Transferências (${entries.filter((e) => e.type === 'Transferencia').length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id)}
                className={`px-3.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer ${
                  filterType === tab.id
                    ? 'bg-brand-blue text-white shadow-sm'
                    : 'bg-brand-card border border-brand-border text-brand-text-secondary hover:text-brand-text-primary'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <span className="text-[10px] font-mono font-bold text-brand-text-secondary">
            Itens registrados nos últimos 7 dias exibem alerta na tabela operacional
          </span>
        </div>

        {/* List */}
        <div className="flex-1 overflow-auto p-6 space-y-3 custom-scrollbar">
          {filteredEntries.length === 0 ? (
            <div className="py-16 text-center flex flex-col items-center justify-center opacity-70">
              <Package className="w-12 h-12 text-brand-text-secondary opacity-40 mb-3" />
              <p className="text-sm font-black uppercase tracking-wider text-brand-text-primary">
                Nenhum registro encontrado
              </p>
              <p className="text-xs text-brand-text-secondary mt-1 max-w-sm">
                Sempre que você exportar um pedido em Excel/PDF ou disparar uma separação de transferência, o histórico ficará salvo aqui automaticamente.
              </p>
            </div>
          ) : (
            filteredEntries.map((entry) => {
              const isExpanded = expandedId === entry.id;
              const isCompra = entry.type === 'Compra';
              return (
                <div
                  key={entry.id}
                  className="bg-brand-card border border-brand-border rounded-2xl overflow-hidden shadow-xs"
                >
                  <div
                    className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:bg-brand-hover/40 transition-colors"
                    onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                          isCompra
                            ? 'bg-brand-red/10 border-brand-red/25 text-brand-red'
                            : 'bg-brand-green/10 border-brand-green/25 text-brand-green'
                        }`}
                      >
                        {isCompra ? (
                          <ShoppingCart className="w-4 h-4" />
                        ) : (
                          <RefreshCcw className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider ${
                              isCompra
                                ? 'bg-brand-red/15 text-brand-red'
                                : 'bg-brand-green/15 text-brand-green'
                            }`}
                          >
                            {isCompra ? 'Compra' : 'Transferência'}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-brand-bg border border-brand-border text-[9px] font-black uppercase tracking-wider text-brand-text-secondary">
                            via {entry.channel}
                          </span>
                          <span className="text-xs font-black text-brand-text-primary truncate">
                            {entry.targetLabel}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 mt-1 text-[10px] font-medium text-brand-text-secondary">
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Calendar className="w-3 h-3" /> {formatDateTime(entry.createdAt)}
                          </span>
                          <span>
                            • <strong>{entry.totalItems}</strong> {entry.totalItems === 1 ? 'SKU' : 'SKUs'}
                          </span>
                          <span>
                            • <strong>{entry.totalUnits.toLocaleString('pt-BR')}</strong> un.
                          </span>
                          {entry.estimatedValue > 0 && (
                            <span className="font-mono font-bold text-brand-text-primary">
                              • {formatFullCurrency(entry.estimatedValue)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onRestoreToCart(entry)}
                        className="px-2.5 py-1.5 rounded-xl bg-brand-blue/10 hover:bg-brand-blue text-brand-blue hover:text-white border border-brand-blue/25 text-[9px] font-black uppercase tracking-wider transition-colors flex items-center gap-1 cursor-pointer"
                        title="Recarregar estes itens no carrinho atual"
                      >
                        <RotateCcw className="w-3 h-3" /> Restaurar
                      </button>
                      <button
                        type="button"
                        onClick={() => onExportExcel(toExportableItems(entry), entry.type)}
                        className="p-1.5 rounded-xl bg-brand-bg hover:bg-brand-blue/10 border border-brand-border text-brand-text-secondary hover:text-brand-blue transition-colors cursor-pointer"
                        title="Reexportar Excel"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onExportPDF(toExportableItems(entry), entry.type)}
                        className="p-1.5 rounded-xl bg-brand-bg hover:bg-brand-red/10 border border-brand-border text-brand-text-secondary hover:text-brand-red transition-colors cursor-pointer"
                        title="Reexportar PDF"
                      >
                        <FileText className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteEntry(entry.id)}
                        className="p-1.5 rounded-xl bg-brand-bg hover:bg-brand-red/10 border border-brand-border text-brand-text-secondary hover:text-brand-red transition-colors cursor-pointer"
                        title="Excluir registro"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                        className="p-1.5 rounded-xl text-brand-text-secondary hover:text-brand-text-primary cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-brand-border bg-brand-bg/40 px-5 py-3 overflow-x-auto">
                      <table className="w-full text-left text-[11px]">
                        <thead>
                          <tr className="text-[9px] uppercase font-black tracking-wider text-brand-text-secondary border-b border-brand-border">
                            <th className="py-2 pr-3 font-mono">Cód</th>
                            <th className="py-2 pr-3">Produto</th>
                            <th className="py-2 pr-3">{isCompra ? 'Fornecedor' : 'Origem → Destino'}</th>
                            <th className="py-2 pr-3 text-right font-mono">Qtd.</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-brand-border/50">
                          {entry.items.map((it, idx) => (
                            <tr key={`${it.cod}-${it.filial}-${idx}`}>
                              <td className="py-2 pr-3 font-mono font-bold text-brand-blue">
                                #{it.cod}
                              </td>
                              <td className="py-2 pr-3 font-semibold text-brand-text-primary">
                                {it.desc}
                                <span className="ml-2 text-[9px] text-brand-text-secondary font-mono">
                                  ({cleanFilialName(it.filial)})
                                </span>
                              </td>
                              <td className="py-2 pr-3 text-[10px] font-bold text-brand-text-secondary">
                                {isCompra
                                  ? `${it.fab || 'N/I'}${it.num_cat_fab ? ` • Cód. Fab: ${it.num_cat_fab}` : ''}`
                                  : `${cleanFilialName(it.sourceFilial || '-')} → ${cleanFilialName(it.filial)}`}
                              </td>
                              <td className="py-2 pr-3 text-right font-mono font-black text-brand-text-primary">
                                {it.qty.toLocaleString('pt-BR')} {it.un || 'UN'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
