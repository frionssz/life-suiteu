// ============ TAVOLA PERIODICA (Laboratorio molecole) ============
// I 118 elementi con i dati che servono al laboratorio: controlli delle strutture, calcoli e schede degli elementi.
// Fonti (scaricate e incrociate il 30/11/2026):
// - masse atomiche: IUPAC/CIAAW, pesi atomici standard ridotti (2021, con la revisione 2024 di Gd, Lu e Zr),
//   https://ciaaw.org/abridged-atomic-weights.htm, con la loro incertezza. Per gli elementi senza isotopi stabili la
//   IUPAC non dà un peso atomico: qui c'è il numero di massa dell'isotopo più stabile (da PubChem), mostrato tra [ ];
// - configurazione elettronica (NIST, tramite PubChem; per il laurenzio quella del NIST, 7p¹), elettronegatività di
//   Pauling, raggio di van der Waals, colore CPK (Jmol) e famiglia: PubChem Periodic Table,
//   https://pubchem.ncbi.nlm.nih.gov/periodic-table. Un asterisco nella configurazione = prevista, non misurata;
// - raggi covalenti per legame singolo, doppio e triplo: P. Pyykkö, M. Atsumi, Chem. Eur. J. 15 (2009) 186 e 12770;
//   P. Pyykkö, S. Riedel, M. Patzschke, Chem. Eur. J. 11 (2005) 3511;
// - numeri di ossidazione comuni: Wikipedia, «List of oxidation states of the elements» (valori principali,
//   verificati su Greenwood & Earnshaw, Chemistry of the Elements);
// - nomi italiani: Wikidata;
// - raggi ionici (in fondo): R. D. Shannon, Acta Cryst. A32 (1976) 751.
// Dove un dato non esiste (elettronegatività dei gas nobili leggeri, raggi degli elementi superpesanti…) c'è null:
// nell'app diventa «non noto», non lo inventiamo.

