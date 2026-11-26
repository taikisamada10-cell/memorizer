import type { Country, Lesson, ListMode, RegionId, SubRegion } from "../types.ts";

const COUNTRIES_RAW: [string, string, ...string[]][] = [
  ["dz", "Algeria", "people s democratic republic of algeria"],
  ["eg", "Egypt", "arab republic of egypt"],
  ["ly", "Libya"],
  ["ma", "Morocco"],
  ["sd", "Sudan"],
  ["tn", "Tunisia"],
  ["sn", "Senegal"],
  ["gm", "The Gambia", "gambia"],
  ["gw", "Guinea-Bissau", "guinea bissau"],
  ["gn", "Guinea"],
  ["sl", "Sierra Leone"],
  ["lr", "Liberia"],
  ["ci", "Ivory Coast", "cote d'ivoire", "cote divoire", "republic of cote divoire"],
  ["gh", "Ghana"],
  ["cv", "Cabo Verde", "cape verde"],
  ["mr", "Mauritania"],
  ["ml", "Mali"],
  ["bf", "Burkina Faso"],
  ["ne", "Niger"],
  ["tg", "Togo"],
  ["bj", "Benin"],
  ["ng", "Nigeria"],
  ["ao", "Angola"],
  ["cm", "Cameroon"],
  ["cf", "Central African Republic", "car", "central african rep"],
  ["td", "Chad"],
  ["cg", "Republic of the Congo", "congo", "congo brazzaville", "rep of the congo", "republic of congo"],
  ["cd", "Democratic Republic of the Congo", "dr congo", "drc", "congo kinshasa", "dem rep congo", "democratic republic of congo"],
  ["gq", "Equatorial Guinea", "eq guinea"],
  ["ga", "Gabon"],
  ["st", "Sao Tome and Principe", "sao tome & principe", "st tome and principe"],
  ["dj", "Djibouti"],
  ["er", "Eritrea"],
  ["et", "Ethiopia"],
  ["so", "Somalia", "somaliland"],
  ["ss", "South Sudan", "s sudan"],
  ["ke", "Kenya"],
  ["ug", "Uganda"],
  ["rw", "Rwanda"],
  ["bi", "Burundi"],
  ["tz", "Tanzania"],
  ["mw", "Malawi"],
  ["zm", "Zambia"],
  ["zw", "Zimbabwe"],
  ["mz", "Mozambique"],
  ["mg", "Madagascar"],
  ["mu", "Mauritius"],
  ["sc", "Seychelles"],
  ["km", "Comoros"],
  ["bw", "Botswana"],
  ["sz", "Eswatini", "swaziland"],
  ["ls", "Lesotho"],
  ["na", "Namibia"],
  ["za", "South Africa", "rsa"],
  ["tr", "Turkey", "turkiye", "republic of turkey"],
  ["cy", "Cyprus", "n cyprus", "northern cyprus"],
  ["sy", "Syria", "syrian arab republic"],
  ["lb", "Lebanon"],
  ["il", "Israel"],
  ["ps", "Palestine", "state of palestine", "palestinian territories", "west bank"],
  ["jo", "Jordan"],
  ["iq", "Iraq"],
  ["sa", "Saudi Arabia", "ksa"],
  ["ye", "Yemen"],
  ["om", "Oman"],
  ["ae", "United Arab Emirates", "uae", "emirates"],
  ["qa", "Qatar"],
  ["bh", "Bahrain"],
  ["kw", "Kuwait"],
  ["ge", "Georgia"],
  ["am", "Armenia"],
  ["az", "Azerbaijan"],
  ["ir", "Iran", "islamic republic of iran"],
  ["kz", "Kazakhstan"],
  ["uz", "Uzbekistan"],
  ["tm", "Turkmenistan"],
  ["kg", "Kyrgyzstan", "kyrgyz republic"],
  ["tj", "Tajikistan"],
  ["af", "Afghanistan"],
  ["pk", "Pakistan"],
  ["in", "India"],
  ["np", "Nepal"],
  ["bt", "Bhutan"],
  ["bd", "Bangladesh"],
  ["lk", "Sri Lanka"],
  ["mv", "Maldives"],
  ["mm", "Myanmar", "burma"],
  ["th", "Thailand"],
  ["la", "Laos", "lao pdr"],
  ["kh", "Cambodia"],
  ["vn", "Vietnam", "viet nam"],
  ["my", "Malaysia"],
  ["sg", "Singapore"],
  ["id", "Indonesia"],
  ["bn", "Brunei", "brunei darussalam"],
  ["ph", "Philippines", "the philippines"],
  ["tl", "Timor-Leste", "east timor", "timor leste"],
  ["cn", "China", "peoples republic of china", "prc"],
  ["mn", "Mongolia"],
  ["kp", "North Korea", "dprk", "democratic peoples republic of korea"],
  ["kr", "South Korea", "korea", "republic of korea", "rok"],
  ["jp", "Japan"],
  ["tw", "Taiwan", "republic of china"],
  ["fr", "France"],
  ["be", "Belgium"],
  ["nl", "Netherlands", "the netherlands", "holland"],
  ["lu", "Luxembourg"],
  ["de", "Germany"],
  ["ch", "Switzerland"],
  ["at", "Austria"],
  ["li", "Liechtenstein"],
  ["mc", "Monaco"],
  ["gb", "United Kingdom", "uk", "great britain", "britain", "england"],
  ["ie", "Ireland", "republic of ireland"],
  ["is", "Iceland"],
  ["no", "Norway"],
  ["se", "Sweden"],
  ["fi", "Finland"],
  ["dk", "Denmark"],
  ["ee", "Estonia"],
  ["lv", "Latvia"],
  ["lt", "Lithuania"],
  ["by", "Belarus"],
  ["pl", "Poland"],
  ["ua", "Ukraine"],
  ["md", "Moldova"],
  ["cz", "Czech Republic", "czechia"],
  ["sk", "Slovakia", "slovak republic"],
  ["hu", "Hungary"],
  ["ro", "Romania"],
  ["bg", "Bulgaria"],
  ["ru", "Russia", "russian federation"],
  ["pt", "Portugal"],
  ["es", "Spain"],
  ["ad", "Andorra"],
  ["it", "Italy"],
  ["sm", "San Marino"],
  ["va", "Vatican City", "vatican", "holy see"],
  ["mt", "Malta"],
  ["si", "Slovenia"],
  ["hr", "Croatia"],
  ["ba", "Bosnia and Herzegovina", "bosnia", "bosnia & herzegovina", "bosnia and herz"],
  ["rs", "Serbia"],
  ["me", "Montenegro"],
  ["xk", "Kosovo"],
  ["mk", "North Macedonia", "macedonia"],
  ["al", "Albania"],
  ["gr", "Greece"],
  ["ca", "Canada"],
  ["us", "United States", "usa", "united states of america", "america", "us"],
  ["mx", "Mexico"],
  ["gt", "Guatemala"],
  ["bz", "Belize"],
  ["sv", "El Salvador"],
  ["hn", "Honduras"],
  ["ni", "Nicaragua"],
  ["cr", "Costa Rica"],
  ["pa", "Panama"],
  ["cu", "Cuba"],
  ["jm", "Jamaica"],
  ["ht", "Haiti"],
  ["do", "Dominican Republic", "dominican rep"],
  ["bs", "The Bahamas", "bahamas"],
  ["ag", "Antigua and Barbuda", "antigua & barbuda", "antigua and barb"],
  ["kn", "Saint Kitts and Nevis", "st kitts and nevis", "st kitts & nevis"],
  ["dm", "Dominica"],
  ["lc", "Saint Lucia", "st lucia"],
  ["vc", "Saint Vincent and the Grenadines", "st vincent and the grenadines", "st vin and gren", "st vincent"],
  ["bb", "Barbados"],
  ["gd", "Grenada"],
  ["tt", "Trinidad and Tobago", "trinidad & tobago", "trinidad"],
  ["co", "Colombia"],
  ["ve", "Venezuela"],
  ["gy", "Guyana"],
  ["sr", "Suriname"],
  ["ec", "Ecuador"],
  ["pe", "Peru"],
  ["bo", "Bolivia"],
  ["br", "Brazil", "brasil"],
  ["py", "Paraguay"],
  ["uy", "Uruguay"],
  ["ar", "Argentina"],
  ["cl", "Chile"],
  ["au", "Australia"],
  ["nz", "New Zealand", "aotearoa"],
  ["pg", "Papua New Guinea", "png"],
  ["sb", "Solomon Islands", "solomon is"],
  ["vu", "Vanuatu"],
  ["fj", "Fiji"],
  ["pw", "Palau"],
  ["fm", "Micronesia", "federated states of micronesia", "fsm"],
  ["mh", "Marshall Islands", "marshall is"],
  ["nr", "Nauru"],
  ["ki", "Kiribati"],
  ["ws", "Samoa"],
  ["to", "Tonga"],
  ["tv", "Tuvalu"],
];

