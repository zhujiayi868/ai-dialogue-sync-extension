# -*- coding: utf-8 -*-
"""
AI对话同步器 - 本地HTTP服务
接收浏览器扩展的数据，写入Obsidian知识库

使用方法：
1. 运行此脚本
2. 在Chrome扩展中使用此服务作为后端
3. 浏览器扩展会将对话数据POST到 http://localhost:8765/sync
"""

import json
import os
import re
from datetime import datetime
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import parse_qs
import threading

# 配置
PORT = 8765
OBSIDIAN_DIR = "D:/Obsidian Vault/AI对话知识库/01_对话摘要库/"
DIALOGUE_RAW_DIR = "D:/OneDrive/桌面/对话记录/"
SYNCD_LOG = "D:/Obsidian Vault/AI对话知识库/99_系统配置/sync_log.json"

class SyncHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        """自定义日志格式"""
        print(f"[{datetime.now().strftime('%H:%M:%S')}] {args[0]}")

    def do_GET(self):
        """处理GET请求"""
        if self.path == '/status':
            self.send_json_response(self.get_status())
        elif self.path == '/health':
            self.send_json_response({'status': 'ok', 'time': datetime.now().isoformat()})
        else:
            self.send_error(404, 'Not Found')

    def do_POST(self):
        """处理POST请求"""
        if self.path == '/sync':
            self.handle_sync()
        elif self.path == '/batch-sync':
            self.handle_batch_sync()
        else:
            self.send_error(404, 'Not Found')

    def handle_sync(self):
        """处理单条对话同步"""
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(content_length).decode('utf-8')
            dialogue = json.loads(body)

            result = save_dialogue(dialogue)
            self.send_json_response(result)
        except Exception as e:
            self.send_json_response({'success': False, 'error': str(e)}, status=500)

    def handle_batch_sync(self):
        """批量处理对话"""
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(content_length).decode('utf-8')
            dialogues = json.loads(body)

            results = []
            for dialogue in dialogues:
                results.append(save_dialogue(dialogue))

            success_count = sum(1 for r in results if r.get('success'))
            self.send_json_response({
                'success': True,
                'total': len(dialogues),
                'saved': success_count,
                'results': results
            })
        except Exception as e:
            self.send_json_response({'success': False, 'error': str(e)}, status=500)

    def send_json_response(self, data, status=200):
        """发送JSON响应"""
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(json.dumps(data, ensure_ascii=False).encode('utf-8'))

    def get_status(self):
        """获取同步状态"""
        stats = {'total': 0, 'by_source': {'deepseek': 0, 'doubao': 0}, 'recent': []}

        # 统计已有文件
        if os.path.exists(OBSIDIAN_DIR):
            for f in os.listdir(OBSIDIAN_DIR):
                if f.endswith('.md'):
                    stats['total'] += 1
                    if 'deepseek' in f.lower():
                        stats['by_source']['deepseek'] += 1
                    elif 'doubao' in f.lower():
                        stats['by_source']['doubao'] += 1

        # 读取同步日志
        if os.path.exists(SYNCD_LOG):
            with open(SYNCD_LOG, 'r', encoding='utf-8') as f:
                log = json.load(f)
                stats['recent'] = log.get('recent', [])[:10]

        return stats


def save_dialogue(dialogue):
    """保存对话到Obsidian"""
    try:
        source = dialogue.get('source', 'unknown')
        title = dialogue.get('title', '无标题对话')
        date = dialogue.get('date', datetime.now().strftime('%Y-%m-%d'))
        messages = dialogue.get('messages', [])

        # 生成安全文件名
        safe_title = re.sub(r'[<>:"/\\|?*]', '', title)[:50]
        md_filename = f"{date}_{safe_title}.md"
        json_filename = f"{date}_{safe_title}.json"
        md_path = os.path.join(OBSIDIAN_DIR, md_filename)
        json_path = os.path.join(DIALOGUE_RAW_DIR, source, json_filename)

        # 检查是否已存在
        if os.path.exists(md_path):
            return {'success': False, 'reason': '已存在', 'path': md_path}

        # 保存原始JSON
        os.makedirs(os.path.dirname(json_path), exist_ok=True)
        with open(json_path, 'w', encoding='utf-8') as f:
            json.dump(dialogue, f, ensure_ascii=False, indent=2)

        # 生成Obsidian笔记
        note_content = generate_obsidian_note(dialogue)

        # 保存笔记
        with open(md_path, 'w', encoding='utf-8') as f:
            f.write(note_content)

        # 更新同步日志
        update_sync_log(dialogue, md_path)

        return {
            'success': True,
            'title': title,
            'path': md_path,
            'messages_count': len(messages)
        }
    except Exception as e:
        return {'success': False, 'error': str(e)}


