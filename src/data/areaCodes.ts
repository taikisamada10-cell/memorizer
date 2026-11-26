import type {
  AreaCodeLesson,
  AreaCodeRegion,
  AreaCodeState,
} from "../types.ts";

export const AC_REGIONS: AreaCodeRegion[] = [
  { id: "ne", en: "New England", ja: "ニューイングランド", states: ["ME", "NH", "VT", "MA", "RI", "CT"] },
  { id: "ma", en: "Mid-Atlantic", ja: "中部大西洋岸", states: ["NY", "NJ", "PA", "DE", "MD", "DC"] },
  { id: "se", en: "Southeast", ja: "南東部", states: ["VA", "WV", "NC", "SC", "GA", "FL", "AL", "MS", "TN", "KY"] },
  { id: "mw", en: "Midwest", ja: "中西部", states: ["OH", "IN", "IL", "MI", "WI", "MN", "IA", "MO"] },
  { id: "pl", en: "Plains", ja: "プレーンズ", states: ["ND", "SD", "NE", "KS"] },
  { id: "sc", en: "South Central", ja: "中南部", states: ["OK", "AR", "LA", "TX"] },
  { id: "mt", en: "Mountain West", ja: "山岳西部", states: ["MT", "ID", "WY", "CO", "UT", "NV", "AZ", "NM"] },
  { id: "pc", en: "Pacific & Far West", ja: "太平洋岸・極西部", states: ["WA", "OR", "CA", "AK", "HI"] },
  { id: "tr", en: "Territories", ja: "米国領土", states: ["PR", "VI", "GU", "MP", "AS"] },
];

export const AC_TILES: Record<string, [number, number]> = {
  AK: [1, 1], ME: [12, 1],
  WI: [7, 2], VT: [11, 2], NH: [12, 2],
  WA: [2, 3], ID: [3, 3], MT: [4, 3], ND: [5, 3], MN: [6, 3], IL: [7, 3], MI: [8, 3], NY: [10, 3], MA: [11, 3],
  OR: [2, 4], NV: [3, 4], WY: [4, 4], SD: [5, 4], IA: [6, 4], IN: [7, 4], OH: [8, 4], PA: [9, 4], NJ: [10, 4], CT: [11, 4], RI: [12, 4],
  CA: [2, 5], UT: [3, 5], CO: [4, 5], NE: [5, 5], MO: [6, 5], KY: [7, 5], WV: [8, 5], VA: [9, 5], MD: [10, 5], DE: [11, 5],
  AZ: [3, 6], NM: [4, 6], KS: [5, 6], AR: [6, 6], TN: [7, 6], NC: [8, 6], SC: [9, 6], DC: [10, 6],
  OK: [5, 7], LA: [6, 7], MS: [7, 7], AL: [8, 7], GA: [9, 7],
  HI: [1, 8], TX: [5, 8], FL: [10, 8], PR: [12, 8],
  GU: [1, 9], MP: [2, 9], AS: [3, 9], VI: [12, 9],
};

