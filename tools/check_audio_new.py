# -*- coding: utf-8 -*-
"""校验所有 ready 职业的条目都有对应 mp3，且文件非空。"""
import os
import sys
import json
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data", "data.js")
AUDIO = os.path.join(ROOT, "audio")

s = open(DATA, encoding="utf-8").read()
db = json.loads(re.search(r"window\.APP_DATA\s*=\s*(\{.*\})\s*;?\s*$", s, re.S).group(1))

need = {}  # filename -> context
for p in db["professions"]:
    if p.get("status") != "ready":
        continue
    for sec in p["sections"]:
        for it in sec.get("items", []):
            if it.get("t") == "d":
                for ln in it["lines"]:
                    if ln.get("id"):
                        need[ln["id"] + ".mp3"] = p["id"]
                        if ln.get("zh"):
                            need[ln["id"] + "_zh.mp3"] = p["id"]
            elif it.get("id"):
                need[it["id"] + ".mp3"] = p["id"]
                if it.get("zh"):
                    need[it["id"] + "_zh.mp3"] = p["id"]
        for b in sec.get("blocks") or []:
            for e in b["ex"]:
                if e.get("id"):
                    need[e["id"] + ".mp3"] = p["id"]
                    if e.get("zh"):
                        need[e["id"] + "_zh.mp3"] = p["id"]

missing, tiny, byprof = [], [], {}
for fn, pid in need.items():
    byprof[pid] = byprof.get(pid, 0) + 1
    full = os.path.join(AUDIO, fn)
    if not os.path.exists(full):
        missing.append(fn)
    elif os.path.getsize(full) < 1500:
        tiny.append(fn)

print("应有音频:", len(need), "按职业:", byprof)
print("缺失:", len(missing), missing[:15])
print("过小(<1.5KB):", len(tiny), tiny[:15])
print("结果:", "全部完整" if not missing and not tiny else "有问题")

# 统计磁盘上每职业前缀的音频数
for pre, name in [("s", "餐饮"), ("h", "美发"), ("n", "美甲"), ("b", "纹眉"),
                  ("r", "修补店"), ("t", "手机维修店"), ("c", "化妆"), ("d", "快递外卖")]:
    n = sum(1 for f in os.listdir(AUDIO) if f.startswith(pre) and f.endswith(".mp3"))
    print("  %s(%s): %d" % (name, pre, n))