const JA_RAW = `dz:アルジェリア
eg:エジプト
ly:リビア
ma:モロッコ
sd:スーダン
tn:チュニジア
sn:セネガル
gm:ガンビア
gw:ギニアビサウ
gn:ギニア
sl:シエラレオネ
lr:リベリア
ci:コートジボワール
gh:ガーナ
cv:カーボベルデ
mr:モーリタニア
ml:マリ
bf:ブルキナファソ
ne:ニジェール
tg:トーゴ
bj:ベナン
ng:ナイジェリア
ao:アンゴラ
cm:カメルーン
cf:中央アフリカ|中央アフリカ共和国
td:チャド
cg:コンゴ共和国|コンゴ
cd:コンゴ民主共和国|旧ザイール
gq:赤道ギニア
ga:ガボン
st:サントメ・プリンシペ|サントメプリンシペ
dj:ジブチ
er:エリトリア
et:エチオピア
so:ソマリア
ss:南スーダン
ke:ケニア
ug:ウガンダ
rw:ルワンダ
bi:ブルンジ
tz:タンザニア
mw:マラウイ
zm:ザンビア
zw:ジンバブエ
mz:モザンビーク
mg:マダガスカル
mu:モーリシャス
sc:セーシェル
km:コモロ
bw:ボツワナ
sz:エスワティニ|スワジランド
ls:レソト
na:ナミビア
za:南アフリカ|南アフリカ共和国
tr:トルコ
cy:キプロス
sy:シリア
lb:レバノン
il:イスラエル
ps:パレスチナ|パレスチナ国
jo:ヨルダン
iq:イラク
sa:サウジアラビア
ye:イエメン
om:オマーン
ae:アラブ首長国連邦|UAE
qa:カタール
bh:バーレーン
kw:クウェート
ge:ジョージア|グルジア
am:アルメニア
az:アゼルバイジャン
ir:イラン
kz:カザフスタン
uz:ウズベキスタン
tm:トルクメニスタン
kg:キルギス
tj:タジキスタン
af:アフガニスタン
pk:パキスタン
in:インド
np:ネパール
bt:ブータン
bd:バングラデシュ
lk:スリランカ
mv:モルディブ
mm:ミャンマー|ビルマ
th:タイ
la:ラオス
kh:カンボジア
vn:ベトナム
my:マレーシア
sg:シンガポール
id:インドネシア
bn:ブルネイ
ph:フィリピン
tl:東ティモール
cn:中国|中華人民共和国
mn:モンゴル
kp:北朝鮮|朝鮮民主主義人民共和国
kr:韓国|大韓民国
jp:日本|日本国|にほん|にっぽん
tw:台湾|中華民国
fr:フランス|仏国
be:ベルギー
nl:オランダ
lu:ルクセンブルク
de:ドイツ|独国
ch:スイス
at:オーストリア
li:リヒテンシュタイン
mc:モナコ
gb:イギリス|英国|グレートブリテン
ie:アイルランド
is:アイスランド
no:ノルウェー
se:スウェーデン
fi:フィンランド
dk:デンマーク
ee:エストニア
lv:ラトビア
lt:リトアニア
by:ベラルーシ
pl:ポーランド
ua:ウクライナ
md:モルドバ
cz:チェコ|チェコ共和国
sk:スロバキア
hu:ハンガリー
ro:ルーマニア
bg:ブルガリア
ru:ロシア|露国
pt:ポルトガル
es:スペイン
ad:アンドラ
it:イタリア|伊国
sm:サンマリノ
va:バチカン|バチカン市国|ヴァチカン
mt:マルタ
si:スロベニア
hr:クロアチア
ba:ボスニア・ヘルツェゴビナ|ボスニアヘルツェゴビナ|ボスニア
rs:セルビア
me:モンテネグロ
xk:コソボ
mk:北マケドニア|マケドニア
al:アルバニア
gr:ギリシャ
ca:カナダ
us:アメリカ|アメリカ合衆国|米国|合衆国
mx:メキシコ
gt:グアテマラ
bz:ベリーズ
sv:エルサルバドル
hn:ホンジュラス
ni:ニカラグア
cr:コスタリカ
pa:パナマ
cu:キューバ
jm:ジャマイカ
ht:ハイチ
do:ドミニカ共和国
bs:バハマ
ag:アンティグア・バーブーダ|アンティグアバーブーダ
kn:セントクリストファー・ネイビス|セントクリストファーネイビス
dm:ドミニカ国|ドミニカ
lc:セントルシア
vc:セントビンセント・グレナディーン|セントビンセントおよびグレナディーン諸島
bb:バルバドス
gd:グレナダ
tt:トリニダード・トバゴ|トリニダードトバゴ
co:コロンビア
ve:ベネズエラ
gy:ガイアナ
sr:スリナム
ec:エクアドル
pe:ペルー
bo:ボリビア
br:ブラジル
py:パラグアイ
uy:ウルグアイ
ar:アルゼンチン
cl:チリ
au:オーストラリア|豪州
nz:ニュージーランド
pg:パプアニューギニア
sb:ソロモン諸島
vu:バヌアツ
fj:フィジー
pw:パラオ
fm:ミクロネシア連邦|ミクロネシア
mh:マーシャル諸島
nr:ナウル
ki:キリバス
ws:サモア
to:トンガ
tv:ツバル`;

