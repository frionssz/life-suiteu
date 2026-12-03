// ============ LIBRERIA DI COMPOSTI VERIFICATI (Laboratorio molecole) ============
// Strutture di Lewis scritte e controllate a mano, con il nome tradizionale e quello IUPAC (per gli acidi e i sali
// la nomenclatura IUPAC come nei libri italiani), una riga su dove si incontrano e i valori sperimentali per la scheda:
// - geometrie (lunghezze in pm, angoli in gradi): NIST CCCBDB, misure in fase gassosa; per gli ioni e i cristalli
//   valori tipici dalle strutture cristalline (Greenwood & Earnshaw);
// - momenti dipolari (debye): CRC Handbook of Chemistry and Physics, fase gassosa;
// - reticoli: lato della cella e densità sperimentali (CRC Handbook).
// Le coordinate non sono scritte qui: le calcola l'app come per le molecole del tutor.
const O2 = (id, extra = {}) => ({ id, el: 'O', doppietti: 2, ...extra });
const F3 = id => ({ id, el: 'F', doppietti: 3 });
const Cl3 = id => ({ id, el: 'Cl', doppietti: 3 });

export const GRUPPI = ['Molecole semplici', 'Composti organici', 'Acidi', 'Basi e sali', 'Ioni', 'Forme della VSEPR'];

