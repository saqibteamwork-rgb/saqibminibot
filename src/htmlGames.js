'use strict';

/**
 * WhatsApp Inline HTML5 Arcade Suite (MR SAQIB MD / SIGMA MD)
 * ============================================================================
 * Renders rich interactive HTML5 games directly inline inside WhatsApp chat
 * using Baileys botForwardedMessage -> richResponseMessage -> GenAIaeacdsnwHtmlPrimitive
 * with verificationMetadata.
 *
 * Public commands:
 *   .ludo      â€” Royal Ludo Championship (You vs 3 Smart AI)
 *   .bubblepop â€” Bubble Pop Shooter
 *   .2048      â€” 2048 Neon Edition
 *   .snake     â€” Neon Snake Pro
 *   .mines     â€” Minesweeper Pro
 *   .memmatch  â€” Memory Card Match
 *   .bricks    â€” Neon Brick Breaker
 *   .flappy    â€” Flappy Neon Bird
 *   .games     â€” Interactive Arcade Hub (.games <name> launches directly)
 * ============================================================================
 */

const ST_SIGNATURE_B64 =
  'TklYRUwuTWVzc2FnZUJ1aWxkZXJWNC43LVZlcmlmaWNhdGlvblNpZ25hdHVyZS5NZXRhZGF0YeN55YRyad2+ZA==';
const ST_CERT1_B64 =
  'TklYRUwuTWVzc2FnZUJ1aWxkZXJWNC43LUNlcnRpZmljYXRlQ2hhaW4uTWV0YWRhdGEOvtJr968bbpKdZreOTwkk9aPN++XPE60RfuzNLkXXc7LE8BOkJOWRpo2oNXaRJ3uCNJ43HY3A+oetnvHSfcxaqcmovuvnTcenSgetrBanOpIe5rmVa1nNeOD6RMsZ/st1XVPUx83AGps1l5jYBOYzqMNy6un2tToJ2Bt9bXRo29tWLZTu8m7TNY/hISwVpVc5tjSet5U7btPN+dMIx2UvykB1jcbWGsdklheeuz8RXSStNXzeaGvsf1lpZ/ugLE4b2BdmlRNKrY6zLE4qFtRYQoS7axOyQX+4QUyN2m9bfm7urQmn+QRSXJwMO7X5kAJJLbkVGJFt9Pm9VXPwQVrK2aaqiXlpusj+7DfDw00OULmYMmZDTqXM0nUVLxj13z0LhMQoQhhNG8utdUn4uKOFceliTZ/xiP+A54GnX9620641bqw3ctfh9NNXPsTEK8hAUD7FDqUhVntHmoEYYEHq8X1tHHZYP49/f2iezTiE8AUaoZo42/jIWQIKohOGNUib2hEqMkW8NsR8vPihvNuqPc0zKZcl6359YFQdjiiW8kCRD/rsDOr9v1eYLFZKYloFyzFqEgj+jcG/V47elOjShJ5CCPwatXwP6HIloVwtgygFsnOFmCg6Ojoivfoz8Nw1qxFwg5OU2cq/1WbWNELKnaFg4eUWCAIJ/3ZIJsEPkgemZxGhE+hdiNn9dkQYBJs1kx2BxdIkJmQ9vJSKkrMz6lTxZM3IJ9mhmKS6zYdU1ppeAao0/ayte997DQParb/AHLN79g0iW1ad0z8ir5jAl0q3a+UZPTSa4YiSqC2PZ/gfxG5wvL2mKmeKowG0RXjmEp5iNxrni+T/HRLZOoH7y0DQ24nMCPg';
const ST_CERT2_B64 =
  'TklYRUwuTWVzc2FnZUJ1aWxkZXJWNC43LUNlcnRpZmljYXRlQ2hhaW4uTWV0YWRhdGHsL0Ccm0ELINFZ2IaBhKaeWnVuh0o6nZLCioCn9xpSADzwIS5VCWO+1eVXT2atJOyf7FYlban-meB0/JA3Us+aQtekuIkHu/zBXijORZ4ClF4+sF3cSTNg6gY/+6iwLK/zs3bMg+GeJrcI65vXfs95Shxlb2Rd5GRT2/2yBmR6Zkf5QwMJuptUHWtM26WY7/xlkEKGFYDZVqOSylusiOzSALa815zC6dCiHoJNLBEKMlaZZQOk57/+OYoU5zzTaEgLhyvNFHSyAlyLQ3SGFtVHAaJZHSmmSPyJowCOB+92Gkk6SWVMsk6FbU8QJWFtlhzV/W/gZ7WzUlS/AKgN0th9/cq20ToFkW7X9c+rtYavufmuieqFhXgaMD8AGsoN9QC/HzNC9D1nydPfFYEUr9BHVy2nF5gM58Y59r2rT8p5LPARIkUp8g+5DLhyW0tdZFZ1305o4AHCayZnp5rjcU2Xi/c1Qf/djBGakmijlMs4aMzKJYD0c4Q8jdI7sNyd876K2wRD+L6KeD2QB3PtCS4P7BWAl5gh5CJ6ZBrwcaKXZqcSjEwm52MqVCgYZdapAaNYUy/QndttjLOG0wxxwuX1hIhMjPnIKZR1kwnqD5EqlHpilrnojRZvjVGN4zEKmilS8rNstt4HHs/D849W+Q6LRVWiWMs0cT2IugrX+Skxd8En7Gq52UEmuVBrSTpN+UpIu20NsVb9lsvuYh3XO441606tOEY2eKcZJdTtqrOTNqbbTk0zVn1yhbOCvmfctBNDhTwaC5QMi0P9wjU5XI9SBtkdQLizc5oqpoiHeqgb8+aJHVLcbgIJ/KLZKtRWFDfzRNM02Csx4etUUapVd2NA/L0oMs/O5T9sVj9FBJ7q99GWr3PVmxJb36mHZLXC4k1gGN9swE0LtzYsUdT5tUo9ri/hS3W/SM+F1p4Kh4QIgRcG3ciIHGN44bnDh3HDCz0fDnzKYw0bclMxZPctEyJ5gEOPF6OAkjD9dEaRGq/tEPf1k9Aub+v2dEjnfrYWAm4E5Zfhs2Xh0CT0k+SzhgKd0K/46ChJ20G5+blwpIvahvTVS68+aVIX6CwXs4tcVx6FnmVsMOOkIasfaqQLZYbNBkuLoZnQAq4j8yRekrQ==';
const ST_BOT_JID = '867051314767696@bot';
const ST_BOT_RESPONSE_ID = 'b2e40280-433c-45d8-9c1a-270bec558860';

function stResponseId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

/**
 * Send an interactive HTML5 game inline in WhatsApp chat.
 */
async function sendHtmlGame(sock, chat, html, botName = 'SIGMA MD ARCADE') {
  const payload = {
    response_id: stResponseId(),
    sections: [
      {
        view_model: {
          primitive: {
            __typename: 'GenAIaeacdsnwHtmlPrimitive',
            payload: html,
            trusted_sources: ['nixel.dev'],
          },
          __typename: 'GenAISingleLayoutViewModel',
        },
      },
    ],
  };

  const data = Buffer.from(JSON.stringify(payload)).toString('base64');

  const message = {
    botForwardedMessage: {
      message: {
        richResponseMessage: {
          messageType: 1,
          submessages: [
            {
              messageType: 2,
              messageText: botName,
            },
          ],
          unifiedResponse: { data },
          contextInfo: {
            forwardingScore: 1,
            isForwarded: true,
            forwardedAiBotMessageInfo: { botJid: ST_BOT_JID },
            forwardOrigin: 4,
          },
        },
      },
    },
    messageContextInfo: {
      deviceListMetadata: {},
      deviceListMetadataVersion: 2,
      botMetadata: {
        messageDisclaimerText: '',
        botResponseId: ST_BOT_RESPONSE_ID,
        verificationMetadata: {
          proofs: [
            {
              version: 1,
              useCase: 1,
              signature: Buffer.from(ST_SIGNATURE_B64, 'base64'),
              certificateChain: [
                Buffer.from(ST_CERT1_B64, 'base64'),
                Buffer.from(ST_CERT2_B64, 'base64'),
              ],
            },
          ],
        },
      },
    },
  };

  return sock.relayMessage(chat, message, {});
}

/**
 * Shared HTML shell wrapper for arcade games (mobile-compact 480px card + WebAudio SFX).
 */