const TIPS_RAW = `dz|Africa's largest country by area. Mediterranean coast, mostly Sahara desert.|アフリカ最大の面積。地中海に面し、国土の大部分がサハラ砂漠。
eg|Northeast corner of Africa, linking Africa to Asia via Sinai and the Suez Canal.|アフリカ北東部、ナイル川下流とシナイ半島・スエズ運河がある。
ly|Between Tunisia and Egypt on the Mediterranean; vast desert interior.|チュニジアとエジプトの間の地中海沿岸。内陸は広大な砂漠。
ma|Northwest tip of Africa across the Strait of Gibraltar from Spain.|ジブラルタル海峡を挟んでスペインの南に位置するアフリカ北西端。
sd|South of Egypt along the Nile, bordering the Red Sea.|エジプトの南、ナイル川中流域と紅海に面する国。
tn|Smallest North African country, jutting northward toward Sicily.|北アフリカ最小の国で、地中海のシチリア島に向かって突き出ている。
sn|Westernmost point of mainland Africa; wraps nearly all of The Gambia.|アフリカ本土最西端。細長いガンビアを三方から囲む。
gm|Tiny ribbon-shaped country along the Gambia River inside Senegal.|セネガルに囲まれ、ガンビア川沿いに細長く伸びる小国。
gw|Coastal West Africa south of Senegal, with the Bijagos islands.|セネガルの南、大西洋岸の小さな国。
gn|Curved West African nation where the Niger River rises.|ニジェール川の水源がある西アフリカの湾曲した国。
sl|Circular West African coast between Guinea and Liberia.|ギニアとリベリアに挟まれた円形に近い大西洋岸の国。
lr|West African coast founded by freed American slaves; borders Sierra Leone.|シエラレオネの東、西アフリカ大西洋岸の国。
ci|Square-shaped West African coast east of Liberia; world's top cocoa grower.|リベリアの東、カカオ生産世界一の西アフリカの国。
gh|Just west of Togo on the Gulf of Guinea; Lake Volta fills its east.|トーゴの西、ギニア湾に面し東部にボルタ湖がある。
cv|Volcanic island archipelago in the Atlantic west of Senegal.|セネガル沖の大西洋に浮かぶ火山島群。
mr|Large Sahara desert state on the Atlantic north of Senegal.|セネガルの北、大西洋とサハラ砂漠に広がる大きな国。
ml|Large landlocked West African nation shaped like a butterfly.|西アフリカ内陸の大きな国で、砂漠とニジェール川がある。
bf|Landlocked West Africa south of Mali, north of Ghana and Ivory Coast.|マリとガーナの間に位置する西アフリカの内陸国。
ne|Landlocked Sahara nation north of Nigeria, named for the Niger River.|ナイジェリアの北に位置するサハラ砂漠の内陸国。
tg|Very narrow strip stretching north from the Gulf of Guinea next to Ghana.|ガーナの東隣、ギニア湾から北へ細長く伸びる国。
bj|Keyhole-shaped West African country between Togo and Nigeria.|トーゴとナイジェリアに挟まれた鍵穴形の国。
ng|Africa's most populous country, at the inner bend of the Gulf of Guinea.|ギニア湾の奥に位置するアフリカ最大の人口大国。
ao|Large oil-rich southwest African nation south of DR Congo, plus Cabinda exclave.|コンゴ民主共和国の南、大西洋岸の大きな国。北に飛び地カビンダがある。
cm|Triangular hinge between West and Central Africa, from Gulf of Guinea to Lake Chad.|西アフリカと中部アフリカの境、チャド湖からギニア湾へ伸びる三角形の国。
cf|Landlocked right in the geographic centre of Africa.|アフリカ大陸のまさに中央に位置する内陸国。
td|Large landlocked country south of Libya, named after Lake Chad.|リビアの南にある内陸国。南西部にチャド湖がある。
cg|Smaller Congo on the north bank of the Congo River, capital Brazzaville.|コンゴ川北岸の細長い国。首都はブラザビル。
cd|Huge Central African giant spanning the Congo Basin, barely touching the Atlantic.|アフリカ第2の面積を誇り、コンゴ川流域の大部分を占める大国。
gq|Small Central African country: mainland Rio Muni plus Bioko island.|本土のリオムニとビオコ島などからなる中部アフリカの小国。
ga|Forested equatorial nation on the Atlantic between Equatorial Guinea and Congo.|赤道直下の大西洋岸、森林豊かな国。
st|Two tiny volcanic islands in the Gulf of Guinea near the equator.|ギニア湾の赤道近くに浮かぶ二つの火山島。
dj|Tiny Horn of Africa country guarding the Bab-el-Mandeb strait.|紅海の入り口、バブ・エル・マンデブ海峡に面した小国。
er|Long Red Sea coast in the Horn of Africa north of Ethiopia.|エチオピアの北、紅海沿いに長い海岸線を持つ国。
et|Large landlocked Horn of Africa highland nation, Africa's oldest independent state.|アフリカの角の内陸高原地帯にある人口の多い大国。
so|Forms the outer coastline of the Horn of Africa along the Indian Ocean.|アフリカの角の東端を占め、長いインド洋岸を持つ。
ss|World's youngest country (2011), landlocked south of Sudan.|2011年独立の世界で最も新しい国。スーダンの南に位置。
ke|East African hub on the Indian Ocean and Lake Victoria, bisected by the equator.|赤道直下の東アフリカ、インド洋とビクトリア湖に面する。
ug|Landlocked on the northern shore of Lake Victoria.|ビクトリア湖北岸に位置する内陸国。
rw|Tiny hilly "Land of a Thousand Hills" east of Lake Kivu.|キブ湖の東、千の丘の国と呼ばれる小さな内陸国。
bi|Tiny country just south of Rwanda along Lake Tanganyika.|ルワンダの南、タンガニーカ湖岸の小国。
tz|Home to Serengeti and Kilimanjaro; borders three Great Lakes and Indian Ocean.|キリマンジャロやセレンゲティを抱え、インド洋に面する東アフリカの大国。
mw|Long narrow country wrapping the western shore of Lake Malawi.|マラウイ湖西岸に沿って細長く伸びる内陸国。
zm|Landlocked southern-central nation shaped like a kidney bean, north of Zimbabwe.|ジンバブエの北、ザンベジ川北岸の内陸国。
zw|Between the Zambezi and Limpopo rivers; famous for Victoria Falls.|ザンベジ川とリンポポ川に挟まれ、ビクトリアの滝がある。
mz|Long curving Indian Ocean coastline in southeastern Africa.|アフリカ南東部のインド洋に沿って長く伸びる国。
mg|World's fourth-largest island, separated from Mozambique by a wide channel.|モザンビーク海峡を挟んで浮かぶ世界第4位の大きな島。
mu|Small island nation in the Indian Ocean east of Madagascar.|マダガスカルの東、インド洋に浮かぶ島国。
sc|Granite and coral island group in the Indian Ocean northeast of Madagascar.|マダガスカルの北東、インド洋の115の島々からなる国。
km|Three volcanic islands in the northern Mozambique Channel.|マダガスカルとモザンビークの間に浮かぶ火山島群。
bw|Landlocked Kalahari nation north of South Africa; home to Okavango Delta.|南アフリカの北、カラハリ砂漠とオカバンゴ・デルタが広がる内陸国。
sz|Tiny landlocked kingdom wedged between South Africa and Mozambique.|南アフリカとモザンビークに挟まれた小さな王国。
ls|Mountain kingdom completely surrounded by South Africa.|周囲をすべて南アフリカに囲まれた天空の王国。
na|Dry Atlantic-coast nation between Angola and South Africa; Namib Desert.|アンゴラと南アフリカの間、ナミブ砂漠が大西洋に面する。
za|Southernmost tip of Africa; encloses Lesotho and fronts two oceans.|アフリカ最南端。大西洋とインド洋に面し、レソトを囲む。
tr|Transcontinental bridge between Europe and Asia across the Bosporus.|ボスポラス海峡を挟んでヨーロッパとアジアにまたがる国。
cy|Eastern Mediterranean island south of Turkey.|トルコの南、東地中海に浮かぶ島国。
sy|Between Turkey, Iraq, Jordan and Lebanon on the eastern Mediterranean.|トルコの南、イラクの西に位置し地中海に面する。
lb|Tiny cedar-flagged coastal strip between Syria and Israel.|シリアとイスラエルの間の小さな地中海沿岸国。
il|Narrow eastern Mediterranean strip bordering Egypt, Jordan, Lebanon and Syria.|東地中海沿岸、ヨルダン川西側に位置する国。
ps|West Bank along the Jordan River and the Gaza Strip on the Mediterranean.|ヨルダン川西岸地区とガザ地区からなる。
jo|Mostly desert kingdom east of Israel/Palestine with a tiny Red Sea tip at Aqaba.|イスラエルの東に位置し、南端に紅海のアカバ湾がある。
iq|Mesopotamian basin of the Tigris and Euphrates, touching the Persian Gulf.|チグリス・ユーフラテス川流域にあり、わずかにペルシャ湾に面する。
sa|Occupies most of the Arabian Peninsula between the Red Sea and Persian Gulf.|アラビア半島の大半を占め、紅海とペルシャ湾の両方に面する。
ye|Southwestern corner of the Arabian Peninsula guarding the Red Sea entrance.|アラビア半島南西端、紅海の入り口に位置する。
om|Southeastern Arabian Peninsula with Musandam exclave on the Strait of Hormuz.|アラビア半島南東部、ホルムズ海峡の飛び地も持つ。
ae|Federation of seven emirates on the southern Persian Gulf coast.|ペルシャ湾南岸に位置する7つの首長国からなる連邦。
qa|Thumb-shaped peninsula jutting north from Saudi Arabia into the Persian Gulf.|サウジアラビアからペルシャ湾へ突き出た小さな半島。
bh|Tiny island kingdom in the Persian Gulf linked to Saudi Arabia by causeway.|ペルシャ湾に浮かぶ小さな島国。
kw|Small oil-rich corner at the northwestern head of the Persian Gulf.|ペルシャ湾最奥部、イラクとサウジアラビアの間の小国。
ge|Western Caucasus nation on the Black Sea south of Russia.|ロシアの南、黒海に面するコーカサス地方の国。
am|Landlocked mountainous Caucasus nation between Georgia, Turkey and Azerbaijan.|コーカサス山脈にある内陸国。アララト山を望む。
az|Caspian Sea Caucasus nation with Nakhchivan exclave west of Armenia.|カスピ海に面し、アルメニアの西に飛び地ナヒチェヴァンを持つ。
ir|High plateau between the Caspian Sea and the Persian Gulf.|カスピ海とペルシャ湾に挟まれたイラン高原の大国。
kz|World's largest landlocked country, stretching from the Caspian to China.|世界最大の内陸国。カスピ海から中国国境まで広がる。
uz|Double-landlocked Central Asian nation between the Amu Darya and Syr Darya.|二重内陸国として知られる中央アジアの中心国。
tm|Desert Central Asian state on the Caspian Sea north of Iran.|カスピ海東岸、カラクム砂漠が広がる中央アジアの国。
kg|Mountainous Tian Shan nation in Central Asia west of China.|天山山脈が連なる山岳国。イシク・クル湖がある。
tj|High Pamir mountain nation north of Afghanistan.|パミール高原を抱える中央アジア南東部の内陸国。
af|Mountainous crossroads between Central Asia, Iran and Pakistan.|中央アジア・南アジア・中東の十字路にある山岳内陸国。
pk|Indus River nation between India, Iran and Afghanistan on the Arabian Sea.|インダス川流域、インドの西に位置しアラビア海に面する。
in|Huge South Asian peninsula jutting into the Indian Ocean.|南アジアの大半島を占める世界最大の人口大国。
np|Himalayan rectangle sandwiched between India and China; home to Everest.|インドと中国に挟まれたヒマラヤ山脈の国。
bt|Tiny Himalayan kingdom east of Nepal between India and China.|ネパールの東、ヒマラヤ山脈東部の小さな王国。
bd|Lush river delta almost surrounded by India, on the Bay of Bengal.|ガンジス川デルタに位置し、三方をインドに囲まれている。
lk|Teardrop island off the southeastern tip of India.|インド南東端の沖合に浮かぶ涙型の島国。
mv|Chain of coral atolls stretching southwest of India in the Indian Ocean.|インド洋に南北に連なる珊瑚礁の島々。
mm|Westernmost mainland Southeast Asia on the Bay of Bengal and Andaman Sea.|インドシナ半島西部、ベンガル湾とアンダマン海に面する。
th|Heart of mainland Southeast Asia shaped like an elephant's head.|インドシナ半島中央、マレー半島北部まで伸びる国。
la|Only landlocked country in Southeast Asia, along the Mekong River.|東南アジア唯一の内陸国。メコン川が流れる。
kh|Compact Southeast Asian country on the Gulf of Thailand, south of Laos.|タイの南東、トンレサップ湖とアンコール遺跡がある。
vn|Long S-shaped coast along the South China Sea east of Laos and Cambodia.|インドシナ半島東岸、南北に細長いS字型の国。
my|Split between Peninsular Malaysia and Malaysian Borneo.|マレー半島南部とボルネオ島北部の二つの地域に分かれる。
sg|Tiny island city-state at the southern tip of the Malay Peninsula.|マレー半島最南端に位置する小さな都市島国。
id|Vast equatorial archipelago of over 17,000 islands across Southeast Asia.|赤道直下に1万7千以上の島々が連なる世界最大の島嶼国。
bn|Small oil-rich sultanate in two enclaves on the north coast of Borneo.|ボルネオ島北岸、マレーシアに囲まれた小さな国。
ph|Archipelago of over 7,000 islands in the western Pacific east of Vietnam.|7千以上の島々からなる太平洋西部の島嶼国。
tl|Eastern half of Timor island plus Oecusse exclave, northwest of Australia.|ティモール島東半部と飛び地からなる若い国。
cn|Vast East Asian nation stretching from the Pacific to the Himalayas.|東アジアの大国。太平洋からヒマラヤ・中央アジアまで広がる。
mn|Large landlocked steppe nation between Russia and China.|ロシアと中国に挟まれた広大な草原の内陸国。
kp|Northern half of the Korean Peninsula bordering China and Russia.|朝鮮半島の北半分。中国・ロシアと国境を接する。
kr|Southern half of the Korean Peninsula surrounded on three sides by sea.|朝鮮半島の南半分。三方を海に囲まれている。
jp|East Asian island arc of four main islands and thousands of smaller ones.|東アジアの列島。北海道・本州・四国・九州などからなる。
tw|Mountainous island across the Taiwan Strait off southeastern China.|中国南東部の対岸、台湾海峡を隔てて浮かぶ島。
fr|Hexagon-shaped Western European nation fronting the Atlantic and Mediterranean.|大西洋と地中海に面し、六角形の国土を持つ西欧の大国。
be|Small Low Country between France, the Netherlands and Germany.|フランス・オランダ・ドイツに挟まれた小国。
nl|Low-lying North Sea coast famous for dikes and polders.|北海に面した低地の国。ライン川の河口がある。
lu|Tiny landlocked grand duchy wedged between Belgium, France and Germany.|ベルギー・フランス・ドイツに囲まれた小さな大公国。
de|Central/Western Europe's economic heartland from the Alps to North and Baltic seas.|北海・バルト海からアルプスまで広がる欧州中央の大国。
ch|Alpine landlocked country famous for neutrality, lakes and peaks.|アルプス山脈に抱かれた永世中立の内陸国。
at|Alpine Danube nation east of Switzerland, south of Germany and Czechia.|ドナウ川とアルプス山脈が走る中欧の内陸国。
li|Tiny doubly-landlocked Alpine principality between Switzerland and Austria.|スイスとオーストリアに挟まれた二重内陸の小国。
mc|Tiny Riviera city-state surrounded by France on the Mediterranean.|地中海コート・ダジュールに面した世界第2の面積最小国。
gb|Island nation off northwest Europe: Great Britain plus Northern Ireland.|グレートブリテン島と北アイルランドからなる島国。
ie|Occupies most of the Emerald Isle west of Great Britain.|グレートブリテン島の西、アイルランド島の大半を占める。
is|Volcanic North Atlantic island just south of the Arctic Circle.|北大西洋、北極圏のすぐ南に浮かぶ火山と氷河の島国。
no|Long fjord-carved western coast of the Scandinavian Peninsula.|スカンジナビア半島西岸、フィヨルドが連なる細長い国。
se|Eastern half of the Scandinavian Peninsula facing the Baltic Sea.|スカンジナビア半島東岸、バルト海に面する北欧最大の国。
fi|Nordic "Land of a Thousand Lakes" between Sweden and Russia.|スウェーデンとロシアの間にある森と湖の北欧の国。
dk|Jutland peninsula plus islands linking the North Sea and Baltic Sea.|ユトランド半島と島々からなり、バルト海の入り口に位置。
ee|Northernmost of the three Baltic states, just south of Finland.|バルト三国最北、フィンランド湾を挟んでヘルシンキの南。
lv|Middle Baltic state wrapped around the Gulf of Riga.|バルト三国の中央、リガ湾を囲むように位置。
lt|Southernmost and largest of the three Baltic states.|バルト三国最南、最大の面積を持つ国。
by|Landlocked Eastern European nation between Poland, Ukraine and Russia.|ポーランド・ウクライナ・ロシアに囲まれた内陸国。
pl|Large Central/Eastern European plain on the Baltic Sea north of Czechia.|バルト海に面し、ドイツと東欧をつなぐ平原の国。
ua|Europe's largest wholly European country, north of the Black Sea.|黒海の北に広がる、欧州全域でロシアに次ぐ面積の大国。
md|Small landlocked country wedged between Romania and Ukraine.|ルーマニアとウクライナに挟まれた内陸の小国。
cz|Landlocked Bohemian basin between Germany, Poland, Slovakia and Austria.|ドイツとポーランドの南、ボヘミア盆地にある中欧の内陸国。
sk|Carpathian mountain country east of Czechia, north of Hungary.|チェコの東、タトラ山脈が走る内陸国。
hu|Danube plain in Central Europe surrounded by the Carpathian arc.|ドナウ川が縦貫するカルパチア盆地の内陸国。
ro|Black Sea nation curving around the Carpathians and lower Danube.|黒海に面し、カルパチア山脈とドナウ川河口を抱える。
bg|Balkan nation on the Black Sea north of Greece and Turkey.|ギリシャの北、黒海に面するバルカン半島の国。
ru|World's largest country by area, spanning Eastern Europe to the Pacific.|ヨーロッパ東部からアジア北部・太平洋まで広がる世界最大の国。
pt|Atlantic strip occupying the western edge of the Iberian Peninsula.|イベリア半島西端、大西洋に面した細長い国。
es|Occupies most of the Iberian Peninsula between Atlantic and Mediterranean.|イベリア半島の大半を占め、ピレネー山脈の南に位置。
ad|Tiny Pyrenean principality perched between France and Spain.|フランスとスペインの国境、ピレネー山脈の中の小国。
it|Boot-shaped peninsula extending into the central Mediterranean, plus Sicily and Sardinia.|地中海に突き出た長靴型の半島とシチリア島・サルデーニャ島。
sm|Tiny hilltop microstate completely surrounded by Italy near the Adriatic.|イタリア半島東部に完全に囲まれた世界最古の共和国。
va|World's smallest country, an enclave within the city of Rome.|ローマ市内にある世界最小の独立国。
mt|Small sunny island nation in the central Mediterranean south of Sicily.|シチリア島の南、地中海中央に浮かぶ小さな島国。
si|Alpine-Adriatic nation south of Austria, west of Croatia.|オーストリアの南、アルプスとアドリア海の接点にある国。
hr|Crescent-shaped nation stretching along the Adriatic coast.|アドリア海東岸に沿って三日月型に伸びる国。
ba|Heart-shaped Balkan nation mostly landlocked behind Croatia.|クロアチアの内側、アドリア海にわずかに接する国。
rs|Landlocked Danube-Balkan nation south of Hungary.|ハンガリーの南、ドナウ川が流れるバルカン内陸の国。
me|Small mountainous Adriatic nation south of Bosnia and Croatia.|アドリア海に面した山がちな小さな国。
xk|Landlocked Balkan nation between Serbia, Albania, Montenegro and North Macedonia.|セルビア・アルバニア・北マケドニアなどに囲まれた内陸国。
mk|Landlocked Balkan nation north of Greece.|ギリシャの北に位置するバルカン半島の内陸国。
al|Adriatic-Ionian coastal nation northwest of Greece.|アドリア海とイオニア海に面し、ギリシャの北西に位置。
gr|Southernmost Balkan peninsula plus hundreds of Aegean and Ionian islands.|バルカン半島最南端とエーゲ海の無数の島々からなる国。
ca|World's second-largest country, spanning northern North America across three oceans.|世界第2位の面積。北アメリカ北部を占め三大洋に面する。
us|Spans central North America from Atlantic to Pacific, plus Alaska and Hawaii.|北米中央部とアラスカ・ハワイからなる世界第3位の大国。
mx|Funnel-shaped country linking North America to Central America.|北アメリカ南部、カリフォルニア湾とメキシコ湾に挟まれた国。
gt|Most populous Central American nation, south of Mexico.|メキシコの南に接する中央アメリカ最多の人口を持つ国。
bz|Small English-speaking Caribbean-coast nation south of Mexico's Yucatan.|メキシコのユカタン半島の南東、カリブ海に面する小国。
sv|Smallest Central American country, facing only the Pacific Ocean.|中央アメリカ最小の国で、大西洋に面さず太平洋側のみ。
hn|Wide Central American nation between Guatemala and Nicaragua.|グアテマラとニカラグアの間、カリブ海に広く面する。
ni|Largest Central American country by area, home to Lake Nicaragua.|中央アメリカ最大の面積。ニカラグア湖を抱える。
cr|Bridge between Nicaragua and Panama with both Pacific and Caribbean coasts.|ニカラグアとパナマの間、豊かな自然で知られる国。
pa|Narrow S-shaped isthmus linking North and South America via its canal.|南北アメリカ大陸を結ぶ狭い地峡で、パナマ運河がある。
cu|Largest island in the Caribbean, shaped like a sleeping crocodile.|カリブ海最大の島国。フロリダ半島の南に横たわる。
jm|Mountainous Caribbean island south of Cuba.|キューバの南に浮かぶカリブ海の島国。
ht|Western third of Hispaniola island in the Greater Antilles.|イスパニョーラ島の西側3分の1を占める国。
do|Eastern two-thirds of Hispaniola island, east of Haiti.|イスパニョーラ島の東側3分の2を占める国。
bs|Chain of hundreds of coral islands southeast of Florida.|フロリダ半島の南東に連なる珊瑚礁の島々。
ag|Twin-island nation in the northeastern Leeward Islands.|カリブ海東部の小アンティル諸島にある双子の島国。
kn|Tiny twin-island federation in the Caribbean's Leeward Islands.|カリブ海最小の連邦国家。二つの火山島からなる。
dm|Lush mountainous island between Guadeloupe and Martinique.|グアドループとマルティニークの間に浮かぶ緑豊かな島。
lc|Volcanic island in the Windward Islands famous for the Pitons.|カリブ海ウィンドワード諸島の火山島。ピトン山が有名。
vc|Island chain in the southern Windward Islands south of Saint Lucia.|セントルシアの南、グレナディーン諸島を含む島国。
bb|Flat coral island lying east of the main Windward chain in the Atlantic.|小アンティル諸島の東端、大西洋側にぽつんと浮かぶ島。
gd|"Spice Isle" at the southern end of the Windward Islands.|ウィンドワード諸島南端、「スパイスの島」と呼ばれる。
tt|Twin islands just off the northeastern coast of Venezuela.|ベネズエラ北東沖、カリブ海最南端に位置する双子の島国。
co|Only South American country with both Pacific and Caribbean coastlines.|南米で唯一、太平洋とカリブ海の両方に面する国。
ve|Northern South American coast on the Caribbean, home to Angel Falls.|南米北部、カリブ海に面しアンヘル・フォールがある。
gy|English-speaking nation on South America's northeastern Atlantic coast.|南米北東部、大西洋に面する旧英領の国。
sr|Smallest sovereign South American country, between Guyana and French Guiana.|南米最小の独立国。ガイアナと仏領ギアナの間。
ec|Andean-Pacific country straddling the equator, plus the Galapagos Islands.|赤道直下のアンデス・太平洋岸の国。ガラパゴス諸島を含む。
pe|Andean Pacific nation stretching from desert coast to Amazon rainforest.|南米西岸、アンデス山脈とアマゾン源流を抱える国。
bo|High Andean landlocked nation sharing Lake Titicaca with Peru.|チチカカ湖やウユニ塩湖がある南米内陸の高原国。
br|Giant of South America covering nearly half the continent and the Amazon Basin.|南米大陸の約半分とアマゾン川流域を占める世界第5位の大国。
py|Landlocked South American nation split by the Paraguay River.|南米内陸部、ブラジル・アルゼンチン・ボリビアに囲まれる。
uy|Compact Atlantic nation tucked between Brazil and Argentina.|ブラジルとアルゼンチンの間、ラプラタ川河口北岸の国。
ar|Sprawling Southern Cone nation from the Andes to the South Atlantic.|南米南部、アンデス山脈から大西洋まで広がる大国。
cl|Extraordinarily long, narrow strip along the Pacific west of the Andes.|アンデス山脈の西側、太平洋岸に南北4000km以上伸びる国。
au|Island continent between the Indian and South Pacific oceans.|南半球の大陸国。インド洋と南太平洋に囲まれている。
nz|Two dramatic islands in the southwest Pacific southeast of Australia.|オーストラリアの南東、北島と南島からなる島国。
pg|Eastern half of New Guinea island plus nearby Melanesian islands.|ニューギニア島東半部と周辺の島々からなるメラネシアの国。
sb|Double chain of Melanesian islands east of Papua New Guinea.|パプアニューギニアの東に連なるメラネシアの島々。
vu|Y-shaped archipelago of volcanic islands in Melanesia.|メラネシアに位置するY字型の火山島群。
fj|Crossroads of the South Pacific with over 300 islands.|南太平洋の十字路、300以上の島々からなる島国。
pw|Westernmost Micronesian archipelago east of the Philippines.|フィリピンの東、ミクロネシア最西端の島々。
fm|Four island states scattered across a vast swath of the western Pacific.|西太平洋に広く点在する4つの州からなる連邦。
mh|Two parallel chains of coral atolls north of the equator in Micronesia.|ミクロネシア東部、二列の珊瑚環礁からなる島国。
nr|World's smallest island nation, a single oval phosphate island near the equator.|赤道近くの小さな単一の島からなる世界最小の島国。
ki|Scattered across all four hemispheres along the central Pacific equator.|太平洋赤道付近に東西約4000kmにわたって点在する環礁群。
ws|Two main volcanic islands in the heart of Polynesia.|ポリネシア中心部、サバイイ島とウポル島からなる。
to|Polynesian kingdom of three main island groups south of Samoa.|サモアの南、太平洋に南北に連なるポリネシアの王国。
tv|Chain of nine tiny low-lying coral atolls between Hawaii and Australia.|ハワイとオーストラリアの間、9つの小さな環礁からなる。`;

