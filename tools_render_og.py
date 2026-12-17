#!/usr/bin/env python3
"""Render og.png (1200x630) for poidh smart via Playwright canvas."""
import asyncio, os
from playwright.async_api import async_playwright

HTML = """<!DOCTYPE html><html><head><meta charset="utf-8"><style>
* { margin:0; padding:0; box-sizing:border-box; }
body { width:1200px; height:630px; background:#0a0c0a; font-family:ui-monospace,'SF Mono',Menlo,monospace; overflow:hidden; position:relative; }
.grid { position:absolute; inset:0;
  background-image:linear-gradient(rgba(190,255,60,.05) 1px,transparent 1px),linear-gradient(90deg,rgba(190,255,60,.05) 1px,transparent 1px);
  background-size:40px 40px; }
.glow1 { position:absolute; width:600px; height:600px; border-radius:50%; background:radial-gradient(circle,rgba(168,85,247,.22),transparent 65%); top:-250px; right:-150px; }
.glow2 { position:absolute; width:500px; height:500px; border-radius:50%; background:radial-gradient(circle,rgba(190,255,60,.12),transparent 65%); bottom:-250px; left:-100px; }
.wrap { position:relative; z-index:2; height:100%; padding:70px 80px; display:flex; flex-direction:column; }
.badge { display:inline-flex; align-items:center; gap:10px; border:1px solid rgba(190,255,60,.4); color:#beff3c; padding:8px 18px; border-radius:999px; font-size:17px; letter-spacing:2px; width:fit-content; background:rgba(190,255,60,.06); }
.dot { width:9px; height:9px; border-radius:50%; background:#beff3c; box-shadow:0 0 12px #beff3c; }
h1 { color:#f4f7f0; font-size:76px; margin-top:38px; letter-spacing:-2px; }
h1 .smart { color:#beff3c; }
.tag { color:#9aa39a; font-size:24px; margin-top:18px; line-height:1.5; max-width:700px; }
.chips { display:flex; gap:14px; margin-top:44px; }
.chip { border:1px solid rgba(255,255,255,.14); background:rgba(255,255,255,.04); color:#d7ddd4; padding:10px 20px; border-radius:10px; font-size:18px; }
.chip b { color:#c084fc; }
.foot { margin-top:auto; display:flex; justify-content:space-between; align-items:center; color:#6b726b; font-size:17px; }
.url { color:#beff3c; }
.wallet { position:absolute; right:80px; top:150px; z-index:3; width:330px; border:1px solid rgba(190,255,60,.25); background:rgba(10,14,10,.92); border-radius:16px; padding:24px; box-shadow:0 0 60px rgba(190,255,60,.08); }
.wallet .row { display:flex; justify-content:space-between; align-items:center; padding:9px 0; border-bottom:1px solid rgba(255,255,255,.06); font-size:16px; color:#9aa39a; }
.wallet .row:last-child { border:none; }
.wallet .ok { color:#beff3c; }
.wallet .title { color:#f4f7f0; font-size:15px; letter-spacing:1px; margin-bottom:12px; }
</style></head><body>
<div class="grid"></div><div class="glow1"></div><div class="glow2"></div>
<div class="wallet">
  <div class="title">WALLET CLASSIFIER</div>
  <div class="row"><span>EOA</span><span class="ok">✓ can create</span></div>
  <div class="row"><span>EIP-7702</span><span class="ok">✓ can create</span></div>
  <div class="row"><span>Safe / 4337</span><span>manage mode</span></div>
  <div class="row"><span>custody</span><span class="ok">non-custodial</span></div>
</div>
<div class="wrap">
  <div class="badge"><span class="dot"></span>POIDH BOUNTY #1608</div>
  <h1>poidh <span class="smart">smart</span></h1>
  <div class="tag">Fund and manage poidh bounties from your smart wallet.<br>No contract changes. No relayers. Fully non-custodial.</div>
  <div class="chips">
    <div class="chip"><b>EIP-7702</b> native</div>
    <div class="chip">msg.sender == tx.origin</div>
    <div class="chip">NFT → your wallet</div>
  </div>
  <div class="foot">
    <span class="url">poidh.xyz/base/bounty/1608</span>
    <span>base · arbitrum · mainnet</span>
  </div>
</div>
</body></html>"""

async def main():
    async with async_playwright() as p:
        browser = await p.firefox.launch(headless=True)
        page = await browser.new_page(viewport={"width":1200,"height":630}, device_scale_factor=1)
        await page.set_content(HTML)
        await page.wait_for_timeout(400)
        await page.screenshot(path="/home/user/poidh-smartwallet/public/og.png")
        await browser.close()
        print("og.png written")

asyncio.run(main())