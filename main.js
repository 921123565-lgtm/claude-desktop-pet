const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, screen } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const https = require('https');

// Lightweight .env loader (avoid adding dotenv dependency)
try {
  const dotenvPath = path.join(__dirname, '.env');
  if (fs.existsSync(dotenvPath)) {
    const envContent = fs.readFileSync(dotenvPath, 'utf8');
    envContent.split(/\r?\n/).forEach((line) => {
      const m = line.match(/^\s*([^#][^=]*)=(.*)$/);
      if (m) {
        const key = m[1].trim();
        let val = m[2].trim();
        if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
        if (!process.env[key]) process.env[key] = val;
      }
    });
  }
} catch (e) {
  // ignore errors reading .env
}

// ============ State ============
let petWindow = null;
let chatWindow = null;
let tray = null;
let currentCliProcess = null;

// ============ Paths ============
const PET_HTML = path.join(__dirname, 'pet-renderer', 'pet.html');
const CHAT_HTML = path.join(__dirname, 'chat-renderer', 'chat.html');
const ICON_PATH = path.join(__dirname, 'assets', 'pet-icon.png');

// ============ Pet Window ============
function createPetWindow() {
  const { width: screenWidth, height: screenHeight } = screen.getPrimaryDisplay().workAreaSize;

  petWindow = new BrowserWindow({
    width: 120,
    height: 120,
    x: screenWidth - 140,
    y: screenHeight - 140,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  petWindow.setAlwaysOnTop(true, 'screen-saver');
  petWindow.loadFile(PET_HTML);

  petWindow.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      petWindow.hide();
    }
  });

  petWindow.on('closed', () => {
    petWindow = null;
  });
}

// ============ Chat Window ============
function createChatWindow(contextMessage = '') {
  if (chatWindow && !chatWindow.isDestroyed()) {
    chatWindow.focus();
    if (contextMessage) {
      chatWindow.webContents.send('set-context', contextMessage);
    }
    return;
  }

  chatWindow = new BrowserWindow({
    width: 420,
    height: 600,
    minWidth: 350,
    minHeight: 400,
    frame: false,
    resizable: true,
    skipTaskbar: false,
    icon: ICON_PATH,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  chatWindow.loadFile(CHAT_HTML);

  chatWindow.on('closed', () => {
    chatWindow = null;
    killCliProcess();
  });

  if (contextMessage) {
    chatWindow.webContents.once('did-finish-load', () => {
      chatWindow.webContents.send('set-context', contextMessage);
    });
  }
}

// ============ IPC Handlers ============

// Handle file drop from pet window
ipcMain.handle('file-dropped', async (event, filePath) => {
  try {
    const stats = fs.statSync(filePath);
    if (!stats.isFile()) {
      return { success: false, error: 'Not a valid file' };
    }

    const fileName = path.basename(filePath);
    const fileDir = path.dirname(filePath);
    const fileSize = stats.size;

    let fileContent = '';
    const MAX_READ = 50 * 1024;
    if (fileSize <= MAX_READ) {
      fileContent = fs.readFileSync(filePath, 'utf-8');
    } else {
      fileContent = fs.readFileSync(filePath, 'utf-8', { start: 0, end: MAX_READ });
      fileContent += '\n\n[... 文件过大，已截断显示前50KB ...]';
    }

    const contextMsg = `📄 拖入了文件: ${fileName}\n📁 路径: ${fileDir}\n📏 大小: ${(fileSize / 1024).toFixed(1)} KB\n\n正在让 Claude 分析...`;

    createChatWindow(contextMsg);

    const ext = path.extname(fileName).toLowerCase();
    const prompt = `用户将文件拖放到了桌面宠物上，请分析以下文件:

**文件名**: ${fileName}
**路径**: ${fileDir}
**大小**: ${(fileSize / 1024).toFixed(1)} KB
**扩展名**: ${ext}

**文件内容**:
\`\`\`
${fileContent}
\`\`\`

请提供:
1. 文件类型和用途的简要说明
2. 代码/内容的主要功能和结构
3. 任何值得注意的问题、改进建议或亮点`;

    runClaudeCommand(prompt, filePath);

    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Open chat window on pet click
ipcMain.on('open-chat', () => {
  createChatWindow();
});

// Handle chat messages
ipcMain.on('chat-message', (event, message) => {
  runClaudeCommand(message);
});

// Move pet window
ipcMain.on('move-pet', (event, deltaX, deltaY) => {
  if (petWindow) {
    const [x, y] = petWindow.getPosition();
    petWindow.setPosition(x + deltaX, y + deltaY);
  }
});

// Kill CLI process request
ipcMain.on('kill-cli', () => {
  killCliProcess();
});

// Window control
ipcMain.on('minimize-window', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) win.minimize();
});

ipcMain.on('close-window', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) win.close();
});

// ============ Claude CLI ============
function runClaudeCommand(prompt, filePath = null) {
  killCliProcess();

  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (apiKey) {
    // Use Deepseek v4 via HTTPS API
    const callDeepseek = (promptText) => {
      const payload = JSON.stringify({ model: 'deepseek-v4', prompt: promptText });
      const options = {
        hostname: 'api.deepseek.ai',
        path: '/v4/generate',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
          'Authorization': `Bearer ${apiKey}`,
        },
      };

      return new Promise((resolve, reject) => {
        const req = https.request(options, (res) => {
          let body = '';
          res.on('data', (chunk) => (body += chunk));
          res.on('end', () => {
            try {
              const parsed = JSON.parse(body);
              // Try common fields for generated text
              resolve(parsed.output || parsed.text || parsed.result || JSON.stringify(parsed));
            } catch (e) {
              resolve(body);
            }
          });
        });

        req.on('error', (err) => reject(err));
        req.write(payload);
        req.end();
      });
    };

    // Call Deepseek and stream result to chat window
    callDeepseek(prompt)
      .then((respText) => {
        if (chatWindow && !chatWindow.isDestroyed()) {
          chatWindow.webContents.send('cli-output', respText);
          chatWindow.webContents.send('cli-done', 0);
        }
      })
      .catch((err) => {
        if (chatWindow && !chatWindow.isDestroyed()) {
          chatWindow.webContents.send('cli-output', `\n❌ Deepseek 错误: ${err.message}\n回退到本地 Claude CLI（如果可用）。\n`);
        }
        // fallback to local CLI below
        spawnLocalClaude(prompt, filePath);
      });

    return;
  }

  // No Deepseek key — fallback to existing Claude CLI spawn
  spawnLocalClaude(prompt, filePath);
}

function spawnLocalClaude(prompt, filePath = null) {
  const args = ['-p', prompt];
  const cwd = filePath ? path.dirname(filePath) : (process.env.USERPROFILE || process.env.HOME || __dirname);

  currentCliProcess = spawn('claude', args, {
    shell: true,
    cwd: cwd,
    env: { ...process.env },
  });

  currentCliProcess.stdout.on('Data' in currentCliProcess.stdout ? 'data' : 'data', (data) => {
    const text = data.toString();
    if (chatWindow && !chatWindow.isDestroyed()) {
      chatWindow.webContents.send('cli-output', text);
    }
  });

  currentCliProcess.stderr.on('data', (data) => {
    const text = data.toString();
    if (chatWindow && !chatWindow.isDestroyed()) {
      chatWindow.webContents.send('cli-output', text);
    }
  });

  currentCliProcess.on('close', (code) => {
    if (chatWindow && !chatWindow.isDestroyed()) {
      chatWindow.webContents.send('cli-done', code);
    }
    currentCliProcess = null;
  });

  currentCliProcess.on('error', (err) => {
    if (chatWindow && !chatWindow.isDestroyed()) {
      chatWindow.webContents.send('\ncli-output', `\n❌ 错误: ${err.message}\n请确保 Claude Code CLI 已安装并在 PATH 中。\n`);
      chatWindow.webContents.send('cli-done', -1);
    }
    currentCliProcess = null;
  });
}

function killCliProcess() {
  if (currentCliProcess) {
    try {
      currentCliProcess.kill();
    } catch (e) { /* ignore */ }
    currentCliProcess = null;
  }
}

// ============ System Tray ============
function createTray() {
  const icon = nativeImage.createFromDataURL(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAAXNSR0IArs4c6QAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAEbSURBVFhH7ZY9bsJAEEbnB+UCFCm4ACUlHVdI4RINZ6CnopB8BSpOgUQHXhH5IfG2fgdZkY0tR8vuzCaatTeJL2bG+55gxOB/fDvsgiAIgiAIgiAIgvCfcsrz8pCmKavqQjCX+SI5n1ynMKpr+PD50rzd4rbbsbpd8d46T4AQCRBGLhbj+Q3fb3aKBliMZ2EM4O+MSXGApn2jyfqDUnuXZ9fXOkgBAAoxNSALe7n1MgnQKwBORhOAiiukmEO34BfLDdZHTb3eC4BidAA4hqFkXDLXQDwhOoDsMqgNRW3o/0Fj11uHGB1ABIiJpAeQ5UFapHko6oRmNA5obcOBAvSND5b1xqFUAJSCwnBsBfyWQ8LoAet5bAPl+tBPXZcA6nFrMNbxN40RAEEQBEEQBMG3+QH0oAn8z5KRRwAAAABJRU5ErkJggg=='
  );

  tray = new Tray(icon);
  tray.setToolTip('Claude Desktop Pet');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: '显示/隐藏宠物',
      click: () => {
        if (petWindow) {
          petWindow.isVisible() ? petWindow.hide() : petWindow.show();
        }
      },
    },
    {
      label: '打开对话',
      click: () => createChatWindow(),
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        app.isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => {
    if (petWindow) {
      petWindow.isVisible() ? petWindow.hide() : petWindow.show();
    }
  });
}

// ============ App Lifecycle ============
app.whenReady().then(() => {
  createPetWindow();
  createTray();
});

app.on('window-all-closed', () => {
  // Don't quit — keep running in tray
});

app.on('before-quit', () => {
  app.isQuitting = true;
  killCliProcess();
});

app.on('activate', () => {
  if (!petWindow) {
    createPetWindow();
  } else {
    petWindow.show();
  }
});