const CAP_RAW = `dz|Algiers|アルジェ
eg|Cairo|カイロ
ly|Tripoli|トリポリ
ma|Rabat|ラバト
sd|Khartoum|ハルツーム
tn|Tunis|チュニス
sn|Dakar|ダカール
gm|Banjul|バンジュール
gw|Bissau|ビサウ
gn|Conakry|コナクリ
sl|Freetown|フリータウン
lr|Monrovia|モンロビア
ci|Yamoussoukro|ヤムスクロ|Abidjan
gh|Accra|アクラ
cv|Praia|プライア
mr|Nouakchott|ヌアクショット
ml|Bamako|バマコ
bf|Ouagadougou|ワガドゥグー
ne|Niamey|ニアメ
tg|Lome|ロメ|Lomé
bj|Porto-Novo|ポルトノボ|Cotonou;Porto Novo
ng|Abuja|アブジャ
ao|Luanda|ルアンダ
cm|Yaounde|ヤウンデ|Yaoundé
cf|Bangui|バンギ
td|N'Djamena|ンジャメナ|Ndjamena;N Djamena
cg|Brazzaville|ブラザビル
cd|Kinshasa|キンシャサ
gq|Malabo|マラボ
ga|Libreville|リーブルビル
st|Sao Tome|サントメ|São Tomé
dj|Djibouti|ジブチ
er|Asmara|アスマラ
et|Addis Ababa|アディスアベバ
so|Mogadishu|モガディシュ
ss|Juba|ジュバ
ke|Nairobi|ナイロビ
ug|Kampala|カンパラ
rw|Kigali|キガリ
bi|Gitega|ギテガ|Bujumbura
tz|Dodoma|ドドマ|Dar es Salaam
mw|Lilongwe|リロングウェ
zm|Lusaka|ルサカ
zw|Harare|ハラレ
mz|Maputo|マプト
mg|Antananarivo|アンタナナリボ
mu|Port Louis|ポートルイス
sc|Victoria|ビクトリア
km|Moroni|モロニ
bw|Gaborone|ハボローネ
sz|Mbabane|ムババーネ|Lobamba
ls|Maseru|マセル
na|Windhoek|ウィントフック
za|Pretoria|プレトリア|Cape Town;Bloemfontein
tr|Ankara|アンカラ
cy|Nicosia|ニコシア
sy|Damascus|ダマスカス
lb|Beirut|ベイルート
il|Jerusalem|エルサレム|Tel Aviv
ps|Ramallah|ラマッラー|East Jerusalem;Jerusalem
jo|Amman|アンマン
iq|Baghdad|バグダード
sa|Riyadh|リヤド
ye|Sanaa|サヌア|Sana'a
om|Muscat|マスカット
ae|Abu Dhabi|アブダビ
qa|Doha|ドーハ
bh|Manama|マナーマ
kw|Kuwait City|クウェート|Kuwait
ge|Tbilisi|トビリシ
am|Yerevan|エレバン
az|Baku|バクー
ir|Tehran|テヘラン
kz|Astana|アスタナ|Nur-Sultan;Nursultan
uz|Tashkent|タシケント
tm|Ashgabat|アシガバート
kg|Bishkek|ビシュケク
tj|Dushanbe|ドゥシャンベ
af|Kabul|カブール
pk|Islamabad|イスラマバード
in|New Delhi|ニューデリー|Delhi
np|Kathmandu|カトマンズ
bt|Thimphu|ティンプー
bd|Dhaka|ダッカ|Dacca
lk|Sri Jayawardenepura Kotte|スリジャヤワルダナプラコッテ|Kotte;Colombo
mv|Male|マレ|Malé
mm|Naypyidaw|ネピドー|Nay Pyi Taw
th|Bangkok|バンコク
la|Vientiane|ビエンチャン
kh|Phnom Penh|プノンペン
vn|Hanoi|ハノイ
my|Kuala Lumpur|クアラルンプール|Putrajaya
sg|Singapore|シンガポール
id|Jakarta|ジャカルタ
bn|Bandar Seri Begawan|バンダルスリブガワン
ph|Manila|マニラ
tl|Dili|ディリ
cn|Beijing|北京|Peking;ペキン
mn|Ulaanbaatar|ウランバートル
kp|Pyongyang|平壌|ピョンヤン
kr|Seoul|ソウル
jp|Tokyo|東京|とうきょう
tw|Taipei|台北|タイペイ
fr|Paris|パリ
be|Brussels|ブリュッセル|Bruxelles
nl|Amsterdam|アムステルダム|The Hague
lu|Luxembourg|ルクセンブルク|Luxembourg City
de|Berlin|ベルリン
ch|Bern|ベルン|Berne
at|Vienna|ウィーン|Wien
li|Vaduz|ファドゥーツ
mc|Monaco|モナコ
gb|London|ロンドン
ie|Dublin|ダブリン
is|Reykjavik|レイキャビク|Reykjavík
no|Oslo|オスロ
se|Stockholm|ストックホルム
fi|Helsinki|ヘルシンキ
dk|Copenhagen|コペンハーゲン|Kobenhavn
ee|Tallinn|タリン
lv|Riga|リガ
lt|Vilnius|ビリニュス
by|Minsk|ミンスク
pl|Warsaw|ワルシャワ|Warszawa
ua|Kyiv|キーウ|Kiev;キエフ
md|Chisinau|キシナウ|Chișinău
cz|Prague|プラハ|Praha
sk|Bratislava|ブラチスラバ
hu|Budapest|ブダペスト
ro|Bucharest|ブカレスト|Bucuresti
bg|Sofia|ソフィア
ru|Moscow|モスクワ|Moskva
pt|Lisbon|リスボン|Lisboa
es|Madrid|マドリード
ad|Andorra la Vella|アンドラ・ラ・ベリャ|アンドララベリャ
it|Rome|ローマ|Roma
sm|San Marino|サンマリノ
va|Vatican City|バチカン|バチカン市国
mt|Valletta|バレッタ
si|Ljubljana|リュブリャナ
hr|Zagreb|ザグレブ
ba|Sarajevo|サラエボ
rs|Belgrade|ベオグラード|Beograd
me|Podgorica|ポドゴリツァ
xk|Pristina|プリシュティナ|Prishtina;Prishtinë
mk|Skopje|スコピエ
al|Tirana|ティラナ
gr|Athens|アテネ|Athina
ca|Ottawa|オタワ
us|Washington, D.C.|ワシントンD.C.|Washington;Washington DC;ワシントン
mx|Mexico City|メキシコシティ
gt|Guatemala City|グアテマラシティ|Guatemala
bz|Belmopan|ベルモパン
sv|San Salvador|サンサルバドル
hn|Tegucigalpa|テグシガルパ
ni|Managua|マナグア
cr|San Jose|サンホセ|San José
pa|Panama City|パナマシティ|Panama
cu|Havana|ハバナ|La Habana
jm|Kingston|キングストン
ht|Port-au-Prince|ポルトープランス
do|Santo Domingo|サントドミンゴ
bs|Nassau|ナッソー
ag|Saint John's|セントジョンズ|St. John's;St Johns
kn|Basseterre|バセテール
dm|Roseau|ロゾー
lc|Castries|カストリーズ
vc|Kingstown|キングズタウン
bb|Bridgetown|ブリッジタウン
gd|Saint George's|セントジョージズ|St. George's;St Georges
tt|Port of Spain|ポートオブスペイン
co|Bogota|ボゴタ|Bogotá
ve|Caracas|カラカス
gy|Georgetown|ジョージタウン
sr|Paramaribo|パラマリボ
ec|Quito|キト
pe|Lima|リマ
bo|Sucre|スクレ|La Paz
br|Brasilia|ブラジリア|Brasília
py|Asuncion|アスンシオン|Asunción
uy|Montevideo|モンテビデオ
ar|Buenos Aires|ブエノスアイレス
cl|Santiago|サンティアゴ
au|Canberra|キャンベラ
nz|Wellington|ウェリントン
pg|Port Moresby|ポートモレスビー
sb|Honiara|ホニアラ
vu|Port Vila|ポートビラ
fj|Suva|スバ
pw|Ngerulmud|マルキョク|Melekeok
fm|Palikir|パリキール
mh|Majuro|マジュロ
nr|Yaren|ヤレン
ki|Tarawa|タラワ|South Tarawa
ws|Apia|アピア
to|Nuku'alofa|ヌクアロファ|Nukualofa
tv|Funafuti|フナフティ`;

