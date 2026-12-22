import type { Choice } from './kinds';

/**
 * Medicines offered in the prescription form, by generic name: the interaction
 * check matches on the English generic, so picking one makes the check work.
 * One per line: Arabic | English | trade names (search help) | strengths sold.
 *
 * The strengths only fill the dose list with what is on the box. They are not
 * dosing advice, and they are never chosen for the doctor.
 */
const RAW = `
باراسيتامول|Paracetamol|Panadol, Cetal, Abimol|500 مجم; 1000 مجم; 120 مجم/5 مل; 250 مجم/5 مل
إيبوبروفين|Ibuprofen|Brufen|200 مجم; 400 مجم; 600 مجم; 100 مجم/5 مل
ديكلوفيناك صوديوم|Diclofenac sodium|Voltaren|25 مجم; 50 مجم; 75 مجم; 100 مجم
ديكلوفيناك بوتاسيوم|Diclofenac potassium|Cataflam|25 مجم; 50 مجم
كيتوبروفين|Ketoprofen|Ketofan, Profenid|50 مجم; 100 مجم; 200 مجم
كيتورولاك|Ketorolac||10 مجم; 30 مجم
نابروكسين|Naproxen|Naprosyn|250 مجم; 500 مجم
ميلوكسيكام|Meloxicam|Mobic, Mobitil|7.5 مجم; 15 مجم
سيليكوكسيب|Celecoxib|Celebrex|100 مجم; 200 مجم
إيتوريكوكسيب|Etoricoxib|Arcoxia|60 مجم; 90 مجم; 120 مجم
أسبرين|Aspirin|Aspocid, Jusprin|75 مجم; 81 مجم; 100 مجم; 300 مجم
ترامادول|Tramadol|Tramal|50 مجم; 100 مجم
ميثوكاربامول|Methocarbamol||500 مجم; 750 مجم
باكلوفين|Baclofen||10 مجم; 25 مجم
تيزانيدين|Tizanidine|Sirdalud|2 مجم; 4 مجم
كولشيسين|Colchicine||0.5 مجم
ألوبيورينول|Allopurinol|Zyloric|100 مجم; 300 مجم
فيبوكسوستات|Febuxostat||40 مجم; 80 مجم; 120 مجم
سوماتريبتان|Sumatriptan|Imigran|50 مجم; 100 مجم
أموكسيسيلين|Amoxicillin|Amoxil, E-Mox|250 مجم; 500 مجم; 1000 مجم; 125 مجم/5 مل; 250 مجم/5 مل
أموكسيسيلين + حمض الكلافولانيك|Amoxicillin and clavulanate|Augmentin, Curam, Hibiotic|375 مجم; 625 مجم; 1 جم; 228.5 مجم/5 مل; 457 مجم/5 مل
أمبيسيلين + سولباكتام|Ampicillin and sulbactam|Unasyn|375 مجم; 750 مجم; 1.5 جم
سيفالكسين|Cephalexin|Keflex|250 مجم; 500 مجم; 1000 مجم
سيفادروكسيل|Cefadroxil|Duricef|250 مجم; 500 مجم; 1000 مجم
سيفاكلور|Cefaclor|Ceclor|250 مجم; 500 مجم
سيفوروكسيم|Cefuroxime|Zinnat, Zinacef|250 مجم; 500 مجم; 750 مجم
سيفيكسيم|Cefixime|Suprax|200 مجم; 400 مجم; 100 مجم/5 مل
سيفدينير|Cefdinir||300 مجم; 125 مجم/5 مل
سيفوتاكسيم|Cefotaxime|Claforan|500 مجم; 1 جم
سيفترياكسون|Ceftriaxone|Rocephin|500 مجم; 1 جم
سيفتازيديم|Ceftazidime|Fortum|500 مجم; 1 جم
أزيثرومايسين|Azithromycin|Zithromax, Zithrokan|250 مجم; 500 مجم; 200 مجم/5 مل
كلاريثرومايسين|Clarithromycin|Klacid|250 مجم; 500 مجم
سيبروفلوكساسين|Ciprofloxacin|Ciprofar, Ciprobay|250 مجم; 500 مجم; 750 مجم
ليفوفلوكساسين|Levofloxacin|Tavanic|500 مجم; 750 مجم
موكسيفلوكساسين|Moxifloxacin|Avelox|400 مجم
دوكسيسيكلين|Doxycycline|Vibramycin|100 مجم
كليندامايسين|Clindamycin|Dalacin C|150 مجم; 300 مجم
مترونيدازول|Metronidazole|Flagyl|250 مجم; 500 مجم; 125 مجم/5 مل
سلفاميثوكسازول + تريميثوبريم|Sulfamethoxazole and trimethoprim|Septrin, Sutrim|480 مجم; 960 مجم
نيتروفورانتوين|Nitrofurantoin|Macrofuran|50 مجم; 100 مجم
فوسفوميسين|Fosfomycin|Monuril|3 جم
لينزوليد|Linezolid|Zyvox|600 مجم
نيتازوكسانيد|Nitazoxanide|Nanazoxid|500 مجم; 100 مجم/5 مل
ألبيندازول|Albendazole||200 مجم; 400 مجم
ميبيندازول|Mebendazole|Vermox|100 مجم
برازيكوانتيل|Praziquantel||600 مجم
إيفرمكتين|Ivermectin||6 مجم
فلوكونازول|Fluconazole|Diflucan|50 مجم; 150 مجم
إيتراكونازول|Itraconazole|Sporanox|100 مجم
تيربينافين|Terbinafine|Lamisil|250 مجم; 1%
نيستاتين|Nystatin||100000 وحدة/مل
أسيكلوفير|Acyclovir|Zovirax|200 مجم; 400 مجم; 800 مجم; 5%
فالاسيكلوفير|Valacyclovir|Valtrex|500 مجم; 1000 مجم
أوسيلتاميفير|Oseltamivir|Tamiflu|30 مجم; 45 مجم; 75 مجم
سوفوسبوفير|Sofosbuvir|Sovaldi|400 مجم
أوميبرازول|Omeprazole|Omez, Losec|20 مجم; 40 مجم
إيزوميبرازول|Esomeprazole|Nexium|20 مجم; 40 مجم
بانتوبرازول|Pantoprazole|Controloc, Pantoloc|20 مجم; 40 مجم
لانزوبرازول|Lansoprazole||15 مجم; 30 مجم
رابيبرازول|Rabeprazole||10 مجم; 20 مجم
فاموتيدين|Famotidine|Antodine|20 مجم; 40 مجم
دومبيريدون|Domperidone|Motilium|10 مجم; 5 مجم/5 مل
ميتوكلوبراميد|Metoclopramide|Primperan|10 مجم
أوندانسيترون|Ondansetron|Zofran|4 مجم; 8 مجم
هيوسين|Hyoscine butylbromide|Buscopan|10 مجم; 20 مجم
ميبيفيرين|Mebeverine|Duspatalin|135 مجم; 200 مجم
لوبيراميد|Loperamide|Imodium|2 مجم
لاكتولوز|Lactulose|Duphalac|10 جم/15 مل
بيساكوديل|Bisacodyl|Dulcolax|5 مجم; 10 مجم
سيميثيكون|Simethicone||40 مجم; 80 مجم
محلول معالجة الجفاف|Oral rehydration salts|Rehydran|كيس واحد
ميسالازين|Mesalazine|Pentasa, Salofalk|500 مجم; 1 جم
حمض أورسوديوكسيكوليك|Ursodiol|Ursofalk, ursodeoxycholic acid|250 مجم; 300 مجم; 500 مجم
سيليمارين|Silymarin||70 مجم; 140 مجم
أملوديبين|Amlodipine|Norvasc|5 مجم; 10 مجم
نيفيديبين|Nifedipine|Adalat, Epilat|10 مجم; 20 مجم; 30 مجم
ديلتيازيم|Diltiazem||60 مجم; 90 مجم
فيراباميل|Verapamil|Isoptin|40 مجم; 80 مجم; 240 مجم
كابتوبريل|Captopril|Capoten|25 مجم; 50 مجم
إنالابريل|Enalapril||5 مجم; 10 مجم; 20 مجم
راميبريل|Ramipril|Tritace|1.25 مجم; 2.5 مجم; 5 مجم; 10 مجم
بيريندوبريل|Perindopril|Coversyl|5 مجم; 10 مجم
ليزينوبريل|Lisinopril|Zestril|5 مجم; 10 مجم; 20 مجم
لوسارتان|Losartan|Cozaar|50 مجم; 100 مجم
فالسارتان|Valsartan|Diovan, Tareg|80 مجم; 160 مجم
كانديسارتان|Candesartan|Atacand|8 مجم; 16 مجم
تلميسارتان|Telmisartan|Micardis|40 مجم; 80 مجم
ساكوبيتريل + فالسارتان|Sacubitril and valsartan|Entresto|50 مجم; 100 مجم; 200 مجم
بيسوبرولول|Bisoprolol|Concor|2.5 مجم; 5 مجم; 10 مجم
أتينولول|Atenolol|Tenormin|25 مجم; 50 مجم; 100 مجم
ميتوبرولول|Metoprolol|Betaloc|25 مجم; 50 مجم; 100 مجم
كارفيديلول|Carvedilol|Dilatrend|6.25 مجم; 12.5 مجم; 25 مجم
بروبرانولول|Propranolol|Inderal|10 مجم; 40 مجم
نيبيفولول|Nebivolol|Nebilet|2.5 مجم; 5 مجم
فوروسيميد|Furosemide|Lasix|20 مجم; 40 مجم
هيدروكلوروثيازيد|Hydrochlorothiazide||12.5 مجم; 25 مجم
إنداباميد|Indapamide|Natrilix|1.5 مجم; 2.5 مجم
سبيرونولاكتون|Spironolactone|Aldactone|25 مجم; 100 مجم
ميثيل دوبا|Methyldopa|Aldomet|250 مجم
ديجوكسين|Digoxin|Lanoxin|0.25 مجم
أميودارون|Amiodarone|Cordarone|200 مجم
إيزوسوربيد ثنائي النترات|Isosorbide dinitrate|Isordil|5 مجم; 10 مجم; 20 مجم
نيتروجليسرين|Nitroglycerin|Nitroderm|2.5 مجم; 5 مجم; 10 مجم
إيفابرادين|Ivabradine|Procoralan|5 مجم; 7.5 مجم
أتورفاستاتين|Atorvastatin|Lipitor, Ator|10 مجم; 20 مجم; 40 مجم; 80 مجم
روزوفاستاتين|Rosuvastatin|Crestor|5 مجم; 10 مجم; 20 مجم; 40 مجم
سيمفاستاتين|Simvastatin|Zocor|10 مجم; 20 مجم; 40 مجم
إيزيتيميب|Ezetimibe||10 مجم
فينوفايبرات|Fenofibrate|Lipanthyl|160 مجم; 200 مجم
كلوبيدوجريل|Clopidogrel|Plavix|75 مجم
تيكاجريلور|Ticagrelor|Brilinta|60 مجم; 90 مجم
وارفارين|Warfarin|Marevan|1 مجم; 3 مجم; 5 مجم
ريفاروكسابان|Rivaroxaban|Xarelto|2.5 مجم; 10 مجم; 15 مجم; 20 مجم
أبيكسابان|Apixaban|Eliquis|2.5 مجم; 5 مجم
إينوكسابارين|Enoxaparin|Clexane|20 مجم; 40 مجم; 60 مجم; 80 مجم
ميتفورمين|Metformin|Glucophage, Cidophage|500 مجم; 850 مجم; 1000 مجم
جليميبيريد|Glimepiride|Amaryl|1 مجم; 2 مجم; 3 مجم; 4 مجم
جليكلازيد|Gliclazide|Diamicron|30 مجم; 60 مجم; 80 مجم
سيتاجليبتين|Sitagliptin|Januvia|50 مجم; 100 مجم
فيلداجليبتين|Vildagliptin|Galvus|50 مجم
ليناجليبتين|Linagliptin|Trajenta|5 مجم
إمباجليفلوزين|Empagliflozin|Jardiance|10 مجم; 25 مجم
داباجليفلوزين|Dapagliflozin|Forxiga|5 مجم; 10 مجم
بيوجليتازون|Pioglitazone|Actos|15 مجم; 30 مجم
إنسولين جلارجين|Insulin glargine|Lantus, Toujeo|
إنسولين أسبارت|Insulin aspart|NovoRapid|
إنسولين مخلوط 70/30|Insulin isophane and regular 70/30|Mixtard|
ليراجلوتيد|Liraglutide|Victoza, Saxenda|0.6 مجم; 1.2 مجم; 1.8 مجم
سيماجلوتيد|Semaglutide|Ozempic|0.25 مجم; 0.5 مجم; 1 مجم
ليفوثيروكسين|Levothyroxine|Eltroxin, Euthyrox|25 مكجم; 50 مكجم; 100 مكجم
كاربيمازول|Carbimazole||5 مجم
بريدنيزولون|Prednisolone|Solupred, Hostacortin|5 مجم; 20 مجم; 5 مجم/5 مل
ديكساميثازون|Dexamethasone||0.5 مجم; 4 مجم; 8 مجم
ميثيل بريدنيزولون|Methylprednisolone|Medrol, Solu-Medrol|4 مجم; 16 مجم; 40 مجم
هيدروكورتيزون|Hydrocortisone|Solu-Cortef|1%; 100 مجم
بيتاميثازون|Betamethasone|Betnovate, Diprofos|0.1%
كابيرجولين|Cabergoline|Dostinex|0.5 مجم
سالبوتامول|Salbutamol|Ventolin, Farcolin|100 مكجم/بخة; 2 مجم/5 مل; 5 مجم/مل
إبراتروبيوم|Ipratropium|Atrovent|250 مكجم; 500 مكجم
بوديزونيد|Budesonide|Pulmicort|0.25 مجم; 0.5 مجم; 200 مكجم
بوديزونيد + فورموتيرول|Budesonide and formoterol|Symbicort|160/4.5 مكجم; 320/9 مكجم
فلوتيكازون + سالميتيرول|Fluticasone and salmeterol|Seretide|125/25 مكجم; 250/50 مكجم; 500/50 مكجم
تيوتروبيوم|Tiotropium|Spiriva|18 مكجم
مونتيلوكاست|Montelukast|Singulair|4 مجم; 5 مجم; 10 مجم
ثيوفيللين|Theophylline||200 مجم; 300 مجم
سيتريزين|Cetirizine|Zyrtec|10 مجم; 5 مجم/5 مل
ليفوسيتريزين|Levocetirizine|Xyzal|5 مجم
لوراتادين|Loratadine|Claritine|10 مجم; 5 مجم/5 مل
ديسلوراتادين|Desloratadine|Aerius|5 مجم; 2.5 مجم/5 مل
فيكسوفينادين|Fexofenadine|Telfast|120 مجم; 180 مجم
كلورفينيرامين|Chlorpheniramine|Allergyl|4 مجم
أمبروكسول|Ambroxol|Mucosolvan|30 مجم; 15 مجم/5 مل
برومهيكسين|Bromhexine|Bisolvon|8 مجم
أسيتيل سيستئين|Acetylcysteine||200 مجم; 600 مجم
ديكستروميثورفان|Dextromethorphan||15 مجم
أوكسي ميتازولين نقط أنف|Oxymetazoline||0.025%; 0.05%
زيلوميتازولين نقط أنف|Xylometazoline|Otrivin|0.05%; 0.1%
موميتازون بخاخ أنف|Mometasone|Nasonex|50 مكجم/بخة
فلوتيكازون بخاخ أنف|Fluticasone|Flixonase|50 مكجم/بخة
محلول ملح للأنف|Sodium chloride nasal||0.9%
جابابنتين|Gabapentin|Neurontin|100 مجم; 300 مجم; 400 مجم
بريجابالين|Pregabalin|Lyrica|50 مجم; 75 مجم; 150 مجم; 300 مجم
كاربامازيبين|Carbamazepine|Tegretol|200 مجم; 400 مجم
فالبروات الصوديوم|Valproate|Depakine|200 مجم; 500 مجم
ليفيتيراسيتام|Levetiracetam|Keppra|500 مجم; 1000 مجم
لاموتريجين|Lamotrigine|Lamictal|25 مجم; 50 مجم; 100 مجم
توبيراميت|Topiramate|Topamax|25 مجم; 50 مجم; 100 مجم
فينيتوين|Phenytoin|Epanutin|100 مجم
ليفودوبا + كاربيدوبا|Carbidopa and levodopa|Sinemet|25/250 مجم
بيتاهيستين|Betahistine|Betaserc|8 مجم; 16 مجم; 24 مجم
سيناريزين|Cinnarizine|Stugeron|25 مجم; 75 مجم
دونيبيزيل|Donepezil|Aricept|5 مجم; 10 مجم
سيرترالين|Sertraline|Lustral|50 مجم; 100 مجم
إسيتالوبرام|Escitalopram|Cipralex|10 مجم; 20 مجم
فلوكستين|Fluoxetine|Prozac|20 مجم
باروكستين|Paroxetine|Seroxat|20 مجم
فينلافاكسين|Venlafaxine|Efexor|75 مجم; 150 مجم
دولوكستين|Duloxetine|Cymbalta|30 مجم; 60 مجم
أميتريبتيلين|Amitriptyline|Tryptizol|10 مجم; 25 مجم
ميرتازابين|Mirtazapine|Remeron|15 مجم; 30 مجم
كويتيابين|Quetiapine|Seroquel|25 مجم; 100 مجم; 200 مجم
أولانزابين|Olanzapine|Zyprexa|5 مجم; 10 مجم
ريسبيريدون|Risperidone|Risperdal|1 مجم; 2 مجم; 4 مجم
أريبيبرازول|Aripiprazole|Abilify|10 مجم; 15 مجم
تامسولوسين|Tamsulosin|Omnic|0.4 مجم
ألفوزوسين|Alfuzosin|Xatral|10 مجم
فيناسترايد|Finasteride|Proscar|5 مجم
سوليفيناسين|Solifenacin|Vesicare|5 مجم; 10 مجم
سيلدينافيل|Sildenafil|Viagra|25 مجم; 50 مجم; 100 مجم
تادالافيل|Tadalafil|Cialis|5 مجم; 20 مجم
حمض الفوليك|Folic acid||0.5 مجم; 5 مجم
حديد|Ferrous sulfate|Iron|
سكروز الحديد|Iron sucrose|Venofer|100 مجم/5 مل
كالسيوم + فيتامين د|Calcium carbonate and vitamin D||600 مجم
فيتامين د3|Cholecalciferol|Vitamin D3, Devarol|1000 وحدة; 5000 وحدة; 10000 وحدة; 50000 وحدة; 200000 وحدة
ألفاكالسيدول|Alfacalcidol|One Alpha|0.25 مكجم; 0.5 مكجم; 1 مكجم
فيتامين ب12|Cyanocobalamin|Vitamin B12|1000 مكجم
فيتامين ب مركب|Vitamin B complex|Neuroton, Becozyme|
فيتامين سي|Ascorbic acid|Vitamin C|500 مجم; 1000 مجم
زنك|Zinc sulfate||
أليندرونات|Alendronate|Fosamax|70 مجم
ديدروجيستيرون|Dydrogesterone|Duphaston|10 مجم
بروجيستيرون|Progesterone|Prontogest, Cyclogest|100 مجم; 200 مجم; 400 مجم
كلوميفين|Clomiphene|Clomid|50 مجم
ليتروزول|Letrozole|Femara|2.5 مجم
حمض الترانيكساميك|Tranexamic acid|Cyklokapron, Kapron|500 مجم
حمض الميفيناميك|Mefenamic acid|Ponstan|250 مجم; 500 مجم
ميثوتريكسات|Methotrexate||2.5 مجم
هيدروكسي كلوروكين|Hydroxychloroquine|Plaquenil|200 مجم
سلفاسالازين|Sulfasalazine|Salazopyrin|500 مجم
أزاثيوبرين|Azathioprine|Imuran|50 مجم
ليفلونوميد|Leflunomide|Arava|10 مجم; 20 مجم
حمض الفيوسيديك كريم|Fusidic acid|Fucidin|2%
موبيروسين|Mupirocin|Bactroban|2%
سلفاديازين الفضة|Silver sulfadiazine|Dermazin|1%
كلوتريمازول|Clotrimazole|Canesten|1%
ميكونازول|Miconazole|Daktarin|2%
كيتوكونازول|Ketoconazole|Nizoral|2%
بيرميثرين|Permethrin||2.5%; 5%
أدابالين|Adapalene|Differin|0.1%
بنزويل بيروكسيد|Benzoyl peroxide||2.5%; 5%; 10%
إيزوتريتينوين|Isotretinoin|Roaccutane, Netlook|10 مجم; 20 مجم; 40 مجم
كالاميين|Calamine||
بوفيدون يود|Povidone-iodine|Betadine|10%
توبراميسين نقط عين|Tobramycin|Tobrin, Tobrex|0.3%
توبراميسين + ديكساميثازون نقط عين|Tobramycin and dexamethasone|Tobradex|
أولوباتادين نقط عين|Olopatadine|Patanol|0.1%; 0.2%
دموع صناعية|Artificial tears|Refresh, Systane|
تيمولول نقط عين|Timolol||0.25%; 0.5%
لاتانوبروست نقط عين|Latanoprost|Xalatan|0.005%
`;

/** English generic (lower case) → strengths sold. */
export const DRUG_STRENGTHS: Record<string, string[]> = {};

export const DRUGS: Choice[] = RAW.trim()
  .split('\n')
  .map((line) => {
    const [ar = '', en = '', brands = '', strengths = ''] = line.split('|');
    DRUG_STRENGTHS[en.toLowerCase()] = strengths.split(';').map((s) => s.trim()).filter(Boolean);
    return { ar, en, ...(brands ? { hint: brands } : {}) };
  });