// Colonne: [Z, simbolo, nome, massa atomica, incertezza (null = senza isotopi stabili), periodo, gruppo (null per
// lantanidi e attinidi), blocco, famiglia, elettronegatività, configurazione, raggio covalente singolo, doppio, triplo
// (pm), raggio di van der Waals (pm), colore CPK, numeri di ossidazione comuni]
const T = [
  [1,'H','Idrogeno',1.008,0.0002,1,1,'s','nm',2.2,'1s1',32,null,null,120,'#FFFFFF',[-1,1]],
  [2,'He','Elio',4.0026,0.0001,1,18,'s','gn',null,'1s2',46,null,null,140,'#D9FFFF',[]],
  [3,'Li','Litio',6.94,0.06,2,1,'s','ma',0.98,'[He] 2s1',133,124,null,182,'#CC80FF',[1]],
  [4,'Be','Berillio',9.0122,0.0001,2,2,'s','mt',1.57,'[He] 2s2',102,90,85,153,'#C2FF00',[2]],
  [5,'B','Boro',10.81,0.02,2,13,'p','sm',2.04,'[He] 2s2 2p1',85,78,73,192,'#FFB5B5',[3]],
  [6,'C','Carbonio',12.011,0.002,2,14,'p','nm',2.55,'[He] 2s2 2p2',75,67,60,170,'#909090',[-4,-3,-2,-1,0,1,2,3,4]],
  [7,'N','Azoto',14.007,0.001,2,15,'p','nm',3.04,'[He] 2s2 2p3',71,60,54,155,'#3050F8',[-3,3,5]],
  [8,'O','Ossigeno',15.999,0.001,2,16,'p','nm',3.44,'[He] 2s2 2p4',63,57,53,152,'#FF0D0D',[-2]],
  [9,'F','Fluoro',18.998,0.001,2,17,'p','al',3.98,'[He] 2s2 2p5',64,59,53,135,'#90E050',[-1]],
  [10,'Ne','Neon',20.18,0.001,2,18,'p','gn',null,'[He] 2s2 2p6',67,96,null,154,'#B3E3F5',[]],
  [11,'Na','Sodio',22.99,0.001,3,1,'s','ma',0.93,'[Ne] 3s1',155,160,null,227,'#AB5CF2',[1]],
  [12,'Mg','Magnesio',24.305,0.002,3,2,'s','mt',1.31,'[Ne] 3s2',139,132,127,173,'#8AFF00',[2]],
  [13,'Al','Alluminio',26.982,0.001,3,13,'p','mp',1.61,'[Ne] 3s2 3p1',126,113,111,184,'#BFA6A6',[3]],
  [14,'Si','Silicio',28.085,0.001,3,14,'p','sm',1.9,'[Ne] 3s2 3p2',116,107,102,210,'#F0C8A0',[-4,4]],
  [15,'P','Fosforo',30.974,0.001,3,15,'p','nm',2.19,'[Ne] 3s2 3p3',111,102,94,180,'#FF8000',[-3,3,5]],
  [16,'S','Zolfo',32.06,0.02,3,16,'p','nm',2.58,'[Ne] 3s2 3p4',103,94,95,180,'#FFFF30',[-2,2,4,6]],
  [17,'Cl','Cloro',35.45,0.01,3,17,'p','al',3.16,'[Ne] 3s2 3p5',99,95,93,175,'#1FF01F',[-1,1,3,5,7]],
  [18,'Ar','Argon',39.95,0.16,3,18,'p','gn',null,'[Ne] 3s2 3p6',96,107,96,188,'#80D1E3',[]],
  [19,'K','Potassio',39.098,0.001,4,1,'s','ma',0.82,'[Ar] 4s1',196,193,null,275,'#8F40D4',[1]],
  [20,'Ca','Calcio',40.078,0.004,4,2,'s','mt',1.0,'[Ar] 4s2',171,147,133,231,'#3DFF00',[2]],
  [21,'Sc','Scandio',44.956,0.001,4,3,'d','mtr',1.36,'[Ar] 3d1 4s2',148,116,114,211,'#E6E6E6',[3]],
  [22,'Ti','Titanio',47.867,0.001,4,4,'d','mtr',1.54,'[Ar] 3d2 4s2',136,117,108,187,'#BFC2C7',[4]],
  [23,'V','Vanadio',50.942,0.001,4,5,'d','mtr',1.63,'[Ar] 3d3 4s2',134,112,106,179,'#A6A6AB',[5]],
  [24,'Cr','Cromo',51.996,0.001,4,6,'d','mtr',1.66,'[Ar] 3d5 4s1',122,111,103,189,'#8A99C7',[3,6]],
  [25,'Mn','Manganese',54.938,0.001,4,7,'d','mtr',1.55,'[Ar] 3d5 4s2',119,105,103,197,'#9C7AC7',[2,4,7]],
  [26,'Fe','Ferro',55.845,0.002,4,8,'d','mtr',1.83,'[Ar] 3d6 4s2',116,109,102,194,'#E06633',[2,3]],
  [27,'Co','Cobalto',58.933,0.001,4,9,'d','mtr',1.88,'[Ar] 3d7 4s2',111,103,96,192,'#F090A0',[2,3]],
  [28,'Ni','Nichel',58.693,0.001,4,10,'d','mtr',1.91,'[Ar] 3d8 4s2',110,101,101,163,'#50D050',[2]],
  [29,'Cu','Rame',63.546,0.003,4,11,'d','mtr',1.9,'[Ar] 3d10 4s1',112,115,120,140,'#C88033',[2]],
  [30,'Zn','Zinco',65.38,0.02,4,12,'d','mtr',1.65,'[Ar] 3d10 4s2',118,120,null,139,'#7D80B0',[2]],
  [31,'Ga','Gallio',69.723,0.001,4,13,'p','mp',1.81,'[Ar] 3d10 4s2 4p1',124,117,121,187,'#C28F8F',[3]],
  [32,'Ge','Germanio',72.63,0.008,4,14,'p','sm',2.01,'[Ar] 3d10 4s2 4p2',121,111,114,211,'#668F8F',[-4,2,4]],
  [33,'As','Arsenico',74.922,0.001,4,15,'p','sm',2.18,'[Ar] 3d10 4s2 4p3',121,114,106,185,'#BD80E3',[-3,3,5]],
  [34,'Se','Selenio',78.971,0.008,4,16,'p','nm',2.55,'[Ar] 3d10 4s2 4p4',116,107,107,190,'#FFA100',[-2,2,4,6]],
  [35,'Br','Bromo',79.904,0.003,4,17,'p','al',2.96,'[Ar] 3d10 4s2 4p5',114,109,110,183,'#A62929',[-1,1,3,5]],
  [36,'Kr','Kripton',83.798,0.002,4,18,'p','gn',3.0,'[Ar] 3d10 4s2 4p6',117,121,108,202,'#5CB8D1',[2]],
  [37,'Rb','Rubidio',85.468,0.001,5,1,'s','ma',0.82,'[Kr] 5s1',210,202,null,303,'#702EB0',[1]],
  [38,'Sr','Stronzio',87.62,0.01,5,2,'s','mt',0.95,'[Kr] 5s2',185,157,139,249,'#00FF00',[2]],
  [39,'Y','Ittrio',88.906,0.001,5,3,'d','mtr',1.22,'[Kr] 4d1 5s2',163,130,124,219,'#94FFFF',[3]],
  [40,'Zr','Zirconio',91.222,0.003,5,4,'d','mtr',1.33,'[Kr] 4d2 5s2',154,127,121,186,'#94E0E0',[4]],
  [41,'Nb','Niobio',92.906,0.001,5,5,'d','mtr',1.6,'[Kr] 4d4 5s1',147,125,116,207,'#73C2C9',[5]],
  [42,'Mo','Molibdeno',95.95,0.01,5,6,'d','mtr',2.16,'[Kr] 4d5 5s1',138,121,113,209,'#54B5B5',[4,6]],
  [43,'Tc','Tecnezio',97,null,5,7,'d','mtr',1.9,'[Kr] 4d5 5s2',128,120,110,209,'#3B9E9E',[4,7]],
  [44,'Ru','Rutenio',101.07,0.02,5,8,'d','mtr',2.2,'[Kr] 4d7 5s1',125,114,103,207,'#248F8F',[3,4]],
  [45,'Rh','Rodio',102.91,0.01,5,9,'d','mtr',2.28,'[Kr] 4d8 5s1',125,110,106,195,'#0A7D8C',[3]],
  [46,'Pd','Palladio',106.42,0.01,5,10,'d','mtr',2.2,'[Kr] 4d10',120,117,112,202,'#006985',[0,2,4]],
  [47,'Ag','Argento',107.87,0.01,5,11,'d','mtr',1.93,'[Kr] 4d10 5s1',128,139,137,172,'#C0C0C0',[1]],
  [48,'Cd','Cadmio',112.41,0.01,5,12,'d','mtr',1.69,'[Kr] 4d10 5s2',136,144,null,158,'#FFD98F',[2]],
  [49,'In','Indio',114.82,0.01,5,13,'p','mp',1.78,'[Kr] 4d10 5s2 5p1',142,136,146,193,'#A67573',[3]],
  [50,'Sn','Stagno',118.71,0.01,5,14,'p','mp',1.96,'[Kr] 4d10 5s2 5p2',140,130,132,217,'#668080',[-4,2,4]],
  [51,'Sb','Antimonio',121.76,0.01,5,15,'p','sm',2.05,'[Kr] 4d10 5s2 5p3',140,133,127,206,'#9E63B5',[-3,3,5]],
  [52,'Te','Tellurio',127.6,0.03,5,16,'p','sm',2.1,'[Kr] 4d10 5s2 5p4',136,128,121,206,'#D47A00',[-2,2,4,6]],
  [53,'I','Iodio',126.9,0.01,5,17,'p','al',2.66,'[Kr] 4d10 5s2 5p5',133,129,125,198,'#940094',[-1,1,3,5,7]],
  [54,'Xe','Xeno',131.29,0.01,5,18,'p','gn',2.6,'[Kr] 4d10 5s2 5p6',131,135,122,216,'#429EB0',[2,4,6]],
  [55,'Cs','Cesio',132.91,0.01,6,1,'s','ma',0.79,'[Xe] 6s1',232,209,null,343,'#57178F',[1]],
  [56,'Ba','Bario',137.33,0.01,6,2,'s','mt',0.89,'[Xe] 6s2',196,161,149,268,'#00C900',[2]],
  [57,'La','Lantanio',138.91,0.01,6,null,'f','la',1.1,'[Xe] 5d1 6s2',180,139,139,240,'#70D4FF',[3]],
  [58,'Ce','Cerio',140.12,0.01,6,null,'f','la',1.12,'[Xe] 4f1 5d1 6s2',163,137,131,235,'#FFFFC7',[3,4]],
  [59,'Pr','Praseodimio',140.91,0.01,6,null,'f','la',1.13,'[Xe] 4f3 6s2',176,138,128,239,'#D9FFC7',[3]],
  [60,'Nd','Neodimio',144.24,0.01,6,null,'f','la',1.14,'[Xe] 4f4 6s2',174,137,null,229,'#C7FFC7',[3]],
  [61,'Pm','Promezio',145,null,6,null,'f','la',null,'[Xe] 4f5 6s2',173,135,null,236,'#A3FFC7',[3]],
  [62,'Sm','Samario',150.36,0.02,6,null,'f','la',1.17,'[Xe] 4f6 6s2',172,134,null,229,'#8FFFC7',[3]],
  [63,'Eu','Europio',151.96,0.01,6,null,'f','la',null,'[Xe] 4f7 6s2',168,134,null,233,'#61FFC7',[2,3]],
  [64,'Gd','Gadolinio',157.25,0.01,6,null,'f','la',1.2,'[Xe] 4f7 5d1 6s2',169,135,132,237,'#45FFC7',[3]],
  [65,'Tb','Terbio',158.93,0.01,6,null,'f','la',null,'[Xe] 4f9 6s2',168,135,null,221,'#30FFC7',[3]],
  [66,'Dy','Disprosio',162.5,0.01,6,null,'f','la',1.22,'[Xe] 4f10 6s2',167,133,null,229,'#1FFFC7',[3]],
  [67,'Ho','Olmio',164.93,0.01,6,null,'f','la',1.23,'[Xe] 4f11 6s2',166,133,null,216,'#00FF9C',[3]],
  [68,'Er','Erbio',167.26,0.01,6,null,'f','la',1.24,'[Xe] 4f12 6s2',165,133,null,235,null,[3]],
  [69,'Tm','Tulio',168.93,0.01,6,null,'f','la',1.25,'[Xe] 4f13 6s2',164,131,null,227,'#00D452',[3]],
  [70,'Yb','Itterbio',173.05,0.02,6,null,'f','la',null,'[Xe] 4f14 6s2',170,129,null,242,'#00BF38',[3]],
  [71,'Lu','Lutezio',174.97,0.01,6,null,'f','la',1.27,'[Xe] 4f14 5d1 6s2',162,131,131,221,'#00AB24',[3]],
  [72,'Hf','Afnio',178.49,0.01,6,4,'d','mtr',1.3,'[Xe] 4f14 5d2 6s2',152,128,122,212,'#4DC2FF',[4]],
  [73,'Ta','Tantalio',180.95,0.01,6,5,'d','mtr',1.5,'[Xe] 4f14 5d3 6s2',146,126,119,217,'#4DA6FF',[5]],
  [74,'W','Tungsteno',183.84,0.01,6,6,'d','mtr',2.36,'[Xe] 4f14 5d4 6s2',137,120,115,210,'#2194D6',[4,6]],
  [75,'Re','Renio',186.21,0.01,6,7,'d','mtr',1.9,'[Xe] 4f14 5d5 6s2',131,119,110,217,'#267DAB',[4,7]],
  [76,'Os','Osmio',190.23,0.03,6,8,'d','mtr',2.2,'[Xe] 4f14 5d6 6s2',129,116,109,216,'#266696',[4]],
  [77,'Ir','Iridio',192.22,0.01,6,9,'d','mtr',2.2,'[Xe] 4f14 5d7 6s2',122,115,107,202,'#175487',[3,4]],
  [78,'Pt','Platino',195.08,0.02,6,10,'d','mtr',2.28,'[Xe] 4f14 5d9 6s1',123,112,110,209,'#D0D0E0',[2,4]],
  [79,'Au','Oro',196.97,0.01,6,11,'d','mtr',2.54,'[Xe] 4f14 5d10 6s1',124,121,123,166,'#FFD123',[3]],
  [80,'Hg','Mercurio',200.59,0.01,6,12,'d','mtr',2.0,'[Xe] 4f14 5d10 6s2',133,142,null,209,'#B8B8D0',[1,2]],
  [81,'Tl','Tallio',204.38,0.01,6,13,'p','mp',1.62,'[Xe] 4f14 5d10 6s2 6p1',144,142,150,196,'#A6544D',[1,3]],
  [82,'Pb','Piombo',207.2,1.1,6,14,'p','mp',2.33,'[Xe] 4f14 5d10 6s2 6p2',144,135,137,202,'#575961',[2,4]],
  [83,'Bi','Bismuto',208.98,0.01,6,15,'p','mp',2.02,'[Xe] 4f14 5d10 6s2 6p3',151,141,135,207,'#9E4FB5',[3]],
  [84,'Po','Polonio',209,null,6,16,'p','sm',2.0,'[Xe] 4f14 5d10 6s2 6p4',145,135,129,197,'#AB5C00',[-2,2,4]],
  [85,'At','Astato',210,null,6,17,'p','al',2.2,'[Xe] 4f14 5d10 6s2 6p5',147,138,138,202,'#754F45',[-1,1]],
  [86,'Rn','Radon',222,null,6,18,'p','gn',null,'[Xe] 4f14 5d10 6s2 6p6',142,145,133,220,'#428296',[]],
  [87,'Fr','Francio',223,null,7,1,'s','ma',0.7,'[Rn] 7s1',223,218,null,348,'#420066',[1]],
  [88,'Ra','Radio',226,null,7,2,'s','mt',0.9,'[Rn] 7s2',201,173,159,283,'#007D00',[2]],
  [89,'Ac','Attinio',227,null,7,null,'f','ac',1.1,'[Rn] 6d1 7s2',186,153,140,260,'#70ABFA',[3]],
  [90,'Th','Torio',232.04,0.01,7,null,'f','ac',1.3,'[Rn] 6d2 7s2',175,143,136,237,'#00BAFF',[4]],
  [91,'Pa','Protoattinio',231.04,0.01,7,null,'f','ac',1.5,'[Rn] 5f2 6d1 7s2',169,138,129,243,'#00A1FF',[5]],
  [92,'U','Uranio',238.03,0.01,7,null,'f','ac',1.38,'[Rn] 5f3 6d1 7s2',170,134,118,240,'#008FFF',[6]],
  [93,'Np','Nettunio',237,null,7,null,'f','ac',1.36,'[Rn] 5f4 6d1 7s2',171,136,116,221,'#0080FF',[5]],
  [94,'Pu','Plutonio',244,null,7,null,'f','ac',1.28,'[Rn] 5f6 7s2',172,135,null,243,'#006BFF',[4]],
  [95,'Am','Americio',243,null,7,null,'f','ac',1.3,'[Rn] 5f7 7s2',166,135,null,244,'#545CF2',[3]],
  [96,'Cm','Curio',247,null,7,null,'f','ac',1.3,'[Rn] 5f7 6d1 7s2',166,136,null,245,'#785CE3',[3]],
  [97,'Bk','Berkelio',247,null,7,null,'f','ac',1.3,'[Rn] 5f9 7s2',168,139,null,244,'#8A4FE3',[3]],
  [98,'Cf','Californio',251,null,7,null,'f','ac',1.3,'[Rn] 5f10 7s2',168,140,null,245,'#A136D4',[3]],
  [99,'Es','Einsteinio',252,null,7,null,'f','ac',1.3,'[Rn] 5f11 7s2',165,140,null,245,'#B31FD4',[3]],
  [100,'Fm','Fermio',257,null,7,null,'f','ac',1.3,'[Rn] 5f12 7s2',167,null,null,null,'#B31FBA',[3]],
  [101,'Md','Mendelevio',258,null,7,null,'f','ac',1.3,'[Rn] 5f13 7s2',173,139,null,null,'#B30DA6',[3]],
  [102,'No','Nobelio',259,null,7,null,'f','ac',1.3,'[Rn] 5f14 7s2',176,null,null,null,'#BD0D87',[3]],
  [103,'Lr','Laurenzio',266,null,7,null,'f','ac',1.3,'[Rn] 5f14 7s2 7p1',161,141,null,null,'#C70066',[3]],
  [104,'Rf','Rutherfordio',267,null,7,4,'d','mtr',null,'[Rn] 5f14 6d2 7s2',157,140,131,null,'#CC0059',[4]],
  [105,'Db','Dubnio',268,null,7,5,'d','mtr',null,'[Rn] 5f14 6d3 7s2',149,136,126,null,'#D1004F',[]],
  [106,'Sg','Seaborgio',269,null,7,6,'d','mtr',null,'[Rn] 5f14 6d4 7s2',143,128,121,null,'#D90045',[]],
  [107,'Bh','Bohrio',270,null,7,7,'d','mtr',null,'[Rn] 5f14 6d5 7s2',141,128,119,null,'#E00038',[]],
  [108,'Hs','Hassio',269,null,7,8,'d','mtr',null,'[Rn] 5f14 6d6 7s2',134,125,118,null,'#E6002E',[]],
  [109,'Mt','Meitnerio',277,null,7,9,'d','mtr',null,'[Rn] 5f14 6d7 7s2 *',129,125,113,null,'#EB0026',[]],
  [110,'Ds','Darmstadtio',282,null,7,10,'d','mtr',null,'[Rn] 5f14 6d8 7s2 *',128,116,112,null,null,[]],
  [111,'Rg','Roentgenio',282,null,7,11,'d','mtr',null,'[Rn] 5f14 6d9 7s2 *',121,116,118,null,null,[]],
  [112,'Cn','Copernicio',286,null,7,12,'d','mtr',null,'[Rn] 5f14 6d10 7s2 *',122,137,130,null,null,[]],
  [113,'Nh','Nihonio',286,null,7,13,'p','mp',null,'[Rn] 5f14 6d10 7s2 7p1 *',136,null,null,null,null,[]],
  [114,'Fl','Flerovio',290,null,7,14,'p','mp',null,'[Rn] 5f14 6d10 7s2 7p2 *',143,null,null,null,null,[]],
  [115,'Mc','Moscovio',290,null,7,15,'p','mp',null,'[Rn] 5f14 6d10 7s2 7p3 *',162,null,null,null,null,[]],
  [116,'Lv','Livermorio',293,null,7,16,'p','mp',null,'[Rn] 5f14 6d10 7s2 7p4 *',175,null,null,null,null,[]],
  [117,'Ts','Tennesso',294,null,7,17,'p','al',null,'[Rn] 5f14 6d10 7s2 7p5 *',165,null,null,null,null,[]],
  [118,'Og','Oganesson',295,null,7,18,'p','gn',null,'[Rn] 5f14 6d10 7s2 7p6 *',157,null,null,null,null,[]],
];