export const NUM: Record<string, number> = {
  af: 4, al: 8, dz: 12, ad: 20, ao: 24, ag: 28, az: 31, ar: 32, au: 36, at: 40,
  bs: 44, bh: 48, bd: 50, am: 51, bb: 52, be: 56, bt: 64, bo: 68, ba: 70, bw: 72,
  br: 76, bz: 84, sb: 90, bn: 96, bg: 100, mm: 104, bi: 108, by: 112, kh: 116, cm: 120,
  ca: 124, cv: 132, cf: 140, lk: 144, td: 148, cl: 152, cn: 156, tw: 158, co: 170, km: 174,
  cg: 178, cd: 180, cr: 188, hr: 191, cu: 192, cy: 196, cz: 203, bj: 204, dk: 208, dm: 212,
  do: 214, ec: 218, sv: 222, gq: 226, et: 231, er: 232, ee: 233, fj: 242, fi: 246, fr: 250,
  dj: 262, ga: 266, ge: 268, gm: 270, ps: 275, de: 276, gh: 288, ki: 296, gr: 300, gd: 308,
  gt: 320, gn: 324, gy: 328, ht: 332, va: 336, hn: 340, hu: 348, is: 352, in: 356, id: 360,
  ir: 364, iq: 368, ie: 372, il: 376, it: 380, ci: 384, jm: 388, jp: 392, kz: 398, jo: 400,
  ke: 404, kp: 408, kr: 410, kw: 414, kg: 417, la: 418, lb: 422, ls: 426, lv: 428, lr: 430,
  ly: 434, li: 438, lt: 440, lu: 442, mg: 450, mw: 454, my: 458, mv: 462, ml: 466, mt: 470,
  mr: 478, mu: 480, mx: 484, mc: 492, mn: 496, md: 498, me: 499, ma: 504, mz: 508, om: 512,
  na: 516, nr: 520, np: 524, nl: 528, vu: 548, nz: 554, ni: 558, ne: 562, ng: 566, no: 578,
  fm: 583, mh: 584, pw: 585, pk: 586, pa: 591, pg: 598, py: 600, pe: 604, ph: 608, pl: 616,
  pt: 620, gw: 624, tl: 626, qa: 634, ro: 642, ru: 643, rw: 646, kn: 659, lc: 662, vc: 670,
  sm: 674, st: 678, sa: 682, sn: 686, rs: 688, sc: 690, sl: 694, sg: 702, sk: 703, vn: 704,
  si: 705, so: 706, za: 710, zw: 716, es: 724, ss: 728, sd: 729, sr: 740, sz: 748, se: 752,
  ch: 756, sy: 760, tj: 762, th: 764, tg: 768, to: 776, tt: 780, ae: 784, tn: 788, tr: 792,
  tm: 795, tv: 798, ug: 800, ua: 804, mk: 807, eg: 818, gb: 826, tz: 834, us: 840, bf: 854,
  uy: 858, uz: 860, ve: 862, ws: 882, ye: 887, zm: 894,
};

