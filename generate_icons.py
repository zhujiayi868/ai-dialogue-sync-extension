# -*- coding: utf-8 -*-
"""
生成扩展图标
需要 PIL 库: pip install pillow
"""

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:
    print("请先安装 pillow: pip install pillow")
    exit(1)

def create_icon(size, output_path):
    """创建图标"""
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # 渐变背景
    for i in range(size):
        # 从紫色渐变到蓝色
        r = int(102 + (153 - 102) * i / size)
        g = int(126 + (126 - 126) * i / size)
        b = int(234 + (180 - 234) * i / size)
        draw.line([(0, i), (size, i)], fill=(r, g, b, 255))

    # 绘制圆形背景
    margin = size // 8
    draw.ellipse([margin, margin, size - margin, size - margin], fill=(40, 26, 62, 255))

    # 绘制同步箭头符号
    center = size // 2
    arrow_size = size // 4

    # 画一个简单的同步符号
    draw.arc([center - arrow_size, center - arrow_size,
              center + arrow_size, center + arrow_size],
             start=0, end=270, fill=(255, 255, 255, 255), width=max(2, size // 16))

    # 添加箭头
    draw.polygon([
        (center + arrow_size - 5, center - arrow_size + 3),
        (center + arrow_size + 3, center - arrow_size + 3),
        (center + arrow_size - 3, center - arrow_size - 5)
    ], fill=(255, 255, 255, 255))

    img.save(output_path, 'PNG')
    print(f"已生成: {output_path}")

if __name__ == '__main__':
    import os
    icon_dir = os.path.dirname(__file__)

    create_icon(16, os.path.join(icon_dir, 'icons', 'icon16.png'))
    create_icon(48, os.path.join(icon_dir, 'icons', 'icon48.png'))
    create_icon(128, os.path.join(icon_dir, 'icons', 'icon128.png'))

    print("\n✅ 图标生成完成！")