export const FAMIGLIE = {
  nm: 'non metallo', gn: 'gas nobile', ma: 'metallo alcalino', mt: 'metallo alcalino-terroso', sm: 'semimetallo',
  al: 'alogeno', mp: 'metallo del blocco p', mtr: 'metallo di transizione', la: 'lantanide', ac: 'attinide',
};

export const ELEMENTI = T.map(([z, s, nome, massa, inc, periodo, gruppo, blocco, famiglia, en, conf, r1, r2, r3, rvdw, cpk, ox]) => ({
  z, s, nome, massa, inc, stabile: inc != null, periodo, gruppo, blocco, famiglia, en,
  conf: conf.replace(' *', ''), prevista: conf.endsWith(' *'), rc: [r1, r2, r3], rvdw, cpk, ox,
}));
const BY = new Map(ELEMENTI.map(e => [e.s, e]));

// il simbolo scritto in qualsiasi modo («cl», «CL», «Cl») → l'elemento, oppure null
export function elemento(sym) {
  const s = String(sym ?? '').trim();
  if (!/^[A-Za-z]{1,3}$/.test(s)) return null;
  return BY.get(s[0].toUpperCase() + s.slice(1).toLowerCase()) || null;
}

// elettroni di valenza, quelli che contano nelle strutture di Lewis e nella carica formale
export function elettroniValenza(e) {
  if (e.z === 2) return 2;
  if (e.gruppo == null) return 3;              // lantanidi e attinidi (stato di ossidazione tipico +3)
  return e.gruppo <= 12 ? e.gruppo : e.gruppo - 10;
}

