import { getGuideOff, setGuideOff } from "./storage";
import type { Lang } from "./types";

const WEIRD_ACTS = [
  "act-helicopter",
  "act-headspin",
  "act-nosegrow",
  "act-blep",
  "act-stare",
  "act-vibrate",
  "act-upsidedown",
  "act-crab",
  "act-stretch",
  "act-sleep",
  "act-dance",
  "act-detachear",
] as const;

type WeirdAct = (typeof WEIRD_ACTS)[number];
type ActName = WeirdAct | "act-chaos";
type MoodName = "idle" | "cheer" | "wave" | "calm";

const POOLS: Record<Lang, Record<string, string[]>> = {
  en: {
    hello: [
      "Ready to chart the globe? Pick any mode to begin!",
      "Every border tells a story — let us explore.",
      "No peeking mid-quiz: answers wait patiently until the end.",
    ],
    quizStart: [
      "Off we go! Trust your map instincts.",
      "Take your time — answers stay sealed until the finish.",
      "Chart steady and true!",
    ],
    q25: ["Quarter of the way through!", "A quarter down — keep that compass steady."],
    q50: ["Halfway across the atlas!", "Fifty percent complete — nice pace!"],
    q75: ["Three quarters done — final stretch ahead!", "Almost at the horizon!"],
    last: ["Last one! Bring it home.", "Final stop on this voyage!"],
    poke: [
      "Hey! Keep your eyes on the borders!",
      "At your service, cartographer!",
      "That tickles my ink lines!",
      "Ow! My three load-bearing teeth!",
      "Poke me again and I will eat Liechtenstein.",
      "Boop! You found the secret compass button (it does nothing).",
      "Whoa! Careful, my bones are just 9px SVG strokes.",
    ],
    weird: [
      "*loud ear-helicopter noises*",
      "I can smell Luxembourg from here.",
      "My three teeth pick up shortwave radio.",
      "Do not ask what happened to my torso in 1997.",
      "Quickly, act normal—Wait, I forgot how.",
      "My spine is legally classified as a slinky.",
      "Sometimes I flip upside down to see Australia better.",
      "Sniffing for Vatican City... *aggressive triangle nose noises*",
      "Hold on, tuning my left ear to 104.7 FM.",
      "Crab mode activated. Nobody panic.",
      "I drank fourteen espressos and now I vibrate in 4K.",
      "*mlem* ...sorry, forgot to put my tongue away.",
    ],
    chaos: [
      "TOO MUCH POKE!! MAXIMUM INK OVERDRIVE!!",
      "ABORT! MY GEOMETRY IS UNRAVELING!!",
      "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA!!",
      "YOU ACTIVATED ALL THREE TEETH AT ONCE!!",
    ],
    pass: ["Stamp earned! Splendid mastery!", "Passed with flying colours!"],
    fail: [
      "Almost there — one more pass will lock it in.",
      "Good reconnaissance! Review the misses and try again.",
    ],
    great: [
      "Remarkable score! True atlas mastery.",
      "Ninety-plus! Your mental globe is razor sharp.",
    ],
    good: [
      "Solid voyage! A quick look at the misses will polish it.",
      "Well navigated!",
    ],
    keep: [
      "Every map run builds memory — check the tips below!",
      "Keep charting! Practice turns guesses into landmarks.",
    ],
    satFail: ["Satellite tiles could not load — back to illustrated parchment!"],
    learn: [
      "Study the shapes and tips, then take the mini test.",
      "Pick a region to chart lesson by lesson.",
    ],
    hub: [
      "Capitals or area codes — which puzzle today?",
      "Plenty of territory to master here.",
    ],
    lessonOpen: [
      "Click each flag to glide across the map.",
      "Read each tip before jumping into the mini test!",
    ],
    quizDone: [
      "Duel complete! Check the standings and round log.",
      "What a clash across the atlas!",
    ],
  },
  ja: {
    hello: [
      "世界地図の旅へ出発しましょう！好きなモードを選んでね。",
      "クイズ中は正誤を隠したまま、最後にまとめて分析します。",
      "国境線の形を覚えると、世界がぐっと近くなりますよ。",
    ],
    quizStart: [
      "スタート！直感と地図の記憶を信じて。",
      "答えは最後まで秘密です。落ち着いて進めましょう！",
      "いいペースでいきましょう！",
    ],
    q25: ["4分の1クリア！順調です。", "1/4を通過しました。その調子！"],
    q50: ["ちょうど折り返し地点！", "半分クリア！集中していきましょう。"],
    q75: ["4分の3完了！ゴールが見えてきました。", "あと少しで完走です！"],
    last: ["いよいよラスト1問！", "最後の目的地です！"],
    poke: [
      "おっと、地図から目を離さないで！",
      "インクの輪郭がくすぐったいです！",
      "いたっ！前歯3本が震えました！",
      "もう一回つついたらリヒテンシュタイン食べちゃいますよ。",
      "僕の骨はただの9pxの線なんです、やさしくして…！",
      "ぷにっ！（※ただの線画です）",
    ],
    weird: [
      "※耳ヘリコプター起動中※ ブォォォン…",
      "ここからルクセンブルクの匂いがします。",
      "この3本の歯、実はFMラジオを受信できます。",
      "オーストラリアがよく見えるように逆さまになってみました。",
      "バチカン市国の気配を嗅ぎ取っています…（三角鼻ピクピク）",
      "背骨がバネ製なのでたまに伸びます。",
      "カニ歩きモード発動。誰も慌てないでください。",
      "エスプレッソ14杯飲んだので超高速振動中です。",
      "あっ、舌しまい忘れてました…ﾍﾞｰ",
      "左耳で宇宙からの電波を受信中…ﾋﾟﾋﾟﾋﾟ",
    ],
    chaos: [
      "つつきすぎ！！インクが崩壊する！！",
      "助けて！！前歯3本が共鳴してる！！",
      "うわあああああああああ！！",
      "回転が止まらないいいい！！",
    ],
    pass: ["見事合格！スタンプ獲得です！", "素晴らしい習熟度ですね！"],
    fail: [
      "惜しい！間違えたところを見直して再挑戦しましょう。",
      "あと少しです。復習すれば次はきっと合格できます！",
    ],
    great: [
      "90%以上の圧巻スコア！世界地図が頭に入っていますね。",
      "お見事！完璧に近いナビゲーションです。",
    ],
    good: [
      "いい調子です！ミスした国を確認すればさらに盤石に。",
      "ナイスチャレンジ！",
    ],
    keep: [
      "繰り返すほど記憶に定着します。ヒントも活用しましょう！",
      "一歩ずつ着実に覚えられていますよ！",
    ],
    satFail: ["衛星写真を読み込めなかったため、イラスト地図に戻しました。"],
    learn: [
      "ヒントと地図の位置関係を確認してからミニテストへ！",
      "地域ごとに少しずつマスターしましょう。",
    ],
    hub: [
      "世界の首都とアメリカの市外局番、どちらに挑みますか？",
      "新しい知識を増やしましょう！",
    ],
    lessonOpen: [
      "国旗をクリックすると地図がその国へ移動します。",
      "すべての国を確認してからミニテストに挑戦！",
    ],
    quizDone: [
      "対戦お疲れさまでした！結果とラウンド履歴をチェックしよう。",
      "白熱の地理デュエルでしたね！",
    ],
  },
};

