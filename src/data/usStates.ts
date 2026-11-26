import type { UsStateItem, UsStateLesson, UsStateRegion } from "../types.ts";

export const US_STATE_REGIONS: UsStateRegion[] = [
  { id: "ne", en: "Northeast", ja: "北東部", states: ["ME", "NH", "VT", "MA", "RI", "CT", "NY", "NJ", "PA"] },
  { id: "mw", en: "Midwest", ja: "中西部", states: ["OH", "IN", "IL", "MI", "WI", "MN", "IA", "MO", "ND", "SD", "NE", "KS"] },
  { id: "so", en: "South", ja: "南部", states: ["DE", "MD", "DC", "VA", "WV", "NC", "SC", "GA", "FL", "KY", "TN", "AL", "MS", "AR", "LA", "OK", "TX"] },
  { id: "we", en: "West", ja: "西部", states: ["MT", "ID", "WY", "CO", "NM", "AZ", "UT", "NV", "WA", "OR", "CA", "AK", "HI"] },
];

export const US_STATES: UsStateItem[] = `
ME|Maine|メイン州|Augusta|オーガスタ|ne|Augusta sits inland on the Kennebec River — not Portland (the largest city).|最大都市ポートランドではなく内陸のオーガスタが州都。|
NH|New Hampshire|ニューハンプシャー州|Concord|コンコード|ne|Concord sits north of Manchester along the Merrimack River.|最大都市マンチェスターの北、メリマック川沿いのコンコードが州都。|
VT|Vermont|バーモント州|Montpelier|モントピリア|ne|Smallest US state capital by population; named after Montpellier in France.|全米で最も人口が少ない州都（フランスの都市名に由来）。|
MA|Massachusetts|マサチューセッツ州|Boston|ボストン|ne|One of the few state capitals that is also the state's largest city.|州都であり州最大の都市でもある代表的都市。|
RI|Rhode Island|ロードアイランド州|Providence|プロビデンス|ne|Founded by Roger Williams at the head of Narragansett Bay.|ナラガンセット湾奥に位置する州最大都市プロビデンス。|
CT|Connecticut|コネチカット州|Hartford|ハートフォード|ne|Insurance capital of the US, midway between New York and Boston.|ニューヨークとボストンの中間に位置する保険業の中心地。|
NY|New York|ニューヨーク州|Albany|オールバニ|ne|Upstream on the Hudson River — not New York City.|NYCではなくハドソン川上流のオールバニが州都。|
NJ|New Jersey|ニュージャージー州|Trenton|トレントン|ne|On the Delaware River across from Pennsylvania — site of Washington's 1776 crossing.|デラウェア川沿いにあり、独立戦争の古戦場としても有名。|
PA|Pennsylvania|ペンシルベニア州|Harrisburg|ハリスバーグ|ne|Central Susquehanna River city — neither Philadelphia nor Pittsburgh.|フィラデルフィアでもピッツバーグでもなく中央部のハリスバーグ。|
OH|Ohio|オハイオ州|Columbus|コロンバス|mw|Centered right in the middle of Ohio, named after Christopher Columbus.|州のほぼ中央に位置し、州最大の都市でもある。|
IN|Indiana|インディアナ州|Indianapolis|インディアナポリス|mw|"Indiana" + Greek "polis" (city), famous for the Indy 500.|州名にギリシャ語の「都市(ポリス)」をつけた名前で覚えやすい。|
IL|Illinois|イリノイ州|Springfield|スプリングフィールド|mw|Central Illinois home of Abraham Lincoln — not Chicago.|シカゴではなくリンカーンゆかりの中部スプリングフィールド。|
MI|Michigan|ミシガン州|Lansing|ランシング|mw|Mid-peninsula college/auto city — not Detroit.|デトロイトではなくミシガン半島中央部のランシング。|
WI|Wisconsin|ウィスコンシン州|Madison|マディソン|mw|Built on an isthmus between Lakes Mendota and Monona — not Milwaukee.|ミルウォーキーではなく、湖に挟まれた大学都市マディソン。|
MN|Minnesota|ミネソタ州|Saint Paul|セントポール|mw|Forms the Twin Cities with Minneapolis across the Mississippi River.|ミネアポリスと「双子都市」をなすセントポールが州都。|St. Paul;St Paul
IA|Iowa|アイオワ州|Des Moines|デモイン|mw|Largest city and capital in central Iowa (French: "of the monks").|州中央部に位置する州最大都市デモイン。|
MO|Missouri|ミズーリ州|Jefferson City|ジェファーソンシティ|mw|Named for Thomas Jefferson on the Missouri River — neither St. Louis nor Kansas City.|セントルイスでもカンザスシティでもなくジェファーソンシティ。|
ND|North Dakota|ノースダコタ州|Bismarck|ビスマーク|mw|Named after German Chancellor Otto von Bismarck on the Missouri River.|ドイツ宰相ビスマルクに由来するミシシッピ川支流ミズーリ川沿いの州都。|
SD|South Dakota|サウスダコタ州|Pierre|ピア|mw|Pronounced "Peer" — sits near the geographic center of South Dakota.|発音は「ピア」。州のほぼ中央に位置する。|
NE|Nebraska|ネブラスカ州|Lincoln|リンカーン|mw|Named after Abraham Lincoln — just southwest of Omaha.|オマハの南西にあり、リンカーン大統領にちなんで命名。|
KS|Kansas|カンザス州|Topeka|トピカ|mw|On the Kansas River west of Kansas City — not Wichita.|ウィチタでもカンザスシティでもなく北東部のトピカ。|
DE|Delaware|デラウェア州|Dover|ドーバー|so|Central Delaware city (not Wilmington), home to Dover Air Force Base.|最大都市ウィルミントンではなく中部のドーバーが州都。|
MD|Maryland|メリーランド州|Annapolis|アナポリス|so|Chesapeake Bay sailing town & Naval Academy home — not Baltimore.|ボルチモアではなく海軍兵学校のある港町アナポリス。|
DC|District of Columbia|ワシントンD.C.|Washington, D.C.|ワシントンD.C.|so|Federal capital district along the Potomac River between MD and VA.|ポトマック川沿いのアメリカ合衆国の連邦首都。|Washington;Washington DC;Washington D.C.
VA|Virginia|バージニア州|Richmond|リッチモンド|so|On the James River fall line — former Confederate capital.|ジェームズ川沿いの歴史都市リッチモンド。|
WV|West Virginia|ウェストバージニア州|Charleston|チャールストン|so|Mountain capital along the Kanawha River (don't confuse with Charleston, SC!).|サウスカロライナ州の都市と同名だが州都はWVの方。|
NC|North Carolina|ノースカロライナ州|Raleigh|ローリー|so|Forms the Research Triangle with Durham & Chapel Hill — not Charlotte.|シャーロットではなくリサーチ・トライアングルの一角ローリー。|
SC|South Carolina|サウスカロライナ州|Columbia|コロンビア|so|Centrally located at the Congaree River — not coastal Charleston.|港町チャールストンではなく州中央部のコロンビア。|
GA|Georgia|ジョージア州|Atlanta|アトランタ|so|Major southeastern rail and air hub; host of the 1996 Olympics.|南部最大の商業・交通拠点アトランタが州都。|
FL|Florida|フロリダ州|Tallahassee|タラハシー|so|In the northern Panhandle — far northwest of Miami and Orlando.|マイアミやオーランドではなく北西部パンハンドル地域のタラハシー。|
KY|Kentucky|ケンタッキー州|Frankfort|フランクフォート|so|Small Kentucky River city between Louisville and Lexington.|ルイビルとレキシントンの間にある小都市フランクフォート。|
TN|Tennessee|テネシー州|Nashville|ナッシュビル|so|Country music capital on the Cumberland River in central Tennessee.|カントリー音楽の聖地で州中央部のナッシュビル。|
AL|Alabama|アラバマ州|Montgomery|モントゴメリー|so|Central Alabama city — key birthplace of the Civil Rights Movement.|バーミンガムではなく中部のモントゴメリーが州都。|
MS|Mississippi|ミシシッピ州|Jackson|ジャクソン|so|Largest city in Mississippi, named after Andrew Jackson.|州最大都市でアンドリュー・ジャクソンにちなむ州都。|
AR|Arkansas|アーカンソー州|Little Rock|リトルロック|so|Central Arkansas city named for a rock outcrop on the Arkansas River.|アーカンソー川沿いの州中央・最大都市リトルロック。|
LA|Louisiana|ルイジアナ州|Baton Rouge|バトンルージュ|so|French for "Red Stick" — upstream from New Orleans on the Mississippi.|ニューオーリンズではなくミシシッピ川上流のバトンルージュ。|
OK|Oklahoma|オクラホマ州|Oklahoma City|オクラホマシティ|so|One of the state capitals sharing the state's exact name.|州名＋シティという分かりやすい州都名。|OKC
TX|Texas|テキサス州|Austin|オースティン|so|Tech & live-music hub in central Texas — neither Houston nor Dallas.|ヒューストンでもダラスでもなく中部のオースティン。|
MT|Montana|モンタナ州|Helena|ヘレナ|we|Gold-rush town in the Rockies — not Billings.|ビリングスではなくロッキー山脈の鉱山町ヘレナ。|
ID|Idaho|アイダホ州|Boise|ボイシ|we|"City of Trees" on the Boise River in southwestern Idaho.|州南西部の「木の街」ボイシが州最大都市かつ州都。|
WY|Wyoming|ワイオミング州|Cheyenne|シャイアン|we|Southeastern corner near the Colorado border, named for the Cheyenne Nation.|州南東端のコロラド州境近くにある州最大都市シャイアン。|
CO|Colorado|コロラド州|Denver|デンバー|we|The "Mile High City" (elevation 5,280 ft) east of the Front Range.|標高約1マイル（1600m）のマイルハイ・シティ、デンバー。|
NM|New Mexico|ニューメキシコ州|Santa Fe|サンタフェ|we|Oldest and highest (7,199 ft) US state capital — not Albuquerque.|アルバカーキではなく全米最古・最高標高の州都サンタフェ。|
AZ|Arizona|アリゾナ州|Phoenix|フェニックス|we|Sonoran Desert metropolis — most populous US state capital.|砂漠の大都市で全米で最も人口が多い州都フェニックス。|
UT|Utah|ユタ州|Salt Lake City|ソルトレイクシティ|we|Set between the Great Salt Lake and the Wasatch Mountains.|グレートソルト湖とワサッチ山脈に抱かれた州最大都市。|Salt Lake
NV|Nevada|ネバダ州|Carson City|カーソンシティ|we|Small Sierra Nevada capital near Lake Tahoe — not Las Vegas.|ラスベガスでもリノでもなくタホ湖近くのカーソンシティ。|
WA|Washington|ワシントン州|Olympia|オリンピア|we|At the southern tip of Puget Sound — not Seattle.|シアトルではなくピュージェット湾南端のオリンピア。|
OR|Oregon|オレゴン州|Salem|セーラム|we|In the Willamette Valley south of Portland.|ポートランドの南、ウィラメットバレーのセーラム。|
CA|California|カリフォルニア州|Sacramento|サクラメント|we|Inland Gold Rush hub in the Central Valley — neither LA nor San Francisco.|LAでもSFでもなく内陸セントラルバレーのサクラメント。|
AK|Alaska|アラスカ州|Juneau|ジュノー|we|Panhandle capital accessible only by boat or plane — not Anchorage.|アンカレッジではなく道路が通じていない南東部のジュノー。|
HI|Hawaii|ハワイ州|Honolulu|ホノルル|we|On the island of Oahu — major Pacific crossroads and largest city.|オアフ島に位置するハワイ最大都市ホノルル。|
`.trim().split("\n").map((line) => {
  const [id, name, ja, capEn, capJa, region, tipEn, tipJa, altsStr] = line.split("|");
  return {
    id,
    name,
    ja,
    capEn,
    capJa,
    capAlts: altsStr ? altsStr.split(";").map((s) => s.trim()).filter(Boolean) : [],
    region,
    tipEn,
    tipJa,
  };
});

