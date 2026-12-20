/**
 * Liste d'équivalents (amendement 61) — reprise EXACTEMENT de l'annexe du
 * prompt RECH-1, une ligne par groupe.
 *
 * Lecture d'une ligne : Nom > mots cherchés dans les titres [rayon facultatif] < mots tapés par le visiteur.
 *   - Déclenchent le groupe : les mots après « < » et le PREMIER mot après « > ».
 *     Les autres mots à droite de « > » ne se cherchent qu'eux-mêmes s'ils sont tapés
 *     (« barbie » ne donne pas toutes les poupées).
 *   - Le mot tapé se cherche toujours aussi lui-même.
 *   - Si un rayon est indiqué, les offres de ce rayon correspondent aussi.
 *   - Un mot présent dans plusieurs groupes réunit ces groupes.
 *
 * Données seules : `lireEquivalents()` et `construireIndex()` (equivalentsIndex.ts)
 * acceptent d'autres groupes plus tard (mots venant de la base, RECH-2) sans
 * réécrire ce fichier.
 */
export const ANNEXE_EQUIVALENTS = `Télévision > tv, televiseur, television, smart tv < tele, tele led, ecran tv, smart television, telly, tilifizyoun, talfaza, تلفاز, تلفزة, تلفزيون, تلفزه, شاشة, televiseur, television, smart tv
Réfrigérateur > refrigerateur, refregirateur, refrigirateur, combine, side by side < frigo, frigidaire, frigidere, refregerateur, tallaja, talaja, telaja, ثلاجة, تلاجة, براد, refregirateur, refrigirateur
Congélateur > congelateur < freezer, congel, conjelateur, مجمد, فريزر, كونجيلاتور
Lave-linge > machine a laver, lave linge, lavante sechante < machine laver, machine a linge, machine linge, lavelinge, ghassala, sabana, ghessala, makina sabon, غسالة, غسالة الملابس, ماكينة الصابون, ماكينة صابون, الة الغسيل, صبانة, lave linge
Sèche-linge > seche linge < sechoir a linge, sechoir linge, نشافة, مجفف الملابس
Lave-vaisselle > lave vaisselle, lave vaisselles < lavevaisselle, machine vaisselle, machine a vaisselle, غسالة الاواني, غسالة الصحون, ماكينة الماعن, ماكينة المواعن
Four > four < fours, forno, ferran, فران, فرن
Micro-ondes > micro ondes, micro onde, microonde, microondes < microwave, mikro ond, ميكروويف, ميكرو اوند, ميكروند, micro onde, microonde
Plaque de cuisson > plaque de cuisson, plaque gaz, plaque a gaz, plaque, table de cuisson < plaque cuisson, plaque induction, بلاك, صفيحة الطهي, plaque gaz
Cuisinière > cuisiniere < gaziniere, cuisiniere a gaz, botagaz, bouta, بوطاجي, كوزينيير, طباخة
Hotte > hotte < هوت, شفاط
Climatiseur > climatiseur, climatisation, clim < climatiseurs, air conditionne, clima, klimatizour, مكيف, مكيف الهواء, كليماتيزور, كليم, climatisation, clim
Chauffage > chauffage, radiateur, convecteur < chauffages, radiateur electrique, chofaj, شوفاج, مدفاة, دفاية, radiateur
Chauffe-eau > chauffe eau, chauffe bain < chauffeau, ballon eau chaude, chofo, شوفو, سخان الماء, سخان, chauffe bain
Ventilateur > ventilateur < ventilo, ventilateurs, marwaha, مروحة
Aspirateur > aspirateur, balai vapeur < aspirateurs, aspiro, مكنسة كهربائية, اسبيراتور
Friteuse sans huile > air fryer, airfryer, easy fry, friteuse sans huile, friteuse air, friteuse < friteuse a air, air frayer, airfrayer, air frier, friteuse a air chaud, قلاية هوائية, قلاية بدون زيت, قلاية, airfryer, friteuse sans huile, friteuse
Cafetière > cafetiere, machine a cafe, machine cafe, expresso, espresso, nespresso < machine expresso, machine espresso, cafetieres, ماكينة القهوة, الة القهوة, عصارة القهوة, machine a cafe
Bouilloire > bouilloire < moqraj, mokraj, theiere electrique, غلاية, مقراج
Mixeur et blender > blender, mixeur, mixer, blendforce < mixeurs, blenders, khallat, خلاط, مولينيكس, ميكسور, mixeur, mixer
Hachoir > hachoir < hache viande, مفرمة, كفتة ماكينة
Robot et pétrin > petrin, robot patissier, robot de cuisine, robot < robot cuisine, kitchen robot, petrins, batteur, عجانة, روبو, عجان, robot, robot patissier
Batteur > batteur < fouet electrique, خفاقة
Grille-pain et panini > grille pain, toaster, panini < toasteur, grillepain, appareil panini, محمصة, بانيني
Presse-agrumes > presse agrumes, extracteur de jus, centrifugeuse < extracteur jus, juicer, عصارة
Fer à repasser > fer a repasser, fer repasser, centrale vapeur, centrale, defroisseur < fer vapeur, steamer, حديدة, مكواة, حديدة المصلوح
Balance > balance, pese personne < pese bebe, ميزان
Téléphone > telephone, smartphone, gsm, galaxy, iphone, redmi < portable, telephone portable, telephones, smartphones, tilifoun, tilifon, telefon, هاتف, تيليفون, تلفون, بورطابل, smartphone, gsm
Tablette > tablette, ipad, galaxy tab < tablettes, tablet, طابليت, لوحة الكترونية
Ordinateur > pc, pc portable, ordinateur, laptop, macbook < ordi, ordinateur portable, ordinateurs, pc bureau, notebook, حاسوب, بيسي, بي سي, كمبيوتر, ordinateur, laptop
Imprimante > imprimante < printer, imprimantes, طابعة
Écouteurs et casques > ecouteurs, ecouteur, casque, airpods, earbuds, headset < casque audio, casque bluetooth, airpod, ecouteur bluetooth, kit pieton, سماعات, سماعة, كاسك, ecouteur, earbuds
Enceinte > enceinte, enceintes, barre de son, haut parleur, speaker, soundbar < baffle, enceinte bluetooth, bafle, مكبر الصوت, باف, haut parleur, speaker
Montre > montre, smartwatch, watch < montres, magana, ساعة, ساعة يدوية, smartwatch
Chargeur et batterie externe > chargeur, power bank, powerbank < chargeurs, شاحن, شارجور, power bank
Console de jeux > playstation, ps5, ps4, xbox, nintendo, manette < console jeux, console de jeux, play station, بلايستيشن, بلاي ستيشن
Stockage > ssd, disque dur, cle usb, carte memoire < usb, flash disk, كلي يو اس بي
Box et stick TV > tv box, box android, stick tv, tv stick, box x96, recepteur < android box, box tv, recepteur tv, ريسيبتور
Vidéoprojecteur > projecteur, videoprojecteur < video projecteur, retroprojecteur, بروجكتور
Routeur > routeur, wifi, range extender, repeteur < router, modem, repeteur wifi, راوتر, روتر
Canapé > canape, sofa, meridienne < canapes, canape lit, fotay, كنبة, كانابي, اريكة, sofa
Salon > salon < salons, salon marocain, sedari, sdader, صالون, سداري, سدادر
Fauteuil > fauteuil < fauteuils, fotoy, فوتوي
Pouf > pouf < poufs, بوف
Matelas > matelas < matela, matelats, matla, ماطلة, مطلة, مرتبة, فراش
Sommier > sommier < sommiers, سوميي
Oreiller et coussin > oreiller, coussin, traversin < oreillers, coussins, mkhadda, mkhada, مخدة, وسادة
Lit > lit, lits < namousia, سرير, ناموسية
Couette et couverture > couette, couverture, plaid, jete < couettes, couvertures, manta, ghta, مانطة, غطا, غطاء, بطانية, couverture, plaid
Linge de lit > parure, drap, housse de couette, taie < draps, izar, ازار, ملاية
Rideau > rideau, voilage < rideaux, khamia, خامية, ستارة, ستائر
Tapis > tapis, carpette < tapi, zarbia, zerbia, zrabi, زربية, زرابي, سجاد, سجادة
Table > table, tables < tabla, طبلة, طاولة, ميدة
Table basse > table basse, tables basses < tables basse, طاولة صالون
Chaise > chaise, chaises, tabouret < koursi, korsi, كرسي, كراسي, طابوري
Bureau > bureau < bureaux, مكتب
Armoire et rangement > armoire, dressing, penderie, rangement, commode, buffet < placard, armoires, ماريو, خزانة, بلاكار, كوموض
Meuble TV > meuble tv, console tv < meuble tele, meuble television
Meuble à chaussures > meuble chaussures, meuble a chaussures, range chaussures < porte chaussures, etagere chaussures
Étagère > etagere, bibliotheque < etageres, رف, رفوف
Luminaire > lampe, suspension, lustre, applique, luminaire, ampoule, lampadaire < lustres, lampes, luminaires, triya, ثريا, مصباح, لامبة, بولة, luminaire, lustre
Miroir > miroir < miroirs, glace murale, mraya, مراية, مرآة
Vase et décoration > vase, decoration, deco, decorative, tableau < decorations, objet deco, ديكور, تابلو, decoration, deco
Poêles et casseroles > poele, casserole, cocotte, faitout, marmite, sauteuse, batterie de cuisine < poeles, casseroles, tanjra, tenjra, ma9la, mqla, طنجرة, طناجر, مقلة, مقلاة, casserole, marmite
Cocotte-minute > cocotte minute, autocuiseur, cocotte < cocotte pression, kokot, كوكوت, طنجرة الضغط
Vaisselle > vaisselle, assiette, assiettes, bol, service de table, service a, porcelaine < assiettes, maan, mma3en, mwa3en, اواني, ماعن, مواعن, صحون
Couverts > couverts, couvert, couteaux, couteau, fourchette, cuillere < cuilleres, fourchettes, سكاكين, ملاعق
Verres et tasses > verre, verres, tasse, tasses, mug < mugs, kissan, كيسان, كؤوس, tasses
Plateau > plateau < plateaux, siniya, sinia, صينية
Théière > theiere < theieres, berrad, barrad, براد اتاي
Gourde et thermos > gourde, thermos, isotherme, bouteille < gourdes, thermous, termos, ترموس, قرعة
Boîtes de conservation > boite, boites, hermetique < boite hermetique, tupperware, علبة, علب, boite conservation
Barbecue > barbecue, grill, plancha < barbecues, chwaya, شواية, مجمر
Parfum > parfum, eau de parfum, eau de toilette, edp, edt < parfums, parfun, ri7a, riha, عطر, عطور, ريحة, بارفان, eau de parfum, eau de toilette
Maquillage > maquillage, rouge a levres, mascara, fond de teint, palette, eyeliner, gloss < makeup, make up, rouge levres, levres, مكياج, ماكياج
Crème et soin > creme, serum, soin, lait corps, hydratante, hydratant < cremes, كريم, سيروم
Crème solaire > solaire, spf, ecran solaire < creme solaire, ecran total, sunscreen, واقي شمسي, واقي الشمس, ecran solaire, spf
Shampooing > shampooing, shampoing, shampoo, apres shampooing < shampoings, champoing, champoo, شامبو, شامبوان, shampoing, shampoo
Déodorant > deodorant, deo < deodorants, مزيل العرق, ديودوران
Sèche-cheveux > seche cheveux < seche cheveu, sechoir cheveux, sechoir a cheveux, sechwar, سشوار, مجفف الشعر, سيشوار
Lisseur et boucleur > lisseur, boucleur, fer a lisser, styler, brosse soufflante < lisseurs, plaque cheveux, plaque a cheveux, بلاك الشعر, مملس الشعر
Rasoir et tondeuse à barbe > rasoir, tondeuse, epilateur < tondeuse barbe, ماكينة الحلاقة, الة الحلاقة, طوندوز
Couches > couche, couches, change, bambo < pampers, couche bebe, couches bebe, likouch, حفاضات, ليكوش, couches
Biberon > biberon < biberons, rdda3a, رضاعة, بيبرون
Sucette bébé > sucette, sucettes, tetine, tetines < tototte, tutute, سكاتة, لهاية, سوسيت
Lait et repas bébé > tire lait, chauffe biberon, bavoir, chaise haute, sterilisateur < tirelait, steriliseur, شفاط الحليب
Poussette > poussette, landau < poussettes, carrosse, عربة اطفال, بوسيت
Siège auto > siege auto, rehausseur < siege voiture, siege bebe voiture, كرسي السيارة, rehausseur
Lingettes > lingette, lingettes < مناديل مبللة
Jouets > jouet, jouets, jeu de, jeu d, jeux [Enfants & Jouets] < jeu, jouet enfant, jouets enfants, la3ba, لعبة, العاب, لعب, العاب اطفال, jouets, jeux
Poupée > poupee, barbie < poupees, mounika, munika, مونيكا, دمية
Peluche > peluche, doudou < peluches, nounours, دبدوب
Déguisement > deguisement, costume < deguisements, تنكر
Petites voitures > voiture, camion < voiture telecommandee, voitures, سيارة لعبة, طوموبيل
Trottinette et vélo > trottinette, velo, tricycle, draisienne < trotinette, velos, bicyclette, pikala, bisklit, بيكالة, دراجة, بسكليت, تروتينيت, velo
Piscine et plage > piscine, bouee, plage, gonflable < piscines, bouees, مسبح, بيسين
Cartable et sac à dos > cartable, sac a dos, trousse < cartables, sac ecole, chkara, شكارة, محفظة, حقيبة مدرسية
Fournitures scolaires > crayon, crayons, feutre, feutres, stylo, cahier, surligneurs, gomme, peinture [Fournitures scolaires] < fourniture scolaire, fournitures, fournitures scolaires, ادوات مدرسية, لوازم مدرسية, rentree scolaire
Sac à main > sac, sacoche, sac a main, cabas < sacs, sakado, ساك, حقيبة, صاك
Portefeuille > portefeuille, porte cartes, porte carte < portefeuilles, portemonnaie, porte monnaie, bztam, بزطام, محفظة نقود
Valise > valise, valises, bagage, trolley < bagages, valiz, فاليز, حقيبة سفر, شانطة
Chaussures > chaussures, chaussure, basket, baskets, sneakers, sandales, sandale, mocassins, mocassin, bottes, bottines, escarpins, claquettes < sneaker, souliers, tennis, sabbat, spardila, سبرديلة, صباط, حذاء, احذية, سباط, baskets, sneakers
Pantoufles > pantoufles, chaussons, mules < pantoufle, balgha, belgha, بلغة, بنطوفة
Djellaba > djellaba < jellaba, jellabas, djellabas, jelaba, jelleba, جلابة, جلباب, جلالب
Gandoura > gandoura < gandora, gandouras, kandoura, قندورة, كندورة, فوقية
Caftan > caftan, kaftan, takchita < caftans, takchita, قفطان, تكشيطة, kaftan
T-shirt > t shirt, tshirt, tee shirt < tee shirts, t shirts, tichort, تيشورت, تيشرت, tshirt, tee shirt
Pull et sweat > pull, sweat, sweatshirt, gilet, cardigan, hoodie < pulls, sweats, tricot, تريكو, بيل, sweat
Pantalon et jean > pantalon, jean, jeans, legging, jogging < pantalons, jogging, serwal, sarwal, سروال, جينز
Robe et jupe > robe, jupe < robes, kswa, كسوة, فستان
Manteau et veste > manteau, veste, blouson, doudoune, parka, trench < manteaux, vestes, blousons, jacket, جاكيط, مونطو, معطف
Pyjama > pyjama, chemise de nuit < pyjamas, pijama, بيجامة
Sous-vêtements > boxer, slip, slips, culotte, soutien gorge, chaussettes, calecon < sous vetement, sous vetements, lingerie, taqacher, ملابس داخلية, تقاشر, جوارب
Bracelet et bijoux > bracelet, collier, bague, boucles d oreilles, boucle d oreille, pendentif, chaine < bijou, bijoux, bracelets, gourmette, mejwhrat, مجوهرات, براسلي, سوار, دبلج, سلسلة
Ceinture > ceinture < ceintures, smta, سمطة, حزام
Lunettes > lunettes < lunette, nwader, نظارات, نواظر
Perceuse et visseuse > perceuse, visseuse, perforateur, devisseuse < perceuses, chignole, shnyola, شنيولة, مثقاب, visseuse
Meuleuse > meuleuse, disqueuse < disqueuse, lapidaire, ميلوز, ديسكوز
Scie > scie, tronconneuse < scies, tronconeuse, منشار
Poste à souder > poste a souder, soudage, mma, soudure < poste souder, machine a souder, soudeuse, سودور, لحام, ماكينة اللحام, soudure
Compresseur > compresseur < compresseur air, كومبريسور, ضاغط الهواء
Nettoyeur haute pression > nettoyeur haute pression, karcher, nettoyeur < karsher, كارشر
Groupe électrogène > groupe electrogene, generateur < generatrice, مولد كهربائي, كروب, generateur
Pompe à eau > pompe < pompes, pompe eau, بومبة, مضخة
Outils > outil, cle, tournevis, pince, marteau, coffret < outillages, outillage, boite a outils, caisse a outils, ادوات, عدة
Peinture et pistolet > pistolet a peinture, peinture, rouleau < peintures, صباغة
Échelle > echelle, escabeau < echelles, سلوم, سلم
Tondeuse à gazon et jardin > tondeuse gazon, tondeuse a gazon, debroussailleuse, taille haie, tuyau, pulverisateur, jardin < jardinage, جردة, حديقة
Plantes artificielles > plante, plantes, artificielle, fleur, fleurs, bouquet < ورد, نباتات
Sapin et Noël > sapin, noel, guirlande < sapins, guirlandes, decoration noel, شجرة الميلاد
Chocolat > chocolat, lindt, lindor < chocolats, شكلاط, شوكولاتة
Sport et musculation > haltere, fitness, yoga, medecine ball, tapis de course, musculation [Sport] < sport, halteres, gym, رياضة
`;