export const NUM2CODE: Record<number, string> = Object.fromEntries(
  Object.entries(NUM).map(([k, v]) => [v, k])
);

export const NATURAL_EARTH_ALIASES: Record<string, string> = {
  "dem rep congo": "cd",
  "central african rep": "cf",
  "dominican rep": "do",
  "eq guinea": "gq",
  "bosnia and herz": "ba",
  "solomon is": "sb",
  "marshall is": "mh",
  "s sudan": "ss",
  "antigua and barb": "ag",
  "st vin and gren": "vc",
  "n cyprus": "cy",
  "somaliland": "so",
  "kosovo": "xk",
  "st kitts and nevis": "kn",
  "st lucia": "lc",
  "sao tome and principe": "st",
  "united states of america": "us",
  "macedonia": "mk",
  "swaziland": "sz",
  "timor leste": "tl",
  "czechia": "cz",
  "cote divoire": "ci",
  "ivory coast": "ci",
  "brunei": "bn",
  "lao pdr": "la",
  "viet nam": "vn",
  "syria": "sy",
  "iran": "ir",
  "russia": "ru",
  "south korea": "kr",
  "north korea": "kp",
  "korea": "kr",
  "taiwan": "tw",
  "palestine": "ps",
  "vatican": "va",
  "holy see": "va",
  "bahamas": "bs",
  "gambia": "gm",
  "congo": "cg",
};

export const LESSONS: Lesson[] = [
  { id: "afN", region: "Africa", en: "North Africa", ja: "北アフリカ", codes: ["dz", "eg", "ly", "ma", "sd", "tn"] },
  { id: "afW1", region: "Africa", en: "West Africa Coast", ja: "西アフリカ沿岸", codes: ["sn", "gm", "gw", "gn", "sl", "lr", "ci", "gh"] },
  { id: "afW2", region: "Africa", en: "Sahel & Gulf of Guinea", ja: "サヘル・ギニア湾", codes: ["cv", "mr", "ml", "bf", "ne", "tg", "bj", "ng"] },
  { id: "afC", region: "Africa", en: "Central Africa", ja: "中部アフリカ", codes: ["ao", "cm", "cf", "td", "cg", "cd", "gq", "ga", "st"] },
  { id: "afE1", region: "Africa", en: "Horn & Nile Basin", ja: "アフリカの角・ナイル", codes: ["dj", "er", "et", "so", "ss", "ke", "ug"] },
  { id: "afE2", region: "Africa", en: "Great Lakes & Zambezi", ja: "アフリカ大湖沼・南部内陸", codes: ["rw", "bi", "tz", "mw", "zm", "zw", "mz"] },
  { id: "afI", region: "Africa", en: "Indian Ocean Islands", ja: "インド洋の島々", codes: ["mg", "mu", "sc", "km"] },
  { id: "afS", region: "Africa", en: "Southern Africa", ja: "南部アフリカ", codes: ["bw", "sz", "ls", "na", "za"] },
  { id: "asL", region: "Asia", en: "Turkey & the Levant", ja: "トルコ・レバント", codes: ["tr", "cy", "sy", "lb", "il", "ps", "jo", "iq"] },
  { id: "asA", region: "Asia", en: "Arabian Peninsula", ja: "アラビア半島", codes: ["sa", "ye", "om", "ae", "qa", "bh", "kw"] },
  { id: "asC", region: "Asia", en: "Caucasus & Iran", ja: "コーカサス・イラン", codes: ["ge", "am", "az", "ir"] },
  { id: "asCe", region: "Asia", en: "Central Asia", ja: "中央アジア", codes: ["kz", "uz", "tm", "kg", "tj"] },
  { id: "asS", region: "Asia", en: "South Asia", ja: "南アジア", codes: ["af", "pk", "in", "np", "bt", "bd", "lk", "mv"] },
  { id: "asM", region: "Asia", en: "Mainland Southeast Asia", ja: "東南アジア本土", codes: ["mm", "th", "la", "kh", "vn"] },
  { id: "asI", region: "Asia", en: "Maritime Southeast Asia", ja: "東南アジア島嶼部", codes: ["my", "sg", "id", "bn", "ph", "tl"] },
  { id: "asE", region: "Asia", en: "East Asia", ja: "東アジア", codes: ["cn", "mn", "kp", "kr", "jp", "tw"] },
  { id: "euW", region: "Europe", en: "Western Europe", ja: "西ヨーロッパ", codes: ["fr", "be", "nl", "lu", "de", "ch", "at", "li", "mc"] },
  { id: "euN", region: "Europe", en: "British Isles & Nordics", ja: "英・アイルランド・北欧", codes: ["gb", "ie", "is", "no", "se", "fi", "dk"] },
  { id: "euB", region: "Europe", en: "Baltics & Eastern Plain", ja: "バルト・東欧平原", codes: ["ee", "lv", "lt", "by", "pl", "ua", "md"] },
  { id: "euC", region: "Europe", en: "Central Europe & Russia", ja: "中欧・黒海・ロシア", codes: ["cz", "sk", "hu", "ro", "bg", "ru"] },
  { id: "euS", region: "Europe", en: "Iberia & Italy", ja: "イベリア・イタリア", codes: ["pt", "es", "ad", "it", "sm", "va", "mt"] },
  { id: "euBa", region: "Europe", en: "Balkans & Greece", ja: "バルカン半島・ギリシャ", codes: ["si", "hr", "ba", "rs", "me", "xk", "mk", "al", "gr"] },
  { id: "naN", region: "North America", en: "North & Northern Central America", ja: "北米・中米北部", codes: ["ca", "us", "mx", "gt", "bz", "sv", "hn"] },
  { id: "naG", region: "North America", en: "Southern Central America", ja: "中米南部", codes: ["ni", "cr", "pa"] },
  { id: "cbG", region: "Caribbean", en: "Greater Antilles & Bahamas", ja: "大アンティル・バハマ", codes: ["cu", "jm", "ht", "do", "bs"] },
  { id: "naL", region: "Caribbean", en: "Lesser Antilles", ja: "小アンティル諸島", codes: ["ag", "kn", "dm", "lc", "vc", "bb", "gd", "tt"] },
  { id: "saN", region: "South America", en: "Northern & Andean South America", ja: "南米北部・アンデス", codes: ["co", "ve", "gy", "sr", "ec", "pe", "bo"] },
  { id: "saS", region: "South America", en: "Southern Cone & Brazil", ja: "ブラジル・南米南部", codes: ["br", "py", "uy", "ar", "cl"] },
  { id: "ocA", region: "Oceania", en: "Australia, NZ & Melanesia", ja: "豪州・NZ・メラネシア", codes: ["au", "nz", "pg", "sb", "vu", "fj"] },
  { id: "ocM", region: "Oceania", en: "Micronesia", ja: "ミクロネシア", codes: ["pw", "fm", "mh", "nr", "ki"] },
  { id: "ocP", region: "Oceania", en: "Polynesia", ja: "ポリネシア", codes: ["ws", "to", "tv"] },
];

