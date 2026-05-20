// AI对话同步器 - 后台脚本

// 初始化存储
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({
    dialogues: [],
    syncHistory: [],
    pendingSyncs: [],
    autoSync: true
  });
  console.log('[同步器] 已初始化');
});

// 监听消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'DIALOGUE_DATA') {
    handleDialogueData(message.data)
      .then(sendResponse)
      .catch(e => sendResponse({ error: e.message }));
    return true;
  }
  
  if (message.type === 'GET_SYNC_STATUS') {
    getSyncStatus()
      .then(sendResponse)
      .catch(e => sendResponse({ error: e.message }));
    return true;
  }
});

// 处理对话数据
async function handleDialogueData(dialogue) {
  const data = await chrome.storage.local.get(['dialogues', 'syncHistory', 'pendingSyncs']);
  
  // 避免重复
  const exists = (data.dialogues || []).some(d => d.url === dialogue.url);
  if (exists) return { success: true, skipped: true };
  
  dialogue.syncedAt = new Date().toISOString();
  
  // 保存对话
  await chrome.storage.local.set({
    dialogues: [...(data.dialogues || []), dialogue].slice(-100)
  });
  
  // 更新历史
  const history = [{
    title: dialogue.title,
    source: dialogue.source,
    url: dialogue.url,
    syncedAt: dialogue.syncedAt,
    status: 'pending'
  }, ...(data.syncHistory || [])].slice(0, 50);
  
  await chrome.storage.local.set({ syncHistory: history });
  
  // 尝试同步
  try {
    const resp = await fetch('http://localhost:8765/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dialogue)
    });
    const result = await resp.json();
    
    // 更新状态
    const hist = (await chrome.storage.local.get(['syncHistory'])).syncHistory || [];
    const idx = hist.findIndex(h => h.url === dialogue.url);
    if (idx >= 0) {
      hist[idx].status = result.success ? 'synced' : 'failed';
      await chrome.storage.local.set({ syncHistory: hist });
    }
    
    return { success: true, title: dialogue.title, synced: result.success };
  } catch (e) {
    // 服务未运行，加入待同步队列
    const pending = [...(data.pendingSyncs || []), dialogue].slice(-100);
    await chrome.storage.local.set({ pendingSyncs: pending });
    return { success: true, pending: true, title: dialogue.title };
  }
}

// 获取状态
async function getSyncStatus() {
  const data = await chrome.storage.local.get(['dialogues', 'syncHistory', 'pendingSyncs']);
  return {
    totalDialogues: (data.dialogues || []).length,
    recentSyncs: (data.syncHistory || []).slice(0, 10)
  };
}
