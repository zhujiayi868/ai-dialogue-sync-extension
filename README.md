# AI对话同步器 - 浏览器扩展

自动同步DeepSeek和豆包网页对话到Obsidian知识库

## 安装步骤

### 1. 启动本地服务

```bash
# 运行同步服务
python sync_server.py
```

服务将在 `http://localhost:8765` 启动

### 2. 加载扩展到Chrome/Edge

1. 打开 Chrome/Edge，进入 `chrome://extensions/` 或 `edge://extensions/`
2. 开启 **开发者模式**
3. 点击 **加载已解压的扩展程序**
4. 选择 `dialogue-sync-extension` 文件夹

### 3. 使用扩展

- **自动同步**: 打开DeepSeek或豆包对话页面，自动检测并同步
- **手动同步**: 点击扩展图标，点击"同步当前"
- **查看历史**: 点击扩展图标查看最近同步记录

## 目录结构

```
dialogue-sync-extension/
├── manifest.json      # 扩展配置
├── background.js      # 后台脚本
├── content.js         # 页面内容提取
├── popup.html/js      # 弹窗界面
├── sync_server.py     # 本地同步服务 ⭐
└── icons/            # 图标
```

## 工作流程

```
网页对话 → content.js提取 → background.js → localhost:8765 → sync_server.py → Obsidian
```

## 依赖

- Python 3.x (用于运行 sync_server.py)
- Chrome/Edge 浏览器

## 注意事项

1. **先启动服务再使用扩展**，否则数据会保存到待同步队列
2. 需要保持 sync_server.py 运行
3. Obsidian 路径: `D:\Obsidian Vault\AI对话知识库\01_对话摘要库\`

## 故障排除

**扩展无法连接服务**:
- 确认已运行 `python sync_server.py`
- 确认端口 8765 未被占用

**未检测到对话**:
- 确保在DeepSeek或豆包的对话页面
- 尝试刷新页面
- 点击手动同步按钮