// la configurazione con gli esponenti: «[He] 2s2 2p4» → «[He] 2s² 2p⁴»
const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
export const confBella = c => c.replace(/(\d[spdfg])(\d+)/g, (_, o, n) => o + [...n].map(d => SUP[d]).join(''));

// raggio covalente per un ordine di legame (anche medio, come 1,5 nel benzene o 1,33 nel nitrato): tra un ordine e
// l'altro si interpola; dove manca il raggio doppio o triplo si usa quello dell'ordine più vicino che c'è
export function raggioCovalente(e, ordine = 1) {
  const r = e.rc, get = i => r[i] ?? r[i - 1] ?? r[0];
  if (ordine <= 1) return r[0];
  if (ordine >= 3) return get(2);
  const i = Math.floor(ordine) - 1, t = ordine - Math.floor(ordine);
  return get(i) + (get(i + 1) - get(i)) * t;
}

// ---------------------------------------------------------------- raggi ionici (Shannon 1976, in pm)
// Per numero di coordinazione: servono a scegliere il reticolo dei composti ionici e a stimarne la cella.
export const IONI = {
  'Li+': { 4: 59, 6: 76, 8: 92 }, 'Na+': { 4: 99, 6: 102, 8: 118 }, 'K+': { 6: 138, 8: 151 }, 'Rb+': { 6: 152, 8: 161 },
  'Cs+': { 6: 167, 8: 174 }, 'Ag+': { 4: 100, 6: 115 }, 'Cu+': { 4: 60, 6: 77 }, 'Tl+': { 6: 150, 8: 159 },
  'Be2+': { 4: 27, 6: 45 }, 'Mg2+': { 4: 57, 6: 72, 8: 89 }, 'Ca2+': { 6: 100, 8: 112 }, 'Sr2+': { 6: 118, 8: 126 },
  'Ba2+': { 6: 135, 8: 142 }, 'Zn2+': { 4: 60, 6: 74 }, 'Cd2+': { 4: 78, 6: 95 }, 'Cu2+': { 4: 57, 6: 73 },
  'Fe2+': { 4: 63, 6: 78 }, 'Mn2+': { 4: 66, 6: 83 }, 'Co2+': { 4: 58, 6: 74.5 }, 'Ni2+': { 4: 55, 6: 69 },
  'Pb2+': { 6: 119, 8: 129 }, 'Sn2+': { 8: 122 }, 'Hg2+': { 4: 96, 6: 102 },
  'Al3+': { 4: 39, 6: 53.5 }, 'Fe3+': { 4: 49, 6: 64.5 }, 'Cr3+': { 6: 61.5 }, 'Ga3+': { 4: 47, 6: 62 },
  'F-': { 2: 128.5, 4: 131, 6: 133 }, 'Cl-': { 6: 181 }, 'Br-': { 6: 196 }, 'I-': { 6: 220 },
  'O2-': { 2: 135, 4: 138, 6: 140, 8: 142 }, 'S2-': { 6: 184 }, 'Se2-': { 6: 198 }, 'Te2-': { 6: 221 }, 'N3-': { 4: 146 },
  'OH-': { 4: 135, 6: 137 },
};
// il raggio dello ione per una coordinazione (il valore tabulato più vicino), oppure null se lo ione non c'è
export function raggioIonico(sym, carica, cn) {
  const key = `${sym}${Math.abs(carica) > 1 ? Math.abs(carica) : ''}${carica > 0 ? '+' : '-'}`, t = IONI[key];
  if (!t) return null;
  const cns = Object.keys(t).map(Number).sort((a, b) => Math.abs(a - cn) - Math.abs(b - cn) || b - a);
  return t[cns[0]];
}
