import express from 'express';
import cors from 'cors';
import { GoogleGenAI } from '@google/genai';
import { join } from 'path';
import dotenv from 'dotenv';
import nodemailer from 'nodemailer';
import axios from 'axios';

dotenv.config();

async function startServer() {
  const app = express();
  const port = 3000;

  app.use(cors());
  app.use(express.json());

  app.get('/api/health', async (req, res) => {
    let fetchStatus = 'unknown';
    try {
      const resp = await fetch('https://www.google.com', { method: 'HEAD' });
      fetchStatus = resp.ok ? 'connected' : `error_${resp.status}`;
    } catch (e: any) {
      fetchStatus = `failed_${e.message}`;
    }
    res.json({ 
      status: 'ok', 
      timestamp: new Date().toISOString(),
      env: process.env.NODE_ENV,
      fetchStatus
    });
  });

  const apiKey = process.env.GEMINI_API_KEY;
  const ai = apiKey ? new GoogleGenAI({ 
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  }) : null;

  // In-memory cache and in-flight deduplication for product recommendations
  const recommendationCache = new Map<string, string>();
  const inFlightRecommendations = new Map<string, Promise<string>>();

  async function generateRecommendationWithRetry(prompt: string, maxAttempts = 3): Promise<string> {
    if (!ai) {
      const err: any = new Error('Chave da API Gemini não configurada no servidor.');
      err.status = 500;
      throw err;
    }

    let lastError: any;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          input: prompt,
          store: false,
        });

        const textResult = interaction.output_text?.replace(/"/g, '').trim();
        if (!textResult) {
          throw new Error('A IA retornou uma resposta vazia.');
        }
        return textResult;
      } catch (err: any) {
        lastError = err;
        const status = Number(err?.status || err?.statusCode || 0);
        const isTransient = status === 429 || status === 500 || status === 502 || status === 503 || status === 504 || status === 0;
        if (!isTransient || attempt === maxAttempts) {
          throw err;
        }
        const delayMs = 400 * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
    throw lastError;
  }

  // In-memory cache for Google Drive proxy requests to minimize load times
  const driveProxyCache = new Map<string, { buffer: Buffer, contentType: string, cachedAt: number }>();

  app.post('/api/ai/recommendation', async (req, res) => {
    try {
      if (!ai) {
        return res.status(503).json({
          error: 'Chave da API Gemini não configurada no servidor. Verifique a variável GEMINI_API_KEY.'
        });
      }

      const { item } = req.body;
      if (!item || !item.cod) {
        return res.status(400).json({ error: 'Dados do item são obrigatórios.' });
      }

      const cacheKey = `${item.cod}_${item.filial || ''}_${item.curva || 'C'}_${item.statusSignal || ''}_${Math.round(Number(item.saldo || 0))}`;
      if (recommendationCache.has(cacheKey)) {
        return res.json({ recommendation: recommendationCache.get(cacheKey) });
      }

      const coberturaNum = Number(item.cobertura);
      const coberturaStr = Number.isFinite(coberturaNum) ? coberturaNum.toFixed(1) : '0.0';
      const mediaNum = Number(item.media);
      const mediaStr = Number.isFinite(mediaNum) ? mediaNum.toFixed(1) : '0.0';

      const prompt = `Você é um especialista em logística e gestão de estoque.
Analise o seguinte item e forneça uma recomendação estratégica curta (máximo 150 caracteres) para o gestor.

Item: ${item.desc || 'Não informado'}
Código: ${item.cod}
Filial: ${item.filial || 'Não informada'}
Curva ABC: ${item.curva || 'C'}
Saldo Atual: ${item.saldo ?? 0}
Média Mensal: ${mediaStr}
Cobertura: ${coberturaStr} meses
Status: ${item.statusSignal || 'REGULAR'}

Seja direto e prático. Responda apenas com a recomendação em Português (Brasil).`;

      let pending = inFlightRecommendations.get(cacheKey);
      if (!pending) {
        pending = generateRecommendationWithRetry(prompt).finally(() => {
          inFlightRecommendations.delete(cacheKey);
        });
        inFlightRecommendations.set(cacheKey, pending);
      }

      const textResult = await pending;
      recommendationCache.set(cacheKey, textResult);

      return res.json({ recommendation: textResult });
    } catch (error: any) {
      const status = Number(error?.status || error?.statusCode || 0);
      const rawMessage = error?.message || String(error);
      console.error(`[AI Proxy] Falha na API Gemini (${status || 'UNKNOWN'}):`, rawMessage);

      if (status === 403 || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
        return res.status(403).json({
          error: 'Chave da API Gemini inválida ou sem permissão. Verifique a configuração em Settings > Secrets.'
        });
      }
      if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
        return res.status(429).json({
          error: 'Limite de requisições da API Gemini atingido temporariamente. Tente novamente em instantes.'
        });
      }
      if (status === 404 || rawMessage.includes('NOT_FOUND')) {
        return res.status(502).json({
          error: 'Modelo Gemini indisponível no momento. Tente novamente em instantes.'
        });
      }

      return res.status(status >= 400 && status < 600 ? status : 502).json({
        error: 'Não foi possível gerar a recomendação estratégica via IA no momento.'
      });
    }
  });

  app.post('/api/send-email', async (req, res) => {
    try {
      const { destination, email, items } = req.body;
      if (!destination || !email || !items || !Array.isArray(items)) {
        return res.status(400).json({ error: 'destination, email and items are required fields.' });
      }

      console.log(`\n==================================================`);
      console.log(`[EMAIL SEND SERVICE] TO: ${email}`);
      console.log(`[EMAIL SEND SERVICE] SUBJECT: Solicitação de Transferência - Destino: ${destination}`);
      console.log(`[EMAIL SEND SERVICE] BODY DETAILS:`);
      items.forEach((it: any, idx: number) => {
        console.log(`  ${idx + 1}. [COD: ${it.cod}] ${it.desc} | Qtd: ${it.qty} | Origem: ${it.source}`);
      });
      console.log(`==================================================\n`);

      let smtpHost = process.env.SMTP_HOST;
      let smtpPort = parseInt(process.env.SMTP_PORT || '465');
      let smtpUser = process.env.SMTP_USER;
      let smtpPass = process.env.SMTP_PASS;

      // Auto-detect and swap if user put SMTP_HOST and SMTP_PASS in the wrong fields
      if (smtpHost && smtpPass) {
        const hostIsPass = smtpHost.includes('*') || (!smtpHost.includes('.') && smtpHost.length > 8);
        const passIsHost = smtpPass.includes('.') && (smtpPass.startsWith('smtp.') || smtpPass.includes('mail.') || smtpPass.toLowerCase().endsWith('.com'));
        
        if (hostIsPass && passIsHost) {
          console.log(`[EMAIL SEND SERVICE] Auto-detect: Detectado possível troca entre SMTP_HOST e SMTP_PASS. Swap efetuado automaticamente.`);
          const temp = smtpHost;
          smtpHost = smtpPass;
          smtpPass = temp;
        }
      }

      // Check if host is valid
      const isHostValid = smtpHost && !smtpHost.includes('*') && !smtpHost.includes(' ') && (smtpHost.includes('.') || smtpHost.toLowerCase() === 'localhost');

      const smtpSecure = process.env.SMTP_SECURE === 'true' || smtpPort === 465;
      const smtpFrom = process.env.SMTP_FROM || (smtpUser ? `Cortex Inteligência <${smtpUser}>` : 'Cortex Inteligência <noreply@cortex.com>');

      const itemsHtml = items.map((it: any, idx: number) => `
        <tr style="border-bottom: 1px solid #e2e8f0;">
          <td style="padding: 12px; font-weight: bold; color: #1e293b;">${idx + 1}</td>
          <td style="padding: 12px; color: #334155;">
            <div style="font-weight: bold; color: #6d28d9;">${it.desc}</div>
            <div style="font-size: 11px; color: #64748b; font-family: monospace;">#${it.cod}</div>
          </td>
          <td style="padding: 12px; color: #334155; text-align: center; font-weight: bold;">${it.qty} ${it.un || 'UN'}</td>
          <td style="padding: 12px; color: #334155; text-align: center;">${it.source}</td>
          <td style="padding: 12px; color: #334155; text-align: center;">${it.reason}</td>
        </tr>
      `).join('');

      const emailHtml = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 650px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.05); background-color: #ffffff;">
          <div style="background-color: #6d28d9; padding: 24px; text-align: center;">
            <h1 style="color: white; margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -0.025em; text-transform: uppercase;">Solicitação de Separação para Transferência</h1>
            <p style="color: #ddd6fe; margin: 8px 0 0 0; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.1em;">CORTEX INTELIGÊNCIA LOGÍSTICA</p>
          </div>
          <div style="padding: 32px;">
            <p style="font-size: 14px; color: #334155; line-height: 1.6; margin-top: 0;">
              Olá, <br/><br/>
              Segue o relatório consolidado de itens com necessidade de <strong>reforço</strong> para a filial <strong>${destination}</strong>. 
              Por favor, realize a separação dessas quantidades sobressalentes nas respectivas filiais de origem listadas abaixo:
            </p>
            
            <div style="margin: 24px 0; overflow-x: auto;">
              <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 13px;">
                <thead>
                  <tr style="background-color: #f8fafc; border-bottom: 2px solid #e2e8f0;">
                    <th style="padding: 12px; font-weight: 800; text-transform: uppercase; color: #475569; font-size: 10px; width: 30px;">#</th>
                    <th style="padding: 12px; font-weight: 800; text-transform: uppercase; color: #475569; font-size: 10px;">Item</th>
                    <th style="padding: 12px; font-weight: 800; text-transform: uppercase; color: #475569; font-size: 10px; text-align: center;">Qtd</th>
                    <th style="padding: 12px; font-weight: 800; text-transform: uppercase; color: #475569; font-size: 10px; text-align: center;">Origem</th>
                    <th style="padding: 12px; font-weight: 800; text-transform: uppercase; color: #475569; font-size: 10px; text-align: center;">Motivo</th>
                  </tr>
                </thead>
                <tbody>
                  ${itemsHtml}
                </tbody>
              </table>
            </div>

            <p style="font-size: 12px; color: #64748b; line-height: 1.5; margin-bottom: 0; background-color: #f1f5f9; padding: 16px; border-radius: 12px; border-left: 4px solid #6d28d9;">
              <strong>Importante:</strong> Após a separação dos materiais, confirme a expedição no ERP para atualizar os estoques das unidades envolvidas no fluxo.
            </p>
          </div>
          <div style="background-color: #f8fafc; padding: 16px; text-align: center; border-top: 1px solid #e2e8f0; font-size: 11px; color: #94a3b8;">
            Este e-mail foi disparado pelo Cortex Inteligência ERP.
          </div>
        </div>
      `;

      let sentReal = false;
      let errorMsg = '';

      if (smtpHost && smtpUser && smtpPass) {
        if (!isHostValid) {
          console.warn(`[EMAIL SEND SERVICE] Envio real cancelado: SMTP_HOST "${smtpHost}" não parece ser um servidor de e-mail válido.`);
          errorMsg = `Servidor de e-mail (SMTP_HOST) configurado incorretamente: "${smtpHost}".`;
        } else {
          try {
            const transporter = nodemailer.createTransport({
              host: smtpHost,
              port: smtpPort,
              secure: smtpSecure,
              auth: {
                user: smtpUser,
                pass: smtpPass
              },
              tls: {
                rejectUnauthorized: false
              }
            });

            await transporter.sendMail({
              from: smtpFrom,
              to: email,
              subject: `📦 Solicitação de Separação - Destino: ${destination}`,
              text: `Olá, segue a lista de itens separados para transferência para a filial: ${destination}.\n\n` + 
                    items.map((it: any, idx: number) => `[COD: ${it.cod}] ${it.desc} - Qtd: ${it.qty} (Origem: ${it.source})`).join('\n'),
              html: emailHtml
            });
            sentReal = true;
            console.log(`[EMAIL SEND SERVICE] E-mail real enviado com sucesso para ${email}`);
          } catch (mailErr: any) {
            console.error('[EMAIL SEND SERVICE] Erro ao enviar com SMTP real:', mailErr);
            errorMsg = mailErr.message || String(mailErr);
          }
        }
      }

      if (!sentReal) {
        await new Promise(resolve => setTimeout(resolve, 800));
      }

      res.json({ 
        success: true, 
        message: sentReal 
          ? `Solicitação enviada com sucesso para ${email}!` 
          : `Solicitação integrada enviada com sucesso! (Envio real simulado no console; configure variáveis SMTP em Secrets para disparar e-mails para sua caixa de entrada)`,
        simulated: !sentReal,
        smtpError: errorMsg || undefined
      });
    } catch (error: any) {
      console.error('Email Send Error:', error);
      res.status(500).json({ error: error.message });
    }
  });

  app.get('/api/proxy-drive', async (req, res) => {
    try {
      const { url, force } = req.query;
      if (!url || typeof url !== 'string') {
        return res.status(400).json({ error: 'URL parameter is required' });
      }

      // SSRF Security Protection: Validate URL and enforce HTTPS + Google official domain whitelist
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(url);
      } catch {
        return res.status(400).json({ error: 'Formato de URL inválido.' });
      }

      if (parsedUrl.protocol !== 'https:') {
        return res.status(400).json({ error: 'Apenas conexões seguras HTTPS são permitidas.' });
      }

      const allowedDomains = ['drive.google.com', 'docs.google.com', 'googleusercontent.com'];
      const hostname = parsedUrl.hostname.toLowerCase();
      const isDomainWhitelisted = allowedDomains.some(domain => hostname === domain || hostname.endsWith('.' + domain));

      if (!isDomainWhitelisted) {
        console.warn(`[SSRF Block] Tentativa de acesso bloqueada para domínio não autorizado: ${hostname}`);
        return res.status(403).json({ 
          error: 'Acesso negado: Domínio de destino não autorizado. Apenas domínios oficiais da Google são permitidos (SSRF Protection).' 
        });
      }

      // Cache logic to optimize system speed
      const cacheKey = url.replace(/([\?&])t=\d+/, '').replace(/[\?&]$/, '');
      const cached = driveProxyCache.get(cacheKey);
      const isForce = force === 'true';

      if (cached && !isForce) {
        // Cache exists and is less than 5 minutes old
        if (Date.now() - cached.cachedAt < 5 * 60 * 1000) {
          console.log(`[Proxy] [CACHE HIT] Serving from server-side memory: ${cacheKey}`);
          res.setHeader('Content-Type', cached.contentType);
          res.setHeader('X-Cache', 'HIT');
          return res.send(cached.buffer);
        } else {
          console.log(`[Proxy] Cache expired for: ${cacheKey}`);
          driveProxyCache.delete(cacheKey);
        }
      }

      console.log(`[Proxy] [CACHE MISS] Requesting URL with Axios: ${url}`);
      
      try {
        let response = await axios.get(url, {
          responseType: 'arraybuffer',
          timeout: 45000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
          }
        });
        
        console.log(`[Proxy] Response from Drive: ${response.status}`);
        
        // Handle Google Drive Virus Scan confirmation
        let contentType = String(response.headers['content-type'] || '');
        
        if (contentType.includes('text/html')) {
          const text = Buffer.from(response.data).toString('utf-8');
          if (text.includes('confirm=') && text.includes('drive.google.com')) {
            console.log("[Proxy] Detected virus scan confirmation, retrying with token...");
            const confirmMatch = text.match(/confirm=([a-zA-Z0-9_]+)/);
            const confirmToken = confirmMatch ? confirmMatch[1] : 't';
            const newUrl = url + (url.includes('?') ? '&' : '?') + 'confirm=' + confirmToken;
            
            response = await axios.get(newUrl, {
              responseType: 'arraybuffer',
              timeout: 45000,
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
              }
            });
            console.log(`[Proxy] Retry response: ${response.status}`);
            contentType = String(response.headers['content-type'] || '');
          } else if (response.status === 200) {
             // It's HTML but not a confirmation page. Might be login page or error.
             console.warn("[Proxy] Received HTML instead of data. Status 200.");
             return res.status(403).json({ 
               error: 'Received HTML from Google Drive. Ensure the file is shared as "Anyone with the link".',
               isHtml: true 
             });
          }
        }

        const buffer = Buffer.from(response.data);
        const finalContentType = String(response.headers['content-type'] || 'application/octet-stream');
        
        // Cache the result
        driveProxyCache.set(cacheKey, {
          buffer,
          contentType: finalContentType,
          cachedAt: Date.now()
        });

        console.log(`[Proxy] Sending and caching data. Type: ${finalContentType}, Size: ${buffer.length} bytes`);
        res.setHeader('Content-Type', finalContentType);
        res.setHeader('X-Cache', 'MISS');
        res.send(buffer);

      } catch (axiosErr: any) {
        console.error('[Proxy] Axios request exception:', axiosErr.message);
        if (axiosErr.code === 'ECONNABORTED' || axiosErr.message.includes('timeout')) {
          return res.status(504).json({ error: 'Request to Google Drive timed out' });
        }
        return res.status(502).json({ error: `Axios fetching failed: ${axiosErr.message}` });
      }
    } catch (error: any) {
      console.error('[Proxy] Global Error:', error.message);
      res.status(500).json({ error: error.message });
    }
  });

  // Keep old endpoint for backward compatibility during transition if needed
  app.get('/api/proxy-csv', (req, res) => {
    res.redirect(`/api/proxy-drive?url=${encodeURIComponent(req.query.url as string)}`);
  });

  // Vite middleware integrations
  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*all', (req, res) => {
      res.sendFile(join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${port}`);
  });
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