export const LIBRERIA = [
  // ---------------------------------------------------------------- molecole semplici
  { k: 'acqua', g: 0, nome: 'Acqua', iupac: 'ossidano', formula: 'H2O', dove: 'Copre il 71% della Terra: è il solvente della vita e dei laboratori.',
    atomi: [O2('O'), { id: 'H1', el: 'H' }, { id: 'H2', el: 'H' }], legami: [['O', 'H1'], ['O', 'H2']] },
  { k: 'acqua-ossigenata', g: 0, nome: 'Acqua ossigenata', iupac: 'perossido di idrogeno', formula: 'H2O2', dove: 'Disinfettante (al 3%) e decolorante; si decompone in acqua e ossigeno.',
    atomi: [O2('O1', { h: 1 }), O2('O2', { h: 1 })], legami: [['O1', 'O2']] },
  { k: 'anidride-carbonica', g: 0, nome: 'Anidride carbonica', iupac: 'diossido di carbonio', formula: 'CO2', dove: 'Esce dalla respirazione e dalle combustioni; gas serra; le bollicine delle bibite.',
    atomi: [{ id: 'C', el: 'C' }, O2('O1'), O2('O2')], legami: [['C', 'O1', 2], ['C', 'O2', 2]] },
  { k: 'monossido-di-carbonio', g: 0, nome: 'Ossido di carbonio', iupac: 'monossido di carbonio', formula: 'CO', dove: 'Gas tossico e inodore delle combustioni incomplete (stufe, motori).',
    nota: 'Le cariche formali (C⁻, O⁺) vanno contro l\'elettronegatività: per questo il momento dipolare è piccolissimo, con la parte negativa sul carbonio.',
    atomi: [{ id: 'C', el: 'C', carica: -1, doppietti: 1 }, { id: 'O', el: 'O', carica: 1, doppietti: 1 }], legami: [['C', 'O', 3]] },
  { k: 'ossigeno', g: 0, nome: 'Ossigeno', iupac: 'diossigeno', formula: 'O2', dove: 'Il 21% dell\'aria: serve alla respirazione e alle combustioni.',
    nota: 'La struttura di Lewis mette tutti gli elettroni in coppia, ma l\'O₂ ha due elettroni spaiati (è paramagnetico): lo spiega la teoria degli orbitali molecolari.',
    atomi: [O2('O1'), O2('O2')], legami: [['O1', 'O2', 2]] },
  { k: 'ozono', g: 0, nome: 'Ozono', iupac: 'triossigeno', formula: 'O3', dove: 'Nella stratosfera filtra i raggi UV; vicino al suolo è un inquinante dello smog.',
    atomi: [O2('O1'), { id: 'O2', el: 'O', carica: 1, doppietti: 1 }, { id: 'O3', el: 'O', carica: -1, doppietti: 3 }], legami: [['O1', 'O2', 2], ['O2', 'O3']] },
  { k: 'azoto', g: 0, nome: 'Azoto', iupac: 'diazoto', formula: 'N2', dove: 'Il 78% dell\'aria; liquido (−196 °C) serve a congelare.',
    atomi: [{ id: 'N1', el: 'N', doppietti: 1 }, { id: 'N2', el: 'N', doppietti: 1 }], legami: [['N1', 'N2', 3]] },
  { k: 'ammoniaca', g: 0, nome: 'Ammoniaca', iupac: 'azano', formula: 'NH3', dove: 'Base dei fertilizzanti (processo Haber-Bosch) e dei detersivi per vetri.',
    atomi: [{ id: 'N', el: 'N', doppietti: 1, h: 3 }], legami: [] },
  { k: 'acido-cloridrico', g: 2, nome: 'Acido cloridrico (cloruro di idrogeno)', iupac: 'cloruro di idrogeno', formula: 'HCl', dove: 'Nei succhi gastrici dello stomaco; in soluzione è l\'acido muriatico.',
    atomi: [{ id: 'H', el: 'H' }, Cl3('Cl')], legami: [['H', 'Cl']] },
  { k: 'acido-fluoridrico', g: 2, nome: 'Acido fluoridrico (fluoruro di idrogeno)', iupac: 'fluoruro di idrogeno', formula: 'HF', dove: 'Attacca il vetro: si usa per inciderlo e smerigliarlo.',
    atomi: [{ id: 'H', el: 'H' }, F3('F')], legami: [['H', 'F']] },
  { k: 'acido-solfidrico', g: 2, nome: 'Acido solfidrico (idrogeno solforato)', iupac: 'solfuro di idrogeno', formula: 'H2S', dove: 'Odore di uova marce; esce da vulcani e acque sulfuree.',
    atomi: [{ id: 'S', el: 'S', doppietti: 2, h: 2 }], legami: [] },
  { k: 'anidride-solforosa', g: 0, nome: 'Anidride solforosa', iupac: 'diossido di zolfo', formula: 'SO2', dove: 'Dalla combustione di carbone e petrolio, causa le piogge acide; conservante del vino (solfiti).',
    nota: 'Qui con l\'ottetto espanso dello zolfo (nessuna carica formale); va bene anche O=S⁺–O⁻ con le due formule limite.',
    atomi: [{ id: 'S', el: 'S', doppietti: 1 }, O2('O1'), O2('O2')], legami: [['S', 'O1', 2], ['S', 'O2', 2]] },
  { k: 'anidride-solforica', g: 0, nome: 'Anidride solforica', iupac: 'triossido di zolfo', formula: 'SO3', dove: 'Intermedio della produzione dell\'acido solforico; con l\'acqua dà le piogge acide.',
    atomi: [{ id: 'S', el: 'S' }, O2('O1'), O2('O2'), O2('O3')], legami: [['S', 'O1', 2], ['S', 'O2', 2], ['S', 'O3', 2]] },
  // ---------------------------------------------------------------- composti organici
  { k: 'metano', g: 1, nome: 'Metano', iupac: 'metano', formula: 'CH4', dove: 'Il componente principale del gas naturale (fornelli, caldaie); gas serra.',
    atomi: [{ id: 'C', el: 'C', h: 4 }], legami: [] },
  { k: 'etano', g: 1, nome: 'Etano', iupac: 'etano', formula: 'C2H6', dove: 'Nel gas naturale; da lui si produce l\'etilene.',
    atomi: [{ id: 'C1', el: 'C', h: 3 }, { id: 'C2', el: 'C', h: 3 }], legami: [['C1', 'C2']] },
  { k: 'etilene', g: 1, nome: 'Etilene', iupac: 'etene', formula: 'C2H4', dove: 'Materia prima del polietilene (sacchetti); ormone che fa maturare la frutta.',
    atomi: [{ id: 'C1', el: 'C', h: 2 }, { id: 'C2', el: 'C', h: 2 }], legami: [['C1', 'C2', 2]] },
  { k: 'acetilene', g: 1, nome: 'Acetilene', iupac: 'etino', formula: 'C2H2', dove: 'Nella fiamma ossiacetilenica per saldare, oltre 3000 °C.',
    atomi: [{ id: 'C1', el: 'C', h: 1 }, { id: 'C2', el: 'C', h: 1 }], legami: [['C1', 'C2', 3]] },
  { k: 'metanolo', g: 1, nome: 'Alcol metilico', iupac: 'metanolo', formula: 'CH3OH', dove: 'Solvente e carburante; tossico, può rendere ciechi.',
    atomi: [{ id: 'C', el: 'C', h: 3 }, O2('O', { h: 1 })], legami: [['C', 'O']] },
  { k: 'etanolo', g: 1, nome: 'Alcol etilico', iupac: 'etanolo', formula: 'C2H5OH', dove: 'L\'alcol di vino, birra e liquori; disinfettante e biocarburante.',
    atomi: [{ id: 'C1', el: 'C', h: 3 }, { id: 'C2', el: 'C', h: 2 }, O2('O', { h: 1 })], legami: [['C1', 'C2'], ['C2', 'O']] },
  { k: 'acido-acetico', g: 1, nome: 'Acido acetico', iupac: 'acido etanoico', formula: 'CH3COOH', dove: 'Dà il sapore all\'aceto (circa il 5%).',
    atomi: [{ id: 'C1', el: 'C', h: 3 }, { id: 'C2', el: 'C' }, O2('O1'), O2('O2', { h: 1 })], legami: [['C1', 'C2'], ['C2', 'O1', 2], ['C2', 'O2']] },
  { k: 'benzene', g: 1, nome: 'Benzene', iupac: 'benzene', formula: 'C6H6', dove: 'Solvente e base di plastiche e farmaci; cancerogeno.',
    atomi: [1, 2, 3, 4, 5, 6].map(i => ({ id: `C${i}`, el: 'C', h: 1 })), legami: [[1, 2, 2], [2, 3, 1], [3, 4, 2], [4, 5, 1], [5, 6, 2], [6, 1, 1]].map(([a, b, o]) => [`C${a}`, `C${b}`, o]) },
  { k: 'glucosio', g: 1, nome: 'Glucosio (β-D-glucopiranosio)', iupac: '(2R,3R,4S,5S,6R)-6-(idrossimetil)ossano-2,3,4,5-tetrolo', formula: 'C6H12O6',
    dove: 'Lo zucchero del sangue e del miele: la principale fonte di energia delle cellule. In acqua è quasi tutto in forma ciclica.',
    atomi: [O2('O5'), { id: 'C1', el: 'C', h: 1 }, { id: 'C2', el: 'C', h: 1 }, { id: 'C3', el: 'C', h: 1 }, { id: 'C4', el: 'C', h: 1 }, { id: 'C5', el: 'C', h: 1 },
      { id: 'C6', el: 'C', h: 2 }, O2('O1', { h: 1 }), O2('O2', { h: 1 }), O2('O3', { h: 1 }), O2('O4', { h: 1 }), O2('O6', { h: 1 })],
    legami: [['C1', 'C2'], ['C2', 'C3'], ['C3', 'C4'], ['C4', 'C5'], ['C5', 'O5'], ['O5', 'C1'], ['C1', 'O1'], ['C2', 'O2'], ['C3', 'O3'], ['C4', 'O4'], ['C5', 'C6'], ['C6', 'O6']],
    stereo: { C1: 'R', C2: 'R', C3: 'S', C4: 'S', C5: 'R' } },
  { k: 'glucosio-aperto', g: 1, nome: 'Glucosio, forma aperta (D-glucosio)', iupac: '(2R,3S,4R,5R)-2,3,4,5,6-pentaidrossiesanale', formula: 'C6H12O6',
    dove: 'La forma a catena del glucosio, quella delle proiezioni di Fischer: in acqua è meno dell\'1%.',
    atomi: [{ id: 'C1', el: 'C', h: 1 }, O2('O1'), { id: 'C2', el: 'C', h: 1 }, { id: 'C3', el: 'C', h: 1 }, { id: 'C4', el: 'C', h: 1 }, { id: 'C5', el: 'C', h: 1 },
      { id: 'C6', el: 'C', h: 2 }, O2('O2', { h: 1 }), O2('O3', { h: 1 }), O2('O4', { h: 1 }), O2('O5', { h: 1 }), O2('O6', { h: 1 })],
    legami: [['C1', 'O1', 2], ['C1', 'C2'], ['C2', 'C3'], ['C3', 'C4'], ['C4', 'C5'], ['C5', 'C6'], ['C2', 'O2'], ['C3', 'O3'], ['C4', 'O4'], ['C5', 'O5'], ['C6', 'O6']],
    stereo: { C2: 'R', C3: 'S', C4: 'R', C5: 'R' } },
  // ---------------------------------------------------------------- acidi
  { k: 'acido-solforico', g: 2, nome: 'Acido solforico', iupac: 'acido tetraossosolforico(VI)', formula: 'H2SO4', dove: 'L\'acido più prodotto al mondo: batterie delle auto, fertilizzanti.',
    nota: 'Qui con l\'ottetto espanso dello zolfo (nessuna carica formale); va bene anche la struttura con S²⁺ e due O⁻.',
    atomi: [{ id: 'S', el: 'S' }, O2('O1'), O2('O2'), O2('O3', { h: 1 }), O2('O4', { h: 1 })], legami: [['S', 'O1', 2], ['S', 'O2', 2], ['S', 'O3'], ['S', 'O4']] },
  { k: 'acido-nitrico', g: 2, nome: 'Acido nitrico', iupac: 'acido triossonitrico(V)', formula: 'HNO3', dove: 'Fertilizzanti ed esplosivi; con l\'acido cloridrico forma l\'acqua regia, che scioglie l\'oro.',
    atomi: [{ id: 'N', el: 'N', carica: 1 }, O2('O1'), { id: 'O2', el: 'O', carica: -1, doppietti: 3 }, O2('O3', { h: 1 })], legami: [['N', 'O1', 2], ['N', 'O2'], ['N', 'O3']] },
  { k: 'acido-fosforico', g: 2, nome: 'Acido fosforico (ortofosforico)', iupac: 'acido tetraossofosforico(V)', formula: 'H3PO4', dove: 'Nelle bibite tipo cola (acidificante) e nei fertilizzanti.',
    atomi: [{ id: 'P', el: 'P' }, O2('O1'), O2('O2', { h: 1 }), O2('O3', { h: 1 }), O2('O4', { h: 1 })], legami: [['P', 'O1', 2], ['P', 'O2'], ['P', 'O3'], ['P', 'O4']] },
  // ---------------------------------------------------------------- basi e sali (composti ionici)
  { k: 'idrossido-di-sodio', g: 3, nome: 'Idrossido di sodio (soda caustica)', iupac: 'idrossido di sodio', formula: 'NaOH', tipo: 'composto ionico', dove: 'Sgorgante per tubi; si usa per fare il sapone.',
    atomi: [{ id: 'Na', el: 'Na', carica: 1 }, { id: 'O', el: 'O', carica: -1, doppietti: 3, h: 1 }], legami: [['Na', 'O', 'ionico']] },
  { k: 'cloruro-di-sodio', g: 3, nome: 'Cloruro di sodio (sale da cucina)', iupac: 'cloruro di sodio', formula: 'NaCl', tipo: 'composto ionico', dove: 'Il sale da cucina; nell\'acqua di mare (circa il 3,5% di sali).',
    atomi: [{ id: 'Na', el: 'Na', carica: 1 }, { id: 'Cl', el: 'Cl', carica: -1, doppietti: 4 }], legami: [['Na', 'Cl', 'ionico']] },
  { k: 'carbonato-di-calcio', g: 3, nome: 'Carbonato di calcio', iupac: 'triossocarbonato(IV) di calcio', formula: 'CaCO3', tipo: 'composto ionico', dove: 'Calcare, marmo, gusci e conchiglie; le incrostazioni nelle tubature.',
    atomi: [{ id: 'Ca', el: 'Ca', carica: 2 }, { id: 'C', el: 'C' }, O2('O1'), { id: 'O2', el: 'O', carica: -1, doppietti: 3 }, { id: 'O3', el: 'O', carica: -1, doppietti: 3 }],
    legami: [['C', 'O1', 2], ['C', 'O2'], ['C', 'O3'], ['Ca', 'O2', 'ionico'], ['Ca', 'O3', 'ionico']] },
  { k: 'bicarbonato-di-sodio', g: 3, nome: 'Bicarbonato di sodio', iupac: 'idrogenotriossocarbonato(IV) di sodio', formula: 'NaHCO3', tipo: 'composto ionico', dove: 'Lievito istantaneo e antiacido; in cucina e nei dentifrici.',
    atomi: [{ id: 'Na', el: 'Na', carica: 1 }, { id: 'C', el: 'C' }, O2('O1'), { id: 'O2', el: 'O', carica: -1, doppietti: 3 }, O2('O3', { h: 1 })],
    legami: [['C', 'O1', 2], ['C', 'O2'], ['C', 'O3'], ['Na', 'O2', 'ionico']] },
  { k: 'permanganato-di-potassio', g: 3, nome: 'Permanganato di potassio', iupac: 'tetraossomanganato(VII) di potassio', formula: 'KMnO4', tipo: 'composto ionico', dove: 'Cristalli viola: disinfettante e ossidante nelle titolazioni.',
    atomi: [{ id: 'K', el: 'K', carica: 1 }, { id: 'Mn', el: 'Mn' }, O2('O1'), O2('O2'), O2('O3'), { id: 'O4', el: 'O', carica: -1, doppietti: 3 }],
    legami: [['Mn', 'O1', 2], ['Mn', 'O2', 2], ['Mn', 'O3', 2], ['Mn', 'O4'], ['K', 'O4', 'ionico']] },
  { k: 'ossido-di-magnesio', g: 3, nome: 'Ossido di magnesio', iupac: 'ossido di magnesio', formula: 'MgO', tipo: 'composto ionico', dove: 'La magnesia: mattoni refrattari dei forni, antiacido.',
    atomi: [{ id: 'Mg', el: 'Mg', carica: 2 }, { id: 'O', el: 'O', carica: -2, doppietti: 4 }], legami: [['Mg', 'O', 'ionico']] },
  { k: 'fluoruro-di-calcio', g: 3, nome: 'Fluoruro di calcio (fluorite)', iupac: 'difluoruro di calcio', formula: 'CaF2', tipo: 'composto ionico', dove: 'Il minerale fluorite; lenti per ottiche speciali.',
    atomi: [{ id: 'Ca', el: 'Ca', carica: 2 }, { id: 'F1', el: 'F', carica: -1, doppietti: 4 }, { id: 'F2', el: 'F', carica: -1, doppietti: 4 }], legami: [['Ca', 'F1', 'ionico'], ['Ca', 'F2', 'ionico']] },
  // ---------------------------------------------------------------- ioni
  { k: 'ammonio', g: 4, nome: 'Ione ammonio', iupac: 'azanio', formula: 'NH4^+', tipo: 'ione', dove: 'Nei fertilizzanti (nitrato e solfato di ammonio) e nell\'urina.',
    atomi: [{ id: 'N', el: 'N', carica: 1, h: 4 }], legami: [] },
  { k: 'idrossido', g: 4, nome: 'Ione idrossido', iupac: 'ione idrossido', formula: 'OH^-', tipo: 'ione', dove: 'Rende basiche le soluzioni, come nella soda caustica.',
    atomi: [{ id: 'O', el: 'O', carica: -1, doppietti: 3, h: 1 }], legami: [] },
  { k: 'nitrato', g: 4, nome: 'Ione nitrato', iupac: 'ione triossonitrato(V)', formula: 'NO3^-', tipo: 'ione', dove: 'Nei fertilizzanti e nelle acque inquinate da essi.',
    atomi: [{ id: 'N', el: 'N', carica: 1 }, O2('O1'), { id: 'O2', el: 'O', carica: -1, doppietti: 3 }, { id: 'O3', el: 'O', carica: -1, doppietti: 3 }], legami: [['N', 'O1', 2], ['N', 'O2'], ['N', 'O3']] },
  { k: 'solfato', g: 4, nome: 'Ione solfato', iupac: 'ione tetraossosolfato(VI)', formula: 'SO4^2-', tipo: 'ione', dove: 'Nel gesso (solfato di calcio) e nelle acque minerali.',
    atomi: [{ id: 'S', el: 'S' }, O2('O1'), O2('O2'), { id: 'O3', el: 'O', carica: -1, doppietti: 3 }, { id: 'O4', el: 'O', carica: -1, doppietti: 3 }], legami: [['S', 'O1', 2], ['S', 'O2', 2], ['S', 'O3'], ['S', 'O4']] },
  { k: 'carbonato', g: 4, nome: 'Ione carbonato', iupac: 'ione triossocarbonato(IV)', formula: 'CO3^2-', tipo: 'ione', dove: 'Nel calcare e nella soda (carbonato di sodio).',
    atomi: [{ id: 'C', el: 'C' }, O2('O1'), { id: 'O2', el: 'O', carica: -1, doppietti: 3 }, { id: 'O3', el: 'O', carica: -1, doppietti: 3 }], legami: [['C', 'O1', 2], ['C', 'O2'], ['C', 'O3']] },
  { k: 'fosfato', g: 4, nome: 'Ione fosfato', iupac: 'ione tetraossofosfato(V)', formula: 'PO4^3-', tipo: 'ione', dove: 'Nelle ossa e nei denti, nel DNA e nei fertilizzanti.',
    atomi: [{ id: 'P', el: 'P' }, O2('O1'), ...[2, 3, 4].map(i => ({ id: `O${i}`, el: 'O', carica: -1, doppietti: 3 }))], legami: [['P', 'O1', 2], ['P', 'O2'], ['P', 'O3'], ['P', 'O4']] },
  // ---------------------------------------------------------------- tutte le forme della VSEPR
  { k: 'cloruro-di-berillio', g: 5, nome: 'Cloruro di berillio', iupac: 'dicloruro di berillio', formula: 'BeCl2', dove: 'Esempio classico di ottetto incompleto; da gas è una molecola lineare.',
    atomi: [{ id: 'Be', el: 'Be' }, Cl3('Cl1'), Cl3('Cl2')], legami: [['Be', 'Cl1'], ['Be', 'Cl2']] },
  { k: 'trifluoruro-di-boro', g: 5, nome: 'Trifluoruro di boro', iupac: 'trifluoroborano', formula: 'BF3', dove: 'Acido di Lewis usato come catalizzatore nell\'industria chimica.',
    atomi: [{ id: 'B', el: 'B' }, F3('F1'), F3('F2'), F3('F3')], legami: [['B', 'F1'], ['B', 'F2'], ['B', 'F3']] },
  { k: 'pentacloruro-di-fosforo', g: 5, nome: 'Pentacloruro di fosforo', iupac: 'pentaclorofosforano', formula: 'PCl5', dove: 'Reagente per clorurare; esempio di bipiramide trigonale.',
    atomi: [{ id: 'P', el: 'P' }, ...[1, 2, 3, 4, 5].map(i => Cl3(`Cl${i}`))], legami: [1, 2, 3, 4, 5].map(i => ['P', `Cl${i}`]) },
  { k: 'tetrafluoruro-di-zolfo', g: 5, nome: 'Tetrafluoruro di zolfo', iupac: 'tetrafluorosolfurano', formula: 'SF4', dove: 'Agente fluorurante; esempio di forma ad altalena.',
    atomi: [{ id: 'S', el: 'S', doppietti: 1 }, ...[1, 2, 3, 4].map(i => F3(`F${i}`))], legami: [1, 2, 3, 4].map(i => ['S', `F${i}`]) },
  { k: 'esafluoruro-di-zolfo', g: 5, nome: 'Esafluoruro di zolfo', iupac: 'esafluorosolfurano', formula: 'SF6', dove: 'Isolante nei quadri elettrici ad alta tensione; potentissimo gas serra.',
    atomi: [{ id: 'S', el: 'S' }, ...[1, 2, 3, 4, 5, 6].map(i => F3(`F${i}`))], legami: [1, 2, 3, 4, 5, 6].map(i => ['S', `F${i}`]) },
  { k: 'trifluoruro-di-cloro', g: 5, nome: 'Trifluoruro di cloro', iupac: 'trifluoroclorano', formula: 'ClF3', dove: 'Fluorurante aggressivissimo (incendia perfino il vetro); esempio di forma a T.',
    atomi: [{ id: 'Cl', el: 'Cl', doppietti: 2 }, F3('F1'), F3('F2'), F3('F3')], legami: [['Cl', 'F1'], ['Cl', 'F2'], ['Cl', 'F3']] },
  { k: 'pentafluoruro-di-bromo', g: 5, nome: 'Pentafluoruro di bromo', iupac: 'pentafluorobromano', formula: 'BrF5', dove: 'Fluorurante; esempio di piramide a base quadrata.',
    atomi: [{ id: 'Br', el: 'Br', doppietti: 1 }, ...[1, 2, 3, 4, 5].map(i => F3(`F${i}`))], legami: [1, 2, 3, 4, 5].map(i => ['Br', `F${i}`]) },
  { k: 'difluoruro-di-xeno', g: 5, nome: 'Difluoruro di xeno', iupac: 'difluoruro di xeno', formula: 'XeF2', dove: 'Tra i primi composti di un gas nobile (1962); lineare con tre doppietti.',
    atomi: [{ id: 'Xe', el: 'Xe', doppietti: 3 }, F3('F1'), F3('F2')], legami: [['Xe', 'F1'], ['Xe', 'F2']] },
  { k: 'tetrafluoruro-di-xeno', g: 5, nome: 'Tetrafluoruro di xeno', iupac: 'tetrafluoruro di xeno', formula: 'XeF4', dove: 'Composto del gas nobile xeno; esempio di molecola planare quadrata.',
    atomi: [{ id: 'Xe', el: 'Xe', doppietti: 2 }, ...[1, 2, 3, 4].map(i => F3(`F${i}`))], legami: [1, 2, 3, 4].map(i => ['Xe', `F${i}`]) },
];

