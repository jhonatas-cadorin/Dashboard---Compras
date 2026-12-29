/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AppMode, DashboardData } from '../types';
import { processFile } from './processFile';

/**
 * Processes an uploaded Excel/CSV file inside a dedicated Web Worker so the main thread
 * stays completely responsive during large spreadsheet parsing. Falls back gracefully
 * to direct execution if Web Workers are unavailable.
 */
export async function processFileInBackground(
  file: File,
  mode: AppMode,
  onStep?: (stepIdx: number) => void
): Promise<DashboardData> {
  if (typeof Worker === 'undefined') {
    onStep?.(1);
    return processFile(file, mode);
  }

  onStep?.(0);
  const buffer = await file.arrayBuffer();

  return new Promise<DashboardData>((resolve, reject) => {
    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL('./processFile.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch (initErr) {
      console.warn('Web Worker indisponível, processando na thread principal:', initErr);
      const fallbackFile = new File([buffer], file.name, { type: file.type });
      processFile(fallbackFile, mode).then(resolve).catch(reject);
      return;
    }

    const reqId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let settled = false;

    const cleanup = () => {
      if (worker) {
        worker.terminate();
        worker = null;
      }
    };

    worker.onmessage = (event: MessageEvent<any>) => {
      const msg = event.data;
      if (!msg || msg.id !== reqId) return;

      if (msg.type === 'progress') {
        onStep?.(msg.step);
      } else if (msg.type === 'result') {
        settled = true;
        cleanup();
        resolve(msg.data as DashboardData);
      } else if (msg.type === 'error') {
        settled = true;
        cleanup();
        reject(new Error(msg.error || 'Erro ao processar arquivo'));
      }
    };

    worker.onerror = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      console.warn('Erro no Web Worker, usando fallback na thread principal:', err);
      const fallbackFile = new File([buffer], file.name, { type: file.type });
      processFile(fallbackFile, mode).then(resolve).catch(reject);
    };

    // Clone/transfer buffer safely: copy only if fallback might be needed; modern browsers transfer cleanly
    const transferCopy = buffer.slice(0);
    worker.postMessage(
      {
        id: reqId,
        buffer: transferCopy,
        fileName: file.name,
        fileType: file.type,
        mode,
      },
      [transferCopy]
    );
  });
}
