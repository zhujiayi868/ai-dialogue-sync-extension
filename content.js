// 内容脚本 - 监听页面并提取对话内容

(function() {
  'use strict';

  console.log('[对话同步器] 内容脚本已加载');

  const hostname = window.location.hostname || '';
  const isDeepSeek = hostname.includes('deepseek');
  const isDoubao = hostname.includes('doubao');
  let lastProcessedCount = 0;

  if (!isDeepSeek && !isDoubao) {
    console.log('[对话同步器] 非目标页面，跳过');
    return;
  }

  // 等待页面加载
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  function init() {
    console.log('[对话同步器] 初始化，平台:', isDeepSeek ? 'DeepSeek' : '豆包');

    setTimeout(() => {
      scanAndExtract();
      setupObserver();
    }, 3000);
  }

  function setupObserver() {
    try {
      const observer = new MutationObserver((mutations) => {
        const hasNewContent = mutations.some(m => m.addedNodes && m.addedNodes.length > 0);
        if (hasNewContent) {
          debouncedScan();
        }
      });

      const target = document.body || document.documentElement;
      if (target) {
        observer.observe(target, {
          childList: true,
          subtree: true
        });
      }
    } catch (e) {
      console.error('[对话同步器] Observer设置失败:', e);
    }
  }

  // 防抖扫描
  let debounceTimer = null;
  function debouncedScan() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      scanAndExtract();
    }, 2000);
  }

  function scanAndExtract() {
    try {
      const dialogue = extractDialogue();
      if (dialogue && dialogue.messages.length > lastProcessedCount) {
        lastProcessedCount = dialogue.messages.length;
        console.log('[对话同步器] 发现对话:', dialogue.title, '消息数:', dialogue.messages.length);

        chrome.runtime.sendMessage({
          type: 'DIALOGUE_DATA',
          data: dialogue
        }, (response) => {
          if (chrome.runtime.lastError) {
            console.error('[对话同步器] 发送失败:', chrome.runtime.lastError);
            return;
          }
          console.log('[对话同步器] 发送成功:', response);
        });
      }
    } catch (e) {
      console.error('[对话同步器] 扫描失败:', e);
    }
  }

  // 监听手动同步请求
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log('[对话同步器] 收到消息:', message.type);

    if (message.type === 'MANUAL_SYNC_REQUEST') {
      try {
        const dialogue = extractDialogue();
        if (dialogue && dialogue.messages.length > 0) {
          // 发送并立即响应
          chrome.runtime.sendMessage({
            type: 'DIALOGUE_DATA',
            data: dialogue
          });

          sendResponse({
            success: true,
            title: dialogue.title,
            messagesCount: dialogue.messages.length
          });
        } else {
          sendResponse({ success: false, error: '未找到对话内容' });
        }
      } catch (e) {
        sendResponse({ success: false, error: e.message });
      }
    }

    return true; // 支持异步响应
  });

  function extractDialogue() {
    if (isDeepSeek) {
      return extractDeepSeekDialogue();
    } else if (isDoubao) {
      return extractDoubaoDialogue();
    }
    return null;
  }

  function extractDeepSeekDialogue() {
    const messages = [];
    const url = window.location.href;

    try {
      // DeepSeek分享页面
      if (url.includes('/share/')) {
        // 尝试多种选择器
        const selectors = [
          '.conversation-item',
          '[class*="message"]',
          '.ds-chat-message',
          '.chat-message'
        ];

        let foundMessages = false;
        for (const selector of selectors) {
          const elements = document.querySelectorAll(selector);
          if (elements.length > 0) {
            foundMessages = true;
            elements.forEach(el => {
              const text = el.innerText || el.textContent;
              if (text && text.length > 10) {
                // 判断用户还是AI（DeepSeek的类名）
                const isUser = el.classList.contains('user-message') ||
                               el.querySelector('[class*="user"]') !== null;
                const isAssistant = el.classList.contains('assistant-message') ||
                                    el.querySelector('[class*="assistant"], [class*="bot"]') !== null;

                if (isUser || isAssistant) {
                  messages.push({
                    role: isUser ? 'user' : 'assistant',
                    content: cleanText(text)
                  });
                }
              }
            });
            break;
          }
        }

        // 如果没找到，尝试通用的子元素方式
        if (!foundMessages) {
          document.querySelectorAll('*').forEach(el => {
            if (el.children.length === 0 && el.innerText && el.innerText.length > 50) {
              // 简单启发式判断
              const text = el.innerText;
              if (isQuestion(text)) {
                messages.push({ role: 'user', content: cleanText(text) });
              } else {
                messages.push({ role: 'assistant', content: cleanText(text) });
              }
            }
          });
        }
      } else {
        // 正常对话页面 - 更宽松的检测
        const allTextNodes = document.querySelectorAll('div, p, span, article, section');
        allTextNodes.forEach(el => {
          const text = el.innerText || el.textContent;
          if (text && text.length > 30 && text.length < 5000) {
            // 简单的角色判断
            const role = isQuestion(text) ? 'user' : 'assistant';
            messages.push({ role, content: cleanText(text) });
          }
        });
      }

      // 提取标题
      let title = 'DeepSeek对话';
      const h1 = document.querySelector('h1');
      const titleEl = document.querySelector('title');
      if (h1) title = cleanText(h1.innerText).substring(0, 50);
      else if (titleEl) title = cleanText(titleEl.innerText).substring(0, 50);

      // 从第一条用户消息提取标题
      const firstUser = messages.find(m => m.role === 'user');
      if (firstUser && title === 'DeepSeek对话') {
        title = firstUser.content.substring(0, 30) + (firstUser.content.length > 30 ? '...' : '');
      }

      return {
        source: 'deepseek',
        title: title,
        url: url,
        date: new Date().toISOString().split('T')[0],
        messages: messages
      };
    } catch (e) {
      console.error('[对话同步器] DeepSeek提取错误:', e);
      return null;
    }
  }

  function extractDoubaoDialogue() {
    const messages = [];
    const url = window.location.href;

    try {
      // 尝试多种选择器
      const selectors = [
        '[class*="message"]',
        '[class*="chat-item"]',
        '.conversation-item',
        '.message-item'
      ];

      for (const selector of selectors) {
        const elements = document.querySelectorAll(selector);
        if (elements.length > 0) {
          elements.forEach(el => {
            const text = el.innerText || el.textContent;
            if (text && text.length > 10) {
              const className = el.className || '';
              const isUser = className.includes('user') || className.includes('mine');
              const isAssistant = className.includes('bot') || className.includes('assistant');

              if (isUser || isAssistant) {
                messages.push({
                  role: isUser ? 'user' : 'assistant',
                  content: cleanText(text)
                });
              }
            }
          });
          break;
        }
      }

      // 如果没找到，使用通用方法
      if (messages.length === 0) {
        const allBlocks = document.querySelectorAll('div, p, article');
        allBlocks.forEach(el => {
          const text = el.innerText;
          if (text && text.length > 30 && text.length < 5000) {
            messages.push({
              role: isQuestion(text) ? 'user' : 'assistant',
              content: cleanText(text)
            });
          }
        });
      }

      // 提取标题
      let title = '豆包对话';
      const h1 = document.querySelector('h1, h2, h3');
      if (h1) title = cleanText(h1.innerText).substring(0, 50);

      // 从URL提取thread ID
      const threadMatch = url.match(/\/thread\/(\w+)/);
      if (title === '豆包对话' && threadMatch) {
        title = `豆包对话_${threadMatch[1].substring(0, 8)}`;
      }

      return {
        source: 'doubao',
        title: title,
        url: url,
        date: new Date().toISOString().split('T')[0],
        messages: messages
      };
    } catch (e) {
      console.error('[对话同步器] 豆包提取错误:', e);
      return null;
    }
  }

  function cleanText(text) {
    if (!text) return '';
    return text
      .replace(/\s+/g, ' ')
      .replace(/\n+/g, '\n')
      .trim();
  }

  function isQuestion(text) {
    text = text.trim();
    return text.includes('?') || text.includes('？') ||
           /^(如何|怎么|怎样|请问|帮我|请教|能否|能不能)/.test(text);
  }

})();