// il JSON di una voce, come lo scriverebbe il tutor nel blocco ```molecola
export function descrizione(v) {
  const o = { nome: v.nome, formula: v.formula, tipo: v.tipo || 'molecola', atomi: v.atomi, legami: v.legami };
  if (v.iupac && v.iupac.toLowerCase() !== v.nome.toLowerCase()) o.iupac = v.iupac;
  if (v.stereo) o.stereo = v.stereo;
  if (v.nota) o.nota = v.nota;
  return o;
}

// valori sperimentali per la scheda (vedi le fonti in cima): lunghezze (pm), angoli e diedri (gradi) come li elenca il
// NIST, momento dipolare (D), lato della cella (pm) e densità (g/cm³) dei reticoli
export const SPERIMENTALI = {
  'acqua': { legami: [['O–H', 95.8]], angoli: [['H–O–H', 104.5]], mu: 1.85 },
  'acqua-ossigenata': { legami: [['O–H', 95.0], ['O–O', 147.5]], angoli: [['H–O–O', 94.8]], diedri: [['H–O–O–H', 119.8]], mu: 1.57 },
  'anidride-carbonica': { legami: [['C–O', 116.2]], angoli: [['O–C–O', 180.0]] },
  'monossido-di-carbonio': { legami: [['C–O', 112.8]], mu: 0.11 },
  'ossigeno': { legami: [['O–O', 120.8]] },
  'ozono': { legami: [['O–O', 127.8]], angoli: [['O–O–O', 116.8]], mu: 0.53 },
  'azoto': { legami: [['N–N', 109.8]] },
  'ammoniaca': { legami: [['N–H', 101.2]], angoli: [['H–N–H', 106.7]], mu: 1.47 },
  'acido-cloridrico': { legami: [['H–Cl', 127.5]], mu: 1.11 },
  'acido-fluoridrico': { legami: [['H–F', 91.7]], mu: 1.83 },
  'acido-solfidrico': { legami: [['S–H', 133.6]], angoli: [['H–S–H', 92.1]], mu: 0.97 },
  'anidride-solforosa': { legami: [['S–O', 143.2]], angoli: [['O–S–O', 119.5]], mu: 1.63 },
  'anidride-solforica': { legami: [['S–O', 141.8]], angoli: [['O–S–O', 120.0]] },
  'metano': { legami: [['C–H', 108.7]], angoli: [['H–C–H', 109.5]] },
  'etano': { legami: [['C–C', 153.6], ['C–H', 109.1]], angoli: [['H–C–H', 108.0], ['H–C–C', 110.9]] },
  'etilene': { legami: [['C–C', 133.9], ['C–H', 108.6]], angoli: [['H–C–H', 117.6], ['H–C–C', 121.2]] },
  'acetilene': { legami: [['C–H', 106.3], ['C–C', 120.3]], angoli: [['H–C–C', 180.0]] },
  'metanolo': { legami: [['O–H', 95.6], ['C–O', 142.7], ['C–H', 109.6]], angoli: [['H–C–H', 109.0], ['H–O–C', 108.9]], diedri: [['H–C–O–H', 180.0]], mu: 1.7 },
  'etanolo': { legami: [['O–H', 97.1], ['C–O', 143.1], ['C–C', 151.2], ['C–H', 108.8], ['C–H', 109.8], ['C–H', 108.6]], angoli: [['C–C–O', 107.8], ['H–O–C', 105.4]], mu: 1.69 },
  'acido-acetico': { legami: [['C–C', 151.7], ['C–O', 121.2], ['C–O', 136.1], ['C–H', 110.0]], angoli: [['C–C–O', 126.6], ['C–C–O', 110.6], ['O–C–O', 123.0]] },
  'benzene': { legami: [['C–C', 139.7], ['C–H', 108.4]], angoli: [['C–C–C', 120.0], ['H–C–C', 120.0]] },
  'acido-solforico': { legami: [['O–H', 97.0], ['S–O', 157.4], ['S–O', 142.2]], angoli: [['H–O–S', 108.5], ['O–S–O', 101.3], ['O–S–O', 123.3]], diedri: [['O–S–O–H', 90.9]] },
  'acido-nitrico': { legami: [['O–H', 96.4], ['N–O', 140.6], ['N–O', 121.1], ['N–O', 119.9]], angoli: [['H–O–N', 102.2], ['O–N–O', 115.1], ['O–N–O', 130.3], ['O–N–O', 113.8]], mu: 2.17 },
  'cloruro-di-berillio': { legami: [['Be–Cl', 175.0]] },
  'trifluoruro-di-boro': { legami: [['B–F', 130.7]], angoli: [['F–B–F', 120.0]] },
  'pentacloruro-di-fosforo': { legami: [['P–Cl', 212.4], ['P–Cl', 202.0]] },
  'tetrafluoruro-di-zolfo': { legami: [['S–F', 164.6], ['S–F', 154.5]], angoli: [['F–S–F', 173.1], ['F–S–F', 101.5], ['F–S–F', 87.8]], mu: 0.63 },
  'esafluoruro-di-zolfo': { legami: [['S–F', 156.1]], angoli: [['F–S–F', 90.0], ['F–S–F', 180.0]] },
  'trifluoruro-di-cloro': { legami: [['F–Cl', 159.7], ['F–Cl', 169.7]], angoli: [['F–Cl–F', 87.5], ['F–Cl–F', 174.9]], mu: 0.6 },
  'pentafluoruro-di-bromo': { legami: [['F–Br', 168.9], ['F–Br', 177.4]], angoli: [['F–Br–F', 84.8], ['F–Br–F', 89.5]], mu: 1.51 },
  'difluoruro-di-xeno': { legami: [['F–Xe', 197.4]], angoli: [['F–Xe–F', 180.0]] },
  'tetrafluoruro-di-xeno': { legami: [['F–Xe', 193.5]], angoli: [['F–Xe–F', 90.0], ['F–Xe–F', 180.0]] },
  'cloruro-di-sodio': { reticolo: { a: 564.0, densita: 2.165 } },
  'ossido-di-magnesio': { reticolo: { a: 421.2, densita: 3.58 } },
  'fluoruro-di-calcio': { reticolo: { a: 546.3, densita: 3.18 } },
};