const AC_STATES_RAW = `ME|Maine|メイン|207|One of the original 1947 single-code states covering all of Maine.|1947年当初から続く単一市外局番（207）の州。
NH|New Hampshire|ニューハンプシャー|603|Single-code state (603) covering all of New Hampshire.|ニューハンプシャー州全域をカバーする単一局番。
VT|Vermont|バーモント|802|Single-code state (802) across all of Vermont.|バーモント州全域をカバーする単一局番（802）。
MA|Massachusetts|マサチューセッツ|339 351 413 508 617 774 781 857 978|Boston anchors 617 (one of the lowest 1947 digits), overlaid with 857; 413 covers western MA.|ボストンの617を軸に、西部は413、東部は508/781/978などのオーバーレイがある。
RI|Rhode Island|ロードアイランド|401|Tiny single-code state (401) since 1947.|1947年から変わらない単一局番（401）。
CT|Connecticut|コネチカット|203 475 860 959|203 covers the southwest coast (New Haven, Bridgeport); 860 covers Hartford and most of the state.|南西部は203/475、州都ハートフォードなど残りは860/959。
NY|New York|ニューヨーク|212 315 332 347 516 518 585 607 631 646 680 716 718 838 845 914 917 929 934|212 was the prized 1947 Manhattan code (shortest rotary dial); 718/347/929 cover outer boroughs; upstate spans 518, 315, 585, 716, 607.|マンハッタンの212はダイヤル式時代に最短だった1947年オリジナル局番。外縁区は718系、アップステートは518/315/716など。
NJ|New Jersey|ニュージャージー|201 551 609 640 732 848 856 862 908 973|201 was NJ's 1947 original (now Bergen/Hudson); 609 covers Trenton/Atlantic City; 973/862 Newark.|201はニュージャージーの1947年オリジナル。トレントンは609、ニューアークは973/862。
PA|Pennsylvania|ペンシルベニア|215 223 267 272 412 445 484 570 582 610 717 724 814 878|Philadelphia uses 215/267/445; Pittsburgh uses 412/878; central PA uses 717/223 and 814.|フィラデルフィアは215系、ピッツバーグは412系、中央部は717と814。
DE|Delaware|デラウェア|302|Single-code state (302) since 1947.|1947年から全域302の単一局番。
MD|Maryland|メリーランド|227 240 301 410 443 667|301/240/227 serve western MD and DC suburbs; 410/443/667 serve Baltimore and the Eastern Shore.|西部とDC郊外は301/240、ボルチモアと東岸は410/443/667。
DC|District of Columbia|ワシントンD.C.|202 771|202 is the iconic 1947 capital code; 771 was added as an overlay in 2021.|首都の象徴202に加え、2021年に771がオーバーレイされた。
VA|Virginia|バージニア|276 434 540 571 703 757 804 826 948|Northern Virginia uses 703/571; Richmond uses 804; Hampton Roads/Norfolk uses 757/948.|北部バージニアは703/571、リッチモンドは804、ノーフォーク周辺は757。
WV|West Virginia|ウェストバージニア|304 681|304 is the 1947 statewide code, overlaid with 681 in 2009.|全域304に2009年681がオーバーレイされた。
NC|North Carolina|ノースカロライナ|252 336 472 704 743 828 910 919 980 984|Charlotte is 704/980; Raleigh-Durham Triangle is 919/984; Piedmont Triad is 336/743; mountains 828.|シャーロットは704/980、ローリーは919/984、西部山岳地帯は828。
SC|South Carolina|サウスカロライナ|803 839 843 854 864|Columbia is 803/839; Charleston & coast are 843/854; Upstate Greenville is 864.|コロンビアは803、チャールストン沿岸は843、北西部は864。
GA|Georgia|ジョージア|229 404 470 478 678 706 762 770 912 943|Atlanta anchors 404 (plus 770, 678, 470, 943); Savannah is 912; Augusta/Columbus 706/762.|アトランタは404と770/678/470/943、サバンナは912。
FL|Florida|フロリダ|239 305 321 324 352 386 407 448 561 645 656 689 727 728 754 772 786 813 850 863 904 941 954|Miami is 305/786/645; Orlando is 407/689 (and Space Coast 321); Tampa is 813/656; Jacksonville 904/324.|マイアミ305、オーランド407、タンパ813、ジャクソンビル904を軸に多数の局番がある。
AL|Alabama|アラバマ|205 251 256 334 659 938|205 is Birmingham's 1947 code; Montgomery 334; Huntsville 256; Mobile 251.|バーミンガムの205が1947年オリジナル。州都モントゴメリー334、モバイル251。
MS|Mississippi|ミシシッピ|228 601 662 769|601/769 cover Jackson and southern MS; 662 north; 228 Gulf Coast.|ジャクソン周辺は601/769、北部は662、メキシコ湾岸は228。
TN|Tennessee|テネシー|423 615 629 731 865 901 931|Nashville is 615/629; Memphis is 901; Knoxville is 865; Chattanooga/east is 423.|ナッシュビル615、メンフィス901、ノックスビル865、チャタヌーガ423。
KY|Kentucky|ケンタッキー|270 364 502 606 859|Louisville is 502; Lexington is 859; eastern KY is 606; western KY is 270/364.|ルイビルは502、レキシントンは859、東部は606、西部は270/364。
OH|Ohio|オハイオ|216 220 234 283 326 330 380 419 440 513 567 614 740 937|Cleveland 216, Columbus 614/380, Cincinnati 513/283, Toledo 419/567, Dayton 937/326.|クリーブランド216、コロンバス614、シンシナティ513、トレド419、デイトン937。
IN|Indiana|インディアナ|219 260 317 463 574 765 812 930|Indianapolis is 317/463; northwest Gary/Hammond 219; South Bend 574; Fort Wayne 260; south 812/930.|州都インディアナポリスは317/463、南部は812/930。
IL|Illinois|イリノイ|217 224 309 312 331 447 464 618 630 708 730 773 779 815 847 872|Chicago Loop is 312 (and 773/872 citywide); collar suburbs 630/847/708; Springfield 217.|シカゴ中心部は312（市全域に773/872）、州都スプリングフィールドは217。
MI|Michigan|ミシガン|231 248 269 313 517 586 616 679 734 810 906 947 989|Detroit is 313; Grand Rapids 616; Lansing 517; Upper Peninsula 906.|デトロイト313、州都ランシング517、アッパー半島906。
WI|Wisconsin|ウィスコンシン|262 274 353 414 534 608 715 920|Milwaukee is 414; Madison is 608; Green Bay/Fox Valley 920/274; north 715/534.|ミルウォーキー414、マディソン608、グリーンベイ920、北部715。
MN|Minnesota|ミネソタ|218 320 507 612 651 763 952|Minneapolis is 612; St. Paul is 651; Duluth/north 218; south 507.|ミネアポリス612、セントポール651、北部ダルース218、南部507。
IA|Iowa|アイオワ|319 515 563 641 712|Des Moines is 515; Cedar Rapids 319; Davenport 563; Council Bluffs 712.|州都デモインは515、東部319/563、西部712。
MO|Missouri|ミズーリ|235 314 417 557 573 636 660 816 975|St. Louis is 314/557; Kansas City is 816/975; Springfield/Ozarks 417; Jefferson City 573/235.|セントルイス314、カンザスシティ816、州都ジェファーソンシティ573。
ND|North Dakota|ノースダコタ|701|Single-code state (701) covering all of North Dakota.|州全域701の単一局番。
SD|South Dakota|サウスダコタ|605|Single-code state (605) covering all of South Dakota.|州全域605の単一局番。
NE|Nebraska|ネブラスカ|308 402 531|402/531 serve Omaha, Lincoln & eastern NE; 308 serves western NE.|東部オマハ・リンカーンは402/531、西部は308。
KS|Kansas|カンザス|316 620 785 913|Wichita is 316; Kansas City KS is 913; Topeka/north is 785; southern/west KS is 620.|ウィチタ316、カンザスシティ913、州都トピカ785、南西部620。
OK|Oklahoma|オクラホマ|405 539 572 580 918|Oklahoma City is 405/572; Tulsa is 918/539; outer OK is 580.|オクラホマシティ405/572、タルサ918/539、周辺地域580。
AR|Arkansas|アーカンソー|327 479 501 870|Little Rock is 501; northwest (Fayetteville/Fort Smith) is 479; rest of state is 870/327.|リトルロック501、北西部479、その他は870/327。
LA|Louisiana|ルイジアナ|225 318 337 504 985|New Orleans is 504; Baton Rouge is 225; Lafayette/SW is 337; Shreveport/north 318.|ニューオーリンズ504、バトンルージュ225、西部337、北部318。
TX|Texas|テキサス|210 214 254 281 325 346 361 409 430 432 469 512 682 713 726 737 806 817 830 832 903 915 936 940 945 956 972 979|Dallas 214/469/972/945; Houston 713/281/832/346; Austin 512/737; San Antonio 210/726; El Paso 915.|ダラス214系、ヒューストン713系、オースティン512系、サンアントニオ210系など全米最多級。
MT|Montana|モンタナ|406|Single-code state (406) covering all of Montana.|州全域406の単一局番。
ID|Idaho|アイダホ|208 986|208 was Idaho's single code until 986 overlaid it in 2017.|長年単一だった208に、2017年986がオーバーレイされた。
WY|Wyoming|ワイオミング|307|Single-code state (307) covering all of Wyoming.|州全域307の単一局番。
CO|Colorado|コロラド|303 719 720 970 983|Denver metro is 303/720/983; Colorado Springs/south 719; mountains/north 970.|デンバー都市圏は303/720/983、南部は719、山岳・北部は970。
UT|Utah|ユタ|385 435 801|Salt Lake & Wasatch Front use 801/385; the rest of Utah uses 435.|ソルトレイク周辺は801/385、その他の地域は435。
NV|Nevada|ネバダ|702 725 775|Las Vegas/Clark County uses 702/725; Reno and the rest of Nevada use 775.|ラスベガス周辺は702/725、リノなど州の大部分は775。
AZ|Arizona|アリゾナ|480 520 602 623 928|Phoenix metro uses 602/480/623; Tucson is 520; northern/rural AZ is 928.|フェニックス都市圏は602/480/623、ツーソン520、その他は928。
NM|New Mexico|ニューメキシコ|505 575|505 covers Albuquerque/Santa Fe/NW; 575 covers the rest of NM.|アルバカーキ・サンタフェは505、残りは575。
WA|Washington|ワシントン|206 253 360 425 509 564|Seattle is 206; Tacoma 253; Eastside 425; western WA 360/564; eastern WA 509.|シアトル206、タコマ253、西部360/564、東部509。
OR|Oregon|オレゴン|458 503 541 971|Portland/Salem/NW use 503/971; the rest of Oregon uses 541/458.|ポートランド・セーラムは503/971、その他の地域は541/458。
CA|California|カリフォルニア|209 213 279 310 323 341 350 408 415 424 442 510 530 559 562 619 626 628 650 657 661 669 707 714 747 760 805 818 820 831 858 909 916 925 949 951|LA anchors 213/323/310/818; SF is 415/628; Silicon Valley 408/650; San Diego 619/858; Sacramento 916/279.|LAは213/323/310、SFは415/628、シリコンバレー408/650、サンディエゴ619/858。
AK|Alaska|アラスカ|907|Single-code state (907) across all of Alaska.|州全域907の単一局番。
HI|Hawaii|ハワイ|808|Single-code state (808) across all Hawaiian Islands.|ハワイ諸島全域808の単一局番。
PR|Puerto Rico|プエルトリコ|787 939|Islandwide overlay: 787 and 939.|プエルトリコ全域の787と939。
VI|US Virgin Islands|米領ヴァージン諸島|340|Single-code territory (340).|米領ヴァージン諸島全域の340。
GU|Guam|グアム|671|Single-code Pacific territory (671).|グアム全域の671。
MP|Northern Mariana Islands|北マリアナ諸島|670|Single-code territory (670) covering Saipan, Tinian & Rota.|サイパンなど北マリアナ諸島全域の670。
AS|American Samoa|米領サモア|684|Single-code South Pacific territory (684).|米領サモア全域の684。`;