const ACT_DURATIONS: Record<WeirdAct, number> = {
  "act-helicopter": 1700,
  "act-headspin": 1400,
  "act-nosegrow": 1500,
  "act-blep": 1700,
  "act-stare": 2000,
  "act-vibrate": 1200,
  "act-upsidedown": 1800,
  "act-crab": 1800,
  "act-stretch": 1500,
  "act-sleep": 2200,
  "act-dance": 1800,
  "act-detachear": 1600,
};

const ACT_LINES: Record<WeirdAct, { en: string; ja: string }> = {
  "act-helicopter": { en: "*loud ear-helicopter noises*", ja: "※耳ヘリコプター起動中※ ブォォォン…" },
  "act-headspin": { en: "Hold on, recalibrating my neck.", ja: "ちょっと首のネジ巻き直しますね。" },
  "act-nosegrow": { en: "Sniffing for Vatican City...", ja: "バチカン市国の匂いがする…！" },
  "act-blep": { en: "*mlem* ...forgot to put my tongue away.", ja: "あっ、舌しまい忘れてました…ﾍﾞｰ" },
  "act-stare": { en: "I know where Andorra is. Do you?", ja: "アンドラの場所、ちゃんと覚えてますよね…？" },
  "act-vibrate": { en: "I drank 14 espressos and now vibrate in 4K.", ja: "エスプレッソ14杯で超高速振動中です。" },
  "act-upsidedown": { en: "Flipping upside down to check Antarctica.", ja: "南極が見やすいように逆さまになりますね。" },
  "act-crab": { en: "Crab mode activated. Nobody panic.", ja: "カニ歩きモード発動。誰も慌てないで。" },
  "act-stretch": { en: "My spine is legally a slinky.", ja: "背骨がバネなのでたまに伸びます。" },
  "act-sleep": { en: "Zzz... dreaming of Tuvalu... Zzz", ja: "Zzz…ツバルの夢を見てます…Zzz" },
  "act-dance": { en: "Unprompted stick-figure boogie!", ja: "突然の棒人間ダンスタイム！" },
  "act-detachear": { en: "Tuning my left ear to 104.7 FM.", ja: "左耳でFMラジオ受信中…ﾋﾟﾋﾟﾋﾟ" },
};