export const SUBS: SubRegion[] = [
  { id: "nAfrica", region: "Africa", en: "North Africa", ja: "北アフリカ", codes: ["dz", "eg", "ly", "ma", "sd", "tn"] },
  { id: "wAfrica", region: "Africa", en: "West Africa", ja: "西アフリカ", codes: ["sn", "gm", "gw", "gn", "sl", "lr", "ci", "gh", "cv", "mr", "ml", "bf", "ne", "tg", "bj", "ng"] },
  { id: "cAfrica", region: "Africa", en: "Central Africa", ja: "中部アフリカ", codes: ["ao", "cm", "cf", "td", "cg", "cd", "gq", "ga", "st"] },
  { id: "eAfrica", region: "Africa", en: "East Africa & Indian Ocean", ja: "東アフリカ・インド洋", codes: ["dj", "er", "et", "so", "ss", "ke", "ug", "rw", "bi", "tz", "mw", "zm", "zw", "mz", "mg", "mu", "sc", "km"] },
  { id: "sAfrica", region: "Africa", en: "Southern Africa", ja: "南部アフリカ", codes: ["bw", "sz", "ls", "na", "za"] },
  { id: "meCaucasus", region: "Asia", en: "Middle East & Caucasus", ja: "中東・コーカサス", codes: ["tr", "cy", "sy", "lb", "il", "ps", "jo", "iq", "sa", "ye", "om", "ae", "qa", "bh", "kw", "ge", "am", "az", "ir"] },
  { id: "cAsia", region: "Asia", en: "Central Asia", ja: "中央アジア", codes: ["kz", "uz", "tm", "kg", "tj"] },
  { id: "sAsia", region: "Asia", en: "South Asia", ja: "南アジア", codes: ["af", "pk", "in", "np", "bt", "bd", "lk", "mv"] },
  { id: "seAsia", region: "Asia", en: "Southeast Asia", ja: "東南アジア", codes: ["mm", "th", "la", "kh", "vn", "my", "sg", "id", "bn", "ph", "tl"] },
  { id: "eAsia", region: "Asia", en: "East Asia", ja: "東アジア", codes: ["cn", "mn", "kp", "kr", "jp", "tw"] },
  { id: "wEurope", region: "Europe", en: "Western Europe", ja: "西ヨーロッパ", codes: ["fr", "be", "nl", "lu", "de", "ch", "at", "li", "mc"] },
  { id: "nEurope", region: "Europe", en: "Northern Europe", ja: "北ヨーロッパ", codes: ["gb", "ie", "is", "no", "se", "fi", "dk", "ee", "lv", "lt"] },
  { id: "sEurope", region: "Europe", en: "Southern Europe", ja: "南ヨーロッパ", codes: ["pt", "es", "ad", "it", "sm", "va", "mt", "si", "hr", "ba", "rs", "me", "xk", "mk", "al", "gr"] },
  { id: "eEurope", region: "Europe", en: "Eastern Europe", ja: "東ヨーロッパ", codes: ["by", "pl", "ua", "md", "cz", "sk", "hu", "ro", "bg", "ru"] },
  { id: "nAmerica", region: "North America", en: "North America", ja: "北アメリカ", codes: ["ca", "us", "mx"] },
  { id: "cAmerica", region: "North America", en: "Central America", ja: "中央アメリカ", codes: ["gt", "bz", "sv", "hn", "ni", "cr", "pa"] },
  { id: "caribbean", region: "Caribbean", en: "Caribbean", ja: "カリブ海", codes: ["cu", "jm", "ht", "do", "bs", "ag", "kn", "dm", "lc", "vc", "bb", "gd", "tt"] },
  { id: "sAmerica", region: "South America", en: "South America", ja: "南アメリカ", codes: ["co", "ve", "gy", "sr", "ec", "pe", "bo", "br", "py", "uy", "ar", "cl"] },
  { id: "auNz", region: "Oceania", en: "Australia & NZ", ja: "オーストラリア・NZ", codes: ["au", "nz"] },
  { id: "melanesia", region: "Oceania", en: "Melanesia", ja: "メラネシア", codes: ["pg", "sb", "vu", "fj"] },
  { id: "micronesia", region: "Oceania", en: "Micronesia", ja: "ミクロネシア", codes: ["pw", "fm", "mh", "nr", "ki"] },
  { id: "polynesia", region: "Oceania", en: "Polynesia", ja: "ポリネシア", codes: ["ws", "to", "tv"] },
];

export const REGION_TIPS: Record<RegionId, { en: string[]; ja: string[] }> = {
  Africa: {
    en: [
      "Anchor North Africa west-to-east along the Mediterranean: Morocco, Algeria, Tunisia, Libya, Egypt.",
      "Spot the two Congo countries by river bank: smaller Republic of the Congo sits north/west of huge DR Congo.",
      "Lesotho is completely enclosed inside South Africa, while Eswatini sits along the Mozambique border.",
    ],
    ja: [
      "北アフリカは地中海沿いに西から東へ「モロッコ→アルジェリア→チュニジア→リビア→エジプト」と覚えましょう。",
      "2つのコンゴは大きさで区別：北側の細長い方がコンゴ共和国、中央の巨大な方がコンゴ民主共和国です。",
      "レソトは南アフリカに完全に囲まれており、エスワティニはモザンビーク国境沿いにあります。",
    ],
  },
  Asia: {
    en: [
      'Central Asia’s five "-stan" republics stretch east of the Caspian Sea, with Kazakhstan across the north.',
      "In mainland Southeast Asia, Laos is the only landlocked country, wedged between Thailand and Vietnam.",
      "Look at the Caucasus stack between the Black and Caspian seas: Georgia on top, Armenia west, Azerbaijan east.",
    ],
    ja: [
      "中央アジアの5つの「〜スタン」はカスピ海の東に並び、北側の巨大な国がカザフスタンです。",
      "東南アジア本土で唯一の内陸国はラオス。タイとベトナムの間に位置しています。",
      "黒海とカスピ海の間のコーカサスは、北がジョージア、南西がアルメニア、東がアゼルバイジャンです。",
    ],
  },
  Europe: {
    en: [
      "Count the three Baltics north-to-south alphabetically: Estonia, Latvia, Lithuania.",
      "Benelux sits neatly between France and Germany: Belgium south, Netherlands north, Luxembourg tucked in the corner.",
      "In the Balkans, Slovenia and Croatia curve along the Adriatic before Bosnia, Montenegro and Albania.",
    ],
    ja: [
      "バルト三国は北からアルファベット順・英語順（エストニア→ラトビア→リトアニア）で並びます。",
      "ベネルクス三国はフランスとドイツの間：北がオランダ、南がベルギー、南東の角がルクセンブルクです。",
      "バルカン半島はアドリア海沿いにスロベニア、クロアチア、モンテネグロ、アルバニアと南下します。",
    ],
  },
  "North America": {
    en: [
      "Walk the Central American bridge south from Mexico: Belize & Guatemala, then Honduras & El Salvador, Nicaragua, Costa Rica, Panama.",
      "El Salvador is the only Central American country without a Caribbean coastline.",
    ],
    ja: [
      "中米はメキシコから南へ：グアテマラ・ベリーズ → ホンジュラス・エルサルバドル → ニカラグア → コスタリカ → パナマ。",
      "エルサルバドルは中央アメリカで唯一、カリブ海（大西洋側）に面していません。",
    ],
  },
  Caribbean: {
    en: [
      "Hispaniola is shared by two nations: Haiti on the western third, Dominican Republic on the eastern two-thirds.",
      "The Lesser Antilles arc southward from Antigua & Barbuda down to Grenada, with Barbados set just to the east.",
    ],
    ja: [
      "イスパニョーラ島は西3分の1がハイチ、東3分の2がドミニカ共和国です。",
      "小アンティル諸島は北から南へ弧を描いて並び、バルバドスだけ少し東の大西洋側にあります。",
    ],
  },
  "South America": {
    en: [
      "Only two South American countries are landlocked: Bolivia (high Andes) and Paraguay (central basin).",
      "Remember the three Guianas on the northeast coast west-to-east: Guyana, Suriname, and French Guiana (France).",
    ],
    ja: [
      "南米で内陸国は2つだけ：アンデス高地のボリビアと、内陸のパラグアイです。",
      "北東岸のギアナ地方は西からガイアナ、スリナム、そしてフランス領ギアナの順に並びます。",
    ],
  },
  Oceania: {
    en: [
      "Melanesia (PNG, Solomon Islands, Vanuatu, Fiji) arcs northeast of Australia.",
      "Micronesia sits north of the equator (Palau, FSM, Marshall Islands, Nauru, Kiribati); Polynesia lies to the east.",
    ],
    ja: [
      "メラネシア（パプアニューギニア、ソロモン諸島、バヌアツ、フィジー）は豪州の北東に弧を描きます。",
      "ミクロネシアは主に赤道の北側、ポリネシア（サモア、トンガ、ツバル）はその東から南に広がります。",
    ],
  },
};

