// 聊天模擬器
// 分享連結格式：?data=<encodeURIComponent(JSON)>，JSON = { groupName, characters:[{name,color}], messages:[{speaker,text,delay}] }

document.addEventListener('DOMContentLoaded', () => {
  const $ = (id) => document.getElementById(id);

  // ---------- 元素 ----------
  const groupNameInput = $('group-name');
  const chatTitle = $('chat-title');
  const chatMessages = $('chat-messages');
  const playSpeedSelect = $('play-speed');

  const editModeBtn = $('edit-mode-btn');
  const previewModeBtn = $('preview-mode-btn');
  const editModePanel = $('edit-mode-panel');
  const previewModePanel = $('preview-mode-panel');

  const charactersContainer = $('characters-container');
  const speakerSelect = $('speaker-select');
  const messageInput = $('message-input');
  const delayInput = $('delay-input');
  const addMessageBtn = $('add-message-btn');
  const messagesList = $('messages-list');
  const importFile = $('import-file');

  const playBtn = $('play-btn');
  const pauseBtn = $('pause-btn');
  const shareLink = $('share-link');
  const shareModal = $('share-modal');
  const modalShareLink = $('modal-share-link');
  const toast = $('toast');

  // ---------- 狀態 ----------
  const DEFAULT_CHARACTERS = [
    { name: '我', color: '#2BB673' },
    { name: '角色2', color: '#FF7A59' },
    { name: '角色3', color: '#4C8DF6' },
  ];
  const PALETTE = ['#2BB673', '#FF7A59', '#4C8DF6', '#A66CFF', '#F5A524', '#E5484D', '#12A594', '#D6409F'];

  let characters = DEFAULT_CHARACTERS.map((c) => ({ ...c }));
  let messages = [];
  let editingIndex = -1; // 正在編輯的訊息（-1＝新增）

  let isPlaying = false;
  let currentIndex = 0;
  let playTimer = null;
  let playSpeed = 1;

  // ---------- 初始化 ----------
  const dataParam = new URLSearchParams(location.search).get('data');
  if (dataParam) {
    try {
      loadChatData(JSON.parse(dataParam));
      switchToPreviewMode();
      // 手機版聊天區在下方，開分享連結時直接捲過去
      if (matchMedia('(max-width: 760px)').matches) document.querySelector('.chat-area').scrollIntoView();
      setTimeout(playMessages, 800);
    } catch (err) {
      console.error('解析分享連結失敗：', err);
      showToast('分享連結的資料無法讀取，已改用預設內容');
      renderAll();
    }
  } else {
    renderAll();
  }

  // ---------- 事件 ----------
  groupNameInput.addEventListener('input', () => {
    chatTitle.textContent = groupNameInput.value || '聊天群組';
  });

  playSpeedSelect.addEventListener('change', () => {
    playSpeed = parseFloat(playSpeedSelect.value) || 1;
    if (isPlaying) {
      clearTimeout(playTimer);
      scheduleNext();
    }
  });

  editModeBtn.addEventListener('click', switchToEditMode);
  previewModeBtn.addEventListener('click', switchToPreviewMode);
  $('back-to-edit-btn').addEventListener('click', switchToEditMode);

  $('add-character-btn').addEventListener('click', addCharacter);

  // 角色名稱／顏色／刪除（事件委派）
  charactersContainer.addEventListener('input', (e) => {
    const box = e.target.closest('.character-box');
    if (!box) return;
    const i = Number(box.dataset.index);
    if (e.target.classList.contains('name-input')) characters[i].name = e.target.value;
    if (e.target.classList.contains('color-input')) characters[i].color = e.target.value;
    updateAvatar(box.querySelector('.avatar'), characters[i]);
    renderSpeakerSelect();
    renderMessagesList();
    renderMessages();
  });
  charactersContainer.addEventListener('click', (e) => {
    const btn = e.target.closest('.remove-character-btn');
    if (!btn) return;
    removeCharacter(Number(btn.closest('.character-box').dataset.index));
  });

  addMessageBtn.addEventListener('click', submitMessage);
  $('cancel-edit-btn').addEventListener('click', cancelEdit);
  messageInput.addEventListener('keydown', (e) => {
    // Ctrl/⌘ + Enter 送出
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      submitMessage();
    }
  });

  // 對話列表：編輯／上移／下移／刪除
  messagesList.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const i = Number(btn.closest('.message-item').dataset.index);
    const action = btn.dataset.action;
    if (action === 'edit') startEdit(i);
    if (action === 'up' && i > 0) swapMessages(i, i - 1);
    if (action === 'down' && i < messages.length - 1) swapMessages(i, i + 1);
    if (action === 'delete') {
      messages.splice(i, 1);
      if (editingIndex === i) cancelEdit();
      else if (editingIndex > i) editingIndex--;
      renderMessagesList();
      renderMessages();
    }
  });

  $('reset-btn').addEventListener('click', () => {
    if (!messages.length) return;
    if (confirm('確定要清空所有對話嗎？')) {
      messages = [];
      cancelEdit();
      renderMessagesList();
      renderMessages();
    }
  });

  $('export-btn').addEventListener('click', exportChat);
  $('import-btn').addEventListener('click', () => importFile.click());
  importFile.addEventListener('change', () => {
    const file = importFile.files[0];
    if (file) importChat(file);
    importFile.value = '';
  });

  $('generate-link-btn').addEventListener('click', () => {
    if (!messages.length) {
      showToast('目前沒有對話可以分享');
      return;
    }
    modalShareLink.value = generateShareLink();
    shareModal.classList.add('open');
  });

  playBtn.addEventListener('click', playMessages);
  pauseBtn.addEventListener('click', pauseMessages);
  $('restart-btn').addEventListener('click', restartMessages);

  $('copy-link-btn').addEventListener('click', () => copyToClipboard(shareLink.value));
  $('modal-copy-btn').addEventListener('click', () => copyToClipboard(modalShareLink.value));

  $('close-modal').addEventListener('click', closeShareModal);
  shareModal.addEventListener('click', (e) => {
    if (e.target === shareModal) closeShareModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeShareModal();
  });

  // ---------- 資料 ----------
  function getChatData() {
    return { groupName: groupNameInput.value, characters, messages };
  }

  function loadChatData(data) {
    if (!data || !Array.isArray(data.characters) || !Array.isArray(data.messages)) {
      throw new Error('資料格式不正確');
    }
    characters = data.characters
      .filter((c) => c && typeof c.name === 'string')
      .map((c) => ({ name: c.name, color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#888888' }));
    if (!characters.length) characters = DEFAULT_CHARACTERS.map((c) => ({ ...c }));
    messages = data.messages
      .filter((m) => m && typeof m.text === 'string')
      .map((m) => ({
        speaker: Math.min(Math.max(parseInt(m.speaker, 10) || 0, 0), characters.length - 1),
        text: m.text,
        delay: clampDelay(m.delay),
      }));
    groupNameInput.value = typeof data.groupName === 'string' ? data.groupName : '聊天群組';
    chatTitle.textContent = groupNameInput.value || '聊天群組';
    cancelEdit();
    renderAll();
  }

  function clampDelay(v) {
    const n = parseFloat(v);
    if (!isFinite(n)) return 1.5;
    return Math.min(Math.max(n, 0.1), 10);
  }

  // ---------- 角色 ----------
  function addCharacter() {
    characters.push({
      name: `角色${characters.length + 1}`,
      color: PALETTE[characters.length % PALETTE.length],
    });
    renderCharacters();
    renderSpeakerSelect();
  }

  function removeCharacter(i) {
    if (characters.length <= 1) {
      showToast('至少要保留一個角色');
      return;
    }
    const used = messages.filter((m) => m.speaker === i).length;
    if (used && !confirm(`「${characters[i].name}」有 ${used} 則訊息，刪除角色會一併刪除這些訊息。確定嗎？`)) return;
    characters.splice(i, 1);
    messages = messages
      .filter((m) => m.speaker !== i)
      .map((m) => ({ ...m, speaker: m.speaker > i ? m.speaker - 1 : m.speaker }));
    cancelEdit();
    renderAll();
  }

  // ---------- 訊息 ----------
  function submitMessage() {
    const text = messageInput.value.trim();
    if (!text) {
      showToast('請輸入訊息內容');
      messageInput.focus();
      return;
    }
    const msg = {
      speaker: parseInt(speakerSelect.value, 10) || 0,
      text,
      delay: clampDelay(delayInput.value),
    };
    if (editingIndex >= 0) {
      messages[editingIndex] = msg;
      cancelEdit();
    } else {
      messages.push(msg);
      messageInput.value = '';
    }
    messageInput.focus();
    renderMessagesList();
    renderMessages();
    messagesList.scrollTop = messagesList.scrollHeight;
  }

  function startEdit(i) {
    const m = messages[i];
    editingIndex = i;
    speakerSelect.value = String(m.speaker);
    messageInput.value = m.text;
    delayInput.value = m.delay;
    addMessageBtn.textContent = '儲存修改';
    $('cancel-edit-btn').hidden = false;
    renderMessagesList();
    messageInput.focus();
  }

  function cancelEdit() {
    editingIndex = -1;
    messageInput.value = '';
    addMessageBtn.textContent = '新增訊息';
    $('cancel-edit-btn').hidden = true;
    renderMessagesList();
  }

  function swapMessages(a, b) {
    [messages[a], messages[b]] = [messages[b], messages[a]];
    if (editingIndex === a) editingIndex = b;
    else if (editingIndex === b) editingIndex = a;
    renderMessagesList();
    renderMessages();
  }

  // ---------- 畫面 ----------
  function renderAll() {
    renderCharacters();
    renderSpeakerSelect();
    renderMessagesList();
    renderMessages();
  }

  function initial(name) {
    return (name.trim() || '?').charAt(0);
  }

  function updateAvatar(el, c) {
    el.style.backgroundColor = c.color;
    el.textContent = initial(c.name);
  }

  function renderCharacters() {
    charactersContainer.innerHTML = '';
    characters.forEach((c, i) => {
      const box = document.createElement('div');
      box.className = 'character-box';
      box.dataset.index = i;
      box.innerHTML = `
        <div class="avatar"></div>
        <input type="text" class="name-input" aria-label="角色名稱">
        <input type="color" class="color-input" aria-label="角色顏色">
        <button type="button" class="icon-btn remove-character-btn" aria-label="刪除角色" title="刪除角色">✕</button>`;
      box.querySelector('.name-input').value = c.name;
      box.querySelector('.color-input').value = c.color;
      updateAvatar(box.querySelector('.avatar'), c);
      charactersContainer.appendChild(box);
    });
  }

  function renderSpeakerSelect() {
    const prev = speakerSelect.value;
    speakerSelect.innerHTML = '';
    characters.forEach((c, i) => {
      const opt = document.createElement('option');
      opt.value = i;
      opt.textContent = c.name || `角色${i + 1}`;
      speakerSelect.appendChild(opt);
    });
    if (prev && Number(prev) < characters.length) speakerSelect.value = prev;
  }

  function renderMessagesList() {
    messagesList.innerHTML = '';
    if (!messages.length) {
      messagesList.innerHTML = '<p class="empty-hint">還沒有訊息，從上面新增第一則吧。</p>';
      return;
    }
    messages.forEach((m, i) => {
      const c = characters[m.speaker];
      const item = document.createElement('div');
      item.className = 'message-item' + (i === editingIndex ? ' editing' : '');
      item.dataset.index = i;
      item.innerHTML = `
        <span class="message-dot"></span>
        <div class="message-content">
          <span class="message-speaker"></span>
          <span class="message-preview"></span>
        </div>
        <span class="message-delay">${m.delay}s</span>
        <div class="message-actions">
          <button type="button" class="icon-btn" data-action="up" aria-label="上移" title="上移" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="icon-btn" data-action="down" aria-label="下移" title="下移" ${i === messages.length - 1 ? 'disabled' : ''}>↓</button>
          <button type="button" class="icon-btn" data-action="edit" aria-label="編輯" title="編輯">✎</button>
          <button type="button" class="icon-btn danger" data-action="delete" aria-label="刪除" title="刪除">✕</button>
        </div>`;
      item.querySelector('.message-dot').style.backgroundColor = c.color;
      item.querySelector('.message-speaker').textContent = c.name;
      item.querySelector('.message-preview').textContent = m.text;
      messagesList.appendChild(item);
    });
  }

  function createBubble(m, index) {
    const c = characters[m.speaker];
    const el = document.createElement('div');
    el.className = 'message' + (m.speaker === 0 ? ' self' : '');
    el.innerHTML = `
      <div class="message-avatar"></div>
      <div class="message-body">
        <div class="message-sender"></div>
        <div class="message-row">
          <div class="message-text"></div>
          <div class="message-time"></div>
        </div>
      </div>`;
    updateAvatar(el.querySelector('.message-avatar'), c);
    el.querySelector('.message-sender').textContent = c.name;
    el.querySelector('.message-text').textContent = m.text;
    el.querySelector('.message-time').textContent = fakeTime(index);
    return el;
  }

  // 依訊息順序產生遞增的時間，看起來像真的聊天紀錄
  function fakeTime(index) {
    let secs = 0;
    for (let i = 0; i <= index && i < messages.length; i++) secs += messages[i].delay * 20;
    const t = 21 * 60 + Math.floor(secs / 60);
    const h = Math.floor(t / 60) % 24;
    const min = t % 60;
    const period = h < 12 ? '上午' : '下午';
    return `${period} ${((h + 11) % 12) + 1}:${String(min).padStart(2, '0')}`;
  }

  // 編輯模式：直接顯示全部訊息
  function renderMessages() {
    if (isPreview()) return;
    chatMessages.innerHTML = '';
    if (!messages.length) {
      chatMessages.innerHTML = '<p class="chat-empty">新增的訊息會出現在這裡</p>';
      return;
    }
    messages.forEach((m, i) => {
      const el = createBubble(m, i);
      el.classList.add('visible');
      chatMessages.appendChild(el);
    });
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  // ---------- 模式 ----------
  function isPreview() {
    return previewModePanel.style.display !== 'none';
  }

  function switchToEditMode() {
    pauseMessages();
    editModeBtn.classList.add('active-mode');
    previewModeBtn.classList.remove('active-mode');
    editModeBtn.setAttribute('aria-pressed', 'true');
    previewModeBtn.setAttribute('aria-pressed', 'false');
    editModePanel.style.display = '';
    previewModePanel.style.display = 'none';
    renderMessages();
  }

  function switchToPreviewMode() {
    editModeBtn.classList.remove('active-mode');
    previewModeBtn.classList.add('active-mode');
    editModeBtn.setAttribute('aria-pressed', 'false');
    previewModeBtn.setAttribute('aria-pressed', 'true');
    editModePanel.style.display = 'none';
    previewModePanel.style.display = '';
    shareLink.value = generateShareLink();
    restartMessages();
  }

  // ---------- 播放 ----------
  function playMessages() {
    if (isPlaying) return;
    if (!isPreview()) switchToPreviewMode();
    if (currentIndex >= messages.length) restartMessages();
    if (!messages.length) return;
    isPlaying = true;
    updatePlayButtons();
    scheduleNext();
  }

  function scheduleNext() {
    if (currentIndex >= messages.length) {
      isPlaying = false;
      updatePlayButtons();
      return;
    }
    const delay = (messages[currentIndex].delay * 1000) / playSpeed;
    playTimer = setTimeout(() => {
      showNextMessage();
      scheduleNext();
    }, delay);
  }

  function showNextMessage() {
    removeTyping();
    const el = createBubble(messages[currentIndex], currentIndex);
    chatMessages.appendChild(el);
    requestAnimationFrame(() => el.classList.add('visible'));
    currentIndex++;
    if (currentIndex < messages.length) showTyping(messages[currentIndex].speaker);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  // 下一位說話者「輸入中…」
  function showTyping(speaker) {
    const c = characters[speaker];
    const el = document.createElement('div');
    el.className = 'message typing visible' + (speaker === 0 ? ' self' : '');
    el.innerHTML = '<div class="message-avatar"></div><div class="message-body"><div class="message-text"><span></span><span></span><span></span></div></div>';
    updateAvatar(el.querySelector('.message-avatar'), c);
    chatMessages.appendChild(el);
  }

  function removeTyping() {
    chatMessages.querySelectorAll('.typing').forEach((el) => el.remove());
  }

  function pauseMessages() {
    clearTimeout(playTimer);
    playTimer = null;
    isPlaying = false;
    updatePlayButtons();
  }

  function restartMessages() {
    pauseMessages();
    currentIndex = 0;
    chatMessages.innerHTML = '';
    if (messages.length) showTyping(messages[0].speaker);
    else chatMessages.innerHTML = '<p class="chat-empty">還沒有對話可以播放</p>';
  }

  function updatePlayButtons() {
    playBtn.disabled = isPlaying || !messages.length;
    pauseBtn.disabled = !isPlaying;
    playBtn.textContent = currentIndex > 0 && currentIndex < messages.length ? '繼續' : '播放';
  }

  // ---------- 匯入／匯出／分享 ----------
  function exportChat() {
    if (!messages.length) {
      showToast('目前沒有對話可以匯出');
      return;
    }
    const blob = new Blob([JSON.stringify(getChatData(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(groupNameInput.value || '聊天對話').replace(/[\\/:*?"<>|]/g, '_')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function importChat(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        pauseMessages();
        loadChatData(JSON.parse(reader.result));
        if (isPreview()) restartMessages();
        showToast(`已匯入 ${messages.length} 則訊息`);
      } catch (err) {
        console.error(err);
        showToast('這個檔案不是有效的對話檔');
      }
    };
    reader.readAsText(file);
  }

  function generateShareLink() {
    const url = `${location.href.split(/[?#]/)[0]}?data=${encodeURIComponent(JSON.stringify(getChatData()))}`;
    $('link-length-warning').hidden = url.length <= 2000;
    $('modal-link-length-warning').hidden = url.length <= 2000;
    return url;
  }

  function closeShareModal() {
    shareModal.classList.remove('open');
  }

  async function copyToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    showToast('連結已複製');
  }

  let toastTimer = null;
  function showToast(text) {
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2200);
  }
});