export class MascotGuide {
  private bubbleTimer: number | null = null;
  private idleTimer: number | null = null;
  private moodTimer: number | null = null;
  private actTimer: number | null = null;
  private actRaf: number | null = null;
  private bubbleRaf: number | null = null;
  private activeAct: ActName | null = null;
  private lastAct: WeirdAct | null = null;
  private pokeTimes: number[] = [];
  private destroyed = false;
  private getLang: () => Lang;
  private root: HTMLDivElement;
  private bubble: HTMLDivElement;
  private charBtn: HTMLDivElement;
  private hideBtn: HTMLButtonElement;
  private svg: SVGSVGElement;
  private restoreBtn: HTMLButtonElement;

  constructor(getLang: () => Lang) {
    this.getLang = getLang;
    this.root = document.createElement("div");
    this.root.className = "mascot-dock";

    this.bubble = document.createElement("div");
    this.bubble.className = "mascot-bubble";
    this.root.appendChild(this.bubble);

    this.charBtn = document.createElement("div");
    this.charBtn.className = "mascot-wrap";

    this.hideBtn = document.createElement("button");
    this.hideBtn.type = "button";
    this.hideBtn.className = "mascot-hide";
    this.hideBtn.textContent = "–";
    this.hideBtn.title = "Hide guide";
    this.hideBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.setHidden(true);
    });
    this.charBtn.appendChild(this.hideBtn);

    this.svg = this.buildSvg();
    this.charBtn.appendChild(this.svg);
    this.charBtn.addEventListener("mouseenter", () => {
      this.root.classList.add("is-hovered");
    });
    this.charBtn.addEventListener("mouseleave", () => {
      this.root.classList.remove("is-hovered");
    });
    this.charBtn.addEventListener("click", () => {
      const now = Date.now();
      this.pokeTimes = this.pokeTimes.filter((ts) => now - ts < 1600);
      this.pokeTimes.push(now);
      if (this.pokeTimes.length >= 4) {
        this.pokeTimes = [];
        this.triggerChaos();
        return;
      }
      const act = this.pickRandomAct();
      this.playAct(act);
      if (Math.random() < 0.55) this.say("poke");
      else this.sayActOrWeird(act);
    });

    this.restoreBtn = document.createElement("button");
    this.restoreBtn.type = "button";
    this.restoreBtn.className = "mascot-restore";
    this.restoreBtn.textContent = getLang() === "ja" ? "ガイド" : "Guide";
    this.restoreBtn.addEventListener("click", () => {
      this.setHidden(false);
      this.playAct("act-dance");
      this.say("hello");
    });

    this.root.appendChild(this.charBtn);
    this.root.appendChild(this.restoreBtn);
    document.body.appendChild(this.root);

    this.setHidden(getGuideOff(), false);
    this.scheduleIdle();
  }

  destroy(): void {
    this.destroyed = true;
    this.clearActiveAct();
    if (this.bubbleTimer) window.clearTimeout(this.bubbleTimer);
    if (this.idleTimer) window.clearTimeout(this.idleTimer);
    if (this.moodTimer) window.clearTimeout(this.moodTimer);
    if (this.bubbleRaf !== null) cancelAnimationFrame(this.bubbleRaf);
    this.root.remove();
  }

  private buildSvg(): SVGSVGElement {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "60 -50 1120 860");
    svg.setAttribute("class", "mascot-svg");
    svg.setAttribute("aria-hidden", "true");
    svg.innerHTML = `
      <g class="m-body">
        <g class="m-leg-l">
          <path d="M505,595 L488,735 C454,734 452,762 486,761 C506,760 506,740 488,735"
            fill="#fffdf4" stroke="#1d1710" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
        </g>
        <g class="m-leg-r">
          <path d="M695,590 L692,728 L724,690 M692,728 C684,752 706,756 716,742 C722,732 704,724 692,728"
            fill="#fffdf4" stroke="#1d1710" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
        </g>
        <g class="m-arm-l">
          <path d="M378,472 C295,468 205,456 128,446"
            fill="none" stroke="#1d1710" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
        </g>
        <g class="m-arm-r">
          <path d="M858,478 C938,476 1020,468 1098,452"
            fill="none" stroke="#1d1710" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
        </g>
        <path class="m-torso" d="M488,358 C430,388 368,476 372,542 C376,605 510,632 630,628 C765,624 872,580 862,498 C852,422 745,368 666,356 Z"
          fill="#fffdf4" stroke="#1d1710" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
        <g class="m-head">
          <g class="m-ear-l">
            <path d="M428,152 C382,98 292,108 248,168 C236,190 266,216 274,236 C282,272 316,308 386,294"
              fill="#fffdf4" stroke="#1d1710" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
            <g class="m-waves">
              <path d="M212,175 C192,195 194,230 218,248" fill="none" stroke="#124076" stroke-width="7" stroke-linecap="round"/>
              <path d="M174,152 C142,188 146,246 184,276" fill="none" stroke="#124076" stroke-width="7" stroke-linecap="round"/>
            </g>
          </g>
          <g class="m-ear-r">
            <path d="M706,144 C758,108 836,134 854,200 C862,238 832,278 726,268"
              fill="#fffdf4" stroke="#1d1710" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
          </g>
          <g class="m-spin-lines">
            <ellipse cx="330" cy="195" rx="110" ry="26" fill="none" stroke="#1d1710" stroke-width="5" stroke-dasharray="28 18" opacity="0.65"/>
            <ellipse cx="785" cy="195" rx="110" ry="26" fill="none" stroke="#1d1710" stroke-width="5" stroke-dasharray="28 18" opacity="0.65"/>
          </g>
          <path d="M538,42 C464,46 404,116 392,196 C380,264 422,334 504,362 C572,384 654,376 694,330 C732,286 734,198 712,134 C688,68 612,38 538,42 Z"
            fill="#fffdf4" stroke="#1d1710" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
          <path class="m-brow" d="M482,126 Q574,120 662,130"
            fill="none" stroke="#1d1710" stroke-width="6" stroke-linecap="round"/>
          <g class="m-eyes">
            <ellipse class="m-eye-l" cx="532" cy="156" rx="15" ry="14" fill="#1d1710"/>
            <ellipse class="m-eye-r" cx="636" cy="156" rx="15" ry="14" fill="#1d1710"/>
          </g>
          <g class="m-googly">
            <circle cx="532" cy="154" r="24" fill="#fffdf4" stroke="#1d1710" stroke-width="6"/>
            <circle class="m-pupil-l" cx="524" cy="148" r="9" fill="#1d1710"/>
            <circle cx="636" cy="154" r="24" fill="#fffdf4" stroke="#1d1710" stroke-width="6"/>
            <circle class="m-pupil-r" cx="645" cy="160" r="9" fill="#1d1710"/>
          </g>
          <g class="m-dizzy">
            <path d="M532,156 m-16,0 a16,16 0 1,0 32,0 a11,11 0 1,0 -22,0 a6,6 0 1,0 12,0"
              fill="none" stroke="#1d1710" stroke-width="5" stroke-linecap="round"/>
            <path d="M636,156 m-16,0 a16,16 0 1,0 32,0 a11,11 0 1,0 -22,0 a6,6 0 1,0 12,0"
              fill="none" stroke="#1d1710" stroke-width="5" stroke-linecap="round"/>
          </g>
          <g class="m-sleepy">
            <path d="M512,158 Q532,172 552,158" fill="none" stroke="#1d1710" stroke-width="7" stroke-linecap="round"/>
            <path d="M616,158 Q636,172 656,158" fill="none" stroke="#1d1710" stroke-width="7" stroke-linecap="round"/>
          </g>
          <path class="m-tongue" d="M598,274 C598,348 656,350 658,282 C658,268 640,264 628,272"
            fill="#e9847f" stroke="#1d1710" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
          <g class="m-teeth">
            <path d="M508,252 C504,296 540,302 560,276"
              fill="#fffdf4" stroke="#1d1710" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M564,268 L560,298 C596,308 634,306 654,298 L652,268"
              fill="#fffdf4" stroke="#1d1710" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M656,266 C664,298 696,294 702,258 L698,236"
              fill="#fffdf4" stroke="#1d1710" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
          </g>
          <path class="m-grin" d="M488,214 C508,284 662,286 716,214"
            fill="none" stroke="#1d1710" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
          <g class="m-nose">
            <path d="M562,248 L592,158 L602,248"
              fill="#fffdf4" stroke="#1d1710" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
            <circle cx="577" cy="242" r="3.5" fill="#1d1710"/>
            <circle cx="591" cy="242" r="3.5" fill="#1d1710"/>
          </g>
          <path class="m-sweat" d="M708,92 C700,114 694,126 704,136 C714,144 724,134 720,118 Z"
            fill="#9cd2e6" stroke="#1d1710" stroke-width="5" stroke-linejoin="round"/>
          <g class="m-stars">
            <path d="M415,32 L423,50 L442,52 L427,64 L431,82 L415,72 L399,82 L403,64 L388,52 L407,50 Z"
              fill="#f3c552" stroke="#1d1710" stroke-width="4" stroke-linejoin="round"/>
            <path d="M745,18 L751,32 L766,34 L754,44 L758,58 L745,50 L732,58 L736,44 L724,34 L739,32 Z"
              fill="#f3c552" stroke="#1d1710" stroke-width="4" stroke-linejoin="round"/>
          </g>
          <g class="m-zzz">
            <path d="M726,84 L758,84 L726,118 L758,118" fill="none" stroke="#1d1710" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M778,34 L820,34 L778,76 L820,76" fill="none" stroke="#1d1710" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
          </g>
        </g>
        <g class="m-excl">
          <path d="M265,35 L285,110 M292,135 L294,141" stroke="#124076" stroke-width="10" stroke-linecap="round"/>
          <path d="M925,35 L905,110 M898,135 L896,141" stroke="#124076" stroke-width="10" stroke-linecap="round"/>
          <path d="M575,-35 L575,20 M575,40 L575,44" stroke="#124076" stroke-width="10" stroke-linecap="round"/>
        </g>
      </g>
    `;
    return svg;
  }

  private pickRandomAct(): WeirdAct {
    const pool = WEIRD_ACTS.filter((a) => a !== this.lastAct);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    this.lastAct = pick;
    return pick;
  }

  private clearActiveAct(): void {
    if (this.actRaf !== null) {
      cancelAnimationFrame(this.actRaf);
      this.actRaf = null;
    }
    if (this.activeAct) {
      this.root.classList.remove(this.activeAct);
      this.activeAct = null;
    }
    if (this.actTimer) {
      window.clearTimeout(this.actTimer);
      this.actTimer = null;
    }
  }

  playAct(act: ActName, customDurationMs?: number): void {
    if (this.root.classList.contains("is-off")) return;
    this.clearActiveAct();
    this.activeAct = act;
    const dur =
      customDurationMs ?? (act === "act-chaos" ? 2400 : ACT_DURATIONS[act]);
    this.actRaf = requestAnimationFrame(() => {
      this.actRaf = null;
      if (this.destroyed || this.activeAct !== act) return;
      this.root.classList.add(act);
      this.actTimer = window.setTimeout(() => {
        this.root.classList.remove(act);
        if (this.activeAct === act) this.activeAct = null;
        this.actTimer = null;
      }, dur);
    });
  }

  private triggerChaos(): void {
    this.playAct("act-chaos", 2400);
    this.say("chaos");
  }

  private sayActOrWeird(act: WeirdAct): void {
    const lang = this.getLang();
    const mapped = ACT_LINES[act];
    if (mapped && Math.random() < 0.7) this.showBubble(mapped[lang]);
    else this.say("weird");
  }

  setHidden(off: boolean, persist = true): void {
    this.root.classList.toggle("is-off", off);
    if (persist) setGuideOff(off);
    if (off) {
      this.clearActiveAct();
      this.hideBubble();
    }
  }

  updateLang(lang: Lang): void {
    this.restoreBtn.textContent = lang === "ja" ? "ガイド" : "Guide";
    this.hideBtn.title = lang === "ja" ? "ガイドを隠す" : "Hide guide";
  }

  say(kind: string): void {
    if (this.root.classList.contains("is-off")) return;
    const list = POOLS[this.getLang()][kind] || POOLS.en[kind];
    if (!list?.length) return;
    const msg = list[Math.floor(Math.random() * list.length)];
    this.showBubble(msg);
  }

  sayText(text: string): void {
    if (this.root.classList.contains("is-off")) return;
    this.showBubble(text);
  }

  private showBubble(msg: string): void {
    this.bubble.textContent = msg;
    this.bubble.classList.remove("show");
    if (this.bubbleRaf !== null) cancelAnimationFrame(this.bubbleRaf);
    this.bubbleRaf = requestAnimationFrame(() => {
      this.bubbleRaf = null;
      if (!this.destroyed) this.bubble.classList.add("show");
    });
    if (this.bubbleTimer) window.clearTimeout(this.bubbleTimer);
    this.bubbleTimer = window.setTimeout(() => {
      this.hideBubble();
    }, 3800);
  }

  private hideBubble(): void {
    if (this.bubbleRaf !== null) {
      cancelAnimationFrame(this.bubbleRaf);
      this.bubbleRaf = null;
    }
    this.bubble.classList.remove("show");
  }

  setMood(mood: MoodName, durationMs = 2400): void {
    this.root.classList.remove("mood-cheer", "mood-wave", "mood-calm");
    if (mood !== "idle") {
      this.clearActiveAct();
      this.root.classList.add(`mood-${mood}`);
    }
    if (this.moodTimer) window.clearTimeout(this.moodTimer);
    if (mood !== "idle" && durationMs > 0) {
      this.moodTimer = window.setTimeout(() => {
        this.root.classList.remove("mood-cheer", "mood-wave", "mood-calm");
      }, durationMs);
    }
  }

  private scheduleIdle(): void {
    if (this.destroyed) return;
    const delay = 2400 + Math.random() * 2600;
    this.idleTimer = window.setTimeout(() => {
      if (this.destroyed) return;
      if (
        !document.hidden &&
        !this.root.classList.contains("is-off") &&
        !this.root.classList.contains("mood-cheer") &&
        !this.root.classList.contains("mood-wave") &&
        !this.activeAct
      ) {
        const pick = this.pickRandomAct();
        this.playAct(pick);
        if (!this.bubble.classList.contains("show") && Math.random() < 0.35) {
          this.sayActOrWeird(pick);
        }
      }
      this.scheduleIdle();
    }, delay);
  }
}