export const US_STATE_BY_ID: Record<string, UsStateItem> = Object.fromEntries(
  US_STATES.map((s) => [s.id, s])
);

export const US_STATE_LESSONS: UsStateLesson[] = [
  { id: "us_ne1", region: "ne", titleEn: "New England", titleJa: "ニューイングランド（6州）", states: ["ME", "NH", "VT", "MA", "RI", "CT"] },
  { id: "us_ne2", region: "ne", titleEn: "Mid-Atlantic States", titleJa: "大西洋岸中部（3州）", states: ["NY", "NJ", "PA"] },
  { id: "us_mw1", region: "mw", titleEn: "Great Lakes", titleJa: "五大湖周辺（6州）", states: ["OH", "IN", "IL", "MI", "WI", "MN"] },
  { id: "us_mw2", region: "mw", titleEn: "Great Plains", titleJa: "グレートプレーンズ（6州）", states: ["IA", "MO", "ND", "SD", "NE", "KS"] },
  { id: "us_so1", region: "so", titleEn: "Chesapeake & Upper South", titleJa: "チェサピーク・南部北部（6地域）", states: ["DE", "MD", "DC", "VA", "WV", "KY"] },
  { id: "us_so2", region: "so", titleEn: "Southeast Coast & Gulf", titleJa: "南東岸・メキシコ湾（6州）", states: ["NC", "SC", "GA", "FL", "AL", "MS"] },
  { id: "us_so3", region: "so", titleEn: "South Central", titleJa: "中南部（5州）", states: ["TN", "AR", "LA", "OK", "TX"] },
  { id: "us_we1", region: "we", titleEn: "Mountain West", titleJa: "ロッキー山脈・西部内陸（8州）", states: ["MT", "ID", "WY", "CO", "NM", "AZ", "UT", "NV"] },
  { id: "us_we2", region: "we", titleEn: "Pacific States", titleJa: "太平洋岸・アラスカ・ハワイ（5州）", states: ["WA", "OR", "CA", "AK", "HI"] },
];

export function getUsLessonsForRegion(region: string): UsStateLesson[] {
  return US_STATE_LESSONS.filter((l) => l.region === region);
}