def generate_obsidian_note(dialogue):
    """生成Obsidian笔记内容"""
    title = dialogue.get('title', '无标题')
    source = dialogue.get('source', 'unknown')
    date = dialogue.get('date', datetime.now().strftime('%Y-%m-%d'))
    messages = dialogue.get('messages', [])
    url = dialogue.get('url', '')

    # 提取用户消息和助手回复
    user_msgs = [m for m in messages if m.get('role') == 'user']
    assistant_msgs = [m for m in messages if m.get('role') == 'assistant']

    # 推断话题标签
    topics = []
    content_lower = (title + ' '.join([m.get('content', '') for m in messages])).lower()
    if any(w in content_lower for w in ['code', 'api', '编程', '代码', 'claude', 'codex']):
        topics.append('编程开发')
    if any(w in content_lower for w in ['ai', '智能体', 'agent', '模型']):
        topics.append('AI智能体')
    if any(w in content_lower for w in ['部署', '服务器', '本地', 'ollama', 'vllm']):
        topics.append('本地部署')
    if any(w in content_lower for w in ['git', '版本', 'github']):
        topics.append('版本控制')
    if not topics:
        topics = ['通用对话']

    # 生成关键点摘要
    key_points = []
    for msg in assistant_msgs[:3]:
        content = msg.get('content', '')
        # 取前150字作为摘要
        first_line = content.split('\n')[0][:150]
        if first_line and len(first_line) > 20:
            key_points.append(first_line)

    # 生成用户问题
    questions = []
    for msg in user_msgs[:3]:
        content = msg.get('content', '')
        first_line = content.split('\n')[0][:100]
        if first_line:
            questions.append(first_line)

    # 构建笔记
    note = f"""---
title: "{title}"
date: {date}
source: {source}
rounds: {len(user_msgs)}
topics: [{', '.join(topics)}]
url: "{url}"
synced_at: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}
type: browser-extension
---

# {title}

## 基本信息

- **来源**: {source.upper()}
- **日期**: {date}
- **对话轮数**: {len(user_msgs)}轮
- **话题标签**: {' / '.join(topics)}

## 用户问题

"""
    for i, q in enumerate(questions, 1):
        note += f"{i}. {q}\n"

    note += "\n## 关键回答\n\n"
    for i, p in enumerate(key_points, 1):
        note += f"{i}. {p}\n"

    if url:
        note += f"\n## 原始链接\n\n[{url}]({url})\n"

    note += "\n## 完整对话\n\n"
    for i, msg in enumerate(messages, 1):
        role = '👤 用户' if msg.get('role') == 'user' else '🤖 AI'
        content = msg.get('content', '')
        note += f"### {role} (第{i}轮)\n\n{content}\n\n---\n\n"

    return note


def update_sync_log(dialogue, path):
    """更新同步日志"""
    log_data = {'recent': [], 'total': 0}

    if os.path.exists(SYNCD_LOG):
        try:
            with open(SYNCD_LOG, 'r', encoding='utf-8') as f:
                log_data = json.load(f)
        except:
            pass

    # 添加新记录
    log_data['recent'].insert(0, {
        'title': dialogue.get('title', '')[:50],
        'source': dialogue.get('source', ''),
        'url': dialogue.get('url', ''),
        'synced_at': datetime.now().isoformat(),
        'messages_count': len(dialogue.get('messages', []))
    })

    # 只保留最近50条
    log_data['recent'] = log_data['recent'][:50]
    log_data['total'] = log_data.get('total', 0) + 1

    # 确保目录存在
    os.makedirs(os.path.dirname(SYNCD_LOG), exist_ok=True)

    with open(SYNCD_LOG, 'w', encoding='utf-8') as f:
        json.dump(log_data, f, ensure_ascii=False, indent=2)


def start_server():
    """启动HTTP服务"""
    # 确保目录存在
    os.makedirs(OBSIDIAN_DIR, exist_ok=True)
    os.makedirs(DIALOGUE_RAW_DIR + 'deepseek/', exist_ok=True)
    os.makedirs(DIALOGUE_RAW_DIR + 'doubao/', exist_ok=True)

    server = HTTPServer(('localhost', PORT), SyncHandler)
    print(f"""
╔══════════════════════════════════════════════════════╗
║         AI对话同步器 - 本地服务已启动                  ║
╠══════════════════════════════════════════════════════╣
║  服务地址: http://localhost:{PORT}                     ║
║  状态检查: http://localhost:{PORT}/status              ║
║  同步接口: POST http://localhost:{PORT}/sync           ║
╠══════════════════════════════════════════════════════╣
║  Obsidian: {OBSIDIAN_DIR[:40]}...   ║
╚══════════════════════════════════════════════════════╝
    """)
    print("等待浏览器扩展发送数据... (按 Ctrl+C 停止)\n")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n服务已停止")
        server.shutdown()


if __name__ == '__main__':
    start_server()
