# -*- coding: utf-8 -*-
"""只生成纹眉(b前缀)音频，与 gen_audio.py 并行跑加速（已存在文件自动跳过）。"""
import asyncio
import os
import sys
import gen_audio as G

async def main():
    db = G.load_db()
    jobs = [(n, t, c) for (n, t, c) in G.collect(db) if n.startswith("b")]
    todo = sum(1 for n, _, _ in jobs
               if not os.path.exists(os.path.join(G.OUT, n))
               or os.path.getsize(os.path.join(G.OUT, n)) <= G.MIN_SIZE)
    print("纹眉任务 %d，待生成 %d" % (len(jobs), todo), flush=True)
    sem = asyncio.Semaphore(G.SEM)
    cnt = {"ok": 0, "skip": 0, "err": 0}
    errs = []

    async def run(i, j):
        r = await G.one(sem, j[0], j[1])
        if r.startswith("ok"):
            cnt["ok"] += 1
        elif r == "skip":
            cnt["skip"] += 1
        else:
            cnt["err"] += 1
            errs.append((j[0], r))
        if (i + 1) % 100 == 0:
            print("  b %d/%d ok=%d skip=%d err=%d" % (i + 1, len(jobs), cnt["ok"], cnt["skip"], cnt["err"]), flush=True)

    await asyncio.gather(*(run(i, j) for i, j in enumerate(jobs)))
    print("纹眉完成：ok=%d skip=%d err=%d" % (cnt["ok"], cnt["skip"], cnt["err"]), flush=True)
    if errs:
        with open(os.path.join(G.ROOT, "tools", "audio_errors_brow.txt"), "w", encoding="utf-8") as f:
            for n, m in errs:
                f.write("%s\t%s\n" % (n, m))
        print("失败 %d 条" % len(errs), flush=True)

if __name__ == "__main__":
    asyncio.run(main())