const AC_NOTES_RAW = `201:Hackensack, Jersey City & Bergen/Hudson Counties, NJ
202:Washington, D.C. (1947 original)
203:New Haven, Bridgeport & southwestern CT
205:Birmingham & west-central AL (1947 original)
206:Seattle, Bainbridge Island & Mercer Island, WA
207:Statewide Maine (1947 original)
208:Statewide Idaho (1947 original)
209:Stockton, Modesto & northern San Joaquin Valley, CA
210:San Antonio metro, TX
212:Manhattan, New York City (1947 original)
213:Downtown & central Los Angeles, CA
214:Dallas metro, TX (1947 original)
215:Philadelphia & Bucks/Montgomery suburbs, PA
216:Cleveland & Cuyahoga County, OH
217:Springfield, Champaign & central IL
218:Duluth & northern MN
219:Gary, Hammond & northwestern IN
220:Overlay of 740 (central/southeastern OH)
223:Overlay of 717 (south-central PA)
224:Overlay of 847 (northern Chicago suburbs, IL)
225:Baton Rouge & capital region, LA
227:Overlay of 301/240 (western MD & DC suburbs)
228:Gulfport, Biloxi & MS Gulf Coast
229:Albany, Valdosta & southwestern GA
231:Traverse City, Muskegon & northwestern MI
234:Overlay of 330 (Akron & Youngstown, OH)
235:Overlay of 573 (central & eastern MO)
239:Fort Myers, Naples & southwestern FL
240:Overlay of 301 (western MD & DC suburbs)
248:Oakland County & northern Detroit suburbs, MI
251:Mobile & southwestern AL
252:Greenville, Outer Banks & northeastern NC
253:Tacoma & southern Puget Sound, WA
254:Waco, Killeen & central TX
256:Huntsville & northern AL
260:Fort Wayne & northeastern IN
262:Racine, Kenosha & southeastern WI
267:Overlay of 215 (Philadelphia region, PA)
269:Kalamazoo, Battle Creek & southwestern MI
270:Bowling Green, Owensboro & western KY
272:Overlay of 570 (northeastern PA)
274:Overlay of 920 (eastern WI & Green Bay)
276:Bristol, Martinsville & far southwestern VA
279:Overlay of 916 (Sacramento metro, CA)
281:Overlay of 713 (greater Houston, TX)
283:Overlay of 513 (Cincinnati metro, OH)
301:Western MD & suburban Washington, D.C.
302:Statewide Delaware (1947 original)
303:Denver, Boulder & central CO (1947 original)
304:Statewide West Virginia (1947 original)
305:Miami & the Florida Keys, FL
307:Statewide Wyoming (1947 original)
308:North Platte, Kearney & western NE
309:Peoria, Bloomington & west-central IL
310:Westside Los Angeles, Santa Monica & South Bay, CA
312:Downtown Chicago Loop, IL (1947 original)
313:Detroit, Dearborn & inner suburbs, MI
314:St. Louis city & inner county, MO
315:Syracuse, Utica & central/northern NY
316:Wichita metro, KS
317:Indianapolis metro, IN
318:Shreveport, Monroe & northern LA
319:Cedar Rapids, Iowa City & Waterloo, IA
320:St. Cloud & central MN
321:Orlando & Space Coast (Brevard County), FL
323:Central Los Angeles ring around downtown, CA
324:Overlay of 904 (Jacksonville & NE FL)
325:Abilene, San Angelo & west-central TX
326:Overlay of 937 (Dayton & SW OH)
327:Overlay of 870 (eastern & southern AR)
330:Akron, Canton & Youngstown, OH
331:Overlay of 630 (western Chicago suburbs, IL)
332:Overlay of 212/646/917 (Manhattan, NY)
334:Montgomery, Auburn & southeastern AL
336:Greensboro, Winston-Salem & Piedmont Triad, NC
337:Lafayette, Lake Charles & southwestern LA
339:Overlay of 781 (Boston suburbs, MA)
340:Statewide/Territorywide U.S. Virgin Islands
341:Overlay of 510 (Oakland & East Bay, CA)
346:Overlay of 713/281/832 (Houston, TX)
347:Overlay of 718 (NYC outer boroughs, NY)
350:Overlay of 209 (central CA valley)
351:Overlay of 978 (northeastern MA)
352:Gainesville, Ocala & north-central FL
353:Overlay of 608 (Madison & SW WI)
360:Olympia, Bellingham & western WA
361:Corpus Christi & Victoria, TX
364:Overlay of 270 (western KY)
380:Overlay of 614 (Columbus metro, OH)
385:Overlay of 801 (Salt Lake City & Wasatch Front, UT)
386:Daytona Beach & north-central coast, FL
401:Statewide Rhode Island (1947 original)
402:Omaha, Lincoln & eastern NE
404:City of Atlanta, GA (1947 original)
405:Oklahoma City metro, OK
406:Statewide Montana (1947 original)
407:Orlando & central FL
408:San Jose & Silicon Valley, CA
409:Beaumont, Galveston & upper TX coast
410:Baltimore & Eastern Shore, MD
412:Pittsburgh metro, PA
413:Springfield & western MA (1947 original)
414:Milwaukee metro, WI
415:San Francisco & Marin County, CA
417:Springfield, Joplin & southwestern MO
419:Toledo & northwestern OH
423:Chattanooga, Tri-Cities & eastern TN
424:Overlay of 310 (West LA & South Bay, CA)
425:Bellevue, Redmond & Eastside Seattle suburbs, WA
430:Overlay of 903 (northeastern TX)
432:Midland, Odessa & Permian Basin, TX
434:Charlottesville, Lynchburg & south-central VA
435:Rural Utah outside Wasatch Front
440:Outer Cleveland suburbs & Lake Erie coast, OH
442:Overlay of 760 (eastern/desert CA)
443:Overlay of 410 (Baltimore & Eastern Shore, MD)
445:Overlay of 215/267 (Philadelphia, PA)
447:Overlay of 217 (central IL)
448:Overlay of 850 (Florida Panhandle & Tallahassee)
458:Overlay of 541 (Oregon outside Portland)
463:Overlay of 317 (Indianapolis, IN)
464:Overlay of 708 (south/west Chicago suburbs, IL)
469:Overlay of 214/972 (Dallas metro, TX)
470:Overlay of 404/770/678 (Atlanta metro, GA)
472:Overlay of 910 (Fayetteville & Wilmington, NC)
475:Overlay of 203 (southwestern CT)
478:Macon & central GA
479:Fayetteville, Bentonville & northwestern AR
480:Scottsdale, Tempe, Mesa & East Valley Phoenix, AZ
484:Overlay of 610 (Allentown, Reading & Philly suburbs, PA)
501:Little Rock & central AR
502:Louisville & Frankfort, KY
503:Portland, Salem & northwestern OR
504:New Orleans metro, LA
505:Albuquerque, Santa Fe & northwestern NM
507:Rochester, Mankato & southern MN
508:Worcester, Cape Cod & southeastern MA
509:Spokane, Yakima & eastern WA
510:Oakland, Berkeley & East Bay, CA
512:Austin metro, TX
513:Cincinnati metro, OH
515:Des Moines & Ames, IA
516:Nassau County (Long Island), NY
517:Lansing, Jackson & south-central MI
518:Albany, Saratoga & northeastern NY
520:Tucson & southern AZ
530:Redding, Chico, Davis & northeastern CA
531:Overlay of 402 (Omaha & eastern NE)
534:Overlay of 715 (northern WI)
539:Overlay of 918 (Tulsa & northeastern OK)
540:Roanoke, Fredericksburg & Shenandoah Valley, VA
541:Eugene, Bend & non-Portland OR
551:Overlay of 201 (northeastern NJ)
557:Overlay of 314 (St. Louis, MO)
559:Fresno & southern San Joaquin Valley, CA
561:West Palm Beach & Palm Beach County, FL
562:Long Beach & southeastern LA County, CA
563:Davenport, Dubuque & eastern IA
564:Overlay of 360 (and statewide WA overlay)
567:Overlay of 419 (Toledo & NW OH)
570:Scranton, Wilkes-Barre & northeastern PA
571:Overlay of 703 (Northern Virginia)
572:Overlay of 405 (Oklahoma City, OK)
573:Jefferson City, Columbia & central/eastern MO
574:South Bend, Elkhart & north-central IN
575:Las Cruces, Roswell & outer NM
580:Lawton, Enid & rural OK
582:Overlay of 814 (central & NW PA)
585:Rochester & Genesee Valley, NY
586:Macomb County (NE Detroit suburbs), MI
601:Jackson & southern MS
602:Central Phoenix, AZ
603:Statewide New Hampshire (1947 original)
605:Statewide South Dakota (1947 original)
606:Ashland, Pikeville & eastern KY
607:Binghamton, Ithaca & Southern Tier, NY
608:Madison, La Crosse & southwestern WI
609:Trenton, Princeton & Atlantic City, NJ
610:Allentown, Reading & outer Philadelphia suburbs, PA
612:Minneapolis city, MN
614:Columbus metro, OH
615:Nashville metro, TN
616:Grand Rapids & Holland, MI
617:Boston, Cambridge & inner suburbs, MA
618:East St. Louis, Carbondale & southern IL
619:San Diego city & South Bay, CA
620:Dodge City, Hutchinson & southern KS
623:Glendale, Peoria & West Valley Phoenix, AZ
626:Pasadena & San Gabriel Valley, CA
628:Overlay of 415 (San Francisco & Marin, CA)
629:Overlay of 615 (Nashville, TN)
630:Naperville, Aurora & western Chicago suburbs, IL
631:Suffolk County (eastern Long Island), NY
636:St. Charles & outer St. Louis suburbs, MO
640:Overlay of 609 (central/southern NJ)
641:Mason City, Ottumwa & central IA
645:Overlay of 305/786 (Miami & Keys, FL)
646:Overlay of 212 (Manhattan, NY)
650:San Mateo County, Palo Alto & Peninsula, CA
651:St. Paul & eastern Twin Cities suburbs, MN
656:Overlay of 813 (Tampa, FL)
657:Overlay of 714 (northern Orange County, CA)
659:Overlay of 205 (Birmingham, AL)
660:Sedalia, Kirksville & north-central MO
661:Bakersfield & Santa Clarita, CA
662:Tupelo, Oxford & northern MS
667:Overlay of 410/443 (Baltimore & Eastern Shore, MD)
669:Overlay of 408 (San Jose & Silicon Valley, CA)
670:Northern Mariana Islands (Saipan, Tinian, Rota)
671:Guam
678:Overlay of 404/770 (Atlanta metro, GA)
679:Overlay of 313 (Detroit, MI)
680:Overlay of 315 (Syracuse & central NY)
681:Overlay of 304 (statewide WV)
682:Overlay of 817 (Fort Worth & Arlington, TX)
684:American Samoa
689:Overlay of 407 (Orlando, FL)
701:Statewide North Dakota (1947 original)
702:Las Vegas & Clark County, NV
703:Arlington, Alexandria & Northern Virginia
704:Charlotte metro, NC
706:Augusta, Athens & Columbus, GA
707:Santa Rosa, Napa & North Coast, CA
708:Southern & near-west Chicago suburbs, IL
712:Sioux City, Council Bluffs & western IA
713:Houston city & inner metro, TX
714:Anaheim, Santa Ana & northern Orange County, CA
715:Eau Claire, Wausau & northern WI
716:Buffalo, Niagara Falls & western NY
717:Harrisburg, Lancaster & York, PA
718:Brooklyn, Queens, Bronx & Staten Island, NY
719:Colorado Springs, Pueblo & southeastern CO
720:Overlay of 303 (Denver metro, CO)
724:Greensburg, Washington & outer Pittsburgh ring, PA
725:Overlay of 702 (Las Vegas, NV)
726:Overlay of 210 (San Antonio, TX)
727:St. Petersburg, Clearwater & Pinellas County, FL
728:Overlay of 561 (Palm Beach County, FL)
730:Overlay of 618 (southern IL)
731:Jackson & western TN (outside Memphis)
732:New Brunswick, Toms River & central NJ coast
734:Ann Arbor, Ypsilanti & western Wayne County, MI
737:Overlay of 512 (Austin, TX)
740:Zanesville, Athens & central/southeastern OH
743:Overlay of 336 (Greensboro & Winston-Salem, NC)
747:Overlay of 818 (San Fernando Valley, CA)
754:Overlay of 954 (Fort Lauderdale & Broward, FL)
757:Norfolk, Virginia Beach & Hampton Roads, VA
760:Palm Springs, Oceanside & eastern desert CA
762:Overlay of 706 (north/west GA)
763:Brooklyn Park & northwestern Twin Cities, MN
765:Lafayette, Muncie & central IN ring
769:Overlay of 601 (Jackson & southern MS)
770:Suburban Atlanta ring, GA
771:Overlay of 202 (Washington, D.C.)
772:Port St. Lucie, Vero Beach & Treasure Coast, FL
773:Chicago neighborhoods outside the Loop, IL
774:Overlay of 508 (Worcester & southeastern MA)
775:Reno, Carson City & northern/rural NV
779:Overlay of 815 (northern IL outside Chicago)
781:Waltham, Quincy & inner Boston suburbs, MA
785:Topeka, Lawrence, Manhattan & northern KS
786:Overlay of 305 (Miami & Keys, FL)
787:Puerto Rico (original islandwide code)
801:Salt Lake City, Provo & Ogden, UT
802:Statewide Vermont (1947 original)
803:Columbia & central SC
804:Richmond & central/coastal VA
805:Santa Barbara, Ventura & San Luis Obispo, CA
806:Lubbock, Amarillo & Texas Panhandle
808:Statewide Hawaii (1947 original)
810:Flint, Port Huron & Thumb area, MI
812:Bloomington, Evansville & southern IN
813:Tampa & Hillsborough County, FL
814:Erie, State College & central/NW PA
815:Rockford, Joliet & northern IL
816:Kansas City & St. Joseph, MO
817:Fort Worth & Arlington, TX
818:San Fernando Valley & Burbank, CA
820:Overlay of 805 (Central Coast CA)
826:Overlay of 540 (western & Shenandoah VA)
828:Asheville & western NC mountains
830:New Braunfels, Del Rio & Hill Country, TX
831:Monterey, Salinas & Santa Cruz, CA
832:Overlay of 713/281 (Houston, TX)
838:Overlay of 518 (Albany & NE NY)
839:Overlay of 803 (Columbia & central SC)
843:Charleston, Myrtle Beach & SC coast
845:Poughkeepsie, Newburgh & Hudson Valley, NY
847:Evanston, Waukegan & northern Chicago suburbs, IL
848:Overlay of 732 (central NJ coast)
850:Tallahassee, Pensacola & Florida Panhandle
854:Overlay of 843 (coastal SC)
856:Camden, Cherry Hill & southwestern NJ
857:Overlay of 617 (Boston & Cambridge, MA)
858:Northern San Diego, La Jolla & Del Mar, CA
859:Lexington, Covington & north-central KY
860:Hartford & eastern/northern CT
862:Overlay of 973 (Newark & northern NJ)
863:Lakeland, Winter Haven & central FL heartland
864:Greenville, Spartanburg & Upstate SC
865:Knoxville & Oak Ridge, TN
870:Jonesboro, Pine Bluff & eastern/southern AR
872:Overlay of 312/773 (Chicago, IL)
878:Overlay of 412/724 (Pittsburgh & SW PA)
901:Memphis & Shelby County, TN
903:Tyler, Longview & northeastern TX
904:Jacksonville & St. Augustine, FL
906:Upper Peninsula, MI
907:Statewide Alaska (1947 original)
908:Elizabeth, Somerset & central-west NJ
909:San Bernardino & Inland Empire, CA
910:Fayetteville, Wilmington & southeastern NC
912:Savannah & southeastern GA
913:Kansas City KS & Overland Park, KS
914:Westchester County, NY
915:El Paso & far western TX
916:Sacramento metro, CA
917:New York City all-borough mobile/overlay, NY
918:Tulsa & northeastern OK
919:Raleigh, Durham & Chapel Hill, NC
920:Green Bay, Appleton & Oshkosh, WI
925:Concord, Walnut Creek & inland East Bay, CA
928:Flagstaff, Yuma & northern/western AZ
929:Overlay of 718/347 (NYC outer boroughs, NY)
930:Overlay of 812 (southern IN)
931:Clarksville, Cookeville & middle TN ring
934:Overlay of 631 (Suffolk County, Long Island, NY)
936:Conroe, Huntsville & East Texas Piney Woods
937:Dayton, Springfield & southwestern OH
938:Overlay of 256 (northern AL)
939:Overlay of 787 (Puerto Rico)
940:Denton, Wichita Falls & north-central TX
941:Sarasota, Bradenton & Venice, FL
943:Overlay of 404/770/678/470 (Atlanta, GA)
945:Overlay of 214/469/972 (Dallas, TX)
947:Overlay of 248 (Oakland County, MI)
948:Overlay of 757 (Hampton Roads, VA)
949:Irvine, Newport Beach & southern Orange County, CA
951:Riverside, Corona & western Riverside County, CA
952:Bloomington, Eden Prairie & SW Twin Cities, MN
954:Fort Lauderdale & Broward County, FL
956:McAllen, Brownsville, Laredo & Rio Grande Valley, TX
959:Overlay of 860 (Hartford & eastern CT)
970:Fort Collins, Grand Junction & western/northern CO
971:Overlay of 503 (Portland & NW OR)
972:Overlay of 214 (suburban Dallas, TX)
973:Newark, Paterson & northern NJ
975:Overlay of 816 (Kansas City, MO)
978:Lowell, Salem & northeastern MA
979:College Station, Bryan & Brazos Valley, TX
980:Overlay of 704 (Charlotte, NC)
983:Overlay of 303/720 (Denver, CO)
984:Overlay of 919 (Raleigh-Durham, NC)
985:Houma, Hammond & southeastern LA
986:Overlay of 208 (statewide Idaho)
989:Saginaw, Midland, Mt. Pleasant & central MI`;

