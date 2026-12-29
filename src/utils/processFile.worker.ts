/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { processFile } from './processFile';
import { AppMode } from '../types';

interface WorkerRequest {
  id: string;
  buffer: ArrayBuffer;
  fileName: string;
  fileType: string;
  mode: AppMode;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, buffer, fileName, fileType, mode } = event.data;
  try {
    self.postMessage({ id, type: 'progress', step: 1 });
    const reconstructedFile = new File([buffer], fileName, {
      type: fileType || 'application/octet-stream',
    });
    self.postMessage({ id, type: 'progress', step: 2 });
    const data = await processFile(reconstructedFile, mode);
    self.postMessage({ id, type: 'progress', step: 3 });
    self.postMessage({ id, type: 'result', data });
  } catch (err: any) {
    self.postMessage({
      id,
      type: 'error',
      error: err instanceof Error ? err.message : String(err || 'Erro ao processar planilha'),
    });
  }
};