export const FLAG_REGION_TIPS: Record<RegionId, { en: string[]; ja: string[] }> = {
  Africa: {
    en: [
      "Green, gold, and red Pan-African colors (inspired by Ethiopia) appear across West, Central, and East Africa — focus on star positions and stripe direction (Ghana vs Cameroon vs Senegal vs Mali).",
      "Tell look-alike horizontal tricolors apart by detail: Niger has an orange disk (unlike India’s wheel), while Chad’s blue is darker than Romania’s or shares Guinea-Mali stripe contrasts.",
    ],
    ja: [
      "エチオピアに由来する緑・黄・赤の汎アフリカ色は各地で登場します。縦横の向きと星の数・位置（ガーナ・カメルーン・セネガル・マリなど）に注目しましょう。",
      "似やすい横三色旗は細部で判別：ニジェールは中央がオレンジの円、チャドとルーマニアは青の濃さ（ほぼ同じ）など細かな紋章で覚えましょう。",
    ],
  },
  Asia: {
    en: [
      "Arab nations often combine black, white, green, and red (Iraq, Syria, Jordan, Yemen, UAE, Kuwait, Oman, Palestine) — anchor on triangles, stars, or scripts.",
      "Spot South & East Asian emblems cleanly: Bhutan’s dragon, Nepal’s double-pennant shape, Sri Lanka’s lion, Mongolia’s Soyombo symbol, and Kazakhstan’s soaring eagle.",
    ],
    ja: [
      "中東アラブ諸国は黒・白・緑・赤の4色（汎アラブ色）が多く、左側の三角形・台形や星の数（ヨルダン、パレスチナ、UAE、クウェートなど）が見分けポイントです。",
      "東・南アジアは固有シンボルが鍵：ブータンの龍、ネパールの唯一の長方形でない二重三角、スリランカのライオン、モンゴルのソヨンボ、カザフスタンの太陽と鷲。",
    ],
  },
  Europe: {
    en: [
      "Nordic crosses all share the off-center cross (Norway, Sweden, Finland, Denmark, Iceland) — compare base colors and fimbriation outlines.",
      "Distinguish Slavic tricolors (Russia, Slovakia, Slovenia, Serbia, Croatia) by coat-of-arms placement, and tell Belgium (vertical black-yellow-red) from Germany (horizontal).",
    ],
    ja: [
      "北欧5か国（スウェーデン・ノルウェー・フィンランド・デンマーク・アイスランド）はすべて左寄りの「スカンジナビア十字」。配色と縁取りの有無で覚えましょう。",
      "スラブ諸国（ロシア・スロバキア・スロベニア・セルビア・クロアチア）は白・青・赤の順に紋章の位置、ベルギー（縦）とドイツ（横）は向きで区別します。",
    ],
  },
  "North America": {
    en: [
      "Central American flags inherit the blue-white-blue stripes of the old Federal Republic (Honduras 5 stars, Nicaragua volcano triangle, El Salvador coat of arms, Guatemala sky-blue vertical bands).",
      "Costa Rica doubles up with a central red band; Belize features a distinctive woodcutters coat of arms on dark blue.",
    ],
    ja: [
      "中米諸国は旧中米連邦に由来する青・白・青の配色が目印：ホンジュラスは5つの星、ニカラグアとエルサルバドルは中央紋章、グアテマラは縦縞です。",
      "コスタリカは中央に太い赤帯が入り、ベリーズは濃紺に2人の木こりの紋章が特徴です。",
    ],
  },
  Caribbean: {
    en: [
      "Caribbean flags use bold geometric diagonals and icons: Jamaica’s gold saltire, Bahamas’ aquamarine & black triangle, Barbados’ broken trident, Trinidad’s black-and-white diagonal.",
      "Eastern Caribbean islands favor bright emblems: Saint Lucia’s Piton triangles, Antigua’s rising sun, Saint Kitts’ diagonal stars, Dominica’s purple Sisserou parrot.",
    ],
    ja: [
      "カリブ海は幾何学模様と象徴的アイコンが鮮やか：ジャマイカの斜め十字、バハマの水色と黒三角、バルバドスの三叉槍、トリニダード・トバゴの斜め黒帯。",
      "東カリブの小島国も個性的：セントルシアの双子山三角、アンティグアの昇る太陽、ドミニカの紫のオウム（珍しい紫色使用国）が目印です。",
    ],
  },
  "South America": {
    en: [
      "Gran Colombia trio (Colombia, Venezuela, Ecuador) all fly yellow-blue-red: Colombia has half-width yellow & no emblem, Venezuela adds an arc of 8 stars, Ecuador displays the Andean condor crest.",
      "Look for the Sun of May on Argentina & Uruguay, Paraguay’s unique two-sided seal, and Brazil’s starry celestial globe.",
    ],
    ja: [
      "旧大コロンビアの3国（コロンビア・ベネズエラ・エクアドル）は黄・青・赤が共通。コロンビアは紋章なし、ベネズエラは弧状の星、エクアドルはコンドルの紋章入りです。",
      "アルゼンチンとウルグアイは「五月の太陽」、ブラジルは天球儀、パラグアイは表裏で紋章が異なるユニークな国旗です。",
    ],
  },
  Oceania: {
    en: [
      "Compare Blue/Red Ensigns carefully: Australia has a large 7-point Commonwealth Star + white Southern Cross; New Zealand has 4 red stars; Fiji uses sky blue with its shield; Tuvalu has 9 yellow stars.",
      "Spot native Pacific icons cleanly: Kiribati’s rising sun & frigatebird, Papua New Guinea’s bird of paradise, Nauru’s 12-point star below a gold equator line, Palau’s off-center yellow moon.",
    ],
    ja: [
      "ユニオンジャック入りは細部で識別：オーストラリアは大きな七稜星＋白い南十字星、NZは赤い星4つ、フィジーは水色地＋盾紋章、ツバルは水色地＋9つの黄色い星。",
      "太平洋独自の象徴も豊富：キリバスのグンカンドリと朝日、パプアニューギニアの極楽鳥、ナウルの赤道線と星、パラオの少し左寄りの満月。",
    ],
  },
};

export const REGION_LABELS: Record<RegionId, { en: string; ja: string }> = {
  Africa: { en: "Africa", ja: "アフリカ" },
  Asia: { en: "Asia", ja: "アジア" },
  Europe: { en: "Europe", ja: "ヨーロッパ" },
  "North America": { en: "North America", ja: "北アメリカ" },
  "South America": { en: "South America", ja: "南アメリカ" },
  Caribbean: { en: "Caribbean", ja: "カリブ海" },
  Oceania: { en: "Oceania", ja: "オセアニア" },
};

export const REGION_BOXES: Record<RegionId, [number, number, number, number]> = {
  Africa: [-22, -37, 54, 38],
  Asia: [25, -12, 150, 56],
  Europe: [-26, 34, 62, 72],
  "North America": [-170, 6, -52, 75],
  Caribbean: [-86, 9, -58, 28],
  "South America": [-84, -57, -33, 14],
  Oceania: [110, -49, 205, 22],
};

function codeToEmoji(code: string): string {
  const upper = code.toUpperCase();
  if (upper === "XK") return "🇽🇰";
  return String.fromCodePoint(...[...upper].map((c) => 127462 + c.charCodeAt(0) - 65));
}

function parseLineMap(raw: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const line of raw.trim().split("\n")) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const code = line.slice(0, idx).trim();
    out[code] = line
      .slice(idx + 1)
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return out;
}

function parsePipeMap(raw: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const line of raw.trim().split("\n")) {
    const parts = line.split("|");
    if (parts.length < 2) continue;
    out[parts[0].trim()] = parts.slice(1).map((s) => s.trim());
  }
  return out;
}

const JA_MAP = parseLineMap(JA_RAW);
const TIPS_MAP = parsePipeMap(TIPS_RAW);
const CAP_MAP = parsePipeMap(CAP_RAW);

const CODE_TO_REGION: Record<string, RegionId> = {};
for (const l of LESSONS) {
  for (const c of l.codes) CODE_TO_REGION[c] = l.region;
}

const CODE_TO_SUB: Record<string, string> = {};
for (const s of SUBS) {
  for (const c of s.codes) CODE_TO_SUB[c] = s.id;
}

export const COUNTRIES: Country[] = COUNTRIES_RAW.map(([code, name, ...alts]) => {
  const jaList = JA_MAP[code] || [name];
  const tip = TIPS_MAP[code] || ["", ""];
  const cap = CAP_MAP[code] || ["", "", ""];
  const listTier: 193 | 195 | 197 =
    code === "tw" || code === "xk" ? 197 : code === "va" || code === "ps" ? 195 : 193;

  return {
    code,
    name,
    alts,
    ja: jaList[0],
    jaAlts: jaList.slice(1),
    tipEn: tip[0] || "",
    tipJa: tip[1] || tip[0] || "",
    capEn: cap[0] || "",
    capJa: cap[1] || cap[0] || "",
    capAlts: cap[2]
      ? cap[2]
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean)
      : [],
    region: CODE_TO_REGION[code] || "Europe",
    subRegion: CODE_TO_SUB[code] || "wEurope",
    emoji: codeToEmoji(code),
    numId: NUM[code] ?? null,
    listTier,
  };
});

export const COUNTRY_BY_CODE: Record<string, Country> = Object.fromEntries(
  COUNTRIES.map((c) => [c.code, c])
);

export const REGIONS: Record<RegionId, Country[]> = {
  Africa: [],
  Asia: [],
  Europe: [],
  "North America": [],
  "South America": [],
  Caribbean: [],
  Oceania: [],
};

for (const c of COUNTRIES) REGIONS[c.region].push(c);

export function getActiveCountries(mode: ListMode): Country[] {
  const maxTier = mode === "193" ? 193 : mode === "195" ? 195 : 197;
  return COUNTRIES.filter((c) => c.listTier <= maxTier);
}

export function isCodeInListMode(code: string, mode: ListMode): boolean {
  const c = COUNTRY_BY_CODE[code];
  if (!c) return false;
  const maxTier = mode === "193" ? 193 : mode === "195" ? 195 : 197;
  return c.listTier <= maxTier;
}

export function getLessonsForRegion(region: RegionId, mode: ListMode): Lesson[] {
  return LESSONS.filter((l) => l.region === region)
    .map((l) => ({
      ...l,
      codes: l.codes.filter((c) => isCodeInListMode(c, mode)),
    }))
    .filter((l) => l.codes.length >= 2);
}

export function flagUrl(code: string): string {
  return `https://flagcdn.com/w320/${code.toLowerCase()}.png`;
}