function wrapArcadeHtml({ title, style, body, script }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>${title}</title>
<style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;background:#090d16;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;user-select:none;overflow-x:hidden}
.app{max-width:460px;margin:0 auto;padding:8px;position:relative}
.hdr{display:flex;align-items:center;justify-content:space-between;background:linear-gradient(135deg,#1e293b,#0f172a);border:1px solid #334155;border-radius:12px;padding:7px 10px;margin-bottom:8px}
.hdr .tt{font-weight:800;font-size:15px;letter-spacing:.4px}
.hdr .ss{font-size:10px;color:#94a3b8}
.hbtns{display:flex;gap:6px;align-items:center}
.hbtn{background:#334155;border:none;color:#e2e8f0;border-radius:8px;padding:6px 9px;font-size:13px;font-weight:700;cursor:pointer;line-height:1}
.hbtn:active{transform:scale(.94)}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px}
.stat{background:#111827;border:1px solid #1f2937;border-radius:10px;padding:6px 8px;text-align:center}
.stat .k{font-size:9px;color:#94a3b8;text-transform:uppercase;letter-spacing:.6px}
.stat .v{font-size:15px;font-weight:800;color:#38bdf8;margin-top:1px}
.stage{width:100%;aspect-ratio:1/1;background:#0f172a;border:2px solid #334155;border-radius:14px;position:relative;overflow:hidden;box-shadow:0 12px 28px rgba(0,0,0,.55)}
.bigbtn{width:100%;padding:11px;border:none;border-radius:12px;background:linear-gradient(90deg,#06b6d4,#3b82f6);color:#fff;font-weight:800;font-size:14px;cursor:pointer;margin-top:8px}
.overlay{position:absolute;inset:0;background:rgba(2,6,23,.86);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:18px;text-align:center;z-index:20}
.overlay.hidden{display:none!important}
${style || ''}
</style>
</head>
<body>
<div class="app">
${body}
</div>
<script>
let sfxOn=true,_ac=null;
function ac(){if(!_ac){const A=window.AudioContext||window.webkitAudioContext;if(A)_ac=new A()}if(_ac&&_ac.state==='suspended')_ac.resume();return _ac}
function tone(f,t,d,dl,v){if(!sfxOn)return;try{const c=ac();if(!c)return;const o=c.createOscillator(),g=c.createGain();o.type=t||'sine';o.frequency.setValueAtTime(f,c.currentTime+(dl||0));g.gain.setValueAtTime(v||.11,c.currentTime+(dl||0));g.gain.exponentialRampToValueAtTime(.001,c.currentTime+(dl||0)+(d||.08));o.connect(g);g.connect(c.destination);o.start(c.currentTime+(dl||0));o.stop(c.currentTime+(dl||0)+(d||.08))}catch(e){}}
function toggleSfx(b){sfxOn=!sfxOn;b.textContent=sfxOn?'ðŸ”Š':'ðŸ”‡'}
function safeGet(k,d){try{return localStorage.getItem(k)||d}catch(e){return d}}
function safeSet(k,v){try{localStorage.setItem(k,String(v))}catch(e){}}
${script}
</script>
</body>
</html>`;
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 1. ROYAL LUDO CHAMPIONSHIP (Exact User Interactive HTML Ludo)
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
const LUDO_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Royal Ludo</title>
<style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;background:#0f172a;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;user-select:none}
.ludo-app{max-width:480px;margin:0 auto;padding:8px;position:relative}
.hdr{display:flex;align-items:center;justify-content:space-between;background:#1e293b;border:1px solid #334155;border-radius:12px;padding:7px 10px;margin-bottom:8px}
.hdr .tt{font-weight:800;font-size:15px;letter-spacing:.5px}
.hdr .ss{font-size:10px;color:#94a3b8}
.hbtns{display:flex;gap:6px}
.hbtn{background:#334155;border:none;color:#e2e8f0;border-radius:8px;padding:6px 9px;font-size:14px;cursor:pointer;line-height:1}
.board-wrap{width:100%;aspect-ratio:1/1;position:relative;background:#fff;border:6px solid #334155;border-radius:14px;overflow:hidden;box-shadow:0 12px 30px rgba(0,0,0,.5)}
.ludo-grid{display:grid;grid-template-columns:repeat(15,1fr);grid-template-rows:repeat(15,1fr);width:100%;height:100%}
.board-cell{border:1px solid #cbd5e1;position:relative;display:flex;align-items:center;justify-content:center;background:#f8fafc;font-size:11px}
.base-zone{padding:12%;display:flex;align-items:center;justify-content:center;position:relative;border:2px solid #1e293b}
.base-inner{width:100%;height:100%;background:#fff;border-radius:16%;border:3px solid rgba(0,0,0,.2);display:grid;grid-template-columns:repeat(2,1fr);grid-template-rows:repeat(2,1fr);padding:12%;gap:14%;place-items:center}
.base-spot{width:82%;height:82%;border-radius:50%;border:2px dashed rgba(0,0,0,.25);position:relative}
.center-home{grid-column:7/10;grid-row:7/10;position:relative;border:2px solid #1e293b;overflow:hidden}
#tokensLayer{position:absolute;inset:0;pointer-events:none}
.token{position:absolute;width:5.2%;height:5.2%;border-radius:50%;z-index:20;transition:left .16s cubic-bezier(.34,1.56,.64,1),top .16s cubic-bezier(.34,1.56,.64,1),transform .2s ease;transform:translate(-50%,-50%);cursor:default;border:2.5px solid #fff;box-shadow:0 4px 6px rgba(0,0,0,.45),inset 0 2px 4px rgba(255,255,255,.5)}
.token::after{content:'';position:absolute;left:22%;top:22%;width:55%;height:55%;border-radius:50%;border:1.5px solid rgba(255,255,255,.8);background:radial-gradient(circle at 30% 30%,rgba(255,255,255,.6),transparent)}
.token-RED{background:radial-gradient(circle at 35% 35%,#f87171,#dc2626 60%,#7f1d1d)}
.token-GREEN{background:radial-gradient(circle at 35% 35%,#4ade80,#16a34a 60%,#14532d)}
.token-YELLOW{background:radial-gradient(circle at 35% 35%,#facc15,#ca8a04 60%,#713f12)}
.token-BLUE{background:radial-gradient(circle at 35% 35%,#60a5fa,#2563eb 60%,#1e3a8a)}
.token.selectable{cursor:pointer;z-index:35!important;animation:pulse-ring 1.1s infinite ease-in-out}
@keyframes pulse-ring{0%,100%{box-shadow:0 0 0 0 rgba(255,255,255,.9),0 0 0 4px #0f172a;transform:translate(-50%,-56%) scale(1.12)}50%{box-shadow:0 0 0 5px #fff,0 0 0 8px #f59e0b;transform:translate(-50%,-64%) scale(1.2)}}
.dest-highlight{position:absolute;inset:12%;border-radius:50%;border:3px dashed #0f172a;background:rgba(250,204,21,.55);animation:spin-slow 4s linear infinite;pointer-events:none;z-index:15}
@keyframes spin-slow{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
.ctrl{display:flex;align-items:center;justify-content:space-between;background:#1e293b;border:1px solid #334155;border-radius:12px;padding:8px 10px;margin-top:8px;gap:8px}
.turn-dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;vertical-align:baseline}
.turn-title{font-weight:800;font-size:14px}
.turn-status{font-size:11px;color:#fcd34d;min-height:28px;margin-top:2px}
.sixes{display:flex;gap:4px;margin-top:4px;align-items:center;font-size:10px;color:#94a3b8}
.sixdot{width:9px;height:9px;border-radius:50%;background:#334155}
.sixdot.on{background:#facc15}
.dice-col{display:flex;flex-direction:column;align-items:center;gap:4px}
.dice-box{width:58px;height:58px;background:linear-gradient(145deg,#fff,#e2e8f0);border-radius:14px;box-shadow:0 6px 14px rgba(0,0,0,.35),inset 0 2px 4px #fff;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,1fr);padding:8px;gap:3px;cursor:pointer;border:3px solid #cbd5e1}
.dice-box.disabled{opacity:.55;cursor:not-allowed}
.dice-rolling{animation:shake-dice .45s infinite}
@keyframes shake-dice{0%{transform:rotate(0) scale(1)}25%{transform:rotate(-16deg) scale(1.08)}50%{transform:rotate(14deg) scale(1.1)}75%{transform:rotate(-12deg) scale(1.06)}100%{transform:rotate(0) scale(1)}}
.pip{width:100%;height:100%;border-radius:50%;background:#1e293b;opacity:0;transform:scale(.5);transition:opacity .15s,transform .15s}
.pip.active{opacity:1;transform:scale(1)}
.pip.pip-six{background:#dc2626}
.dice-label{font-size:10px;font-weight:700;color:#cbd5e1;background:#0f172a;padding:2px 8px;border-radius:20px;border:1px solid #334155}
.pchips{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:8px}
.pchip{background:#1e293b;border:2px solid #334155;border-radius:10px;padding:6px 4px;text-align:center;font-size:10px;transition:all .25s}
.pchip.active-turn{border-color:#facc15;box-shadow:0 0 0 2px #facc15}
.pchip.inactive{opacity:.4}
.pchip .dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:4px;vertical-align:baseline}
.pchip .pname{font-weight:700;font-size:11px;color:#fff;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pchip .pbadge{font-size:9px;color:#94a3b8;display:block;margin-top:1px}
.pchip .pprog{font-size:9px;letter-spacing:1px;margin-top:2px;display:block}
.logbox{background:#0b1120;border:1px solid #1e293b;border-radius:10px;margin-top:8px;padding:6px 8px;font-size:11px;max-height:64px;overflow-y:auto}
.logbox .le{padding:2px 0;border-bottom:1px solid #1e293b}
.logbox .le:last-child{border-bottom:none}
.modal{position:absolute;inset:0;background:rgba(2,6,23,.92);display:flex;align-items:center;justify-content:center;z-index:50;padding:12px;border-radius:12px}
.modal.hidden{display:none!important}
.mbox{background:#1e293b;border:1px solid #334155;border-radius:16px;max-width:380px;width:100%;padding:16px;max-height:92vh;overflow-y:auto}
.mbox h2{margin:0 0 10px;font-size:18px;font-weight:800}
.bigbtn{width:100%;padding:11px;border:none;border-radius:12px;background:linear-gradient(90deg,#f59e0b,#ea580c);color:#fff;font-weight:800;font-size:14px;cursor:pointer;margin-top:4px}
.rules-list{margin:0;padding:0;list-style:none;font-size:12px;line-height:1.5;color:#cbd5e1}
.rules-list li{margin-bottom:8px}
.wrow{display:flex;align-items:center;justify-content:space-between;background:#0f172a;padding:8px 10px;border-radius:10px;margin-bottom:6px;font-size:12px;border:1px solid #334155}
</style>
</head>
<body>
<div class="ludo-app">
  <div class="hdr">
    <div><div class="tt">ðŸ† ROYAL LUDO</div><div class="ss">Championship vs 3 Smart AI</div></div>
    <div class="hbtns">
      <button class="hbtn" onclick="toggleSound(this)" title="Sound">ðŸ”Š</button>
      <button class="hbtn" onclick="openRulesModal()" title="Rules">ðŸ“–</button>
      <button class="hbtn" onclick="startGame()" title="New Game">ðŸ”„</button>
    </div>
  </div>
  <div class="board-wrap">
    <div id="ludoGrid" class="ludo-grid"></div>
    <div id="tokensLayer"></div>
  </div>
  <div class="ctrl">
    <div style="flex:1;min-width:0">
      <div><span id="turnBadgeDot" class="turn-dot" style="background:#ef4444"></span><span id="turnPlayerTitle" class="turn-title">Red's Turn</span></div>
      <div id="turnStatusText" class="turn-status">Tap the dice to roll!</div>
      <div class="sixes"><span>6s:</span><span id="sixesIndicator" style="display:flex;gap:4px"><span class="sixdot"></span><span class="sixdot"></span><span class="sixdot"></span></span></div>
    </div>
    <div class="dice-col">
      <div id="diceElement" onclick="handleHumanRollClick()" class="dice-box" title="Roll">
        <div class="pip" id="pip-0"></div><div class="pip" id="pip-1"></div><div class="pip" id="pip-2"></div>
        <div class="pip" id="pip-3"></div><div class="pip" id="pip-4"></div><div class="pip" id="pip-5"></div>
        <div class="pip" id="pip-6"></div><div class="pip" id="pip-7"></div><div class="pip" id="pip-8"></div>
      </div>
      <span id="diceValueLabel" class="dice-label">Ready</span>
    </div>
  </div>
  <div id="playerCardsContainer" class="pchips"></div>
  <div class="logbox"><div id="gameLogContainer"></div></div>
</div>
<div id="rulesModal" class="modal hidden">
  <div class="mbox">
    <h2>ðŸ“– Ludo Rules</h2>
    <ul class="rules-list">
      <li>ðŸŽ² Roll a <b>6</b> to bring a token out of base.</li>
      <li>ðŸ” <b>6</b>, a capture, or a home goal = bonus roll. Three 6s in a row = turn lost.</li>
      <li>ðŸ’¥ Land on an enemy (non-safe square) to send them back to base.</li>
      <li>â­ Star squares and colored starts are safe zones.</li>
      <li>ðŸ† Exact roll needed to enter home. All 4 tokens home wins!</li>
    </ul>
    <button class="bigbtn" onclick="closeRulesModal()">Got It!</button>
  </div>
</div>
<div id="winnerModal" class="modal hidden">
  <div class="mbox" style="text-align:center;border:2px solid #facc15">
    <div style="font-size:44px">ðŸ†</div>
    <h2 id="winnerTitle">Red Wins!</h2>
    <p style="font-size:11px;color:#fcd34d;margin:0 0 12px">All 4 tokens reached home!</p>
    <div id="rankingsList" style="text-align:left"></div>
    <button class="bigbtn" onclick="closeWinnerModal();startGame()">Play Again</button>
  </div>
</div>
<script>
let soundEnabled=true,audioCtx=null;
function getAudioCtx(){if(!audioCtx){const A=window.AudioContext||window.webkitAudioContext;if(A)audioCtx=new A()}if(audioCtx&&audioCtx.state==='suspended')audioCtx.resume();return audioCtx}
function playTone(f,t,d,dl,v){if(!soundEnabled)return;try{const c=getAudioCtx();if(!c)return;const o=c.createOscillator(),g=c.createGain();o.type=t||'sine';o.frequency.setValueAtTime(f,c.currentTime+(dl||0));g.gain.setValueAtTime(v||.12,c.currentTime+(dl||0));g.gain.exponentialRampToValueAtTime(.001,c.currentTime+(dl||0)+(d||.08));o.connect(g);g.connect(c.destination);o.start(c.currentTime+(dl||0));o.stop(c.currentTime+(dl||0)+(d||.08))}catch(e){}}
function sfxRoll(){for(let i=0;i<5;i++)playTone(220+Math.random()*260,'triangle',.04,i*.05,.09)}
function sfxStep(){playTone(520,'sine',.06,0,.11)}
function sfxUnlock(){playTone(440,'triangle',.09,0,.14);playTone(660,'triangle',.14,.08,.14)}
function sfxCapture(){playTone(300,'sawtooth',.12,0,.15);playTone(210,'sawtooth',.18,.1,.15);playTone(140,'sawtooth',.25,.2,.18)}
function sfxHomeGoal(){playTone(523.25,'triangle',.12,0,.16);playTone(659.25,'triangle',.12,.1,.16);playTone(783.99,'triangle',.12,.2,.16);playTone(1046.5,'triangle',.3,.3,.2)}
function toggleSound(btn){soundEnabled=!soundEnabled;btn.textContent=soundEnabled?'ðŸ”Š':'ðŸ”‡'}
const MAIN_TRACK=[[6,1],[6,2],[6,3],[6,4],[6,5],[5,6],[4,6],[3,6],[2,6],[1,6],[0,6],[0,7],[0,8],[1,8],[2,8],[3,8],[4,8],[5,8],[6,9],[6,10],[6,11],[6,12],[6,13],[6,14],[7,14],[8,14],[8,13],[8,12],[8,11],[8,10],[8,9],[9,8],[10,8],[11,8],[12,8],[13,8],[14,8],[14,7],[14,6],[13,6],[12,6],[11,6],[10,6],[9,6],[8,5],[8,4],[8,3],[8,2],[8,1],[8,0],[7,0]];
const START_INDICES={RED:0,GREEN:13,YELLOW:26,BLUE:39};
const STAR_INDICES=[8,21,34,47];
const SAFE_TRACK_INDICES=new Set([0,8,13,21,26,34,39,47]);
const COLOR_ORDER=['RED','GREEN','YELLOW','BLUE'];
const PLAYER_META={
RED:{id:'RED',label:'Red',hex:'#ef4444',textColor:'#f87171',startTrackIndex:0,homeStretch:[[7,1],[7,2],[7,3],[7,4],[7,5]],goalCoord:[7,6.35],baseCoords:[[1.95,1.95],[1.95,4.05],[4.05,1.95],[4.05,4.05]],arrow:'â†’'},
GREEN:{id:'GREEN',label:'Green',hex:'#22c55e',textColor:'#4ade80',startTrackIndex:13,homeStretch:[[1,7],[2,7],[3,7],[4,7],[5,7]],goalCoord:[6.35,7],baseCoords:[[1.95,10.95],[1.95,13.05],[4.05,10.95],[4.05,13.05]],arrow:'â†“'},
YELLOW:{id:'YELLOW',label:'Yellow',hex:'#eab308',textColor:'#facc15',startTrackIndex:26,homeStretch:[[7,13],[7,12],[7,11],[7,10],[7,9]],goalCoord:[7,7.65],baseCoords:[[10.95,10.95],[10.95,13.05],[13.05,10.95],[13.05,13.05]],arrow:'â†'},
BLUE:{id:'BLUE',label:'Blue',hex:'#3b82f6',textColor:'#60a5fa',startTrackIndex:39,homeStretch:[[13,7],[12,7],[11,7],[10,7],[9,7]],goalCoord:[7.65,7],baseCoords:[[10.95,1.95],[10.95,4.05],[13.05,1.95],[13.05,4.05]],arrow:'â†‘'}};
const DICE_PIPS={1:[4],2:[0,8],3:[0,4,8],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8]};
let gameState={players:{},activeOrder:[],turnOrderIndex:0,diceValue:1,consecutiveSixes:0,phase:'WAITING_ROLL',validMoves:[],rankings:[],aiTimer:null};
function buildLudoBoardDOM(){
const grid=document.getElementById('ludoGrid');grid.innerHTML='';
const bases=[{color:'RED',col:'1 / 7',row:'1 / 7',bg:'#ef4444'},{color:'GREEN',col:'10 / 16',row:'1 / 7',bg:'#22c55e'},{color:'YELLOW',col:'10 / 16',row:'10 / 16',bg:'#eab308'},{color:'BLUE',col:'1 / 7',row:'10 / 16',bg:'#3b82f6'}];
bases.forEach(b=>{const be=document.createElement('div');be.className='base-zone';be.style.gridColumn=b.col;be.style.gridRow=b.row;be.style.backgroundColor=b.bg;const ie=document.createElement('div');ie.className='base-inner';for(let i=0;i<4;i++){const s=document.createElement('div');s.className='base-spot';ie.appendChild(s)}be.appendChild(ie);grid.appendChild(be)});
const ce=document.createElement('div');ce.className='center-home';
ce.innerHTML='<svg viewBox="0 0 100 100" style="width:100%;height:100%;display:block"><polygon points="0,0 50,50 0,100" fill="#ef4444" stroke="#1e293b" stroke-width="1.5"/><polygon points="0,0 100,0 50,50" fill="#22c55e" stroke="#1e293b" stroke-width="1.5"/><polygon points="100,0 100,100 50,50" fill="#eab308" stroke="#1e293b" stroke-width="1.5"/><polygon points="0,100 100,100 50,50" fill="#3b82f6" stroke="#1e293b" stroke-width="1.5"/><circle cx="50" cy="50" r="15" fill="#0f172a" stroke="#fff" stroke-width="2"/><text x="50" y="57" text-anchor="middle" font-size="16">ðŸ†</text></svg>';
grid.appendChild(ce);
for(let r=0;r<15;r++){for(let c=0;c<15;c++){
if((r<6&&c<6)||(r<6&&c>8)||(r>8&&c<6)||(r>8&&c>8))continue;
if(r>=6&&r<=8&&c>=6&&c<=8)continue;
const cell=document.createElement('div');cell.className='board-cell';cell.id='cell-'+r+'-'+c;cell.style.gridRow=(r+1);cell.style.gridColumn=(c+1);
COLOR_ORDER.forEach(color=>{const meta=PLAYER_META[color];meta.homeStretch.forEach(h=>{if(h[0]===r&&h[1]===c)cell.style.backgroundColor=meta.hex})});
const ti=MAIN_TRACK.findIndex(t=>t[0]===r&&t[1]===c);
if(ti!==-1){for(const color of COLOR_ORDER){if(START_INDICES[color]===ti){cell.style.backgroundColor=PLAYER_META[color].hex;cell.innerHTML='<span style="color:#fff;font-weight:800">'+PLAYER_META[color].arrow+'</span>'}}
if(STAR_INDICES.includes(ti)){cell.style.backgroundColor='#e2e8f0';cell.innerHTML='<span style="color:#475569">â˜…</span>'}}
if(r===7&&c===0)cell.innerHTML='<span style="color:#ef4444">â–¶</span>';
if(r===0&&c===7)cell.innerHTML='<span style="color:#16a34a">â–¼</span>';
if(r===7&&c===14)cell.innerHTML='<span style="color:#ca8a04">â—€</span>';
if(r===14&&c===7)cell.innerHTML='<span style="color:#2563eb">â–²</span>';
grid.appendChild(cell)}}}
function getTokenGridCoord(color,tokenIndex,step){
const meta=PLAYER_META[color];
if(step===-1)return meta.baseCoords[tokenIndex];
if(step>=0&&step<=50){const gi=(meta.startTrackIndex+step)%52;return MAIN_TRACK[gi]}
if(step>=51&&step<=55)return meta.homeStretch[step-51];
const g=meta.goalCoord,sp=(tokenIndex-1.5)*.22;
if(color==='RED'||color==='YELLOW')return[g[0]+sp,g[1]];
return[g[0],g[1]+sp]}
function getGlobalTrackIndex(color,step){if(step<0||step>50)return null;return(PLAYER_META[color].startTrackIndex+step)%52}
function renderAllTokens(){
document.querySelectorAll('.dest-highlight').forEach(el=>el.remove());
const groups={};
gameState.activeOrder.forEach(color=>{const p=gameState.players[color];p.tokens.forEach(t=>{const rc=getTokenGridCoord(color,t.index,t.step);const key=(t.step>=0&&t.step<=55)?rc[0]+','+rc[1]:'x-'+color+'-'+t.index;if(!groups[key])groups[key]=[];groups[key].push({color:color,token:t,r:rc[0],c:rc[1]})})});
if(gameState.phase==='WAITING_MOVE'){const cc=getCurrentColor(),cp=gameState.players[cc];
if(cp&&cp.type==='HUMAN'){gameState.validMoves.forEach(m=>{const dc=getTokenGridCoord(cc,m.tokenIndex,m.targetStep);const el=document.getElementById('cell-'+Math.round(dc[0])+'-'+Math.round(dc[1]));if(el&&!el.querySelector('.dest-highlight')){const h=document.createElement('div');h.className='dest-highlight';el.appendChild(h)}})}}
Object.values(groups).forEach(group=>{const n=group.length;
group.forEach((item,idx)=>{const el=document.getElementById('token-'+item.color+'-'+item.token.index);if(!el)return;
let lp=((item.c+.5)/15)*100,tp=((item.r+.5)/15)*100,sc=1;
if(n>1&&item.token.step>=0&&item.token.step<=55){sc=n===2?.85:.76;const a=(idx/n)*Math.PI*2;lp+=Math.cos(a)*1.15;tp+=Math.sin(a)*1.15}
else if(item.token.step===56)sc=.78;
el.style.left=lp+'%';el.style.top=tp+'%';el.style.transform='translate(-50%,-50%) scale('+sc+')';
const sel=gameState.phase==='WAITING_MOVE'&&getCurrentColor()===item.color&&gameState.players[item.color].type==='HUMAN'&&gameState.validMoves.some(m=>m.tokenIndex===item.token.index);
if(sel){el.classList.add('selectable');el.style.pointerEvents='auto'}else{el.classList.remove('selectable');el.style.pointerEvents='none'}})})}
function initTokensLayer(){const layer=document.getElementById('tokensLayer');layer.innerHTML='';
gameState.activeOrder.forEach(color=>{for(let i=0;i<4;i++){const el=document.createElement('div');el.id='token-'+color+'-'+i;el.className='token token-'+color;el.onclick=(function(c,ix){return function(){handleTokenClick(c,ix)}})(color,i);layer.appendChild(el)}})}
function updateDiceUI(val,rolling){
const d=document.getElementById('diceElement'),l=document.getElementById('diceValueLabel');
if(rolling){d.classList.add('dice-rolling');l.textContent='Rolling...'}else{d.classList.remove('dice-rolling');l.textContent='Rolled: '+val}
const pips=DICE_PIPS[val]||[];
for(let i=0;i<9;i++){const p=document.getElementById('pip-'+i);
if(pips.includes(i)){p.classList.add('active');if(val===6)p.classList.add('pip-six');else p.classList.remove('pip-six')}
else p.classList.remove('active','pip-six')}}
function getCurrentColor(){return gameState.activeOrder[gameState.turnOrderIndex]}
function logEvent(html){const c=document.getElementById('gameLogContainer');const e=document.createElement('div');e.className='le';e.innerHTML=html;c.insertBefore(e,c.firstChild);while(c.children.length>20)c.removeChild(c.lastChild)}
function renderPlayerCards(){
const c=document.getElementById('playerCardsContainer');c.innerHTML='';
const cur=getCurrentColor();
COLOR_ORDER.forEach(color=>{const p=gameState.players[color],meta=PLAYER_META[color];
const act=p.type!=='NONE',turn=act&&cur===color&&gameState.phase!=='GAME_OVER';
const fin=act?p.tokens.filter(t=>t.step===56).length:0;
const rk=gameState.rankings.indexOf(color);
let badge=p.type==='AI'?'ðŸ¤– AI':'ðŸ‘¤ You';
if(!act)badge='Off';else if(rk!==-1)badge='#'+(rk+1);
let prog='';for(let i=0;i<4;i++)prog+='<span style="color:'+(i<fin?meta.hex:'#334155')+'">â—</span>';
const d=document.createElement('div');
d.className='pchip'+(turn?' active-turn':'')+(!act?' inactive':'');
d.innerHTML='<span class="dot" style="background:'+meta.hex+'"></span><span class="pname">'+(act?p.name:meta.label)+'</span><span class="pbadge">'+badge+'</span><span class="pprog">'+prog+'</span>';
c.appendChild(d)})}
function updateTurnHUD(msg){
const color=getCurrentColor(),player=gameState.players[color],meta=PLAYER_META[color];
const dot=document.getElementById('turnBadgeDot');dot.style.background=meta.hex;
const tt=document.getElementById('turnPlayerTitle');tt.textContent=player.name+"'s Turn";tt.style.color=meta.textColor;
if(msg)document.getElementById('turnStatusText').textContent=msg;
const si=document.getElementById('sixesIndicator');
si.innerHTML=[0,1,2].map(i=>'<span class="sixdot'+(i<gameState.consecutiveSixes?' on':'')+'"></span>').join('');
const de=document.getElementById('diceElement');
if(gameState.phase==='WAITING_ROLL'&&player.type==='HUMAN')de.classList.remove('disabled');else de.classList.add('disabled');
renderPlayerCards()}
function computeValidMoves(color,diceVal){
const player=gameState.players[color],moves=[];
player.tokens.forEach(t=>{
if(t.step===-1){if(diceVal===6)moves.push({tokenIndex:t.index,fromStep:-1,targetStep:0})}
else if(t.step>=0&&t.step<56){const ts=t.step+diceVal;if(ts<=56)moves.push({tokenIndex:t.index,fromStep:t.step,targetStep:ts})}});
return moves}
function handleHumanRollClick(){
if(gameState.phase!=='WAITING_ROLL')return;
const color=getCurrentColor();
if(gameState.players[color].type!=='HUMAN')return;
triggerDiceRoll()}
function triggerDiceRoll(){
if(gameState.phase!=='WAITING_ROLL')return;
gameState.phase='ROLLING';
const color=getCurrentColor(),player=gameState.players[color];
sfxRoll();updateTurnHUD(player.name+' is rolling...');updateDiceUI(gameState.diceValue,true);
let ticks=0;const iv=setInterval(()=>{updateDiceUI(Math.floor(Math.random()*6)+1,true);ticks++;
if(ticks>=7){clearInterval(iv);completeDiceRoll(Math.floor(Math.random()*6)+1)}},60)}
function completeDiceRoll(v){
gameState.diceValue=v;updateDiceUI(v,false);
const color=getCurrentColor(),player=gameState.players[color],meta=PLAYER_META[color];
if(v===6)gameState.consecutiveSixes++;else gameState.consecutiveSixes=0;
logEvent('<b style="color:'+meta.textColor+'">'+player.name+'</b> rolled <b>'+v+'</b>.');
if(gameState.consecutiveSixes>=3){logEvent('<span style="color:#fb7185">Three 6s! Turn forfeited.</span>');updateTurnHUD('Three 6s â€” turn forfeited!');setTimeout(advanceToNextTurn,1100);return}
const vm=computeValidMoves(color,v);gameState.validMoves=vm;
if(vm.length===0){updateTurnHUD('Rolled '+v+' â€” no moves!');setTimeout(advanceToNextTurn,1000);return}
gameState.phase='WAITING_MOVE';renderAllTokens();
const uniq=new Set(vm.map(m=>m.fromStep));
if(player.type==='AI'){updateTurnHUD(player.name+' rolled '+v+', thinking...');
gameState.aiTimer=setTimeout(()=>{executeTokenMove(color,chooseSmartAIMove(color,vm,v))},550)}
else{if(vm.length===1||(uniq.size===1&&vm[0].fromStep===-1)){updateTurnHUD('Rolled '+v+'! Moving...');
setTimeout(()=>{if(gameState.phase==='WAITING_MOVE')executeTokenMove(color,vm[0])},420)}
else updateTurnHUD('Rolled '+v+'! Tap a glowing token.')}}
function chooseSmartAIMove(color,vm,diceVal){
let best=vm[0],bs=-Infinity;
vm.forEach(m=>{let s=0;
if(m.fromStep===-1&&m.targetStep===0)s+=95;
if(m.targetStep===56)s+=120;
if(m.fromStep<=50&&m.targetStep>=51)s+=75;
const tg=getGlobalTrackIndex(color,m.targetStep);
if(tg!==null){if(!SAFE_TRACK_INDICES.has(tg)){const en=getOpponentTokensAtGlobalIndex(color,tg);if(en.length>0)s+=140*en.length}else s+=45}
const fg=getGlobalTrackIndex(color,m.fromStep);
if(fg!==null&&SAFE_TRACK_INDICES.has(fg))s-=18;
s+=m.fromStep*.6;s+=Math.random()*4;
if(s>bs){bs=s;best=m}});
return best}
function getOpponentTokensAtGlobalIndex(myColor,gi){
const out=[];
gameState.activeOrder.forEach(oc=>{if(oc===myColor)return;
gameState.players[oc].tokens.forEach(t=>{const g=getGlobalTrackIndex(oc,t.step);if(g!==null&&g===gi)out.push({color:oc,token:t})})});
return out}
function handleTokenClick(color,ti){
if(gameState.phase!=='WAITING_MOVE')return;
if(color!==getCurrentColor())return;
if(gameState.players[color].type!=='HUMAN')return;
const m=gameState.validMoves.find(x=>x.tokenIndex===ti);
if(!m)return;
executeTokenMove(color,m)}
function executeTokenMove(color,move){
gameState.phase='ANIMATING';gameState.validMoves=[];renderAllTokens();
const player=gameState.players[color],token=player.tokens[move.tokenIndex];
if(move.fromStep===-1){token.step=0;sfxUnlock();renderAllTokens();setTimeout(()=>finalizePostMove(color,token),260);return}
const total=move.targetStep-move.fromStep;let hop=0;
const iv=setInterval(()=>{hop++;token.step=move.fromStep+hop;sfxStep();renderAllTokens();
if(hop>=total){clearInterval(iv);setTimeout(()=>finalizePostMove(color,token),220)}},155)}
function finalizePostMove(color,movedToken){
const player=gameState.players[color],meta=PLAYER_META[color];
let bonus=false;
if(movedToken.step===56){sfxHomeGoal();bonus=true;
logEvent('<b style="color:'+meta.textColor+'">'+player.name+'</b> brought a token ðŸ !');
if(player.tokens.every(t=>t.step===56)&&!gameState.rankings.includes(color)){
gameState.rankings.push(color);
logEvent('<b style="color:#facc15">ðŸ† '+player.name+' finished #'+gameState.rankings.length+'!</b>');
renderPlayerCards();showWinnerAnnouncement();return}}
const gi=getGlobalTrackIndex(color,movedToken.step);
if(gi!==null&&!SAFE_TRACK_INDICES.has(gi)){
const caps=getOpponentTokensAtGlobalIndex(color,gi);
if(caps.length>0){sfxCapture();bonus=true;
caps.forEach(v=>{v.token.step=-1;
logEvent('<b style="color:'+meta.textColor+'">'+player.name+'</b> captured <b style="color:'+PLAYER_META[v.color].textColor+'">'+gameState.players[v.color].name+'</b>! ðŸ’¥')});
renderAllTokens()}}
if(gameState.diceValue===6)bonus=true;
if(bonus){gameState.phase='WAITING_ROLL';
updateTurnHUD((gameState.diceValue===6?'Rolled 6! ':'Bonus! ')+player.name+' rolls again!');
if(player.type==='AI')gameState.aiTimer=setTimeout(triggerDiceRoll,700)}
else advanceToNextTurn()}
function advanceToNextTurn(){
if(gameState.phase==='GAME_OVER')return;
gameState.consecutiveSixes=0;
const n=gameState.activeOrder.length;
for(let i=1;i<=n;i++){const nx=(gameState.turnOrderIndex+i)%n;const cc=gameState.activeOrder[nx];
if(!gameState.rankings.includes(cc)){gameState.turnOrderIndex=nx;break}}
gameState.phase='WAITING_ROLL';renderAllTokens();
const nc=getCurrentColor(),np=gameState.players[nc];
if(np.type==='AI'){updateTurnHUD(np.name+' (AI) is up...');gameState.aiTimer=setTimeout(triggerDiceRoll,650)}
else updateTurnHUD('Your turn, '+np.name+'! Tap the dice.')}
function startGame(){
if(gameState.aiTimer)clearTimeout(gameState.aiTimer);
const np={},ao=[];
COLOR_ORDER.forEach(color=>{
const isRed=color==='RED';
np[color]={color:color,name:isRed?'You':PLAYER_META[color].label+' AI',type:isRed?'HUMAN':'AI',tokens:[0,1,2,3].map(i=>({index:i,step:-1}))};
ao.push(color)});
gameState={players:np,activeOrder:ao,turnOrderIndex:0,diceValue:6,consecutiveSixes:0,phase:'WAITING_ROLL',validMoves:[],rankings:[],aiTimer:null};
closeModal('winnerModal');document.getElementById('gameLogContainer').innerHTML='';
logEvent('<b style="color:#4ade80">Match started: You vs 3 AI!</b>');
initTokensLayer();updateDiceUI(6,false);
document.getElementById('diceValueLabel').textContent='Ready';
renderAllTokens();
updateTurnHUD('You roll first â€” tap the dice!');
}
function showWinnerAnnouncement(){
gameState.phase='GAME_OVER';
const wc=gameState.rankings[0],w=gameState.players[wc],meta=PLAYER_META[wc];
const wt=document.getElementById('winnerTitle');wt.textContent=w.name+' Wins!';wt.style.color=meta.textColor;
const st=[...gameState.activeOrder].sort((a,b)=>{
const as=gameState.players[a].tokens.reduce((x,t)=>x+t.step,0);
const bs=gameState.players[b].tokens.reduce((x,t)=>x+t.step,0);return bs-as});
document.getElementById('rankingsList').innerHTML=st.map((c,i)=>{
const p=gameState.players[c],m=PLAYER_META[c],hc=p.tokens.filter(t=>t.step===56).length;
return '<div class="wrow"><span><b style="color:#facc15">#'+(i+1)+'</b> <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:'+m.hex+'"></span> <b>'+p.name+'</b></span><span style="color:#94a3b8">'+hc+'/4 home</span></div>'}).join('');
openModal('winnerModal')}
function openModal(id){document.getElementById(id).classList.remove('hidden')}
function closeModal(id){document.getElementById(id).classList.add('hidden')}
function openRulesModal(){openModal('rulesModal')}
function closeRulesModal(){closeModal('rulesModal')}
function closeWinnerModal(){closeModal('winnerModal')}
window.addEventListener('keydown',e=>{if(e.code==='Space'){e.preventDefault();handleHumanRollClick()}});
buildLudoBoardDOM();
startGame();
</script>
</body>
</html>`;

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 2. BUBBLE POP SHOOTER (Playable Canvas Shooter inside WhatsApp)
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
const BUBBLE_HTML = wrapArcadeHtml({
  title: 'Bubble Pop Shooter',
  style: `
    canvas{width:100%;height:100%;display:block;touch-action:none}
    .bar{display:flex;align-items:center;justify-content:space-between;background:#111827;border:1px solid #1f2937;border-radius:10px;padding:7px 12px;margin-top:8px;font-size:12px}
    .dot{display:inline-block;width:16px;height:16px;border-radius:50%;vertical-align:middle;border:2px solid #fff;margin-left:4px}
  `,
  body: `
    <div class="hdr">
      <div><div class="tt">ðŸ«§ BUBBLE POP PRO</div><div class="ss">Aim, Bounce & Match 3+</div></div>
      <div class="hbtns">
        <button class="hbtn" onclick="toggleSfx(this)">ðŸ”Š</button>
        <button class="hbtn" onclick="init()">ðŸ”„</button>
      </div>
    </div>
    <div class="stats">
      <div class="stat"><div class="k">Score</div><div class="v" id="sc">0</div></div>
      <div class="stat"><div class="k">Best</div><div class="v" id="hi" style="color:#facc15">0</div></div>
      <div class="stat"><div class="k">Level</div><div class="v" id="lv" style="color:#4ade80">1</div></div>
    </div>
    <div class="stage">
      <canvas id="cv" width="360" height="360"></canvas>
      <div id="ov" class="overlay hidden">
        <div style="font-size:40px" id="ovi">ðŸ’¥</div>
        <h2 id="ovt" style="margin:6px 0">Game Over</h2>
        <p id="ovp" style="color:#94a3b8;font-size:13px;margin:0 0 10px">Score: 0</p>
        <button class="bigbtn" onclick="init()">Play Again</button>
      </div>
    </div>
    <div class="bar">
      <span>ðŸŽ¯ Drag or tap above to shoot</span>
      <span>Next:<span id="nxt" class="dot"></span></span>
    </div>
  `,
  script: `
    const cv=document.getElementById('cv'),ctx=cv.getContext('2d'),COLS=11,ROWS=11,R=15.5,DX=32.7,DY=28;
    const PAL=['#ef4444','#3b82f6','#22c55e','#facc15','#a855f7','#06b6d4'];
    let grid=[],cur=null,nxt=0,shot=null,parts=[],score=0,best=parseInt(safeGet('bp_hi','0'),10)||0,lvl=1,aim=-Math.PI/2,shots=0,over=false,raf=0;
    document.getElementById('hi').textContent=best;
    function cellXY(r,c){const off=(r%2)*DX/2;return{x:16+c*DX+off,y:18+r*DY}}
    function randColor(){const avail=[];for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++)if(grid[r]?.[c]>=0)avail.push(grid[r][c]);const u=[...new Set(avail)];return u.length?u[Math.floor(Math.random()*u.length)]:Math.floor(Math.random()*5)}
    function init(nextLv){
      if(!nextLv){score=0;lvl=1}else{lvl++}
      over=false;shot=null;parts=[];shots=0;document.getElementById('ov').classList.add('hidden');
      const cols=Math.min(PAL.length,4+Math.floor(lvl/2));
      grid=Array.from({length:ROWS},(_,r)=>Array.from({length:COLS-(r%2)},(__)=>r<Math.min(5,3+lvl)?Math.floor(Math.random()*cols):-1));
      nxt=randColor();loadNext();updateUI();if(!raf)loop();
    }
    function loadNext(){cur=nxt;nxt=randColor();document.getElementById('nxt').style.background=PAL[nxt]}
    function updateUI(){
      document.getElementById('sc').textContent=score;
      document.getElementById('lv').textContent=lvl;
      if(score>best){best=score;safeSet('bp_hi',best);document.getElementById('hi').textContent=best}
    }
    function getMatch(sr,sc,col){
      const vis=new Set([sr+','+sc]),q=[[sr,sc]],res=[];
      while(q.length){const[r,c]=q.shift();res.push([r,c]);
      const p=r%2,dirs=[[0,-1],[0,1],[-1,p-1],[-1,p],[1,p-1],[1,p]];
      for(const[dr,dc]of dirs){const nr=r+dr,nc=c+dc,k=nr+','+nc;if(nr>=0&&nr<ROWS&&nc>=0&&nc<grid[nr].length&&!vis.has(k)&&grid[nr][nc]===col){vis.add(k);q.push([nr,nc])}}}
      return res;
    }
    function dropFloating(){
      const vis=new Set(),q=[];
      for(let c=0;c<grid[0].length;c++)if(grid[0][c]>=0){vis.add('0,'+c);q.push([0,c])}
      while(q.length){const[r,c]=q.shift();const p=r%2,dirs=[[0,-1],[0,1],[-1,p-1],[-1,p],[1,p-1],[1,p]];
      for(const[dr,dc]of dirs){const nr=r+dr,nc=c+dc,k=nr+','+nc;if(nr>=0&&nr<ROWS&&nc>=0&&nc<grid[nr].length&&!vis.has(k)&&grid[nr][nc]>=0){vis.add(k);q.push([nr,nc])}}}
      let dropped=0;
      for(let r=0;r<ROWS;r++)for(let c=0;c<grid[r].length;c++)if(grid[r][c]>=0&&!vis.has(r+','+c)){const xy=cellXY(r,c);spawnParts(xy.x,xy.y,PAL[grid[r][c]]);grid[r][c]=-1;dropped++}
      return dropped;
    }
    function spawnParts(x,y,c){for(let i=0;i<6;i++){const a=Math.random()*6.28,sp=1.5+Math.random()*3;parts.push({x,y,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,c,l:24})}}
    function snapShot(){
      let br=0,bc=0,bd=1e9;
      for(let r=0;r<ROWS;r++)for(let c=0;c<grid[r].length;c++){if(grid[r][c]>=0)continue;const xy=cellXY(r,c),d=Math.hypot(shot.x-xy.x,shot.y-xy.y);if(d<bd){bd=d;br=r;bc=c}}
      grid[br][bc]=shot.col;const cl=getMatch(br,bc,shot.col);shot=null;
      if(cl.length>=3){
        cl.forEach(([r,c])=>{const xy=cellXY(r,c);spawnParts(xy.x,xy.y,PAL[grid[r][c]]);grid[r][c]=-1});
        const dr=dropFloating();score+=cl.length*15+dr*25;tone(620,'triangle',.09,0,.13);tone(840,'triangle',.12,.06,.12);
      }else{tone(260,'sine',.05,0,.09)}
      shots++;
      if(shots%6===0){
        const hasBottom=grid[ROWS-1].some(x=>x>=0);
        if(!hasBottom){const nr=Array.from({length:COLS},()=>Math.floor(Math.random()*Math.min(PAL.length,4+Math.floor(lvl/2))));grid.pop();grid.unshift(nr)}
      }
      let any=false;for(let r=0;r<ROWS;r++){for(let c=0;c<grid[r].length;c++)if(grid[r][c]>=0){any=true;if(r>=ROWS-1){endGame(false);return}}}
      updateUI();
      if(!any){tone(523,'triangle',.14,0,.16);tone(784,'triangle',.22,.12,.16);setTimeout(()=>init(true),550);return}
      loadNext();
    }
    function endGame(won){over=true;document.getElementById('ovi').textContent=won?'ðŸ†':'ðŸ’¥';document.getElementById('ovt').textContent=won?'Level Clear!':'Game Over';document.getElementById('ovp').textContent='Score: '+score;document.getElementById('ov').classList.remove('hidden')}
    function fire(px,py){
      if(over||shot)return;const r=cv.getBoundingClientRect();const x=(px-r.left)*(360/r.width),y=(py-r.top)*(360/r.height);
      const a=Math.atan2(y-336,x-180);if(a>-0.18||a<-Math.PI+0.18)return;
      aim=a;shot={x:180,y:336,vx:Math.cos(a)*9,vy:Math.sin(a)*9,col:cur};tone(360,'sine',.06,0,.1);
    }
    function updateAim(px,py){const r=cv.getBoundingClientRect();const x=(px-r.left)*(360/r.width),y=(py-r.top)*(360/r.height);const a=Math.atan2(y-336,x-180);if(a<=-0.18&&a>=-Math.PI+0.18)aim=a}
    cv.addEventListener('pointermove',e=>updateAim(e.clientX,e.clientY));
    cv.addEventListener('pointerup',e=>fire(e.clientX,e.clientY));
    function drawBall(x,y,c){const g=ctx.createRadialGradient(x-4,y-4,2,x,y,R);g.addColorStop(0,'#fff');g.addColorStop(.35,c);g.addColorStop(1,'#020617');ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,R-1,0,6.28);ctx.fill()}
    function loop(){
      ctx.fillStyle='#090d16';ctx.fillRect(0,0,360,360);
      ctx.strokeStyle='rgba(248,113,113,.35)';ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(0,308);ctx.lineTo(360,308);ctx.stroke();ctx.setLineDash([]);
      if(!shot&&!over){
        ctx.strokeStyle='rgba(255,255,255,.35)';ctx.lineWidth=2;ctx.setLineDash([5,6]);ctx.beginPath();ctx.moveTo(180,336);
        let ax=180,ay=336,dx=Math.cos(aim),dy=Math.sin(aim);
        for(let s=0;s<28;s++){ax+=dx*8;ay+=dy*8;if(ax<R||ax>360-R)dx*=-1;ctx.lineTo(ax,ay);if(ay<16)break}
        ctx.stroke();ctx.setLineDash([]);
      }
      for(let r=0;r<ROWS;r++)for(let c=0;c<grid[r].length;c++)if(grid[r][c]>=0){const xy=cellXY(r,c);drawBall(xy.x,xy.y,PAL[grid[r][c]])}
      if(shot){
        shot.x+=shot.vx;shot.y+=shot.vy;
        if(shot.x<R){shot.x=R;shot.vx*=-1;tone(300,'sine',.03,0,.06)}
        if(shot.x>360-R){shot.x=360-R;shot.vx*=-1;tone(300,'sine',.03,0,.06)}
        let hit=shot.y<=18;
        if(!hit)outer:for(let r=0;r<ROWS;r++)for(let c=0;c<grid[r].length;c++)if(grid[r][c]>=0){const xy=cellXY(r,c);if(Math.hypot(shot.x-xy.x,shot.y-xy.y)<R*1.82){hit=true;break outer}}
        if(hit)snapShot();else drawBall(shot.x,shot.y,PAL[shot.col]);
      }else if(!over){drawBall(180,336,PAL[cur])}
      parts=parts.filter(p=>{p.x+=p.vx;p.y+=p.vy;p.l--;ctx.globalAlpha=p.l/24;ctx.fillStyle=p.c;ctx.beginPath();ctx.arc(p.x,p.y,4,0,6.28);ctx.fill();ctx.globalAlpha=1;return p.l>0});
      raf=requestAnimationFrame(loop);
    }
    init();
  `
});

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 3. 2048 NEON EDITION
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
const GAME_2048_HTML = wrapArcadeHtml({
  title: '2048 Neon',
  style: `
    .g2{display:grid;grid-template-columns:repeat(4,1fr);grid-template-rows:repeat(4,1fr);gap:8px;padding:10px;width:100%;height:100%;background:#0f172a;touch-action:none}
    .c2{background:#1e293b;border-radius:10px;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:24px;transition:transform .1s,background .15s}
    .pad{display:grid;grid-template-columns:repeat(3,54px);gap:6px;justify-content:center;margin-top:8px}
    .pbtn{background:#1e293b;border:1px solid #334155;color:#fff;border-radius:10px;padding:10px 0;font-size:16px;font-weight:800;cursor:pointer}
    .pbtn:active{background:#3b82f6}
  `,
  body: `
    <div class="hdr">
      <div><div class="tt">ðŸ”¢ 2048 NEON</div><div class="ss">Swipe or Tap Arrows to Merge</div></div>
      <div class="hbtns">
        <button class="hbtn" onclick="undo()" title="Undo">â†©ï¸</button>
        <button class="hbtn" onclick="toggleSfx(this)">ðŸ”Š</button>
        <button class="hbtn" onclick="init()">ðŸ”„</button>
      </div>
    </div>
    <div class="stats">
      <div class="stat"><div class="k">Score</div><div class="v" id="sc">0</div></div>
      <div class="stat"><div class="k">Best</div><div class="v" id="hi" style="color:#facc15">0</div></div>
      <div class="stat"><div class="k">Max Tile</div><div class="v" id="mx" style="color:#4ade80">2</div></div>
    </div>
    <div class="stage" id="st">
      <div class="g2" id="g2"></div>
      <div id="ov" class="overlay hidden">
        <div style="font-size:40px" id="oi">ðŸ†</div>
        <h2 id="ot" style="margin:6px 0">You Win!</h2>
        <p id="op" style="color:#94a3b8;font-size:13px;margin:0 0 10px"></p>
        <button class="bigbtn" id="ob" onclick="cont()">Continue Playing</button>
        <button class="bigbtn" style="background:#334155" onclick="init()">New Game</button>
      </div>
    </div>
    <div class="pad">
      <div></div><button class="pbtn" onclick="move(0)">â¬†ï¸</button><div></div>
      <button class="pbtn" onclick="move(3)">â¬…ï¸</button><button class="pbtn" onclick="move(2)">â¬‡ï¸</button><button class="pbtn" onclick="move(1)">âž¡ï¸</button>
    </div>
  `,
  script: `
    const COLS={0:['#1e293b','#64748b'],2:['#334155','#f8fafc'],4:['#475569','#f8fafc'],8:['#f97316','#fff'],16:['#ea580c','#fff'],32:['#ef4444','#fff'],64:['#dc2626','#fff'],128:['#eab308','#0f172a'],256:['#facc15','#0f172a'],512:['#22c55e','#0f172a'],1024:['#06b6d4','#0f172a'],2048:['#a855f7','#fff']};
    let b=[],prev=null,score=0,prevSc=0,best=parseInt(safeGet('n2048_hi','0'),10)||0,won=false,tx=0,ty=0;
    function init(){b=Array.from({length:4},()=>[0,0,0,0]);prev=null;score=0;won=false;document.getElementById('ov').classList.add('hidden');addTile();addTile();render()}
    function addTile(){const e=[];for(let r=0;r<4;r++)for(let c=0;c<4;c++)if(!b[r][c])e.push([r,c]);if(e.length){const[r,c]=e[Math.floor(Math.random()*e.length)];b[r][c]=Math.random()<.9?2:4}}
    function render(){
      const g=document.getElementById('g2');g.innerHTML='';let mx=0;
      for(let r=0;r<4;r++)for(let c=0;c<4;c++){
        const v=b[r][c];if(v>mx)mx=v;const st=COLS[v]||['#ec4899','#fff'];
        const d=document.createElement('div');d.className='c2';d.style.background=st[0];d.style.color=st[1];
        d.style.fontSize=v>=1024?'18px':v>=128?'21px':'25px';d.textContent=v||'';g.appendChild(d);
      }
      document.getElementById('sc').textContent=score;
      document.getElementById('mx').textContent=mx;
      if(score>best){best=score;safeSet('n2048_hi',best)}
      document.getElementById('hi').textContent=best;
    }
    function slide(row){
      let arr=row.filter(Boolean),pts=0;
      for(let i=0;i<arr.length-1;i++){if(arr[i]===arr[i+1]){arr[i]*=2;pts+=arr[i];arr.splice(i+1,1)}}
      while(arr.length<4)arr.push(0);return{arr,pts};
    }
    function rot(m){return m[0].map((_,c)=>m.map(r=>r[c]).reverse())}
    function move(dir){
      const snap=b.map(r=>[...r]),scSnap=score;
      let m=b.map(r=>[...r]);
      for(let i=0;i<(dir===0?3:dir===1?2:dir===2?1:0);i++)m=rot(m);
      let gained=0;
      m=m.map(r=>{const res=slide(r);gained+=res.pts;return res.arr});
      for(let i=0;i<(dir===0?1:dir===1?2:dir===2?3:0);i++)m=rot(m);
      if(JSON.stringify(m)===JSON.stringify(b))return;
      prev=snap;prevSc=scSnap;b=m;score+=gained;
      tone(gained?520:260,'triangle',.06,0,.1);
      addTile();render();
      if(!won&&b.some(r=>r.includes(2048))){won=true;showOv('ðŸ†','2048 Reached!','Score: '+score,true);tone(784,'triangle',.25,0,.16)}
      else if(!canMove()){showOv('ðŸ’¥','Game Over','Final Score: '+score,false);tone(180,'sawtooth',.25,0,.14)}
    }
    function canMove(){for(let r=0;r<4;r++)for(let c=0;c<4;c++){if(!b[r][c])return true;if(c<3&&b[r][c]===b[r][c+1])return true;if(r<3&&b[r][c]===b[r+1][c])return true}return false}
    function undo(){if(prev){b=prev;score=prevSc;prev=null;render()}}
    function showOv(i,t,p,canCont){document.getElementById('oi').textContent=i;document.getElementById('ot').textContent=t;document.getElementById('op').textContent=p;document.getElementById('ob').style.display=canCont?'block':'none';document.getElementById('ov').classList.remove('hidden')}
    function cont(){document.getElementById('ov').classList.add('hidden')}
    const st=document.getElementById('st');
    st.addEventListener('touchstart',e=>{tx=e.touches[0].clientX;ty=e.touches[0].clientY},{passive:true});
    st.addEventListener('touchend',e=>{const dx=e.changedTouches[0].clientX-tx,dy=e.changedTouches[0].clientY-ty;if(Math.max(Math.abs(dx),Math.abs(dy))<22)return;if(Math.abs(dx)>Math.abs(dy))move(dx>0?1:3);else move(dy>0?2:0)},{passive:true});
    window.addEventListener('keydown',e=>{if(e.key==='ArrowUp')move(0);else if(e.key==='ArrowRight')move(1);else if(e.key==='ArrowDown')move(2);else if(e.key==='ArrowLeft')move(3)});
    init();
  `
});

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 4. NEON SNAKE PRO
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
const SNAKE_HTML = wrapArcadeHtml({
  title: 'Neon Snake Pro',
  style: `
    canvas{width:100%;height:100%;display:block;touch-action:none}
    .pad{display:grid;grid-template-columns:repeat(3,54px);gap:6px;justify-content:center;margin-top:8px}
    .pbtn{background:#1e293b;border:1px solid #334155;color:#fff;border-radius:10px;padding:10px 0;font-size:16px;font-weight:800;cursor:pointer}
    .pbtn:active{background:#22c55e}
  `,
  body: `
    <div class="hdr">
      <div><div class="tt">ðŸ NEON SNAKE PRO</div><div class="ss">Swipe or D-Pad â€¢ Wrap Mode</div></div>
      <div class="hbtns">
        <button class="hbtn" id="spd" onclick="cycleSpd(this)">âš¡1x</button>
        <button class="hbtn" onclick="toggleSfx(this)">ðŸ”Š</button>
        <button class="hbtn" onclick="init()">ðŸ”„</button>
      </div>
    </div>
    <div class="stats">
      <div class="stat"><div class="k">Score</div><div class="v" id="sc">0</div></div>
      <div class="stat"><div class="k">Best</div><div class="v" id="hi" style="color:#facc15">0</div></div>
      <div class="stat"><div class="k">Length</div><div class="v" id="ln" style="color:#4ade80">3</div></div>
    </div>
    <div class="stage" id="st">
      <canvas id="cv" width="360" height="360"></canvas>
      <div id="ov" class="overlay hidden">
        <div style="font-size:40px">ðŸ’€</div>
        <h2 style="margin:6px 0">Game Over!</h2>
        <p id="ovp" style="color:#94a3b8;font-size:13px;margin:0 0 10px"></p>
        <button class="bigbtn" onclick="init()">Play Again</button>
      </div>
    </div>
    <div class="pad">
      <div></div><button class="pbtn" onclick="setDir(0,-1)">â¬†ï¸</button><div></div>
      <button class="pbtn" onclick="setDir(-1,0)">â¬…ï¸</button><button class="pbtn" onclick="setDir(0,1)">â¬‡ï¸</button><button class="pbtn" onclick="setDir(1,0)">âž¡ï¸</button>
    </div>
  `,
  script: `
    const cv=document.getElementById('cv'),ctx=cv.getContext('2d'),N=18,SZ=20;
    let snake=[],dir={x:1,y:0},nd={x:1,y:0},food={},bonus=null,score=0,best=parseInt(safeGet('snk_hi','0'),10)||0,speed=115,tm=null,tx=0,ty=0,over=false;
    document.getElementById('hi').textContent=best;
    function cycleSpd(b){if(speed===115){speed=82;b.textContent='âš¡2x'}else if(speed===82){speed=145;b.textContent='ðŸ¢0.7x'}else{speed=115;b.textContent='âš¡1x'}if(tm&&!over){clearInterval(tm);tm=setInterval(tick,speed)}}
    function spawnFood(){let p;do{p={x:Math.floor(Math.random()*N),y:Math.floor(Math.random()*N)}}while(snake.some(s=>s.x===p.x&&s.y===p.y));return p}
    function init(){
      over=false;snake=[{x:8,y:9},{x:7,y:9},{x:6,y:9}];dir={x:1,y:0};nd={x:1,y:0};food=spawnFood();bonus=null;score=0;
      document.getElementById('ov').classList.add('hidden');updateUI();
      if(tm)clearInterval(tm);tm=setInterval(tick,speed);draw();
    }
    function setDir(x,y){if(dir.x===-x&&dir.y===-y)return;nd={x,y}}
    function updateUI(){
      document.getElementById('sc').textContent=score;
      document.getElementById('ln').textContent=snake.length;
      if(score>best){best=score;safeSet('snk_hi',best);document.getElementById('hi').textContent=best}
    }
    function tick(){
      dir=nd;
      const hd={x:(snake[0].x+dir.x+N)%N,y:(snake[0].y+dir.y+N)%N};
      if(snake.some(s=>s.x===hd.x&&s.y===hd.y)){
        over=true;clearInterval(tm);tone(160,'sawtooth',.25,0,.15);
        document.getElementById('ovp').textContent='Score: '+score+' â€¢ Length: '+snake.length;
        document.getElementById('ov').classList.remove('hidden');return;
      }
      snake.unshift(hd);
      if(hd.x===food.x&&hd.y===food.y){
        score+=10;tone(620,'triangle',.07,0,.12);food=spawnFood();
        if(!bonus&&Math.random()<.28)bonus={...spawnFood(),ttl:45};
        updateUI();
      }else if(bonus&&hd.x===bonus.x&&hd.y===bonus.y){
        score+=30;tone(880,'triangle',.12,0,.15);bonus=null;updateUI();
      }else snake.pop();
      if(bonus&&--bonus.ttl<=0)bonus=null;
      draw();
    }
    function draw(){
      ctx.fillStyle='#090d16';ctx.fillRect(0,0,360,360);
      ctx.strokeStyle='#111827';
      for(let i=0;i<=N;i++){ctx.beginPath();ctx.moveTo(i*SZ,0);ctx.lineTo(i*SZ,360);ctx.stroke();ctx.beginPath();ctx.moveTo(0,i*SZ);ctx.lineTo(360,i*SZ);ctx.stroke()}
      ctx.fillStyle='#ef4444';ctx.beginPath();ctx.arc(food.x*SZ+SZ/2,food.y*SZ+SZ/2,7.5,0,6.28);ctx.fill();
      if(bonus){ctx.fillStyle='#facc15';ctx.beginPath();ctx.arc(bonus.x*SZ+SZ/2,bonus.y*SZ+SZ/2,8.5,0,6.28);ctx.fill()}
      snake.forEach((s,i)=>{ctx.fillStyle=i===0?'#4ade80':i%2?'#22c55e':'#16a34a';if(ctx.roundRect){ctx.beginPath();ctx.roundRect(s.x*SZ+2,s.y*SZ+2,SZ-4,SZ-4,5);ctx.fill()}else ctx.fillRect(s.x*SZ+2,s.y*SZ+2,SZ-4,SZ-4)});
    }
    const st=document.getElementById('st');
    st.addEventListener('touchstart',e=>{tx=e.touches[0].clientX;ty=e.touches[0].clientY},{passive:true});
    st.addEventListener('touchend',e=>{const dx=e.changedTouches[0].clientX-tx,dy=e.changedTouches[0].clientY-ty;if(Math.max(Math.abs(dx),Math.abs(dy))<18)return;if(Math.abs(dx)>Math.abs(dy))setDir(dx>0?1:-1,0);else setDir(0,dy>0?1:-1)},{passive:true});
    window.addEventListener('keydown',e=>{if(e.key==='ArrowUp')setDir(0,-1);else if(e.key==='ArrowDown')setDir(0,1);else if(e.key==='ArrowLeft')setDir(-1,0);else if(e.key==='ArrowRight')setDir(1,0)});
    init();
  `
});

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 5. MINESWEEPER PRO
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
const MINES_HTML = wrapArcadeHtml({
  title: 'Minesweeper Pro',
  style: `
    .mg{display:grid;grid-template-columns:repeat(9,1fr);grid-template-rows:repeat(9,1fr);gap:3px;padding:6px;width:100%;height:100%;background:#090d16}
    .mc{background:#1e293b;border-radius:6px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:15px;cursor:pointer;border-bottom:2px solid #0f172a}
    .mc.open{background:#0f172a;border:1px solid #1e293b;cursor:default}
    .mc.mine{background:#7f1d1d}
    .mode{width:100%;padding:9px;border-radius:10px;border:1px solid #334155;background:#1e293b;color:#fff;font-weight:700;font-size:13px;margin-top:8px;cursor:pointer}
  `,
  body: `
    <div class="hdr">
      <div><div class="tt">ðŸ’£ MINESWEEPER PRO</div><div class="ss">First Tap Always Safe</div></div>
      <div class="hbtns">
        <button class="hbtn" onclick="toggleSfx(this)">ðŸ”Š</button>
        <button class="hbtn" onclick="init()">ðŸ”„</button>
      </div>
    </div>
    <div class="stats">
      <div class="stat"><div class="k">Mines Left</div><div class="v" id="ml" style="color:#fb7185">10</div></div>
      <div class="stat"><div class="k">Time</div><div class="v" id="tm">0s</div></div>
      <div class="stat"><div class="k">Wins</div><div class="v" id="wn" style="color:#4ade80">0</div></div>
    </div>
    <div class="stage">
      <div class="mg" id="mg"></div>
      <div id="ov" class="overlay hidden">
        <div style="font-size:40px" id="oi">ðŸ’£</div>
        <h2 id="ot" style="margin:6px 0">Boom!</h2>
        <p id="op" style="color:#94a3b8;font-size:13px;margin:0 0 10px"></p>
        <button class="bigbtn" onclick="init()">Play Again</button>
      </div>
    </div>
    <button class="mode" id="mbtn" onclick="toggleMode()">â›ï¸ Mode: REVEAL (Tap to Switch to ðŸš© Flag)</button>
  `,
  script: `
    const S=9,M=10,NC=['','#38bdf8','#4ade80','#f87171','#a855f7','#facc15','#2dd4bf','#f472b6','#fff'];
    let g=[],placed=false,flagMode=false,over=false,sec=0,iv=null,wins=parseInt(safeGet('ms_wn','0'),10)||0;
    document.getElementById('wn').textContent=wins;
    function toggleMode(){flagMode=!flagMode;document.getElementById('mbtn').textContent=flagMode?'ðŸš© Mode: FLAG (Tap to Switch to â›ï¸ Reveal)':'â›ï¸ Mode: REVEAL (Tap to Switch to ðŸš© Flag)'}
    function init(){
      over=false;placed=false;sec=0;if(iv)clearInterval(iv);iv=null;
      document.getElementById('tm').textContent='0s';document.getElementById('ov').classList.add('hidden');
      g=Array.from({length:S},()=>Array.from({length:S},()=>({m:false,o:false,f:false,n:0})));
      render();
    }
    function placeMines(sr,sc){
      let k=0;while(k<M){const r=Math.floor(Math.random()*S),c=Math.floor(Math.random()*S);if(!g[r][c].m&&(Math.abs(r-sr)>1||Math.abs(c-sc)>1)){g[r][c].m=true;k++}}
      for(let r=0;r<S;r++)for(let c=0;c<S;c++){let cnt=0;for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++)if(g[r+dr]?.[c+dc]?.m)cnt++;g[r][c].n=cnt}
      iv=setInterval(()=>{sec++;document.getElementById('tm').textContent=sec+'s'},1000);
    }
    function reveal(r,c){
      const x=g[r]?.[c];if(!x||x.o||x.f)return;
      x.o=true;
      if(x.n===0&&!x.m)for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++)reveal(r+dr,c+dc);
    }
    function tap(r,c){
      if(over)return;const x=g[r][c];
      if(flagMode){if(!x.o){x.f=!x.f;tone(420,'sine',.04,0,.08);render()}return}
      if(x.f)return;
      if(!placed){placed=true;placeMines(r,c)}
      if(x.m){
        over=true;clearInterval(iv);g.flat().forEach(t=>{if(t.m)t.o=true});render();
        tone(140,'sawtooth',.3,0,.18);
        document.getElementById('oi').textContent='ðŸ’¥';document.getElementById('ot').textContent='Boom!';
        document.getElementById('op').textContent='Hit a mine in '+sec+'s';document.getElementById('ov').classList.remove('hidden');return;
      }
      reveal(r,c);tone(540,'sine',.05,0,.09);render();
      if(g.flat().filter(t=>!t.m&&!t.o).length===0){
        over=true;clearInterval(iv);wins++;safeSet('ms_wn',wins);document.getElementById('wn').textContent=wins;
        tone(784,'triangle',.25,0,.16);
        document.getElementById('oi').textContent='ðŸ†';document.getElementById('ot').textContent='Cleared!';
        document.getElementById('op').textContent='Solved in '+sec+'s!';document.getElementById('ov').classList.remove('hidden');
      }
    }
    function render(){
      const mg=document.getElementById('mg');mg.innerHTML='';
      let fl=0;
      for(let r=0;r<S;r++)for(let c=0;c<S;c++){
        const x=g[r][c];if(x.f)fl++;
        const d=document.createElement('div');d.className='mc'+(x.o?' open':'')+(x.o&&x.m?' mine':'');
        if(x.o){if(x.m)d.textContent='ðŸ’£';else if(x.n){d.textContent=x.n;d.style.color=NC[x.n]}}
        else if(x.f)d.textContent='ðŸš©';
        d.onclick=()=>tap(r,c);mg.appendChild(d);
      }
      document.getElementById('ml').textContent=M-fl;
    }
    init();
  `
});

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 6. MEMORY CARD MATCH (4x4 Flip Match)
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
const MEMMATCH_HTML = wrapArcadeHtml({
  title: 'Memory Card Match',
  style: `
    .mg{display:grid;grid-template-columns:repeat(4,1fr);grid-template-rows:repeat(4,1fr);gap:8px;padding:10px;width:100%;height:100%;background:#090d16}
    .card{background:linear-gradient(145deg,#1e293b,#0f172a);border:2px solid #334155;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:28px;cursor:pointer;transition:transform .18s,background .2s}
    .card.open{background:#1d4ed8;border-color:#60a5fa;transform:scale(1.03)}
    .card.done{background:#14532d;border-color:#4ade80}
  `,
  body: `
    <div class="hdr">
      <div><div class="tt">ðŸ§  MEMORY MATCH</div><div class="ss">Find All 8 Pairs Fast!</div></div>
      <div class="hbtns">
        <button class="hbtn" onclick="toggleSfx(this)">ðŸ”Š</button>
        <button class="hbtn" onclick="init()">ðŸ”„</button>
      </div>
    </div>
    <div class="stats">
      <div class="stat"><div class="k">Moves</div><div class="v" id="mv">0</div></div>
      <div class="stat"><div class="k">Pairs</div><div class="v" id="pr" style="color:#4ade80">0/8</div></div>
      <div class="stat"><div class="k">Best Moves</div><div class="v" id="bm" style="color:#facc15">-</div></div>
    </div>
    <div class="stage">
      <div class="mg" id="mg"></div>
      <div id="ov" class="overlay hidden">
        <div style="font-size:42px">ðŸ†</div>
        <h2 style="margin:6px 0">Brilliant!</h2>
        <p id="op" style="color:#94a3b8;font-size:13px;margin:0 0 10px"></p>
        <button class="bigbtn" onclick="init()">Play Again</button>
      </div>
    </div>
  `,
  script: `
    const E=['ðŸš€','ðŸ‘‘','ðŸ’Ž','ðŸ”¥','âš¡','ðŸŽ¯','ðŸ¦','ðŸŒˆ'];
    let cards=[],open=[],lock=false,moves=0,pairs=0,best=parseInt(safeGet('mm_bm','0'),10)||0;
    if(best)document.getElementById('bm').textContent=best;
    function init(){
      moves=0;pairs=0;open=[];lock=false;document.getElementById('ov').classList.add('hidden');
      cards=[...E,...E].sort(()=>Math.random()-.5).map((v,i)=>({i,v,o:false,d:false}));
      render();
    }
    function tap(i){
      const c=cards[i];if(lock||c.o||c.d)return;
      c.o=true;open.push(c);tone(480,'sine',.05,0,.1);render();
      if(open.length===2){
        moves++;lock=true;const[a,b]=open;
        if(a.v===b.v){
          a.d=b.d=true;pairs++;open=[];lock=false;tone(740,'triangle',.14,0,.14);render();
          if(pairs===8){
            if(!best||moves<best){best=moves;safeSet('mm_bm',best);document.getElementById('bm').textContent=best}
            document.getElementById('op').textContent='Matched all 8 pairs in '+moves+' moves!';
            document.getElementById('ov').classList.remove('hidden');
          }
        }else{
          setTimeout(()=>{a.o=b.o=false;open=[];lock=false;tone(240,'sine',.06,0,.08);render()},600);
        }
      }
    }
    function render(){
      const mg=document.getElementById('mg');mg.innerHTML='';
      cards.forEach((c,i)=>{
        const d=document.createElement('div');d.className='card'+(c.d?' done':c.o?' open':'');
        d.textContent=(c.o||c.d)?c.v:'â“';d.onclick=()=>tap(i);mg.appendChild(d);
      });
      document.getElementById('mv').textContent=moves;
      document.getElementById('pr').textContent=pairs+'/8';
    }
    init();
  `
});

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 7. NEON BRICK BREAKER
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
const BRICKS_HTML = wrapArcadeHtml({
  title: 'Neon Brick Breaker',
  style: `
    canvas{width:100%;height:100%;display:block;touch-action:none}
    .ctrls{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}
    .cbtn{background:#1e293b;border:1px solid #334155;color:#fff;border-radius:10px;padding:10px;font-size:16px;font-weight:800;cursor:pointer}
  `,
  body: `
    <div class="hdr">
      <div><div class="tt">ðŸ§± BRICK BREAKER</div><div class="ss">Drag Stage or Tap L/R Paddle</div></div>
      <div class="hbtns">
        <button class="hbtn" onclick="toggleSfx(this)">ðŸ”Š</button>
        <button class="hbtn" onclick="init()">ðŸ”„</button>
      </div>
    </div>
    <div class="stats">
      <div class="stat"><div class="k">Score</div><div class="v" id="sc">0</div></div>
      <div class="stat"><div class="k">Best</div><div class="v" id="hi" style="color:#facc15">0</div></div>
      <div class="stat"><div class="k">Lives</div><div class="v" id="lv" style="color:#fb7185">â¤ï¸â¤ï¸â¤ï¸</div></div>
    </div>
    <div class="stage">
      <canvas id="cv" width="360" height="360"></canvas>
      <div id="ov" class="overlay hidden">
        <div style="font-size:40px" id="oi">ðŸ†</div>
        <h2 id="ot" style="margin:6px 0"></h2>
        <p id="op" style="color:#94a3b8;font-size:13px;margin:0 0 10px"></p>
        <button class="bigbtn" onclick="init()">Play Again</button>
      </div>
    </div>
    <div class="ctrls">
      <button class="cbtn" onpointerdown="mv=-6" onpointerup="mv=0" onpointerleave="mv=0">â¬…ï¸ LEFT</button>
      <button class="cbtn" onpointerdown="mv=6" onpointerup="mv=0" onpointerleave="mv=0">RIGHT âž¡ï¸</button>
    </div>
  `,
  script: `
    const cv=document.getElementById('cv'),ctx=cv.getContext('2d'),BC=['#ef4444','#f97316','#facc15','#22c55e','#38bdf8'];
    let px=140,pw=80,bx=180,by=290,vx=3.1,vy=-3.4,br=[],sc=0,best=parseInt(safeGet('bb_hi','0'),10)||0,lives=3,over=false,mv=0,raf=0;
    document.getElementById('hi').textContent=best;
    function init(){
      sc=0;lives=3;over=false;px=140;bx=180;by=290;vx=3.1;vy=-3.4;
      document.getElementById('ov').classList.add('hidden');
      br=[];for(let r=0;r<5;r++)for(let c=0;c<7;c++)br.push({x:12+c*49,y:28+r*22,w:44,h:15,c:BC[r],ok:true});
      updateUI();if(!raf)loop();
    }
    function updateUI(){
      document.getElementById('sc').textContent=sc;
      document.getElementById('lv').textContent='â¤ï¸'.repeat(Math.max(0,lives))||'ðŸ’€';
      if(sc>best){best=sc;safeSet('bb_hi',best);document.getElementById('hi').textContent=best}
    }
    cv.addEventListener('pointermove',e=>{if(over)return;const r=cv.getBoundingClientRect();px=Math.max(0,Math.min(360-pw,(e.clientX-r.left)*(360/r.width)-pw/2))});
    window.addEventListener('keydown',e=>{if(e.key==='ArrowLeft')mv=-6;if(e.key==='ArrowRight')mv=6});
    window.addEventListener('keyup',()=>{mv=0});
    function end(win){over=true;document.getElementById('oi').textContent=win?'ðŸ†':'ðŸ’¥';document.getElementById('ot').textContent=win?'You Cleared All Bricks!':'Game Over';document.getElementById('op').textContent='Score: '+sc;document.getElementById('ov').classList.remove('hidden')}
    function loop(){
      if(!over){
        px=Math.max(0,Math.min(360-pw,px+mv));
        bx+=vx;by+=vy;
        if(bx<7||bx>353){vx*=-1;tone(320,'sine',.03,0,.06)}
        if(by<7){vy*=-1;tone(320,'sine',.03,0,.06)}
        if(by>=326&&by<=338&&bx>=px&&bx<=px+pw&&vy>0){vy*=-1;vx=((bx-(px+pw/2))/(pw/2))*4.2;tone(480,'triangle',.05,0,.1)}
        if(by>360){lives--;updateUI();tone(160,'sawtooth',.2,0,.15);if(lives<=0)end(false);else{bx=180;by=290;vx=3.1;vy=-3.4}}
        for(const b of br){if(b.ok&&bx>b.x&&bx<b.x+b.w&&by>b.y&&by<b.y+b.h){b.ok=false;vy*=-1;sc+=20;updateUI();tone(680,'triangle',.06,0,.11);break}}
        if(br.every(b=>!b.ok)){tone(880,'triangle',.25,0,.16);end(true)}
      }
      ctx.fillStyle='#090d16';ctx.fillRect(0,0,360,360);
      br.forEach(b=>{if(b.ok){ctx.fillStyle=b.c;if(ctx.roundRect){ctx.beginPath();ctx.roundRect(b.x,b.y,b.w,b.h,4);ctx.fill()}else ctx.fillRect(b.x,b.y,b.w,b.h)}});
      ctx.fillStyle='#38bdf8';if(ctx.roundRect){ctx.beginPath();ctx.roundRect(px,332,pw,11,6);ctx.fill()}else ctx.fillRect(px,332,pw,11);
      ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(bx,by,6.5,0,6.28);ctx.fill();
      raf=requestAnimationFrame(loop);
    }
    init();
  `
});

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 8. FLAPPY NEON BIRD
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
const FLAPPY_HTML = wrapArcadeHtml({
  title: 'Flappy Neon Bird',
  style: `canvas{width:100%;height:100%;display:block;touch-action:none}`,
  body: `
    <div class="hdr">
      <div><div class="tt">ðŸ¦ FLAPPY NEON BIRD</div><div class="ss">Tap Stage or Space to Flap</div></div>
      <div class="hbtns">
        <button class="hbtn" onclick="toggleSfx(this)">ðŸ”Š</button>
        <button class="hbtn" onclick="init()">ðŸ”„</button>
      </div>
    </div>
    <div class="stats">
      <div class="stat"><div class="k">Score</div><div class="v" id="sc">0</div></div>
      <div class="stat"><div class="k">Best</div><div class="v" id="hi" style="color:#facc15">0</div></div>
      <div class="stat"><div class="k">Medal</div><div class="v" id="md">ðŸ¥š</div></div>
    </div>
    <div class="stage">
      <canvas id="cv" width="360" height="360"></canvas>
      <div id="ov" class="overlay hidden">
        <div style="font-size:42px" id="oi">ðŸ’¥</div>
        <h2 style="margin:6px 0">Crashed!</h2>
        <p id="op" style="color:#94a3b8;font-size:13px;margin:0 0 10px"></p>
        <button class="bigbtn" onclick="init()">Fly Again</button>
      </div>
    </div>
  `,
  script: `
    const cv=document.getElementById('cv'),ctx=cv.getContext('2d');
    const stars=Array.from({length:24},()=>({x:Math.random()*360,y:Math.random()*280,r:1+Math.random()*1.5}));
    let by=170,vy=0,pipes=[],sc=0,best=parseInt(safeGet('flp_hi','0'),10)||0,started=false,over=false,fr=0,raf=0;
    document.getElementById('hi').textContent=best;
    function medal(s){return s>=25?'ðŸ†':s>=15?'ðŸ¥‡':s>=8?'ðŸ¥ˆ':s>=3?'ðŸ¥‰':'ðŸ¥š'}
    function init(){by=170;vy=0;pipes=[];sc=0;started=false;over=false;fr=0;document.getElementById('ov').classList.add('hidden');updateUI();if(!raf)loop()}
    function updateUI(){document.getElementById('sc').textContent=sc;document.getElementById('md').textContent=medal(sc);if(sc>best){best=sc;safeSet('flp_hi',best);document.getElementById('hi').textContent=best}}
    function flap(){if(over)return;started=true;vy=-5.6;tone(520,'sine',.07,0,.1)}
    cv.addEventListener('pointerdown',flap);
    window.addEventListener('keydown',e=>{if(e.code==='Space'){e.preventDefault();flap()}});
    function crash(){over=true;tone(150,'sawtooth',.26,0,.16);document.getElementById('oi').textContent=medal(sc);document.getElementById('op').textContent='Score: '+sc+' â€¢ Best: '+best;document.getElementById('ov').classList.remove('hidden')}
    function loop(){
      ctx.fillStyle='#090d16';ctx.fillRect(0,0,360,360);
      ctx.fillStyle='rgba(255,255,255,.35)';stars.forEach(s=>{ctx.beginPath();ctx.arc(s.x,s.y,s.r,0,6.28);ctx.fill()});
      if(started&&!over){
        fr++;vy+=.29;by+=vy;
        if(fr%78===0)pipes.push({x:370,top:48+Math.random()*165,gap:104,ok:false});
        for(const p of pipes){
          p.x-=2.5;
          if(!p.ok&&p.x+44<90){p.ok=true;sc++;updateUI();tone(760,'triangle',.08,0,.12)}
          if(90+11>p.x&&90-11<p.x+44&&(by-11<p.top||by+11>p.top+p.gap))crash();
        }
        pipes=pipes.filter(p=>p.x>-60);
        if(by<10||by>344)crash();
      }
      ctx.fillStyle='#22c55e';pipes.forEach(p=>{ctx.fillRect(p.x,0,44,p.top);ctx.fillRect(p.x,p.top+p.gap,44,360)});
      ctx.fillStyle='#1e293b';ctx.fillRect(0,348,360,12);
      ctx.fillStyle='#facc15';ctx.beginPath();ctx.arc(90,by,12,0,6.28);ctx.fill();
      ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(95,by-3,3.5,0,6.28);ctx.fill();
      ctx.fillStyle='#f97316';ctx.beginPath();ctx.moveTo(100,by);ctx.lineTo(110,by+3);ctx.lineTo(100,by+6);ctx.fill();
      if(!started&&!over){ctx.fillStyle='#e2e8f0';ctx.font='bold 16px sans-serif';ctx.textAlign='center';ctx.fillText('TAP TO FLY!',180,235)}
      raf=requestAnimationFrame(loop);
    }
    init();
  `
});

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// GAME REGISTRY & UNIFIED LAUNCHERS
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
const INLINE_GAMES = {
  ludo: {
    id: 'ludo',
    title: 'Royal Ludo Championship',
    emoji: 'ðŸŽ²',
    html: LUDO_HTML,
    aliases: ['ludo', 'ludogame', 'ludostar', 'ludoclassic'],
    desc: 'Classic Ludo board (You vs 3 Smart AI)',
  },
  bubblepop: {
    id: 'bubblepop',
    title: 'Bubble Pop Shooter',
    emoji: 'ðŸ«§',
    html: BUBBLE_HTML,
    aliases: ['bubblepop', 'bubble', 'shooter', 'bubbleshooter'],
    desc: 'Aim, bounce & pop 3+ colored bubbles',
  },
  '2048': {
    id: '2048',
    title: '2048 Neon Edition',
    emoji: 'ðŸ”¢',
    html: GAME_2048_HTML,
    aliases: ['2048', 'puzzle2048', 'g2048', 'neon2048'],
    desc: 'Swipe & merge tiles to reach 2048',
  },
  snake: {
    id: 'snake',
    title: 'Neon Snake Pro',
    emoji: 'ðŸ',
    html: SNAKE_HTML,
    aliases: ['snake', 'snakegame'],
    desc: 'Retro neon snake with golden stars & speed modes',
  },
  mines: {
    id: 'mines',
    title: 'Minesweeper Pro',
    emoji: 'ðŸ’£',
    html: MINES_HTML,
    aliases: ['mines', 'minesweeper', 'mine'],
    desc: '9x9 classic minesweeper with flag mode',
  },
  memmatch: {
    id: 'memmatch',
    title: 'Memory Card Match',
    emoji: 'ðŸ§ ',
    html: MEMMATCH_HTML,
    aliases: ['memmatch', 'cardmatch', 'flipcard', 'flipmatch'],
    desc: '4x4 emoji memory pair challenge',
  },
  bricks: {
    id: 'bricks',
    title: 'Neon Brick Breaker',
    emoji: 'ðŸ§±',
    html: BRICKS_HTML,
    aliases: ['bricks', 'brickbreaker', 'breakout', 'arkanoid'],
    desc: 'Bounce ball & smash all neon bricks',
  },
  flappy: {
    id: 'flappy',
    title: 'Flappy Neon Bird',
    emoji: 'ðŸ¦',
    html: FLAPPY_HTML,
    aliases: ['flappy', 'flappybird', 'flap'],
    desc: 'Tap to dodge pipes & earn medals',
  },
};

function findInlineGame(query) {
  const q = String(query || '').trim().toLowerCase().replace(/^\./, '');
  if (!q) return null;
  for (const g of Object.values(INLINE_GAMES)) {
    if (g.id === q || g.aliases.includes(q)) return g;
  }
  return null;
}

async function launchInlineGame(sock, chat, msg, gameKey, botLabel = 'SIGMA MD ARCADE') {
  const game = findInlineGame(gameKey);
  if (!game) return false;

  await sock.sendPresenceUpdate('composing', chat).catch(() => {});
  await sock.sendMessage(chat, { react: { text: game.emoji, key: msg.key } }).catch(() => {});

  try {
    await sendHtmlGame(sock, chat, game.html, `${game.title}`);
    await sock.sendMessage(chat, { react: { text: 'âœ…', key: msg.key } }).catch(() => {});
    return true;
  } catch (err) {
    await sock.sendMessage(chat, { react: { text: 'âŒ', key: msg.key } }).catch(() => {});
    await sock.sendMessage(
      chat,
      { text: `âŒ *${game.title}* launch error: ${String(err?.message || err).slice(0, 80)}` },
      { quoted: msg }
    ).catch(() => {});
    return false;
  }
}

function buildArcadeHubText(prefix = '.', includeChatGames = true) {
  const inlineLines = Object.values(INLINE_GAMES)
    .map((g, i) => `â”ƒ ${i + 1}. ${g.emoji} *${g.title}* â€” \`${prefix}${g.id}\`\nâ”ƒ    _${g.desc}_`)
    .join('\n');

  const chatSection = includeChatGames
    ? `\nâ”ƒ\nâ”ƒ ðŸ’¬ *Multiplayer / Chat Games:*\nâ”ƒ â€¢ \`${prefix}ttt\` â€” Tic-Tac-Toe XO\nâ”ƒ â€¢ \`${prefix}wordguess\` â€” Word Guess\nâ”ƒ â€¢ \`${prefix}mathspeed\` â€” Math Speed Quiz\nâ”ƒ â€¢ \`${prefix}slot\` â€” Casino Slots\nâ”ƒ â€¢ \`${prefix}dice\` â€” Dice Duel`
    : '';

  return (
    `â•­â”â”â”ã€” ðŸŽ® *INLINE WHATSAPP ARCADE* ã€•â”â”â”â”ˆâŠ·\n` +
    `â”ƒ _Direct WhatsApp chat ke andar khelne wale games!_\nâ”ƒ\n` +
    `${inlineLines}${chatSection}\n` +
    `â•°â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”ˆâŠ·\n\n` +
    `ðŸ’¡ *Play karne ke liye command likhein:* \`${prefix}ludo\`, \`${prefix}2048\`, \`${prefix}snake\``
  );
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 9. INTERACTIVE INLINE PORTFOLIO (Analyzed from mrsaqib242 / mrsaqib.me)
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
const PORTFOLIO_HTML = wrapArcadeHtml({
  title: 'Muhammad Saqib â€” Portfolio',
  style: `
    .pf-hero{background:radial-gradient(circle at 85% 15%,rgba(168,85,247,.28),transparent 52%),radial-gradient(circle at 12% 80%,rgba(6,182,212,.22),transparent 55%),linear-gradient(155deg,#0f172a,#090d16);border:1px solid #334155;border-radius:14px;padding:12px;margin-bottom:8px;position:relative;overflow:hidden}
    .pf-top{display:flex;align-items:center;gap:10px}
    .pf-ava{width:52px;height:52px;border-radius:14px;background:linear-gradient(135deg,#06b6d4,#a855f7,#ec4899);display:flex;align-items:center;justify-content:center;font-weight:900;font-size:19px;color:#fff;flex-shrink:0;box-shadow:0 6px 18px rgba(168,85,247,.38);border:2px solid rgba(255,255,255,.22)}
    .pf-name{font-size:16px;font-weight:900;letter-spacing:.2px;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
    .pf-badge{font-size:9px;font-weight:800;padding:2px 7px;border-radius:999px;background:rgba(34,197,94,.16);color:#4ade80;border:1px solid rgba(34,197,94,.35)}
    .pf-role{font-size:11px;color:#38bdf8;font-weight:700;margin-top:2px}
    .pf-loc{font-size:10px;color:#94a3b8;margin-top:2px}
    .tabs{display:grid;grid-template-columns:repeat(5,1fr);gap:4px;background:#111827;border:1px solid #1f2937;border-radius:12px;padding:4px;margin-bottom:8px}
    .tbtn{background:transparent;border:none;color:#94a3b8;font-size:11px;font-weight:800;padding:7px 2px;border-radius:8px;cursor:pointer;transition:all .15s}
    .tbtn.act{background:linear-gradient(135deg,#06b6d4,#6366f1);color:#fff;box-shadow:0 4px 12px rgba(6,182,212,.25)}
    .panel{background:#0f172a;border:1px solid #1e293b;border-radius:14px;padding:10px;min-height:330px;max-height:365px;overflow-y:auto}
    .sec{display:none}.sec.act{display:block;animation:fade .18s ease}
    @keyframes fade{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
    .card{background:#111827;border:1px solid #1f2937;border-radius:11px;padding:9px 10px;margin-bottom:7px}
    .card:last-child{margin-bottom:0}
    .ct{font-size:12px;font-weight:800;color:#f8fafc;display:flex;align-items:center;justify-content:space-between;gap:6px}
    .cd{font-size:11px;color:#94a3b8;line-height:1.45;margin-top:4px}
    .pills{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}
    .pill{font-size:10px;font-weight:700;padding:3px 8px;border-radius:999px;background:#1e293b;color:#cbd5e1;border:1px solid #334155}
    .fchips{display:flex;gap:5px;overflow-x:auto;padding-bottom:6px;margin-bottom:6px}
    .fchip{background:#1e293b;border:1px solid #334155;color:#cbd5e1;border-radius:999px;padding:4px 10px;font-size:10px;font-weight:700;white-space:nowrap;cursor:pointer}
    .fchip.act{background:#06b6d4;border-color:#06b6d4;color:#0f172a}
    .pgrid{display:grid;grid-template-columns:1fr;gap:7px}
    .proj{background:linear-gradient(145deg,#111827,#0b1120);border:1px solid #1e2937;border-radius:11px;padding:9px 10px;cursor:pointer}
    .proj:active{transform:scale(.985)}
    .tag{font-size:9px;font-weight:800;padding:2px 6px;border-radius:6px;background:rgba(168,85,247,.18);color:#d8b4fe;border:1px solid rgba(168,85,247,.3)}
    .url{font-size:10px;color:#38bdf8;font-family:monospace;margin-top:4px;display:flex;align-items:center;justify-content:space-between}
    .srow{margin-bottom:8px}.slbl{display:flex;justify-content:space-between;font-size:11px;font-weight:700;margin-bottom:3px}
    .sbar{height:7px;background:#1e293b;border-radius:999px;overflow:hidden}.sfill{height:100%;border-radius:999px;background:linear-gradient(90deg,#06b6d4,#a855f7)}
    .plan{display:flex;align-items:center;justify-content:space-between;background:#111827;border:1px solid #1e2937;border-radius:11px;padding:9px 10px;margin-bottom:7px;cursor:pointer}
    .plan.hot{border-color:#06b6d4;background:linear-gradient(135deg,rgba(6,182,212,.14),#111827)}
    .price{font-size:16px;font-weight:900;color:#facc15}
    .citem{display:flex;align-items:center;justify-content:space-between;background:#111827;border:1px solid #1f2937;border-radius:11px;padding:9px 10px;margin-bottom:7px;cursor:pointer}
    .cbtn-mini{font-size:10px;font-weight:800;padding:4px 8px;border-radius:8px;background:#1e293b;color:#38bdf8;border:1px solid #334155}
    .toast{position:fixed;bottom:14px;left:50%;transform:translateX(-50%);background:#22c55e;color:#052e16;font-weight:800;font-size:11px;padding:6px 14px;border-radius:999px;box-shadow:0 8px 20px rgba(0,0,0,.45);z-index:99;display:none}
  `,
  body: `
    <div class="pf-hero">
      <div class="pf-top">
        <div class="pf-ava">MS</div>
        <div style="flex:1;min-width:0">
          <div class="pf-name">Muhammad Saqib <span class="pf-badge">â— OPEN FOR WORK</span></div>
          <div class="pf-role">Mr Saqib Â· Saqib 242 Â· Full-Stack & AI Architect</div>
          <div class="pf-loc">ðŸ“ Gojra, Faisalabad, Pakistan Â· Remote Worldwide</div>
        </div>
        <button class="hbtn" onclick="toggleSfx(this)" title="Sound">ðŸ”Š</button>
      </div>
    </div>

    <div class="stats">
      <div class="stat"><div class="k">Live Builds</div><div class="v">22+</div></div>
      <div class="stat"><div class="k">Bot Cluster</div><div class="v" style="color:#4ade80">123 Nodes</div></div>
      <div class="stat"><div class="k">Security</div><div class="v" style="color:#facc15">Zero-Trust</div></div>
    </div>

    <div class="tabs">
      <button class="tbtn act" onclick="tab('about',this)">About</button>
      <button class="tbtn" onclick="tab('proj',this)">Projects</button>
      <button class="tbtn" onclick="tab('stack',this)">Stack</button>
      <button class="tbtn" onclick="tab('plans',this)">Plans</button>
      <button class="tbtn" onclick="tab('hire',this)">Contact</button>
    </div>

    <div class="panel">
      <div id="sec-about" class="sec act">
        <div class="card">
          <div class="ct">ðŸ‘¨â€ðŸ’» Who is Mr Saqib (mrsaqib242)?</div>
          <div class="cd">Full-stack software engineer, cyber security specialist, and digital architect based in Gojra, Faisalabad. Creator of <b>MR SAQIB MD</b> (49 Main + 74 Mini nodes), <b>Sigma MD Builder</b>, <b>OwnWeb</b>, and hardened <b>Next.js 15 + Supabase RLS</b> platforms.</div>
        </div>
        <div class="card">
          <div class="ct">ðŸš€ Core Capabilities</div>
          <div class="pills">
            <span class="pill">ðŸŒ Next.js 15 & React 19</span>
            <span class="pill">ðŸ›¡ï¸ Zero-Trust Cyber Security</span>
            <span class="pill">ðŸ¤– WhatsApp MD Bot Engines</span>
            <span class="pill">ðŸ§  Gemini / Claude / RAG AI</span>
            <span class="pill">ðŸ—„ï¸ Supabase RLS & PostgreSQL</span>
            <span class="pill">ðŸ“ˆ Technical SEO & AEO</span>
          </div>
        </div>
        <div class="card">
          <div class="ct">ðŸŒ Service Regions (NDA Protected)</div>
          <div class="cd">â€¢ <b>Gojra & Faisalabad:</b> Business Web Apps, Local SEO & ERP<br>â€¢ <b>Lahore / Khi / Isb:</b> Next.js SaaS & Security Audits<br>â€¢ <b>Worldwide:</b> Custom REST APIs & Bot Automation</div>
        </div>
      </div>

      <div id="sec-proj" class="sec">
        <div class="fchips">
          <button class="fchip act" onclick="filt('all',this)">All (13)</button>
          <button class="fchip" onclick="filt('bot',this)">Bots & AI</button>
          <button class="fchip" onclick="filt('web',this)">Web & SaaS</button>
          <button class="fchip" onclick="filt('ecom',this)">E-Com</button>
          <button class="fchip" onclick="filt('tools',this)">DevTools</button>
        </div>
        <div class="pgrid" id="plist"></div>
      </div>

      <div id="sec-stack" class="sec">
        <div class="card">
          <div class="ct">âš¡ Engineering Proficiency</div>
          <div style="margin-top:8px" id="slist"></div>
        </div>
        <div class="card">
          <div class="ct">ðŸ§° AI & Frameworks Used</div>
          <div class="pills">
            <span class="pill">Next.js 15</span><span class="pill">React 19</span><span class="pill">TypeScript</span>
            <span class="pill">Tailwind CSS</span><span class="pill">Framer Motion</span><span class="pill">Node.js</span>
            <span class="pill">Express</span><span class="pill">PostgreSQL</span><span class="pill">Supabase RLS</span>
            <span class="pill">MongoDB</span><span class="pill">Python</span><span class="pill">Gemini SDK</span>
            <span class="pill">Claude</span><span class="pill">GPT-4o</span><span class="pill">Baileys v7</span>
          </div>
        </div>
      </div>

      <div id="sec-plans" class="sec">
        <div id="pllist"></div>
      </div>

      <div id="sec-hire" class="sec">
        <div id="clist"></div>
      </div>
    </div>
    <div id="toast" class="toast">Copied to clipboard!</div>
  `,
  script: `
    const PROJECTS=[
      {n:'MR SAQIB MD Bot',c:'bot',t:'123 Nodes',d:'High-speed 24/7 WhatsApp multi-device user bot (49 Main + 74 Mini nodes).',u:'https://www.mrsaqib.me/saqib-bot'},
      {n:'Sigma MD Bot Builder',c:'bot',t:'Baileys v7',d:'Hosted zero-sleep WhatsApp bot studio supporting 145+ commands.',u:'https://sigmamini.vercel.app/create'},
      {n:'Open Bazaar',c:'ecom',t:'Marketplace',d:'Full-stack buyer/seller marketplace with orders, inventory & admin dashboard.',u:'https://openbazaar.vercel.app'},
      {n:'Profit Hub',c:'web',t:'FinTech',d:'Investment analytics platform with referrals, reports & profit tracking.',u:'https://profite-hub.vercel.app'},
      {n:'MS Clothes',c:'ecom',t:'E-Commerce',d:'Premium fashion storefront with cart, wishlist & payment integration.',u:'https://ms-clothes.vercel.app'},
      {n:'PNK Group',c:'web',t:'Restaurant',d:'Digital QR menu ordering, reservations, billing & delivery admin suite.',u:'https://pnkgroup.zone.id'},
      {n:'Pro Tool Kit',c:'tools',t:'20+ Tools',d:'Developer toolkit for database utilities, encoders, validators & generators.',u:'https://protool.zone.id'},
      {n:'Saqib API Hub',c:'tools',t:'REST APIs',d:'AI ChatGPT, downloader, SIM & utility REST endpoints for developers.',u:'https://apisaqibs.vercel.app/api'},
      {n:'OwnWeb Builder',c:'web',t:'Portfolio UI',d:'Liquid Glass & Cyber Glow personal CV website builder by Saqib Visuals.',u:'https://ownweb-theta.vercel.app'},
      {n:'MS Web Learning',c:'web',t:'EdTech',d:'Interactive platform explaining internet architecture, APIs & servers.',u:'https://ms-weblearning.vercel.app'},
      {n:'Icons Lab',c:'tools',t:'UI Assets',d:'Social icon library with SVG, PNG, React & CSS ready-to-copy snippets.',u:'https://icons-lab.vercel.app'},
      {n:'Animation Hub',c:'tools',t:'Motion UI',d:'GSAP & Framer Motion UI components library with live source code.',u:'https://animationhub-gamma.vercel.app'},
      {n:'MR SAQIB Hosting',c:'web',t:'Cloud PHP',d:'Free PHP, HTML, ZIP developer web & media hosting platform.',u:'https://techai3.great-site.net'}
    ];
    const SKILLS=[
      ['Next.js 15 / React 19 / TypeScript',98],
      ['Node.js / Express / Baileys MD',97],
      ['Supabase RLS / PostgreSQL / MongoDB',95],
      ['Zero-Trust Cyber Security & OWASP',94],
      ['Gemini / Claude / RAG AI Systems',93]
    ];
    const PLANS=[
      {n:'Basic Starter',p:'$19',d:'1 Landing Page Â· Mobile Responsive Â· Contact Form'},
      {n:'Personal Website',p:'$39',d:'Up to 5 Pages Â· Cyber-Glass UI Â· WhatsApp Chat'},
      {n:'Business Website',p:'$69',d:'Up to 10 Pages Â· Visual Gallery Â· Google Maps + SEO'},
      {n:'Portfolio Pro',p:'$99',d:'Interactive Animations Â· Skills Grid Â· Resume PDF'},
      {n:'Company Website',p:'$149',d:'Unlimited Pages Â· Blog CMS Â· Enterprise Security'},
      {n:'E-Commerce Starter',p:'$249',d:'50 Products Â· Cart & Checkout Â· Payment Gateway'},
      {n:'E-Commerce Pro ðŸ”¥',p:'$399',d:'Unlimited Products Â· Analytics Â· Coupons & Wishlists',hot:true}
    ];
    const CONTACTS=[
      {k:'WhatsApp',v:'+92 347 8936242',c:'https://wa.me/923478936242'},
      {k:'Email',v:'mrsaqib242242@gmail.com',c:'mrsaqib242242@gmail.com'},
      {k:'Website',v:'www.mrsaqib.me',c:'https://www.mrsaqib.me'},
      {k:'GitHub',v:'github.com/mr-saqib-242',c:'https://github.com/mr-saqib-242'},
      {k:'Instagram',v:'@mr_saqib242',c:'https://www.instagram.com/mr_saqib242'},
      {k:'TikTok',v:'@mr_saqib_242',c:'https://www.tiktok.com/@mr_saqib_242'},
      {k:'Telegram',v:'t.me/mrsaqib242',c:'https://t.me/mrsaqib242'}
    ];
    function toast(msg){const t=document.getElementById('toast');t.textContent=msg;t.style.display='block';clearTimeout(window._tt);window._tt=setTimeout(()=>t.style.display='none',1600)}
    function cp(txt){tone(640,'triangle',.06,0,.1);try{navigator.clipboard.writeText(txt)}catch(e){}toast('Copied: '+txt)}
    function tab(id,b){tone(500,'sine',.05,0,.09);document.querySelectorAll('.tbtn').forEach(x=>x.classList.remove('act'));document.querySelectorAll('.sec').forEach(x=>x.classList.remove('act'));b.classList.add('act');document.getElementById('sec-'+id).classList.add('act')}
    function filt(cat,b){tone(460,'sine',.04,0,.08);document.querySelectorAll('.fchip').forEach(x=>x.classList.remove('act'));b.classList.add('act');renderProj(cat)}
    function renderProj(cat){
      const list=cat==='all'?PROJECTS:PROJECTS.filter(p=>p.c===cat);
      document.getElementById('plist').innerHTML=list.map(p=>'<div class="proj" onclick="cp(\\''+p.u+'\\')"><div class="ct"><span>'+p.n+'</span><span class="tag">'+p.t+'</span></div><div class="cd">'+p.d+'</div><div class="url"><span>'+p.u.replace('https://','')+'</span><span>ðŸ“‹ Tap</span></div></div>').join('');
    }
    document.getElementById('slist').innerHTML=SKILLS.map(([n,v])=>'<div class="srow"><div class="slbl"><span>'+n+'</span><span style="color:#38bdf8">'+v+'%</span></div><div class="sbar"><div class="sfill" style="width:'+v+'%"></div></div></div>').join('');
    document.getElementById('pllist').innerHTML=PLANS.map(x=>'<div class="plan'+(x.hot?' hot':'')+'" onclick="cp(\\'Hi Mr Saqib, I want info about '+x.n+' ('+x.p+')\\')"><div style="flex:1;padding-right:8px"><div class="ct">'+x.n+'</div><div class="cd">'+x.d+'</div></div><div style="text-align:right"><div class="price">'+x.p+'</div><div style="font-size:9px;color:#38bdf8">Tap to Quote</div></div></div>').join('');
    document.getElementById('clist').innerHTML=CONTACTS.map(x=>'<div class="citem" onclick="cp(\\''+x.c+'\\')"><div><div style="font-size:10px;color:#94a3b8;font-weight:700">'+x.k+'</div><div style="font-size:12px;font-weight:800;color:#fff">'+x.v+'</div></div><span class="cbtn-mini">ðŸ“‹ Copy</span></div>').join('');
    renderProj('all');
  `
});

async function launchPortfolio(sock, chat, msg, botLabel = 'MR SAQIB PORTFOLIO') {
  await sock.sendPresenceUpdate('composing', chat).catch(() => {});
  await sock.sendMessage(chat, { react: { text: 'ðŸ‘¨â€ðŸ’»', key: msg.key } }).catch(() => {});

  try {
    await sendHtmlGame(sock, chat, PORTFOLIO_HTML, 'Muhammad Saqib â€¢ Portfolio');
    await sock.sendMessage(chat, { react: { text: 'âœ…', key: msg.key } }).catch(() => {});
    return true;
  } catch (err) {
    await sock.sendMessage(chat, { react: { text: 'âŒ', key: msg.key } }).catch(() => {});
    await sock.sendMessage(
      chat,
      { text: `âŒ *Portfolio* launch error: ${String(err?.message || err).slice(0, 80)}` },
      { quoted: msg }
    ).catch(() => {});
    return false;
  }
}

module.exports = {
  INLINE_GAMES,
  PORTFOLIO_HTML,
  findInlineGame,
  sendHtmlGame,
  launchInlineGame,
  launchPortfolio,
  buildArcadeHubText,
};
