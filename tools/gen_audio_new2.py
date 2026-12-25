# -*- coding: utf-8 -*-
"""只生成修补店(r) / 手机维修店(t) 音频，并行 + 强重试防 429/No audio + 单条超时。
已存在且非小文件自动跳过；断点续传。"""
import asyncio
import os
import re
import random
import edge_tts
import gen_audio as G

SEM = 8
BACKOFFS = [0.5, 1, 2, 3, 5, 8]
TTS_TIMEOUT = 14


async def one(sem, name, text):
    path = os.path.join(G.OUT, name)
    if os.path.exists(path) and os.path.getsize(path) > G.MIN_SIZE:
        return "skip"
    last_err = ""
    for wait in [0] + BACKOFFS:
        if wait:
            await asyncio.sleep(wait)
        v = G.voices_for(name)[0]
        try:
            async with sem:
                comm = edge_tts.Communicate(text, v, rate=G.RATE, pitch=G.PITCH, volume=G.VOLUME)
                # 超时/失败不删除文件（避免触发批量删除保护），下次重试直接 wb 覆盖
                await asyncio.wait_for(comm.save(path), timeout=TTS_TIMEOUT)
            if os.path.getsize(path) < G.MIN_SIZE:
                raise RuntimeError("文件过小")
            await asyncio.sleep(0.1)
            return "ok"
        except Exception as ex:  # noqa: BLE001
            last_err = str(ex)[:80]
    return "ERR:" + last_err


async def main():
    db = G.load_db()
    jobs = [(n, t, c) for (n, t, c) in G.collect(db) if re.match(r"^(r|t)\d{2}_", n)]
    todo = sum(1 for n, _, _ in jobs
               if not os.path.exists(os.path.join(G.OUT, n))
               or os.path.getsize(os.path.join(G.OUT, n)) <= G.MIN_SIZE)
    print("新职业任务 %d，待生成 %d" % (len(jobs), todo), flush=True)
    sem = asyncio.Semaphore(SEM)
    cnt = {"ok": 0, "skip": 0, "err": 0}
    errs = []

    async def run(i, j):
        r = await one(sem, j[0], G.tts_text(j[1]))
        if r.startswith("ok"):
            cnt["ok"] += 1
        elif r == "skip":
            cnt["skip"] += 1
        else:
            cnt["err"] += 1
            errs.append((j[0], r))
        if (i + 1) % 100 == 0:
            print("  %d/%d ok=%d skip=%d err=%d" % (i + 1, len(jobs), cnt["ok"], cnt["skip"], cnt["err"]), flush=True)

    await asyncio.gather(*(run(i, j) for i, j in enumerate(jobs)))
    print("完成：ok=%d skip=%d err=%d" % (cnt["ok"], cnt["skip"], cnt["err"]), flush=True)
    if errs:
        with open(os.path.join(G.ROOT, "tools", "audio_errors_new2.txt"), "w", encoding="utf-8") as f:
            for n, m in errs:
                f.write("%s\t%s\n" % (n, m))
        print("失败 %d 条，见 tools/audio_errors_new2.txt" % len(errs), flush=True)


if __name__ == "__main__":
    asyncio.run(main())
