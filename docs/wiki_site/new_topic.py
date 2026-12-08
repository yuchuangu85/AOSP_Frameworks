#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""新建一个 wiki 主题骨架：保证与现有主题「页面一样」。

为什么需要这个脚本
------------------
页面长什么样，由三张图的数据结构决定，渲染器在 build.py 里有两条路径：

  旧版（architecture / sequence / flow）   绝对坐标手摆，四图与大图的版式、留白、
  新版（archGrid / seqDetail / flowDetail） 网格与分区，与页面其余部分不是一套

手抄一个 topics/<slug>/ 很容易只填旧版键，结果产出的页面和 exi 主题长得不一样。
本脚本直接把新版三键写成占位数据，`python3 build.py --topic <slug>` 出来的
就是和新主题完全一致的版式。填内容时只改数据，不用碰渲染器。

用法
----
  python3 docs/wiki_site/new_topic.py --slug my-topic --title "标题" --subtitle "副标题"
  python3 docs/wiki_site/new_topic.py --slug my-topic --from shell-transition   # 参考已有主题的 lanes/phases

产出
----
  topics/<slug>/topic.json        meta/lanes/phases/steps + 三张图的新版占位数据
  topics/<slug>/annotations/      （空目录，逐行注释放这里）
  topics/<slug>/deep/             （空目录，sNN.json 精读文章放这里）
