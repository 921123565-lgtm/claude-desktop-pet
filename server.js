// Claude Desktop Pet - Node.js HTTP Server
// Serves pet/chat UI and proxies Claude CLI

const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn, exec } = require('child_process');

// ============ Configuration ============
const PORT = 19876;
const ROOT = __dirname;

// ============ MIME Types ============
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

// ============ API Handlers ============
function handleChatAPI(req, res) {
  let body = '';
  req.on('data', chunk => body += chunk);
  req.on('end', () => {
    try {
      const data = JSON.parse(body);
      const messages = data.messages || [];
      const prompt = messages.map(m => {
        if (m.role === 'user') return `用户: ${m.content}`;
        if (m.role === 'assistant') return `Claude: ${m.content}`;
        return m.content;
      }).join('\n\n');

      if (!prompt.trim()) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Empty prompt' }));
        return;
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.flushHeaders();

      const child = spawn('claude', ['-p', prompt], {
        shell: true,
        cwd: process.env.USERPROFILE || process.env.HOME,
        env: { ...process.env },
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      child.stdout.on('data', (data) => {
        const text = data.toString();
        res.write(`data: ${JSON.stringify({ type: 'text', content: text })}\n\n`);
      });

      child.stderr.on('data', (data) => {
        const text = data.toString();
        res.write(`data: ${JSON.stringify({ type: 'text', content: text })}\n\n`);
      });

      child.on('close', (code) => {
        res.write(`data: ${JSON.stringify({ type: 'done', code: code })}\n\n`);
        res.end();
      });

      child.on('error', (err) => {
        res.write(`data: ${JSON.stringify({ type: 'error', message: err.message })}\n\n`);
        res.end();
      });

      // Store reference for cancellation
      req._cliProcess = child;
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
  });
}

function handleFileAnalysis(req, res) {
  let body = '';
  req.on('data', chunk => body += chunk);
  req.on('end', () => {
    try {
      const data = JSON.parse(body);

      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      });
      res.flushHeaders();

      const fileName = data.fileName || 'unknown';
      const fileContent = data.fileContent || '';
      const fileSize = data.fileSize || 0;

      const prompt = `用户拖放了一个文件进行分析:

**文件名**: ${fileName}
**大小**: ${(fileSize / 1024).toFixed(1)} KB

**文件内容**:
\`\`\`
${fileContent.substring(0, 50000)}
${fileContent.length > 50000 ? '\n[... 文件过大，已截断 ...]' : ''}
\`\`\`

请提供:
1. 文件类型和用途的简要说明
2. 代码/内容的主要功能和结构
3. 任何值得注意的问题、改进建议或亮点`;

      const child = spawn('claude', ['-p', prompt], {
        shell: true,
        cwd: process.env.USERPROFILE || process.env.HOME,
        env: { ...process.env },
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      child.stdout.on('data', (data) => {
        res.write(`data: ${JSON.stringify({ type: 'text', content: data.toString() })}\n\n`);
      });

      child.stderr.on('data', (data) => {
        res.write(`data: ${JSON.stringify({ type: 'text', content: data.toString() })}\n\n`);
      });

      child.on('close', (code) => {
        res.write(`data: ${JSON.stringify({ type: 'done', code: code })}\n\n`);
        res.end();
      });

      child.on('error', (err) => {
        res.write(`data: ${JSON.stringify({ type: 'error', message: err.message })}\n\n`);
        res.end();
      });

      req._cliProcess = child;
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
  });
}

function handleKillAPI(req, res) {
  if (req._cliProcess) {
    req._cliProcess.kill();
  }
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: true }));
}

// ============ Static File Server ============
function serveStatic(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME[ext] || 'application/octet-stream';

  try {
    const content = fs.readFileSync(filePath);
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(content);
  } catch (err) {
    if (err.code === 'ENOENT') {
      res.writeHead(404);
      res.end('Not Found');
    } else {
      res.writeHead(500);
      res.end('Internal Error');
    }
  }
}

// ============ Main Server ============
const server = http.createServer((req, res) => {
  // CORS headers for development
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const pathname = parsedUrl.pathname;

  // API routes
  if (pathname === '/api/chat' && req.method === 'POST') {
    return handleChatAPI(req, res);
  }

  if (pathname === '/api/analyze-file' && req.method === 'POST') {
    return handleFileAnalysis(req, res);
  }

  if (pathname === '/api/kill' && req.method === 'POST') {
    return handleKillAPI(req, res);
  }

  // Static file routes
  if (pathname === '/' || pathname === '/pet') {
    return serveStatic(res, path.join(ROOT, 'pet-renderer', 'pet.html'));
  }

  if (pathname === '/chat' || pathname === '/chat.html') {
    return serveStatic(res, path.join(ROOT, 'chat-renderer', 'chat.html'));
  }

  // Map /pet-renderer/* and /chat-renderer/*
  const safePath = path.normalize(pathname).replace(/^(\.\.[\/\\])+/, '');
  const fullPath = path.join(ROOT, safePath);

  if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
    return serveStatic(res, fullPath);
  }

  res.writeHead(404);
  res.end('Not Found');
});

function findBrowser() {
  // Look for Edge or Chrome in common locations
  const browsers = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    process.env.LOCALAPPDATA + '\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA + '\\Google\\Chrome\\Application\\chrome.exe',
  ];

  for (const browser of browsers) {
    if (browser && fs.existsSync(browser)) {
      return browser;
    }
  }
  return null;
}

function openBrowser(url, options = '') {
  const browser = findBrowser();

  if (browser) {
    // App mode: --app=URL makes a frameless window
    const cmd = `cmd /c start "" "${browser}" --app="${url}" ${options}`;
    console.log('Launching:', browser);
    exec(cmd, (err) => {
      if (err) {
        console.log('Failed app mode, trying default browser...');
        exec(`cmd /c start "" "${url}"`);
      }
    });
  } else {
    console.log('No Chrome/Edge found. Opening in default browser...');
    exec(`cmd /c start "" "${url}"`);
  }
}

server.listen(PORT, '127.0.0.1', () => {
  const appUrl = `http://127.0.0.1:${PORT}/pet`;

  console.log('🐱 Claude Desktop Pet Server');
  console.log('═══════════════════════════');
  console.log(`   Pet:  ${appUrl}`);
  console.log(`   Chat: http://127.0.0.1:${PORT}/chat`);
  console.log('');

  // Get screen dimensions via PowerShell
  exec('powershell -Command "Add-Type -AssemblyName System.Windows.Forms; $s=[System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea; Write-Host $s.Width $s.Height"', (err, stdout) => {
    let petX = 0;
    let petY = 0;

    if (!err && stdout) {
      const parts = stdout.trim().split(/\s+/);
      const screenW = parseInt(parts[0]) || 1920;
      const screenH = parseInt(parts[1]) || 1080;
      petX = screenW - 150;
      petY = screenH - 170;
    }

    const petSize = 136;
    const posStr = `--window-size=${petSize},${petSize} --window-position=${petX},${petY}`;

    openBrowser(appUrl, posStr);
  });

  console.log('🚀 Desktop pet launching...');
  console.log('💡 Tip: Press Ctrl+C here to stop the server.');
  console.log('');
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n🛑 Shutting down Claude Desktop Pet...');
  server.close();
  process.exit(0);
});

process.on('SIGTERM', () => {
  server.close();
  process.exit(0);
});
