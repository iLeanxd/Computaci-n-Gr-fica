import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';

const PORT = 3000;
const HOST = '0.0.0.0';

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/status', (_req, res) => {
    const hasDeepSeek = Boolean(process.env.DEEPSEEK_API_KEY?.trim());
    res.json({ hasDeepSeek });
  });

  app.get('/api/building-config', async (_req, res) => {
    try {
      const cfgPath = path.resolve(process.cwd(), 'config/escenarios/edificio.txt');
      const raw = await fs.readFile(cfgPath, 'utf-8');
      const medidas: Record<string, number> = {};
      for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const parts = trimmed.split(/\s+/);
        if (parts[0] === 'medida' && parts.length >= 3) {
          const val = Number(parts[2]);
          if (Number.isFinite(val)) {
            medidas[parts[1]] = val;
          }
        }
      }
      res.json({ medidas });
    } catch {
      res.json({ medidas: {} });
    }
  });

  app.post('/api/chat', async (req, res) => {
    const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
    if (!apiKey) {
      res.json({ fallback: true, text: '' });
      return;
    }

    const body = req.body as { messages?: ChatMessage[] } | undefined;
    const messages = Array.isArray(body?.messages) ? body.messages.slice(-12) : [];
    if (messages.length === 0) {
      res.status(400).json({ error: 'Mensajes vacíos' });
      return;
    }

    const model = process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-chat';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    try {
      const response = await fetch('https://api.deepseek.com/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          max_tokens: 140,
          temperature: 0.7,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        console.warn(`[DeepSeek] HTTP ${response.status}: ${errText.slice(0, 200)}`);
        res.json({ fallback: true, text: '' });
        return;
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content?.trim() ?? '';
      if (!text) {
        res.json({ fallback: true, text: '' });
        return;
      }

      res.json({ fallback: false, text });
    } catch (err) {
      console.warn('[DeepSeek] Error de red, usando reglas:', (err as Error).message);
      res.json({ fallback: true, text: '' });
    } finally {
      clearTimeout(timeout);
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(`Gemelo Digital 3D activo en http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Error fatal al iniciar el servidor:', err);
  process.exit(1);
});