"""

import argparse
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
TOPICS = os.path.join(HERE, 'topics')


def load_ref(slug):
    """从已有主题里借 lanes / phases（它们是版式的一部分，不该每次重画）。"""
    path = os.path.join(TOPICS, slug, 'topic.json')
    if not os.path.exists(path):
        raise SystemExit('参考主题不存在：%s' % path)
    with open(path, 'r', encoding='utf-8') as f:
        return json.load(f)


def default_lanes():
    return [
        {'id': 'ui', 'label': 'App · UI 线程', 'color': '#4c8dff'},
        {'id': 'rt', 'label': 'App · RenderThread', 'color': '#33d6c0'},
        {'id': 'sys', 'label': 'system_server', 'color': '#ffb454'},
        {'id': 'sf', 'label': 'surfaceflinger', 'color': '#c792ea'},
    ]


def default_phases():
    return [
        {'id': 'P0', 'label': '起点', 'hint': '谁触发'},
        {'id': 'P1', 'label': '处理', 'hint': '主链路'},
        {'id': 'P2', 'label': '交棒', 'hint': '跨线程/跨进程'},
        {'id': 'P3', 'label': '落地', 'hint': '结果可见'},
    ]


def arch_grid(lanes):
    """新版架构图：rows=时间阶段，cols=线程，nodes 按 (row, col, slot) 落格。"""
    cols = [{'id': l['id'], 'label': l['label'], 'color': l.get('color', '#8b98a5')} for l in lanes]
    rows = [
        {'id': 'r1', 'label': '① 起点', 'note': '触发与参数'},
        {'id': 'r2', 'label': '② 处理', 'note': '主链路上的关键函数'},
        {'id': 'r3', 'label': '③ 交棒', 'note': '跨线程 / 跨进程'},
        {'id': 'r4', 'label': '④ 落地', 'note': '结果对用户可见'},
    ]
    nodes = []
    for i, c in enumerate(cols):
        nodes.append({
            'id': '%s-r1' % c['id'], 'row': 'r1', 'col': c['id'],
            'label': '节点 %d' % (i + 1), 'sub': '这一步做了什么', 'badge': '文件:行', 'slot': 0,
        })
    edges = []
    for a, b in zip(cols, cols[1:]):
        edges.append({'from': '%s-r1' % a['id'], 'to': '%s-r1' % b['id'],
                      'label': '调用', 'kind': 'call'})
    return {'width': 1560, 'left': 150, 'rows': rows, 'cols': cols, 'nodes': nodes, 'edges': edges}


def seq_detail(lanes, phases):
    """新版时序图：lane × phase 的网格，每条消息标 phase/step。"""
    msgs = []
    a, b = lanes[0]['id'], lanes[min(1, len(lanes) - 1)]['id']
    for ph in phases:
        msgs.append({
            'phase': ph['id'], 'step': '', 'from': a, 'to': b,
            'label': '%s：发生什么' % ph['label'], 'data': '数据形态', 'kind': 'call',
        })
    return {'lanes': [{'id': l['id'], 'label': l['label']} for l in lanes], 'phases': phases, 'messages': msgs}


def flow_detail():
    """新版流程图：分区（region）+ 区内节点，分区之间用边串起来。"""
    return {
        'width': 1500, 'height': 620,
        'regions': [
            {'id': 'A', 'label': 'A · 判定', 'x': 30, 'y': 50, 'w': 460, 'h': 500},
            {'id': 'B', 'label': 'B · 执行', 'x': 520, 'y': 50, 'w': 460, 'h': 500},
            {'id': 'C', 'label': 'C · 落地', 'x': 1010, 'y': 50, 'w': 460, 'h': 500},
        ],
        'nodes': [
            {'id': 'a1', 'kind': 'start', 'label': '入口', 'x': 260, 'y': 120, 'region': 'A'},
            {'id': 'a2', 'kind': 'decision', 'label': '满足条件吗？', 'x': 260, 'y': 240, 'region': 'A'},
            {'id': 'b1', 'kind': 'process', 'label': '执行主逻辑', 'x': 750, 'y': 140, 'region': 'B'},
            {'id': 'c1', 'kind': 'end', 'label': '结果可见', 'x': 1240, 'y': 140, 'region': 'C'},
        ],
        'edges': [
            {'from': 'a1', 'to': 'a2'},
            {'from': 'a2', 'to': 'b1', 'label': '是'},
            {'from': 'b1', 'to': 'c1', 'route': 'h'},
        ],
    }


def build_topic(slug, title, subtitle, version, ref=None):
    lanes = (ref or {}).get('lanes') or default_lanes()
    phases = (ref or {}).get('phases') or default_phases()
    # 只保留新主题真正用得到的字段顺序，避免抄来一堆用不上的键
    steps = []
    for i, ph in enumerate(phases):
        steps.append({
            'id': 's%02d' % (i + 1), 'num': i + 1, 'phase': ph['id'],
            'lane': lanes[0]['id'], 'title': '第 %d 步：待填标题' % (i + 1),
            'brief': '待填：这一步做了什么、为什么需要它。',
            'refs': [],
        })
    return {
        'meta': {
            'slug': slug, 'title': title, 'subtitle': subtitle,
            'version': version, 'built': '', 'git_ref': '', 'repo': '',
            'summary': '待填：一句话说明这条链路。', 'kicker': 'AOSP · %s' % version,
        },
        'lanes': lanes,
        'phases': phases,
        'steps': steps,
        'p0': [],
        'classes': [],
        # 三张图统一走新版渲染器：新建主题的版式与现有主题一致
        'archGrid': arch_grid(lanes),
        'seqDetail': seq_detail(lanes, phases),
        'flowDetail': flow_detail(),
        'pitfalls': [
            {'case': '待填：容易搞错的场景', 'behavior': '待填：实际行为', 'ref': '文件:行'},
        ],
        'facts': [],
        'glossary': [],
        'scenario': {'title': '一帧/一次调用的时间线（示意）', 'events': []},
        'learningPath': [],
        'cards': [],
        'relations': [],
        'branchTables': [],
        'verify': {'minSteps': len(steps), 'minMethods': 0, 'minCards': 0, 'minPitfalls': 1},
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description='新建 wiki 主题骨架（默认使用新版三图渲染器）')
    ap.add_argument('--slug', required=True, help='主题目录名，例如 my-topic')
    ap.add_argument('--title', required=True, help='页面标题')
    ap.add_argument('--subtitle', default='', help='副标题')
    ap.add_argument('--version', default='android17-release', help='AOSP 版本标签')
    ap.add_argument('--from', dest='ref', default=None,
                    help='参考已有主题（借用它的 lanes / phases）')
    args = ap.parse_args(argv)

    out = os.path.join(TOPICS, args.slug)
    if os.path.exists(out):
        raise SystemExit('主题已存在，拒绝覆盖：%s' % out)

    ref = load_ref(args.ref) if args.ref else None
    topic = build_topic(args.slug, args.title, args.subtitle, args.version, ref)

    os.makedirs(os.path.join(out, 'annotations'), exist_ok=True)
    os.makedirs(os.path.join(out, 'deep'), exist_ok=True)
    path = os.path.join(out, 'topic.json')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(topic, f, ensure_ascii=False, indent=2)
        f.write('\n')

    print('created %s' % os.path.relpath(path, HERE))
    print('  rows/cols : %d 行 × %d 列（archGrid）' % (len(topic['archGrid']['rows']), len(topic['archGrid']['cols'])))
    print('  lanes     : %d 条（seqDetail）' % len(topic['seqDetail']['lanes']))
    print('  regions   : %d 个（flowDetail）' % len(topic['flowDetail']['regions']))
    print('下一步：填 meta/steps/三张图数据，然后 python3 docs/wiki_site/build.py --topic %s' % args.slug)
    return 0


if __name__ == '__main__':
    sys.exit(main())
