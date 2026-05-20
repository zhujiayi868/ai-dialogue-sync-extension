// Popup脚本 - AI对话同步器
(function() {
  
  // DOM元素
  var elCollected = document.getElementById('collected');
  var elSynced = document.getElementById('synced');
  var elPending = document.getElementById('pending');
  var elMsg = document.getElementById('msg');
  var btnSync = document.getElementById('btnSync');
  var btnOpen = document.getElementById('btnOpen');

  // 显示消息
  function showMsg(text, type) {
    elMsg.textContent = text;
    elMsg.className = 'msg ' + (type || '');
  }

  // 加载统计数据
  function loadStats() {
    chrome.storage.local.get(['dialogues', 'syncHistory', 'pendingSyncs'], function(data) {
      var dialogues = data.dialogues || [];
      var history = data.syncHistory || [];
      var pending = data.pendingSyncs || [];
      
      elCollected.textContent = dialogues.length;
      elSynced.textContent = history.filter(function(h) { return h.status === 'synced'; }).length;
      elPending.textContent = pending.length;
      
      if (pending.length > 0) {
        showMsg(pending.length + '条待同步（需启动Python服务）', 'warning');
      } else {
        showMsg('就绪', 'success');
      }
    });
  }

  // 同步按钮点击
  btnSync.addEventListener('click', function() {
    var originalText = btnSync.textContent;
    btnSync.textContent = '同步中...';
    btnSync.disabled = true;
    showMsg('正在同步...', '');

    // 获取当前标签页
    chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
      if (!tabs || tabs.length === 0) {
        showMsg('无法获取当前页面', 'error');
        btnSync.textContent = originalText;
        btnSync.disabled = false;
        return;
      }

      var tab = tabs[0];
      var url = tab.url || '';

      // 检查URL
      if (url.indexOf('deepseek.com') === -1 && url.indexOf('doubao.com') === -1) {
        showMsg('请在DeepSeek或豆包页面使用', 'error');
        btnSync.textContent = originalText;
        btnSync.disabled = false;
        return;
      }

      // 发送消息到content script
      chrome.tabs.sendMessage(tab.id, { type: 'MANUAL_SYNC_REQUEST' }, function(response) {
        // 检查是否有错误
        if (chrome.runtime.lastError) {
          showMsg('请刷新对话页面后再试', 'error');
          console.error('错误:', chrome.runtime.lastError);
          btnSync.textContent = originalText;
          btnSync.disabled = false;
          return;
        }

        if (response && response.success) {
          showMsg('已同步: ' + response.title, 'success');
          loadStats();
        } else {
          showMsg(response ? response.error : '同步失败', 'error');
        }
        
        btnSync.textContent = originalText;
        btnSync.disabled = false;
      });
    });
  });

  // 打开Obsidian按钮
  btnOpen.addEventListener('click', function() {
    chrome.tabs.create({ url: 'file:///D:/Obsidian Vault/AI对话知识库/' });
  });

  // 启动
  loadStats();
})();
