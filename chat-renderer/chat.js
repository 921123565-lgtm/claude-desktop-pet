// ============ DOM Elements ============
const messagesEl = document.getElementById('messages');
const messagesContainer = document.getElementById('messages-container');
const inputEl = document.getElementById('input');
const btnSend = document.getElementById('btn-send');
const btnStop = document.getElementById('btn-stop');
const loadingEl = document.getElementById('loading');
const btnMinimize = document.getElementById('btn-minimize');
const btnClose = document.getElementById('btn-close');

// ============ State ============
let isStreaming = false;
let currentAssistantMsg = null;
let currentAssistantContent = '';
let messages = []; // Store chat history

// ============ Helpers ============
function scrollToBottom() {
  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

function addMessage(role, content) {
  const msgDiv = document.createElement('div');
  msgDiv.className = 'message ' + role;

  const contentDiv = document.createElement('div');
  contentDiv.className = 'message-content';
  contentDiv.textContent = content;

  msgDiv.appendChild(contentDiv);
  messagesEl.appendChild(msgDiv);

  // Store in history
  messages.push({ role: role, content: content });
  scrollToBottom();

  return msgDiv;
}

function setLoading(loading) {
  isStreaming = loading;
  loadingEl.style.display = loading ? 'flex' : 'none';
  btnSend.style.display = loading ? 'none' : 'flex';
  btnStop.style.display = loading ? 'flex' : 'none';
}

// ============ Streaming Output ============
function startAssistantMessage() {
  currentAssistantMsg = document.createElement('div');
  currentAssistantMsg.className = 'message assistant streaming';

  const contentDiv = document.createElement('div');
  contentDiv.className = 'message-content';

  currentAssistantMsg.appendChild(contentDiv);
  messagesEl.appendChild(currentAssistantMsg);
  currentAssistantContent = '';
  scrollToBottom();
}

function appendToAssistantMessage(text) {
  if (!currentAssistantMsg) {
    startAssistantMessage();
  }

  currentAssistantContent += text;
  var contentDiv = currentAssistantMsg.querySelector('.message-content');
  contentDiv.textContent = currentAssistantContent;
  scrollToBottom();
}

function finishAssistantMessage(exitCode) {
  if (currentAssistantMsg) {
    currentAssistantMsg.classList.remove('streaming');
    // Store in history
    messages.push({ role: 'assistant', content: currentAssistantContent });
    currentAssistantMsg = null;
    currentAssistantContent = '';
  }

  if (exitCode !== 0 && exitCode !== null && exitCode !== undefined) {
    addMessage('system', '进程退出，代码: ' + exitCode);
  }

  setLoading(false);
}

// ============ API Calls ============
let currentAbortController = null;

async function sendChatMessage(text) {
  addMessage('user', text);
  setLoading(true);
  startAssistantMessage();

  currentAbortController = new AbortController();

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: messages }),
      signal: currentAbortController.signal,
    });

    if (!res.ok) {
      const err = await res.json();
      appendToAssistantMessage('❌ 错误: ' + (err.error || res.statusText));
      finishAssistantMessage(-1);
      return;
    }

    // Read SSE stream
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const event = JSON.parse(line.slice(6));
            if (event.type === 'text') {
              appendToAssistantMessage(event.content);
            } else if (event.type === 'done') {
              finishAssistantMessage(event.code);
              return;
            } else if (event.type === 'error') {
              appendToAssistantMessage('\n❌ 错误: ' + event.message);
              finishAssistantMessage(-1);
              return;
            }
          } catch (e) {
            // Skip malformed events
          }
        }
      }
    }
  } catch (err) {
    if (err.name === 'AbortError') {
      finishAssistantMessage(null);
    } else {
      appendToAssistantMessage('\n❌ 网络错误: ' + err.message);
      finishAssistantMessage(-1);
    }
  }
}

async function killStream() {
  if (currentAbortController) {
    currentAbortController.abort();
    currentAbortController = null;
  }
  try {
    await fetch('/api/kill', { method: 'POST' });
  } catch (e) {}
  finishAssistantMessage(null);
}

// ============ Send Message ============
function sendMessage() {
  var text = inputEl.value.trim();
  if (!text || isStreaming) return;

  inputEl.value = '';
  inputEl.style.height = 'auto';
  sendChatMessage(text);
}

// ============ Event Listeners ============

btnSend.addEventListener('click', sendMessage);

btnStop.addEventListener('click', killStream);

inputEl.addEventListener('keydown', function(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

// Auto-resize textarea
inputEl.addEventListener('input', function() {
  inputEl.style.height = 'auto';
  inputEl.style.height = Math.min(inputEl.scrollHeight, 120) + 'px';
});

// Window controls
btnMinimize.addEventListener('click', function() {
  // Browser popups can't be minimized programmatically
  // Just blur/focus away
  window.blur();
});

btnClose.addEventListener('click', function() {
  window.close();
});

// Listen for messages from pet window (file drop context)
window.addEventListener('message', function(event) {
  if (event.data && event.data.type === 'file-drop-context') {
    addMessage('system', event.data.message);
  }
  if (event.data && event.data.type === 'sse-data') {
    // Handle forwarded SSE events from pet window
    var lines = event.data.data.split('\n');
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (line.startsWith('data: ')) {
        try {
          var evt = JSON.parse(line.slice(6));
          if (evt.type === 'text') {
            appendToAssistantMessage(evt.content);
          } else if (evt.type === 'done') {
            finishAssistantMessage(evt.code);
          }
        } catch(e) {}
      }
    }
  }
});

// Focus input on load
inputEl.focus();

// Close on Escape
document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') {
    window.close();
  }
});