export const AC_NOTES: Record<string, string> = {};
for (const line of AC_NOTES_RAW.trim().split("\n")) {
  const idx = line.indexOf(":");
  if (idx !== -1) AC_NOTES[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
}

const STATE_TO_REGION: Record<string, string> = {};
for (const reg of AC_REGIONS) {
  for (const st of reg.states) STATE_TO_REGION[st] = reg.id;
}

export const AC_STATES: AreaCodeState[] = AC_STATES_RAW.trim()
  .split("\n")
  .map((line) => {
    const [id, name, ja, codesStr, tipEn, tipJa] = line.split("|");
    const [col, row] = AC_TILES[id] || [1, 1];
    return {
      id,
      name,
      ja,
      codes: codesStr.trim().split(/\s+/),
      tipEn,
      tipJa,
      region: STATE_TO_REGION[id] || "tr",
      col,
      row,
      territory: STATE_TO_REGION[id] === "tr",
    };
  });

export const AC_STATE_BY_ID: Record<string, AreaCodeState> = Object.fromEntries(
  AC_STATES.map((s) => [s.id, s])
);

export const AC_CODE_TO_STATE: Record<string, AreaCodeState> = {};
for (const st of AC_STATES) {
  for (const code of st.codes) AC_CODE_TO_STATE[code] = st;
}

export const AC_LESSONS: AreaCodeLesson[] = (() => {
  const lessons: AreaCodeLesson[] = [];
  for (const reg of AC_REGIONS) {
    let partIndex = 1;
    let curStates: string[] = [];
    let curCodes: string[] = [];
    const flushPacked = () => {
      if (!curStates.length) return;
      const namesEn = curStates.map((id) => AC_STATE_BY_ID[id].name);
      const namesJa = curStates.map((id) => AC_STATE_BY_ID[id].ja);
      const titleEn =
        namesEn.length > 3
          ? `${namesEn[0]}, ${namesEn[1]} +${namesEn.length - 2}`
          : namesEn.join(", ");
      const titleJa =
        namesJa.length > 3
          ? `${namesJa[0]}・${namesJa[1]} 他${namesJa.length - 2}`
          : namesJa.join("・");
      lessons.push({
        id: `${reg.id}_${partIndex++}`,
        region: reg.id,
        titleEn,
        titleJa,
        states: [...curStates],
        codes: [...curCodes],
      });
      curStates = [];
      curCodes = [];
    };

    for (const stId of reg.states) {
      const st = AC_STATE_BY_ID[stId];
      if (!st) continue;
      if (st.codes.length > 10) {
        flushPacked();
        const parts = Math.ceil(st.codes.length / 10);
        const baseSize = Math.floor(st.codes.length / parts);
        const extra = st.codes.length % parts;
        let offset = 0;
        for (let p = 0; p < parts; p++) {
          const count = baseSize + (p < extra ? 1 : 0);
          const slice = st.codes.slice(offset, offset + count);
          offset += count;
          lessons.push({
            id: `${reg.id}_${partIndex++}`,
            region: reg.id,
            titleEn: `${st.name} (${p + 1}/${parts})`,
            titleJa: `${st.ja} (${p + 1}/${parts})`,
            states: [st.id],
            codes: slice,
          });
        }
      } else {
        if (curCodes.length + st.codes.length > 10 && curStates.length > 0) {
          flushPacked();
        }
        curStates.push(st.id);
        curCodes.push(...st.codes);
      }
    }
    flushPacked();
  }
  return lessons;
})();

export function getAcLessonsForRegion(regionId: string): AreaCodeLesson[] {
  return AC_LESSONS.filter((l) => l.region === regionId);
}
